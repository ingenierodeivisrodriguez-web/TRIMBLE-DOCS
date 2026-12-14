// Phase 3 of the IFCGUID re-engineering: where each model element is
// (etapa › torre › nivel) and what system it belongs to, and the EDT that
// comes out of it: one node per etapa, torre, nivel and system, and one
// activity per kind of element (columns, beams, slabs...) with its elements
// linked by IFCGUID. Etapa and torre come from a text property of the model or
// a value the person types; an element with no torre or no level is never
// placed by guess: the person decides where it goes (or leaves it out).
import type { ModelDataset, ObjectRecord } from "../graficos/modelData";
import { plegar } from "./format";
import { SIN_NIVEL_BIM, type ElementoBim } from "./modeloBim";
import type { DiccionarioPaquete, NodoEdt, Programacion, TipoNodoEdt } from "./types";

export type FuenteUbicacion = { tipo: "propiedad"; campo: string } | { tipo: "fija"; valor: string } | { tipo: "ninguna" };

export interface ConfigUbicacion {
  etapa: FuenteUbicacion;
  torre: FuenteUbicacion;
}

export type Dimension = "etapa" | "torre" | "nivel";

/** What to do with the elements that have no value in one dimension. */
export type Decision = { tipo: "asignar"; valor: string } | { tipo: "excluir" };

export interface CampoUbicacion {
  key: string;
  label: string;
  /** Its distinct values, sorted. */
  valores: string[];
  /** Elements that have it. */
  cuenta: number;
}

const MAX_VALORES_CAMPO = 40;

/**
 * The text properties that could say the etapa or torre: present in some of
 * these elements and with few distinct values (a name per element is not a
 * location). The ones most elements carry first.
 */
export function camposDeUbicacion(datasets: ModelDataset[], registros: Map<string, ObjectRecord>, guids: string[]): CampoUbicacion[] {
  const etiqueta = new Map<string, string>();
  for (const d of datasets) {
    for (const [key, f] of d.fields) if (f.kind === "text" && !key.startsWith("@")) etiqueta.set(key, `${f.group} · ${f.label}`);
  }
  const valores = new Map<string, Set<string>>();
  const cuenta = new Map<string, number>();
  for (const g of new Set(guids)) {
    const r = registros.get(g);
    if (!r) continue;
    for (const [key, v] of Object.entries(r.values)) {
      if (!etiqueta.has(key) || typeof v !== "string" || !v.trim()) continue;
      const s = valores.get(key) ?? new Set<string>();
      if (s.size <= MAX_VALORES_CAMPO) s.add(v.trim());
      valores.set(key, s);
      cuenta.set(key, (cuenta.get(key) ?? 0) + 1);
    }
  }
  return [...valores.entries()]
    .filter(([, s]) => s.size <= MAX_VALORES_CAMPO)
    .map(([key, s]) => ({ key, label: etiqueta.get(key)!, valores: [...s].sort(ordenNatural), cuenta: cuenta.get(key) ?? 0 }))
    .sort((a, b) => b.cuenta - a.cuenta || a.label.localeCompare(b.label, "es"));
}

/** A property whose name says it is the etapa or torre (to preselect it). */
export function campoSugerido(campos: CampoUbicacion[], dimension: "etapa" | "torre"): string | null {
  const palabras = dimension === "torre" ? /\b(torre|tower|bloque|block|edificio|building)\b/ : /\b(etapa|fase|phase|stage)\b/;
  return campos.find((c) => palabras.test(plegar(c.label.split(" · ").pop() ?? c.label)))?.key ?? null;
}

const ordenNatural = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/** A system of the building and the order it is built in. */
export interface Sistema {
  nombre: string;
  orden: number;
}

