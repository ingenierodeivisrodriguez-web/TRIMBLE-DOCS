// The schedule (Gantt) of the budget, in two ways. At first it follows the
// budget's outline: subpresupuestos and titles group, and each partida is a
// task. Then it can have its own work breakdown (EDT/WBS, by deliverable and
// location) whose activities each do a part (%) of one or more partidas: the
// budget says what it costs, the schedule what is done and when, and the
// assignments link them (each partida must be 100 % assigned). A task lasts
// quantity ÷ (rendimiento × cuadrillas) days unless the user typed its
// duration, and everything is scheduled with the critical path method, in
// working hours of the project's calendar (so a 4-hour Saturday is half a day).
import { ApuCalculado, Consumo, consumoDeApu, redondear, Resolver, SubpresupuestoCalculado } from "./calc";
import { Calendario, calendarioPorDefecto, diaSemana, fechaCorta, MESES_CORTOS, sumarDias } from "./calendario";
import type {
  Actividad,
  Dependencia,
  FiltroUbicacion,
  ItemPartida,
  NodoEdt,
  PresupuestoDoc,
  Programacion,
  RedondeoDuracion,
  TareaProgramada,
  TipoDependencia,
  TipoInsumo,
} from "./types";
import { MAX_DURACION_DIAS, MAX_PREDECESORAS } from "./types";

const EPS = 1e-6;

export function programacionVacia(inicio: string): Programacion {
  return { inicio, finObjetivo: null, calendario: calendarioPorDefecto(), redondeo: "dia", tareas: {} };
}

export const REDONDEO_NOMBRES: Record<RedondeoDuracion, string> = {
  dia: "Días enteros (hacia arriba)",
  medio: "Medios días (hacia arriba)",
  no: "Sin redondear (2 decimales)",
};

export function redondearDuracion(dias: number, redondeo: RedondeoDuracion): number {
  const x = redondear(dias, 6);
  if (redondeo === "dia") return Math.max(1, Math.ceil(x - EPS));
  if (redondeo === "medio") return Math.max(0.5, Math.ceil(x * 2 - EPS) / 2);
  return Math.max(0.01, redondear(x, 2));
}

/**
 * Working days a partida takes: its metrado ÷ (rendimiento × cuadrillas). The
 * rendimiento is per day of the partida's `jornada` hours; the result is in
 * days of the calendar's jornada. null when it can't be estimated.
 */
export function estimarDuracion(
  p: { metrado: number | null; rendimiento: number; jornada: number },
  cuadrillas: number,
  jornadaCalendario: number,
  redondeo: RedondeoDuracion
): number | null {
  const metrado = p.metrado ?? 0;
  if (!(metrado > 0) || !(p.rendimiento > 0) || !(cuadrillas > 0) || !(jornadaCalendario > 0)) return null;
  const jornada = p.jornada > 0 ? p.jornada : jornadaCalendario;
  return redondearDuracion((metrado / (p.rendimiento * cuadrillas)) * (jornada / jornadaCalendario), redondeo);
}

/**
 * Working days an activity takes doing these parts of partidas with the same
 * crews, one after the other: the sum of quantity ÷ (rendimiento × cuadrillas)
 * of each. null when none can be estimated.
 */
export function estimarAsignaciones(
  asignaciones: Pick<AsignacionFila, "item" | "cantidad">[],
  cuadrillas: number,
  jornadaCalendario: number,
  redondeo: RedondeoDuracion
): number | null {
  if (!(cuadrillas > 0) || !(jornadaCalendario > 0)) return null;
  let dias = 0;
  let alguna = false;
  for (const a of asignaciones) {
    if (!(a.cantidad > 0) || !(a.item.rendimiento > 0)) continue;
    const jornada = a.item.jornada > 0 ? a.item.jornada : jornadaCalendario;
    dias += (a.cantidad / (a.item.rendimiento * cuadrillas)) * (jornada / jornadaCalendario);
    alguna = true;
  }
  return alguna ? redondearDuracion(dias, redondeo) : null;
}

/** A row's estimate with other crews or rounding (what the estimate dialogs preview). */
export function estimacionDe(f: Pick<FilaGantt, "asignaciones">, cuadrillas: number, jornadaCalendario: number, redondeo: RedondeoDuracion): number | null {
  return estimarAsignaciones(f.asignaciones, cuadrillas, jornadaCalendario, redondeo);
}

// ---------------------------------------------------------------- rows

/** A task's part of a partida, as it is now. */
export interface AsignacionFila {
  partida: string;
  item: ItemPartida;
  /** % of the partida. */
  pct: number;
  /** That % of its metrado. */
  cantidad: number;
  /** That % of its amount (to cents: the parts of a partida add up to it). */
  parcial: number;
}

