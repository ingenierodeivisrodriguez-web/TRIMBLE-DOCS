// Model data of each element linked in the Presupuesto (curva S, fase 2, 09-12-2026): what the 3D viewer
// says of it (IFC class, name, type, box), the tower and floor its height gives against the floors'
// reference elements (bloque 10), and the discipline of each model (suggested by the file name, decided
// by a person). Pure rules with tests; nothing is written in the models (owner's rule 1).

import { type Caja, claseNormal } from "./elementos";
import { enFranja, type FranjaPiso, franjaDelPiso } from "./mapa";
import type { ReferenciaPiso } from "./pisos";
import type { RefElemento } from "./types";

// ------------------------------------------------------------------ disciplines

export const DISCIPLINAS = ["EST", "ARQ", "HID", "ELE", "MEC", "OTR"] as const;
export type Disciplina = (typeof DISCIPLINAS)[number];

export const NOMBRE_DISCIPLINA: Record<Disciplina, string> = {
  EST: "Estructura",
  ARQ: "Arquitectura",
  HID: "Hidrosanitaria",
  ELE: "Eléctrica",
  MEC: "Mecánica (aire, gas)",
  OTR: "Otra",
};

export const esDisciplina = (v: unknown): v is Disciplina => typeof v === "string" && (DISCIPLINAS as readonly string[]).includes(v);

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Short codes in a file name ("MAL-EST-TR1.ifc") for each discipline. */
const SIGLAS: [Disciplina, string[]][] = [
  ["EST", ["EST", "ESTR", "STR", "STRU"]],
  ["ARQ", ["ARQ", "ARC", "ARCH"]],
  ["HID", ["HID", "HIDRO", "HS", "RHS", "IHS", "PLOM"]],
  ["ELE", ["ELE", "ELEC", "ELECT", "ELT"]],
  ["MEC", ["MEC", "MECH", "HVAC", "GAS"]],
];
/** Whole words in a file name ("Estructura Torre 1.ifc"). */
const PALABRAS: [RegExp, Disciplina][] = [
  [/ESTRUCTUR|STRUCTUR|CIMENTACION|FUNDACION/, "EST"],
  [/ARQUITECT|ARCHITECT/, "ARQ"],
  [/HIDRAULIC|HIDROSANIT|SANITARI|PLOMERIA|PLUMBING|DESAGUE|ACUEDUCTO/, "HID"],
  [/ELECTRIC|ILUMINACION|LIGHTING/, "ELE"],
  [/MECANIC|MECHANIC|VENTILACION|AIRE ACONDICIONADO|CLIMATIZACION/, "MEC"],
];

/**
 * The discipline a model's file name suggests (EST, ARQ, HID, ELE, MEC), or null when it says none or
 * more than one: the person chooses it in ⚙ Configuración.
 */
export function sugerirDisciplina(archivo: string): Disciplina | null {
  const t = sinTildes(archivo).toUpperCase().replace(/\.[A-Z0-9]{2,5}$/, "");
  // Letters and digits apart: "EST01" gives EST and 01.
  const tokens = new Set(t.split(/[^A-Z0-9]+/).flatMap((x) => x.match(/[A-Z]+|[0-9]+/g) ?? []));
  const halladas = new Set<Disciplina>();
  for (const [d, siglas] of SIGLAS) if (siglas.some((s) => tokens.has(s))) halladas.add(d);
  for (const [r, d] of PALABRAS) if (r.test(t)) halladas.add(d);
  return halladas.size === 1 ? [...halladas][0] : null;
}

/** A model's discipline as a person saved it (bloque 15). Replacing it keeps the old row inactive. */
export interface ModeloDisciplina {
  id: string;
  projectId: string;
  /** The model's file id (stable across versions). */
  modelId: string;
  /** The file's name when it was saved. */
  nombre: string;
  disciplina: Disciplina;
  activo: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  actualizado: string;
  actualizadoPor: string | null;
}

/** A discipline change from ⚙ (version: the one in force the person saw, 0 without one). */
export interface CambioDisciplina {
  modelId: string;
  nombre: string;
  disciplina: Disciplina;
  version: number;
}

