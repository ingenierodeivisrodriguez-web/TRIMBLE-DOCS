// A floor's plan taken from the 3D model (owner's OK of 04-12-2026). Pure rules, with tests.
//
// What the owner's tests in Trimble measured (fase 2, 04-12-2026): a section plane with direction +Z
// hides what is above it; the top camera (yaw 0, pitch 0) is centred where it is asked and has the
// model's +Y up; but the viewer does not keep the orthoSize asked for, and the one it reports is not
// the real one either (2.2 m asked; 21.45 and 19.22 m reported; 25.0 m real, from a 10.2 × 15.2 m
// building). So the image is calibrated with two marks of pure colour put in the model as icons:
// their distance and direction give the scale and turn, the camera's centre gives the shift (an
// icon drawn off its spot moves both marks alike, so it does not matter). The image is then cut to
// the floor's zone.

import { camaraTrimble } from "./camara";
import type { Caja } from "./elementos";
import { CORTE_M, type Limites, limitesDe } from "./mapa";
import { ALTO_LOSA_M, ANCHO_CONTORNO_M } from "./pisos";
import { aPixel, type Calibracion, MIN_PIXELES } from "./plano";

/** Margin around the floor's reference element when it covers the floor (m). */
export const MARGEN_PLANTA_M = 1;
/** Margin around the floor's capture points when the reference is too small to say the floor (m). */
export const MARGEN_PUNTOS_M = 3;
/** Height of the camera above the cut (m): ortho, so it only has to be clear of the model. */
export const ALTURA_CAMARA_M = 50;
/** Direction (z) of the section plane that hides what is above the cut (measured on 04-12-2026). */
export const SENTIDO_CORTE: 1 | -1 = 1;
/** How far (m) from the centre the two marks go, each way in x (and half of it in y). */
export const SEPARACION_MARCAS_M = 3;
/** The marks' colours: pure magenta and cyan, which the grey model render never has. */
export const COLORES_MARCA: readonly [number, number, number][] = [
  [255, 0, 255],
  [0, 255, 255],
];
/** The camera looks straight down, so the image may be turned at most this much (degrees). */
export const MAX_GIRO_GRADOS = 2;

const mm = (m: number) => Math.round(m * 1000);
const cm = (n: number) => Math.round(n * 100) / 100;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/**
 * The floor's level: the top of the slab when the reference is a slab (thinner than ALTO_LOSA_M), the
 * bottom of the element when it is tall (a column, a wall). The cut goes CORTE_M above it.
 */
export function nivelDePiso(c: Caja): number {
  return c.max[2] - c.min[2] < ALTO_LOSA_M ? c.max[2] : c.min[2];
}

/**
 * The part of the floor the plan shows: the reference element with a margin when it covers the floor
 * (3 m or more each way: a slab, walls of the outline); else the floor's capture points with a margin;
 * else nothing (the whole image is kept). Owner's decision of 04-12-2026.
 */
export function zonaDePlanta(c: Caja, puntos: readonly { x: number; y: number }[]): Limites | null {
  if (c.max[0] - c.min[0] >= ANCHO_CONTORNO_M && c.max[1] - c.min[1] >= ANCHO_CONTORNO_M)
    return { minX: cm(c.min[0] - MARGEN_PLANTA_M), minY: cm(c.min[1] - MARGEN_PLANTA_M), maxX: cm(c.max[0] + MARGEN_PLANTA_M), maxY: cm(c.max[1] + MARGEN_PLANTA_M) };
  const l = limitesDe(puntos, MARGEN_PUNTOS_M);
  return l ? { minX: cm(l.minX), minY: cm(l.minY), maxX: cm(l.maxX), maxY: cm(l.maxY) } : null;
}

/** The section plane of the plan, in the viewer's units (mm), as addSectionPlane takes it. */
export function corteDePlanta(c: Caja): { positionX: number; positionY: number; positionZ: number; directionX: number; directionY: number; directionZ: number } {
  return {
    positionX: mm((c.min[0] + c.max[0]) / 2),
    positionY: mm((c.min[1] + c.max[1]) / 2),
    positionZ: mm(nivelDePiso(c) + CORTE_M),
    directionX: 0,
    directionY: 0,
    directionZ: SENTIDO_CORTE,
  };
}

/** Where the camera goes: over the zone's centre (the reference's when there is no zone), looking down. */
export interface EncuadrePlanta {
  cx: number;
  cy: number;
  camara: { position: { x: number; y: number; z: number }; yaw: number; pitch: number; projectionType: "ortho"; orthoSize: number };
}

/**
 * The top view over the floor. The viewer picks its own zoom (fase 2), so orthoSize is only a wish:
 * the zone's height or width (for that aspect), whichever is larger. Model +Y is up in the image.
 */
