// The 4D player (21-12-2026): one clock for the assistant's step 3 and for
// Programación's Gantt. It walks the schedule working day by working day
// («Día 3 de 7 · 15-10-2026»); the time line glides between days while the
// model only changes once per day. Pure logic: the hook and the bar use it.
import { diasEntre, fechaCorta, sumarDias } from "./calendario";

/** The days the player walks: the working days from the first start to the last finish. */
export interface Rango4D {
  inicio: string;
  fin: string;
  /** Working days, in order (every calendar day when the range has none). */
  habiles: string[];
}

/** Speeds offered, and how long one working day lasts at 1x. */
export const VELOCIDADES_4D = [1, 2, 4] as const;
export type Velocidad4D = (typeof VELOCIDADES_4D)[number];
export const MS_POR_DIA_4D = 700;

/** The range from `inicio` to `fin` (both included, YYYY-MM-DD); null when it is empty or reversed. */
export function rango4D(inicio: string, fin: string, horasDel: (fecha: string) => number): Rango4D | null {
  if (!inicio || !fin || fin < inicio) return null;
  const todos: string[] = [];
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) todos.push(d);
  const habiles = todos.filter((d) => horasDel(d) > 0);
  return { inicio, fin, habiles: habiles.length ? habiles : todos };
}

/** The range of these activities (their dates already worked out); null when none has dates. */
export function rangoDeActividades(actividades: { inicio: string; fin: string }[], horasDel: (fecha: string) => number): Rango4D | null {
  const con = actividades.filter((a) => a.inicio && a.fin);
  if (!con.length) return null;
  const inicio = con.reduce((m, a) => (a.inicio < m ? a.inicio : m), con[0].inicio);
  const fin = con.reduce((m, a) => (a.fin > m ? a.fin : m), con[0].fin);
  return rango4D(inicio, fin, horasDel);
}

/** Index of the working day of a date: that day, or the last working day before it (a Sunday shows Saturday); clamped to the range. */
export function indiceDe(r: Rango4D, fecha: string): number {
  if (fecha <= r.habiles[0]) return 0;
  let i = 0;
  while (i + 1 < r.habiles.length && r.habiles[i + 1] <= fecha) i++;
  return i;
}

/** The working day at a (possibly fractional) position. */
export function fechaEn(r: Rango4D, posicion: number): string {
  return r.habiles[Math.min(r.habiles.length - 1, Math.max(0, Math.floor(posicion)))];
}

/** «Día 3 de 7 · 15-10-2026». */
export function etiqueta4D(r: Rango4D, posicion: number): string {
  const i = Math.min(r.habiles.length - 1, Math.max(0, Math.floor(posicion)));
  return `Día ${i + 1} de ${r.habiles.length} · ${fechaCorta(r.habiles[i])}`;
}

/**
 * Where the time line goes, in calendar days from the range's start: the middle
 * of the current day, gliding towards the middle of the next working day (over
 * a weekend it crosses the non-working days).
 */
export function desplazamientoDias(r: Rango4D, posicion: number): number {
  const n = r.habiles.length;
  const p = Math.min(n - 1, Math.max(0, posicion));
  const i = Math.floor(p);
  const actual = diasEntre(r.inicio, r.habiles[i]);
  const siguiente = i + 1 < n ? diasEntre(r.inicio, r.habiles[i + 1]) : actual;
  return actual + 0.5 + (p - i) * (siguiente - actual);
}

/** One tick of the clock: `ms` elapsed at `velocidad`. Stops on the last day. */
export function avanzar(r: Rango4D, posicion: number, ms: number, velocidad: number): { posicion: number; terminado: boolean } {
  const ultimo = r.habiles.length - 1;
  const p = posicion + (ms * velocidad) / MS_POR_DIA_4D;
  return p >= ultimo ? { posicion: ultimo, terminado: true } : { posicion: p, terminado: false };
}
