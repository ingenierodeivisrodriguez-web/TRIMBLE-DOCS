// «Qué medir» and «Agrupar por» of the Curva S (Fase 3, owner's OK of 09-12-2026), browser side.
// The elements the server sends are sorted into Disciplina › Categoría › Familia › Elemento (the
// tree with checkboxes) and into the groups of the stacked areas and the table, filtered by tower
// and floor. The discipline is the model's (⚙ › Datos del modelo); the category, the family of its
// IFC class and name (familias.ts); the family, its type in the model; the floor, «Datos del modelo».

import type { CurvaSResponse, ElementoCurva } from "./curvaS";
import { DISCIPLINAS, type Disciplina, NOMBRE_DISCIPLINA } from "./datosModelo";
import type { Familia } from "./familias";
import { compararPisos } from "./pisos";

export type Agrupar = "disciplina" | "nivel" | "categoria" | "familia" | "elemento";
export const AGRUPACIONES: [Agrupar, string][] = [
  ["disciplina", "Disciplina"],
  ["nivel", "Nivel"],
  ["categoria", "Categoría"],
  ["familia", "Familia"],
  ["elemento", "Elemento"],
];
/** What a group opens into with a double click. */
export const SIGUIENTE: Record<Agrupar, Agrupar | null> = { disciplina: "categoria", nivel: "categoria", categoria: "familia", familia: "elemento", elemento: null };

/** A category in plural, as a group of the curve. */
export const NOMBRE_CATEGORIA: Record<Familia, string> = {
  muro: "Muros",
  particion: "Particiones livianas",
  fachada: "Fachadas de vidrio",
  losa: "Losas",
  columna: "Columnas",
  viga: "Vigas",
  puerta: "Puertas",
  ventana: "Ventanas",
  mueble: "Muebles",
  escalera: "Escaleras",
  rampa: "Rampas",
  baranda: "Barandas",
  cubierta: "Cubiertas",
  enchape: "Enchapes y acabados",
  zapata: "Zapatas",
  pilote: "Pilotes",
  placa: "Placas",
  perfil: "Perfiles",
  tuberia: "Tuberías",
  ducto: "Ductos",
  cable: "Bandejas y cables",
  sanitario: "Aparatos sanitarios",
  luminaria: "Luminarias",
  terminal: "Rejillas y terminales",
  otro: "Otros elementos",
};

/** Each discipline keeps its colour whatever is marked or filtered. */
export const COLOR_DISCIPLINA: Record<Disciplina, string> = { EST: "#00897b", ARQ: "#8e24aa", HID: "#1e88e5", ELE: "#f9a825", MEC: "#e64a19", OTR: "#6d4c41" };
/** Eight categorical colours in a fixed order (the other groupings, by their budget in the whole project). */
export const PALETA = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#17becf"];
export const GRIS = "#9e9e9e";

export const SIN_LEER = "Sin leer del modelo";
const SIN_DISCIPLINA = "Sin disciplina";

/** What the groups need besides the elements: each model's discipline and the towers' names. */
export interface ContextoCurva {
  disciplina: ReadonlyMap<string, Disciplina | null>;
  torres: ReadonlyMap<string, string>;
  /** The elements read are in more than one tower (the floors then carry their tower's name). */
  variasTorres: boolean;
}

export function contextoCurva(r: Pick<CurvaSResponse, "elementos" | "modelos" | "torres">): ContextoCurva {
  const torres = new Set(r.elementos.filter((e) => e.leido && e.torre).map((e) => e.torre));
  return {
    disciplina: new Map(r.modelos.map((m) => [m.modelId, m.disciplina])),
    torres: new Map(r.torres.map((t) => [t.torre, t.nombre])),
    variasTorres: torres.size > 1,
  };
}

const costoDe = (e: ElementoCurva) => e.aportes.reduce((s, a) => s + a[0], 0);
const costoDeTodos = (els: readonly ElementoCurva[]) => els.reduce((s, e) => s + costoDe(e), 0);

export const disciplinaDe = (e: ElementoCurva, ctx: ContextoCurva): Disciplina | "" => ctx.disciplina.get(e.modelId) ?? "";
export const nombreTorreCurva = (torre: string, ctx: ContextoCurva) => ctx.torres.get(torre) || torre;

/** An element's floor as a label: "P03", or "Torre 1 · P03" when the project has several towers. */
export function etiquetaNivel(torre: string, piso: string, ctx: ContextoCurva, conTorre = ctx.variasTorres): string {
  const p = piso || "Sin piso";
  return conTorre && torre ? `${nombreTorreCurva(torre, ctx)} · ${p}` : p;
}

