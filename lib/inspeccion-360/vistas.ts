// «Resaltar en el modelo 3D» from the project's page (curva S, fase 3, 09-12-2026). The page cannot
// see the viewer, so it leaves the elements for the person who asked (bloque 16) and opens the
// viewer; the Inspección 360° panel takes them once when it opens and selects them in the model.

import type { RefElemento } from "./types";

/** As many elements as a view can carry (as Control de Obra's). */
export const MAX_ELEMENTOS_VISTA = 5000;
/** A view not taken within this time is stale (the person went elsewhere). */
export const VISTA_MINUTOS = 30;

/** What the viewer's panel must highlight. */
/** A view asked for one point («Abrir punto en visor 360°» from Programación): its title starts with this and the point's code. */
export const PREFIJO_PUNTO = "Punto 360° ";

/** The point code a view's title names, if any. */
export function puntoDeVista(titulo: string): string | null {
  if (!titulo.startsWith(PREFIJO_PUNTO)) return null;
  const codigo = titulo.slice(PREFIJO_PUNTO.length).trim().split(/\s/)[0] ?? "";
  return /^[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,6}-[A-Z0-9]{2,10}-C[0-9]{2}$/.test(codigo) ? codigo : null;
}

export interface VistaVisor {
  /** What was asked ("Lo marcado (Torre 1)", "Avanzaron del 01-11-2026 al 15-11-2026"). */
  titulo: string;
  elementos: RefElemento[];
}

/** A view from the browser, checked (or why it is not valid). Repeated elements count once. */
export function validarVista(body: unknown): VistaVisor | string {
  const o = (body ?? {}) as { titulo?: unknown; elementos?: unknown };
  if (o.titulo !== undefined && typeof o.titulo !== "string") return "El título no es válido.";
  if (!Array.isArray(o.elementos) || !o.elementos.length) return "No hay elementos que resaltar.";
  if (o.elementos.length > MAX_ELEMENTOS_VISTA) return `Máximo ${MAX_ELEMENTOS_VISTA.toLocaleString("es-CO")} elementos a la vez.`;
  const vistos = new Set<string>();
  const elementos: RefElemento[] = [];
  for (const v of o.elementos) {
    const e = (v ?? {}) as { modelId?: unknown; guid?: unknown };
    if (typeof e.modelId !== "string" || !e.modelId || e.modelId.length > 100 || typeof e.guid !== "string" || !e.guid || e.guid.length > 64) return "Un elemento no es válido (falta su modelo o su IFCGUID).";
    const k = `${e.modelId}|${e.guid}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    elementos.push({ modelId: e.modelId, guid: e.guid });
  }
  return { titulo: (typeof o.titulo === "string" ? o.titulo : "").trim().slice(0, 200), elementos };
}

/** The models of a view, the one with most elements first (the viewer opens with it, the panel loads the rest). */
export function modelosDeVista(elementos: readonly RefElemento[]): string[] {
  const cuenta = new Map<string, number>();
  for (const e of elementos) cuenta.set(e.modelId, (cuenta.get(e.modelId) ?? 0) + 1);
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([m]) => m);
}
