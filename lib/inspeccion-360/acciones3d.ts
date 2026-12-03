// Where an action pinned on a 360° photo is in the 3D model (owner's request of 03-12-2026): a ray
// from the point's tripod toward the pin (azimuth = rumbo − yaw, as recorrido.ts; elevation = pitch)
// to the first model element it meets near the tripod. Pure rules with tests.

import type { Caja } from "./elementos";
import type { Vec3 } from "./types";

/** Elements nearer than this are skipped (the tripod's own surroundings). */
export const MIN_DISTANCIA_M = 0.3;
/** Farther than this the ray stops looking. */
export const MAX_DISTANCIA_M = 15;
/** Without an element hit (or without rumbo), the pin goes this far along the ray. */
export const DISTANCIA_SIN_CHOQUE_M = 2;

/** The unit direction of a pin seen from the tripod, in the model's frame. */
export function direccionAccion(rumboGrados: number, yaw: number, pitch: number): Vec3 {
  const az = (rumboGrados * Math.PI) / 180 - yaw;
  const c = Math.cos(pitch);
  return [c * Math.cos(az), c * Math.sin(az), Math.sin(pitch)];
}

/** Where a ray enters a box (distance along the ray), or null when it misses (slab method). */
export function rayoCaja(o: Vec3, d: Vec3, c: Caja): number | null {
  let t0 = -Infinity;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < c.min[i] || o[i] > c.max[i]) return null;
      continue;
    }
    let a = (c.min[i] - o[i]) / d[i];
    let b = (c.max[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  if (t1 < 0) return null;
  // Starting inside the box: where it leaves.
  return t0 >= 0 ? t0 : t1;
}

/** Below and above the tripod (m) a pin placed on the floor map may go (about the floor and the ceiling). */
export const BAJO_TRIPODE_M = 1.4;
export const SOBRE_TRIPODE_M = 1.6;

/**
 * The pin of an action placed on the floor map: that x, y; the height follows the photo's pitch at that
 * distance, kept between the floor and the ceiling.
 */
export function posicionEnPlanta(tripode: Vec3, planta: { x: number; y: number }, pitch: number): Vec3 {
  const d = Math.hypot(planta.x - tripode[0], planta.y - tripode[1]);
  const p = Math.max(Math.min(pitch, 1.4), -1.4);
  const z = tripode[2] + Math.min(Math.max(d * Math.tan(p), -BAJO_TRIPODE_M), SOBRE_TRIPODE_M);
  return [planta.x, planta.y, z].map((v) => Math.round(v * 1000) / 1000) as Vec3;
}

/** Where an action is in the model: its spot on the floor map when the person placed it, else from the photo. */
export function posicionDeAccion(
  tripode: Vec3,
  rumboGrados: number | null,
  a: { yaw: number; pitch: number; plantaX: number | null; plantaY: number | null },
  cajas: Iterable<Caja>,
): Vec3 {
  if (a.plantaX !== null && a.plantaY !== null) return posicionEnPlanta(tripode, { x: a.plantaX, y: a.plantaY }, a.pitch);
  return posicionAccion(tripode, rumboGrados, a.yaw, a.pitch, cajas);
}

/**
 * The pin's place in the model: the nearest element the ray from the tripod meets between
 * MIN_DISTANCIA_M and MAX_DISTANCIA_M (a little before its face), or DISTANCIA_SIN_CHOQUE_M along the
 * ray. Without a calibrated rumbo the direction is unknown: the tripod itself.
 */
export function posicionAccion(tripode: Vec3, rumboGrados: number | null, yaw: number, pitch: number, cajas: Iterable<Caja>): Vec3 {
  if (rumboGrados === null) return tripode;
  const d = direccionAccion(rumboGrados, yaw, pitch);
  let mejor = Infinity;
  for (const c of cajas) {
    const t = rayoCaja(tripode, d, c);
    if (t !== null && t >= MIN_DISTANCIA_M && t <= MAX_DISTANCIA_M && t < mejor) mejor = t;
  }
  const t = Number.isFinite(mejor) ? Math.max(mejor - 0.05, MIN_DISTANCIA_M) : DISTANCIA_SIN_CHOQUE_M;
  return [tripode[0] + d[0] * t, tripode[1] + d[1] * t, tripode[2] + d[2] * t].map((v) => Math.round(v * 1000) / 1000) as Vec3;
}
