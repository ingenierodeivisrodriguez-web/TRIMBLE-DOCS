// A floor's plan taken from the 3D model (owner's OK of 04-12-2026, fase 1: pure rules only).
// From the box of the floor's reference element (bloque 10): a horizontal cut 1.2 m above the floor,
// a top orthographic camera framing the floor with a margin, the exact calibration of the snapshot
// it gives, and a check that the floor really fell inside the image (else the person calibrates
// with two clicks). Nothing here talks to the viewer.
//
// Two facts of the viewer are still assumptions to be measured in Trimble (fase 2), and are kept as
// named constants so the fix is one line: that `orthoSize` is the metres from the top to the bottom
// of the image, and that a section plane whose direction is +Z hides what is above it.

import { camaraTrimble } from "./camara";
import type { Caja } from "./elementos";
import { CORTE_M } from "./mapa";
import { ALTO_LOSA_M } from "./pisos";
import { aPixel, type Calibracion, calibracionDeVista, escalaDe } from "./plano";

/** Margin around the floor in the image (m). */
export const MARGEN_PLANTA_M = 1;
/** Height of the camera above the cut (m): ortho, so it only has to be clear of the model. */
export const ALTURA_CAMARA_M = 50;
/** Direction (z) of the section plane that hides what is above the cut. To be confirmed in fase 2. */
export const SENTIDO_CORTE: 1 | -1 = 1;
/** Of the image, the floor's box must cover at least this part of its width or height. */
export const MIN_OCUPACION = 0.3;
/** How far (px) a corner may fall outside the image and still count as inside (rounding). */
export const TOLERANCIA_PX = 2;

const mm = (m: number) => Math.round(m * 1000);
const cm = (n: number) => Math.round(n * 100) / 100;

/**
 * The floor's level: the top of the slab when the reference is a slab (thinner than ALTO_LOSA_M), the
 * bottom of the element when it is tall (a column, a wall). The cut goes CORTE_M above it.
 */
export function nivelDePiso(c: Caja): number {
  return c.max[2] - c.min[2] < ALTO_LOSA_M ? c.max[2] : c.min[2];
}

/** The section plane of the plan, in the viewer's units (mm), as addSectionPlane takes it. */
export function corteDePlanta(c: Caja, sentido: 1 | -1 = SENTIDO_CORTE): { positionX: number; positionY: number; positionZ: number; directionX: number; directionY: number; directionZ: number } {
  return {
    positionX: mm((c.min[0] + c.max[0]) / 2),
    positionY: mm((c.min[1] + c.max[1]) / 2),
    positionZ: mm(nivelDePiso(c) + CORTE_M),
    directionX: 0,
    directionY: 0,
    directionZ: sentido,
  };
}

/** How the camera frames the floor: its centre, the metres from top to bottom of the image, and the camera itself. */
export interface EncuadrePlanta {
  cx: number;
  cy: number;
  orthoSize: number;
  camara: { position: { x: number; y: number; z: number }; yaw: number; pitch: number; projectionType: "ortho"; orthoSize: number };
}

/**
 * The top view that fits the floor's box plus a margin in an image of that aspect (width / height),
 * never stretched: the box's longer side (for that aspect) sets the scale. Model +Y is up in the image.
 */
export function encuadrePlanta(c: Caja, aspecto: number, margen = MARGEN_PLANTA_M): EncuadrePlanta {
  const a = Number.isFinite(aspecto) && aspecto > 0 ? aspecto : 16 / 10;
  const w = c.max[0] - c.min[0] + 2 * margen;
  const h = c.max[1] - c.min[1] + 2 * margen;
  const orthoSize = cm(Math.max(h, w / a, 1));
  const cx = cm((c.min[0] + c.max[0]) / 2);
  const cy = cm((c.min[1] + c.max[1]) / 2);
  // Looking straight down with the model's +Y up on screen: azimuth 90°, elevation −90° (camara.ts).
  const { yaw, pitch } = camaraTrimble(90, -90);
  return { cx, cy, orthoSize, camara: { position: { x: cx, y: cy, z: cm(nivelDePiso(c) + CORTE_M + ALTURA_CAMARA_M) }, yaw, pitch, projectionType: "ortho", orthoSize } };
}

/** The exact calibration of the snapshot taken with that framing (image of ancho × alto px). */
export function calibracionDePlanta(e: Pick<EncuadrePlanta, "cx" | "cy" | "orthoSize">, ancho: number, alto: number): Calibracion {
  return calibracionDeVista(e.cx, e.cy, e.orthoSize, ancho, alto);
}

/**
 * Whether the floor fell where it should in the image: its four corners inside it and the box not
 * tiny (a wrong scale would leave it as a speck). An error text for the person when not.
 */
