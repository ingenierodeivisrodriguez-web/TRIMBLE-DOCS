// What the AI sequence reads from the BIM models shown in Trimble's embedded
// viewer (Revit or IFC): each element's type, IFCGUID and level, and which
// partidas it belongs to. The level comes from the element's own properties
// (Revit's "Level", "Reference Level"...) or, when the model has none, from its
// height: elements are grouped by where they start. Never prices.
import { porcentajes, type Ubicacion } from "./edtProgramacion";
import { plegar } from "./format";

export interface ElementoBim {
  modelId: string;
  /** Runtime id in the viewer (to colour or select it). */
  id: number;
  guid: string | null;
  clase: string;
  nombre: string;
  /** Level from its properties (null: none) — see `asignarNiveles`. */
  nivelPropio: string | null;
  /** Lowest point (metres), from its bounding box; null when unknown. */
  zmin: number | null;
}

/** Property names that say which level an element is on, most explicit first. */
const NOMBRES_NIVEL = [
  "nivel",
  "level",
  "nivel de referencia",
  "reference level",
  "nivel base",
  "base level",
  "restriccion de base",
  "base constraint",
  "nivel de planificacion",
  "schedule level",
  "building storey",
  "storey",
  "piso",
];

/** Where a property name stands among the level names (0 = the most explicit), or -1 when it isn't one. */
export function rangoNivel(nombre: string): number {
  return NOMBRES_NIVEL.indexOf(plegar(nombre).replace(/[_.]/g, " ").replace(/\s+/g, " ").trim());
}

/** The level written in an element's properties, if any. */
export function nivelDePropiedades(sets: { properties?: { name: string; value: unknown }[] }[]): string | null {
  let mejor: { rango: number; valor: string } | null = null;
  for (const s of sets) {
    for (const p of s.properties ?? []) {
      if (!p || typeof p.name !== "string") continue;
      const rango = rangoNivel(p.name);
      const valor = typeof p.value === "string" ? p.value.trim() : typeof p.value === "number" ? String(p.value) : "";
      if (rango >= 0 && valor && (!mejor || rango < mejor.rango)) mejor = { rango, valor };
    }
  }
  return mejor?.valor ?? null;
}

export const SIN_NIVEL_BIM = "Sin nivel";

/** IFC classes that organise the model (project, site, levels, groups, spaces...) and are not built. */
const NO_FISICAS = new Set(
  ["ifcproject", "ifcsite", "ifcbuilding", "ifcbuildingstorey", "ifcspace", "ifcgroup", "ifczone", "ifcsystem", "ifcdistributionsystem", "ifcbuildingsystem",
    "ifcannotation", "ifcgrid", "ifcopeningelement", "ifcvirtualelement", "ifcspatialzone", "ifcfacility", "ifcfacilitypart"]
);

/** True for elements that get built (columns, slabs, walls...), false for the model's containers and helpers. */
export function esElementoFisico(clase: string): boolean {
  return !NO_FISICAS.has(clase.trim().toLowerCase());
}

/**
 * Each element's level, and the levels bottom to top. With levels in the
 * properties those are used (ordered by the height of their elements);
 * otherwise elements are grouped by where they start: sorted by height, a new
 * level begins where there is a gap of more than `salto` metres between one
 * element and the next.
 */
export function asignarNiveles(elementos: ElementoBim[], salto = 0.8): { niveles: string[]; nivelDe: Map<ElementoBim, string>; origen: "propiedades" | "altura" } {
  const nivelDe = new Map<ElementoBim, string>();
  const conPropio = elementos.filter((e) => e.nivelPropio).length;
  if (conPropio >= elementos.length / 2 && conPropio > 0) {
    const cota = new Map<string, number>();
    for (const e of elementos) {
      const n = e.nivelPropio ?? SIN_NIVEL_BIM;
      nivelDe.set(e, n);
      if (e.zmin !== null) cota.set(n, Math.min(cota.get(n) ?? Infinity, e.zmin));
    }
    const niveles = [...new Set(nivelDe.values())].sort(
      (a, b) => Number(a === SIN_NIVEL_BIM) - Number(b === SIN_NIVEL_BIM) || (cota.get(a) ?? Infinity) - (cota.get(b) ?? Infinity) || a.localeCompare(b, "es", { numeric: true })
    );
    return { niveles, nivelDe, origen: "propiedades" };
  }
  const conAltura = elementos.filter((e) => e.zmin !== null).sort((a, b) => a.zmin! - b.zmin!);
  const niveles: string[] = [];
  let anterior = -Infinity;
  for (const e of conAltura) {
    if (e.zmin! - anterior > salto) niveles.push(`NIVEL ${niveles.length + 1} (cota ${e.zmin!.toFixed(2)})`);
    anterior = e.zmin!;
    nivelDe.set(e, niveles[niveles.length - 1]);
  }
  for (const e of elementos) if (!nivelDe.has(e)) nivelDe.set(e, SIN_NIVEL_BIM);
  if ([...nivelDe.values()].includes(SIN_NIVEL_BIM)) niveles.push(SIN_NIVEL_BIM);
  return { niveles, nivelDe, origen: "altura" };
}

