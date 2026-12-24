// "Memoria de cantidades": for each linked element, the data the user chose to
// see (block, zone, level, id...), read from the properties of the model when
// the element is linked, or live from the Propiedades app.
import type { Field, ModelDataset, ObjectRecord } from "../graficos/modelData";
import { redondear } from "./calc";
import { plegar } from "./format";
import { rangoNivel } from "./modeloBim";
import { COLUMNAS_FIJAS_MEMORIA, ColumnaMemoria, DEFAULT_COLUMNAS_MEMORIA, MATERIAL_AUTOMATICO, Memoria, NIVEL_AUTOMATICO } from "./types";

/** Other names the default columns are known by in models. */
const ALIAS: Record<string, string[]> = { nombreZona: ["nombre de zona", "nombre zona", "nombrezona"] };

const MAX = 100;

function limpio(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim().slice(0, MAX) : "";
}

const nombre = (text: string) => plegar(text).replace(/\s+/g, " ").trim();

const FIJAS = new Set(COLUMNAS_FIJAS_MEMORIA.map((c) => c.id));

/** One of the model data every memoria reads (level, structural unit, IFC class, material). */
export function esColumnaFija(id: string): boolean {
  return FIJAS.has(id);
}

/**
 * The columns in use: the fixed model data first (with the property the project chose for
 * them, if any), then the project's own columns, or the factory ones when it saved none.
 */
export function columnasMemoria(guardadas: ColumnaMemoria[] | null | undefined): ColumnaMemoria[] {
  const lista = guardadas ?? [];
  const fijas = COLUMNAS_FIJAS_MEMORIA.map((f) => {
    const g = lista.find((c) => c.id === f.id);
    return g && g.fuente === "modelo" && f.id !== "bim-clase" ? { ...f, clave: g.clave } : f;
  });
  return [...fijas, ...(lista.length > 0 ? lista.filter((c) => !FIJAS.has(c.id)) : DEFAULT_COLUMNAS_MEMORIA)];
}

/** The columns that can hold data, to group or filter by: all but a structural unit nobody chose a property for. */
export function columnasConDato(columnas: ColumnaMemoria[]): ColumnaMemoria[] {
  return columnas.filter((c) => !(c.id === "bim-unidad" && !c.clave.trim()));
}

/** Property names that say an element's material, the most specific first. */
const NOMBRES_MATERIAL = ["material estructural", "structural material", "material", "materiales", "materials", "nombre del material", "material name"];
/** Property sets that hold the material (IFC), whose name property is then the material. */
const SETS_MATERIAL = new Set(["material", "materiales", "materials"]);

function rangoMaterial(f: Field): number {
  const n = nombre(f.label);
  const i = NOMBRES_MATERIAL.indexOf(n);
  if (i >= 0) return i;
  return SETS_MATERIAL.has(nombre(f.group)) && (n === "name" || n === "nombre") ? NOMBRES_MATERIAL.length : -1;
}

/** The value of the best-ranked property the element has (the level or the material, found by name). */
function valorAutomatico(dataset: Pick<ModelDataset, "fields">, record: ObjectRecord, rango: (f: Field) => number): string {
  let mejor: { r: number; v: string } | null = null;
  for (const f of dataset.fields.values()) {
    const r = rango(f);
    if (r < 0 || (mejor && r >= mejor.r)) continue;
    const v = limpio(record.values[f.key]);
    if (v) mejor = { r, v };
  }
  return mejor?.v ?? "";
}

/**
 * The element's data for the columns that come from the model (the others are
 * not read here), or null when it has none of them.
 */