export interface FilaGantt {
  /** The item's id; "sp:<id>" for a subpresupuesto. */
  id: string;
  tipo: "sp" | "titulo" | "partida";
  spId: string;
  /** Row number (from 1): predecessors are written with it. */
  fila: number;
  /** Indentation: 0 for a subpresupuesto. */
  nivel: number;
  /** "1.2.3" ("" for a subpresupuesto). */
  numero: string;
  descripcion: string;
  unidad: string;
  metrado: number | null;
  rendimiento: number | null;
  cu: number | null;
  parcial: number;
  /** The rows that contain it (its subpresupuesto and titles), outermost first. */
  ancestros: string[];
  item: ItemPartida | null;
  /** Working days. */
  duracion: number;
  /** Not typed: it is the estimate. */
  estimada: boolean;
  /** What metrado ÷ (rendimiento × cuadrillas) gives (null if it can't be estimated). */
  estimacion: number | null;
  cuadrillas: number;
  predecesoras: Dependencia[];
  /** "Don't start before" (YYYY-MM-DD). */
  restriccion: string | null;
  /** Early/late start and finish, in working hours from the project's start. */
  es: number;
  ef: number;
  ls: number;
  lf: number;
  inicio: string;
  fin: string;
  /** Total float, in working days. */
  holgura: number;
  critica: boolean;
  /** A title or subpresupuesto without partidas. */
  vacia: boolean;
  /** A task's parts of partidas (one, of 100 %, while the schedule follows the budget). */
  asignaciones: AsignacionFila[];
  /** A task that is an activity of the schedule's own EDT. */
  actividad: boolean;
  /** An EDT node's person in charge. */
  responsable: string;
  /** Where it is in the model: its node's location filters and its ancestors'. */
  ubicacion: FiltroUbicacion[];
}

export interface Programado {
  /** Following the budget's outline, or with the schedule's own EDT and activities. */
  modo: "presupuesto" | "edt";
  /** The groups at the top (subpresupuestos, or the EDT's first level), to look at one of them. */
  alcances: { id: string; nombre: string }[];
  filas: FilaGantt[];
  porId: Map<string, FilaGantt>;
  cal: Calendario;
  inicio: string;
  fin: string;
  /** Working hours and days of the whole project. */
  horas: number;
  dias: number;
  /** Partidas whose predecessors form a loop (those links are ignored). */
  enCiclo: Set<string>;
  avisos: string[];
}

interface Enlace {
  de: string;
  a: string;
  tipo: TipoDependencia;
  /** Hours. */
  desfase: number;
}

