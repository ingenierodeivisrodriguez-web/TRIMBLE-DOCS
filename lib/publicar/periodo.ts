/** When a periodic publication is due. Days are Colombian days ("AAAA-MM-DD"). Pure. */
import { isoToDisplay } from "../propiedades/values";
import type { Frecuencia } from "./types";

export const FRECUENCIAS: Frecuencia[] = ["manual", "diaria", "semanal", "mensual"];

export const NOMBRE_FRECUENCIA: Record<Frecuencia, string> = { manual: "Al abrir la extensión", diaria: "Cada día", semanal: "Cada semana", mensual: "Cada mes" };

/** Today in Colombia (UTC-5, no daylight saving). */
export function hoyEnColombia(ahora: Date): string {
  return new Date(ahora.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

/** The same date one period later; the 31st goes to the last day of a shorter month. */
export function sumarPeriodo(dia: string, frecuencia: Frecuencia, veces = 1): string {
  const [a, m, d] = dia.split("-").map(Number);
  if (frecuencia === "mensual") {
    const ultimo = new Date(Date.UTC(a, m - 1 + veces + 1, 0)).getUTCDate();
    return new Date(Date.UTC(a, m - 1 + veces, Math.min(d, ultimo))).toISOString().slice(0, 10);
  }
  return new Date(Date.UTC(a, m - 1, d + veces * (frecuencia === "semanal" ? 7 : 1))).toISOString().slice(0, 10);
}

/** Whether new versions may be copied today. */
export function vence(p: { frecuencia: Frecuencia; proximaRevision: string | null }, hoy: string): boolean {
  return p.frecuencia === "manual" || !p.proximaRevision || p.proximaRevision <= hoy;
}

/** The next date after today, keeping the rhythm of `dia` (its weekday or day of the month). */
export function siguienteRevision(dia: string, frecuencia: Frecuencia, hoy: string): string {
  let veces = 0;
  let siguiente = dia;
  while (siguiente <= hoy) siguiente = sumarPeriodo(dia, frecuencia, ++veces);
  return siguiente;
}

/** "cada semana, próxima el 30-12-2026"; for "manual", "cada vez que se abre la extensión". */
export function textoFrecuencia(frecuencia: Frecuencia, proxima: string | null): string {
  if (frecuencia === "manual") return "cada vez que se abre la extensión";
  return `${NOMBRE_FRECUENCIA[frecuencia].toLowerCase()}${proxima ? `, próxima el ${isoToDisplay(proxima)}` : ""}`;
}
