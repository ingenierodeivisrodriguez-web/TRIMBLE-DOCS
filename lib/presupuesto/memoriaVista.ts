// The memoria de cantidades of a partida as its screen shows it: the elements grouped by
// the model data the person picks (level › structural unit › IFC class › material), each
// group with its subtotal, and equal elements (same type, same quantity) in one row that
// opens. The total never depends on the grouping: it is what the elements add up to.
import { redondear } from "./calc";
import { coincide, fmt } from "./format";
import { columnasConDato, ID_CODIGO, ID_ELEMENTO } from "./memoria";
import type { EstadoElemento } from "./miniVisor";
import { CONTEO, FORMULA, type ColumnaMemoria, type Medicion, type Memoria } from "./types";

export interface ElementoDeMemoria {
  ifcGuid: string;
  /** Its quantity in the partida's unit (null: not measured). */
  cantidad: number | null;
  memoria: Memoria | null;
}

/** What the elements can be grouped by: the model data (but the code and the name) and the project's own columns, never the IFCGUID. */
export function criteriosPosibles(columnas: ColumnaMemoria[]): ColumnaMemoria[] {
  return columnasConDato(columnas).filter((c) => c.fuente !== "ifcguid");
}

/** The criteria a memoria starts grouped by: level, structural unit (once a property is chosen for it), IFC class and material. */
export function criteriosDeFabrica(columnas: ColumnaMemoria[]): string[] {
  const ids = new Set(criteriosPosibles(columnas).map((c) => c.id));
  return ["bim-nivel", "bim-unidad", "bim-clase", "bim-material"].filter((id) => ids.has(id));
}

/** The criteria in use: the ones the person chose (without those whose column is gone), or the factory ones. */
export function criteriosVigentes(elegidos: string[] | null, columnas: ColumnaMemoria[]): string[] {
  if (elegidos === null) return criteriosDeFabrica(columnas);
  const ids = new Set(criteriosPosibles(columnas).map((c) => c.id));
  return [...new Set(elegidos)].filter((id) => ids.has(id));
}

interface NodoBase {
  /** Stable for one grouping: the path of values down to the node. */
  clave: string;
  /** Depth: 0 is the outermost. */
  nivel: number;
  elementos: number;
  /** What its measured elements add up to (null: none has a quantity). */
  cantidad: number | null;
  guids: string[];
}

export interface GrupoMemoria<T> extends NodoBase {
  tipo: "grupo";
  /**
   * What it groups by: a column and its value ("" for the elements without it). A group
   * whose only content is another group shows both in one row, so there can be several
   * («PISO 1 · IfcColumn · Concreto 3000 PSI»).
   */
  partes: { columna: string; valor: string }[];
  hijos: NodoMemoria<T>[];
}

export interface IgualesMemoria<T> extends NodoBase {
  tipo: "iguales";
  /** What the elements are (their type in the model). */
  etiqueta: string;
  /** Their codes as a range («COL-101 a COL-104»), or "" when some have none. */
  codigos: string;
  /** The quantity of each one. */
  unitaria: number | null;
  hijos: ElementoNodo<T>[];
}

export interface ElementoNodo<T> extends NodoBase {
  tipo: "elemento";
  e: T;
}

export type NodoMemoria<T> = GrupoMemoria<T> | IgualesMemoria<T> | ElementoNodo<T>;

const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

/** Values in natural order ("PISO 2" before "PISO 10"), the missing ones at the end. */
function ordenValores(a: string, b: string): number {
  return Number(a === "") - Number(b === "") || collator.compare(a, b);
}

const dato = (e: ElementoDeMemoria, id: string) => (e.memoria?.[id] ?? "").trim();

function suma(lista: ElementoDeMemoria[]): number | null {
  let s: number | null = null;
  for (const e of lista) if (e.cantidad !== null) s = (s ?? 0) + e.cantidad;
  return s === null ? null : redondear(s, 4);
}

