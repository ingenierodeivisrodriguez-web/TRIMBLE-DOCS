// Floors of the project (owner's request of 03-12-2026): their order by level and renaming a floor
// (its points change code; the old code stays in their history). Pure rules with tests.

import { armarCodigo, errorSegmento, leerCodigo, normalizarSegmento } from "./codigos";
import type { Caja } from "./elementos";
import type { RefElemento } from "./types";

/**
 * Where a floor goes when sorted by level: the foundation first (CIM, FUND), then basements (S0,
 * PS1, SS2… the deeper, the earlier), then the floors by number (P1, P04, P5…), then roofs (CUB,
 * TERR, AZ…); others in between.
 */
export function ordenNivel(piso: string): number {
  const p = normalizarSegmento(piso);
  if (/^(CIM|FUND)/.test(p)) return -100000;
  const sotano = /^(?:SS|PS|ST|SOT|SO|S)(\d+)$/.exec(p);
  if (sotano) return -Number(sotano[1]) - 0.5;
  const nivel = /^(?:PISO|NIV|PI|N|P|L)?(\d+)$/.exec(p);
  if (nivel) return Number(nivel[1]);
  if (/^(CUB|CUBIERTA|TERR|TERRAZA|AZ|AZOTEA|AT|ATICO|PH)/.test(p)) return 100000;
  return 50000;
}

/** Floors by level (then by name). */
export function compararPisos(a: string, b: string): number {
  return ordenNivel(a) - ordenNivel(b) || a.localeCompare(b, "es", { numeric: true });
}

/** A point as renaming needs it. */
interface PuntoCodigo {
  id: string;
  version: number;
  codigo: string;
  torre: string;
  piso: string;
}

/** What renaming a floor does to each of its points (or why it cannot be done). */
export type PlanRenombrar = { cambios: { id: string; version: number; codigo: string; anterior: string }[]; torre: string; piso: string } | { error: string };

/**
 * Renaming floor `origen` as `destino`: every point of that floor (inactive ones too: codes are never
 * reused) gets the new tower and floor in its code. Not done when a new code is already taken.
 */
export function planRenombrarPiso(puntos: readonly PuntoCodigo[], origen: { torre: string; piso: string }, destino: { torre: string; piso: string }): PlanRenombrar {
  const torre = normalizarSegmento(destino.torre);
  const piso = normalizarSegmento(destino.piso);
  const e = errorSegmento("torre", torre) || errorSegmento("piso", piso);
  if (e) return { error: e };
  if (torre === origen.torre && piso === origen.piso) return { error: "El piso ya se llama así." };
  const delPiso = puntos.filter((p) => p.torre === origen.torre && p.piso === origen.piso);
  const usados = new Set(puntos.filter((p) => !delPiso.includes(p)).map((p) => p.codigo));
  const cambios: { id: string; version: number; codigo: string; anterior: string }[] = [];
  const repetidos: string[] = [];
  for (const p of delPiso) {
    const partes = leerCodigo(p.codigo);
    if (!partes) return { error: `El código ${p.codigo} no se puede leer.` };
    const codigo = armarCodigo({ ...partes, torre, piso });
    if (usados.has(codigo)) repetidos.push(codigo);
    usados.add(codigo);
    cambios.push({ id: p.id, version: p.version, codigo, anterior: p.codigo });
  }
  if (repetidos.length) return { error: `Ya existe${repetidos.length > 1 ? "n" : ""} ${repetidos.join(", ")}: cambie primero ${repetidos.length > 1 ? "esos puntos" : "ese punto"} o elija otro nombre.` };
  return { cambios, torre, piso };
}

/** What changing a tower's code does to each of its points (or why it cannot be done). */
export type PlanRenombrarTorre = { cambios: { id: string; version: number; codigo: string; anterior: string; piso: string }[]; torre: string } | { error: string };

