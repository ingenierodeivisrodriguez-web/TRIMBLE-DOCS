// Partidas repeated in a chapter: the same partida (same unit, and the same catalog partida or
// the same code and description) twice under one title. The model analysis used to add a catalog
// partida once per family of the model; here the repeated ones are found, the join is planned
// (what moves, what can't be joined and why) and applied to the budget and its schedule, and a
// new partida reuses the row the chapter already has. Nothing is joined without the person's OK.
import { redondear } from "./calc";
import { plegar } from "./format";
import {
  CONTEO,
  type Actividad,
  type Asignacion,
  type ElementoVinculado,
  type Item,
  type ItemPartida,
  type LineaMetrado,
  type Medicion,
  type PresupuestoDoc,
  type Programacion,
  type TareaProgramada,
} from "./types";

/** What tells two partidas apart. */
export interface DatosPartida {
  origenId?: string | null;
  codigo: string;
  descripcion: string;
  unidad: string;
}

const norma = (s: string | undefined) => plegar(s ?? "").replace(/\s+/g, " ").trim();

/** Same unit, and the same catalog partida or the same code and description (case and accents aside). */
export function mismaPartida(a: DatosPartida, b: DatosPartida): boolean {
  if (norma(a.unidad) !== norma(b.unidad)) return false;
  if (a.origenId && b.origenId && a.origenId === b.origenId) return true;
  return norma(a.codigo) === norma(b.codigo) && norma(a.descripcion) === norma(b.descripcion);
}

/** The chapter of each row: the nearest title above it with a lower level (null at the top). */
export function capitulos(items: Item[]): (string | null)[] {
  const abiertos: Item[] = [];
  return items.map((x) => {
    while (abiertos.length && abiertos[abiertos.length - 1].nivel >= x.nivel) abiertos.pop();
    const padre = abiertos.length ? abiertos[abiertos.length - 1].id : null;
    if (x.tipo === "titulo") abiertos.push(x);
    return padre;
  });
}

/**
 * The partida of a chapter (a title, or null for the top of the subpresupuesto, where new rows go
 * when the title is not there) that is the same as `buscada`: a new one goes into it instead.
 */
export function igualEnCapitulo(items: Item[], tituloId: string | null, buscada: DatosPartida): ItemPartida | null {
  const titulo = tituloId && items.some((x) => x.id === tituloId && x.tipo === "titulo") ? tituloId : null;
  const caps = capitulos(items);
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    if (x.tipo === "partida" && caps[i] === titulo && mismaPartida(x, buscada)) return x;
  }
  return null;
}

export interface GrupoRepetido {
  spId: string;
  /** The chapter's title (null: the top of the subpresupuesto) and its name. */
  capituloId: string | null;
  capitulo: string;
  /** In the order they appear. */
  partidas: ItemPartida[];
}

/** The partidas that are repeated in a chapter, by subpresupuesto and in the order they appear. */
export function gruposRepetidos(doc: Pick<PresupuestoDoc, "subpresupuestos">): GrupoRepetido[] {
  const out: GrupoRepetido[] = [];
  for (const sp of doc.subpresupuestos) {
    const caps = capitulos(sp.items);
    const indices = sp.items.flatMap((x, i) => (x.tipo === "partida" ? [i] : []));
    // Union-find over the rows, joined by the keys they share (the smallest row is the root).
    const padre = new Map<number, number>(indices.map((i) => [i, i]));
    const raiz = (i: number): number => {
      let r = i;
      while (padre.get(r) !== r) r = padre.get(r)!;
      return r;
    };
    const visto = new Map<string, number>();
    for (const i of indices) {
      const p = sp.items[i] as ItemPartida;
      const base = `${caps[i] ?? ""}|${norma(p.unidad)}`;
      const claves = [`${base}|t|${norma(p.codigo)}|${norma(p.descripcion)}`, ...(p.origenId ? [`${base}|o|${p.origenId}`] : [])];
      for (const k of claves) {
        const j = visto.get(k);
        if (j === undefined) {
          visto.set(k, i);
          continue;
        }
        const a = raiz(i);
        const b = raiz(j);
        if (a !== b) padre.set(Math.max(a, b), Math.min(a, b));
      }
    }
    const grupos = new Map<number, number[]>();
    for (const i of indices) {
      const r = raiz(i);
      grupos.set(r, [...(grupos.get(r) ?? []), i]);
    }
    const nombre = new Map(sp.items.filter((x) => x.tipo === "titulo").map((x) => [x.id, x.descripcion]));
    for (const [, lista] of [...grupos].sort((a, b) => a[0] - b[0])) {
      if (lista.length < 2) continue;
      const cap = caps[lista[0]];
      out.push({ spId: sp.id, capituloId: cap, capitulo: cap ? nombre.get(cap) ?? "" : "", partidas: lista.map((i) => sp.items[i] as ItemPartida) });
    }
  }
  return out;
}

