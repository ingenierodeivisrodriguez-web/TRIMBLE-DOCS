// Reference rendimientos (phase 7): a table the owner loads from Excel (his
// company's, or any source he may use), kept by source. The assistant only
// matches budget partidas with rows of the table; the number always comes from
// the table and a person decides whether to use it.

import { plegar } from "./format";

export const MAX_FILAS_REF = 20_000;
export const MAX_FUENTE_REF = 120;
/** A difference beyond this (%, per working hour) is flagged. */
export const UMBRAL_DIFERENCIA_REF = 10;

export interface FilaRef {
  fuente: string;
  codigo: string;
  descripcion: string;
  unidad: string;
  /** Units per day of `jornada` hours. */
  rendimiento: number;
  jornada: number;
  /** The crew it assumes ("1 oficial + 2 ayudantes"), if the table says. */
  cuadrilla: string;
}

export interface FilaRefGuardada extends FilaRef {
  clave: string;
  activo: boolean;
  updatedAt?: string;
}

/** The key of a row within its source: its code, or its description and unit. */
export function claveRef(f: Pick<FilaRef, "codigo" | "descripcion" | "unidad">): string {
  const codigo = f.codigo.trim().toLowerCase();
  return codigo ? `c:${codigo}` : `d:${plegar(f.descripcion).replace(/\s+/g, " ").trim()}|${unidadNormal(f.unidad)}`.slice(0, 400);
}

/** A unit written the usual ways (M3, m³, mt3, ML, m, UN, und...) as one. */
export function unidadNormal(u: string): string {
  const x = plegar(u)
    .replace(/[\s.]/g, "")
    .replace(/³/g, "3")
    .replace(/²/g, "2");
  const alias: Record<string, string> = {
    m: "ml",
    mt: "ml",
    mts: "ml",
    ml: "ml",
    mtl: "ml",
    mt2: "m2",
    mts2: "m2",
    m2: "m2",
    mt3: "m3",
    mts3: "m3",
    m3: "m3",
    un: "und",
    u: "und",
    und: "und",
    unid: "und",
    unidad: "und",
    gl: "glb",
    glb: "glb",
    global: "glb",
    kg: "kg",
    kgs: "kg",
    kilo: "kg",
    kilos: "kg",
  };
  return alias[x] ?? x;
}

/** Rendimiento per working hour (to compare tables with different jornadas). */
export const porHora = (r: { rendimiento: number; jornada: number }) => (r.jornada > 0 ? r.rendimiento / r.jornada : r.rendimiento / 8);

/** How much the partida's rendimiento differs from the reference, in % of the reference (per hour). */
export function diferenciaPct(partida: { rendimiento: number; jornada: number }, ref: { rendimiento: number; jornada: number }): number {
  const b = porHora(ref);
  return b > 0 ? Math.round(((porHora(partida) - b) / b) * 10000) / 100 : 0;
}

/** The reference rendimiento in days of the partida's jornada (what it would get). */
export function rendimientoParaJornada(ref: { rendimiento: number; jornada: number }, jornada: number): number {
  return Math.round(porHora(ref) * (jornada > 0 ? jornada : 8) * 10000) / 10000;
}

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  let s = v.trim().replace(/\s/g, "");
  if (!s) return null;
  // 1.234,5 or 1,5 (Colombian) vs 1,234.5 or 1.5.
  if (/,\d+$/.test(s) && (!s.includes(".") || s.lastIndexOf(",") > s.lastIndexOf("."))) s = s.replace(/\./g, "").replace(",", ".");
  else s = s.replace(/,/g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v)).replace(/\s+/g, " ").trim();

/** Which column of the header row holds what (null: missing). */
function columnas(cab: string[]): Record<"codigo" | "descripcion" | "unidad" | "rendimiento" | "jornada" | "cuadrilla", number | null> {
  const buscar = (re: RegExp) => {
    const i = cab.findIndex((c) => re.test(c));
    return i >= 0 ? i : null;
  };
  return {
    codigo: buscar(/^(codigo|cod|item|id)$|codigo/),
    descripcion: buscar(/descripcion|actividad|partida|nombre/),
    unidad: buscar(/^(unidad|und|un|u)$|unidad/),
    rendimiento: buscar(/rendimiento|rend/),
    jornada: buscar(/jornada|horas/),
    cuadrilla: buscar(/cuadrilla/),
  };
}

export interface LecturaTabla {
  filas: FilaRef[];
  /** Rows left out, with why (row number of the sheet). */
  descartadas: { fila: number; motivo: string }[];
  /** The header was not found. */
  sinEncabezado: boolean;
}

