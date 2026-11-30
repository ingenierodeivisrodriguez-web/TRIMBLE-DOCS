// Pure rules of the automatic association between a 360° point and the model elements it sees
// (owner's decisions of 30-11-2026): elements of the same floor, at most 8 m from the tripod, that
// can be seen from the camera (a wall hides what is behind it); an element seen from two points
// belongs to the closer one, and an element is in one point only.
//
// The geometry is the elements' bounding boxes as the 3D viewer gives them (viewer frame, metres,
// the same frame as the points). Boxes are not the exact shape: a diagonal wall's box is far bigger
// than the wall, so only thin boxes (axis-aligned walls, slabs, columns) hide other elements. What
// the boxes get wrong, a person fixes by hand.

import type { FuenteElemento, RefElemento, Vec3 } from "./types";

export interface Caja {
  min: Vec3;
  max: Vec3;
}

/** An element read from the viewer. `clave` is unique in the session (viewer model + runtime id). */
export interface ElementoModelo {
  clave: string;
  /** IFC class in capitals ("IFCWALL"); "" when the viewer does not give one. */
  clase: string;
  caja: Caja;
}

/** How far from the tripod (horizontally) an element can be. */
export const RADIO_M = 8;
/** The floor band: from this far below the floor the tripod stands on… */
export const BAJO_PISO_M = 0.6;
/** …to this far above it. */
export const ALTO_PISO_M = 3.5;
/** A box hides what is behind it only when it is this thin in some direction (walls, slabs, columns). */
export const MAX_GROSOR_OCLUSOR_M = 0.8;
/** Boxes bigger than this are not elements (whole buildings, broken geometry). */
export const MAX_LADO_M = 500;
/** Occluder boxes are shrunk by this, so walls that touch at a corner or a face do not hide each other. */
const HOLGURA_M = 0.01;

/** Classes that are not physical elements (spatial structure, openings, annotations, systems). */
const NO_FISICAS = new Set([
  "IFCPROJECT", "IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY", "IFCSPACE", "IFCZONE", "IFCSPATIALZONE",
  "IFCSPATIALELEMENT", "IFCEXTERNALSPATIALELEMENT", "IFCFACILITY", "IFCFACILITYPART", "IFCBRIDGE", "IFCROAD",
  "IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE", "IFCVOIDINGFEATURE", "IFCVIRTUALELEMENT", "IFCANNOTATION",
  "IFCGRID", "IFCGRIDAXIS", "IFCGROUP", "IFCSYSTEM", "IFCBUILDINGSYSTEM", "IFCDISTRIBUTIONSYSTEM",
  "IFCDISTRIBUTIONCIRCUIT", "IFCSTRUCTURALANALYSISMODEL", "IFCPORT", "IFCDISTRIBUTIONPORT", "IFCALIGNMENT",
  "IFCREFERENT", "IFCPOSITIONINGELEMENT", "IFCLINEARPOSITIONINGELEMENT",
]);
/** Classes whose thin boxes hide what is behind them. */
const OCLUSORAS = /^IFC(WALL|COLUMN|SLAB|ROOF)/;

export const claseNormal = (clase: string | null | undefined) => (clase ?? "").trim().toUpperCase();

/** Physical elements: every modelled element except spatial structure, openings, annotations and types. */
export function esFisico(clase: string): boolean {
  const c = claseNormal(clase);
  return !NO_FISICAS.has(c) && !/TYPE$/.test(c) && !c.startsWith("IFCREL");
}

/** A box with finite coordinates, not inverted and not absurdly big. */
export function cajaValida(c: unknown): c is Caja {
  const k = c as Caja | null;
  if (!k?.min || !k?.max) return false;
  for (let i = 0; i < 3; i++) {
    const a = k.min[i], b = k.max[i];
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a || b - a > MAX_LADO_M) return false;
  }
  return true;
}

/** {x, y, z} boxes as the viewer gives them, into a Caja (null when not usable). */
export function cajaDeVisor(b: { min?: { x: number; y: number; z: number }; max?: { x: number; y: number; z: number } } | null | undefined): Caja | null {
  if (!b?.min || !b?.max) return null;
  const c: Caja = { min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] };
  return cajaValida(c) ? c : null;
}

const acotar = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** The point of the box closest to `p`. */
export function puntoMasCercano(p: Vec3, c: Caja): Vec3 {
  return [acotar(p[0], c.min[0], c.max[0]), acotar(p[1], c.min[1], c.max[1]), acotar(p[2], c.min[2], c.max[2])];
}

const distancia = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** From `p` to the closest point of the box, metres (0 inside it). */
export function distanciaACaja(p: Vec3, c: Caja): number {
  return distancia(p, puntoMasCercano(p, c));
}

