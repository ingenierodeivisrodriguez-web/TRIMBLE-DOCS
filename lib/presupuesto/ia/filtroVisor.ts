// Orders to the 3D viewer from the schedule assistant's chat ("ilumina las
// columnas del piso 2"): the model only turns the words into a filter (levels,
// IFC classes, type names); the elements are found here, deterministically,
// among the ones read from the loaded models. Nothing is ever written to the model.
import { plegar } from "../format";
import type { ElementoBim } from "../modeloBim";

export const ACCIONES_VISOR = ["iluminar", "aislar", "seleccionar"] as const;
export type AccionVisor = (typeof ACCIONES_VISOR)[number];

export interface FiltroVisor {
  accion: AccionVisor;
  /** Level names as the person said them or as the model has them ("piso 2", "PISO 02"). */
  niveles: string[];
  /** IFC classes ("IfcColumn"). */
  clases: string[];
  /** Pieces of the element's type or name ("M-15", "C-40x40"). */
  tipos: string[];
}

const MAX_LISTA = 10;

/** Reads the model's filter from the answer; null when it named nothing to look for. */
export function leerFiltroVisor(raw: unknown): FiltroVisor | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const lista = (v: unknown) =>
    [
      ...new Set(
        (Array.isArray(v) ? v : [])
          .filter((x): x is string => typeof x === "string")
          .map((x) => x.trim().slice(0, 80))
          .filter(Boolean),
      ),
    ].slice(0, MAX_LISTA);
  const f: FiltroVisor = {
    accion: ACCIONES_VISOR.includes(o.accion as AccionVisor) ? (o.accion as AccionVisor) : "iluminar",
    niveles: lista(o.niveles),
    clases: lista(o.clases),
    tipos: lista(o.tipos),
  };
  return f.niveles.length || f.clases.length || f.tipos.length ? f : null;
}

const numeros = (s: string) => (s.match(/\d+/g) ?? []).map((x) => Number(x));
const claseNorm = (s: string) =>
  plegar(s)
    .replace(/^ifc/, "")
    .replace(/(standardcase|elementedcase)$/, "")
    .replace(/[^a-z]/g, "");
const textoNorm = (s: string) => plegar(s).replace(/[\s_]+/g, " ").trim();

/** The model's levels that a level name says: the same name, or the same number ("piso 2" → "PISO 02"). */
export function nivelesQueCoinciden(pedido: string, niveles: readonly string[]): string[] {
  const p = textoNorm(pedido);
  const iguales = niveles.filter((n) => textoNorm(n) === p);
  if (iguales.length) return iguales;
  const nums = numeros(p);
  if (nums.length) {
    // "piso 2": the levels whose only number is 2 (PISO 02, NIVEL 2), not N+12 or PISO 2 - CUBIERTA 5.
    const porNumero = niveles.filter((n) => {
      const m = numeros(n);
      return m.length === nums.length && m.every((x, i) => x === nums[i]);
    });
    if (porNumero.length) return porNumero;
  }
  return niveles.filter((n) => textoNorm(n).includes(p) || (p.length >= 4 && p.includes(textoNorm(n))));
}

export interface ResultadoFiltro {
  elementos: ElementoBim[];
  /** What each asked level matched in the model. */
  nivelesUsados: string[];
  /** Asked values that matched nothing (to say so). */
  sinCoincidencia: string[];
}

/** The elements of the loaded models that pass the filter (every given part must match). */
export function filtrarElementos(elementos: readonly ElementoBim[], nivelDe: ReadonlyMap<ElementoBim, string>, niveles: readonly string[], f: FiltroVisor): ResultadoFiltro {
  const sinCoincidencia: string[] = [];
  const nivelesUsados = new Set<string>();
  for (const pedido of f.niveles) {
    const m = nivelesQueCoinciden(pedido, niveles);
    if (!m.length) sinCoincidencia.push(`nivel «${pedido}»`);
    m.forEach((x) => nivelesUsados.add(x));
  }
  const clases = f.clases.map(claseNorm).filter(Boolean);
  const tipos = f.tipos.map(textoNorm).filter(Boolean);
  const pasa = (e: ElementoBim) =>
    (!f.niveles.length || nivelesUsados.has(nivelDe.get(e) ?? "")) &&
    (!clases.length || clases.includes(claseNorm(e.clase))) &&
    (!tipos.length || tipos.some((t) => textoNorm(e.nombre).includes(t)));
  for (const c of f.clases) if (!elementos.some((e) => claseNorm(e.clase) === claseNorm(c))) sinCoincidencia.push(`clase «${c}»`);
  for (const t of f.tipos) if (!elementos.some((e) => textoNorm(e.nombre).includes(textoNorm(t)))) sinCoincidencia.push(`tipo «${t}»`);
  const out = f.niveles.length && !nivelesUsados.size ? [] : elementos.filter(pasa);
  return { elementos: out, nivelesUsados: [...nivelesUsados], sinCoincidencia };
}

export interface EstructuraModelo {
  niveles: { nombre: string; n: number }[];
  clases: { nombre: string; n: number }[];
  tipos: { nombre: string; n: number }[];
}

/** Levels, IFC classes and the most common type names of the loaded models, with counts. */
export function estructuraModelo(elementos: readonly ElementoBim[], nivelDe: ReadonlyMap<ElementoBim, string>, niveles: readonly string[], maxTipos = 60): EstructuraModelo {
  const contar = (valores: string[]) => {
    const m = new Map<string, number>();
    for (const v of valores) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const porNivel = contar(elementos.map((e) => nivelDe.get(e) ?? ""));
  const porClase = contar(elementos.map((e) => e.clase));
  const porTipo = contar(elementos.map((e) => e.nombre.trim()));
  return {
    niveles: niveles.map((nombre) => ({ nombre, n: porNivel.get(nombre) ?? 0 })),
    clases: [...porClase].map(([nombre, n]) => ({ nombre, n })).sort((a, b) => b.n - a.n),
    tipos: [...porTipo]
      .map(([nombre, n]) => ({ nombre, n }))
      .sort((a, b) => b.n - a.n)
      .slice(0, maxTipos),
  };
}

/** The structure as text for the model's context. */
export function textoEstructura(e: EstructuraModelo): string {
  const l = (xs: { nombre: string; n: number }[]) => xs.map((x) => `${x.nombre.replace(/[\r\n|;]+/g, " ")} (${x.n})`).join("; ") || "—";
  return [`Niveles: ${l(e.niveles)}`, `Clases IFC: ${l(e.clases)}`, `Tipos o nombres más comunes: ${l(e.tipos)}`].join("\n");
}
