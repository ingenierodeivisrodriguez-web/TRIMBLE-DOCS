// The 4D player «Por secuencia» (22-12-2026): while some activity still has a
// provisional duration (nobody typed one and no partida with quantity and
// rendimiento estimates it, so the schedule gives it 1 day), its dates are not
// real. The player then walks steps instead of days: each activity takes a step
// from its predecessors alone (durations and lags don't count), and each step
// is named after the floor most of its activities are on. Pure logic.
import type { TipoDependencia } from "./types";

export type Modo4D = "secuencia" | "fechas";

/** A row that is an activity with a provisional duration: nothing typed, nothing to estimate it from (the schedule gives it 1 day). */
export function esProvisional(f: { tipo: string; vacia?: boolean; estimada: boolean; estimacion: number | null }): boolean {
  return f.tipo === "partida" && !f.vacia && f.estimada && f.estimacion === null;
}

/** The mode the player starts in: by sequence while some activity's duration is provisional (its 1 day moves every date after it). */
export function modoAutomatico(provisionales: number): Modo4D {
  return provisionales > 0 ? "secuencia" : "fechas";
}

/**
 * Each activity's step (from 1), from its predecessors among these rows:
 * without any, step 1; after a «fin a comienzo» predecessor, one step after
 * it; with any other kind of link, the same step as it. A predecessor that
 * closes a loop is ignored. The steps come out without gaps.
 */
export function pasosDeSecuencia(filas: readonly { id: string; predecesoras: readonly { id: string; tipo: TipoDependencia }[] }[]): Map<string, number> {
  const porId = new Map(filas.map((f) => [f.id, f]));
  const pasos = new Map<string, number>();
  const enCamino = new Set<string>();
  const paso = (id: string): number => {
    const ya = pasos.get(id);
    if (ya !== undefined) return ya;
    enCamino.add(id);
    let p = 1;
    for (const d of porId.get(id)!.predecesoras) {
      if (d.id === id || !porId.has(d.id) || enCamino.has(d.id)) continue;
      p = Math.max(p, paso(d.id) + (d.tipo === "FC" ? 1 : 0));
    }
    enCamino.delete(id);
    pasos.set(id, p);
    return p;
  };
  for (const f of filas) paso(f.id);
  return pasos;
}

/**
 * The name of each step (index 0 is step 1): the floor (EDT node of type
 * «nivel») most of its activities are on, or their package when they have no
 * floor; on a tie, the one that comes first in the schedule. `nodo` gives an
 * EDT node's name and type.
 */
export function nombresDePasos(
  filas: readonly { id: string; ancestros: readonly string[] }[],
  pasos: ReadonlyMap<string, number>,
  nodo: (id: string) => { nombre: string; tipo?: string } | undefined
): string[] {
  const total = Math.max(0, ...pasos.values());
  const cuentas: Map<string, number>[] = Array.from({ length: total }, () => new Map());
  for (const f of filas) {
    const k = pasos.get(f.id);
    if (!k) continue;
    let nombre = "";
    for (let i = f.ancestros.length - 1; i >= 0 && !nombre; i--) {
      const n = nodo(f.ancestros[i]);
      if (n?.tipo === "nivel") nombre = n.nombre;
    }
    if (!nombre && f.ancestros.length) nombre = nodo(f.ancestros[f.ancestros.length - 1])?.nombre ?? "";
    if (!nombre) continue;
    const c = cuentas[k - 1];
    c.set(nombre, (c.get(nombre) ?? 0) + 1);
  }
  // A Map keeps the order names were first seen in, so a tie goes to the first in the schedule.
  return cuentas.map((c) => [...c.entries()].reduce<[string, number]>((m, e) => (e[1] > m[1] ? e : m), ["", 0])[0]);
}

/** A step's key where the player and the simulation expect a date: fixed width, so keys sort like their steps. */
export function clavePaso(paso: number): string {
  return `paso-${String(paso).padStart(5, "0")}`;
}

/** These rows with their step as start and finish (as keys), for the 4D simulation; rows without a step are left out. */
export function filasPorPaso<T extends { id: string; inicio: string; fin: string }>(filas: readonly T[], pasos: ReadonlyMap<string, number>): T[] {
  return filas.flatMap((f) => {
    const k = pasos.get(f.id);
    return k ? [{ ...f, inicio: clavePaso(k), fin: clavePaso(k) }] : [];
  });
}
