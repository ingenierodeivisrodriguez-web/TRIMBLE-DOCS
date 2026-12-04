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

/** The floor map's area (model x, y): a pin never goes outside it. */
export interface Rango {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A spot of the floor brought inside the map's area. */
export function dentroDelRango(p: { x: number; y: number }, r?: Rango | null): { x: number; y: number } {
  if (!r) return p;
  return { x: Math.min(Math.max(p.x, r.minX), r.maxX), y: Math.min(Math.max(p.y, r.minY), r.maxY) };
}

/** How far a ray from inside the map's area may go before leaving it (horizontally); Infinity without an area. */
export function hastaElBorde(o: Vec3, d: Vec3, r?: Rango | null): number {
  if (!r || o[0] < r.minX || o[0] > r.maxX || o[1] < r.minY || o[1] > r.maxY) return Infinity;
  let t = Infinity;
  if (d[0] > 1e-12) t = Math.min(t, (r.maxX - o[0]) / d[0]);
  if (d[0] < -1e-12) t = Math.min(t, (r.minX - o[0]) / d[0]);
  if (d[1] > 1e-12) t = Math.min(t, (r.maxY - o[1]) / d[1]);
  if (d[1] < -1e-12) t = Math.min(t, (r.minY - o[1]) / d[1]);
  return t;
}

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
export function posicionEnPlanta(tripode: Vec3, plantaPedida: { x: number; y: number }, pitch: number, rango?: Rango | null): Vec3 {
  const planta = dentroDelRango(plantaPedida, rango);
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
  rango?: Rango | null,
): Vec3 {
  if (a.plantaX !== null && a.plantaY !== null) return posicionEnPlanta(tripode, { x: a.plantaX, y: a.plantaY }, a.pitch, rango);
  return posicionAccion(tripode, rumboGrados, a.yaw, a.pitch, cajas, rango);
}

const normalizarYaw = (y: number) => {
  let v = y % (2 * Math.PI);
  if (v > Math.PI) v -= 2 * Math.PI;
  if (v <= -Math.PI) v += 2 * Math.PI;
  return Math.round(v * 1e6) / 1e6;
};

/**
 * An action's pin dropped on the floor map: the spot (inside the map) and the photo's pin that looks at
 * it, at the same height it had (yaw from the rumbo; pitch keeping z). Without rumbo the photo's pin
 * cannot follow: yaw and pitch null.
 */
export function sitioDesdeMapa(
  tripode: Vec3,
  rumboGrados: number | null,
  plantaPedida: { x: number; y: number },
  zActual: number,
  rango?: Rango | null,
): { planta: { x: number; y: number }; yaw: number | null; pitch: number | null } {
  const p = dentroDelRango(plantaPedida, rango);
  const planta = { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 };
  if (rumboGrados === null) return { planta, yaw: null, pitch: null };
  const dx = planta.x - tripode[0];
  const dy = planta.y - tripode[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { planta, yaw: null, pitch: null };
  const yaw = normalizarYaw((rumboGrados * Math.PI) / 180 - Math.atan2(dy, dx));
  const pitch = Math.round(Math.atan2(zActual - tripode[2], d) * 1e6) / 1e6;
  return { planta, yaw, pitch };
}

/**
 * The photo's pin moved: where it goes on the floor map. A pin placed on the map keeps its distance
 * from the tripod in the new direction (inside the map); one worked out from the photo stays so (null).
 */
export function plantaDesdeFoto(
  tripode: Vec3,
  rumboGrados: number | null,
  yaw: number,
  plantaActual: { x: number; y: number } | null,
  rango?: Rango | null,
): { x: number; y: number } | null {
  if (!plantaActual || rumboGrados === null) return plantaActual ? dentroDelRango(plantaActual, rango) : null;
  const d = Math.max(Math.hypot(plantaActual.x - tripode[0], plantaActual.y - tripode[1]), MIN_DISTANCIA_M);
  const dir = direccionAccion(rumboGrados, yaw, 0);
  const t = Math.min(d, Math.max(hastaElBorde(tripode, dir, rango), MIN_DISTANCIA_M));
  const p = { x: tripode[0] + dir[0] * t, y: tripode[1] + dir[1] * t };
  return { x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 };
}

/**
 * The pin's place in the model: the nearest element the ray from the tripod meets between
 * MIN_DISTANCIA_M and MAX_DISTANCIA_M (a little before its face), or DISTANCIA_SIN_CHOQUE_M along the
 * ray. Without a calibrated rumbo the direction is unknown: the tripod itself.
 */
export function posicionAccion(tripode: Vec3, rumboGrados: number | null, yaw: number, pitch: number, cajas: Iterable<Caja>, rango?: Rango | null): Vec3 {
  if (rumboGrados === null) return tripode;
  const d = direccionAccion(rumboGrados, yaw, pitch);
  let mejor = Infinity;
  for (const c of cajas) {
    const t = rayoCaja(tripode, d, c);
    if (t !== null && t >= MIN_DISTANCIA_M && t <= MAX_DISTANCIA_M && t < mejor) mejor = t;
  }
  let t = Number.isFinite(mejor) ? Math.max(mejor - 0.05, MIN_DISTANCIA_M) : DISTANCIA_SIN_CHOQUE_M;
  // Never outside the floor map's area (a ray through a window would leave the building).
  const borde = hastaElBorde(tripode, d, rango);
  if (borde < t) t = Math.max(borde - 0.05, 0);
  return [tripode[0] + d[0] * t, tripode[1] + d[1] * t, tripode[2] + d[2] * t].map((v) => Math.round(v * 1000) / 1000) as Vec3;
}

/** How far an action is from the point's tripod on the floor (m, one decimal), to show next to it. */
export function distanciaAlTripode(tripode: Vec3, p: Vec3): number {
  return Math.round(Math.hypot(p[0] - tripode[0], p[1] - tripode[1]) * 10) / 10;
}
