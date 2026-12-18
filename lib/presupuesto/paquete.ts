// The package editor's arithmetic: how much of each partida is still free, what part of its
// quantity and cost an activity (the drawing's "paquete") takes, the 100 % rule when it is
// applied, and the reason kept for every partida taken out. Pure: the screen and the server use it.
import { redondear } from "./calc";
import type { Actividad, Programacion, RetiroPartida } from "./types";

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
  const nuevos: RetiroPartida[] = quitadas.map((q) => ({ partida: q.partida, pct: q.pct, motivo: motivos[q.partida].trim().slice(0, 300), fecha: hoy, por }));
  const retiros = [...(borrador.retiros ?? original?.retiros ?? []), ...nuevos].slice(-100);
  const final: Actividad = { ...borrador, ...(retiros.length ? { retiros } : {}) };
  if (!retiros.length) delete final.retiros;
  return { prog: { ...prog, actividades: original ? actividades.map((a) => (a.id === borrador.id ? final : a)) : [...actividades, final] } };
}