/** The discipline changes that came from the browser, checked. */
export function validarDisciplinas(v: unknown): CambioDisciplina[] | string {
  const lista = (v as { cambios?: unknown } | null)?.cambios;
  if (!Array.isArray(lista) || !lista.length || lista.length > 200) return "Elija la disciplina de 1 a 200 modelos.";
  const salida: CambioDisciplina[] = [];
  for (const o of lista as Record<string, unknown>[]) {
    if (!o || typeof o.modelId !== "string" || !o.modelId || o.modelId.length > 100) return "Un modelo no es válido.";
    if (!esDisciplina(o.disciplina)) return `Disciplina no válida: use ${DISCIPLINAS.join(", ")}.`;
    const version = typeof o.version === "number" && Number.isInteger(o.version) && o.version >= 0 ? o.version : 0;
    const nombre = typeof o.nombre === "string" ? o.nombre.trim().slice(0, 300) : "";
    if (salida.some((x) => x.modelId === o.modelId)) return "Un modelo está dos veces.";
    salida.push({ modelId: o.modelId, nombre, disciplina: o.disciplina, version });
  }
  return salida;
}

// ------------------------------------------------------------------ elements

/** What the viewer says of an element (sent by the panel, a batch at a time). */
export interface DatoElemento extends RefElemento {
  /** The model's file name. */
  modelo: string;
  /** IFC class, upper case (IFCWALL). */
  clase: string;
  nombre: string;
  /** The element's type in the model (Revit's "Family:Type"): its familia. */
  tipo: string;
  caja: Caja | null;
}

/** An element's model data as stored (bloque 15). torre and piso are empty when no floor holds it. */
export interface ElementoModeloGuardado extends DatoElemento {
  id: string;
  projectId: string;
  torre: string;
  piso: string;
  leido: string;
  leidoPor: string;
  creado: string;
  creadoPor: string;
}

/** Most elements one batch of the panel sends. */
export const MAX_TANDA = 500;

const NOMBRES_TIPO = /^(family and type|familia y tipo|type name|nombre de tipo|nombre del tipo|type|tipo)$/i;

/** An element's type: the IFC ObjectType (Revit writes "Family:Type" there), else a type property. */
export function tipoDelObjeto(objectType: string | null | undefined, psets?: readonly { properties?: readonly { name?: string; value?: unknown }[] }[]): string {
  const t = (objectType ?? "").trim();
  if (t) return t.slice(0, 300);
  for (const s of psets ?? [])
    for (const p of s?.properties ?? []) {
      const valor = typeof p?.value === "string" ? p.value.trim() : "";
      if (p?.name && NOMBRES_TIPO.test(p.name.trim()) && valor) return valor.slice(0, 300);
    }
  return "";
}

const v3 = (p: unknown): p is [number, number, number] => Array.isArray(p) && p.length === 3 && p.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e7);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** A batch of element data that came from the browser, checked ({ elementos: [...] }). */
export function validarDatosElementos(v: unknown): DatoElemento[] | string {
  const lista = (v as { elementos?: unknown } | null)?.elementos;
  if (!Array.isArray(lista) || !lista.length || lista.length > MAX_TANDA) return `Envíe de 1 a ${MAX_TANDA} elementos por tanda.`;
  const salida: DatoElemento[] = [];
  for (const o of lista as Record<string, unknown>[]) {
    if (!o || typeof o.modelId !== "string" || !o.modelId || o.modelId.length > 100 || typeof o.guid !== "string" || !o.guid || o.guid.length > 64) return "Un elemento no es válido (falta su modelo o su IFCGUID).";
    const c = o.caja as { min?: unknown; max?: unknown } | null | undefined;
    let caja: Caja | null = null;
    if (c) {
      if (!v3(c.min) || !v3(c.max) || c.min.some((n, i) => n > (c.max as number[])[i])) return "La caja de un elemento no es válida.";
      caja = { min: [...c.min], max: [...c.max] } as Caja;
    }
    salida.push({ modelId: o.modelId, guid: o.guid, modelo: texto(o.modelo, 300), clase: claseNormal(texto(o.clase, 100)), nombre: texto(o.nombre, 300), tipo: texto(o.tipo, 300), caja });
  }
  return salida;
}

// ------------------------------------------------------------------ floors

/** A reference floor with its height band in the model. */
export interface PisoConFranja {
  torre: string;
  piso: string;
  franja: FranjaPiso;
}

