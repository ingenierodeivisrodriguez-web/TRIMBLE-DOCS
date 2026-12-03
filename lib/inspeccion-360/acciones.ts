// Actions pinned on a 360° photo (Fase 1, owner's OK of 03-12-2026): a spot of the photo (yaw and
// pitch in the viewer's frame, the photo's alignment turn applied, so the pin is in the same place on
// every date of the point) with a title, description, type, due date, addressee, trade, priority and
// state. Nothing is deleted: a wrong action is cancelled with a reason. Pure rules with tests.

export const TIPOS_ACCION = ["observacion", "no_conformidad", "pendiente", "seguridad", "calidad"] as const;
export type TipoAccion = (typeof TIPOS_ACCION)[number];
export const NOMBRE_TIPO: Record<TipoAccion, string> = {
  observacion: "Observación",
  no_conformidad: "No conformidad",
  pendiente: "Pendiente",
  seguridad: "Seguridad",
  calidad: "Calidad",
};

export const OFICIOS = ["mamposteria", "panete", "estuco_pintura", "enchapes", "electrico", "hidrosanitario", "carpinteria", "estructura", "otro"] as const;
export type Oficio = (typeof OFICIOS)[number];
export const NOMBRE_OFICIO: Record<Oficio, string> = {
  mamposteria: "Mampostería",
  panete: "Pañete",
  estuco_pintura: "Estuco y pintura",
  enchapes: "Enchapes",
  electrico: "Eléctrico",
  hidrosanitario: "Hidrosanitario",
  carpinteria: "Carpintería",
  estructura: "Estructura",
  otro: "Otro",
};

export const PRIORIDADES = ["baja", "media", "alta", "critica"] as const;
export type Prioridad = (typeof PRIORIDADES)[number];
export const NOMBRE_PRIORIDAD: Record<Prioridad, string> = { baja: "Baja", media: "Media", alta: "Alta", critica: "Crítica" };
/** Colour of the pin by priority. */
export const COLOR_PRIORIDAD: Record<Prioridad, string> = { baja: "#43A047", media: "#FBC02D", alta: "#EF6C00", critica: "#C62828" };

export const ESTADOS_ACCION = ["abierta", "en_proceso", "cerrada"] as const;
export type EstadoAccion = (typeof ESTADOS_ACCION)[number];
export const NOMBRE_ESTADO_ACCION: Record<EstadoAccion, string> = { abierta: "Abierta", en_proceso: "En proceso", cerrada: "Cerrada" };

/** What a person fills in the form. */
export interface DatosAccion {
  titulo: string;
  descripcion: string;
  tipo: TipoAccion;
  /** YYYY-MM-DD, or null without a due date. */
  vence: string | null;
  destinatarioId: string | null;
  destinatarioNombre: string;
  oficio: Oficio;
  prioridad: Prioridad;
  estado: EstadoAccion;
}

export interface Accion extends DatosAccion {
  id: string;
  projectId: string;
  puntoId: string;
  /** The photo it was marked on. */
  capturaId: string;
  yaw: number;
  pitch: number;
  /** Where the person placed it on the floor map (model x, y in metres; bloque 8), or null: worked out from the photo. */
  plantaX: number | null;
  plantaY: number | null;
  anulada: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  creadoPorNombre: string;
  actualizado: string;
  actualizadoPor: string | null;
  actualizadoPorNombre: string;
}

/** A new action: its spot on the photo and its data. */
export interface NuevaAccion extends DatosAccion {
  capturaId: string;
  yaw: number;
  pitch: number;
}

/** A change of an action: the version the person saw and what changed. */
export interface CambiosAccion extends Partial<DatosAccion> {
  version: number;
}

export class AccionInvalida extends Error {}

const malo = (m: string): never => {
  throw new AccionInvalida(m);
};
const de = <T extends string>(lista: readonly T[], v: unknown, que: string): T => ((lista as readonly unknown[]).includes(v) ? (v as T) : malo(`${que} no válido.`));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !FECHA.test(v)) return malo("La fecha de vencimiento no es válida.");
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? malo("La fecha de vencimiento no es válida.") : v;
}

function texto(v: unknown, max: number, que: string, obligatorio = false): string {
  const t = typeof v === "string" ? v.trim() : v === undefined || v === null ? "" : malo(`${que} no válido.`);
  if (obligatorio && !t) return malo(`Falta ${que.toLowerCase()}.`);
  if (t.length > max) return malo(`${que}: máximo ${max} caracteres.`);
  return t;
}