const SISTEMAS = {
  cimentacion: { nombre: "Cimentación", orden: 1 },
  estructura: { nombre: "Estructura", orden: 2 },
  mamposteria: { nombre: "Mampostería", orden: 3 },
  cubierta: { nombre: "Cubierta", orden: 4 },
  hidro: { nombre: "Instalaciones hidrosanitarias", orden: 5 },
  electricas: { nombre: "Instalaciones eléctricas", orden: 6 },
  mecanicas: { nombre: "Instalaciones mecánicas", orden: 7 },
  carpinteria: { nombre: "Carpintería", orden: 8 },
  acabados: { nombre: "Acabados", orden: 9 },
  dotacion: { nombre: "Dotación", orden: 10 },
  otros: { nombre: "Otros", orden: 11 },
} satisfies Record<string, Sistema>;

/** [IFC class (lowercase, without "ifc"), system, activity]. */
const POR_CLASE: [RegExp, keyof typeof SISTEMAS, string][] = [
  [/^(footing)$/, "cimentacion", "Zapatas"],
  [/^(pile)$/, "cimentacion", "Pilotes"],
  [/^(column|columnstandardcase)$/, "estructura", "Columnas"],
  [/^(beam|beamstandardcase)$/, "estructura", "Vigas"],
  [/^(slab|slabstandardcase|slabelementedcase)$/, "estructura", "Losas"],
  [/^(stair|stairflight)$/, "estructura", "Escaleras"],
  [/^(ramp|rampflight)$/, "estructura", "Rampas"],
  [/^(reinforcingbar|reinforcingmesh|reinforcingelement|tendon)$/, "estructura", "Acero de refuerzo"],
  [/^(member|memberstandardcase|plate|platestandardcase)$/, "estructura", "Elementos metálicos"],
  [/^(roof)$/, "cubierta", "Cubierta"],
  [/^(pipesegment|pipefitting|sanitaryterminal|valve|flowterminal|wasteterminal|pump|tank|flowcontroller|flowfitting|flowsegment)$/, "hidro", "Redes hidrosanitarias"],
  [/^(cablesegment|cablefitting|cablecarriersegment|cablecarrierfitting|lightfixture|lamp|electricappliance|outlet|switchingdevice|electricdistributionboard|protectivedevice|junctionbox)$/, "electricas", "Redes eléctricas"],
  [/^(ductsegment|ductfitting|airterminal|fan|unitaryequipment|airtoairheatrecovery)$/, "mecanicas", "Redes mecánicas"],
  [/^(door|doorstandardcase)$/, "carpinteria", "Puertas"],
  [/^(window|windowstandardcase)$/, "carpinteria", "Ventanas"],
  [/^(railing)$/, "carpinteria", "Barandas"],
  [/^(curtainwall)$/, "carpinteria", "Fachada flotante"],
  [/^(covering)$/, "acabados", "Pisos y cielos"],
  [/^(furnishingelement|furniture|systemfurnitureelement)$/, "dotacion", "Mobiliario"],
];

/** Words in a wall's name or type that say it is structural concrete (not masonry). */
const MURO_ESTRUCTURAL = /\b(concreto|hormigon|estructural|structural|shear|pantalla|vaciad[oa])\b/;

/** The system and activity an element belongs to, from its IFC class (and, for walls, its name). */
export function sistemaDe(clase: string, nombre = ""): { sistema: Sistema; actividad: string } {
  const c = clase.trim().toLowerCase().replace(/^ifc/, "");
  if (/^(wall|wallstandardcase|wallelementedcase)$/.test(c)) {
    return MURO_ESTRUCTURAL.test(plegar(nombre))
      ? { sistema: SISTEMAS.estructura, actividad: "Muros de concreto" }
      : { sistema: SISTEMAS.mamposteria, actividad: "Muros" };
  }
  for (const [re, s, actividad] of POR_CLASE) if (re.test(c)) return { sistema: SISTEMAS[s], actividad };
  const legible = clase.trim().replace(/^ifc/i, "") || "Elementos";
  return { sistema: SISTEMAS.otros, actividad: legible };
}