export function encuadrePlanta(c: Caja, zona: Limites | null, aspecto: number): EncuadrePlanta {
  const a = Number.isFinite(aspecto) && aspecto > 0 ? aspecto : 16 / 10;
  const l = zona ?? { minX: c.min[0] - MARGEN_PLANTA_M, minY: c.min[1] - MARGEN_PLANTA_M, maxX: c.max[0] + MARGEN_PLANTA_M, maxY: c.max[1] + MARGEN_PLANTA_M };
  const cx = cm((l.minX + l.maxX) / 2);
  const cy = cm((l.minY + l.maxY) / 2);
  const orthoSize = cm(Math.max(l.maxY - l.minY, (l.maxX - l.minX) / a, 1));
  // Looking straight down with the model's +Y up on screen: azimuth 90°, elevation −90° (camara.ts).
  const { yaw, pitch } = camaraTrimble(90, -90);
  return { cx, cy, camara: { position: { x: cx, y: cy, z: cm(nivelDePiso(c) + CORTE_M + ALTURA_CAMARA_M) }, yaw, pitch, projectionType: "ortho", orthoSize } };
}

/** Where the two marks go in the model: around the camera's centre, on the floor (below the cut). */
export function puntosDeMarca(c: Caja, e: Pick<EncuadrePlanta, "cx" | "cy">): { x: number; y: number; z: number }[] {
  const z = cm(nivelDePiso(c) + 0.1);
  return [
    { x: cm(e.cx - SEPARACION_MARCAS_M), y: cm(e.cy - SEPARACION_MARCAS_M / 2), z },
    { x: cm(e.cx + SEPARACION_MARCAS_M), y: cm(e.cy + SEPARACION_MARCAS_M / 2), z },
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

type C = [number, number];
const z = (x: number, y: number): C => [x, -y];
const sub = (p: C, q: C): C => [p[0] - q[0], p[1] - q[1]];
const mul = (p: C, q: C): C => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const div = (p: C, q: C): C => {
  const d = q[0] * q[0] + q[1] * q[1];
  return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d];
};

/**
 * The image's calibration from the two marks (where they were put, where they were found) and the
 * camera's centre (it falls in the middle of the image). An error text for the person when the marks
 * do not make sense: too close, the image turned, or their middle far from the camera's centre.
 */
export function calibracionConMarcas(
  modelo: readonly [{ x: number; y: number }, { x: number; y: number }],
  imagen: readonly [{ u: number; v: number }, { u: number; v: number }],
  centro: { x: number; y: number },
  ancho: number,
  alto: number,
): { calibracion: Calibracion; desvioPx: number } | string {
  const [ma, mb] = modelo;
  const [ia, ib] = imagen;
  if (Math.hypot(ib.u - ia.u, ib.v - ia.v) < MIN_PIXELES) return "Las dos marcas quedaron casi en el mismo sitio de la imagen.";
  const a = div(sub([ib.u, ib.v], [ia.u, ia.v]), sub(z(mb.x, mb.y), z(ma.x, ma.y)));
  const giro = (Math.atan2(a[1], a[0]) * 180) / Math.PI;
  if (Math.abs(giro) > MAX_GIRO_GRADOS) return `La imagen salió girada ${Math.round(giro)}°.`;
  const b = sub([ancho / 2, alto / 2], mul(a, z(centro.x, centro.y)));
  // The marks' middle, where the calibration puts it and where it was found: an icon drawn off its spot
  // moves both alike, so only a little difference is expected.
  const medio = mul(a, z((ma.x + mb.x) / 2, (ma.y + mb.y) / 2));
  const desvioPx = Math.round(Math.hypot(medio[0] + b[0] - (ia.u + ib.u) / 2, medio[1] + b[1] - (ia.v + ib.v) / 2) * 10) / 10;
  if (desvioPx > Math.max(40, 0.04 * alto)) return "Las marcas no cuadran con el centro de la cámara.";
  return { calibracion: { a: [r6(a[0]), r6(a[1])], b: [r6(b[0]), r6(b[1])] }, desvioPx };
}

/** The zone in the image (whole pixels, inside it); null when it does not fall in the image. */
export function recorteEnImagen(cal: Calibracion, zona: Limites, ancho: number, alto: number): { u0: number; v0: number; u1: number; v1: number } | null {
  const esquinas = [aPixel(cal, zona.minX, zona.minY), aPixel(cal, zona.maxX, zona.minY), aPixel(cal, zona.minX, zona.maxY), aPixel(cal, zona.maxX, zona.maxY)];
  const us = esquinas.map((p) => p.u);
  const vs = esquinas.map((p) => p.v);
  const u0 = Math.max(0, Math.floor(Math.min(...us)));
  const v0 = Math.max(0, Math.floor(Math.min(...vs)));
  const u1 = Math.min(ancho, Math.ceil(Math.max(...us)));
  const v1 = Math.min(alto, Math.ceil(Math.max(...vs)));
  return u1 - u0 >= 10 && v1 - v0 >= 10 ? { u0, v0, u1, v1 } : null;
}

/** The calibration of the cut image: shifted by the cut's corner and scaled by `factor` (new px / old px). */
export function calibracionRecortada(cal: Calibracion, r: { u0: number; v0: number }, factor = 1): Calibracion {
  return {
    a: [r6(cal.a[0] * factor), r6(cal.a[1] * factor)],
    b: [r6((cal.b[0] - r.u0) * factor), r6((cal.b[1] - r.v0) * factor)],
  };
}
