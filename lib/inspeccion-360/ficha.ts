// The point's sheet in three tabs (08-12-2026, the owner's request: not so much stacked in the menu):
// «360° y Mapa» (photo, comparison, floor map, photos by date), «Elementos (IA)» (the model elements
// and the AI's proposals) and «Acciones» (this point's actions). Pure rules: which tab opens, the
// counters on the tabs and the order of the point's actions.

import { type Accion, type EstadoAccion, filtrarAcciones } from "./acciones";
import { capturasComparables } from "./comparar";
import type { CapturaVista } from "./types";

export const PESTANAS_FICHA = ["foto", "elementos", "acciones"] as const;
export type PestanaFicha = (typeof PESTANAS_FICHA)[number];

/**
 * The tab a point opens on: arriving by walking from another point's photo, or from the list of
 * actions (the photo and the action's form open there), «360° y Mapa»; otherwise the last tab the
 * person used, so moving between points keeps what they were looking at.
 */
export function pestanaInicial(entrada: object | null | undefined, ultima: PestanaFicha | null): PestanaFicha {
  if (entrada) return "foto";
  return ultima ?? "foto";
}

/** How many of the point's actions are in each state (cancelled ones not counted). */
export function contarAcciones(lista: readonly Pick<Accion, "estado" | "anulada">[]): Record<EstadoAccion | "todas" | "pendientes", number> {
  const vivas = lista.filter((a) => !a.anulada);
  const de = (e: EstadoAccion) => vivas.filter((a) => a.estado === e).length;
  const c = { todas: vivas.length, abierta: de("abierta"), en_proceso: de("en_proceso"), cerrada: de("cerrada"), pendientes: 0 };
  c.pendientes = c.abierta + c.en_proceso;
  return c;
}

/**
 * The number on the «Acciones» tab: the pending ones (open or in progress) in orange; with every
 * action closed, how many there are, in grey; none without actions.
 */
export function cuentaAcciones(c: ReturnType<typeof contarAcciones>): { numero: number; alerta: boolean } | null {
  if (c.pendientes) return { numero: c.pendientes, alerta: true };
  return c.todas ? { numero: c.todas, alerta: false } : null;
}

/**
 * The point's actions as its tab lists them: the overdue ones first, then by priority and due
 * date (the order of the project's list), and the closed ones at the end. `hoy`: YYYY-MM-DD.
 */
export function accionesDelPunto<A extends Accion>(lista: readonly A[], estado: "todas" | EstadoAccion, hoy: string): A[] {
  const orden = filtrarAcciones(lista, { estado }, new Map(), hoy);
  return orden.map((a, i) => ({ a, i })).sort((x, y) => Number(x.a.estado === "cerrada") - Number(y.a.estado === "cerrada") || x.i - y.i).map((x) => x.a);
}

/** The 3D viewer's selection holds at least one element (a click on the model, not an empty click). */
export function haySeleccion(seleccion: readonly { modelId?: string; objectRuntimeIds?: readonly number[] }[] | null | undefined): boolean {
  return (seleccion ?? []).some((s) => (s.objectRuntimeIds?.length ?? 0) > 0);
}

// ---------------------------------------------------------------- the photo under the tabs (09-12-2026)

type FotoDeLista = Pick<CapturaVista, "id" | "tomadaEn" | "estado" | "foto">;

/** The point's newest photo that opens (in the CDE, not cancelled nor uploading): it opens with the point. */
export function fotoMasReciente<C extends FotoDeLista>(capturas: readonly C[]): C | null {
  return (capturasComparables(capturas as unknown as CapturaVista[])[0] as unknown as C | undefined) ?? null;
}

/**
 * The photo before (-1, older) or after (+1, newer) the one open, for the arrows on the photo's sides;
 * null at the ends. Cancelled photos are skipped (one opened from the list still finds its neighbours by date).
 */
export function fotoVecina<C extends FotoDeLista>(capturas: readonly C[], actualId: string, paso: -1 | 1): C | null {
  const actual = capturas.find((c) => c.id === actualId);
  if (!actual) return null;
  const t = Date.parse(actual.tomadaEn);
  // Newest first.
  const lista = capturasComparables(capturas as unknown as CapturaVista[]) as unknown as C[];
  if (paso === -1) return lista.find((c) => c.id !== actualId && Date.parse(c.tomadaEn) < t) ?? null;
  return [...lista].reverse().find((c) => c.id !== actualId && Date.parse(c.tomadaEn) > t) ?? null;
}

/** «2 de 4»: where the open photo is among the point's photos, counted from the oldest; null if it is not one of them. */
export function posicionFoto(capturas: readonly FotoDeLista[], actualId: string): { numero: number; total: number } | null {
  const lista = capturasComparables(capturas as unknown as CapturaVista[]);
  const i = lista.findIndex((c) => c.id === actualId);
  return i < 0 ? null : { numero: lista.length - i, total: lista.length };
}

/** What the sheet says of a photo already reviewed with AI: its last finished analysis (09-12-2026, the owner's request). */
export interface RevisionIA {
  /** When the last finished analysis was made, and by whom. */
  creado: string;
  quien: string;
  /** How many finished analyses the photo has. */
  analisis: number;
  /** Proposals of the last finished analysis still waiting for a person. */
  pendientes: number;
}

/**
 * The photo's AI review: its newest analysis that finished («ok»); null when it has none (a failed or
 * refused call does not count as reviewed).
 */
export function revisionIA(lista: readonly { estado: string; creado: string; creadoPor: string; creadoPorNombre?: string; resultados: readonly { decision: string | null }[] }[]): RevisionIA | null {
  const ok = lista.filter((a) => a.estado === "ok");
  if (!ok.length) return null;
  const ultimo = ok.reduce((a, b) => (Date.parse(b.creado) > Date.parse(a.creado) ? b : a));
  return {
    creado: ultimo.creado,
    quien: ultimo.creadoPorNombre || ultimo.creadoPor,
    analisis: ok.length,
    pendientes: ultimo.resultados.filter((r) => !r.decision).length,
  };
}