/**
 * The codes of a row of equal elements: «COL-101 a COL-104» only when they follow one
 * another (a gap would hide an element that went elsewhere), «COL-101, COL-103, COL-107»
 * up to three, «COL-201, COL-202 y 3 más» beyond, «C1» when they share it, or "" when
 * one has no code.
 */
export function rangoCodigos(codigos: string[]): string {
  if (!codigos.length || codigos.some((c) => !c.trim())) return "";
  const unicos = [...new Set(codigos.map((c) => c.trim()))].sort((a, b) => collator.compare(a, b));
  if (unicos.length <= 2) return unicos.join(", ");
  if (seguidos(unicos)) return `${unicos[0]} a ${unicos[unicos.length - 1]}`;
  if (unicos.length === 3) return unicos.join(", ");
  return `${unicos[0]}, ${unicos[1]} y ${unicos.length - 2} más`;
}

/** Same prefix and consecutive numbers at the end (COL-101, COL-102, COL-103). */
function seguidos(codigos: string[]): boolean {
  const partes = codigos.map((c) => /^(.*?)(\d+)$/.exec(c));
  if (partes.some((p) => !p) || new Set(partes.map((p) => p![1])).size !== 1) return false;
  const numeros = partes.map((p) => Number(p![2])).sort((a, b) => a - b);
  return numeros.every((n, i) => i === 0 || n === numeros[i - 1] + 1);
}

/**
 * The elements as a tree: one level per criterion (a column id), each group with its
 * elements and subtotal, in natural order with the elements without the datum at the end.
 * A level none of a branch's elements has a value for is skipped in that branch, and a
 * group holding a single group shares its row. Inside the last level, elements of the
 * same type and quantity share one row.
 */
export function arbolMemoria<T extends ElementoDeMemoria>(elementos: T[], criterios: string[], juntarIguales = true): NodoMemoria<T>[] {
  return conNiveles(compactar(porCriterio(elementos, criterios, "", juntarIguales)), 0);
}

/** A group whose only content is another group becomes one row with both. */
function compactar<T>(nodos: NodoMemoria<T>[]): NodoMemoria<T>[] {
  return nodos.map((n) => {
    if (n.tipo !== "grupo") return n;
    const hijos = compactar(n.hijos);
    const unico = hijos.length === 1 ? hijos[0] : null;
    if (unico?.tipo === "grupo") return { ...n, clave: unico.clave, partes: [...n.partes, ...unico.partes], hijos: unico.hijos };
    return { ...n, hijos };
  });
}

/** Each node's depth (0 is the outermost), once groups were merged. */
function conNiveles<T>(nodos: NodoMemoria<T>[], nivel: number): NodoMemoria<T>[] {
  return nodos.map((n): NodoMemoria<T> => {
    if (n.tipo === "elemento") return { ...n, nivel };
    if (n.tipo === "iguales") return { ...n, nivel, hijos: n.hijos.map((h) => ({ ...h, nivel: nivel + 1 })) };
    return { ...n, nivel, hijos: conNiveles(n.hijos, nivel + 1) };
  });
}

function porCriterio<T extends ElementoDeMemoria>(lista: T[], criterios: string[], prefijo: string, juntar: boolean): NodoMemoria<T>[] {
  if (!criterios.length) return hojas(lista, prefijo, juntar);
  const [columna, ...resto] = criterios;
  const grupos = new Map<string, T[]>();
  for (const e of lista) {
    const v = dato(e, columna);
    const g = grupos.get(v);
    if (g) g.push(e);
    else grupos.set(v, [e]);
  }
  // A level where no element of this branch has the datum says nothing: it is left out here.
  if (grupos.size === 1 && grupos.has("")) return porCriterio(lista, resto, prefijo, juntar);
  return [...grupos.keys()].sort(ordenValores).map((valor): GrupoMemoria<T> => {
    const del = grupos.get(valor)!;
    const clave = `${prefijo}/${columna}=${valor}`;
    return {
      tipo: "grupo",
      clave,
      nivel: 0,
      partes: [{ columna, valor }],
      elementos: del.length,
      cantidad: suma(del),
      guids: del.map((e) => e.ifcGuid),
      hijos: porCriterio(del, resto, clave, juntar),
    };
  });
}

