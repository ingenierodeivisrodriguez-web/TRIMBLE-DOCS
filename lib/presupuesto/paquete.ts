// The package editor's arithmetic: how much of each partida is still free, what part of its
// quantity and cost an activity (the drawing's "paquete") takes, the 100 % rule when it is
// applied, and the reason kept for every partida taken out. Pure: the screen and the server use it.
import { redondear } from "./calc";
import type { Actividad, ActividadAnulada, EventoPaquete, Programacion } from "./types";

const EPS = 1e-6;

/** What the editor needs of a partida of the budget. */
export interface PartidaReparto {
  numero: string;
  descripcion: string;
  unidad: string;
  metrado: number;
  /** Its cost (metrado × unit cost). */
  parcial: number;
}

export interface OtraAsignacion {
  actividad: string;
  nombre: string;
  pct: number;
}

/** By partida: the % all activities but `excluir` take, and which ones. */
export function asignadoPorPartida(actividades: readonly Actividad[], excluir?: string): Map<string, { pct: number; otras: OtraAsignacion[] }> {
  const out = new Map<string, { pct: number; otras: OtraAsignacion[] }>();
  for (const a of actividades) {
    if (a.id === excluir) continue;
    for (const x of a.asignaciones) {
      const e = out.get(x.partida) ?? { pct: 0, otras: [] };
      e.pct = redondear(e.pct + x.pct, 4);
      e.otras.push({ actividad: a.id, nombre: a.nombre, pct: x.pct });
      out.set(x.partida, e);
    }
  }
  return out;
}

/** The % of a partida still free for an activity (what the others don't take), never below 0. */
export function disponible(actividades: readonly Actividad[], partida: string, excluir?: string): number {
  const otras = asignadoPorPartida(actividades, excluir).get(partida)?.pct ?? 0;
  return Math.max(redondear(100 - otras, 4), 0);
}

export interface FilaReparto {
  partida: string;
  /** null: the partida is no longer in the budget. */
  info: PartidaReparto | null;
  pct: number;
  /** Its part of the metrado and of the cost. */
  cantidad: number;
  monto: number;
  /** % of the partida free after this activity (negative: over 100 %). */
  saldo: number;
  /** Where the rest of it is. */
  otras: OtraAsignacion[];
}

/** The partidas of an activity with its part of each, and its total cost. */
export function repartoActividad(
  actividad: Pick<Actividad, "id" | "asignaciones">,
  actividades: readonly Actividad[],
  partidas: ReadonlyMap<string, PartidaReparto>
): { filas: FilaReparto[]; total: number } {
  const otras = asignadoPorPartida(actividades, actividad.id);
  let total = 0;
  const filas = actividad.asignaciones.map((x) => {
    const info = partidas.get(x.partida) ?? null;
    const o = otras.get(x.partida);
    const monto = info ? redondear((info.parcial * x.pct) / 100, 2) : 0;
    total += monto;
    return {
      partida: x.partida,
      info,
      pct: x.pct,
      cantidad: info ? redondear((info.metrado * x.pct) / 100, 4) : 0,
      monto,
      saldo: redondear(100 - (o?.pct ?? 0) - x.pct, 4),
      otras: o?.otras ?? [],
    };
  });
  return { filas, total: redondear(total, 2) };
}

/** Total % of each partida over all activities. */
function totales(prog: Pick<Programacion, "actividades"> | null): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of prog?.actividades ?? []) for (const x of a.asignaciones) out.set(x.partida, redondear((out.get(x.partida) ?? 0) + x.pct, 4));
  return out;
}

/**
 * Partidas over 100 % after a save that got worse than before. Schedules saved before the rule was
 * checked may already be over: they can still be saved while no partida climbs higher.
 */
export function excesosRegla100(antes: Pick<Programacion, "actividades"> | null, despues: Pick<Programacion, "actividades">): { partida: string; pct: number }[] {
  const previo = totales(antes);
  const out: { partida: string; pct: number }[] = [];
  for (const [partida, pct] of totales(despues)) {
    if (pct > 100 + EPS && pct > (previo.get(partida) ?? 0) + EPS) out.push({ partida, pct });
  }
  return out;
}

