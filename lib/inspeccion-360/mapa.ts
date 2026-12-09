// Pure rules of the floor map of the 360° photo viewer: a plan of the floor drawn from the model
// elements' boxes (a cut at 1.2 m above the floor, as a floor plan), the points of the same tower
// and floor to walk to with a click, and the "radar": the slice of the floor the photo is looking at,
// turning with the photo.
//
// Conventions (as recorrido.ts): model azimuth in degrees counter-clockwise from +X; photo yaw in
// radians growing clockwise seen from above, with the photo's alignment turn applied; the rumbo of
// a point is the azimuth its photos face at yaw 0. So the azimuth looked at is rumbo − yaw.

import type { Caja } from "./elementos";
import { anguloEnImagen, aPixel, dePixel, recorteDe } from "./plano";
import { compararPisos, franjaDeReferencia, type ReferenciaPiso } from "./pisos";
import { normalizar360 } from "./recorrido";
import type { PuntoVista } from "./types";

const GRADOS = 180 / Math.PI;

/** [x0, y0, x1, y1] in metres, viewer frame, x0 ≤ x1 and y0 ≤ y1. */
export type Rect = [number, number, number, number];

export interface Plano {
  /** Floors and slabs at the point's floor level. */
  losas: Rect[];
  /** Thin elements cut by the plan's plane (walls, columns, railings). */
  muros: Rect[];
}

