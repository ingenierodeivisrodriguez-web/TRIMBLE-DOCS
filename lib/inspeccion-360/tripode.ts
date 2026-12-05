// The provisional tripod drawn in the 3D viewer while a new capture point is placed (Nuevo punto de captura):
// a vertical rod from the floor to the 360° lens, three short legs and a label at the lens. Pure geometry here;
// components/inspeccion-360/tripodeVisor.ts draws it with the viewer's markup API.
import type { Vec3 } from "./types";

/** A point for the viewer's markup API: millimetres, as MarkupPick. */
export interface PuntoMarca {
  positionX: number;
  positionY: number;
  positionZ: number;
}

export interface ColorMarca {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface LineaMarca {
  start: PuntoMarca;
  end: PuntoMarca;
  color: ColorMarca;
}

export interface TextoMarca extends LineaMarca {
  text: string;
}

/** Trimble blue (#0063A3), the colour of the provisional tripod. */
export const COLOR_TRIPODE: ColorMarca = { r: 0, g: 99, b: 163, a: 255 };
/** How far from the rod each leg reaches the floor, in metres. */
export const ABERTURA_PATAS_M = 0.3;

/** A point in metres (the viewer's coordinates) as a markup point in millimetres. */
export function aMarca([x, y, z]: Vec3): PuntoMarca {
  const mm = (v: number) => Math.round(v * 1000);
  return { positionX: mm(x), positionY: mm(y), positionZ: mm(z) };
}

/** The label at the lens: «C01 (1.50 m)», or «Trípode (1.50 m)» while the point has no code yet. */
export function etiquetaTripode(codigoCorto: string | null, alturaM: number): string {
  return `${codigoCorto?.trim() || "Trípode"} (${alturaM.toFixed(2)} m)`;
}

/** The lens position: the touched floor raised by the tripod's height (metres). */
export function lenteDelTripode(piso: Vec3, alturaM: number): Vec3 {
  return [piso[0], piso[1], Math.round((piso[2] + alturaM) * 1000) / 1000];
}

/**
 * The markups of the tripod at a floor point (metres) and height (metres): the rod from the floor to the lens,
 * three legs from the rod down to the floor 120° apart, and the label just beside the lens.
 */
export function marcasTripode(piso: Vec3, alturaM: number, etiqueta: string, color: ColorMarca = COLOR_TRIPODE): { lineas: LineaMarca[]; texto: TextoMarca } {
  const lente = lenteDelTripode(piso, alturaM);
  const cabeza: Vec3 = [piso[0], piso[1], piso[2] + Math.min(0.5, alturaM * 0.4)];
  const patas = [90, 210, 330].map((g): LineaMarca => {
    const r = (g * Math.PI) / 180;
    const pie: Vec3 = [piso[0] + ABERTURA_PATAS_M * Math.cos(r), piso[1] + ABERTURA_PATAS_M * Math.sin(r), piso[2]];
    return { start: aMarca(cabeza), end: aMarca(pie), color };
  });
  const texto: TextoMarca = { start: aMarca(lente), end: aMarca([lente[0] + 0.25, lente[1], lente[2] + 0.15]), color, text: etiqueta };
  return { lineas: [{ start: aMarca(piso), end: aMarca(lente), color }, ...patas], texto };
}

/** Tripod heights the form accepts, in metres. */
export const ALTURA_MIN_M = 0.5;
export const ALTURA_MAX_M = 2.5;

/** The tripod height typed in the form («1,65» or «1.65»), or null when it is not a valid height (0,50 to 2,50 m). */
export function alturaValida(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  const h = Number(t);
  return Number.isFinite(h) && h >= ALTURA_MIN_M && h <= ALTURA_MAX_M ? h : null;
}

/** The short code of the point being created (C01, C02…), only once tower, floor and unit are complete. */
export function codigoCortoNuevo(numero: number, completo: boolean): string | null {
  return completo && numero > 0 ? `C${String(numero).padStart(2, "0")}` : null;
}
