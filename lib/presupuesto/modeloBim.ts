// What the AI sequence reads from the BIM models shown in Trimble's embedded
// viewer (Revit or IFC): each element's type, IFCGUID and level, and which
// partidas it belongs to. The level comes from the element's own properties
// (Revit's "Level", "Reference Level"...) or, when the model has none, from its
// height: elements are grouped by where they start. Never prices.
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

/** The level written in an element's properties, if any. */
export function nivelDePropiedades(sets: { properties?: { name: string; value: unknown }[] }[]): string | null {
  let mejor: { rango: number; valor: string } | null = null;
  for (const s of sets) {
    for (const p of s.properties ?? []) {
      if (!p || typeof p.name !== "string") continue;
      const rango = NOMBRES_NIVEL.indexOf(plegar(p.name).replace(/[_.]/g, " ").replace(/\s+/g, " ").trim());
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