export interface Limites {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Height of the plan's cut above the floor (m). */
export const CORTE_M = 1.2;
/** Most rectangles the plan keeps of each kind (the biggest ones). */
export const MAX_RECTS = 2500;
/** Margin around the floor's points (m). */
export const MARGEN_M = 4;

const cm = (n: number) => Math.round(n * 100) / 100;

/** The box around a set of points, with a margin. */
export function limitesDe(puntos: readonly { x: number; y: number }[], margen = MARGEN_M): Limites | null {
  if (!puntos.length) return null;
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  return { minX: Math.min(...xs) - margen, minY: Math.min(...ys) - margen, maxX: Math.max(...xs) + margen, maxY: Math.max(...ys) + margen };
}

const corta = (c: Caja, l: Limites) => c.max[0] >= l.minX && c.min[0] <= l.maxX && c.max[1] >= l.minY && c.min[1] <= l.maxY;
const rect = (c: Caja, l: Limites): Rect => [cm(Math.max(c.min[0], l.minX)), cm(Math.max(c.min[1], l.minY)), cm(Math.min(c.max[0], l.maxX)), cm(Math.min(c.max[1], l.maxY))];
const area = (r: Rect) => (r[2] - r[0]) * (r[3] - r[1]);

/**
 * The plan of a floor from the boxes of the loaded models, within `limites`:
 * - slabs: boxes whose top is within 0.4 m below and 0.15 m above the floor, thinner than 0.6 m and
 *   of 1 m² or more;
 * - walls: boxes the cut plane (1.2 m above the floor) goes through, thin in plan (0.8 m or less,
 *   like the walls that hide others in elementos.ts) and at least 0.15 m long. A wall in diagonal has a
 *   wide box and is left out rather than drawn as a block.
 */
export function planoDelPiso(cajas: Iterable<Caja>, pisoZ: number, limites: Limites): Plano {
  const corte = pisoZ + CORTE_M;
  const losas: Rect[] = [];
  const muros: Rect[] = [];
  for (const c of cajas) {
    if (!corta(c, limites)) continue;
    const dx = c.max[0] - c.min[0];
    const dy = c.max[1] - c.min[1];
    const dz = c.max[2] - c.min[2];
    if (c.max[2] >= pisoZ - 0.4 && c.max[2] <= pisoZ + 0.15 && dz < 0.6 && dx * dy >= 1) losas.push(rect(c, limites));
    else if (c.min[2] <= corte && c.max[2] >= corte && Math.min(dx, dy) <= 0.8 && Math.max(dx, dy) >= 0.15) muros.push(rect(c, limites));
  }
  const mayores = (l: Rect[]) => (l.length > MAX_RECTS ? [...l].sort((a, b) => area(b) - area(a)).slice(0, MAX_RECTS) : l);
  return { losas: mayores(losas), muros: mayores(muros) };
}

/** A point on the map. */
export interface PuntoMapa {
  id: string;
  /** Short label: C02. */
  etiqueta: string;
  codigo: string;
  espacio: string;
  x: number;
  y: number;
  /** Only points with photos can be walked to. */
  conFotos: boolean;
  /** Colour of the point by its actions (conEstados); none: pendiente. */
  estado?: EstadoPuntoMapa;
}

/**
 * A capture point's state on the map, by its actions (owner's OK of 04-12-2026): no_conformidad when
 * it has a non-conformity not closed yet (open or in process); verificado when it has actions and all
 * are closed; pendiente otherwise (no actions, or some still open). Cancelled actions do not count.
 */
export type EstadoPuntoMapa = "verificado" | "pendiente" | "no_conformidad";
export const COLOR_ESTADO_PUNTO: Record<EstadoPuntoMapa, string> = { verificado: "#0063A3", pendiente: "#7A8A94", no_conformidad: "#DA212C" };
export const NOMBRE_ESTADO_PUNTO: Record<EstadoPuntoMapa, string> = { verificado: "Verificado", pendiente: "Pendiente", no_conformidad: "No conformidad" };

export function estadosDePuntos(acciones: readonly { puntoId: string; tipo: string; estado: string; anulada: boolean }[]): Map<string, EstadoPuntoMapa> {
  const porPunto = new Map<string, { abiertas: number; nc: boolean; total: number }>();
  for (const a of acciones) {
    if (a.anulada) continue;
    const s = porPunto.get(a.puntoId) ?? { abiertas: 0, nc: false, total: 0 };
    s.total++;
    if (a.estado !== "cerrada") {
      s.abiertas++;
      if (a.tipo === "no_conformidad") s.nc = true;
    }
    porPunto.set(a.puntoId, s);
  }
  const r = new Map<string, EstadoPuntoMapa>();
  for (const [id, s] of porPunto) r.set(id, s.nc ? "no_conformidad" : s.abiertas === 0 ? "verificado" : "pendiente");
  return r;
}

/** The floor's points with their state (pendiente when the point has no actions). */
export function conEstados(puntos: readonly PuntoMapa[], estados: ReadonlyMap<string, EstadoPuntoMapa>): PuntoMapa[] {
  return puntos.map((p) => ({ ...p, estado: estados.get(p.id) ?? "pendiente" }));
}

/** A model azimuth as a compass bearing from the model's north (+Y), clockwise, 0–359 (whole degrees). */
export function rumboDeBrujula(azimut: number): number {
  return Math.round(normalizar360(90 - azimut)) % 360;
}

/** The active points of the same tower and floor as `punto` (itself included). */
export function puntosDelPiso(punto: PuntoVista, puntos: readonly PuntoVista[]): PuntoMapa[] {
  return puntos
    .filter((p) => p.estado === "activo" && p.torre === punto.torre && p.piso === punto.piso)
    .map((p) => ({ id: p.id, etiqueta: `C${String(p.numero).padStart(2, "0")}`, codigo: p.codigo, espacio: p.espacio, x: cm(p.x), y: cm(p.y), conFotos: p.capturas > 0 || p.id === punto.id }));
}

/** Everything the map needs (also handed to the full screen tab). */
export interface DatosMapa {
  /** "T1 · P2". */
  titulo: string;
  actualId: string;
  /** The current point's rumbo; null: not calibrated (no radar). */
  rumbo: number | null;
  puntos: PuntoMapa[];
  limites: Limites;
  /** null while it is read from the model (or when no model is loaded). */
  plano: Plano | null;
  /** The floor's calibrated background plan (bloque 6); when there is one, it replaces `plano`. */
  fondo?: FondoMapa | null;
  /** The actions of this point's photos, where they are on the floor (bloque 8). */
  acciones?: AccionMapa[];
}

/** An action on the floor map: the person may drag it to where it really is (then the 3D viewer puts it there). */
export interface AccionMapa {
  id: string;
  version: number;
  /** Model x, y (m). */
  x: number;
  y: number;
  color: string;
  /** Tooltip text. */
  detalle: string;
  /** Placed by a person on the map (else worked out from the photo). */
  ubicada: boolean;
  /** The caller may move it (editors). */
  movible: boolean;
}

/** The model azimuth the photo looks at (degrees), for a point with that rumbo. */
export function azimutDeVista(rumbo: number, yaw: number): number {
  return normalizar360(rumbo - yaw * GRADOS);
}

/** Photo Sphere Viewer's default fields of view (vertical, degrees) at zoom 0 and 100. */
const FOV_MAX = 90;
const FOV_MIN = 30;

/** The horizontal angle the photo shows (degrees) at a zoom level (0–100) and screen aspect (width / height). */
export function anguloVisible(zoom: number, aspecto: number): number {
  const z = Math.min(Math.max(Number.isFinite(zoom) ? zoom : 0, 0), 100);
  const vertical = (FOV_MAX + ((FOV_MIN - FOV_MAX) * z) / 100) / GRADOS;
  const a = Number.isFinite(aspecto) && aspecto > 0 ? aspecto : 1.6;
  return Math.min(2 * Math.atan(Math.tan(vertical / 2) * a) * GRADOS, 170);
}

/**
 * The radar's slice as an SVG path, in map coordinates (x right, y down: the model's y flipped):
 * from the point, `radio` metres toward `azimut` ± half of `angulo`.
 */
export function sectorRadar(x: number, y: number, azimut: number, angulo: number, radio: number): string {
  const a0 = (azimut - angulo / 2) / GRADOS;
  const a1 = (azimut + angulo / 2) / GRADOS;
  const p = (a: number) => `${cm(x + radio * Math.cos(a))} ${cm(-(y + radio * Math.sin(a)))}`;
  const grande = angulo > 180 ? 1 : 0;
  // Counter-clockwise in the model still looks counter-clockwise on screen: sweep flag 0.
  return `M ${cm(x)} ${cm(-y)} L ${p(a0)} A ${radio} ${radio} 0 ${grande} 0 ${p(a1)} Z`;
}

/** How the floor fits a W × H px box: one scale for x and y (never stretched), centred, y up. */
export interface EncajeMapa {
  escala: number;
  x: (mx: number) => number;
  y: (my: number) => number;
}

export function encajar(l: Limites, ancho: number, alto: number, margen = 8): EncajeMapa {
  const w = Math.max(l.maxX - l.minX, 1e-6);
  const h = Math.max(l.maxY - l.minY, 1e-6);
  const escala = Math.max(Math.min((ancho - 2 * margen) / w, (alto - 2 * margen) / h), 1e-6);
  const ox = (ancho - w * escala) / 2;
  const oy = (alto - h * escala) / 2;
  return { escala, x: (mx) => ox + (mx - l.minX) * escala, y: (my) => oy + (l.maxY - my) * escala };
}

/** The radar's slice in screen pixels (y down), from (cx, cy), `radio` px toward the model azimuth. */
export function sectorEnPantalla(cx: number, cy: number, azimut: number, angulo: number, radio: number): string {
  const a0 = (azimut - angulo / 2) / GRADOS;
  const a1 = (azimut + angulo / 2) / GRADOS;
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const p = (a: number) => `${r1(cx + radio * Math.cos(a))} ${r1(cy - radio * Math.sin(a))}`;
  return `M ${r1(cx)} ${r1(cy)} L ${p(a0)} A ${r1(radio)} ${r1(radio)} 0 ${angulo > 180 ? 1 : 0} 0 ${p(a1)} Z`;
}

/** A floor's background plan as the map draws it: its image and calibration. */
export interface FondoMapa {
  url: string;
  /** For the full screen tab (a blob: URL of the panel may not open there). */
  blob?: Blob;
  ancho: number;
  alto: number;
  calibracion: import("./plano").Calibracion;
}

/** Where things go on the map's screen box: model points, the background image and the radar's angle. */
export interface Proyeccion {
  alto: number;
  punto: (x: number, y: number) => { X: number; Y: number };
  /** Back: a spot of the map (px) as a model point (m). */
  modelo: (X: number, Y: number) => { x: number; y: number };
  /** A model azimuth as an angle on screen (degrees counter-clockwise, y up). */
  angulo: (azimut: number) => number;
  /** Where the background image is drawn (px), when there is one. */
  imagen: { x: number; y: number; ancho: number; alto: number } | null;
}

const altoPara = (ancho: number, proporcion: number) => Math.round(Math.min(Math.max(ancho * proporcion, ancho * 0.55), ancho * 1.1));

/** The map's projection without a background plan: the model's frame fitted to the box. */
export function proyeccionSinFondo(l: Limites, ancho: number, margen = 10): Proyeccion {
  const alto = altoPara(ancho, Math.max(l.maxY - l.minY, 1) / Math.max(l.maxX - l.minX, 1));
  const e = encajar(l, ancho, alto, margen);
  const w = Math.max(l.maxX - l.minX, 1e-6);
  const h = Math.max(l.maxY - l.minY, 1e-6);
  const ox = (ancho - w * e.escala) / 2;
  const oy = (alto - h * e.escala) / 2;
  return {
    alto,
    punto: (x, y) => ({ X: e.x(x), Y: e.y(y) }),
    modelo: (X, Y) => ({ x: l.minX + (X - ox) / e.escala, y: l.maxY - (Y - oy) / e.escala }),
    angulo: (az) => az,
    imagen: null,
  };
}

/** The map's projection over a calibrated plan: the part of the image around the floor's points. */
export function proyeccionConFondo(f: Pick<FondoMapa, "ancho" | "alto" | "calibracion">, puntos: readonly { x: number; y: number }[], ancho: number, margen = 10): Proyeccion {
  const r = recorteDe(f.calibracion, puntos, f.ancho, f.alto);
  const rw = r.u1 - r.u0;
  const rh = r.v1 - r.v0;
  const alto = altoPara(ancho, rh / rw);
  const k = Math.min((ancho - 2 * margen) / rw, (alto - 2 * margen) / rh);
  const ox = (ancho - rw * k) / 2 - r.u0 * k;
  const oy = (alto - rh * k) / 2 - r.v0 * k;
  return {
    alto,
    punto: (x, y) => {
      const p = aPixel(f.calibracion, x, y);
      return { X: ox + p.u * k, Y: oy + p.v * k };
    },
    modelo: (X, Y) => dePixel(f.calibracion, (X - ox) / k, (Y - oy) / k),
    angulo: (az) => anguloEnImagen(f.calibracion, az),
    imagen: { x: ox, y: oy, ancho: f.ancho * k, alto: f.alto * k },
  };
}

/** How far off the image a point may fall and still count as on it (share of the image's longer side). */
export const HOLGURA_FONDO = 0.03;

/**
 * Whether the floor's calibrated plan misses the point the map is shown for: the current point (or, without
 * one, every point) falls off the image, e.g. a plan calibrated with the points of another model. The map then
 * draws the model's plan instead and says so.
 */
export function fondoNoCubre(f: Pick<FondoMapa, "ancho" | "alto" | "calibracion">, puntos: readonly { id: string; x: number; y: number }[], actualId: string): boolean {
  const actual = puntos.find((p) => p.id === actualId);
  const vistos = actual ? [actual] : puntos;
  if (!vistos.length) return false;
  const h = HOLGURA_FONDO * Math.max(f.ancho, f.alto);
  const dentro = (p: { x: number; y: number }) => {
    const { u, v } = aPixel(f.calibracion, p.x, p.y);
    return u >= -h && u <= f.ancho + h && v >= -h && v <= f.alto + h;
  };
  return !vistos.some(dentro);
}

/**
 * Points to calibrate a floor's plan with: the active points of the whole tower. Floors stand one
 * over the other, so a point of another floor is in the same place on the plan (x, y); the ones of
 * the floor itself come first. The label says the floor: "P04 · C01".
 */
export function puntosParaCalibrar(punto: { torre: string; piso: string }, puntos: readonly PuntoVista[]): (PuntoMapa & { mismoPiso: boolean })[] {
  return puntos
    .filter((p) => p.estado === "activo" && p.torre === punto.torre)
    .map((p) => ({
      id: p.id,
      etiqueta: `${p.piso} · C${String(p.numero).padStart(2, "0")}`,
      codigo: p.codigo,
      espacio: p.espacio,
      x: cm(p.x),
      y: cm(p.y),
      conFotos: p.capturas > 0,
      mismoPiso: p.piso === punto.piso,
    }))
    .sort((a, b) => Number(b.mismoPiso) - Number(a.mismoPiso) || a.etiqueta.localeCompare(b.etiqueta));
}

/** A floor in «Planos de los pisos»: its active points and its plan in force. */
export interface PisoConPlano {
  torre: string;
  piso: string;
  puntos: number;
  plano: import("./types").PlanoVista | null;
}

/**
 * The floors to configure: the ones with active points, the ones with a plan and the ones added by
 * hand (not saved until they get a plan), by tower and floor.
 */
export function pisosDelProyecto(puntos: readonly PuntoVista[], planos: readonly import("./types").PlanoVista[], agregados: readonly { torre: string; piso: string }[] = []): PisoConPlano[] {
  const m = new Map<string, PisoConPlano>();
  const de = (torre: string, piso: string) => {
    const k = `${torre}|${piso}`;
    if (!m.has(k)) m.set(k, { torre, piso, puntos: 0, plano: null });
    return m.get(k)!;
  };
  for (const p of puntos) if (p.estado === "activo") de(p.torre, p.piso).puntos++;
  for (const p of planos) de(p.torre, p.piso).plano = p;
  for (const a of agregados) de(a.torre, a.piso);
  const orden = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });
  return [...m.values()].sort((a, b) => orden(a.torre, b.torre) || compararPisos(a.piso, b.piso));
}

