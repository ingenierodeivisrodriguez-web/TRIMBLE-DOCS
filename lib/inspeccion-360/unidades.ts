// Constructive units of a project (owner's correction of 07-12-2026, bloque 12; it replaces bloque 11's
// "one unit per tower code"): a unit is a phase, stage, stretch or sector of the project and sits above the
// towers — project › unit › tower › floor › point. A unit groups one or more towers; each tower code of the
// floors (TR1, TR4…) has a name ("Torre 4") and belongs to one unit or none. Nothing is deleted: a changed
// unit or tower leaves the previous row inactive with its reason. Units and towers also carry a sigla typed
// by hand (ET1, T3; bloque 13, 07-12-2026), shown in the lists; a tower's sigla is apart from its code (TR2),
// which goes in the points' codes and never changes. Pure rules with tests.

export const TIPOS_UNIDAD = ["fase", "etapa", "tramo", "sector", "otro"] as const;
export type TipoUnidad = (typeof TIPOS_UNIDAD)[number];
export const NOMBRE_TIPO_UNIDAD: Record<TipoUnidad, string> = { fase: "Fase", etapa: "Etapa", tramo: "Tramo", sector: "Sector", otro: "Otro" };

export const MAX_NOMBRE_UNIDAD = 40;
export const MAX_ORDEN_UNIDAD = 999;
export const MAX_NOMBRE_TORRE = 40;
export const MAX_SIGLA = 10;
const SIGLA = /^[A-Z0-9-]{0,10}$/;
const ERROR_SIGLA = `Sigla: hasta ${MAX_SIGLA} letras, números o guiones (por ejemplo ET1).`;

/** Who and when, and whether the row is still the one in force (nothing is deleted). */
interface Historia {
  /** False once replaced or removed. */
  activo: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  actualizado: string;
  actualizadoPor: string | null;
}

export interface UnidadConstructiva extends Historia {
  /** This row (one per version). */
  id: string;
  projectId: string;
  /** The unit across its versions: the towers point to it. */
  clave: string;
  tipo: TipoUnidad;
  nombre: string;
  /** Typed by hand (ET1); empty: none. */
  sigla: string;
  /** Where it goes in the lists (smaller first; then by name). */
  orden: number;
}

/** What a person fills in for a unit. */
export interface DatosUnidad {
  tipo: TipoUnidad;
  nombre: string;
  sigla: string;
  orden: number;
}

/** A tower code of the floors with its name and its unit. */
export interface TorreObra extends Historia {
  id: string;
  projectId: string;
  /** The tower code of the floors (as in the points' codes). */
  torre: string;
  nombre: string;
  /** Typed by hand (T3), apart from the code; empty: none. */
  sigla: string;
  /** The `clave` of its unit; null: without a unit. */
  unidad: string | null;
}

/** What a person fills in for a tower. */
export interface DatosTorre {
  nombre: string;
  sigla: string;
  unidad: string | null;
}

/** A name to compare: no case, accents or extra spaces. */
const comparable = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
const limpio = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
/** A sigla as it is kept: capitals, no spaces (" et 1" → "ET1"). */
export const normalizarSigla = (v: unknown) => (typeof v === "string" ? v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "").toUpperCase() : "");

/** The unit offered in «Nueva unidad»: the next free «Etapa N» (sigla ETN), after the last one in order. */
export function sugerenciaUnidad(unidades: readonly Pick<UnidadConstructiva, "nombre" | "sigla" | "orden">[]): DatosUnidad {
  let n = 1;
  while (unidades.some((u) => comparable(u.nombre) === comparable(`Etapa ${n}`) || u.sigla === `ET${n}`)) n++;
  return { tipo: "etapa", nombre: `Etapa ${n}`, sigla: `ET${n}`, orden: Math.min(MAX_ORDEN_UNIDAD, unidades.reduce((m, u) => Math.max(m, u.orden), 0) + 1) };
}