/** The partidas the edited activity no longer has (they need a reason). */
export function partidasQuitadas(original: Pick<Actividad, "asignaciones">, borrador: Pick<Actividad, "asignaciones">): { partida: string; pct: number }[] {
  const quedan = new Set(borrador.asignaciones.map((x) => x.partida));
  return original.asignaciones.filter((x) => !quedan.has(x.partida)).map((x) => ({ partida: x.partida, pct: x.pct }));
}

const MAX_HISTORIAL = 200;
const corto = (t: string) => t.trim().slice(0, 300);

/** What changed between the saved package and the edited one, as history events. */
export function eventosDeEdicion(original: Actividad | undefined, borrador: Actividad, motivos: Readonly<Record<string, string>>, por: string, hoy: string): EventoPaquete[] {
  const ev = (e: Omit<EventoPaquete, "fecha" | "por">): EventoPaquete => ({ ...e, fecha: hoy, por });
  if (!original) return [ev({ accion: "datos", texto: "Creó el paquete" }), ...borrador.asignaciones.map((x) => ev({ accion: "agrego", partida: x.partida, despues: x.pct }))];
  const out: EventoPaquete[] = [];
  const antes = new Map(original.asignaciones.map((x) => [x.partida, x.pct]));
  for (const x of borrador.asignaciones) {
    const a = antes.get(x.partida);
    if (a === undefined) out.push(ev({ accion: "agrego", partida: x.partida, despues: x.pct }));
    else if (Math.abs(a - x.pct) > EPS) out.push(ev({ accion: "cambio", partida: x.partida, antes: a, despues: x.pct }));
  }
  for (const q of partidasQuitadas(original, borrador)) out.push(ev({ accion: "quito", partida: q.partida, antes: q.pct, motivo: corto(motivos[q.partida] ?? "") }));
  const datos: string[] = [];
  if (original.nombre !== borrador.nombre) datos.push(`Nombre «${original.nombre}» → «${borrador.nombre}»`);
  if (original.duracion !== borrador.duracion) datos.push(`Duración ${original.duracion ?? "estimada"} → ${borrador.duracion ?? "estimada"} d`);
  if (original.inicio !== borrador.inicio) datos.push(`No antes de ${original.inicio ?? "—"} → ${borrador.inicio ?? "—"}`);
  const deps = (a: Actividad) => (a.predecesoras ?? []).map((d) => `${d.id}${d.tipo}${d.desfase}`).join(";");
  if (deps(original) !== deps(borrador)) datos.push("Cambió las predecesoras");
  if (datos.length) out.push(ev({ accion: "datos", texto: datos.join(" · ").slice(0, 300) }));
  return out;
}

/** A package's history, with the removals saved before the history existed. */
export function historialDe(a: Pick<Actividad, "historial" | "retiros">): EventoPaquete[] {
  const viejos = (a.retiros ?? []).map((r): EventoPaquete => ({ accion: "quito", fecha: r.fecha, por: r.por, partida: r.partida, antes: r.pct, motivo: r.motivo }));
  return [...viejos, ...(a.historial ?? [])];
}

/**
 * Puts the edited activity in the schedule. Every partida taken out needs a reason, kept in the
 * activity with who and when; no partida may end over 100 % (counting all activities).
 */
export function aplicarPaquete(
  prog: Programacion,
  borrador: Actividad,
  motivos: Readonly<Record<string, string>>,
  por: string,
  hoy: string
): { prog: Programacion } | { error: string } {
  const actividades = prog.actividades ?? [];
  const original = actividades.find((a) => a.id === borrador.id);
  const quitadas = original ? partidasQuitadas(original, borrador) : [];
  const sinMotivo = quitadas.filter((q) => !(motivos[q.partida] ?? "").trim());
  if (sinMotivo.length) return { error: `Escriba el motivo para quitar ${sinMotivo.length === 1 ? "la partida" : `las ${sinMotivo.length} partidas`} que desmarcó: queda en el historial.` };
  const otras = asignadoPorPartida(actividades, borrador.id);
  for (const x of borrador.asignaciones) {
    if (!(x.pct > 0)) return { error: "Cada partida marcada necesita un % mayor que 0; desmárquela si no va en el paquete." };
    const total = redondear((otras.get(x.partida)?.pct ?? 0) + x.pct, 4);
    if (total > 100 + EPS) return { error: `Regla del 100 %: con este paquete una partida quedaría en ${total} %. Bájele el % o quítela de otro paquete.` };
  }
  const historial = [...(original?.historial ?? []), ...eventosDeEdicion(original, borrador, motivos, por, hoy)].slice(-MAX_HISTORIAL);
  const final: Actividad = { ...borrador, ...(original?.retiros ? { retiros: original.retiros } : {}), ...(historial.length ? { historial } : {}) };
  if (!original?.retiros) delete final.retiros;
  if (!historial.length) delete final.historial;
  return { prog: { ...prog, actividades: original ? actividades.map((a) => (a.id === borrador.id ? final : a)) : [...actividades, final] } };
}