/** The key and label of an element's group. */
function grupoDe(e: ElementoCurva, agrupar: Agrupar, ctx: ContextoCurva): [clave: string, etiqueta: string] {
  switch (agrupar) {
    case "disciplina": {
      const d = disciplinaDe(e, ctx);
      return d ? [d, `${NOMBRE_DISCIPLINA[d]} (${d})`] : ["", SIN_DISCIPLINA];
    }
    case "nivel":
      return e.leido ? [`${e.torre}|${e.piso}`, etiquetaNivel(e.torre, e.piso, ctx)] : ["?", SIN_LEER];
    case "categoria":
      return e.categoria ? [e.categoria, NOMBRE_CATEGORIA[e.categoria]] : ["?", SIN_LEER];
    case "familia":
      if (!e.categoria) return ["?", SIN_LEER];
      return [`${e.categoria}|${e.tipo}`, e.tipo || `${NOMBRE_CATEGORIA[e.categoria]} sin tipo`];
    case "elemento":
      return [e.guid, e.nombre || e.guid];
  }
}

/** Tower, then floor from the bottom up; «Sin piso» after a tower's floors; not read last. */
function compararNivel(a: string, b: string): number {
  if (a === "?" || b === "?") return Number(a === "?") - Number(b === "?");
  const [ta, pa] = a.split("|");
  const [tb, pb] = b.split("|");
  if (ta !== tb) return Number(!ta) - Number(!tb) || ta.localeCompare(tb, "es", { numeric: true });
  return Number(!pa) - Number(!pb) || compararPisos(pa, pb);
}

export interface GrupoCurva {
  clave: string;
  etiqueta: string;
  color: string;
  elementos: ElementoCurva[];
  costo: number;
}

/**
 * The colour of each group, by its budget in the whole project (so it keeps it when marking or
 * filtering): the eight largest get the palette, the rest grey. Disciplines have their own.
 */
export function coloresDeGrupos(elementos: readonly ElementoCurva[], agrupar: Agrupar, ctx: ContextoCurva): Map<string, string> {
  const out = new Map<string, string>();
  if (agrupar === "disciplina") {
    for (const d of DISCIPLINAS) out.set(d, COLOR_DISCIPLINA[d]);
    out.set("", GRIS);
    return out;
  }
  const costo = new Map<string, number>();
  for (const e of elementos) {
    const [k] = grupoDe(e, agrupar, ctx);
    costo.set(k, (costo.get(k) ?? 0) + costoDe(e));
  }
  [...costo.entries()]
    .filter(([k]) => k !== "?")
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .forEach(([k], i) => out.set(k, PALETA[i] ?? GRIS));
  return out;
}

/** The groups of some elements: disciplines in their order, floors from the bottom up, the rest by budget. */
export function agruparCurva(elementos: readonly ElementoCurva[], agrupar: Agrupar, ctx: ContextoCurva, colores: ReadonlyMap<string, string>): GrupoCurva[] {
  const porClave = new Map<string, GrupoCurva>();
  for (const e of elementos) {
    const [clave, etiqueta] = grupoDe(e, agrupar, ctx);
    const g = porClave.get(clave) ?? { clave, etiqueta, color: colores.get(clave) ?? GRIS, elementos: [], costo: 0 };
    g.elementos.push(e);
    g.costo += costoDe(e);
    porClave.set(clave, g);
  }
  const grupos = [...porClave.values()];
  const orden = (g: GrupoCurva) => (g.clave === "?" ? 1 : 0);
  if (agrupar === "disciplina") return grupos.sort((a, b) => (a.clave ? DISCIPLINAS.indexOf(a.clave as Disciplina) : 99) - (b.clave ? DISCIPLINAS.indexOf(b.clave as Disciplina) : 99));
  if (agrupar === "nivel") return grupos.sort((a, b) => compararNivel(a.clave, b.clave));
  return grupos.sort((a, b) => orden(a) - orden(b) || b.costo - a.costo || a.etiqueta.localeCompare(b.etiqueta, "es", { numeric: true }));
}

/** At most `max` bands for the stacked areas: the largest groups, and the rest together as «Otros». */
export function bandasCurva(grupos: GrupoCurva[], max = 8): GrupoCurva[] {
  if (grupos.length <= max) return grupos;
  const grandes = new Set([...grupos].sort((a, b) => b.costo - a.costo).slice(0, max - 1).map((g) => g.clave));
  const resto = grupos.filter((g) => !grandes.has(g.clave));
  return [
    ...grupos.filter((g) => grandes.has(g.clave)),
    { clave: "*otros", etiqueta: `Otros (${resto.length})`, color: GRIS, elementos: resto.flatMap((g) => g.elementos), costo: resto.reduce((s, g) => s + g.costo, 0) },
  ];
}

/** A node of «Qué medir»: a discipline, a category, a family or one element. */
export interface NodoArbol {
  clave: string;
  /** 0 discipline, 1 category, 2 family, 3 element. */
  nivel: 0 | 1 | 2 | 3;
  etiqueta: string;
  color?: string;
  elementos: ElementoCurva[];
  costo: number;
  hijos: NodoArbol[];
}