/** The sigla offered for a tower code: T and its number (TR4 → T4; TR → none). */
export function sugerenciaSiglaTorre(torre: string): string {
  const n = /(\d+)$/.exec(torre);
  return n ? `T${Number(n[1])}` : "";
}

/** The name offered for a tower code without one: its number (TR1 → Torre 1; TR → Torre TR). */
export function sugerenciaTorre(torre: string): string {
  const n = /(\d+)$/.exec(torre);
  return n ? `Torre ${Number(n[1])}` : `Torre ${torre}`;
}

/**
 * A unit as typed, checked; an error text for the person. `clave`: the unit being changed (null: a new
 * one). The name may not repeat another unit in force (`otras`).
 */
export function validarUnidad(o: unknown, clave: string | null, otras: readonly Pick<UnidadConstructiva, "clave" | "nombre" | "sigla">[]): DatosUnidad | string {
  const d = (o ?? {}) as Record<string, unknown>;
  if (typeof d.tipo !== "string" || !(TIPOS_UNIDAD as readonly string[]).includes(d.tipo)) return "Tipo de unidad no válido.";
  const nombre = limpio(d.nombre);
  if (!nombre || nombre.length > MAX_NOMBRE_UNIDAD) return `Escriba el nombre de la unidad (hasta ${MAX_NOMBRE_UNIDAD} letras).`;
  const orden = d.orden === undefined || d.orden === null || d.orden === "" ? 0 : Number(d.orden);
  if (!Number.isInteger(orden) || orden < 0 || orden > MAX_ORDEN_UNIDAD) return `Orden: un número entero de 0 a ${MAX_ORDEN_UNIDAD}.`;
  const sigla = normalizarSigla(d.sigla);
  if (!SIGLA.test(sigla)) return ERROR_SIGLA;
  const igual = otras.find((u) => u.clave !== clave && comparable(u.nombre) === comparable(nombre));
  if (igual) return `Ya hay una unidad llamada «${igual.nombre}»: use otro nombre.`;
  const misma = sigla ? otras.find((u) => u.clave !== clave && u.sigla === sigla) : undefined;
  if (misma) return `La sigla «${sigla}» ya es de «${misma.nombre}»: use otra.`;
  return { tipo: d.tipo as TipoUnidad, nombre, sigla, orden };
}

/** A tower's unit if that unit is still in force; else null (it was removed: the tower is without a unit). */
export function unidadDeTorre(t: Pick<TorreObra, "unidad"> | undefined | null, unidades: readonly Pick<UnidadConstructiva, "clave">[]): string | null {
  return t?.unidad && unidades.some((u) => u.clave === t.unidad) ? t.unidad : null;
}

/**
 * A tower code's name and unit as typed, checked; an error text for the person. The unit must be one in
 * force (or none); the name may not repeat another tower of the same unit.
 */
export function validarTorre(
  o: unknown,
  torre: string,
  unidades: readonly Pick<UnidadConstructiva, "clave" | "nombre">[],
  torres: readonly Pick<TorreObra, "torre" | "nombre" | "sigla" | "unidad">[],
): DatosTorre | string {
  const d = (o ?? {}) as Record<string, unknown>;
  const nombre = limpio(d.nombre);
  if (!nombre || nombre.length > MAX_NOMBRE_TORRE) return `Escriba el nombre de la torre (hasta ${MAX_NOMBRE_TORRE} letras).`;
  const sigla = normalizarSigla(d.sigla);
  if (!SIGLA.test(sigla)) return ERROR_SIGLA.replace("ET1", "T1");
  const unidad = d.unidad === undefined || d.unidad === null || d.unidad === "" ? null : d.unidad;
  if (unidad !== null && (typeof unidad !== "string" || !unidades.some((u) => u.clave === unidad))) return "Esa unidad constructiva ya no existe: vuelva a abrir la lista y escoja otra.";
  const deLaUnidad = torres.filter((t) => t.torre !== torre && unidadDeTorre(t, unidades) === unidad);
  const donde = () => {
    const u = unidades.find((x) => x.clave === unidad);
    return u ? `en «${u.nombre}»` : "sin unidad";
  };
  const igual = deLaUnidad.find((t) => comparable(t.nombre) === comparable(nombre));
  if (igual) return `Ya hay una torre llamada «${igual.nombre}» (código ${igual.torre}) ${donde()}: use otro nombre.`;
  const misma = sigla ? deLaUnidad.find((t) => t.sigla === sigla) : undefined;
  if (misma) return `La sigla «${sigla}» ya es de «${misma.nombre}» (código ${misma.torre}) ${donde()}: use otra.`;
  return { nombre, sigla, unidad: unidad as string | null };
}