/**
 * Changing tower code `torre` to `nueva` (owner's request of 07-12-2026: the tower's code is its only sigla,
 * and it can be edited): every point of that tower, on any floor (inactive ones too: codes are never reused),
 * gets the new tower in its code and keeps its floor. Not done when another tower already uses that code.
 */
export function planRenombrarTorre(puntos: readonly PuntoCodigo[], torre: string, nueva: string): PlanRenombrarTorre {
  const t = normalizarSegmento(nueva);
  const e = errorSegmento("torre", t);
  if (e) return { error: e };
  if (t === torre) return { error: "La torre ya tiene ese código." };
  if (puntos.some((p) => p.torre === t)) return { error: `La torre ${t} ya existe: escoja otro código.` };
  const usados = new Set(puntos.filter((p) => p.torre !== torre).map((p) => p.codigo));
  const cambios: { id: string; version: number; codigo: string; anterior: string; piso: string }[] = [];
  for (const p of puntos.filter((x) => x.torre === torre)) {
    const partes = leerCodigo(p.codigo);
    if (!partes) return { error: `El código ${p.codigo} no se puede leer.` };
    const codigo = armarCodigo({ ...partes, torre: t });
    if (usados.has(codigo)) return { error: `Ya existe ${codigo}: cambie primero ese punto o elija otro código.` };
    usados.add(codigo);
    cambios.push({ id: p.id, version: p.version, codigo, anterior: p.codigo, piso: p.piso });
  }
  return { cambios, torre: t };
}

// ---------------------------------------------------------------- a floor's reference element (bloque 10)

/**
 * The element(s) of the 3D model a person chose for a floor (its slab, a column…): where the floor is,
 * so «Aislar piso» works even without points. Their joint box is kept with them.
 */
export interface ReferenciaPiso {
  id: string;
  projectId: string;
  torre: string;
  piso: string;
  refs: RefElemento[];
  /** What the person saw ("Losa N+3.00 · IfcSlab", "3 elementos"). */
  nombre: string;
  caja: Caja;
  /** False once replaced by another element or the floor was removed (nothing is deleted). */
  activo: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  actualizado: string;
  actualizadoPor: string | null;
}

/** Below this height (m) the reference is a slab: the floor goes from it up a storey. */
export const ALTO_LOSA_M = 1.2;
/** A reference at least this wide on both sides (m) also gives the floor's outline. */
export const ANCHO_CONTORNO_M = 3;

/**
 * The floor a reference gives: its level (the bottom of the element), the top (the element's top when
 * it is tall, like a column or a wall; a storey above when it is a slab) and, for a wide element like a
 * slab, its outline with 1 m around.
 */
export function franjaDeReferencia(c: Caja, alturaPiso: number): { z0: number; z1: number; contorno: [number, number, number, number] | null } {
  const alto = c.max[2] - c.min[2];
  const z0 = c.min[2];
  const z1 = alto < ALTO_LOSA_M ? z0 + alturaPiso : c.max[2];
  const ancho = c.max[0] - c.min[0] >= ANCHO_CONTORNO_M && c.max[1] - c.min[1] >= ANCHO_CONTORNO_M;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { z0: r2(z0), z1: r2(z1), contorno: ancho ? [r2(c.min[0] - 1), r2(c.min[1] - 1), r2(c.max[0] + 1), r2(c.max[1] + 1)] : null };
}

/** The joint box of some boxes (null without any). */
export function cajaConjunta(cajas: readonly Caja[]): Caja | null {
  if (!cajas.length) return null;
  const min = [...cajas[0].min] as [number, number, number];
  const max = [...cajas[0].max] as [number, number, number];
  for (const c of cajas.slice(1))
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], c.min[i]);
      max[i] = Math.max(max[i], c.max[i]);
    }
  return { min, max };
}

