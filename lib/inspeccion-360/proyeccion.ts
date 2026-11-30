// Pure rules to draw the model elements of a point on its 360° photo, and to cut the photo into
// the perspective views the AI will get (Fase A of the AI plan, owner's decisions of 30-11-2026).
//
// Conventions (the same as recorrido.ts and the 360° viewer):
// - Model azimuth: degrees counter-clockwise from the model's +X.
// - Photo yaw / pitch (Photo Sphere Viewer, as on screen): radians; yaw 0 in the middle of the
//   photo, growing to the right; pitch 0 at the horizon, up is positive. The photo's saved turn
//   (giro) is already applied: on screen, yaw = yaw of the image − turn.
// - Rumbo of a point: the model azimuth at yaw 0 (one for every date: the turn lines them up).

import type { Caja } from "./elementos";
import type { Vec3 } from "./types";

export interface Direccion {
  yaw: number;
  pitch: number;
}

const DOS_PI = 2 * Math.PI;

/** Radians brought to (−π, π]. */
export function angulo(r: number): number {
  let v = r % DOS_PI;
  if (v > Math.PI) v -= DOS_PI;
  if (v <= -Math.PI) v += DOS_PI;
  return v;
}

/** Where a model point is seen in a photo taken at `ojo` (the camera) with that rumbo (degrees). */
export function direccion(ojo: Vec3, rumbo: number, p: Vec3): Direccion {
  const dx = p[0] - ojo[0];
  const dy = p[1] - ojo[1];
  const azimut = Math.atan2(dy, dx);
  return { yaw: angulo((rumbo * Math.PI) / 180 - azimut), pitch: Math.atan2(p[2] - ojo[2], Math.hypot(dx, dy)) };
}