function hojas<T extends ElementoDeMemoria>(lista: T[], prefijo: string, juntar: boolean): NodoMemoria<T>[] {
  const ordenados = [...lista].sort(
    (a, b) => ordenValores(dato(a, ID_ELEMENTO), dato(b, ID_ELEMENTO)) || ordenValores(dato(a, ID_CODIGO), dato(b, ID_CODIGO)) || (a.ifcGuid < b.ifcGuid ? -1 : a.ifcGuid > b.ifcGuid ? 1 : 0)
  );
  const nodo = (e: T, clave: string): ElementoNodo<T> => ({
    tipo: "elemento",
    clave,
    nivel: 0,
    elementos: 1,
    cantidad: e.cantidad === null ? null : redondear(e.cantidad, 4),
    guids: [e.ifcGuid],
    e,
  });
  if (!juntar) return ordenados.map((e) => nodo(e, `${prefijo}#${e.ifcGuid}`));
  // Equal elements: the same type and the same quantity. One without a type stays on its own.
  const juntos = new Map<string, T[]>();
  const orden: (string | T)[] = [];
  for (const e of ordenados) {
    const tipo = dato(e, ID_ELEMENTO);
    if (!tipo) {
      orden.push(e);
      continue;
    }
    const k = `${tipo}|${e.cantidad === null ? "" : redondear(e.cantidad, 4)}`;
    const g = juntos.get(k);
    if (g) g.push(e);
    else {
      juntos.set(k, [e]);
      orden.push(k);
    }
  }
  return orden.map((x): NodoMemoria<T> => {
    if (typeof x !== "string") return nodo(x, `${prefijo}#${x.ifcGuid}`);
    const g = juntos.get(x)!;
    if (g.length === 1) return nodo(g[0], `${prefijo}#${g[0].ifcGuid}`);
    const clave = `${prefijo}#=${x}`;
    return {
      tipo: "iguales",
      clave,
      nivel: 0,
      etiqueta: dato(g[0], ID_ELEMENTO),
      codigos: rangoCodigos(g.map((e) => dato(e, ID_CODIGO))),
      unitaria: g[0].cantidad === null ? null : redondear(g[0].cantidad, 4),
      elementos: g.length,
      cantidad: suma(g),
      guids: g.map((e) => e.ifcGuid),
      hijos: g.map((e) => nodo(e, `${clave}#${e.ifcGuid}`)),
    };
  });
}

/** What the tree adds up to: its outermost nodes' quantities (null: nothing measured). */
export function totalDelArbol<T>(nodos: NodoMemoria<T>[]): number | null {
  let s: number | null = null;
  for (const n of nodos) if (n.cantidad !== null) s = (s ?? 0) + n.cantidad;
  return s === null ? null : redondear(s, 4);
}

export interface FilaMemoria<T> {
  nodo: NodoMemoria<T>;
  /** Whether it shows what it holds (groups and rows of equal elements). */
  abierto: boolean;
}

/**
 * The rows to show, in order: a group shows what it holds unless it was folded; a row of
 * equal elements shows them only once it is opened.
 */
export function filasDeMemoria<T>(nodos: NodoMemoria<T>[], plegados: ReadonlySet<string>, abiertos: ReadonlySet<string>): FilaMemoria<T>[] {
  const out: FilaMemoria<T>[] = [];
  const recorrer = (lista: NodoMemoria<T>[]) => {
    for (const n of lista) {
      if (n.tipo === "elemento") {
        out.push({ nodo: n, abierto: false });
        continue;
      }
      const abierto = n.tipo === "grupo" ? !plegados.has(n.clave) : abiertos.has(n.clave);
      out.push({ nodo: n, abierto });
      if (abierto) recorrer(n.hijos);
    }
  };
  recorrer(nodos);
  return out;
}

