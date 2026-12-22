// The assistant's step 3 (21-12-2026): a small Gantt of the activities in
// scope as they would end up with the proposal, its links and total duration.
// «Por secuencia» (22-12-2026) the columns are steps, not days: see secuencia4d.ts.
import { diasEntre, sumarDias } from "./calendario";
import type { FilaGantt } from "./programacion";
import { esProvisional } from "./secuencia4d";
import type { TipoDependencia } from "./types";

export interface BarraMini {
  id: string;
  numero: string;
  nombre: string;
  inicio: string;
  fin: string;
  /** Calendar days from the first start. */
  desde: number;
  /** Calendar days it spans (at least 1). */
  dias: number;
  critica: boolean;
  /** New or changed since the window opened (drawn in violet). */
  cambio: boolean;
  /** Its duration is provisional (the schedule's 1 day: nothing typed, nothing to estimate it from). */
  provisional: boolean;
  /** By sequence, its step (from 1). */
  paso?: number;
  /** Its predecessors among these bars. */
  predecesoras: { id: string; tipo: TipoDependencia }[];
}

export interface MiniGantt {
  inicio: string;
  fin: string;
  /** Working days from the first start to the last finish. */
  habiles: number;
  /** Calendar days shown; by sequence, the steps. */
  dias: number;
  barras: BarraMini[];
  /** «Por secuencia»: each step's name; the bars then sit on steps (`desde` = step − 1, one column wide). */
  pasos?: string[];
}

/** The bars of these activities (their dates already worked out), first start first. Null when none has dates. */
export function miniGantt(filas: FilaGantt[], horasDel: (fecha: string) => number, cambiados: Set<string>): MiniGantt | null {
  const con = filas.filter((f) => f.tipo === "partida" && f.inicio && f.fin);
  if (!con.length) return null;
  const inicio = con.reduce((a, f) => (f.inicio < a ? f.inicio : a), con[0].inicio);
  const fin = con.reduce((a, f) => (f.fin > a ? f.fin : a), con[0].fin);
  const ids = new Set(con.map((f) => f.id));
  let habiles = 0;
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) if (horasDel(d) > 0) habiles++;
  const barras = con
    .map((f) => ({
      id: f.id,
      numero: f.numero,
      nombre: f.descripcion,
      inicio: f.inicio,
      fin: f.fin,
      desde: diasEntre(inicio, f.inicio),
      dias: Math.max(1, diasEntre(f.inicio, f.fin) + 1),
      critica: f.critica,
      cambio: cambiados.has(f.id),
      provisional: esProvisional(f),
      predecesoras: f.predecesoras.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, tipo: p.tipo })),
    }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.numero.localeCompare(b.numero, undefined, { numeric: true }));
  return { inicio, fin, habiles, dias: diasEntre(inicio, fin) + 1, barras };
}

/**
 * The same activities by sequence: each bar on its step, one column wide;
 * every step of `nombres` is a column (the steps come from all the activities
 * in scope, so a column can have none of these bars). Null without steps.
 */
export function miniGanttPasos(filas: FilaGantt[], pasos: ReadonlyMap<string, number>, nombres: string[], cambiados: Set<string>): MiniGantt | null {
  const con = filas.filter((f) => f.tipo === "partida" && pasos.has(f.id));
  if (!con.length || !nombres.length) return null;
  const ids = new Set(con.map((f) => f.id));
  const barras = con
    .map((f) => {
      const paso = pasos.get(f.id)!;
      return {
        id: f.id,
        numero: f.numero,
        nombre: f.descripcion,
        inicio: f.inicio,
        fin: f.fin,
        desde: paso - 1,
        dias: 1,
        critica: f.critica,
        cambio: cambiados.has(f.id),
        provisional: esProvisional(f),
        paso,
        predecesoras: f.predecesoras.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, tipo: p.tipo })),
      };
    })
    .sort((a, b) => a.paso - b.paso || a.numero.localeCompare(b.numero, undefined, { numeric: true }));
  const inicio = con.reduce((a, f) => (f.inicio && f.inicio < a ? f.inicio : a), con[0].inicio);
  const fin = con.reduce((a, f) => (f.fin > a ? f.fin : a), con[0].fin);
  return { inicio, fin, habiles: nombres.length, dias: nombres.length, barras, pasos: nombres };
}
