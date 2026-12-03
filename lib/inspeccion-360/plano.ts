// Pure rules of a floor's background plan (bloque 6): the calibration that takes a model point
// (x, y in metres, viewer frame, y up) to a pixel of the plan's image (u, v, v down). It is a
// similarity: one scale, one turn and a shift, found from two points clicked on the image. Written
// with complex numbers: z = x − i·y (the model with y flipped, as images run), w = u + i·v, w = a·z + b.

/** {a, b} as [re, im]: w = a·z + b. */
export interface Calibracion {
  a: [number, number];
  b: [number, number];
}

type C = [number, number];
const mul = (p: C, q: C): C => [p[0] * q[0] - p[1] * q[1], p[0] * q[1] + p[1] * q[0]];
const div = (p: C, q: C): C => {
  const d = q[0] * q[0] + q[1] * q[1];
  return [(p[0] * q[0] + p[1] * q[1]) / d, (p[1] * q[0] - p[0] * q[1]) / d];
};
const sub = (p: C, q: C): C => [p[0] - q[0], p[1] - q[1]];
const add = (p: C, q: C): C => [p[0] + q[0], p[1] + q[1]];
const z = (x: number, y: number): C => [x, -y];
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Two model points must be this far apart (m), and their clicks this far apart (px). */
export const MIN_METROS = 1;
export const MIN_PIXELES = 20;

/** The calibration from two model points and where they are on the image; an error text when they cannot be used. */
export function calibrarConDos(m1: { x: number; y: number }, p1: { u: number; v: number }, m2: { x: number; y: number }, p2: { u: number; v: number }): Calibracion | string {
  if (Math.hypot(m2.x - m1.x, m2.y - m1.y) < MIN_METROS) return `Los dos puntos del modelo están a menos de ${MIN_METROS} m: elija dos puntos más separados.`;
  if (Math.hypot(p2.u - p1.u, p2.v - p1.v) < MIN_PIXELES) return "Los dos clics quedaron casi en el mismo sitio del plano: haga clic donde está cada punto.";
  const z1 = z(m1.x, m1.y);
  const w1: C = [p1.u, p1.v];
  const a = div(sub([p2.u, p2.v], w1), sub(z(m2.x, m2.y), z1));
  const b = sub(w1, mul(a, z1));
  return { a: [r6(a[0]), r6(a[1])], b: [r6(b[0]), r6(b[1])] };
}

/** Where a model point falls on the image (px). */
export function aPixel(c: Calibracion, x: number, y: number): { u: number; v: number } {
  const w = add(mul(c.a, z(x, y)), c.b);
  return { u: w[0], v: w[1] };
}

/** Back: the model point (m) at a pixel of the image. */
export function dePixel(c: Calibracion, u: number, v: number): { x: number; y: number } {
  const q = div(sub([u, v], c.b), c.a);
  return { x: q[0], y: -q[1] };
}

/** Pixels per metre. */
export function escalaDe(c: Calibracion): number {
  return Math.hypot(c.a[0], c.a[1]);
}

/**
 * A model azimuth (degrees counter-clockwise from +X) as an angle on the image as it is seen
 * (degrees counter-clockwise, y up on screen): what the radar needs.
 */
export function anguloEnImagen(c: Calibracion, azimut: number): number {
  const t = (azimut * Math.PI) / 180;
  const d = mul(c.a, z(Math.cos(t), Math.sin(t)));
  return (Math.atan2(-d[1], d[0]) * 180) / Math.PI;
}

/**
 * The calibration a top view of the 3D viewer should have, from the camera it was taken with: centred
 * on (cx, cy), +Y up, `orthoSize` metres from top to bottom of the image. Only an estimate: the person
 * checks the points over the image and calibrates with two clicks if they do not fall in place.
 */
export function calibracionDeVista(cx: number, cy: number, orthoSize: number, ancho: number, alto: number): Calibracion {
  const s = alto / orthoSize;
  return { a: [r6(s), 0], b: [r6(ancho / 2 - s * cx), r6(alto / 2 + s * cy)] };
}

/** A calibration that came from the browser, or null when it is not one. */
export function leerCalibracion(v: unknown): Calibracion | null {
  const o = v as { a?: unknown; b?: unknown } | null;
  const par = (p: unknown): p is C => Array.isArray(p) && p.length === 2 && p.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e9);
  if (!o || !par(o.a) || !par(o.b)) return null;
  const s = Math.hypot(o.a[0], o.a[1]);
  if (!(s >= 1e-3 && s <= 1e5)) return null;
  return { a: [o.a[0], o.a[1]], b: [o.b[0], o.b[1]] };
}

/**
 * The part of the image the map shows: around the floor's points (mapped), with a margin of a quarter
 * of their spread and at least 4 m, inside the image. Without points, the whole image.
 */
export function recorteDe(c: Calibracion, puntos: readonly { x: number; y: number }[], ancho: number, alto: number): { u0: number; v0: number; u1: number; v1: number } {
  if (!puntos.length) return { u0: 0, v0: 0, u1: ancho, v1: alto };
  const px = puntos.map((p) => aPixel(c, p.x, p.y));
  const us = px.map((p) => p.u);
  const vs = px.map((p) => p.v);
  const [umin, umax, vmin, vmax] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const margen = Math.max(0.25 * Math.max(umax - umin, vmax - vmin), 4 * escalaDe(c));
  const u0 = Math.max(0, umin - margen);
  const v0 = Math.max(0, vmin - margen);
  const u1 = Math.min(ancho, umax + margen);
  const v1 = Math.min(alto, vmax + margen);
  return u1 - u0 > 1 && v1 - v0 > 1 ? { u0, v0, u1, v1 } : { u0: 0, v0: 0, u1: ancho, v1: alto };
}