export function memoriaDe(
  dataset: Pick<ModelDataset, "fields">,
  record: ObjectRecord | undefined,
  columnas: ColumnaMemoria[] = COLUMNAS_FIJAS_MEMORIA
): Memoria | null {
  if (!record) return null;
  const porNombre = new Map<string, Field[]>();
  for (const f of dataset.fields.values()) {
    const k = nombre(f.label);
    porNombre.set(k, [...(porNombre.get(k) ?? []), f]);
  }
  const out: Memoria = {};
  let any = false;
  for (const c of columnas) {
    if (c.fuente !== "modelo") continue;
    let value = "";
    if (c.clave === NIVEL_AUTOMATICO || c.clave === MATERIAL_AUTOMATICO) {
      value = valorAutomatico(dataset, record, c.clave === NIVEL_AUTOMATICO ? (f) => rangoNivel(f.label) : rangoMaterial);
      out[c.id] = value;
      if (value) any = true;
      continue;
    }
    if (!c.clave.trim()) {
      out[c.id] = ""; // a structural unit without a property chosen yet
      continue;
    }
    const exacto = dataset.fields.get(c.clave); // "Set · Property"
    if (exacto) value = limpio(record.values[exacto.key]);
    if (!value) {
      for (const n of [nombre(c.clave), ...(ALIAS[c.id] ?? [])]) {
        value = (porNombre.get(n) ?? []).map((f) => limpio(record.values[f.key])).find(Boolean) ?? "";
        if (value) break;
      }
    }
    out[c.id] = value;
    if (value) any = true;
  }
  return any ? out : null;
}

const ID_COLUMNA = /^[A-Za-z0-9_-]{1,40}$/;
const MAX_CLAVES = 12;

/** A memoria as received from a client: short text values under valid column ids, null when empty. */
export function memoriaLimpia(value: unknown): Memoria | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const out: Memoria = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_CLAVES)) {
    if (ID_COLUMNA.test(k)) out[k] = limpio(v);
  }
  return Object.values(out).some(Boolean) ? out : null;
}

/** Orders the elements by the columns' data, numbers in their natural order ("2" before "10"). */
export function porUbicacion<T extends { memoria: Memoria | null }>(list: T[], columnas: ColumnaMemoria[] = COLUMNAS_FIJAS_MEMORIA): T[] {
  const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  const ids = columnas.filter((c) => c.fuente !== "ifcguid").map((c) => c.id);
  return [...list].sort((a, b) => {
    for (const id of ids) {
      const d = collator.compare(a.memoria?.[id] ?? "", b.memoria?.[id] ?? "");
      if (d) return d;
    }
    return 0;
  });
}

/** How the user sorted the memoria's list: by a column id, or by "@cantidad" / "@valor". */
export interface OrdenMemoria {
  por: string;
  dir: "asc" | "desc";
}

/** The next click on a column header: ascending, then descending, then back to the default order. */
export function siguienteOrden(actual: OrdenMemoria | null, por: string): OrdenMemoria | null {
  if (!actual || actual.por !== por) return { por, dir: "asc" };
  return actual.dir === "asc" ? { por, dir: "desc" } : null;
}

/**
 * Sorts the elements by one column (text in natural order, "2" before "10";
 * numbers by value). Elements without a value in it stay at the end in
 * either direction, and ties keep the default order.
 */
export function ordenarMemoria<T extends { ifcGuid: string; cantidad: number | null; memoria: Memoria | null }>(
  list: T[],
  columnas: ColumnaMemoria[],
  orden: OrdenMemoria | null
): T[] {
  if (!orden) return list;
  const numerico = orden.por === "@cantidad" || orden.por === "@valor";
  const col = columnas.find((c) => c.id === orden.por);
  if (!numerico && !col) return list;
  const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  const signo = orden.dir === "desc" ? -1 : 1;
  const valor = (e: T): string | number | null => (numerico ? e.cantidad : col!.fuente === "ifcguid" ? e.ifcGuid : e.memoria?.[col!.id] ?? "");
  return [...list].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    const sinX = x === null || x === "";
    const sinY = y === null || y === "";
    if (sinX || sinY) return sinX === sinY ? 0 : sinX ? 1 : -1;
    const d = typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y));
    return d * signo;
  });
}