/** A reference that came from the browser, checked ({ refs, nombre, caja }). */
export function validarReferencia(v: unknown): { refs: RefElemento[]; nombre: string; caja: Caja } | string {
  const o = (v ?? {}) as { refs?: unknown; nombre?: unknown; caja?: unknown };
  if (!Array.isArray(o.refs) || o.refs.length < 1 || o.refs.length > 50) return "Seleccione en el visor 3D de 1 a 50 elementos del piso.";
  const refs: RefElemento[] = [];
  for (const r of o.refs as { modelId?: unknown; guid?: unknown }[]) {
    if (!r || typeof r.modelId !== "string" || typeof r.guid !== "string" || !r.modelId || r.modelId.length > 100 || !r.guid || r.guid.length > 64) return "Un elemento elegido no es válido.";
    refs.push({ modelId: r.modelId, guid: r.guid });
  }
  const c = o.caja as { min?: unknown; max?: unknown } | undefined;
  const v3 = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e7);
  if (!c || !v3(c.min) || !v3(c.max) || c.min.some((n, i) => n > (c.max as number[])[i])) return "No se pudo leer dónde está el elemento en el modelo.";
  const nombre = typeof o.nombre === "string" ? o.nombre.trim().slice(0, 300) : "";
  return { refs, nombre, caja: { min: [...c.min], max: [...c.max] } as Caja };
}

/**
 * The models (file ids) a floor is in: its reference element's first, then those its active points were
 * placed on. «Aislar piso» loads the ones missing from the viewer.
 */
export function modelosDelPiso(
  torre: string,
  piso: string,
  puntos: readonly { torre: string; piso: string; estado: string; modelId: string }[],
  referencias: readonly Pick<ReferenciaPiso, "torre" | "piso" | "refs">[],
): string[] {
  const ids = [
    ...referencias.filter((r) => r.torre === torre && r.piso === piso).flatMap((r) => r.refs.map((x) => x.modelId)),
    ...puntos.filter((p) => p.estado === "activo" && p.torre === torre && p.piso === piso).map((p) => p.modelId),
  ];
  return [...new Set(ids.filter(Boolean))];
}

export interface GrupoEspacio<P> {
  /** As the first point typed it ("" = no space). */
  espacio: string;
  puntos: P[];
}

export interface GrupoUnidad<P> {
  unidad: string;
  espacios: GrupoEspacio<P>[];
  /** All its points (to count them and their photos). */
  puntos: P[];
}

const claveEspacio = (e: string) =>
  e
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ");

/**
 * The points of a floor as the information goes (owner's request of 09-12-2026): floor › unit › space ›
 * point. Units by code, spaces by name with «sin espacio» last («Cocina» and «cocina » are one space,
 * shown as its lowest-numbered point wrote it), points by number.
 */
export function porUnidadYEspacio<P extends { unidad: string; espacio: string; numero: number }>(puntos: readonly P[]): GrupoUnidad<P>[] {
  const porNumero = [...puntos].sort((a, b) => a.numero - b.numero);
  const unidades = new Map<string, Map<string, GrupoEspacio<P>>>();
  for (const p of porNumero) {
    const espacios = unidades.get(p.unidad) ?? new Map<string, GrupoEspacio<P>>();
    unidades.set(p.unidad, espacios);
    const k = claveEspacio(p.espacio ?? "");
    const g = espacios.get(k) ?? { espacio: (p.espacio ?? "").trim(), puntos: [] };
    espacios.set(k, g);
    g.puntos.push(p);
  }
  return [...unidades]
    .sort(([a], [b]) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b, "es", { numeric: true }))
    .map(([unidad, espacios]) => {
      const lista = [...espacios.values()].sort((a, b) => (a.espacio ? 0 : 1) - (b.espacio ? 0 : 1) || a.espacio.localeCompare(b.espacio, "es", { numeric: true, sensitivity: "base" }));
      return { unidad, espacios: lista, puntos: lista.flatMap((e) => e.puntos) };
    });
}
