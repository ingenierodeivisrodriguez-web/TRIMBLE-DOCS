// Two-way selection, fase 1 (owner's OK of 07-12-2026): one element of the point is "active" — touched in the
// list of elements, as its number on the 360° photo or as its card of the AI — and stands out at once in the
// 3D model (painted, the camera on the tripod looking at it), on the photo (turned to it, its outline thicker)
// and in the lists. Fase 2 (owner's OK of 07-12-2026): one element of the point clicked in the 3D model becomes
// the active one too (the photo turns to it, its row and card come into sight; the camera stays where the person
// left it). Nothing is stored: it is only how the panel shows it.

import { camaraTrimble, direccionCamara } from "./camara";
import { type Caja, claveRef } from "./elementos";
import { type Direccion, direccion, puntoEtiqueta } from "./proyeccion";
import type { RefElemento, Vec3 } from "./types";

/** Violet while the AI's proposal for the element in the open photo waits for a person; blue otherwise. */
export const COLOR_PROPUESTA_IA = "#7C3AED";
export const COLOR_ELEGIDO = "#0063A3";

export function colorResaltado(propuestaPendiente: boolean): string {
  return propuestaPendiente ? COLOR_PROPUESTA_IA : COLOR_ELEGIDO;
}

/** The elements (modelId|guid) whose AI proposal in an analysis nobody accepted or corrected yet. */
export function clavesPendientes(resultados: readonly (RefElemento & { decision: string | null })[]): string[] {
  return [...new Set(resultados.filter((r) => !r.decision).map(claveRef))];
}

/** The spot looked at: the same one where the element's number goes on the photo. */
export const objetivoDe = (ojo: Vec3, caja: Caja): Vec3 => puntoEtiqueta(ojo, caja);

/** The 3D viewer's camera standing on the tripod and looking at a spot of the model, as the photo sees it. */
export function camaraHacia(ojo: Vec3, objetivo: Vec3): { position: { x: number; y: number; z: number }; yaw: number; pitch: number } {
  const position = { x: ojo[0], y: ojo[1], z: ojo[2] };
  const { azimut, elevacion } = direccionCamara(position, { x: objetivo[0], y: objetivo[1], z: objetivo[2] });
  return { position, ...camaraTrimble(azimut, elevacion) };
}

/** A direction on the photo without looking straight up or down (the photo turns there, not to the zenith). */
export function limitarMirada(d: Direccion): Direccion {
  return { yaw: d.yaw, pitch: Math.max(-1.2, Math.min(1.2, d.pitch)) };
}

/** Where the photo turns to look at an element (its number's spot), without looking straight up or down. */
export function miradaAElemento(ojo: Vec3, rumbo: number, caja: Caja): Direccion {
  return limitarMirada(direccion(ojo, rumbo, objetivoDe(ojo, caja)));
}

/**
 * Fase 2: what the 3D viewer has selected, read (elements with an IFC GUID): the element of the point it
 * points at, or null. Only a selection of exactly one element of the point counts (several, with Ctrl + click,
 * are for «Agregar al punto» / «Quitar del punto»), and only once: the same selection read again (after
 * adding elements, say) does not highlight it again.
 */
export function elegidoEnModelo(seleccion: readonly RefElemento[], sinGuid: number, delPunto: readonly RefElemento[], anterior: string | null): string | null {
  if (seleccion.length !== 1 || sinGuid > 0) return null;
  const clave = claveRef(seleccion[0]);
  if (clave === anterior) return null;
  return delPunto.some((e) => claveRef(e) === clave) ? clave : null;
}

/** The text of the active element's label on the photo: «12 · Muro M-12» (a long name is cut). */
export function textoEtiqueta(numero: number, nombre: string, largo = 32): string {
  const n = nombre.trim();
  return `${numero} · ${n.length > largo ? `${n.slice(0, largo - 1)}…` : n}`;
}