/** A floor for a list: "P05 — plano calibrado · 2 puntos" (or "sin plano", "plano sin calibrar"). */
export function etiquetaPiso(p: PisoConPlano): string {
  const plano = p.plano ? (p.plano.calibracion ? "plano calibrado" : "plano sin calibrar") : "sin plano";
  return `${p.piso} — ${plano}${p.puntos ? ` · ${p.puntos} punto${p.puntos === 1 ? "" : "s"}` : ""}`;
}

/** Floors with points whose plan is missing or not calibrated (the configuration still to do). */
export function pisosPendientes(pisos: readonly PisoConPlano[]): PisoConPlano[] {
  return pisos.filter((p) => p.puntos > 0 && !p.plano?.calibracion);
}

/** A floor's height band in the model (m): from its floor up to the next floor of the tower. */
export interface FranjaPiso {
  z0: number;
  z1: number;
  /** The floor's outline [x0, y0, x1, y1] when its reference gives one: elements outside are left out. */
  contorno?: [number, number, number, number] | null;
}

/** Storey height used when the tower has no point on a higher floor. */
export const ALTURA_PISO_M = 3.5;

/**
 * The band of a floor from its points: its level is the average floor under their tripods, and it
 * reaches the level of the next floor up of the same tower (or ALTURA_PISO_M above). null without
 * active points on that floor.
 */