/** The band of every floor that has a reference element (only the references count, not the points). */
export function franjasDePisos(referencias: readonly Pick<ReferenciaPiso, "torre" | "piso" | "caja">[]): PisoConFranja[] {
  const salida: PisoConFranja[] = [];
  for (const r of referencias) {
    const franja = franjaDelPiso(r.torre, r.piso, [], referencias);
    if (franja) salida.push({ torre: r.torre, piso: r.piso, franja });
  }
  return salida;
}

/**
 * The floor an element is on, by its height: the reference floors whose band holds the bottom of its box
 * (and, when the band has an outline, its centre) — the same rule as «Aislar piso». A floor with an
 * outline wins over one without; within one tower, the highest. null («Sin piso») without a box, when no
 * floor holds it, or when floors of two towers do and nothing tells them apart.
 */
export function pisoDeElemento(caja: Caja | null, pisos: readonly PisoConFranja[]): { torre: string; piso: string } | null {
  if (!caja) return null;
  const dentro = pisos.filter((p) => enFranja(caja, p.franja));
  const conContorno = dentro.filter((p) => p.franja.contorno);
  const lista = conContorno.length ? conContorno : dentro;
  if (!lista.length || new Set(lista.map((p) => p.torre)).size > 1) return null;
  const elegido = [...lista].sort((a, b) => b.franja.z0 - a.franja.z0)[0];
  return { torre: elegido.torre, piso: elegido.piso };
}

// ------------------------------------------------------------------ saving a batch

export const claveDato = (r: RefElemento) => `${r.modelId}|${r.guid}`;

/** What saving one batch did. */
export interface ResultadoLectura {
  guardados: number;
  nuevos: number;
  /** Already read, and the model now says something else (class, name, type, box or floor). */
  cambiados: number;
  /** Of the changed ones, those whose floor changed. */
  cambiosPiso: number;
  iguales: number;
  /** Saved without a floor (no reference floor holds them). */
  sinPiso: number;
}

const mismaCaja = (a: Caja | null, b: Caja | null) => {
  if (!a || !b) return a === b;
  return [0, 1, 2].every((i) => Math.abs(a.min[i] - b.min[i]) < 0.01 && Math.abs(a.max[i] - b.max[i]) < 0.01);
};

/**
 * The rows one batch of element data becomes: each element gets its floor from its box, keeps its row
 * (id, creado) when it was read before, and is counted as new, changed or the same. Nothing written by a
 * person is replaced: everything here comes from the model, and the result says how much changed.
 */
export function planGuardado(
  datos: readonly DatoElemento[],
  existentes: readonly ElementoModeloGuardado[],
  pisos: readonly PisoConFranja[],
  base: { projectId: string; quien: string; ahora: string; nuevoId: () => string },
): { filas: ElementoModeloGuardado[]; resultado: ResultadoLectura } {
  const previos = new Map(existentes.map((e) => [claveDato(e), e]));
  // The same element twice in a batch: the last one counts.
  const unicos = new Map(datos.map((d) => [claveDato(d), d]));
  const filas: ElementoModeloGuardado[] = [];
  const r: ResultadoLectura = { guardados: 0, nuevos: 0, cambiados: 0, cambiosPiso: 0, iguales: 0, sinPiso: 0 };
  for (const [clave, d] of unicos) {
    const p = pisoDeElemento(d.caja, pisos);
    const previo = previos.get(clave);
    const fila: ElementoModeloGuardado = {
      ...d,
      id: previo?.id ?? base.nuevoId(),
      projectId: base.projectId,
      torre: p?.torre ?? "",
      piso: p?.piso ?? "",
      leido: base.ahora,
      leidoPor: base.quien,
      creado: previo?.creado ?? base.ahora,
      creadoPor: previo?.creadoPor ?? base.quien,
    };
    filas.push(fila);
    if (!p) r.sinPiso++;
    if (!previo) r.nuevos++;
    else {
      const otroPiso = previo.torre !== fila.torre || previo.piso !== fila.piso;
      if (otroPiso) r.cambiosPiso++;
      if (otroPiso || previo.clase !== fila.clase || previo.nombre !== fila.nombre || previo.tipo !== fila.tipo || !mismaCaja(previo.caja, fila.caja)) r.cambiados++;
      else r.iguales++;
    }
  }
  r.guardados = filas.length;
  return { filas, resultado: r };
}

/**
 * The stored elements whose floor is not the one the reference floors give today (a floor was renamed,
 * removed, or got another reference element): their id and the floor they should have. Those without a
 * box keep theirs.
 */