/** Strongly connected components (iterative Tarjan): the loops of the graph. */
function componentes(nodos: string[], sucesores: Map<string, string[]>): string[][] {
  let n = 0;
  const idx = new Map<string, number>();
  const low = new Map<string, number>();
  const enPila = new Set<string>();
  const pila: string[] = [];
  const out: string[][] = [];
  for (const raiz of nodos) {
    if (idx.has(raiz)) continue;
    const trabajo: [string, number][] = [[raiz, 0]];
    while (trabajo.length) {
      const top = trabajo[trabajo.length - 1];
      const [v, i] = top;
      if (i === 0 && !idx.has(v)) {
        idx.set(v, n);
        low.set(v, n);
        n++;
        pila.push(v);
        enPila.add(v);
      }
      const ss = sucesores.get(v) ?? [];
      if (i < ss.length) {
        top[1] = i + 1;
        const w = ss[i];
        if (!idx.has(w)) trabajo.push([w, 0]);
        else if (enPila.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
        continue;
      }
      trabajo.pop();
      if (trabajo.length) {
        const u = trabajo[trabajo.length - 1][0];
        low.set(u, Math.min(low.get(u)!, low.get(v)!));
      }
      if (low.get(v) === idx.get(v)) {
        const comp: string[] = [];
        let w: string;
        do {
          w = pila.pop()!;
          enPila.delete(w);
          comp.push(w);
        } while (w !== v);
        out.push(comp);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- the schedule's own EDT

/** The tasks' settings (duration, crews, predecessors, start) by task id: the partidas' or the activities'. */
export function tareasDe(prog: Programacion): Record<string, TareaProgramada> {
  if (!prog.actividades) return prog.tareas;
  const out: Record<string, TareaProgramada> = {};
  for (const a of prog.actividades) {
    const { id, nodo: _n, nombre: _x, asignaciones: _a, ...t } = a;
    if (Object.keys(t).length) out[id] = t;
  }
  return out;
}

/** Writes the tasks' settings back where they belong. */
export function conTareas(prog: Programacion, tareas: Record<string, TareaProgramada>): Programacion {
  if (!prog.actividades) return { ...prog, tareas };
  return {
    ...prog,
    actividades: prog.actividades.map((a) => {
      const t = tareas[a.id] ?? {};
      const out: Actividad = { id: a.id, nodo: a.nodo, nombre: a.nombre, asignaciones: a.asignaciones };
      if (t.duracion !== undefined) out.duracion = t.duracion;
      if (t.cuadrillas !== undefined) out.cuadrillas = t.cuadrillas;
      if (t.predecesoras?.length) out.predecesoras = t.predecesoras;
      if (t.inicio !== undefined) out.inicio = t.inicio;
      return out;
    }),
  };
}

/** How much of a partida the activities do. */
export interface EstadoAsignacion {
  partida: string;
  numero: string;
  descripcion: string;
  unidad: string;
  metrado: number;
  parcial: number;
  /** % assigned, adding up its activities. */
  pct: number;
  /** The activities that have a part of it. */
  actividades: string[];
}

/**
 * The 100 % rule: each partida of the budget must be done, entirely and once,
 * by the activities. Answers those with less than 100 % and those with more.
 */
export function reglaDel100(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion): { faltan: EstadoAsignacion[]; sobran: EstadoAsignacion[] } {
  const asignado = new Map<string, { pct: number; actividades: string[] }>();
  for (const a of prog.actividades ?? []) {
    for (const x of a.asignaciones) {
      const e = asignado.get(x.partida) ?? { pct: 0, actividades: [] };
      e.pct += x.pct;
      e.actividades.push(a.id);
      asignado.set(x.partida, e);
    }
  }
  const faltan: EstadoAsignacion[] = [];
  const sobran: EstadoAsignacion[] = [];
  for (const sp of doc.subpresupuestos) {
    for (const f of calculados.get(sp.id)?.filas ?? []) {
      if (f.item.tipo !== "partida") continue;
      const a = asignado.get(f.item.id);
      const e: EstadoAsignacion = {
        partida: f.item.id,
        numero: f.numero,
        descripcion: f.item.descripcion,
        unidad: f.item.unidad,
        metrado: f.metrado ?? 0,
        parcial: f.parcial,
        pct: redondear(a?.pct ?? 0, 4),
        actividades: a?.actividades ?? [],
      };
      if (e.pct < 100 - 1e-6) faltan.push(e);
      else if (e.pct > 100 + 1e-6) sobran.push(e);
    }
  }
  return { faltan, sobran };
}

type Vacia = (o: Pick<FilaGantt, "id" | "tipo" | "spId" | "nivel" | "numero" | "descripcion" | "parcial" | "ancestros">) => FilaGantt;

/** Rows following the budget's outline: subpresupuestos and titles, and each partida a task. */
function filasPresupuesto(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion, vacia: Vacia): FilaGantt[] {
  const jornada = prog.calendario.jornada;
  const filas: FilaGantt[] = [];
  for (const sp of doc.subpresupuestos) {
    const calc = calculados.get(sp.id);
    const spFila = vacia({ id: `sp:${sp.id}`, tipo: "sp", spId: sp.id, nivel: 0, numero: "", descripcion: sp.nombre, parcial: calc?.cd ?? 0, ancestros: [] });
    filas.push(spFila);
    const abiertos: { id: string; nivel: number }[] = [];
    for (const f of calc?.filas ?? []) {
      const item = f.item;
      while (abiertos.length && abiertos[abiertos.length - 1].nivel >= item.nivel) abiertos.pop();
      const ancestros = [spFila.id, ...abiertos.map((t) => t.id)];
      if (item.tipo === "titulo") {
        filas.push(vacia({ id: item.id, tipo: "titulo", spId: sp.id, nivel: item.nivel + 1, numero: f.numero, descripcion: item.descripcion, parcial: f.parcial, ancestros }));
        abiertos.push({ id: item.id, nivel: item.nivel });
        continue;
      }
      const t: TareaProgramada = prog.tareas[item.id] ?? {};
      const cuadrillas = t.cuadrillas && t.cuadrillas > 0 ? t.cuadrillas : 1;
      const estimacion = estimarDuracion({ metrado: f.metrado, rendimiento: item.rendimiento, jornada: item.jornada }, cuadrillas, jornada, prog.redondeo);
      const estimada = t.duracion === undefined;
      filas.push({
        ...vacia({ id: item.id, tipo: "partida", spId: sp.id, nivel: item.nivel + 1, numero: f.numero, descripcion: item.descripcion, parcial: f.parcial, ancestros }),
        unidad: item.unidad,
        metrado: f.metrado,
        rendimiento: item.rendimiento,
        cu: f.cu,
        item,
        duracion: estimada ? estimacion ?? 1 : t.duracion!,
        estimada,
        estimacion,
        cuadrillas,
        predecesoras: t.predecesoras ?? [],
        restriccion: t.inicio ?? null,
        vacia: false,
        asignaciones: [{ partida: item.id, item, pct: 100, cantidad: f.metrado ?? 0, parcial: f.parcial }],
      });
    }
  }
  return filas;
}

/** The budget's partidas as computed now, by id. */
function partidasDe(calculados: Map<string, SubpresupuestoCalculado>) {
  const out = new Map<string, { item: ItemPartida; metrado: number; parcial: number; cu: number; spId: string }>();
  for (const [spId, calc] of calculados) {
    for (const f of calc.filas) if (f.item.tipo === "partida") out.set(f.item.id, { item: f.item, metrado: f.metrado ?? 0, parcial: f.parcial, cu: f.cu ?? 0, spId });
  }
  return out;
}

/** The EDT's nodes by parent (a node whose parent is gone counts as a top one), keeping their order. */
function hijosDe(nodos: NodoEdt[]): Map<string | null, NodoEdt[]> {
  const ids = new Set(nodos.map((n) => n.id));
  const out = new Map<string | null, NodoEdt[]>();
  for (const n of nodos) {
    const padre = n.padre && ids.has(n.padre) && n.padre !== n.id ? n.padre : null;
    out.set(padre, [...(out.get(padre) ?? []), n]);
  }
  return out;
}

/**
 * Rows of the schedule's own EDT: its nodes, and under each its activities,
 * each with its parts of partidas (a partida's amount is split among its
 * activities to cents).
 */
function filasEdt(calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion, vacia: Vacia, avisos: string[]): FilaGantt[] {
  const jornada = prog.calendario.jornada;
  const partidas = partidasDe(calculados);
  const actividades = prog.actividades ?? [];
  const porPartida = new Map<string, { clave: string; pct: number }[]>();
  let huerfanas = 0;
  for (const a of actividades) {
    a.asignaciones.forEach((x, k) => {
      if (!partidas.has(x.partida)) {
        huerfanas++;
        return;
      }
      porPartida.set(x.partida, [...(porPartida.get(x.partida) ?? []), { clave: `${a.id}|${k}`, pct: x.pct }]);
    });
  }
  const montos = new Map<string, number>();
  for (const [id, lista] of porPartida) {
    const parcial = partidas.get(id)!.parcial;
    const suma = lista.reduce((s, x) => s + x.pct, 0);
    const partes = Math.abs(suma - 100) < 1e-6 ? repartir(parcial, lista.map((x) => x.pct)) : lista.map((x) => redondear((parcial * x.pct) / 100, 2));
    lista.forEach((x, i) => montos.set(x.clave, partes[i]));
  }
  if (huerfanas) avisos.push(`${huerfanas} asignación(es) son de partidas que ya no están en el presupuesto: no cuentan.`);

  const hijos = hijosDe(prog.edt ?? []);
  const actividadesDe = new Map<string, Actividad[]>();
  for (const a of actividades) actividadesDe.set(a.nodo, [...(actividadesDe.get(a.nodo) ?? []), a]);
  const filas: FilaGantt[] = [];
  const visitados = new Set<string>();
  const visitar = (n: NodoEdt, nivel: number, ancestros: string[], numero: string, heredada: FiltroUbicacion[], raiz: string) => {
    if (visitados.has(n.id)) return;
    visitados.add(n.id);
    const ubicacion = [...heredada, ...n.ubicacion];
    filas.push({ ...vacia({ id: n.id, tipo: "titulo", spId: raiz, nivel, numero, descripcion: n.nombre, parcial: 0, ancestros }), responsable: n.responsable, ubicacion });
    const dentro = [...ancestros, n.id];
    let k = 0;
    for (const h of hijos.get(n.id) ?? []) visitar(h, nivel + 1, dentro, `${numero}.${++k}`, ubicacion, raiz);
    for (const a of actividadesDe.get(n.id) ?? []) {
      const asignaciones: AsignacionFila[] = a.asignaciones.flatMap((x, j) => {
        const p = partidas.get(x.partida);
        return p ? [{ partida: x.partida, item: p.item, pct: x.pct, cantidad: redondear((p.metrado * x.pct) / 100, 4), parcial: montos.get(`${a.id}|${j}`) ?? 0 }] : [];
      });
      const una = asignaciones.length === 1 ? asignaciones[0] : null;
      const cuadrillas = a.cuadrillas && a.cuadrillas > 0 ? a.cuadrillas : 1;
      const estimacion = estimarAsignaciones(asignaciones, cuadrillas, jornada, prog.redondeo);
      const estimada = a.duracion === undefined;
      filas.push({
        ...vacia({
          id: a.id,
          tipo: "partida",
          spId: raiz,
          nivel: nivel + 1,
          numero: `${numero}.${++k}`,
          descripcion: a.nombre,
          parcial: redondear(
            asignaciones.reduce((s, x) => s + x.parcial, 0),
            2
          ),
          ancestros: dentro,
        }),
        unidad: una?.item.unidad ?? "",
        metrado: una ? una.cantidad : null,
        rendimiento: una ? una.item.rendimiento : null,
        cu: una ? partidas.get(una.partida)!.cu : null,
        item: una?.item ?? null,
        duracion: estimada ? estimacion ?? 1 : a.duracion!,
        estimada,
        estimacion,
        cuadrillas,
        predecesoras: a.predecesoras ?? [],
        restriccion: a.inicio ?? null,
        vacia: false,
        asignaciones,
        actividad: true,
        ubicacion,
      });
    }
  };
  (hijos.get(null) ?? []).forEach((n, i) => visitar(n, 0, [], String(i + 1), [], n.id));
  const perdidas = actividades.filter((a) => !visitados.has(a.nodo)).length;
  if (perdidas) avisos.push(`${perdidas} paquete(s) son de un grupo que ya no existe: muévalos a otro grupo con la barra de la EDT.`);
  // A title's amount: what its activities add up (filled below with the dates).
  const porId = new Map(filas.map((f) => [f.id, f]));
  for (const f of filas) {
    if (f.tipo !== "partida") continue;
    for (const a of f.ancestros) {
      const t = porId.get(a);
      if (t) t.parcial = redondear(t.parcial + f.parcial, 2);
    }
  }
  return filas;
}

export function programar(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion): Programado {
  const cal = new Calendario(prog.calendario, prog.inicio);
  const jornada = prog.calendario.jornada;
  const vacia: Vacia = (o) => ({
    ...o,
    fila: 0,
    unidad: "",
    metrado: null,
    rendimiento: null,
    cu: null,
    item: null,
    duracion: 0,
    estimada: false,
    estimacion: null,
    cuadrillas: 0,
    predecesoras: [],
    restriccion: null,
    es: Infinity,
    ef: -Infinity,
    ls: Infinity,
    lf: -Infinity,
    inicio: prog.inicio,
    fin: prog.inicio,
    holgura: Infinity,
    critica: false,
    vacia: true,
    asignaciones: [],
    actividad: false,
    responsable: "",
    ubicacion: [],
  });
  const avisos: string[] = [];
  const modo: Programado["modo"] = prog.actividades ? "edt" : "presupuesto";
  const filas = modo === "edt" ? filasEdt(calculados, prog, vacia, avisos) : filasPresupuesto(doc, calculados, prog, vacia);
  const alcances =
    modo === "edt"
      ? filas.filter((f) => f.tipo === "titulo" && f.nivel === 0).map((f) => ({ id: f.id, nombre: f.descripcion }))
      : doc.subpresupuestos.map((sp) => ({ id: sp.id, nombre: sp.nombre }));
  if (modo === "edt") {
    const r = reglaDel100(doc, calculados, prog);
    if (r.faltan.length || r.sobran.length) {
      avisos.push(
        `Regla del 100 %: ${[r.faltan.length && `${r.faltan.length} partida(s) sin asignar completas`, r.sobran.length && `${r.sobran.length} asignada(s) de más`].filter(Boolean).join(" y ")}. Revíselo con «Revisar» en la barra de arriba.`
      );
    }
  }
  filas.forEach((f, i) => (f.fila = i + 1));
  const porId = new Map(filas.map((f) => [f.id, f]));
  const partidas = filas.filter((f) => f.tipo === "partida");

  // ---- links between partidas (a predecessor that no longer exists is ignored)
  let perdidas = 0;
  const enlaces: Enlace[] = [];
  for (const s of partidas) {
    for (const d of s.predecesoras) {
      const p = porId.get(d.id);
      if (!p || p.tipo !== "partida" || p.id === s.id) {
        perdidas++;
        continue;
      }
      enlaces.push({ de: p.id, a: s.id, tipo: d.tipo, desfase: d.desfase * jornada });
    }
  }
  if (perdidas) avisos.push(`${perdidas} predecesora(s) ya no existen o no son ${modo === "edt" ? "actividades" : "partidas"}: se ignoran.`);

  // ---- loops: their links are ignored
  const sucesoresIds = new Map<string, string[]>();
  for (const e of enlaces) sucesoresIds.set(e.de, [...(sucesoresIds.get(e.de) ?? []), e.a]);
  const enCiclo = new Set<string>();
  const compDe = new Map<string, number>();
  componentes(
    partidas.map((p) => p.id),
    sucesoresIds
  ).forEach((comp, k) => {
    for (const id of comp) compDe.set(id, k);
    if (comp.length > 1) for (const id of comp) enCiclo.add(id);
  });
  const validos = enlaces.filter((e) => !(enCiclo.has(e.de) && compDe.get(e.de) === compDe.get(e.a)));
  if (enCiclo.size) {
    const nums = [...enCiclo].map((id) => porId.get(id)!.fila).sort((a, b) => a - b);
    avisos.push(`Las predecesoras de las filas ${nums.join(", ")} forman un ciclo: esos enlaces se ignoran hasta corregirlos.`);
  }

  // ---- topological order (Kahn)
  const entrantes = new Map<string, Enlace[]>();
  const salientes = new Map<string, Enlace[]>();
  for (const e of validos) {
    entrantes.set(e.a, [...(entrantes.get(e.a) ?? []), e]);
    salientes.set(e.de, [...(salientes.get(e.de) ?? []), e]);
  }
  const grado = new Map(partidas.map((p) => [p.id, entrantes.get(p.id)?.length ?? 0]));
  const cola = partidas.filter((p) => grado.get(p.id) === 0).map((p) => p.id);
  const orden: string[] = [];
  for (let i = 0; i < cola.length; i++) {
    const v = cola[i];
    orden.push(v);
    for (const e of salientes.get(v) ?? []) {
      const g = grado.get(e.a)! - 1;
      grado.set(e.a, g);
      if (g === 0) cola.push(e.a);
    }
  }

  // ---- forward pass
  const horas = (f: FilaGantt) => f.duracion * jornada;
  for (const id of orden) {
    const f = porId.get(id)!;
    const d = horas(f);
    let es = f.restriccion ? cal.horaDe(f.restriccion) : 0;
    for (const e of entrantes.get(id) ?? []) {
      const p = porId.get(e.de)!;
      if (e.tipo === "FC") es = Math.max(es, p.ef + e.desfase);
      else if (e.tipo === "CC") es = Math.max(es, p.es + e.desfase);
      else if (e.tipo === "FF") es = Math.max(es, p.ef + e.desfase - d);
      else es = Math.max(es, p.es + e.desfase - d);
    }
    f.es = Math.max(es, 0);
    f.ef = f.es + d;
  }
  const total = partidas.reduce((max, f) => Math.max(max, f.ef), 0);

  // ---- backward pass
  for (let i = orden.length - 1; i >= 0; i--) {
    const f = porId.get(orden[i])!;
    const d = horas(f);
    let lf = total;
    for (const e of salientes.get(f.id) ?? []) {
      const s = porId.get(e.a)!;
      if (e.tipo === "FC") lf = Math.min(lf, s.ls - e.desfase);
      else if (e.tipo === "CC") lf = Math.min(lf, s.ls - e.desfase + d);
      else if (e.tipo === "FF") lf = Math.min(lf, s.lf - e.desfase);
      else lf = Math.min(lf, s.lf - e.desfase + d);
    }
    f.lf = lf;
    f.ls = lf - d;
  }

  // ---- dates, float, and the rows that contain them
  for (const f of partidas) {
    f.holgura = redondear((f.ls - f.es) / jornada, 2);
    f.critica = f.ls - f.es <= EPS;
    f.inicio = cal.fechaInicio(f.es);
    f.fin = f.ef > f.es ? cal.fechaFin(f.ef) : cal.fechaFin(f.es);
    for (const a of f.ancestros) {
      const t = porId.get(a)!;
      t.vacia = false;
      t.es = Math.min(t.es, f.es);
      t.ef = Math.max(t.ef, f.ef);
      t.ls = Math.min(t.ls, f.ls);
      t.lf = Math.max(t.lf, f.lf);
      t.holgura = Math.min(t.holgura, f.holgura);
      t.critica = t.critica || f.critica;
    }
  }
  for (const t of filas) {
    if (t.tipo === "partida") continue;
    if (t.vacia) {
      t.es = t.ef = t.ls = t.lf = 0;
      t.holgura = 0;
      continue;
    }
    t.duracion = redondear((t.ef - t.es) / jornada, 2);
    t.inicio = cal.fechaInicio(t.es);
    t.fin = t.ef > t.es ? cal.fechaFin(t.ef) : cal.fechaFin(t.es);
  }

  const inicio = cal.fechaInicio(0);
  const fin = total > 0 ? cal.fechaFin(total) : inicio;
  if (prog.finObjetivo && fin > prog.finObjetivo) {
    avisos.push(`El proyecto termina el ${fechaCorta(fin)}, después de la fecha fin (${fechaCorta(prog.finObjetivo)}).`);
  }
  return { modo, alcances, filas, porId, cal, inicio, fin, horas: total, dias: redondear(total / jornada, 2), enCiclo, avisos };
}

// ---------------------------------------------------------------- predecessors as text ("4; 6CC+2; 9FF-1")

const TIPOS_TEXTO: Record<string, TipoDependencia> = { FC: "FC", CC: "CC", FF: "FF", CF: "CF", FS: "FC", SS: "CC", SF: "CF" };

function numeroTexto(n: number): string {
  return String(redondear(n, 2)).replace(".", ",");
}

export function textoDependencia(d: Dependencia, fila: number): string {
  const desfase = d.desfase ? `${d.desfase > 0 ? "+" : "-"}${numeroTexto(Math.abs(d.desfase))}` : "";
  return `${fila}${d.tipo === "FC" && !desfase ? "" : d.tipo}${desfase}`;
}

export function textoPredecesoras(deps: Dependencia[], filaDe: (id: string) => number | undefined): string {
  return deps
    .map((d) => {
      const n = filaDe(d.id);
      return n === undefined ? null : textoDependencia(d, n);
    })
    .filter(Boolean)
    .join("; ");
}

/** Whether `itemId` having these predecessors makes a loop with the other links. */
export function creaCiclo(tareas: Record<string, TareaProgramada>, itemId: string, predecesoras: string[]): boolean {
  const sucesores = new Map<string, string[]>();
  for (const [id, t] of Object.entries(tareas)) {
    if (id === itemId) continue;
    for (const d of t.predecesoras ?? []) sucesores.set(d.id, [...(sucesores.get(d.id) ?? []), id]);
  }
  const objetivo = new Set(predecesoras);
  if (objetivo.has(itemId)) return true;
  const vistos = new Set<string>([itemId]);
  const pila = [itemId];
  while (pila.length) {
    for (const s of sucesores.get(pila.pop()!) ?? []) {
      if (objetivo.has(s)) return true;
      if (!vistos.has(s)) {
        vistos.add(s);
        pila.push(s);
      }
    }
  }
  return false;
}

/**
 * Reads what the user typed in the Predecesoras column: row numbers, each
 * with an optional type (FC, CC, FF, CF; also FS, SS, SF) and a lag in
 * working days ("+2", or "-1" to start in advance), separated by ";" or ",".
 */
export function leerPredecesoras(
  texto: string,
  p: Pick<Programado, "filas">,
  itemId: string,
  tareas: Record<string, TareaProgramada>
): { deps: Dependencia[] } | { error: string } {
  const deps: Dependencia[] = [];
  const re = /(\d+)\s*([A-Za-z]{2})?\s*(?:([+-])\s*(\d+(?:[.,]\d+)?)\s*(?:d[ií]as?|d)?)?/y;
  let pos = 0;
  const t = texto.trim();
  while (pos < t.length) {
    const sep = /[\s;,]*/y;
    sep.lastIndex = pos;
    sep.exec(t);
    pos = sep.lastIndex;
    if (pos >= t.length) break;
    re.lastIndex = pos;
    const m = re.exec(t);
    if (!m || m[0].length === 0) return { error: `No se entiende «${t.slice(pos, pos + 12)}». Escribe filas como 4, 6CC+2 o 9FF-1, separadas por ";".` };
    pos = re.lastIndex;
    const fila = p.filas[Number(m[1]) - 1];
    if (!fila) return { error: `No existe la fila ${m[1]}.` };
    if (fila.tipo !== "partida") return { error: `La fila ${m[1]} es un ${fila.tipo === "sp" ? "subpresupuesto" : "título o paquete"}: enlaza una de sus tareas.` };
    if (fila.id === itemId) return { error: "Una tarea no puede ser su propia predecesora." };
    const tipo = m[2] ? TIPOS_TEXTO[m[2].toUpperCase()] : "FC";
    if (!tipo) return { error: `«${m[2]}» no es un tipo de enlace: usa FC, CC, FF o CF.` };
    const desfase = m[3] ? (m[3] === "-" ? -1 : 1) * Number(m[4].replace(",", ".")) : 0;
    if (Math.abs(desfase) > MAX_DURACION_DIAS) return { error: `El desfase de la fila ${m[1]} es demasiado grande.` };
    if (deps.some((d) => d.id === fila.id)) return { error: `La fila ${m[1]} está repetida.` };
    deps.push({ id: fila.id, tipo, desfase: redondear(desfase, 2) });
  }
  if (deps.length > MAX_PREDECESORAS) return { error: `Máximo ${MAX_PREDECESORAS} predecesoras por tarea.` };
  if (creaCiclo(tareas, itemId, deps.map((d) => d.id))) return { error: "Esas predecesoras forman un ciclo: una de ellas ya depende de esta tarea." };
  return { deps };
}

/** Links two partidas: `de` becomes a predecessor of `a` (finish-to-start, no lag, unless told otherwise). */
export function enlazar(
  tareas: Record<string, TareaProgramada>,
  p: Pick<Programado, "porId">,
  de: string,
  a: string,
  dep: Pick<Dependencia, "tipo" | "desfase"> = { tipo: "FC", desfase: 0 }
): { tareas: Record<string, TareaProgramada> } | { error: string } {
  const origen = p.porId.get(de);
  const destino = p.porId.get(a);
  if (!origen || !destino || origen.tipo !== "partida" || destino.tipo !== "partida") return { error: "Solo se enlazan tareas (partidas o actividades), no los títulos que las agrupan." };
  if (de === a) return { error: "Una tarea no puede ser su propia predecesora." };
  const actuales = tareas[a]?.predecesoras ?? [];
  if (actuales.some((d) => d.id === de)) return { error: `La fila ${origen.fila} ya es predecesora de la fila ${destino.fila}: doble clic en la flecha para cambiar el enlace.` };
  if (actuales.length >= MAX_PREDECESORAS) return { error: `La fila ${destino.fila} ya tiene el máximo de ${MAX_PREDECESORAS} predecesoras.` };
  if (creaCiclo(tareas, a, [...actuales.map((d) => d.id), de])) return { error: `No se puede: la fila ${origen.fila} ya depende de la fila ${destino.fila} y se formaría un ciclo.` };
  return { tareas: { ...tareas, [a]: { ...tareas[a], predecesoras: [...actuales, { id: de, tipo: dep.tipo, desfase: dep.desfase }] } } };
}

/** Changes the link from `de` to `a`, or removes it (`cambio` null). */
export function cambiarEnlace(
  tareas: Record<string, TareaProgramada>,
  de: string,
  a: string,
  cambio: Pick<Dependencia, "tipo" | "desfase"> | null
): Record<string, TareaProgramada> {
  const t = tareas[a];
  if (!t?.predecesoras?.some((d) => d.id === de)) return tareas;
  const predecesoras = cambio ? t.predecesoras.map((d) => (d.id === de ? { id: de, tipo: cambio.tipo, desfase: cambio.desfase } : d)) : t.predecesoras.filter((d) => d.id !== de);
  const { predecesoras: _p, ...resto } = t;
  const nueva: TareaProgramada = predecesoras.length ? { ...resto, predecesoras } : resto;
  const out = { ...tareas };
  if (Object.keys(nueva).length) out[a] = nueva;
  else delete out[a];
  return out;
}

// ---------------------------------------------------------------- money over time

export type TipoPeriodo = "semana" | "mes";

export interface Periodo {
  desde: string;
  hasta: string;
  etiqueta: string;
  /** Working hours from the project's start at its beginning and end. */
  h0: number;
  h1: number;
}

/** Weeks (Monday to Sunday) or months from the project's start to its end. */
export function periodos(p: Pick<Programado, "cal" | "inicio" | "fin">, tipo: TipoPeriodo): Periodo[] {
  const out: Periodo[] = [];
  let desde = tipo === "mes" ? `${p.inicio.slice(0, 7)}-01` : sumarDias(p.inicio, -diaSemana(p.inicio));
  for (let n = 1; desde <= p.fin && n <= 3000; n++) {
    let siguiente: string;
    let etiqueta: string;
    if (tipo === "mes") {
      const y = +desde.slice(0, 4);
      const m = +desde.slice(5, 7);
      siguiente = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
      etiqueta = `${MESES_CORTOS[m - 1]}-${y}`;
    } else {
      siguiente = sumarDias(desde, 7);
      etiqueta = `Sem ${n} (${fechaCorta(desde).slice(0, 5)})`;
    }
    out.push({ desde, hasta: sumarDias(siguiente, -1), etiqueta, h0: p.cal.horaDe(desde), h1: p.cal.horaDe(siguiente) });
    desde = siguiente;
  }
  return out;
}

/** The share of a task's work done in each period. */
export function fracciones(f: Pick<FilaGantt, "es" | "ef">, per: Periodo[]): number[] {
  const d = f.ef - f.es;
  if (d <= EPS) {
    let k = per.findIndex((x) => f.es < x.h1);
    if (k < 0) k = per.length - 1;
    return per.map((_, i) => (i === k ? 1 : 0));
  }
  return per.map((x) => Math.max(0, Math.min(f.ef, x.h1) - Math.max(f.es, x.h0)) / d);
}

/** Splits an amount by shares, to cents, so the parts add up exactly to it. */
export function repartir(total: number, partes: number[], decimales = 2): number[] {
  const suma = partes.reduce((a, b) => a + b, 0);
  if (partes.length === 0) return [];
  const crudo = partes.map((x) => (suma > 0 ? (total * x) / suma : 0));
  const out = crudo.map((x) => redondear(x, decimales));
  const diff = redondear(total - out.reduce((a, b) => a + b, 0), decimales);
  if (diff !== 0) {
    let k = 0;
    crudo.forEach((x, i) => {
      if (Math.abs(x) > Math.abs(crudo[k])) k = i;
    });
    out[k] = redondear(out[k] + diff, decimales);
  }
  return out;
}

function enAlcance(f: FilaGantt, spId: string | null) {
  return spId === null || f.spId === spId;
}

export interface FilaValorizada {
  fila: FilaGantt;
  montos: number[];
}

export interface CalendarioValorizado {
  periodos: Periodo[];
  filas: FilaValorizada[];
  totales: number[];
  total: number;
  /** Each period's share of the total, in %. */
  porcentajes: number[];
}

/** Each item's amount spread over the periods its work falls in (titles add up their partidas). */
export function calendarioValorizado(p: Programado, spId: string | null, tipo: TipoPeriodo = "mes"): CalendarioValorizado {
  const per = periodos(p, tipo);
  const montos = new Map<string, number[]>();
  for (const f of p.filas) {
    if (f.tipo !== "partida" || !enAlcance(f, spId)) continue;
    const m = repartir(f.parcial, fracciones(f, per));
    montos.set(f.id, m);
    for (const a of f.ancestros) {
      const acc = montos.get(a) ?? per.map(() => 0);
      m.forEach((v, i) => (acc[i] += v));
      montos.set(a, acc);
    }
  }
  const filas: FilaValorizada[] = p.filas
    .filter((f) => enAlcance(f, spId) && !(spId !== null && f.tipo === "sp"))
    .map((f) => ({ fila: f, montos: (montos.get(f.id) ?? per.map(() => 0)).map((v) => redondear(v, 2)) }));
  const totales = per.map((_, i) => redondear(filas.filter((x) => x.fila.tipo === "partida").reduce((sum, x) => sum + x.montos[i], 0), 2));
  const total = redondear(totales.reduce((a, b) => a + b, 0), 2);
  return { periodos: per, filas, totales, total, porcentajes: totales.map((t) => (total ? redondear((t / total) * 100, 3) : 0)) };
}

export interface CurvaS {
  periodos: Periodo[];
  montos: number[];
  acumulado: number[];
  /** Cumulative % of the total. */
  porcentaje: number[];
  total: number;
}

export function curvaS(p: Programado, tipo: TipoPeriodo, spId: string | null = null): CurvaS {
  const cv = calendarioValorizado(p, spId, tipo);
  let acc = 0;
  const acumulado = cv.totales.map((t) => (acc = redondear(acc + t, 2)));
  return {
    periodos: cv.periodos,
    montos: cv.totales,
    acumulado,
    porcentaje: acumulado.map((a) => (cv.total ? redondear((a / cv.total) * 100, 2) : 0)),
    total: cv.total,
  };
}

export interface FilaInsumoPeriodo {
  id: string;
  descripcion: string;
  unidad: string;
  tipo: TipoInsumo;
  /** A "%MO" resource: its amounts are money, not quantities. */
  porcentaje: boolean;
  cantidad: number;
  precio: number;
  parcial: number;
  cantidades: number[];
  montos: number[];
}

const ORDEN_TIPO: Record<TipoInsumo, number> = { MO: 0, MT: 1, EQ: 2, SC: 3 };

/** Each resource's quantity and cost spread over the periods, following the partidas that use it. */
export function calendarioInsumos(p: Programado, r: Resolver, spId: string | null, tipo: TipoPeriodo = "mes"): { periodos: Periodo[]; filas: FilaInsumoPeriodo[]; totales: number[]; total: number } {
  const per = periodos(p, tipo);
  const cache = new Map<string, ApuCalculado>();
  const cantidades = new Map<string, number[]>();
  const montos = new Map<string, number[]>();
  const sumar = (mapa: Map<string, number[]>, id: string, valor: number, fr: number[]) => {
    const acc = mapa.get(id) ?? per.map(() => 0);
    fr.forEach((x, i) => (acc[i] += valor * x));
    mapa.set(id, acc);
  };
  for (const f of p.filas) {
    if (f.tipo !== "partida" || !enAlcance(f, spId)) continue;
    const fr = fracciones(f, per);
    for (const a of f.asignaciones) {
      if (!a.cantidad) continue;
      const consumo: Consumo = consumoDeApu(a.item, a.cantidad, r, cache);
      for (const [id, q] of consumo.cantidades) sumar(cantidades, id, q, fr);
      for (const [id, m] of consumo.montos) sumar(montos, id, m, fr);
    }
  }
  const filas: FilaInsumoPeriodo[] = [];
  for (const [id, qs] of cantidades) {
    const ins = r.insumo(id);
    if (!ins) continue;
    const cantidad = redondear(
      qs.reduce((a, b) => a + b, 0),
      4
    );
    const parcial = redondear(cantidad * ins.precio, 2);
    filas.push({
      id,
      descripcion: ins.descripcion,
      unidad: ins.unidad,
      tipo: ins.tipo,
      porcentaje: false,
      cantidad,
      precio: ins.precio,
      parcial,
      cantidades: repartir(cantidad, qs, 4),
      montos: repartir(parcial, qs),
    });
  }
  for (const [id, ms] of montos) {
    const ins = r.insumo(id);
    if (!ins) continue;
    const parcial = redondear(
      ms.reduce((a, b) => a + b, 0),
      2
    );
    filas.push({ id, descripcion: ins.descripcion, unidad: ins.unidad, tipo: ins.tipo, porcentaje: true, cantidad: 0, precio: 0, parcial, cantidades: per.map(() => 0), montos: repartir(parcial, ms) });
  }
  filas.sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo] || a.descripcion.localeCompare(b.descripcion, "es", { sensitivity: "base" }));
  const totales = per.map((_, i) => redondear(filas.reduce((sum, f) => sum + f.montos[i], 0), 2));
  return { periodos: per, filas, totales, total: redondear(totales.reduce((a, b) => a + b, 0), 2) };
}