/** The order activities are built in inside a system. */
const ORDEN_ACTIVIDAD = ["Zapatas", "Pilotes", "Columnas", "Muros de concreto", "Vigas", "Losas", "Escaleras", "Rampas", "Acero de refuerzo", "Elementos metálicos"];

export interface ElementoUbicado {
  elemento: ElementoBim;
  /** null: no value (decided apart); undefined never. "" when the dimension is not used. */
  etapa: string | null;
  torre: string | null;
  nivel: string | null;
  sistema: Sistema;
  actividad: string;
}

function valorDe(f: FuenteUbicacion, record: ObjectRecord | undefined): string | null {
  if (f.tipo === "ninguna") return "";
  if (f.tipo === "fija") return f.valor.trim();
  const v = record?.values[f.campo];
  return typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null;
}

/** Each physical element with its etapa, torre, level, system and activity (null where the model says nothing). */
export function ubicarElementos(
  elementos: ElementoBim[],
  nivelDe: Map<ElementoBim, string>,
  registros: Map<string, ObjectRecord>,
  config: ConfigUbicacion
): ElementoUbicado[] {
  return elementos
    .filter((e) => e.guid)
    .map((e) => {
      const r = registros.get(e.guid!);
      const nivel = nivelDe.get(e);
      const { sistema, actividad } = sistemaDe(e.clase, e.nombre);
      return { elemento: e, etapa: valorDe(config.etapa, r), torre: valorDe(config.torre, r), nivel: !nivel || nivel === SIN_NIVEL_BIM ? null : nivel, sistema, actividad };
    });
}

/** How many elements lack each dimension (only the dimensions in use). */
export function faltantes(ubicados: ElementoUbicado[]): Record<Dimension, number> {
  const out: Record<Dimension, number> = { etapa: 0, torre: 0, nivel: 0 };
  for (const u of ubicados) for (const d of ["etapa", "torre", "nivel"] as Dimension[]) if (u[d] === null) out[d]++;
  return out;
}

/** The dimensions that still need a decision (some element lacks them and nothing was decided). */
export function faltaDecidir(ubicados: ElementoUbicado[], decisiones: Partial<Record<Dimension, Decision>>): Dimension[] {
  const f = faltantes(ubicados);
  return (["etapa", "torre", "nivel"] as Dimension[]).filter((d) => {
    if (!f[d]) return false;
    const x = decisiones[d];
    return !x || (x.tipo === "asignar" && !x.valor.trim());
  });
}

/** The elements with the decisions applied: missing values take the chosen one, or the element is left out. */
export function conDecisiones(ubicados: ElementoUbicado[], decisiones: Partial<Record<Dimension, Decision>>): { ubicados: ElementoUbicado[]; excluidos: number } {
  const out: ElementoUbicado[] = [];
  let excluidos = 0;
  for (const u of ubicados) {
    const x = { ...u };
    let fuera = false;
    for (const d of ["etapa", "torre", "nivel"] as Dimension[]) {
      if (x[d] !== null) continue;
      const dec = decisiones[d];
      if (!dec || dec.tipo === "excluir" || !dec.valor.trim()) fuera = true;
      else x[d] = dec.valor.trim();
    }
    if (fuera) excluidos++;
    else out.push(x);
  }
  return { ubicados: out, excluidos };
}

export interface NodoArbol {
  /** Stable key from the path (etapa|torre|nivel|sistema). */
  clave: string;
  nombre: string;
  tipo: TipoNodoEdt;
  hijos: NodoArbol[];
  /** Only in system nodes: its activities, in building order. */
  actividades: { nombre: string; elementos: ElementoBim[] }[];
  /** Elements under it. */
  elementos: number;
}

/**
 * The proposed EDT: etapa › torre › nivel › sistema, skipping a dimension
 * that is not used ("" values). Levels go in the order of the model (bottom to
 * top); systems in building order; activities in building order.
 */