/** The text of an element's group when it has no value in the grouping column. */
export const SIN_DATO_MEMORIA = "Sin dato";

export interface GrupoDesglose {
  /** The value of the grouping column ("PISO 1"), or SIN_DATO_MEMORIA. */
  valor: string;
  elementos: number;
  /** What its measured elements add up to (null: none of them has a quantity). */
  cantidad: number | null;
  /** The running total down to this group (null while nothing is measured). */
  acumulado: number | null;
}

export interface DesgloseMemoria {
  grupos: GrupoDesglose[];
  elementos: number;
  /** Elements without a quantity. */
  sinMedir: number;
  /** Elements without a value in the grouping column. */
  sinDato: number;
  /** What the elements add up to (null: none has a quantity). */
  suma: number | null;
  /** The typed metrado minus what the elements add up to, when the partida's quantity is typed and differs. */
  ajuste: number | null;
  /** The partida's metrado the breakdown ends in. */
  total: number;
}

/**
 * The partida's metrado by one column of its memoria (level, structural unit...): each value
 * with its elements, quantity and running total, in natural order ("PISO 2" before "PISO 10")
 * with the elements without data at the end. When the quantity is typed, the difference from
 * the elements goes as a manual adjustment, so the breakdown always ends in the metrado.
 */
export function desgloseMemoria(
  elementos: { cantidad: number | null; memoria: Memoria | null }[],
  columna: Pick<ColumnaMemoria, "id"> | null,
  metrado: { valor: number; delModelo: boolean }
): DesgloseMemoria {
  const grupos = new Map<string, { elementos: number; cantidad: number | null }>();
  let sinDato = 0;
  for (const e of elementos) {
    const v = (columna ? e.memoria?.[columna.id] ?? "" : "").trim();
    if (!v) sinDato++;
    const k = v || SIN_DATO_MEMORIA;
    const g = grupos.get(k) ?? { elementos: 0, cantidad: null };
    g.elementos++;
    if (e.cantidad !== null) g.cantidad = (g.cantidad ?? 0) + e.cantidad;
    grupos.set(k, g);
  }
  const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  const orden = [...grupos.keys()].sort((a, b) => Number(a === SIN_DATO_MEMORIA) - Number(b === SIN_DATO_MEMORIA) || collator.compare(a, b));
  let acumulado: number | null = null;
  const filas: GrupoDesglose[] = orden.map((valor) => {
    const g = grupos.get(valor)!;
    if (g.cantidad !== null) acumulado = (acumulado ?? 0) + g.cantidad;
    return { valor, elementos: g.elementos, cantidad: g.cantidad === null ? null : redondear(g.cantidad, 4), acumulado: acumulado === null ? null : redondear(acumulado, 4) };
  });
  const suma = acumulado === null ? null : redondear(acumulado, 4);
  const diferencia = metrado.delModelo ? 0 : redondear(metrado.valor - (suma ?? 0), 4);
  return {
    grupos: filas,
    elementos: elementos.length,
    sinMedir: elementos.filter((e) => e.cantidad === null).length,
    sinDato,
    suma,
    ajuste: Math.abs(diferencia) > 0.005 ? diferencia : null,
    total: metrado.delModelo ? suma ?? 0 : metrado.valor,
  };
}

/**
 * What gets stored for an element: the model columns only (Propiedades values
 * are read live), the new reading over the previous one where it found data.
 */
export function memoriaParaGuardar(columnas: ColumnaMemoria[], previa: Memoria | null | undefined, nueva: Memoria | null | undefined): Memoria | null {
  const out: Memoria = {};
  for (const c of columnas) {
    if (c.fuente !== "modelo") continue;
    out[c.id] = nueva?.[c.id] || previa?.[c.id] || "";
  }
  return Object.values(out).some(Boolean) ? out : null;
}