export interface FilaResumenBim {
  nivel: string;
  /** Partida id, or null for elements without a partida (then `clase` groups them). */
  partida: string | null;
  clase: string;
  elementos: number;
  /** Sum of the linked elements' quantities for that partida (null: not measured). */
  cantidad: number | null;
}

/**
 * What the AI will get: per level (bottom to top), the partidas with how many
 * elements and how much quantity they have there, and the elements without a
 * partida grouped by type.
 */
export function resumenParaIA(
  elementos: ElementoBim[],
  niveles: string[],
  nivelDe: Map<ElementoBim, string>,
  asociados: { ifcGuid: string; itemId: string; cantidad: number | null }[]
): FilaResumenBim[] {
  const porGuid = new Map<string, { itemId: string; cantidad: number | null }[]>();
  for (const a of asociados) porGuid.set(a.ifcGuid, [...(porGuid.get(a.ifcGuid) ?? []), a]);
  const filas = new Map<string, FilaResumenBim>();
  for (const e of elementos) {
    const nivel = nivelDe.get(e) ?? SIN_NIVEL_BIM;
    const partidas = (e.guid && porGuid.get(e.guid)) || [];
    if (!partidas.length) {
      const k = `${nivel}|-|${e.clase}`;
      const f = filas.get(k) ?? { nivel, partida: null, clase: e.clase, elementos: 0, cantidad: null };
      f.elementos++;
      filas.set(k, f);
      continue;
    }
    for (const p of partidas) {
      const k = `${nivel}|${p.itemId}`;
      const f = filas.get(k) ?? { nivel, partida: p.itemId, clase: e.clase, elementos: 0, cantidad: null };
      f.elementos++;
      if (p.cantidad !== null) f.cantidad = Math.round(((f.cantidad ?? 0) + p.cantidad) * 10000) / 10000;
      filas.set(k, f);
    }
  }
  const orden = new Map(niveles.map((n, i) => [n, i]));
  return [...filas.values()].sort(
    (a, b) => (orden.get(a.nivel) ?? 999) - (orden.get(b.nivel) ?? 999) || Number(a.partida === null) - Number(b.partida === null) || b.elementos - a.elementos
  );
}

/** Unlinked elements of one type, for the AI to propose their partida. */
export interface GrupoSinPartida {
  clase: string;
  elementos: number;
  /** Levels they are on, bottom to top. */
  niveles: string[];
  /** Up to 3 different names (Revit family and type) to tell what they are. */
  ejemplos: string[];
  /** The elements, to link them once a person confirms. */
  miembros: { guid: string; modelId: string }[];
}

/** The model's elements with an IFCGUID and no partida, grouped by type (largest group first). */
export function gruposSinPartida(elementos: ElementoBim[], niveles: string[], nivelDe: Map<ElementoBim, string>, partidasDe: Map<string, string[]>): GrupoSinPartida[] {
  const orden = new Map(niveles.map((n, i) => [n, i]));
  const grupos = new Map<string, GrupoSinPartida & { nivelesSet: Set<string> }>();
  for (const e of elementos) {
    if (!e.guid || partidasDe.get(e.guid)?.length) continue;
    const g = grupos.get(e.clase) ?? { clase: e.clase, elementos: 0, niveles: [], ejemplos: [], miembros: [], nivelesSet: new Set<string>() };
    g.elementos++;
    g.nivelesSet.add(nivelDe.get(e) ?? SIN_NIVEL_BIM);
    const nombre = e.nombre.trim();
    if (nombre && g.ejemplos.length < 3 && !g.ejemplos.includes(nombre)) g.ejemplos.push(nombre);
    g.miembros.push({ guid: e.guid, modelId: e.modelId });
    grupos.set(e.clase, g);
  }
  return [...grupos.values()]
    .map(({ nivelesSet, ...g }) => ({ ...g, niveles: [...nivelesSet].sort((a, b) => (orden.get(a) ?? 999) - (orden.get(b) ?? 999)) }))
    .sort((a, b) => b.elementos - a.elementos || a.clase.localeCompare(b.clase));
}