export function pisosDesactualizados(filas: readonly ElementoModeloGuardado[], pisos: readonly PisoConFranja[]): { id: string; torre: string; piso: string }[] {
  const salida: { id: string; torre: string; piso: string }[] = [];
  for (const f of filas) {
    if (!f.caja) continue;
    const p = pisoDeElemento(f.caja, pisos);
    const torre = p?.torre ?? "";
    const piso = p?.piso ?? "";
    if (torre !== f.torre || piso !== f.piso) salida.push({ id: f.id, torre, piso });
  }
  return salida;
}

// ------------------------------------------------------------------ summary for ⚙

/** A model in ⚙ › Datos del modelo: its discipline and how many of its linked elements were read. */
export interface ModeloVista {
  modelId: string;
  nombre: string;
  /** As a person saved it; null while nobody chose it. */
  disciplina: Disciplina | null;
  /** What its file name suggests. */
  sugerida: Disciplina | null;
  /** The saved row's version (0 without one): saving over a change nobody saw is refused. */
  version: number;
  /** Elements of this model linked to partidas in the Presupuesto. */
  vinculados: number;
  /** Of those, read from the viewer. */
  leidos: number;
  /** Of the read ones, without a floor. */
  sinPiso: number;
  /** Last read (ISO), null when never. */
  leido: string | null;
}

export interface DatosModeloResponse {
  /** Every element linked in the Presupuesto (once each): what the panel reads. */
  vinculados: RefElemento[];
  modelos: ModeloVista[];
  /** Linked elements already read. */
  leidos: number;
  /** Linked elements read without a floor. */
  sinPiso: number;
  /** Linked elements never read. */
  faltan: number;
  /** Stored elements whose floor differs from what the reference floors give today. */
  desactualizados: number;
  /** Floors with a reference element (without them every element is «Sin piso»). */
  pisosConReferencia: number;
  puedeEditar: boolean;
  aviso: string;
}

/** The summary ⚙ shows: models (linked, read or with a saved discipline) and the counts. */
export function resumenDatosModelo(entrada: {
  vinculados: readonly RefElemento[];
  filas: readonly ElementoModeloGuardado[];
  modelos: readonly ModeloDisciplina[];
  pisos: readonly PisoConFranja[];
}): Omit<DatosModeloResponse, "puedeEditar" | "aviso"> {
  const vinculados = [...new Map(entrada.vinculados.map((v) => [claveDato(v), { modelId: v.modelId, guid: v.guid }])).values()];
  const porClave = new Map(entrada.filas.map((f) => [claveDato(f), f]));
  const ids = new Set([...vinculados.map((v) => v.modelId), ...entrada.filas.map((f) => f.modelId), ...entrada.modelos.map((m) => m.modelId)]);
  const modelos: ModeloVista[] = [...ids].map((modelId) => {
    const guardado = entrada.modelos.find((m) => m.modelId === modelId);
    const suyas = entrada.filas.filter((f) => f.modelId === modelId).sort((a, b) => b.leido.localeCompare(a.leido));
    const nombre = guardado?.nombre || suyas.find((f) => f.modelo)?.modelo || "";
    const vinc = vinculados.filter((v) => v.modelId === modelId);
    const leidas = vinc.map((v) => porClave.get(claveDato(v))).filter((f): f is ElementoModeloGuardado => !!f);
    return {
      modelId,
      nombre,
      disciplina: guardado?.disciplina ?? null,
      sugerida: nombre ? sugerirDisciplina(nombre) : null,
      version: guardado?.version ?? 0,
      vinculados: vinc.length,
      leidos: leidas.length,
      sinPiso: leidas.filter((f) => !f.piso).length,
      leido: suyas[0]?.leido ?? null,
    };
  });
  // By name; those whose name is not known yet (never read nor saved) last.
  modelos.sort((a, b) => Number(!a.nombre) - Number(!b.nombre) || a.nombre.localeCompare(b.nombre, "es", { numeric: true }) || a.modelId.localeCompare(b.modelId));
  const leidos = modelos.reduce((n, m) => n + m.leidos, 0);
  return {
    vinculados,
    modelos,
    leidos,
    sinPiso: modelos.reduce((n, m) => n + m.sinPiso, 0),
    faltan: vinculados.length - leidos,
    desactualizados: pisosDesactualizados(entrada.filas, entrada.pisos).length,
    pisosConReferencia: entrada.pisos.length,
  };
}