/** Units in list order: by `orden`, then name. */
export function ordenarUnidades<T extends Pick<UnidadConstructiva, "orden" | "nombre" | "clave">>(l: readonly T[]): T[] {
  return [...l].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, "es", { numeric: true }) || a.clave.localeCompare(b.clave));
}

// ---------------------------------------------------------------- the lists by unit › tower › floor

/** A group of a floor list: one unit with its towers, every tower without a unit, or one tower while units cannot be read (bloque 12 not run). */
export interface GrupoUnidad {
  clave: string;
  unidad: Pick<UnidadConstructiva, "clave" | "tipo" | "nombre" | "sigla" | "orden"> | null;
  /** The tower codes whose floors go in it, in code order. */
  torres: string[];
  /** True for the group of the towers without a unit. */
  sinUnidad: boolean;
}

const porCodigo = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/**
 * The groups of the floors' tower codes: the units in list order (only those with floors), then «Sin
 * unidad» with the towers that have none. `unidades` null (they could not be read): one group per tower.
 */
export function gruposDeUnidad(
  torres: readonly string[],
  unidades: readonly Pick<UnidadConstructiva, "clave" | "tipo" | "nombre" | "sigla" | "orden">[] | null,
  torresObra: readonly Pick<TorreObra, "torre" | "unidad">[] | null,
): GrupoUnidad[] {
  const codigos = [...new Set(torres)].sort(porCodigo);
  if (!unidades) return codigos.map((t) => ({ clave: `t:${t}`, unidad: null, torres: [t], sinUnidad: false }));
  const deCodigo = (t: string) => unidadDeTorre(torresObra?.find((x) => x.torre === t), unidades);
  const con = ordenarUnidades(unidades)
    .map((u) => ({ clave: `u:${u.clave}`, unidad: u, torres: codigos.filter((t) => deCodigo(t) === u.clave), sinUnidad: false }))
    .filter((g) => g.torres.length > 0);
  const sin = codigos.filter((t) => deCodigo(t) === null);
  return [...con, ...(sin.length ? [{ clave: "sin", unidad: null, torres: sin, sinUnidad: true }] : [])];
}

/** A unit for a list or a dropdown: "Etapa 1 (ET1)", or just its name without a sigla. */
export function etiquetaUnidad(u: Pick<UnidadConstructiva, "nombre" | "sigla">): string {
  return u.sigla ? `${u.nombre} (${u.sigla})` : u.nombre;
}

/** A tower code's sigla, if it has one (for the lists). */
export function siglaTorre(torre: string, torresObra: readonly Pick<TorreObra, "torre" | "sigla">[] | null | undefined): string {
  return torresObra?.find((x) => x.torre === torre)?.sigla ?? "";
}

/** A tower by its name when it has one ("Torre 4"), else by its code ("TR4"). */
export function nombreTorre(torre: string, torresObra: readonly Pick<TorreObra, "torre" | "nombre">[] | null | undefined): string {
  return torresObra?.find((x) => x.torre === torre)?.nombre || torre;
}

/** A floor named by its tower ("Torre 4 · P03", or "TR4 · P03" while the tower has no name). */
export function nombreDePiso(torre: string, piso: string, torresObra: readonly Pick<TorreObra, "torre" | "nombre">[] | null | undefined): string {
  return `${nombreTorre(torre, torresObra)} · ${piso}`;
}
