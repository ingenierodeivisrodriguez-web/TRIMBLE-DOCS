/**
 * The three tabs of the list (redesign phase 2, 04-12-2026): «Mis pendientes»
 * (open flows with files waiting for the caller's step), «Todos los flujos»
 * (every flow the caller sees) and «Cerrados» (closed by their last decision,
 * or deactivated). The dashboard cards count and filter inside the open tab.
 */
import type { FilaFlujo } from "./lista";

export type Vista = "pendientes" | "todos" | "cerrados";

type FilaVista = Pick<FilaFlujo, "cierre" | "porRevisar"> & { flujo: Pick<FilaFlujo["flujo"], "activo"> };

/** Closed by its last decision, or deactivated: nothing more is decided in it. */
export function esCerrado(f: FilaVista): boolean {
  return !!f.cierre || !f.flujo.activo;
}

export function filasDeVista<T extends FilaVista>(filas: T[], vista: Vista): T[] {
  if (vista === "pendientes") return filas.filter((f) => !esCerrado(f) && f.porRevisar > 0);
  if (vista === "cerrados") return filas.filter(esCerrado);
  return filas;
}

/** What each tab shows next to its name: the files waiting for the caller, and the flows of the other two. */
export function cuentaVistas(filas: FilaVista[]): { pendientes: { flujos: number; archivos: number }; todos: number; cerrados: number } {
  const mias = filasDeVista(filas, "pendientes");
  return {
    pendientes: { flujos: mias.length, archivos: mias.reduce((n, f) => n + f.porRevisar, 0) },
    todos: filas.length,
    cerrados: filasDeVista(filas, "cerrados").length,
  };
}

/** The tab shown on opening: «Mis pendientes» when something waits for the caller, otherwise «Todos los flujos». */
export function vistaInicial(filas: FilaVista[]): Vista {
  return filasDeVista(filas, "pendientes").length ? "pendientes" : "todos";
}