/**
 * Annuls a package: it leaves the schedule (its % of each partida is freed) but is kept with the
 * reason, who and when, and the links other packages had to it, to reactivate it as it was.
 */
export function anularPaquete(prog: Programacion, id: string, motivo: string, por: string, hoy: string): { prog: Programacion } | { error: string } {
  const actividades = prog.actividades ?? [];
  const a = actividades.find((x) => x.id === id);
  if (!a) return { error: "El paquete ya no está en la programación." };
  if (!motivo.trim()) return { error: "Escriba el motivo para anular el paquete: queda en el historial." };
  const sucesoras: { actividad: string; dep: NonNullable<Actividad["predecesoras"]>[number] }[] = [];
  const resto = actividades
    .filter((x) => x.id !== id)
    .map((x) => {
      const deps = x.predecesoras ?? [];
      const suyas = deps.filter((d) => d.id === id);
      if (!suyas.length) return x;
      for (const dep of suyas) sucesoras.push({ actividad: x.id, dep });
      const quedan = deps.filter((d) => d.id !== id);
      const y: Actividad = { ...x, predecesoras: quedan };
      if (!quedan.length) delete y.predecesoras;
      return y;
    });
  const historial = [...(a.historial ?? []), { accion: "anulo" as const, fecha: hoy, por, motivo: corto(motivo) }].slice(-MAX_HISTORIAL);
  const anulada: ActividadAnulada = { ...a, historial, anulacion: { motivo: corto(motivo), fecha: hoy, por, sucesoras } };
  return { prog: { ...prog, actividades: resto, anuladas: [...(prog.anuladas ?? []), anulada] } };
}

/** Puts an annulled package back, with its partidas and links, if its EDT node exists and the 100 % rule allows it. */
export function reactivarPaquete(prog: Programacion, id: string, por: string, hoy: string): { prog: Programacion } | { error: string } {
  const a = (prog.anuladas ?? []).find((x) => x.id === id);
  if (!a) return { error: "Ese paquete ya no está entre los anulados." };
  if (!(prog.edt ?? []).some((n) => n.id === a.nodo)) return { error: "El grupo de la EDT donde estaba ese paquete ya no existe: créelo de nuevo antes de reactivarlo." };
  const actividades = prog.actividades ?? [];
  const otras = asignadoPorPartida(actividades);
  for (const x of a.asignaciones) {
    const total = redondear((otras.get(x.partida)?.pct ?? 0) + x.pct, 4);
    if (total > 100 + EPS) return { error: `Regla del 100 %: al reactivarlo una partida quedaría en ${total} %. Libere ese % en otro paquete primero.` };
  }
  const { anulacion, ...resto } = a;
  const ids = new Set(actividades.map((x) => x.id));
  const deps = (resto.predecesoras ?? []).filter((d) => ids.has(d.id));
  const activa: Actividad = { ...resto, historial: [...(resto.historial ?? []), { accion: "reactivo" as const, fecha: hoy, por }].slice(-MAX_HISTORIAL) };
  if (deps.length) activa.predecesoras = deps;
  else delete activa.predecesoras;
  const conEnlaces = actividades.map((x) => {
    const vuelven = anulacion.sucesoras.filter((s) => s.actividad === x.id && !(x.predecesoras ?? []).some((d) => d.id === id)).map((s) => s.dep);
    return vuelven.length ? { ...x, predecesoras: [...(x.predecesoras ?? []), ...vuelven] } : x;
  });
  const anuladas = (prog.anuladas ?? []).filter((x) => x.id !== id);
  const out: Programacion = { ...prog, actividades: [...conEnlaces, activa], anuladas };
  if (!anuladas.length) delete out.anuladas;
  return { prog: out };
}
