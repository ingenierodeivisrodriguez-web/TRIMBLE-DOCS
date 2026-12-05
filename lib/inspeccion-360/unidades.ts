// Constructive units of a project (owner's OK of 04-12-2026, fase 2): each tower code of the floors
// (TR1, TR4…) belongs to a unit with a type and a name ("Torre 1", "Tramo 1"), and the floors are grouped
// by them. Nothing is deleted: a changed unit leaves the previous one inactive with its reason. Pure
// rules with tests.

export const TIPOS_UNIDAD = ["torre", "tramo", "bloque", "sotano", "otro"] as const;
export type TipoUnidad = (typeof TIPOS_UNIDAD)[number];
export const NOMBRE_TIPO_UNIDAD: Record<TipoUnidad, string> = { torre: "Torre", tramo: "Tramo", bloque: "Bloque", sotano: "Sótano", otro: "Otro" };

export const MAX_NOMBRE_UNIDAD = 40;
export const MAX_ORDEN_UNIDAD = 999;

export interface UnidadConstructiva {
  id: string;
  projectId: string;
  /** The tower code of the floors (as in the points' codes). */
  torre: string;
  tipo: TipoUnidad;
  nombre: string;
  /** Where it goes in the lists (smaller first; then by name). */
  orden: number;
  /** False once replaced or removed (nothing is deleted). */
  activo: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  actualizado: string;
  actualizadoPor: string | null;
}

/** What a person fills in for a code. */
export interface DatosUnidad {
  tipo: TipoUnidad;
  nombre: string;
  orden: number;
}

/** The unit offered for a code without one: a tower named by the code's number (TR1 → Torre 1; TR → Torre TR). */
export function sugerenciaUnidad(torre: string): DatosUnidad {
  const n = /(\d+)$/.exec(torre);
  return { tipo: "torre", nombre: n ? `Torre ${Number(n[1])}` : `Torre ${torre}`, orden: n ? Math.min(Number(n[1]), MAX_ORDEN_UNIDAD) : 0 };
}

/** A name to compare: no case, accents or extra spaces. */
const clave = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * A code's unit as typed, checked; an error text for the person. The name may not repeat another code's
 * unit in the project (`otras`: the units in force).
 */
export function validarUnidad(o: unknown, torre: string, otras: readonly Pick<UnidadConstructiva, "torre" | "nombre">[]): DatosUnidad | string {
  const d = (o ?? {}) as Record<string, unknown>;
  if (typeof d.tipo !== "string" || !(TIPOS_UNIDAD as readonly string[]).includes(d.tipo)) return "Tipo de unidad no válido.";
  const nombre = typeof d.nombre === "string" ? d.nombre.replace(/\s+/g, " ").trim() : "";
  if (!nombre || nombre.length > MAX_NOMBRE_UNIDAD) return `Escriba el nombre de la unidad (hasta ${MAX_NOMBRE_UNIDAD} letras).`;
  const orden = d.orden === undefined || d.orden === null || d.orden === "" ? 0 : Number(d.orden);
  if (!Number.isInteger(orden) || orden < 0 || orden > MAX_ORDEN_UNIDAD) return `Orden: un número entero de 0 a ${MAX_ORDEN_UNIDAD}.`;
  const igual = otras.find((u) => u.torre !== torre && clave(u.nombre) === clave(nombre));
  if (igual) return `Ya hay una unidad llamada «${igual.nombre}» (código ${igual.torre}): use otro nombre.`;
  return { tipo: d.tipo as TipoUnidad, nombre, orden };
}

/** Units in list order: by `orden`, then name, then code. */
export function ordenarUnidades<T extends Pick<UnidadConstructiva, "orden" | "nombre" | "torre">>(l: readonly T[]): T[] {
  return [...l].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es", { numeric: true }) || a.torre.localeCompare(b.torre, "es", { numeric: true }));
}

// ---------------------------------------------------------------- the panel's list by unit (fase 3)

/** A group of the panel's floor list: one unit (its code), every code without a unit, or one code while there are no units (bloque 11 not run). */
export interface GrupoUnidad {
  clave: string;
  unidad: Pick<UnidadConstructiva, "torre" | "tipo" | "nombre" | "orden"> | null;
  /** The tower codes whose floors go in it. */
  torres: string[];
  /** True for the group of the codes without a unit. */
  sinUnidad: boolean;
}

const porCodigo = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/**
 * The groups of the floors' tower codes: the units in list order, then «Sin unidad» with the codes that
 * have none. `unidades` null (they could not be read): one group per code, as before the units.
 */
export function gruposDeUnidad(torres: readonly string[], unidades: readonly Pick<UnidadConstructiva, "torre" | "tipo" | "nombre" | "orden">[] | null): GrupoUnidad[] {
  const codigos = [...new Set(torres)].sort(porCodigo);
  if (!unidades) return codigos.map((t) => ({ clave: `t:${t}`, unidad: null, torres: [t], sinUnidad: false }));
  const con = ordenarUnidades(unidades.filter((u) => codigos.includes(u.torre)));
  const sin = codigos.filter((t) => !con.some((u) => u.torre === t));
  return [...con.map((u) => ({ clave: `u:${u.torre}`, unidad: u, torres: [u.torre], sinUnidad: false })), ...(sin.length ? [{ clave: "sin", unidad: null, torres: sin, sinUnidad: true }] : [])];
}

/** A floor named by its unit when it has one ("Torre 1 · S00"), else by its code ("TR · P01"). */
export function nombreDePiso(torre: string, piso: string, unidades: readonly Pick<UnidadConstructiva, "torre" | "nombre">[] | null): string {
  const u = unidades?.find((x) => x.torre === torre);
  return `${u ? u.nombre : torre} · ${piso}`;
}