/** What is known of each copy to plan the join. */
export interface InfoCopia {
  /** The quantity the budget uses, and whether it comes from the model elements. */
  metrado: number;
  delModelo: boolean;
  /** How it measures its elements (null: it doesn't). */
  medicion: Pick<Medicion, "campo" | "campoLabel" | "formula"> | null;
  elementos: ElementoVinculado[];
  /** What keeps it by its id elsewhere (Compras, Control de Obra, a progress cut): it can stay, never go. */
  enUso: string[];
  /** Set to «metrado escrito» by a person: its typed quantity counts even when it is 0. */
  manual?: boolean;
  /** What its manual metrado lines add (they count when the quantity isn't typed). */
  lineas?: number;
}

export interface PlanUnion {
  /** The row that stays. */
  conservar: string;
  /** The rows that go: their elements and their share in the activities pass to `conservar`. */
  quitar: string[];
  /** Copies left out: by the person, or because another one that is used elsewhere stays. */
  fuera: { id: string; motivo: string }[];
  /** Why the copies can't be joined (nothing happens to the group). */
  bloqueo: string | null;
  /** One copy per different analysis (empty when they are all the same). */
  variantes: string[];
  /** The copy whose analysis the row keeps. */
  analisisDe: string;
  elementosAMover: ElementoVinculado[];
  /** Elements that were in two copies with a different quantity or build day: the row's stays. */
  distintos: number;
  /** The joined quantity, and whether it comes from the model. */
  metrado: number;
  delModelo: boolean;
  /** The typed quantity the row takes (the sum), when none comes from the model. */
  metradoEscrito: number | null;
  /** Each joined copy's part of the quantity: the activities' % of it are recomputed with these. */
  pesos: Map<string, number>;
  /** The copy whose way of measuring the row takes, when the row itself has none (null: nothing to copy). */
  copiarMedicion: string | null;
}

const firmaMedicion = (m: InfoCopia["medicion"]) => (m?.campo ? `${m.campo}|${JSON.stringify(m.formula ?? null)}` : "");

