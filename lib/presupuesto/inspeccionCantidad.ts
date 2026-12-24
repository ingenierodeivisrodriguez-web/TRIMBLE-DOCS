// The «Inspección de cantidades BIM» card of the memoria de cantidades: one
// element's data, how the loaded model measures it (dimensions, base area, net
// and gross volume) and what it adds to the item. The model's values are read
// live from the loaded version and never saved: nothing is written to Trimble,
// and the memoria keeps only what was saved when the element was linked.
import type { Field, FieldValue } from "../graficos/modelData";
import { redondear } from "./calc";
import { fmtCantidad, plegar } from "./format";
import { ID_CODIGO, ID_ELEMENTO } from "./memoria";
import { COLUMNAS_FIJAS_MEMORIA, type ColumnaMemoria, type ElementoVinculado, type Memoria } from "./types";

export type RolDimension = "largo" | "ancho" | "alto" | "espesor";

/** A measure read from the model: its property's name as the model says it, and its value. */
export interface Medida {
  etiqueta: string;
  valor: number;
}

export interface Dimension extends Medida {
  rol: RolDimension;
}

export interface Cubicacion {
  /** In m, in the order largo, ancho, alto, espesor (each one at most once). */
  dimensiones: Dimension[];
  /** In m²: the section of a column or beam, or the plan area of a slab or footing. */
  areaBase: (Medida & { tipo: "seccion" | "planta" }) | null;
  /** In m³. */
  volumenNeto: Medida | null;
  volumenBruto: Medida | null;
  /** The volume the dimensions give, when there are enough of them ("0.16 m² × 3.20 m"). */
  geometria: { texto: string; valor: number } | null;
}

export const NOMBRE_ROL: Record<RolDimension, string> = { largo: "Largo", ancho: "Ancho", alto: "Alto", espesor: "Espesor" };