/** Same, seen from above (x, y only). */
export function distanciaHorizontalACaja(p: Vec3, c: Caja): number {
  const q = puntoMasCercano(p, c);
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

/** Within the radius (seen from above) and touching the floor band of the tripod's floor. */
export function enEntorno(c: Caja, ojo: Vec3, pisoZ: number, radio = RADIO_M): boolean {
  return distanciaHorizontalACaja(ojo, c) <= radio && c.max[2] >= pisoZ - BAJO_PISO_M && c.min[2] <= pisoZ + ALTO_PISO_M;
}

/** Hides what is behind it: a wall, column, slab or roof whose box is thin in some direction. */
export function esOclusor(e: ElementoModelo): boolean {
  if (!OCLUSORAS.test(claseNormal(e.clase))) return false;
  const lados = [0, 1, 2].map((i) => e.caja.max[i] - e.caja.min[i]);
  return Math.min(...lados) <= MAX_GROSOR_OCLUSOR_M;
}

/** Strictly inside the box (on its surface does not count). */
export function dentro(p: Vec3, c: Caja): boolean {
  return [0, 1, 2].every((i) => p[i] > c.min[i] && p[i] < c.max[i]);
}

/**
 * Where the segment a → b enters the box, as a fraction of its length (0 = at a, 1 = at b), or null
 * when it does not go through it. Grazing an edge or a face does not count.
 */
export function entradaSegmento(a: Vec3, b: Vec3, c: Caja): number | null {
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    if (Math.abs(d) < 1e-12) {
      if (a[i] <= c.min[i] || a[i] >= c.max[i]) return null;
      continue;
    }
    let ta = (c.min[i] - a[i]) / d;
    let tb = (c.max[i] - a[i]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t1 - t0 <= 1e-9) return null;
  }
  return t0;
}

/**
 * Where to look at an element from: the point of its box closest to the tripod, its centre, the
 * centres of its six faces and its eight corners (pulled a little inwards, so a ray reaching them
 * does not graze a neighbour's face).
 */
export function muestras(c: Caja, ojo: Vec3): Vec3[] {
  const centro: Vec3 = [0, 1, 2].map((i) => (c.min[i] + c.max[i]) / 2) as Vec3;
  const haciaCentro = (p: Vec3, f: number): Vec3 => [0, 1, 2].map((i) => p[i] + (centro[i] - p[i]) * f) as Vec3;
  const salida: Vec3[] = [haciaCentro(puntoMasCercano(ojo, c), 0.02), centro];
  for (let i = 0; i < 3; i++) {
    for (const lado of [c.min[i], c.max[i]]) {
      const p = [...centro] as Vec3;
      p[i] = lado;
      salida.push(haciaCentro(p, 0.05));
    }
  }
  for (const x of [c.min[0], c.max[0]]) for (const y of [c.min[1], c.max[1]]) for (const z of [c.min[2], c.max[2]]) salida.push(haciaCentro([x, y, z], 0.1));
  return salida;
}

function encoger(c: Caja): Caja {
  const min = [0, 1, 2].map((i) => Math.min(c.min[i] + HOLGURA_M, (c.min[i] + c.max[i]) / 2)) as Vec3;
  const max = [0, 1, 2].map((i) => Math.max(c.max[i] - HOLGURA_M, (c.min[i] + c.max[i]) / 2)) as Vec3;
  return { min, max };
}

/** True when an occluder stands between the tripod and that spot of the element. */
function tapado(ojo: Vec3, m: Vec3, oclusores: { clave: string; caja: Caja }[], propia: string): boolean {
  const largo = distancia(ojo, m);
  for (const o of oclusores) {
    if (o.clave === propia) continue;
    // A door or window inside its wall, or the tripod inside a box: that box does not hide it.
    if (dentro(m, o.caja) || dentro(ojo, o.caja)) continue;
    const t = entradaSegmento(ojo, m, o.caja);
    if (t !== null && t * largo < largo - 0.02) return true;
  }
  return false;
}

/** The element can be seen from the tripod: at least one of its spots is not hidden. */
export function seVe(ojo: Vec3, e: ElementoModelo, oclusores: { clave: string; caja: Caja }[]): boolean {
  return muestras(e.caja, ojo).some((m) => !tapado(ojo, m, oclusores, e.clave));
}

export interface Visible {
  clave: string;
  /** From the tripod to the element, metres (rounded to the centimetre). */
  distancia: number;
}

/**
 * The elements a point sees: physical ones of the same floor, within the radius, not hidden behind
 * a wall, slab or column. `ojo` is the camera (the stored point, tripod height included) and
 * `pisoZ` the floor it stands on. Closest first.
 */
export function visiblesDesde(ojo: Vec3, pisoZ: number, elementos: ElementoModelo[], radio = RADIO_M): Visible[] {
  const validos = elementos.filter((e) => cajaValida(e.caja) && esFisico(e.clase));
  const oclusores = validos
    .filter((e) => esOclusor(e) && enEntorno(e.caja, ojo, pisoZ, radio + 2))
    .map((e) => ({ clave: e.clave, caja: encoger(e.caja) }));
  return validos
    .filter((e) => enEntorno(e.caja, ojo, pisoZ, radio) && seVe(ojo, e, oclusores))
    .map((e) => ({ clave: e.clave, distancia: Math.round(distanciaACaja(ojo, e.caja) * 100) / 100 }))
    .sort((a, b) => a.distancia - b.distancia || a.clave.localeCompare(b.clave));
}