/** «A», «A» y «B», «A», «B» y «C». */
export function enLista(nombres: string[]): string {
  return nombres.length < 2 ? nombres.join("") : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/** The analysis of a partida, to tell whether two copies have the same one (the order of its lines aside). */
export function firmaAnalisis(p: Pick<ItemPartida, "rendimiento" | "jornada" | "componentes">): string {
  const lineas = p.componentes.map((c) => JSON.stringify([c.tipo, c.id, c.cuadrilla ?? null, c.cantidad])).sort();
  return JSON.stringify([p.rendimiento, p.jornada, lineas]);
}

function igualCantidad(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 1e-9;
}

/**
 * How a group would be joined: which row stays (the first one, or the one another extension uses),
 * which go, what moves and what would stop it (copies that measure differently, or one with a typed
 * quantity while another takes it from the model).
 */
export function planUnion(
  grupo: GrupoRepetido,
  info: Map<string, InfoCopia>,
  opciones: { dejarFuera?: ReadonlySet<string>; analisisDe?: string | null } = {},
  nombreDe: (id: string) => string = (id) => id
): PlanUnion {
  const fuera: PlanUnion["fuera"] = [];
  const dentro: ItemPartida[] = [];
  let usada: ItemPartida | null = null;
  for (const p of grupo.partidas) {
    if (opciones.dejarFuera?.has(p.id)) {
      fuera.push({ id: p.id, motivo: "Usted la dejó separada." });
      continue;
    }
    const enUso = info.get(p.id)?.enUso ?? [];
    if (enUso.length) {
      if (usada) {
        fuera.push({ id: p.id, motivo: `No se puede quitar: ${enUso.join("; ")}.` });
        continue;
      }
      usada = p;
    }
    dentro.push(p);
  }
  const conservar = (usada ?? dentro[0] ?? grupo.partidas[0]).id;
  const quitar = dentro.filter((p) => p.id !== conservar).map((p) => p.id);
  const de = (id: string): InfoCopia => info.get(id) ?? { metrado: 0, delModelo: false, medicion: null, elementos: [], enUso: [] };

  // A copy that measures its elements, one with elements it doesn't measure, and an empty one
  // (no elements, no measure): the empty one joins any of them.
  const mide = (id: string) => !!de(id).medicion?.campo;
  const miden = dentro.filter((p) => mide(p.id));
  const etiqueta = (id: string) => de(id).medicion?.campoLabel || "un dato del modelo";
  let bloqueo: string | null = null;
  if (dentro.length > 1) {
    const formas = new Set(miden.map((p) => firmaMedicion(de(p.id).medicion)));
    const sinMedir = dentro.filter((p) => !mide(p.id) && de(p.id).elementos.length > 0);
    if (formas.size > 1) {
      const lista = miden.map((p) => `${nombreDe(p.id)}: ${etiqueta(p.id)}`);
      bloqueo = `Miden sus elementos de forma distinta (${lista.join("; ")}). Iguale la forma de medir en el panel «Modelo BIM» antes de unirlas.`;
    } else if (miden.length && sinMedir.length) {
      bloqueo = `${sinMedir.map((p) => nombreDe(p.id)).join(", ")} tiene elementos del modelo sin medir y ${miden.map((p) => nombreDe(p.id)).join(", ")} los mide con ${etiqueta(miden[0].id)}. Mídalos igual en el panel «Modelo BIM» antes de unirlas.`;
    } else {
      const modelo = dentro.filter((p) => de(p.id).delModelo);
      const escritas = dentro.filter((p) => !de(p.id).delModelo && (de(p.id).metrado !== 0 || de(p.id).manual));
      if (modelo.length && escritas.length) {
        bloqueo = `${escritas.map((p) => nombreDe(p.id)).join(", ")} tiene el metrado escrito a mano y ${modelo.map((p) => nombreDe(p.id)).join(", ")} lo toma del modelo. Deje una sola forma antes de unirlas.`;
      }
    }
  }
  const copiarMedicion = miden.length && !mide(conservar) ? miden[0].id : null;

  // One choice per distinct analysis, in the budget's order; the row that stays stands for its own.
  const conservada = dentro.find((p) => p.id === conservar);
  const vistas = new Map<string, string>();
  for (const p of conservada ? [conservada, ...dentro] : dentro) if (!vistas.has(firmaAnalisis(p))) vistas.set(firmaAnalisis(p), p.id);
  const posicion = new Map(dentro.map((p, i) => [p.id, i]));
  const variantes = vistas.size > 1 ? [...vistas.values()].sort((a, b) => posicion.get(a)! - posicion.get(b)!) : [];
  const elegida = dentro.find((p) => p.id === opciones.analisisDe) ?? conservada;
  const analisisDe = elegida ? vistas.get(firmaAnalisis(elegida))! : conservar;

  const finales = new Map(de(conservar).elementos.map((e) => [e.ifcGuid, e]));
  const elementosAMover: ElementoVinculado[] = [];
  let distintos = 0;
  for (const id of quitar) {
    for (const e of de(id).elementos) {
      const ya = finales.get(e.ifcGuid);
      if (ya) {
        if (!igualCantidad(ya.cantidad, e.cantidad) || (ya.ejecutado ?? null) !== (e.ejecutado ?? null)) distintos++;
        continue;
      }
      finales.set(e.ifcGuid, e);
      elementosAMover.push(e);
    }
  }

  const delModelo = dentro.some((p) => de(p.id).delModelo);
  const conteo = (miden[0] ? de(miden[0].id).medicion?.campo : null) === CONTEO;
  // The manual lines of every copy pass to the row that stays, and add to its elements.
  const lineas = dentro.reduce((s, p) => s + (de(p.id).lineas ?? 0), 0);
  const metrado = delModelo
    ? redondear((conteo ? finales.size : [...finales.values()].reduce((s, e) => s + (e.cantidad ?? 0), 0)) + lineas, 4)
    : redondear(dentro.reduce((s, p) => s + de(p.id).metrado, 0), 4);
  const metradoEscrito = !delModelo && quitar.length ? metrado : null;

  const base = dentro.map((p) => ({ id: p.id, m: de(p.id).metrado, n: de(p.id).elementos.length }));
  const peso = base.every((b) => b.m > 0) ? (b: (typeof base)[number]) => b.m : base.every((b) => b.n > 0) ? (b: (typeof base)[number]) => b.n : () => 1;
  const total = base.reduce((s, b) => s + peso(b), 0) || 1;
  const pesos = new Map(base.map((b) => [b.id, peso(b) / total]));

  return { conservar, quitar, fuera, bloqueo, variantes, analisisDe, elementosAMover, distintos, metrado, delModelo, metradoEscrito, pesos, copiarMedicion };
}

export interface UnionDocumento {
  conservar: string;
  quitar: string[];
  /** The copy whose analysis (rendimiento, jornada and lines) the row keeps. */
  analisisDe: string;
  metradoEscrito: number | null;
}

/** The budget with each group in one row: the others removed, the chosen analysis, the summed typed quantity and every copy's manual lines. */
export function unirEnDocumento(doc: PresupuestoDoc, uniones: UnionDocumento[]): PresupuestoDoc {
  const todas = new Map<string, ItemPartida>();
  for (const sp of doc.subpresupuestos) for (const x of sp.items) if (x.tipo === "partida") todas.set(x.id, x);
  const salen = new Set(uniones.flatMap((u) => u.quitar));
  const quedan = new Map(uniones.map((u) => [u.conservar, u]));
  return {
    ...doc,
    subpresupuestos: doc.subpresupuestos.map((sp) => {
      if (!sp.items.some((x) => salen.has(x.id) || quedan.has(x.id))) return sp;
      return {
        ...sp,
        items: sp.items
          .filter((x) => !salen.has(x.id))
          .map((x) => {
            const u = quedan.get(x.id);
            if (!u || x.tipo !== "partida") return x;
            const fuente = u.analisisDe !== x.id ? todas.get(u.analisisDe) : undefined;
            const next: ItemPartida = { ...x };
            if (fuente) {
              next.rendimiento = fuente.rendimiento;
              next.jornada = fuente.jornada;
              next.componentes = fuente.componentes.map((c) => ({ ...c }));
              if (fuente.rendimientoRef) next.rendimientoRef = { ...fuente.rendimientoRef };
              else delete next.rendimientoRef;
            }
            if (u.metradoEscrito !== null) next.metrado = u.metradoEscrito;
            const lineas = [x, ...u.quitar.map((id) => todas.get(id))].flatMap((p) => p?.lineasMetrado ?? []);
            if (lineas.length) next.lineasMetrado = unicas(lineas);
            return next;
          }),
      };
    }),
  };
}

/** Lines keep their ids; one repeated (a pasted copy of the partida) gets a new one. */
function unicas(lineas: LineaMetrado[]): LineaMetrado[] {
  const vistas = new Set<string>();
  return lineas.map((l) => {
    let id = l.id;
    for (let k = 2; vistas.has(id); k++) id = `${l.id.slice(0, 58)}-${k}`;
    vistas.add(id);
    return { ...l, id };
  });
}

export interface UnionProgramacion {
  conservar: string;
  quitar: string[];
  /** Each joined copy's part of the quantity (kept row included). */
  pesos: Map<string, number>;
  /** The partida's name, for the packages' history. */
  nombre?: string;
}

/** A package's history keeps its last changes only. */
const MAX_HISTORIAL = 200;

/** A recomputed %: never above what it was worth (4 decimals, rounded down), never 0. */
const pctUnido = (p: number) => Math.min(100, Math.max(0.0001, Math.floor(p * 10000 + 1e-6) / 10000));

/**
 * The schedule after the join: an activity's % of a copy becomes its part of the joined row
 * (% × the copy's part of the quantity, added when it had several copies), so no partida goes
 * over 100 %; the partida tasks of the copies go to the row (its own task wins), and their
 * predecessors point to it.
 */
export function unirEnProgramacion(
  prog: Programacion,
  uniones: UnionProgramacion[],
  /** YYYY-MM-DD: each package that changes gets a line in its history (who is set by the server). */
  fecha?: string
): { prog: Programacion; actividades: number; tareas: number } {
  const union = new Map<string, UnionProgramacion>();
  for (const u of uniones) if (u.quitar.length) for (const id of [u.conservar, ...u.quitar]) union.set(id, u);
  if (!union.size) return { prog, actividades: 0, tareas: 0 };
  const parte = (u: UnionProgramacion, id: string) => u.pesos.get(id) ?? 0;

  const asignaciones = (lista: Asignacion[]): Asignacion[] => {
    if (!lista.some((a) => union.has(a.partida))) return lista;
    const out: Asignacion[] = [];
    const donde = new Map<string, number>();
    for (const a of lista) {
      const u = union.get(a.partida);
      if (!u) {
        out.push(a);
        continue;
      }
      const pct = a.pct * parte(u, a.partida);
      const k = donde.get(u.conservar);
      if (k === undefined) {
        donde.set(u.conservar, out.length);
        out.push({ partida: u.conservar, pct });
      } else out[k] = { ...out[k], pct: out[k].pct + pct };
    }
    return out.map((a) => (donde.has(a.partida) ? { ...a, pct: pctUnido(a.pct) } : a));
  };

  let actividades = 0;
  const conUnion = <T extends Actividad>(a: T): T => {
    const nuevas = asignaciones(a.asignaciones);
    const tocaRetiros = a.retiros?.some((r) => union.has(r.partida));
    if (nuevas === a.asignaciones && !tocaRetiros) return a;
    actividades++;
    const next = { ...a, asignaciones: nuevas };
    if (tocaRetiros) {
      next.retiros = a.retiros!.map((r) => {
        const u = union.get(r.partida);
        return u ? { ...r, partida: u.conservar, pct: pctUnido(r.pct * parte(u, r.partida)) } : r;
      });
    }
    if (fecha) {
      const tocadas = new Set([...a.asignaciones, ...(a.retiros ?? [])].map((x) => union.get(x.partida)).filter((u): u is UnionProgramacion => !!u));
      const nombres = enLista([...tocadas].map((u) => `«${u.nombre || u.conservar}»`));
      const texto =
        tocadas.size === 1
          ? `Unión de partidas repetidas: ${nombres} quedó en una sola fila; su % es ahora su parte de esa fila.`
          : `Unión de partidas repetidas: ${nombres} quedaron en una sola fila cada una; el % de cada una es ahora su parte de esa fila.`;
      next.historial = [...(a.historial ?? []), { accion: "datos" as const, fecha, por: "", texto: texto.length > 300 ? `${texto.slice(0, 299)}…` : texto }].slice(-MAX_HISTORIAL);
    }
    return next;
  };

  const salen = new Map<string, string>();
  for (const u of uniones) for (const id of u.quitar) salen.set(id, u.conservar);
  let tareas = 0;
  const antes = prog.tareas ?? {};
  let nuevasTareas = antes;
  const tocaTareas = Object.keys(antes).some((id) => salen.has(id)) || Object.values(antes).some((t) => t.predecesoras?.some((d) => salen.has(d.id)));
  if (tocaTareas) {
    const next: Record<string, TareaProgramada> = {};
    for (const [id, t] of Object.entries(antes)) if (!salen.has(id)) next[id] = t;
    for (const u of uniones) {
      const de = u.quitar.find((id) => antes[id]);
      if (de && !next[u.conservar]) next[u.conservar] = antes[de];
    }
    for (const [id, t] of Object.entries(next)) {
      if (!t.predecesoras?.some((d) => salen.has(d.id))) continue;
      const vistas = new Set<string>();
      const predecesoras = t.predecesoras
        .map((d) => ({ ...d, id: salen.get(d.id) ?? d.id }))
        .filter((d) => {
          if (d.id === id || vistas.has(d.id)) return false;
          vistas.add(d.id);
          return true;
        });
      next[id] = { ...t, predecesoras };
    }
    const ids = new Set([...Object.keys(antes), ...Object.keys(next)]);
    for (const id of ids) if (antes[id] !== next[id]) tareas++;
    nuevasTareas = next;
  }

  const acts = prog.actividades?.map(conUnion);
  const anuladas = prog.anuladas?.map(conUnion);
  if (!actividades && !tareas) return { prog, actividades: 0, tareas: 0 };
  return {
    prog: { ...prog, tareas: nuevasTareas, ...(acts ? { actividades: acts } : {}), ...(anuladas ? { anuladas } : {}) },
    actividades,
    tareas,
  };
}