/**
 * Each partida's % on each level of the model, by its elements' measured
 * quantity (by count when it doesn't measure), levels bottom to top and
 * "Sin nivel" last: the places for `dividirPorUbicacion`.
 */
export function repartoPorNiveles(
  elementos: ElementoBim[],
  niveles: string[],
  nivelDe: Map<ElementoBim, string>,
  asociados: { ifcGuid: string; itemId: string; cantidad: number | null }[],
  partidas: string[]
): { ubicaciones: Ubicacion[]; sinElementos: string[] } {
  const quiero = new Set(partidas);
  const nivelDeGuid = new Map<string, string>();
  for (const e of elementos) if (e.guid) nivelDeGuid.set(e.guid, nivelDe.get(e) ?? SIN_NIVEL_BIM);
  const porPartida = new Map<string, Map<string, { cantidad: number; cuenta: number }>>();
  const vistos = new Set<string>();
  for (const a of asociados) {
    const nivel = nivelDeGuid.get(a.ifcGuid);
    const clave = `${a.itemId}|${a.ifcGuid}`;
    if (!quiero.has(a.itemId) || nivel === undefined || vistos.has(clave)) continue;
    vistos.add(clave);
    const m = porPartida.get(a.itemId) ?? new Map<string, { cantidad: number; cuenta: number }>();
    const x = m.get(nivel) ?? { cantidad: 0, cuenta: 0 };
    x.cantidad += a.cantidad ?? 0;
    x.cuenta++;
    m.set(nivel, x);
    porPartida.set(a.itemId, m);
  }
  const lista = [...niveles.filter((n) => n !== SIN_NIVEL_BIM), SIN_NIVEL_BIM];
  const ubicaciones: Ubicacion[] = lista.map((valor) => ({ valor, pcts: {} }));
  for (const p of partidas) {
    const m = porPartida.get(p);
    if (!m) continue;
    const porCantidad = [...m.values()].some((x) => x.cantidad > 0);
    porcentajes(lista.map((n) => (m.get(n) ? (porCantidad ? m.get(n)!.cantidad : m.get(n)!.cuenta) : 0))).forEach((pct, i) => {
      if (pct > 0) ubicaciones[i].pcts[p] = pct;
    });
  }
  return { ubicaciones: ubicaciones.filter((u) => Object.keys(u.pcts).length), sinElementos: partidas.filter((p) => !porPartida.has(p)) };
}

/** Whether an element is counted in a row of "Lo que la IA va a recibir". */
export function enFila(e: ElementoBim, f: Pick<FilaResumenBim, "nivel" | "partida" | "clase">, nivelDe: Map<ElementoBim, string>, partidasDe: Map<string, string[]>): boolean {
  if ((nivelDe.get(e) ?? SIN_NIVEL_BIM) !== f.nivel) return false;
  const partidas = (e.guid && partidasDe.get(e.guid)) || [];
  return f.partida ? partidas.includes(f.partida) : !partidas.length && e.clase === f.clase;
}

/** The elements of a row (to select them in the viewer). */
export function elementosDeFila(elementos: ElementoBim[], f: Pick<FilaResumenBim, "nivel" | "partida" | "clase">, nivelDe: Map<ElementoBim, string>, partidasDe: Map<string, string[]>): ElementoBim[] {
  return elementos.filter((e) => enFila(e, f, nivelDe, partidasDe));
}

/** The rows that contain any of these elements (selected in the viewer). */
export function filasDeElementos(filas: FilaResumenBim[], elegidos: ElementoBim[], nivelDe: Map<ElementoBim, string>, partidasDe: Map<string, string[]>): number[] {
  const out: number[] = [];
  filas.forEach((f, i) => {
    if (elegidos.some((e) => enFila(e, f, nivelDe, partidasDe))) out.push(i);
  });
  return out;
}

/** Viewer selector for some elements, grouped by model. */
export function selectorDe(elementos: Pick<ElementoBim, "modelId" | "id">[]): { modelObjectIds: { modelId: string; objectRuntimeIds: number[] }[] } {
  const porModelo = new Map<string, number[]>();
  for (const e of elementos) porModelo.set(e.modelId, [...(porModelo.get(e.modelId) ?? []), e.id]);
  return { modelObjectIds: [...porModelo].map(([modelId, objectRuntimeIds]) => ({ modelId, objectRuntimeIds })) };
}