// ------------------------------------------------------------------ the point's association plan

export const claveRef = (r: RefElemento) => `${r.modelId}|${r.guid}`;

/** Where an element already is (lookup by GUID). */
export interface Ocupado {
  puntoId: string;
  codigo: string;
  fuente: FuenteElemento;
  distanciaM: number | null;
}

export interface PlanAsociacion<T extends RefElemento & { distancia: number }> {
  /** Free: they are added to this point. */
  nuevos: T[];
  /** Already in this point. */
  yaEstan: number;
  /** Removed from this point by a person: left out. */
  descartados: number;
  /** In another point that put them there automatically, but closer to this one: the person may move them. */
  masCercaAqui: (T & { desde: Ocupado })[];
  /** In another point, which keeps them (closer, or a person put them there). */
  enOtros: number;
}

/** A centimetre-level tie is not "closer". */
const MEJORA_MINIMA_M = 0.05;

/**
 * What the automatic run of a point does with the elements it sees. It never takes an element from
 * another point by itself: the closer ones come back for the person to confirm.
 */
export function planAsociacion<T extends RefElemento & { distancia: number }>(
  puntoId: string,
  vistos: T[],
  ocupados: Map<string, Ocupado>,
  descartados: Set<string>,
): PlanAsociacion<T> {
  const plan: PlanAsociacion<T> = { nuevos: [], yaEstan: 0, descartados: 0, masCercaAqui: [], enOtros: 0 };
  const vistosYa = new Set<string>();
  for (const v of vistos) {
    const k = claveRef(v);
    if (vistosYa.has(k)) continue;
    vistosYa.add(k);
    const o = ocupados.get(k);
    if (o?.puntoId === puntoId) plan.yaEstan++;
    else if (descartados.has(k)) plan.descartados++;
    else if (!o) plan.nuevos.push(v);
    else if (o.fuente === "auto" && (o.distanciaM === null || v.distancia < o.distanciaM - MEJORA_MINIMA_M)) plan.masCercaAqui.push({ ...v, desde: o });
    else plan.enOtros++;
  }
  return plan;
}

/** "IFCWALLSTANDARDCASE" → "Muro": the class in construction words for the list. */
export function nombreClase(clase: string): string {
  const c = claseNormal(clase);
  const tabla: [RegExp, string][] = [
    [/^IFCWALL/, "Muro"],
    [/^IFCCURTAINWALL/, "Fachada de vidrio"],
    [/^IFCDOOR/, "Puerta"],
    [/^IFCWINDOW/, "Ventana"],
    [/^IFCCOLUMN/, "Columna"],
    [/^IFCBEAM/, "Viga"],
    [/^IFCSLAB/, "Losa"],
    [/^IFCROOF/, "Cubierta"],
    [/^IFCCOVERING/, "Enchape / acabado"],
    [/^IFCSTAIR/, "Escalera"],
    [/^IFCRAMP/, "Rampa"],
    [/^IFCRAILING/, "Baranda"],
    [/^IFCPLATE/, "Placa"],
    [/^IFCMEMBER/, "Perfil"],
    [/^IFCFOOTING/, "Zapata"],
    [/^IFCPILE/, "Pilote"],
    [/^IFCSANITARYTERMINAL/, "Aparato sanitario"],
    [/^IFCFURNI/, "Mueble"],
    [/^IFCPIPE/, "Tubería"],
    [/^IFCDUCT/, "Ducto"],
    [/^IFCCABLE/, "Bandeja / cable"],
    [/^IFCLIGHTFIXTURE|^IFCLAMP/, "Luminaria"],
    [/^IFCFLOWTERMINAL|^IFCAIRTERMINAL/, "Terminal"],
    [/^IFCBUILDINGELEMENTPROXY/, "Otro elemento"],
  ];
  return tabla.find(([r]) => r.test(c))?.[1] ?? (c ? c.replace(/^IFC/, "").toLowerCase().replace(/^./, (l) => l.toUpperCase()) : "Elemento");
}

// ------------------------------------------------------------------ colours per point

/**
 * One colour per point for «Colores por punto»: well apart from each other and from the grey of
 * an unpainted model. With more points than colours they repeat, in order, so points next to each
 * other in the list (same unit) never share one.
 */
export const PALETA_PUNTOS = [
  "#1F77B4", "#FF7F0E", "#2CA02C", "#D62728", "#9467BD", "#8C564B",
  "#E377C2", "#BCBD22", "#17BECF", "#393B79", "#E7BA52", "#3A8F8F",
] as const;

/** The colour of each point id, in the order the points are listed. */
export function coloresDePuntos(puntoIds: string[]): Map<string, string> {
  return new Map(puntoIds.map((id, i) => [id, PALETA_PUNTOS[i % PALETA_PUNTOS.length]]));
}