export function franjaDelPiso(torre: string, piso: string, puntos: readonly PuntoVista[], referencias: readonly Pick<ReferenciaPiso, "torre" | "piso" | "caja">[] = []): FranjaPiso | null {
  const refDe = (t: string, p: string) => referencias.find((r) => r.torre === t && r.piso === p);
  // A floor's level: its reference element's bottom when it has one, else the average floor under its points.
  const nivel = (t: string, p: string) => {
    const r = refDe(t, p);
    if (r) return r.caja.min[2];
    const l = puntos.filter((x) => x.estado === "activo" && x.torre === t && x.piso === p).map((x) => x.z - x.alturaM);
    return l.length ? l.reduce((s, z) => s + z, 0) / l.length : null;
  };
  const z0 = nivel(torre, piso);
  if (z0 === null) return null;
  const pisos = new Set([...puntos.filter((x) => x.estado === "activo" && x.torre === torre).map((x) => x.piso), ...referencias.filter((r) => r.torre === torre).map((r) => r.piso)]);
  pisos.delete(piso);
  const otros = [...pisos].map((p) => nivel(torre, p)).filter((z): z is number => z !== null && z > z0 + 1.5);
  const siguiente = otros.length ? Math.min(...otros) : null;
  const r = refDe(torre, piso);
  if (r) {
    const f = franjaDeReferencia(r.caja, siguiente !== null ? siguiente - z0 : ALTURA_PISO_M);
    return { z0: f.z0, z1: siguiente !== null ? cm(Math.min(siguiente, Math.max(f.z1, z0 + 1.5))) : f.z1, contorno: f.contorno };
  }
  return { z0: cm(z0), z1: cm(siguiente ?? z0 + ALTURA_PISO_M) };
}