/** The keys of every group, to fold them all. */
export function clavesDeGrupos<T>(nodos: NodoMemoria<T>[]): string[] {
  const out: string[] = [];
  for (const n of nodos) {
    if (n.tipo !== "grupo") continue;
    out.push(n.clave, ...clavesDeGrupos(n.hijos));
  }
  return out;
}

/** The groups and the row of equal elements that hold an element, outermost first (to open them and show it). */
export function rutaDe<T>(nodos: NodoMemoria<T>[], guid: string): string[] {
  for (const n of nodos) {
    if (!n.guids.includes(guid)) continue;
    return n.tipo === "elemento" ? [] : [n.clave, ...rutaDe(n.hijos, guid)];
  }
  return [];
}

/** Whether an element matches what was typed: its IFCGUID or any of its data (code, type, material...), every word, without accents or case. */
export function coincideBusqueda(e: ElementoDeMemoria, texto: string): boolean {
  if (!texto.trim()) return true;
  return coincide([e.ifcGuid, ...Object.values(e.memoria ?? {})].join(" "), texto);
}

/** An element to check: not measured, or with an alert against the model version loaded in the panel's viewer. */
export function porRevisar(e: Pick<ElementoDeMemoria, "cantidad">, estado: EstadoElemento | null | undefined): boolean {
  return e.cantidad === null || estado?.estado === "falta" || estado?.estado === "modificado";
}

/** How a subtotal is reached from its parts («2.05 + 3.60 + 0.72»), cut after a few; "" with one part or none. */
export function sumaDePartes(partes: (number | null)[], max = 5): string {
  const medidas = partes.filter((p): p is number => p !== null);
  if (medidas.length < 2) return "";
  const vistas = medidas.slice(0, max).map((p) => fmt(p));
  return medidas.length > max ? `${vistas.join(" + ")} + … (${medidas.length} partes)` : vistas.join(" + ");
}

/** How each element of the partida is measured: short for the table, and in full for its tooltip. */
export function comoSeMide(medicion: Pick<Medicion, "campo" | "campoLabel" | "formula"> | null | undefined): { corto: string; largo: string } {
  if (!medicion?.campo) return { corto: "Sin forma de medir", largo: "La partida todavía no dice con qué dato del modelo se mide cada elemento." };
  if (medicion.campo === CONTEO) return { corto: "Conteo (1 und)", largo: "Cada elemento cuenta 1 unidad." };
  if (medicion.campo === FORMULA && medicion.formula) {
    const variables = Object.entries(medicion.formula.variables)
      .map(([letra, clave]) => `${letra} = ${(clave.split("·").pop() ?? clave).trim()}`)
      .join(", ");
    return { corto: medicion.formula.expresion, largo: `Fórmula ${medicion.formula.expresion}${variables ? `, con ${variables}` : ""}, con los datos de cada elemento en el modelo.` };
  }
  const nombre = (medicion.campoLabel.split("·").pop() ?? medicion.campoLabel).trim() || medicion.campoLabel;
  return { corto: nombre, largo: `${medicion.campoLabel} de cada elemento, leído del modelo.` };
}

/** Where the metrado comes from: the model's elements, and the manual lines or adjustment, with the model's share of the total. */
export function fuenteDelMetrado(d: { suma: number | null; ajuste: number | null; total: number; manual?: number | null }): { modelo: number; manual: number; pctModelo: number | null } {
  const modelo = d.suma ?? 0;
  const manual = redondear((d.ajuste ?? 0) + (d.manual ?? 0), 4);
  return { modelo, manual, pctModelo: d.total ? redondear((modelo / d.total) * 100, 1) : null };
}

/** The value every element of a list has in a column, or null when they differ. */
export function valorComun(lista: ElementoDeMemoria[], id: string): string | null {
  if (!lista.length) return null;
  const v = dato(lista[0], id);
  return lista.every((e) => dato(e, id) === v) ? v : null;
}