const corners = (c: Caja): Vec3[] => {
  const [x0, y0, z0] = c.min;
  const [x1, y1, z1] = c.max;
  // b0..b3 the bottom, t0..t3 the top, in the same order.
  return [
    [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
    [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
  ];
};

/** One path over the 12 edges of a box (three verticals are gone over twice). */
const RECORRIDO = [0, 1, 2, 3, 0, 4, 5, 1, 5, 6, 2, 6, 7, 3, 7, 4];

/** The box's edges as one path of model points, each edge split in `pasos` (they curve on the photo). */
export function aristas(c: Caja, pasos = 8): Vec3[] {
  const v = corners(c);
  const salida: Vec3[] = [v[RECORRIDO[0]]];
  for (let k = 1; k < RECORRIDO.length; k++) {
    const a = v[RECORRIDO[k - 1]];
    const b = v[RECORRIDO[k]];
    for (let s = 1; s <= pasos; s++) {
      const t = s / pasos;
      salida.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
  }
  return salida;
}

/**
 * Where the element's number goes: halfway between the centre of its box and the point of the box
 * closest to the camera (a wall: in front, near eye level; a slab: on the floor, not at the nadir).
 */
export function puntoEtiqueta(ojo: Vec3, c: Caja): Vec3 {
  const centro = [0, 1, 2].map((i) => (c.min[i] + c.max[i]) / 2);
  const cerca = [0, 1, 2].map((i) => Math.min(Math.max(ojo[i], c.min[i]), c.max[i]));
  return [0, 1, 2].map((i) => (centro[i] + cerca[i]) / 2) as Vec3;
}

// ------------------------------------------------------------------ the photo's pixels

/** The pixel of an equirectangular photo (width × height) seen at that screen direction, with the photo's turn (radians). */
export function pixelDeDireccion(d: Direccion, giro: number, ancho: number, alto: number): { u: number; v: number } {
  let u = (0.5 + (d.yaw + giro) / DOS_PI) * ancho;
  u = ((u % ancho) + ancho) % ancho;
  const v = Math.min(Math.max((0.5 - d.pitch / Math.PI) * alto, 0), alto - 1e-6);
  return { u, v };
}

/** The screen direction of a pixel of the photo (inverse of pixelDeDireccion). */
export function direccionDePixel(u: number, v: number, giro: number, ancho: number, alto: number): Direccion {
  return { yaw: angulo((u / ancho - 0.5) * DOS_PI - giro), pitch: (0.5 - v / alto) * Math.PI };
}

// ------------------------------------------------------------------ perspective views

type V3 = [number, number, number];
const dir3 = (d: Direccion): V3 => [Math.sin(d.yaw) * Math.cos(d.pitch), Math.sin(d.pitch), Math.cos(d.yaw) * Math.cos(d.pitch)];
const punto3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A square perspective view of the photo, looking at (yaw, pitch) with a field of view in degrees. */
export interface Vista {
  yaw: number;
  pitch: number;
  campo: number;
  lado: number;
}

function base(v: Vista) {
  const f = dir3(v);
  const r: V3 = [Math.cos(v.yaw), 0, -Math.sin(v.yaw)];
  const u: V3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  return { f, r, u, t: Math.tan((v.campo * Math.PI) / 360) };
}

/** The direction seen at pixel (i, j) of the view (pixel centres at +0.5). */
export function rayoDeVista(v: Vista, i: number, j: number): Direccion {
  const { f, r, u, t } = base(v);
  const x = ((2 * i) / v.lado - 1) * t;
  const y = (1 - (2 * j) / v.lado) * t;
  const d: V3 = [f[0] + x * r[0] + y * u[0], f[1] + x * r[1] + y * u[1], f[2] + x * r[2] + y * u[2]];
  const n = Math.hypot(...d);
  return { yaw: Math.atan2(d[0], d[2]), pitch: Math.asin(d[1] / n) };
}

/** Where a direction falls in the view (pixels), or null when it is behind the camera. */
export function enVista(v: Vista, d: Direccion): { x: number; y: number } | null {
  const { f, r, u, t } = base(v);
  const p = dir3(d);
  const z = punto3(p, f);
  if (z < 0.05) return null;
  return { x: ((punto3(p, r) / z / t + 1) / 2) * v.lado, y: ((1 - punto3(p, u) / z / t) / 2) * v.lado };
}

/**
 * The views the AI gets of a photo: eight around (90°, every 45°, overlapping so no element is cut
 * in two everywhere), at the horizon, starting at the middle of the photo.
 */
export function vistasAlrededor(lado = 768): Vista[] {
  return Array.from({ length: 8 }, (_, k) => ({ yaw: angulo((k * Math.PI) / 4), pitch: 0, campo: 90, lado }));
}

/**
 * A path of directions drawn in a view: cut where it goes behind the camera or jumps across the
 * view (so a box half behind the camera does not draw lines across the whole picture).
 */
export function tramosEnVista(v: Vista, camino: Direccion[]): { x: number; y: number }[][] {
  const tramos: { x: number; y: number }[][] = [];
  let actual: { x: number; y: number }[] = [];
  const lejos = v.lado * 4;
  for (const d of camino) {
    const p = enVista(v, d);
    const previo = actual[actual.length - 1];
    if (!p || Math.abs(p.x) > lejos || Math.abs(p.y) > lejos || (previo && Math.hypot(p.x - previo.x, p.y - previo.y) > v.lado)) {
      if (actual.length > 1) tramos.push(actual);
      actual = p && Math.abs(p.x) <= lejos && Math.abs(p.y) <= lejos ? [p] : [];
      continue;
    }
    actual.push(p);
  }
  if (actual.length > 1) tramos.push(actual);
  return tramos;
}

/** Colours of the element marks (bright, readable on site photos), by mark number. */
export const COLORES_MARCAS = ["#FFEB3B", "#00E5FF", "#FF4081", "#76FF03", "#FF9100", "#E040FB", "#18FFFF", "#FFD740", "#69F0AE", "#FF5252"];
export const colorMarca = (numero: number) => COLORES_MARCAS[(numero - 1) % COLORES_MARCAS.length];

/**
 * Goes over every pixel of a view and gives the pixel of the photo (width × height, with its turn
 * in radians) seen there: `fn(i, j, u, v)`. The view's axes are worked out once (it runs for
 * hundreds of thousands of pixels).
 */
export function recorrerVista(v: Vista, giro: number, ancho: number, alto: number, fn: (i: number, j: number, u: number, vv: number) => void): void {
  const { f, r, u, t } = base(v);
  for (let j = 0; j < v.lado; j++) {
    const y = (1 - (2 * (j + 0.5)) / v.lado) * t;
    for (let i = 0; i < v.lado; i++) {
      const x = ((2 * (i + 0.5)) / v.lado - 1) * t;
      const dx = f[0] + x * r[0] + y * u[0];
      const dy = f[1] + x * r[1] + y * u[1];
      const dz = f[2] + x * r[2] + y * u[2];
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.asin(dy / Math.hypot(dx, dy, dz));
      let uu = (0.5 + (yaw + giro) / DOS_PI) * ancho;
      uu = ((uu % ancho) + ancho) % ancho;
      const vv = Math.min(Math.max((0.5 - pitch / Math.PI) * alto, 0), alto - 1e-6);
      fn(i, j, uu, vv);
    }
  }
}