/** How far (m) below a floor's level, and below the next floor's, a tripod click still counts for it (slab thickness, uneven floors). */
const TOLERANCIA_TOQUE_M = 0.3;
/** Between towers that only the points can tell apart, the nearest point of the floor must be this close (m). */
const DISTANCIA_TOQUE_M = 25;

/**
 * The floor a tripod click falls on (owner's request of 08-12-2026: placing the tripod fills the tower and
 * floor by itself): the floors whose height band (`franjaDelPiso`, from their points and reference
 * element) holds the click's height and, when the band has an outline, its x and y. A floor with an outline
 * wins over one without; between floors of one tower, the highest level below the click; between towers
 * without an outline, the one with a point nearest to the click (within DISTANCIA_TOQUE_M). null when no
 * floor fits or it cannot be told: the person chooses it.
 */
export function pisoDelToque(
  toque: readonly number[],
  puntos: readonly PuntoVista[],
  referencias: readonly Pick<ReferenciaPiso, "torre" | "piso" | "caja">[] = [],
): { torre: string; piso: string } | null {
  const [x, y, z] = toque;
  const pisos = new Map<string, { torre: string; piso: string }>();
  for (const p of puntos) if (p.estado === "activo") pisos.set(`${p.torre}|${p.piso}`, { torre: p.torre, piso: p.piso });
  for (const r of referencias) pisos.set(`${r.torre}|${r.piso}`, { torre: r.torre, piso: r.piso });
  const candidatos: { torre: string; piso: string; z0: number; contorno: boolean; distancia: number }[] = [];
  for (const k of pisos.values()) {
    const f = franjaDelPiso(k.torre, k.piso, puntos, referencias);
    if (!f || z < f.z0 - TOLERANCIA_TOQUE_M || z >= f.z1 - TOLERANCIA_TOQUE_M) continue;
    if (f.contorno && (x < f.contorno[0] || x > f.contorno[2] || y < f.contorno[1] || y > f.contorno[3])) continue;
    const d = puntos.filter((p) => p.estado === "activo" && p.torre === k.torre && p.piso === k.piso).map((p) => Math.hypot(p.x - x, p.y - y));
    candidatos.push({ ...k, z0: f.z0, contorno: !!f.contorno, distancia: d.length ? Math.min(...d) : Infinity });
  }
  const conContorno = candidatos.filter((c) => c.contorno);
  const lista = conContorno.length ? conContorno : candidatos;
  if (!lista.length) return null;
  let elegido;
  if (new Set(lista.map((c) => c.torre)).size === 1) elegido = [...lista].sort((a, b) => b.z0 - a.z0)[0];
  else {
    elegido = [...lista].sort((a, b) => a.distancia - b.distancia)[0];
    if (elegido.distancia > DISTANCIA_TOQUE_M) return null;
  }
  return { torre: elegido.torre, piso: elegido.piso };
}

/** Whether a model element belongs to a floor: it starts within the band (the floor's slab included) and, with an outline, its centre is inside it. */
export function enFranja(c: Caja, f: FranjaPiso): boolean {
  if (!(c.min[2] >= f.z0 - 0.5 && c.min[2] < f.z1 - 0.5)) return false;
  if (!f.contorno) return true;
  const x = (c.min[0] + c.max[0]) / 2;
  const y = (c.min[1] + c.max[1]) / 2;
  return x >= f.contorno[0] && x <= f.contorno[2] && y >= f.contorno[1] && y <= f.contorno[3];
}