/** "NetVolume" -> "net volume", "Área de sección" -> "area de seccion": property names compared as words. */
export function nombreNormal(label: string): string {
  return plegar(label.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_.-]+/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

// Property names (as nombreNormal leaves them), the most specific first: the IFC
// quantity sets (Qto_*BaseQuantities) and Revit's own, in English and Spanish.
const DIMENSIONES: [RolDimension, string[]][] = [
  ["largo", ["length", "longitud", "largo", "cut length", "longitud de corte"]],
  ["ancho", ["width", "ancho", "anchura", "b"]],
  ["alto", ["height", "altura", "alto", "h", "unconnected height", "altura desconectada"]],
  ["espesor", ["thickness", "espesor", "grosor", "depth", "profundidad", "canto"]],
];
const AREA_SECCION = ["cross section area", "area de seccion", "area de la seccion", "area de seccion transversal", "seccion transversal"];
const AREA_HUELLA = ["net footprint area", "gross footprint area", "footprint area", "area de huella", "area en planta"];
// A wall's plain «Área» is its side, not its base: walls only take the footprint.
const AREA_GENERAL = ["net area", "gross area", "area neta", "area bruta", "area", "superficie"];
const VOLUMEN_NETO = ["net volume", "volumen neto", "volume", "volumen"];
const VOLUMEN_BRUTO = ["gross volume", "volumen bruto"];

/**
 * How the model measures one element: its dimensions, base area and volumes, taken
 * from its numeric properties with a unit (the viewer gives lengths in m, areas in m²
 * and volumes in m³). `clase` is its IFC class ("IfcWall" changes what its area is).
 */
export function cubicacionDe(campos: Iterable<Field>, valores: Record<string, FieldValue>, clase = ""): Cubicacion {
  const numeros: { f: Field; nombre: string; valor: number }[] = [];
  for (const f of campos) {
    const v = valores[f.key];
    if (f.kind !== "number" || typeof v !== "number" || !Number.isFinite(v) || v <= 0) continue;
    numeros.push({ f, nombre: nombreNormal(f.label), valor: v });
  }
  const mejor = (unidad: string, nombres: string[]): Medida | null => {
    let hit: { m: Medida; r: number } | null = null;
    for (const x of numeros) {
      if (x.f.unit !== unidad) continue;
      const r = nombres.indexOf(x.nombre);
      if (r < 0 || (hit && r >= hit.r)) continue;
      hit = { m: { etiqueta: x.f.label, valor: x.valor }, r };
    }
    return hit?.m ?? null;
  };
  const dimensiones: Dimension[] = [];
  for (const [rol, nombres] of DIMENSIONES) {
    const d = mejor("m", nombres);
    if (d) dimensiones.push({ rol, ...d });
  }
  const muro = /^ifcwall/i.test(clase.trim());
  const seccion = mejor("m²", AREA_SECCION);
  const planta = mejor("m²", muro ? AREA_HUELLA : [...AREA_HUELLA, ...AREA_GENERAL]);
  const areaBase = seccion ? { ...seccion, tipo: "seccion" as const } : planta ? { ...planta, tipo: "planta" as const } : null;
  return {
    dimensiones,
    areaBase,
    volumenNeto: mejor("m³", VOLUMEN_NETO),
    volumenBruto: mejor("m³", VOLUMEN_BRUTO),
    geometria: geometriaDe(dimensiones, areaBase),
  };
}

/**
 * The volume the dimensions give: a column's or beam's section by its length, else
 * largo × ancho × alto (or espesor), else a slab's plan area by its thickness.
 */
function geometriaDe(d: Dimension[], area: Cubicacion["areaBase"]): Cubicacion["geometria"] {
  const de = (rol: RolDimension) => d.find((x) => x.rol === rol) ?? null;
  const largo = de("largo");
  const ancho = de("ancho");
  const alto = de("alto");
  const espesor = de("espesor");
  const n = fmtCantidad;
  if (area?.tipo === "seccion" && largo) return { texto: `${n(area.valor)} m² × ${n(largo.valor)} m`, valor: area.valor * largo.valor };
  const tercero = alto ?? espesor;
  if (largo && ancho && tercero) return { texto: `${n(largo.valor)} × ${n(ancho.valor)} × ${n(tercero.valor)} m`, valor: largo.valor * ancho.valor * tercero.valor };
  const grueso = espesor ?? alto;
  if (area?.tipo === "planta" && grueso) return { texto: `${n(area.valor)} m² × ${n(grueso.valor)} m`, valor: area.valor * grueso.valor };
  return null;
}

/** "15.00 m (Largo) × 24.00 m (Ancho) × 0.20 m (Espesor)". */
export function textoDimensiones(d: Dimension[]): string {
  return d.map((x) => `${fmtCantidad(x.valor)} m (${NOMBRE_ROL[x.rol]})`).join(" × ");
}

/** Equal up to rounding: a relative share of the reference, and never less than 0.0001. */
const casiIgual = (a: number, b: number, relativo: number) => Math.abs(a - b) <= Math.max(1e-4, Math.abs(b) * relativo);

export interface RevisionGeometria {
  /** «sinDato»: the model lacks the dimensions or the volume to compare. */
  estado: "coincide" | "difiere" | "sinDato";
  /** The model's volume compared with (the one it matches, else the gross, else the net). */
  volumen: Medida | null;
}

/** The volume from the dimensions against the model's own (1 % of rounding allowed). */
export function revisarGeometria(c: Cubicacion): RevisionGeometria {
  const volumenes = [c.volumenBruto, c.volumenNeto].filter((v): v is Medida => !!v);
  if (!c.geometria || !volumenes.length) return { estado: "sinDato", volumen: volumenes[0] ?? null };
  const valor = c.geometria.valor;
  const igual = volumenes.find((v) => casiIgual(valor, v.valor, 0.01));
  return igual ? { estado: "coincide", volumen: igual } : { estado: "difiere", volumen: volumenes[0] };
}

/** What the net volume takes off the gross one (openings, cuts, joints), when it is noticeable. */
export function descuentoNeto(c: Cubicacion): number | null {
  if (!c.volumenNeto || !c.volumenBruto) return null;
  const d = c.volumenBruto.valor - c.volumenNeto.valor;
  return d > Math.max(1e-4, c.volumenBruto.valor * 0.001) ? redondear(d, 4) : null;
}

export interface RevisionCantidad {
  /** «sinCantidad»: nothing saved for the partida; «sinMedida»: the model doesn't give the measure now. */
  estado: "coincide" | "difiere" | "sinCantidad" | "sinMedida";
  guardada: number | null;
  enModelo: number | null;
}

/** The quantity saved for the partida against what the loaded model gives now (never written over it). */
export function compararCantidad(guardada: number | null, enModelo: number | null): RevisionCantidad {
  if (guardada === null || !Number.isFinite(guardada)) return { estado: "sinCantidad", guardada: null, enModelo };
  if (enModelo === null || !Number.isFinite(enModelo)) return { estado: "sinMedida", guardada, enModelo: null };
  return { estado: casiIgual(guardada, enModelo, 0.0005) ? "coincide" : "difiere", guardada, enModelo };
}

export interface Aporte {
  cantidad: number;
  total: number;
  /** Its share of the item's total, 0-100 (null when the item's total is zero). */
  pct: number | null;
}

/** What an element (or several) adds to the item's total: "72.00 M3 / 147.55 M3 (48.8 %)". */
export function aporteAlItem(cantidad: number | null, total: number): Aporte | null {
  if (cantidad === null || !Number.isFinite(cantidad)) return null;
  return { cantidad, total, pct: total > 0 ? (cantidad / total) * 100 : null };
}

/** "48.8 %", and «menos de 0.1 %» for a tiny share (so it never reads 0.0 %). */
export function textoPorcentaje(pct: number): string {
  if (pct > 0 && pct < 0.05) return "menos de 0.1 %";
  return `${redondear(pct, 1).toFixed(1)} %`;
}

/** The saved memoria, with what the model gives now where nothing is saved (to name the element). */
export function combinarMemoria(guardada: Memoria | null, viva: Memoria | null): Memoria | null {
  if (!guardada) return viva;
  if (!viva) return guardada;
  const out: Memoria = { ...viva };
  for (const [k, v] of Object.entries(guardada)) if (v.trim()) out[k] = v;
  return out;
}

/** The card's heading: «COL-201 · Columna 40x40» and where it is («PISO 1 - Torre A»). */
export function tituloDelElemento(memoria: Memoria | null, ifcGuid: string): { titulo: string; lugar: string } {
  const v = (id: string) => (memoria?.[id] ?? "").trim();
  return {
    titulo: [v(ID_CODIGO), v(ID_ELEMENTO)].filter(Boolean).join(" · ") || ifcGuid,
    lugar: [v("bim-nivel"), v("bim-unidad")].filter(Boolean).join(" - "),
  };
}

export interface DatoFicha {
  id: string;
  etiqueta: string;
  /** The saved value, else the model's; "" when neither has it. */
  valor: string;
  /** Read from the model now and not saved in the memoria yet. */
  sinGuardar: boolean;
  /** The model's value when it differs from the saved one: shown, never written over it. */
  enModelo: string | null;
  /** The structural unit before a property is chosen for it. */
  sinElegir: boolean;
}

const EN_LA_FICHA = ["bim-clase", "ifcguid", "bim-unidad", "bim-nivel", "bim-material"];

/** Clase IFC, IFCGUID, unidad estructural, nivel / piso and material, saved or read from the model. */
export function datosDeFicha(columnas: ColumnaMemoria[], guardada: Memoria | null, viva: Memoria | null, ifcGuid: string): DatoFicha[] {
  const porId = new Map([...COLUMNAS_FIJAS_MEMORIA, ...columnas].map((c) => [c.id, c]));
  return EN_LA_FICHA.map((id) => {
    if (id === "ifcguid") return { id, etiqueta: "IFCGUID", valor: ifcGuid, sinGuardar: false, enModelo: null, sinElegir: false };
    const c = porId.get(id);
    const g = (guardada?.[id] ?? "").trim();
    const v = (viva?.[id] ?? "").trim();
    return {
      id,
      etiqueta: c?.label ?? id,
      valor: g || v,
      sinGuardar: !g && !!v,
      enModelo: g && v && plegar(g) !== plegar(v) ? v : null,
      sinElegir: id === "bim-unidad" && !c?.clave.trim(),
    };
  });
}

export interface ResumenSeleccion {
  elementos: number;
  /** How many of them have a quantity (the rest add nothing). */
  conCantidad: number;
  suma: number;
  aporte: Aporte | null;
  /** Their codes (else their kind, else their IFCGUID), the first few. */
  nombres: string[];
  /** How many more were picked than `nombres` lists. */
  mas: number;
}

/** Several elements picked at once: how many, what they add up to and their share of the item. */
export function resumenDeSeleccion(elegidos: ElementoVinculado[], total: number, cuantos = 6): ResumenSeleccion {
  let suma = 0;
  let conCantidad = 0;
  for (const e of elegidos) {
    if (e.cantidad === null || !Number.isFinite(e.cantidad)) continue;
    suma += e.cantidad;
    conCantidad++;
  }
  suma = redondear(suma, 4);
  const nombre = (e: ElementoVinculado) => (e.memoria?.[ID_CODIGO] ?? "").trim() || (e.memoria?.[ID_ELEMENTO] ?? "").trim() || e.ifcGuid;
  return {
    elementos: elegidos.length,
    conCantidad,
    suma,
    aporte: conCantidad ? aporteAlItem(suma, total) : null,
    nombres: elegidos.slice(0, cuantos).map(nombre),
    mas: Math.max(0, elegidos.length - cuantos),
  };
}