/** Every field of the form, checked (what comes from the browser). */
export function validarDatosAccion(v: unknown): DatosAccion {
  const o = (v ?? {}) as Record<string, unknown>;
  const destinatarioId = o.destinatarioId === null || o.destinatarioId === undefined || o.destinatarioId === "" ? null : texto(o.destinatarioId, 100, "Destinatario");
  return {
    titulo: texto(o.titulo, 200, "El título", true),
    descripcion: texto(o.descripcion, 2000, "La descripción"),
    tipo: de(TIPOS_ACCION, o.tipo, "Tipo"),
    vence: fechaValida(o.vence),
    destinatarioId,
    destinatarioNombre: destinatarioId ? texto(o.destinatarioNombre, 200, "Destinatario") : "",
    oficio: de(OFICIOS, o.oficio, "Oficio"),
    prioridad: de(PRIORIDADES, o.prioridad, "Prioridad"),
    estado: de(ESTADOS_ACCION, o.estado ?? "abierta", "Estado"),
  };
}

/** A spot of the photo (radians): yaw in (−π, π], pitch in [−π/2, π/2]. */
export function validarUbicacion(v: unknown): { yaw: number; pitch: number } {
  const o = (v ?? {}) as { yaw?: unknown; pitch?: unknown };
  const n = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!n(o.yaw) || !n(o.pitch) || Math.abs(o.pitch as number) > Math.PI / 2 + 1e-9) return malo("El sitio marcado en la foto no es válido.");
  let yaw = (o.yaw as number) % (2 * Math.PI);
  if (yaw > Math.PI) yaw -= 2 * Math.PI;
  if (yaw <= -Math.PI) yaw += 2 * Math.PI;
  return { yaw: Math.round(yaw * 1e6) / 1e6, pitch: Math.round((o.pitch as number) * 1e6) / 1e6 };
}

/** Farther than this from the point's tripod (m), a spot on the floor map is not taken. */
export const MAX_PLANTA_M = 40;

/**
 * A spot on the floor map (model x, y in metres) near the tripod, or null to go back to the spot worked
 * out from the photo.
 */
export function validarPlanta(v: unknown, tripode: { x: number; y: number }): { x: number; y: number } | null {
  if (v === null) return null;
  const o = (v ?? {}) as { x?: unknown; y?: unknown };
  const n = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  if (!n(o.x) || !n(o.y)) return malo("El sitio marcado en el mapa no es válido.");
  if (Math.hypot(o.x - tripode.x, o.y - tripode.y) > MAX_PLANTA_M) return malo(`El sitio marcado en el mapa está a más de ${MAX_PLANTA_M} m del punto: póngalo dentro del espacio de la foto.`);
  return { x: Math.round(o.x * 1000) / 1000, y: Math.round(o.y * 1000) / 1000 };
}

/**
 * What a person may change of an action: editors everything; its addressee only the state; the rest
 * nothing. A cancelled action no longer changes.
 */
export function permisoAccion(a: Pick<Accion, "destinatarioId" | "anulada">, usuarioId: string, esEditor: boolean): "todo" | "estado" | "nada" {
  if (a.anulada) return "nada";
  if (esEditor) return "todo";
  return a.destinatarioId && a.destinatarioId === usuarioId ? "estado" : "nada";
}

/** Past its due date and not closed. \`hoy\`: YYYY-MM-DD. */
export function estaVencida(a: Pick<Accion, "vence" | "estado" | "anulada">, hoy: string): boolean {
  return !a.anulada && a.estado !== "cerrada" && !!a.vence && a.vence < hoy;
}

// ---------------------------------------------------------------- Fase 2: the list of the project's actions

/** What the list shows. "abiertas": open or in progress. */
export interface FiltroAcciones {
  estado: "abiertas" | "todas" | EstadoAccion;
  tipo?: TipoAccion | "";
  oficio?: Oficio | "";
  prioridad?: Prioridad | "";
  destinatarioId?: string;
  puntoId?: string;
  torre?: string;
  piso?: string;
  soloVencidas?: boolean;
  /** Words in the title or the description. */
  texto?: string;
  incluirAnuladas?: boolean;
}