export function revisarPlanta(cal: Calibracion, c: Caja, ancho: number, alto: number): string | null {
  if (!(ancho > 0 && alto > 0)) return "La imagen del visor salió vacía.";
  const esquinas = [aPixel(cal, c.min[0], c.min[1]), aPixel(cal, c.max[0], c.min[1]), aPixel(cal, c.min[0], c.max[1]), aPixel(cal, c.max[0], c.max[1])];
  const fuera = esquinas.some((p) => p.u < -TOLERANCIA_PX || p.v < -TOLERANCIA_PX || p.u > ancho + TOLERANCIA_PX || p.v > alto + TOLERANCIA_PX);
  if (fuera) return "El piso no quedó completo en la imagen: calibre el plano con dos clics.";
  const us = esquinas.map((p) => p.u);
  const vs = esquinas.map((p) => p.v);
  const ocupa = Math.max((Math.max(...us) - Math.min(...us)) / ancho, (Math.max(...vs) - Math.min(...vs)) / alto);
  if (ocupa < MIN_OCUPACION) return "El piso quedó muy pequeño en la imagen: calibre el plano con dos clics.";
  return null;
}

/**
 * Fase 2 (measuring the viewer): the calibrations the snapshot would have if `orthoSize` meant the
 * image's height (the assumption), its width, or half its height. The test draws the floor's outline
 * with each one in its colour; the person says which one falls on the slab.
 */
export function hipotesisDeEscala(
  e: Pick<EncuadrePlanta, "cx" | "cy" | "orthoSize">,
  ancho: number,
  alto: number,
  /** The orthoSize the viewer reports after setting the camera (it may not be the one asked for). */
  leido?: number | null,
): { clave: "alto" | "ancho" | "mitad" | "leido"; nombre: string; color: string; calibracion: Calibracion }[] {
  const leidoValido = typeof leido === "number" && Number.isFinite(leido) && leido > 0;
  return [
    ...(leidoValido ? [{ clave: "leido" as const, nombre: `rojo: el orthoSize que dice el visor (${Math.round(leido * 100) / 100} m de alto)`, color: "#DA212C", calibracion: calibracionDeVista(e.cx, e.cy, leido, ancho, alto) }] : []),
    { clave: "alto", nombre: "azul: orthoSize = alto de la imagen", color: "#0063A3", calibracion: calibracionDeVista(e.cx, e.cy, e.orthoSize, ancho, alto) },
    { clave: "ancho", nombre: "verde: orthoSize = ancho de la imagen", color: "#1E8A44", calibracion: calibracionDeVista(e.cx, e.cy, (e.orthoSize * alto) / ancho, ancho, alto) },
    { clave: "mitad", nombre: "naranja: orthoSize = mitad del alto", color: "#E49325", calibracion: calibracionDeVista(e.cx, e.cy, e.orthoSize * 2, ancho, alto) },
  ];
}

/** The floor box's outline on the image (px), as an SVG polygon's points. */
export function contornoEnImagen(cal: Calibracion, c: Caja): string {
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return [
    [c.min[0], c.min[1]],
    [c.max[0], c.min[1]],
    [c.max[0], c.max[1]],
    [c.min[0], c.max[1]],
  ]
    .map(([x, y]) => {
      const p = aPixel(cal, x, y);
      return `${r1(p.u)},${r1(p.v)}`;
    })
    .join(" ");
}

// ---------------------------------------------------------------- fase 2b: two marks put in the viewer

/** The two marks' colours: pure magenta and cyan, which the grey model render never has. */
export const COLORES_MARCA: readonly [number, number, number][] = [
  [255, 0, 255],
  [0, 255, 255],
];
/** How far (m) from the floor's centre the marks go, each way in x and y. */
export const SEPARACION_MARCAS_M = 3;

/** Where the two marks go in the model: around the floor's centre, on its level. */
export function puntosDeMarca(c: Caja): { x: number; y: number; z: number }[] {
  const cx = (c.min[0] + c.max[0]) / 2;
  const cy = (c.min[1] + c.max[1]) / 2;
  const z = cm(nivelDePiso(c) + 0.1);
  return [
    { x: cm(cx - SEPARACION_MARCAS_M), y: cm(cy - SEPARACION_MARCAS_M / 2), z },
    { x: cm(cx + SEPARACION_MARCAS_M), y: cm(cy + SEPARACION_MARCAS_M / 2), z },
  ];
}

/**
 * The centre (px) of the pixels of a colour in an RGBA image (as getImageData gives it), each channel
 * within `tolerancia`; null when there are fewer than `minimo` of them.
 */
export function buscarMarca(datos: ArrayLike<number>, ancho: number, alto: number, color: readonly [number, number, number], tolerancia = 70, minimo = 12): { u: number; v: number; n: number } | null {
  let su = 0;
  let sv = 0;
  let n = 0;
  for (let v = 0; v < alto; v++)
    for (let u = 0; u < ancho; u++) {
      const i = (v * ancho + u) * 4;
      if (Math.abs(datos[i] - color[0]) <= tolerancia && Math.abs(datos[i + 1] - color[1]) <= tolerancia && Math.abs(datos[i + 2] - color[2]) <= tolerancia) {
        su += u + 0.5;
        sv += v + 0.5;
        n++;
      }
    }
  return n >= minimo ? { u: Math.round((su / n) * 10) / 10, v: Math.round((sv / n) * 10) / 10, n } : null;
}

/** The orthoSize (m from top to bottom of the image) a calibration means for an image that tall. */
export function orthoSizeDe(cal: Calibracion, alto: number): number {
  return cm(alto / escalaDe(cal));
}