export function arbolPropuesto(ubicados: ElementoUbicado[], ordenNiveles: string[]): NodoArbol[] {
  const posNivel = new Map(ordenNiveles.map((n, i) => [n, i]));
  const niveles: { tipo: TipoNodoEdt; valor: (u: ElementoUbicado) => string; orden: (a: string, b: string) => number }[] = [
    { tipo: "etapa", valor: (u) => u.etapa ?? "", orden: ordenNatural },
    { tipo: "torre", valor: (u) => u.torre ?? "", orden: ordenNatural },
    { tipo: "nivel", valor: (u) => u.nivel ?? "", orden: (a, b) => (posNivel.get(a) ?? Infinity) - (posNivel.get(b) ?? Infinity) || ordenNatural(a, b) },
  ];

  function construir(grupo: ElementoUbicado[], prof: number, ruta: string): NodoArbol[] {
    if (prof === niveles.length) return sistemas(grupo, ruta);
    const nv = niveles[prof];
    const porValor = new Map<string, ElementoUbicado[]>();
    for (const u of grupo) porValor.set(nv.valor(u), [...(porValor.get(nv.valor(u)) ?? []), u]);
    // A dimension not used (all "") adds no node.
    if (porValor.size === 1 && porValor.has("")) return construir(grupo, prof + 1, ruta);
    return [...porValor.keys()].sort(nv.orden).map((valor) => {
      const clave = `${ruta}|${nv.tipo}:${valor}`;
      const lista = porValor.get(valor)!;
      return { clave, nombre: valor || "(sin dato)", tipo: nv.tipo, hijos: construir(lista, prof + 1, clave), actividades: [], elementos: lista.length };
    });
  }

  function sistemas(grupo: ElementoUbicado[], ruta: string): NodoArbol[] {
    const porSistema = new Map<string, { sistema: Sistema; lista: ElementoUbicado[] }>();
    for (const u of grupo) {
      const x = porSistema.get(u.sistema.nombre) ?? { sistema: u.sistema, lista: [] };
      x.lista.push(u);
      porSistema.set(u.sistema.nombre, x);
    }
    return [...porSistema.values()]
      .sort((a, b) => a.sistema.orden - b.sistema.orden)
      .map(({ sistema, lista }) => {
        const porActividad = new Map<string, ElementoBim[]>();
        for (const u of lista) porActividad.set(u.actividad, [...(porActividad.get(u.actividad) ?? []), u.elemento]);
        const pos = (n: string) => (ORDEN_ACTIVIDAD.includes(n) ? ORDEN_ACTIVIDAD.indexOf(n) : ORDEN_ACTIVIDAD.length);
        const actividades = [...porActividad.entries()].sort(([a], [b]) => pos(a) - pos(b) || ordenNatural(a, b)).map(([nombre, elementos]) => ({ nombre, elementos }));
        return { clave: `${ruta}|sistema:${sistema.nombre}`, nombre: sistema.nombre, tipo: "sistema" as TipoNodoEdt, hijos: [], actividades, elementos: lista.length };
      });
  }

  return construir(ubicados, 0, "");
}