/** «Qué medir»: Disciplina › Categoría › Familia › Elemento, each level by budget (disciplines in their order). */
export function arbolCurva(elementos: readonly ElementoCurva[], ctx: ContextoCurva): NodoArbol[] {
  const nodo = (clave: string, nivel: NodoArbol["nivel"], etiqueta: string, els: ElementoCurva[], hijos: NodoArbol[], color?: string): NodoArbol => ({
    clave,
    nivel,
    etiqueta,
    ...(color ? { color } : {}),
    elementos: els,
    costo: costoDeTodos(els),
    hijos,
  });
  const porCosto = (a: NodoArbol, b: NodoArbol) => Number(a.etiqueta === SIN_LEER) - Number(b.etiqueta === SIN_LEER) || b.costo - a.costo || a.etiqueta.localeCompare(b.etiqueta, "es", { numeric: true });
  const repartir = (els: readonly ElementoCurva[], clave: (e: ElementoCurva) => string) => {
    const m = new Map<string, ElementoCurva[]>();
    for (const e of els) m.set(clave(e), [...(m.get(clave(e)) ?? []), e]);
    return m;
  };
  const colores = coloresDeGrupos(elementos, "disciplina", ctx);
  return agruparCurva(elementos, "disciplina", ctx, colores).map((d) => {
    const categorias = [...repartir(d.elementos, (e) => e.categoria)].map(([cat, els]) => {
      const cc = `${d.clave}|${cat}`;
      const familias = [...repartir(els, (e) => e.tipo)].map(([tipo, fs]) => {
        const fc = `${cc}|${tipo}`;
        const hojas = fs.map((e) => nodo(`e:${e.guid}`, 3, e.nombre || e.guid, [e], [])).sort(porCosto);
        return nodo(`f:${fc}`, 2, cat ? tipo || "Sin tipo" : SIN_LEER, fs, hojas);
      });
      // Elements not read have no family: they go straight under «Sin leer del modelo».
      const hijos = cat ? familias.sort(porCosto) : familias.flatMap((f) => f.hijos).sort(porCosto);
      return nodo(`c:${cc}`, 1, cat ? NOMBRE_CATEGORIA[cat as Familia] : SIN_LEER, els, hijos);
    });
    return nodo(`d:${d.clave}`, 0, d.etiqueta, d.elementos, categorias.sort(porCosto), d.color);
  });
}

const plegar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The tree with only what matches a search: a node whose name matches keeps all it has; one whose
 * name does not, only its children that match (and then its elements are theirs). Also the nodes
 * to open so the matches show.
 */
export function buscarEnArbol(nodos: NodoArbol[], texto: string): { nodos: NodoArbol[]; abrir: Set<string> } {
  const q = plegar(texto.trim());
  const abrir = new Set<string>();
  if (!q) return { nodos, abrir };
  const filtrar = (lista: NodoArbol[]): NodoArbol[] => {
    const out: NodoArbol[] = [];
    for (const n of lista) {
      if (plegar(n.etiqueta).includes(q)) {
        out.push(n);
        continue;
      }
      const hijos = filtrar(n.hijos);
      if (!hijos.length) continue;
      abrir.add(n.clave);
      const elementos = hijos.flatMap((h) => h.elementos);
      out.push({ ...n, hijos, elementos, costo: costoDeTodos(elementos) });
    }
    return out;
  };
  return { nodos: filtrar(nodos), abrir };
}

/** Whether a node's elements are all marked, none or some (`fuera`: the guids not measured). */
export function estadoMarca(elementos: readonly ElementoCurva[], fuera: ReadonlySet<string>): "todo" | "nada" | "parte" {
  let dentro = 0;
  for (const e of elementos) if (!fuera.has(e.guid)) dentro++;
  return dentro === elementos.length ? "todo" : dentro === 0 ? "nada" : "parte";
}

/** Marks or unmarks some elements. */
export function marcar(fuera: ReadonlySet<string>, elementos: readonly ElementoCurva[], medir: boolean): Set<string> {
  const out = new Set(fuera);
  for (const e of elementos) {
    if (medir) out.delete(e.guid);
    else out.add(e.guid);
  }
  return out;
}

/** Only these elements marked, among `todos` (the guids of the rest go out). */
export function soloEstos(todos: readonly ElementoCurva[], estos: readonly ElementoCurva[], fuera: ReadonlySet<string>): Set<string> {
  const quedan = new Set(estos.map((e) => e.guid));
  const out = new Set(fuera);
  for (const e of todos) {
    if (quedan.has(e.guid)) out.delete(e.guid);
    else out.add(e.guid);
  }
  return out;
}

/** The towers the elements read are in (by code, naturally ordered). */
export function torresDe(elementos: readonly ElementoCurva[]): string[] {
  return [...new Set(elementos.filter((e) => e.leido && e.torre).map((e) => e.torre))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

/** The floors of a tower (all towers: null), from the bottom up; "" (without floor) last. */
export function pisosDe(elementos: readonly ElementoCurva[], torre: string | null): string[] {
  const pisos = new Set(elementos.filter((e) => e.leido && (torre === null || e.torre === torre)).map((e) => e.piso));
  return [...pisos].sort((a, b) => Number(!a) - Number(!b) || compararPisos(a, b));
}

/** The elements of a tower and floor (null: any). A filter by floor leaves out the elements not read. */
export function filtrarCurva(elementos: readonly ElementoCurva[], torre: string | null, piso: string | null): ElementoCurva[] {
  if (torre === null && piso === null) return [...elementos];
  return elementos.filter((e) => e.leido && (torre === null || e.torre === torre) && (piso === null || e.piso === piso));
}