/** Where an action is (its point). */
export interface LugarAccion {
  codigo: string;
  torre: string;
  piso: string;
  espacio: string;
}

const ORDEN_PRIORIDAD: Record<Prioridad, number> = { critica: 0, alta: 1, media: 2, baja: 3 };
const plegar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * The actions that pass the filter, overdue first, then by priority (critical first), due date
 * (soonest first, without date last) and creation.
 */
export function filtrarAcciones<A extends Accion>(lista: readonly A[], f: FiltroAcciones, lugares: ReadonlyMap<string, LugarAccion>, hoy: string): A[] {
  const palabras = plegar(f.texto ?? "").split(/\s+/).filter(Boolean);
  return lista
    .filter((a) => {
      if (a.anulada && !f.incluirAnuladas) return false;
      if (f.estado === "abiertas" ? a.estado === "cerrada" : f.estado !== "todas" && a.estado !== f.estado) return false;
      if (f.tipo && a.tipo !== f.tipo) return false;
      if (f.oficio && a.oficio !== f.oficio) return false;
      if (f.prioridad && a.prioridad !== f.prioridad) return false;
      if (f.destinatarioId && a.destinatarioId !== f.destinatarioId) return false;
      if (f.puntoId && a.puntoId !== f.puntoId) return false;
      const l = lugares.get(a.puntoId);
      if (f.torre && l?.torre !== f.torre) return false;
      if (f.piso && l?.piso !== f.piso) return false;
      if (f.soloVencidas && !estaVencida(a, hoy)) return false;
      const t = plegar(`${a.titulo} ${a.descripcion}`);
      return palabras.every((p) => t.includes(p));
    })
    .sort(
      (a, b) =>
        Number(estaVencida(b, hoy)) - Number(estaVencida(a, hoy)) ||
        ORDEN_PRIORIDAD[a.prioridad] - ORDEN_PRIORIDAD[b.prioridad] ||
        (a.vence ?? "9999") .localeCompare(b.vence ?? "9999") ||
        a.creado.localeCompare(b.creado),
    );
}

/** How many are open (or in progress) and how many of them are overdue (cancelled ones not counted). */
export function resumenAcciones(lista: readonly Accion[], hoy: string): { abiertas: number; vencidas: number } {
  const vivas = lista.filter((a) => !a.anulada && a.estado !== "cerrada");
  return { abiertas: vivas.length, vencidas: vivas.filter((a) => estaVencida(a, hoy)).length };
}

const dmaAccion = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");

/** The list as an Excel sheet (the actions shown, in their order). */
export function tablaAcciones(lista: readonly Accion[], lugares: ReadonlyMap<string, LugarAccion>, hoy: string, proyecto: string): import("../presupuesto/excel").Tabla {
  return {
    titulo: "Acciones de Inspección 360°",
    subtitulo: [proyecto, `Corte al ${dmaAccion(hoy)}`].filter(Boolean).join(" · "),
    hoja: "Acciones",
    columnas: [
      { header: "Título", width: 32 },
      { header: "Descripción", width: 40 },
      { header: "Tipo", width: 15 },
      { header: "Oficio", width: 16 },
      { header: "Prioridad", width: 10 },
      { header: "Estado", width: 12 },
      { header: "Vence", width: 11 },
      { header: "Vencida", width: 8 },
      { header: "Destinatario", width: 22 },
      { header: "Punto", width: 24 },
      { header: "Torre", width: 7 },
      { header: "Piso", width: 7 },
      { header: "Espacio", width: 18 },
      { header: "Creada", width: 11 },
      { header: "Creada por", width: 20 },
      { header: "Anulada", width: 26 },
    ],
    filas: lista.map((a) => {
      const l = lugares.get(a.puntoId);
      return {
        celdas: [
          a.titulo, a.descripcion, NOMBRE_TIPO[a.tipo], NOMBRE_OFICIO[a.oficio], NOMBRE_PRIORIDAD[a.prioridad], NOMBRE_ESTADO_ACCION[a.estado],
          dmaAccion(a.vence), estaVencida(a, hoy) ? "Sí" : "", a.destinatarioNombre, l?.codigo ?? "", l?.torre ?? "", l?.piso ?? "", l?.espacio ?? "",
          dmaAccion(a.creado.slice(0, 10)), a.creadoPorNombre, a.anulada ? `Sí: ${a.motivo}` : "",
        ],
      };
    }),
  };
}