/**
 * Reads a sheet (rows of cells): the header is the first row with a
 * description and a rendimiento column; each row below with a description, a
 * unit and a rendimiento > 0 is a reference. Jornada defaults to 8 h.
 */
export function leerTablaRef(hoja: unknown[][], fuente: string): LecturaTabla {
  const inicio = hoja.findIndex((r) => {
    const c = columnas((r ?? []).map((x) => plegar(texto(x))));
    return c.descripcion !== null && c.rendimiento !== null;
  });
  if (inicio < 0) return { filas: [], descartadas: [], sinEncabezado: true };
  const col = columnas(hoja[inicio].map((x) => plegar(texto(x))));
  const filas: FilaRef[] = [];
  const descartadas: LecturaTabla["descartadas"] = [];
  const vistas = new Set<string>();
  for (let i = inicio + 1; i < hoja.length; i++) {
    const r = hoja[i] ?? [];
    const celda = (k: keyof typeof col) => (col[k] === null ? undefined : r[col[k]!]);
    const descripcion = texto(celda("descripcion")).slice(0, 300);
    if (!descripcion && r.every((x) => !texto(x))) continue;
    const unidad = texto(celda("unidad")).slice(0, 20);
    const rendimiento = numero(celda("rendimiento"));
    const jornada = col.jornada === null ? 8 : numero(celda("jornada")) ?? 8;
    if (!descripcion) {
      descartadas.push({ fila: i + 1, motivo: "sin descripción" });
      continue;
    }
    if (!(rendimiento !== null && rendimiento > 0)) {
      descartadas.push({ fila: i + 1, motivo: `«${descripcion.slice(0, 40)}»: sin rendimiento` });
      continue;
    }
    if (!unidad) {
      descartadas.push({ fila: i + 1, motivo: `«${descripcion.slice(0, 40)}»: sin unidad` });
      continue;
    }
    if (!(jornada > 0 && jornada <= 24)) {
      descartadas.push({ fila: i + 1, motivo: `«${descripcion.slice(0, 40)}»: jornada no válida` });
      continue;
    }
    const f: FilaRef = { fuente, codigo: texto(celda("codigo")).slice(0, 60), descripcion, unidad, rendimiento, jornada, cuadrilla: texto(celda("cuadrilla")).slice(0, 200) };
    const k = claveRef(f);
    if (vistas.has(k)) {
      descartadas.push({ fila: i + 1, motivo: `«${descripcion.slice(0, 40)}»: repetida en el archivo` });
      continue;
    }
    vistas.add(k);
    filas.push(f);
  }
  return { filas, descartadas, sinEncabezado: false };
}

export interface ComparacionImportacion {
  nuevas: FilaRef[];
  /** Rows of the source that exist with other values (shown; only updated if the person ticks them). */
  cambian: { fila: FilaRef; antes: FilaRefGuardada }[];
  iguales: number;
}

/** What importing these rows into their source would do. */
export function compararImportacion(existentes: FilaRefGuardada[], filas: FilaRef[]): ComparacionImportacion {
  const por = new Map(existentes.map((e) => [`${e.fuente}|${e.clave}`, e]));
  const out: ComparacionImportacion = { nuevas: [], cambian: [], iguales: 0 };
  for (const f of filas) {
    const antes = por.get(`${f.fuente}|${claveRef(f)}`);
    if (!antes) out.nuevas.push(f);
    else if (antes.rendimiento !== f.rendimiento || antes.jornada !== f.jornada || unidadNormal(antes.unidad) !== unidadNormal(f.unidad) || antes.descripcion !== f.descripcion || antes.cuadrilla !== f.cuadrilla || !antes.activo)
      out.cambian.push({ fila: f, antes });
    else out.iguales++;
  }
  return out;
}

/** The active rows with the partida's unit, most alike first (what the assistant chooses from). */
export function candidatosRef<T extends Pick<FilaRefGuardada, "descripcion" | "unidad" | "activo">>(p: { descripcion: string; unidad: string }, tabla: T[], max: number): T[] {
  const u = unidadNormal(p.unidad);
  const palabras = new Set(
    plegar(p.descripcion)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2)
  );
  return tabla
    .filter((f) => f.activo && unidadNormal(f.unidad) === u)
    .map((f, i) => ({ f, i, n: plegar(f.descripcion).split(/[^a-z0-9]+/).filter((w) => palabras.has(w)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .slice(0, max)
    .map((x) => x.f);
}

/** The source shown next to a partida's rendimiento, while it is still the reference's value. */
export function fuenteVigente(item: { rendimiento: number; rendimientoRef?: { fuente: string; valor: number } }): string | null {
  return item.rendimientoRef && Math.abs(item.rendimientoRef.valor - item.rendimiento) < 1e-9 ? item.rendimientoRef.fuente : null;
}