/** A starting work package dictionary per system (the person edits it; never invented by guess for prices). */
const DICCIONARIO_BASE: Record<string, DiccionarioPaquete> = {
  "Cimentación": { descripcion: "Excavación, solados, acero, formaleta y concreto de los elementos de cimentación.", criterios: "Cotas y dimensiones según planos; resistencia del concreto con ensayos de cilindros; acero revisado antes del vaciado." },
  Estructura: { descripcion: "Acero de refuerzo, formaleta, vaciado y curado de los elementos estructurales.", criterios: "Plomos, niveles y dimensiones dentro de tolerancia; resistencia del concreto con ensayos; recubrimientos y traslapos revisados antes del vaciado." },
  "Mampostería": { descripcion: "Levante de muros en bloque o ladrillo con su mortero, dovelas y amarres.", criterios: "Muros a plomo y nivel; juntas llenas y uniformes; dovelas y refuerzos según diseño." },
  Cubierta: { descripcion: "Estructura de soporte, cubierta e impermeabilización.", criterios: "Pendientes según diseño; prueba de estanqueidad sin filtraciones." },
  "Instalaciones hidrosanitarias": { descripcion: "Redes de agua potable, sanitarias y pluviales con sus accesorios.", criterios: "Prueba de presión y de estanqueidad aprobadas; pendientes según diseño." },
  "Instalaciones eléctricas": { descripcion: "Ductos, cableado, tableros y aparatos eléctricos.", criterios: "Pruebas de continuidad y aislamiento; cumplimiento RETIE." },
  "Instalaciones mecánicas": { descripcion: "Redes de ventilación y aire, equipos y sus accesorios.", criterios: "Pruebas de funcionamiento y caudales según diseño." },
  "Carpintería": { descripcion: "Suministro e instalación de puertas, ventanas, barandas y fachadas.", criterios: "Instaladas a plomo y nivel, con herrajes completos y funcionando; sellos sin filtraciones." },
  Acabados: { descripcion: "Pisos, enchapes, cielos y demás acabados.", criterios: "Superficies planas, sin fisuras ni piezas sueltas; según muestras aprobadas." },
};

export interface ResultadoEdtModelo {
  prog: Programacion;
  /** The model elements each new activity builds (saved once the schedule is saved). */
  elementosPorActividad: Map<string, { ifcGuid: string; modelId: string }[]>;
  nodos: number;
  actividades: number;
}

/**
 * Adds the proposed tree under `padre` (null: at the top): a node per etapa,
 * torre, level and system (typed, systems with a starting dictionary) and an
 * activity per kind of element, without partidas yet (phase 4) — each after the
 * same activity on the level below. Nothing already in the schedule changes.
 */
export function agregarArbolAEdt(prog: Programacion, arbol: NodoArbol[], padre: string | null, nuevoId: () => string = () => globalThis.crypto.randomUUID()): ResultadoEdtModelo {
  const edt: NodoEdt[] = [...(prog.edt ?? [])];
  const actividades = [...(prog.actividades ?? [])];
  const elementosPorActividad = new Map<string, { ifcGuid: string; modelId: string }[]>();
  let nodos = 0;
  let nuevas = 0;
  // Same activity on the level below, by path without the level (etapa|torre|sistema|actividad).
  const anterior = new Map<string, string>();

  function agregar(n: NodoArbol, padreId: string | null, rutaSinNivel: string) {
    const id = nuevoId();
    nodos++;
    edt.push({ id, padre: padreId, nombre: n.nombre.slice(0, 300), responsable: "", ubicacion: [], tipo: n.tipo, ...(n.tipo === "sistema" && DICCIONARIO_BASE[n.nombre] ? { diccionario: { ...DICCIONARIO_BASE[n.nombre] } } : {}) });
    const ruta = n.tipo === "nivel" ? rutaSinNivel : `${rutaSinNivel}|${n.nombre}`;
    for (const h of n.hijos) agregar(h, id, ruta);
    for (const a of n.actividades) {
      const aid = nuevoId();
      nuevas++;
      const clave = `${ruta}|${a.nombre}`;
      const previa = anterior.get(clave);
      actividades.push({ id: aid, nodo: id, nombre: a.nombre.slice(0, 300), asignaciones: [], ...(previa ? { predecesoras: [{ id: previa, tipo: "FC" as const, desfase: 0 }] } : {}) });
      anterior.set(clave, aid);
      const vistos = new Set<string>();
      elementosPorActividad.set(
        aid,
        a.elementos.filter((e) => e.guid && !vistos.has(e.guid) && vistos.add(e.guid)).map((e) => ({ ifcGuid: e.guid!, modelId: e.modelId }))
      );
    }
  }
  for (const n of arbol) agregar(n, padre, "");
  return { prog: { ...prog, edt, actividades }, elementosPorActividad, nodos, actividades: nuevas };
}
