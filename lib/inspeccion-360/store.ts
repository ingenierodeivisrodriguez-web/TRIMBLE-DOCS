import { randomUUID } from "node:crypto";
import type { Accion } from "./acciones";
import type { ReferenciaPiso } from "./pisos";
import type { ElementoModeloGuardado, ModeloDisciplina } from "./datosModelo";
import { cajaValida } from "./elementos";
import { TIPOS_UNIDAD, type TipoUnidad, type TorreObra, type UnidadConstructiva } from "./unidades";
import { leerCalibracion } from "./plano";
import type { VistaVisor } from "./vistas";
import { clienteSupabase, eq, faltaTabla } from "../compras/supabase";
import { StoreError } from "../propiedades/store";
import { type Estado, esCambio } from "./estados";
import { type Analisis, CARPETA_INICIAL, type CambiosElementos, type Captura, type ConfigI360, type ConflictoElemento, type ElementoDePunto, type ElementoPunto, type EstadoValidado, type EstadoVigente, type Foto, type Punto, type RefElemento, type ResultadoIA, type PlanoPiso } from "./types";

/**
 * Persistence of Inspección 360°. Two implementations with the same rules: Supabase (tables of
 * supabase/inspeccion-360.sql through its REST API and the private bucket "i360-fotos", always
 * with the server-only key) and memory (tests and `next dev` without a database).
 */

export const BUCKET = "i360-fotos";
const SETUP_HINT = "Faltan tablas o campos de Inspección 360° en Supabase: ejecuta (otra vez) supabase/inspeccion-360.sql en el SQL Editor.";

/** The temporary copy of a photo while it goes to the CDE (Supabase Storage, private bucket). */
export interface ArchivosI360 {
  disponible: boolean;
  /** A URL the browser can PUT this one object to, without any key. */
  firmarSubida(ruta: string): Promise<string>;
  /** The object's bytes, or null when it is not there. */
  leer(ruta: string): Promise<Uint8Array | null>;
  borrar(rutas: string[]): Promise<void>;
  /** Keeps a JPEG (the views an AI analysis saw). */
  guardar(ruta: string, datos: Uint8Array): Promise<void>;
}

/** A save that lost against someone else's: the version it carried is no longer the current one. */
export class ConflictoVersion extends Error {}
/** A unique value already taken (the point's code). */
export class Repetido extends Error {}
/** Elements cannot be added to an inactive point. */
export class PuntoInactivo extends Error {}

/** What one association change did (SQL function i360_asociar_elementos). */
export interface ResultadoAsociacion {
  agregados: number;
  movidos: number;
  quitados: number;
  conflictos: ConflictoElemento[];
}

export interface I360Store {
  archivos: ArchivosI360;
  getConfig(projectId: string): Promise<ConfigI360 | null>;
  saveConfig(projectId: string, c: { codigoProyecto: string | null; carpetaNombre: string; editores: string[]; inspectores: string[] }, version: number, quien: string): Promise<ConfigI360>;
  listarPuntos(projectId: string): Promise<Punto[]>;
  obtenerPunto(projectId: string, id: string): Promise<Punto | null>;
  crearPunto(p: Punto): Promise<Punto>;
  /** Saves only if the point still has `version`; the stored one gets version + 1. */
  actualizarPunto(projectId: string, id: string, version: number, cambios: Partial<Punto>): Promise<Punto>;
  listarCapturas(projectId: string, puntoId?: string): Promise<Captura[]>;
  obtenerCaptura(projectId: string, id: string): Promise<Captura | null>;
  crearCaptura(c: Captura): Promise<Captura>;
  actualizarCaptura(projectId: string, id: string, cambios: Partial<Captura>): Promise<Captura>;
  /** Marks a ready photo as validated (bloque 17); null when it was already validated or is not ready. */
  validarCaptura(projectId: string, id: string, quien: { id: string; nombre: string }, nota: string): Promise<Captura | null>;
  /** The photo of each of these AI results (result id → capture id). */
  capturasDeResultados(projectId: string, ids: string[]): Promise<Map<string, string>>;
  /** Saves the turn only if the stored one is still `anterior` (else ConflictoVersion: another person changed it). */
  alinearCaptura(projectId: string, id: string, anterior: number, giro: number, quien: string): Promise<Captura>;
  fotosDe(projectId: string, capturaIds: string[]): Promise<Foto[]>;
  obtenerFoto(projectId: string, id: string): Promise<Foto | null>;
  crearFoto(f: Foto): Promise<Foto>;
  actualizarFoto(projectId: string, id: string, cambios: Partial<Foto>): Promise<Foto>;
  /** File names already used in the project that start with `prefijo`. */
  nombresUsados(projectId: string, prefijo: string): Promise<string[]>;
  /** The point's elements now, and the ones a person removed from it (history rows). */
  elementosDePunto(projectId: string, puntoId: string): Promise<{ activos: ElementoPunto[]; quitadosAMano: RefElemento[] }>;
  /** Every active element of the project with its point (only the keys). */
  elementosDelProyecto(projectId: string): Promise<ElementoDePunto[]>;
  /** The active rows of these elements, in whatever point they are. */
  buscarElementos(projectId: string, refs: RefElemento[]): Promise<ElementoPunto[]>;
  /**
   * Adds, removes and moves a point's elements in one step. An element active in another point and
   * not in `mover` is left there and comes back as a conflict. PuntoInactivo when adding to an
   * inactive point.
   */
  asociarElementos(projectId: string, puntoId: string, cambios: CambiosElementos, motivo: string, aMano: boolean, quien: { id: string; nombre: string }): Promise<ResultadoAsociacion>;
  /** Saves an analysis and its results (the analysis first: its cost is never lost). */
  crearAnalisis(a: Analisis, resultados: ResultadoIA[]): Promise<void>;
  /** The analyses of a photo (newest first, without the raw answer) and their results. */
  analisisDeCaptura(projectId: string, capturaId: string): Promise<{ analisis: Analisis[]; resultados: ResultadoIA[] }>;
  obtenerAnalisis(projectId: string, id: string): Promise<Analisis | null>;
  /** Pesos spent on AI analyses since `desde` (ISO). */
  gastoIA(projectId: string, desde: string): Promise<number>;
  /** Decides results (each one once) and adds the validated states; the decided ones are skipped. */
  /** `sinPorcentaje`: the SQL function in force is older than bloque 14 and dropped a typed %. */
  /** `sinFoto`: results skipped because their photo is not validated (bloque 17). */
  validarResultados(
    projectId: string,
    decisiones: { id: string; estado: Estado; porcentaje: number | null; nota: string }[],
    quien: { id: string; nombre: string },
  ): Promise<{ validados: number; omitidos: number; sinPorcentaje?: boolean; sinFoto?: number }>;
  /** A state and % set by hand (fuente "manual") with the validated photo it rests on; it goes to the element's history. */
  registrarEstado(projectId: string, e: RefElemento & { estado: Estado; porcentaje: number | null; puntoId: string; capturaId: string; nota: string }, quien: { id: string; nombre: string }): Promise<EstadoVigente>;
  /** The last validated state of every element of the project. */
  estadosVigentes(projectId: string): Promise<EstadoVigente[]>;
  /** Every AI result of an element (any photo). */
  resultadosDeElemento(projectId: string, ref: RefElemento): Promise<ResultadoIA[]>;
  /** Every validation of an element's state, newest first. */
  historialEstados(projectId: string, ref: RefElemento): Promise<EstadoValidado[]>;
  /** Every validation of the project (cuadro de seguimiento). */
  estadosValidados(projectId: string): Promise<EstadoValidado[]>;
  /** Every active element of the project, with its name and class. */
  elementosActivos(projectId: string): Promise<ElementoPunto[]>;
  /** The floor's background plan in force (bloque 6), or null. */
  planoActivo(projectId: string, torre: string, piso: string): Promise<PlanoPiso | null>;
  obtenerPlano(projectId: string, id: string): Promise<PlanoPiso | null>;
  /** Every plan in force of the project (one per floor). */
  listarPlanos(projectId: string): Promise<PlanoPiso[]>;
  /** Saves a new plan for its floor; the one in force becomes inactive with `motivo` (nothing is deleted). */
  crearPlano(p: PlanoPiso, motivo: string): Promise<PlanoPiso>;
  /** Saves a plan's calibration only if it still has `version` (else ConflictoVersion). */
  calibrarPlano(projectId: string, id: string, version: number, calibracion: import("./plano").Calibracion, quien: string): Promise<PlanoPiso>;
  /** The actions pinned on a point's photos (bloque 7), oldest first, cancelled ones included. */
  listarAcciones(projectId: string, puntoId: string): Promise<Accion[]>;
  obtenerAccion(projectId: string, id: string): Promise<Accion | null>;
  /** Every action of the project (Fase 2: the list), cancelled ones included. */
  listarAccionesProyecto(projectId: string): Promise<Accion[]>;
  crearAccion(a: Accion): Promise<Accion>;
  /** Saves only if the action still has `version` (else ConflictoVersion); the stored one gets version + 1. */
  actualizarAccion(projectId: string, id: string, version: number, cambios: Partial<Accion>): Promise<Accion>;
  /** A point's new code, tower and floor (its floor was renamed); the old code goes to its history (bloque 9). Only if it still has `version`. */
  renombrarPunto(projectId: string, id: string, version: number, n: { codigo: string; torre: string; piso: string }, quien: string): Promise<Punto>;
  /** The plan in force moves to another floor name (the floor was renamed). Only if it still has `version`. */
  moverPlano(projectId: string, id: string, version: number, torre: string, piso: string, quien: string): Promise<PlanoPiso>;
  /** The plan in force stops being so, with the reason (the floor was removed; nothing is deleted). */
  anularPlano(projectId: string, id: string, version: number, motivo: string, quien: string): Promise<PlanoPiso>;
  /** The reference element in force of every floor (bloque 10). */
  listarReferenciasPisos(projectId: string): Promise<ReferenciaPiso[]>;
  /** Saves a floor's new reference; `anterior` (the one in force, if any) becomes inactive with `motivo` only if it still has its version (else ConflictoVersion). */
  guardarReferenciaPiso(r: ReferenciaPiso, anterior: { id: string; version: number } | null, motivo: string): Promise<ReferenciaPiso>;
  /** The reference in force moves to another floor name (renamed) or stops being in force (`motivo`, floor removed). Only if it still has `version`. */
  cambiarReferenciaPiso(projectId: string, id: string, version: number, cambio: { torre: string; piso: string } | { motivo: string }, quien: string): Promise<ReferenciaPiso>;
  /** The constructive units in force (bloque 12). */
  listarUnidades(projectId: string): Promise<UnidadConstructiva[]>;
  /** Saves a unit's new version (same `clave`); `anterior` (the one in force, if any) becomes inactive with `motivo` only if it still has its version (else ConflictoVersion). A name already used: Repetido. */
  guardarUnidad(u: UnidadConstructiva, anterior: { id: string; version: number } | null, motivo: string): Promise<UnidadConstructiva>;
  /** The unit in force stops being so, with the reason (its towers are then without a unit). Only if it still has `version`. */
  quitarUnidad(projectId: string, id: string, version: number, motivo: string, quien: string): Promise<UnidadConstructiva>;
  /** The towers in force: each tower code's name and unit (bloque 12). */
  listarTorres(projectId: string): Promise<TorreObra[]>;
  /** Saves a tower code's new name and unit; `anterior` (the one in force, if any) becomes inactive with `motivo` only if it still has its version (else ConflictoVersion). */
  guardarTorre(t: TorreObra, anterior: { id: string; version: number } | null, motivo: string): Promise<TorreObra>;
  /** The tower in force stops being so, with the reason (its code goes back to no name or unit). Only if it still has `version`. */
  quitarTorre(projectId: string, id: string, version: number, motivo: string, quien: string): Promise<TorreObra>;
  /** The model data of every element read from the viewer (bloque 15). */
  elementosModelo(projectId: string): Promise<ElementoModeloGuardado[]>;
  /** The model data of some elements (those never read are left out). */
  elementosModeloDe(projectId: string, refs: RefElemento[]): Promise<ElementoModeloGuardado[]>;
  /** Saves rows of model data: new elements are added, those read before take the new values (same id). */
  guardarElementosModelo(filas: ElementoModeloGuardado[]): Promise<void>;
  /** Some stored elements move to another floor (the reference floors changed); how many. */
  cambiarPisoElementosModelo(projectId: string, ids: string[], torre: string, piso: string): Promise<number>;
  /** The discipline in force of every model (bloque 15). */
  listarModelos(projectId: string): Promise<ModeloDisciplina[]>;
  /** Saves a model's discipline; `anterior` (the one in force, if any) becomes inactive with `motivo` only if it still has its version (else ConflictoVersion). */
  guardarModelo(m: ModeloDisciplina, anterior: { id: string; version: number } | null, motivo: string): Promise<ModeloDisciplina>;
  /** Removes every active element of a point (it was deactivated); how many. */
  soltarElementos(projectId: string, puntoId: string, quien: string, motivo: string): Promise<number>;
  /** Leaves this person's task for their 3D viewer panel (bloque 16): it replaces the one before. */
  guardarVista(projectId: string, userId: string, vista: VistaVisor, creado: string): Promise<void>;
  /** Takes this person's pending task once (the row stays, marked as taken at `ahora`); null: none pending. */
  tomarVista(projectId: string, userId: string, ahora: string): Promise<(VistaVisor & { creado: string }) | null>;
}

// -------------------------------------------------------------------- rows

type Fila = Record<string, unknown>;
const txt = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const nul = (v: unknown) => (v === null || v === undefined ? null : String(v));
const num = (v: unknown) => Number(v);
const numNul = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const CAMPOS_PUNTO: Record<keyof Punto, string> = {
  id: "id", projectId: "project_id", codigo: "codigo", torre: "torre", piso: "piso", unidad: "unidad", numero: "numero",
  espacio: "espacio", zona: "zona", referenciaFisica: "referencia_fisica", modelId: "model_id", versionId: "version_id",
  x: "x", y: "y", z: "z", alturaM: "altura_m", rumboGrados: "rumbo_grados", estado: "estado", motivo: "motivo",
  version: "version", creado: "creado", creadoPor: "creado_por", creadoPorNombre: "creado_por_nombre",
  actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
// The turn is written only by alinearCaptura (so creating a capture works before block 2 of the SQL is run).
const CAMPOS_CAPTURA: Record<Exclude<keyof Captura, "giroGrados" | "giroPor" | "giroEn" | "validadaEn" | "validadaPorNombre" | "validacionNota">, string> = {
  id: "id", projectId: "project_id", puntoId: "punto_id", tomadaEn: "tomada_en", observaciones: "observaciones",
  estado: "estado", motivo: "motivo", inspectorId: "inspector_id", inspectorNombre: "inspector_nombre",
  creado: "creado", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const CAMPOS_FOTO: Record<keyof Foto, string> = {
  id: "id", projectId: "project_id", capturaId: "captura_id", tipo: "tipo", nombreArchivo: "nombre_archivo",
  nombreOriginal: "nombre_original", tamano: "tamano", ancho: "ancho", alto: "alto", miniatura: "miniatura",
  rutaTemporal: "ruta_temporal", cdeCarpetaId: "cde_carpeta_id", cdeFileId: "cde_file_id", cdeVersionId: "cde_version_id",
  estado: "estado", error: "error", creado: "creado", actualizado: "actualizado",
};
function aFila<T extends object>(campos: Record<string, string>, o: Partial<T>): Fila {
  const f: Fila = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && campos[k]) f[campos[k]] = v;
  return f;
}

const dePunto = (f: Fila): Punto => ({
  id: txt(f.id), projectId: txt(f.project_id), codigo: txt(f.codigo), torre: txt(f.torre), piso: txt(f.piso), unidad: txt(f.unidad),
  numero: num(f.numero), espacio: txt(f.espacio), zona: txt(f.zona), referenciaFisica: txt(f.referencia_fisica),
  modelId: txt(f.model_id), versionId: nul(f.version_id), x: num(f.x), y: num(f.y), z: num(f.z), alturaM: num(f.altura_m),
  rumboGrados: numNul(f.rumbo_grados), estado: f.estado === "inactivo" ? "inactivo" : "activo", motivo: txt(f.motivo),
  version: num(f.version), creado: txt(f.creado), creadoPor: txt(f.creado_por), creadoPorNombre: txt(f.creado_por_nombre),
  actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});
const deCaptura = (f: Fila): Captura => ({
  id: txt(f.id), projectId: txt(f.project_id), puntoId: txt(f.punto_id), tomadaEn: txt(f.tomada_en), observaciones: txt(f.observaciones),
  estado: (["subiendo", "lista", "error", "anulada"].includes(txt(f.estado)) ? f.estado : "error") as Captura["estado"],
  motivo: txt(f.motivo), inspectorId: txt(f.inspector_id), inspectorNombre: txt(f.inspector_nombre),
  creado: txt(f.creado), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
  giroGrados: Number(f.giro_grados) || 0, giroPor: nul(f.giro_por), giroEn: nul(f.giro_en),
  // Bloque 17 (absent before it: not validated).
  validadaEn: nul(f.validada_en), validadaPorNombre: txt(f.validada_por_nombre), validacionNota: txt(f.validacion_nota),
});
const deFoto = (f: Fila): Foto => ({
  id: txt(f.id), projectId: txt(f.project_id), capturaId: txt(f.captura_id), tipo: f.tipo === "convencional" ? "convencional" : "360",
  nombreArchivo: txt(f.nombre_archivo), nombreOriginal: txt(f.nombre_original), tamano: num(f.tamano), ancho: numNul(f.ancho), alto: numNul(f.alto),
  miniatura: txt(f.miniatura), rutaTemporal: nul(f.ruta_temporal), cdeCarpetaId: nul(f.cde_carpeta_id), cdeFileId: nul(f.cde_file_id),
  cdeVersionId: nul(f.cde_version_id), estado: (["subiendo", "en_cde", "error"].includes(txt(f.estado)) ? f.estado : "error") as Foto["estado"],
  error: txt(f.error), creado: txt(f.creado), actualizado: txt(f.actualizado),
});
const deElemento = (f: Fila): ElementoPunto => ({
  id: txt(f.id), projectId: txt(f.project_id), puntoId: txt(f.punto_id), modelId: txt(f.model_id), guid: txt(f.ifc_guid),
  clase: txt(f.clase), nombre: txt(f.nombre), distanciaM: numNul(f.distancia_m), fuente: f.fuente === "manual" ? "manual" : "auto",
  creado: txt(f.creado), creadoPor: txt(f.creado_por), creadoPorNombre: txt(f.creado_por_nombre),
  quitadoEn: nul(f.quitado_en), quitadoPor: nul(f.quitado_por), quitadoMotivo: txt(f.quitado_motivo), quitadoAMano: f.quitado_a_mano === true,
});
const clave = (e: RefElemento) => `${e.modelId}|${e.guid}`;

const CAMPOS_ACCION: Record<keyof Accion, string> = {
  id: "id", projectId: "project_id", puntoId: "punto_id", capturaId: "captura_id", yaw: "yaw", pitch: "pitch", plantaX: "planta_x", plantaY: "planta_y", titulo: "titulo",
  descripcion: "descripcion", tipo: "tipo", vence: "vence", destinatarioId: "destinatario_id", destinatarioNombre: "destinatario_nombre",
  oficio: "oficio", prioridad: "prioridad", estado: "estado", anulada: "anulada", motivo: "motivo", version: "version", creado: "creado",
  creadoPor: "creado_por", creadoPorNombre: "creado_por_nombre", actualizado: "actualizado", actualizadoPor: "actualizado_por",
  actualizadoPorNombre: "actualizado_por_nombre",
};
const deAccion = (f: Fila): Accion => ({
  id: txt(f.id), projectId: txt(f.project_id), puntoId: txt(f.punto_id), capturaId: txt(f.captura_id), yaw: num(f.yaw), pitch: num(f.pitch),
  plantaX: numNul(f.planta_x), plantaY: numNul(f.planta_y),
  titulo: txt(f.titulo), descripcion: txt(f.descripcion), tipo: txt(f.tipo) as Accion["tipo"], vence: f.vence ? txt(f.vence).slice(0, 10) : null,
  destinatarioId: nul(f.destinatario_id), destinatarioNombre: txt(f.destinatario_nombre), oficio: txt(f.oficio) as Accion["oficio"],
  prioridad: txt(f.prioridad) as Accion["prioridad"], estado: txt(f.estado) as Accion["estado"], anulada: f.anulada === true, motivo: txt(f.motivo),
  version: num(f.version), creado: txt(f.creado), creadoPor: txt(f.creado_por), creadoPorNombre: txt(f.creado_por_nombre),
  actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por), actualizadoPorNombre: txt(f.actualizado_por_nombre),
});

const CAMPOS_PLANO: Record<keyof PlanoPiso, string> = {
  id: "id", projectId: "project_id", torre: "torre", piso: "piso", origen: "origen", nombreOriginal: "nombre_original", ruta: "ruta",
  ancho: "ancho", alto: "alto", tamano: "tamano", calibracion: "calibracion", activo: "activo", motivo: "motivo", version: "version",
  creado: "creado", creadoPor: "creado_por", creadoPorNombre: "creado_por_nombre", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const dePlano = (f: Fila): PlanoPiso => ({
  id: txt(f.id), projectId: txt(f.project_id), torre: txt(f.torre), piso: txt(f.piso), origen: f.origen === "visor" ? "visor" : "archivo",
  nombreOriginal: txt(f.nombre_original), ruta: txt(f.ruta), ancho: num(f.ancho), alto: num(f.alto), tamano: num(f.tamano),
  calibracion: leerCalibracion(f.calibracion), activo: f.activo === true, motivo: txt(f.motivo), version: num(f.version),
  creado: txt(f.creado), creadoPor: txt(f.creado_por), creadoPorNombre: txt(f.creado_por_nombre), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});

const CAMPOS_REF_PISO: Record<keyof ReferenciaPiso, string> = {
  id: "id", projectId: "project_id", torre: "torre", piso: "piso", refs: "refs", nombre: "nombre", caja: "caja", activo: "activo", motivo: "motivo",
  version: "version", creado: "creado", creadoPor: "creado_por", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const deRefPiso = (f: Fila): ReferenciaPiso => {
  const c = (f.caja ?? {}) as { min?: number[]; max?: number[] };
  const v3 = (p: unknown) => (Array.isArray(p) && p.length === 3 ? (p.map((n) => Number(n) || 0) as [number, number, number]) : ([0, 0, 0] as [number, number, number]));
  return {
    id: txt(f.id), projectId: txt(f.project_id), torre: txt(f.torre), piso: txt(f.piso),
    refs: Array.isArray(f.refs) ? (f.refs as { modelId?: unknown; guid?: unknown }[]).map((r) => ({ modelId: String(r?.modelId ?? ""), guid: String(r?.guid ?? "") })) : [],
    nombre: txt(f.nombre), caja: { min: v3(c.min), max: v3(c.max) }, activo: f.activo === true, motivo: txt(f.motivo), version: num(f.version),
    creado: txt(f.creado), creadoPor: txt(f.creado_por), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
  };
};

const CAMPOS_UNIDAD: Record<keyof UnidadConstructiva, string> = {
  id: "id", projectId: "project_id", clave: "clave", tipo: "tipo", nombre: "nombre", sigla: "sigla", orden: "orden", activo: "activo", motivo: "motivo",
  version: "version", creado: "creado", creadoPor: "creado_por", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const deUnidad = (f: Fila): UnidadConstructiva => ({
  id: txt(f.id), projectId: txt(f.project_id), clave: txt(f.clave),
  tipo: (TIPOS_UNIDAD as readonly string[]).includes(txt(f.tipo)) ? (txt(f.tipo) as TipoUnidad) : "otro",
  nombre: txt(f.nombre), sigla: txt(f.sigla), orden: num(f.orden), activo: f.activo === true, motivo: txt(f.motivo), version: num(f.version),
  creado: txt(f.creado), creadoPor: txt(f.creado_por), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});
const CAMPOS_TORRE: Record<keyof TorreObra, string> = {
  id: "id", projectId: "project_id", torre: "torre", nombre: "nombre", unidad: "unidad", activo: "activo", motivo: "motivo",
  version: "version", creado: "creado", creadoPor: "creado_por", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const CAMPOS_ELEMENTO_MODELO: Record<keyof ElementoModeloGuardado, string> = {
  id: "id", projectId: "project_id", modelId: "model_id", guid: "ifc_guid", modelo: "modelo", clase: "clase", nombre: "nombre", tipo: "tipo",
  caja: "caja", torre: "torre", piso: "piso", leido: "leido", leidoPor: "leido_por", creado: "creado", creadoPor: "creado_por",
};
const deElementoModelo = (f: Fila): ElementoModeloGuardado => ({
  id: txt(f.id), projectId: txt(f.project_id), modelId: txt(f.model_id), guid: txt(f.ifc_guid), modelo: txt(f.modelo), clase: txt(f.clase),
  nombre: txt(f.nombre), tipo: txt(f.tipo), caja: cajaValida(f.caja) ? f.caja : null, torre: txt(f.torre), piso: txt(f.piso),
  leido: txt(f.leido), leidoPor: txt(f.leido_por), creado: txt(f.creado), creadoPor: txt(f.creado_por),
});
const CAMPOS_MODELO: Record<keyof ModeloDisciplina, string> = {
  id: "id", projectId: "project_id", modelId: "model_id", nombre: "nombre", disciplina: "disciplina", activo: "activo", motivo: "motivo",
  version: "version", creado: "creado", creadoPor: "creado_por", actualizado: "actualizado", actualizadoPor: "actualizado_por",
};
const deModelo = (f: Fila): ModeloDisciplina => ({
  id: txt(f.id), projectId: txt(f.project_id), modelId: txt(f.model_id), nombre: txt(f.nombre), disciplina: txt(f.disciplina) as ModeloDisciplina["disciplina"],
  activo: f.activo === true, motivo: txt(f.motivo), version: num(f.version),
  creado: txt(f.creado), creadoPor: txt(f.creado_por), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});
const deTorre = (f: Fila): TorreObra => ({
  id: txt(f.id), projectId: txt(f.project_id), torre: txt(f.torre), nombre: txt(f.nombre), unidad: nul(f.unidad),
  activo: f.activo === true, motivo: txt(f.motivo), version: num(f.version),
  creado: txt(f.creado), creadoPor: txt(f.creado_por), actualizado: txt(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});

const CAMPOS_ANALISIS: Record<keyof Analisis, string> = {
  id: "id", projectId: "project_id", puntoId: "punto_id", capturaId: "captura_id", modelo: "modelo", versionInstrucciones: "version_instrucciones",
  estado: "estado", detalle: "detalle", elementos: "elementos", vistas: "vistas", tokensEntrada: "tokens_entrada", tokensSalida: "tokens_salida",
  tokensCacheEscritura: "tokens_cache_escritura", tokensCacheLectura: "tokens_cache_lectura", costoUsd: "costo_usd", trm: "trm", costoCop: "costo_cop",
  respuesta: "respuesta", creado: "creado", creadoPor: "creado_por", creadoPorNombre: "creado_por_nombre",
  capturaAnteriorId: "captura_anterior_id", vistasAnteriores: "vistas_anteriores",
};
const CAMPOS_RESULTADO: Record<keyof ResultadoIA, string> = {
  id: "id", projectId: "project_id", analisisId: "analisis_id", capturaId: "captura_id", puntoId: "punto_id", modelId: "model_id", guid: "ifc_guid",
  numero: "numero", clase: "clase", nombre: "nombre", estadoIa: "estado_ia", estadoPropuesto: "estado_propuesto", regla: "regla", motivo: "motivo",
  confianza: "confianza", visibilidad: "visibilidad", fraccionVisible: "fraccion_visible", vista: "vista", evidencia: "evidencia", defecto: "defecto",
  decision: "decision", estadoFinal: "estado_final", decididoPor: "decidido_por", decididoPorNombre: "decidido_por_nombre", decididoEn: "decidido_en", nota: "nota",
  cambio: "cambio", porcentajeFinal: "porcentaje_final",
};
const deAnalisis = (f: Fila): Analisis => ({
  id: txt(f.id), projectId: txt(f.project_id), puntoId: txt(f.punto_id), capturaId: txt(f.captura_id), modelo: txt(f.modelo),
  versionInstrucciones: txt(f.version_instrucciones), estado: f.estado === "error" || f.estado === "rechazado" ? f.estado : "ok", detalle: txt(f.detalle),
  elementos: num(f.elementos) || 0, vistas: num(f.vistas) || 0, tokensEntrada: num(f.tokens_entrada) || 0, tokensSalida: num(f.tokens_salida) || 0,
  tokensCacheEscritura: num(f.tokens_cache_escritura) || 0, tokensCacheLectura: num(f.tokens_cache_lectura) || 0, costoUsd: num(f.costo_usd) || 0,
  trm: num(f.trm) || 0, costoCop: num(f.costo_cop) || 0, respuesta: f.respuesta ?? null, creado: txt(f.creado), creadoPor: txt(f.creado_por),
  creadoPorNombre: txt(f.creado_por_nombre), capturaAnteriorId: nul(f.captura_anterior_id), vistasAnteriores: num(f.vistas_anteriores) || 0,
});
const deResultado = (f: Fila): ResultadoIA => ({
  id: txt(f.id), projectId: txt(f.project_id), analisisId: txt(f.analisis_id), capturaId: txt(f.captura_id), puntoId: txt(f.punto_id),
  modelId: txt(f.model_id), guid: txt(f.ifc_guid), numero: num(f.numero), clase: txt(f.clase), nombre: txt(f.nombre),
  estadoIa: (nul(f.estado_ia) as ResultadoIA["estadoIa"]) ?? null, estadoPropuesto: txt(f.estado_propuesto) as Estado, regla: txt(f.regla), motivo: txt(f.motivo),
  confianza: numNul(f.confianza), visibilidad: txt(f.visibilidad), fraccionVisible: numNul(f.fraccion_visible), vista: numNul(f.vista),
  evidencia: txt(f.evidencia), defecto: txt(f.defecto), decision: f.decision === "aceptado" || f.decision === "corregido" ? f.decision : null,
  estadoFinal: (nul(f.estado_final) as Estado | null) ?? null, decididoPor: nul(f.decidido_por), decididoPorNombre: txt(f.decidido_por_nombre),
  decididoEn: nul(f.decidido_en), nota: txt(f.nota), cambio: esCambio(f.cambio) ? f.cambio : null, porcentajeFinal: numNul(f.porcentaje_final),
});
const deVigente = (f: Fila): EstadoVigente => ({
  modelId: txt(f.model_id), guid: txt(f.ifc_guid), estado: txt(f.estado) as Estado, porcentaje: numNul(f.porcentaje),
  fuente: f.fuente === "ia_aceptada" || f.fuente === "ia_corregida" ? f.fuente : "manual", puntoId: nul(f.punto_id), capturaId: nul(f.captura_id),
  validadoEn: txt(f.validado_en), validadoPorNombre: txt(f.validado_por_nombre),
});
const deValidado = (f: Fila): EstadoValidado => ({ ...deVigente(f), nota: txt(f.nota), resultadoId: nul(f.resultado_id) });
// Every column (works before and after block 5 of the SQL; the raw answer is dropped by the service).
const COLUMNAS_ANALISIS = "*";

const deConfig = (f: Fila): ConfigI360 => ({
  codigoProyecto: nul(f.codigo_proyecto), carpetaNombre: txt(f.carpeta_nombre) || CARPETA_INICIAL,
  editores: Array.isArray(f.editores) ? (f.editores as unknown[]).map(String) : [],
  inspectores: Array.isArray(f.inspectores) ? (f.inspectores as unknown[]).map(String) : [], version: num(f.version),
  actualizado: nul(f.actualizado), actualizadoPor: nul(f.actualizado_por),
});

// -------------------------------------------------------------------- Supabase

function claveServidor(): { url: string; headers: Record<string, string> } | null {
  const rawUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!rawUrl || !key) return null;
  const headers: Record<string, string> = { apikey: key };
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;
  return { url: rawUrl.replace(/\/+$/, ""), headers };
}

const ruta = (r: string) => r.split("/").map(encodeURIComponent).join("/");

function almacenSupabase(): ArchivosI360 | null {
  const clave = claveServidor();
  if (!clave) return null;
  const base = `${clave.url}/storage/v1`;
  async function call(path: string, init: RequestInit, segundos = 20): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...clave!.headers, ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(segundos * 1000),
      cache: "no-store",
    });
    if (res.ok || res.status === 404 || res.status === 400) return res;
    const body = await res.text().catch(() => "");
    if (/bucket not found/i.test(body)) throw new StoreError(`Falta el bucket "${BUCKET}" en Supabase Storage: ejecuta de nuevo supabase/inspeccion-360.sql.`);
    throw new StoreError(`Supabase Storage respondió ${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`);
  }
  return {
    disponible: true,
    async firmarSubida(r) {
      const res = await call(`/object/upload/sign/${BUCKET}/${ruta(r)}`, { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
      const datos = (await res.json().catch(() => ({}))) as { url?: string; message?: string };
      if (!res.ok || !datos.url) throw new StoreError(`Supabase Storage no entregó el enlace de subida${datos.message ? `: ${datos.message}` : ""}.`);
      return `${base}${datos.url}`;
    },
    async leer(r) {
      // A photo can weigh 60 MB: give it time.
      const res = await call(`/object/authenticated/${BUCKET}/${ruta(r)}`, { method: "GET" }, 120);
      if (!res.ok) return null;
      return new Uint8Array(await res.arrayBuffer());
    },
    async guardar(r, datos) {
      const res = await call(`/object/${BUCKET}/${ruta(r)}`, { method: "POST", body: datos as BodyInit, headers: { "Content-Type": "image/jpeg", "x-upsert": "true" } });
      if (!res.ok) throw new StoreError(`Supabase Storage no guardó ${r} (${res.status}).`);
    },
    async borrar(rutas) {
      if (rutas.length) await call(`/object/${BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: rutas }), headers: { "Content-Type": "application/json" } });
    },
  };
}

function supabaseStore(): I360Store | null {
  const db = clienteSupabase((status, body, detail) => {
    if (detail.code === "23505") return new Repetido(detail.message ?? "Repetido");
    // The SQL functions refuse with "i360:<reason>".
    const motivo = /i360:([a-z-]+)/.exec(detail.message ?? body)?.[1];
    if (motivo === "punto-inactivo") return new PuntoInactivo();
    if (motivo === "no-existe") return new StoreError("No se encontró el punto.", 404);
    if (motivo === "foto-sin-validar") return new StoreError("La foto no está validada: el inspector debe validarla primero.", 409);
    if (motivo === "foto-ya-validada") return new StoreError("Esa foto ya está validada.", 409);
    return faltaTabla(body) || /PGRST204|42703/.test(body) ? new StoreError(SETUP_HINT) : null;
  });
  const archivos = almacenSupabase();
  if (!db || !archivos) return null;
  const { json, all } = db;
  const ret = { Prefer: "return=representation" };
  /** A row in force stops being so, with the reason, only if it still has its version (a unit or tower replaced by a new one). */
  const retirar = async (tabla: string, projectId: string, anterior: { id: string; version: number }, motivo: string, quien: string) => {
    const filas = await json<Fila[]>(`/${tabla}?project_id=${eq(projectId)}&id=${eq(anterior.id)}&activo=is.true&version=eq.${anterior.version}`, {
      method: "PATCH",
      headers: ret,
      body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), version: anterior.version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
    });
    if (!filas[0]) throw new ConflictoVersion();
  };
  const primera = <T>(filas: Fila[], de: (f: Fila) => T, que: string): T => {
    if (!filas[0]) throw new StoreError(`No se encontró ${que}.`, 404);
    return de(filas[0]);
  };
  const enLista = (ids: string[]) => `in.(${ids.map((i) => encodeURIComponent(i)).join(",")})`;
  return {
    archivos,
    async getConfig(projectId) {
      const filas = await json<Fila[]>(`/i360_config?project_id=${eq(projectId)}&select=*`);
      return filas[0] ? deConfig(filas[0]) : null;
    },
    async saveConfig(projectId, c, version, quien) {
      const fila = { codigo_proyecto: c.codigoProyecto, carpeta_nombre: c.carpetaNombre, editores: c.editores, inspectores: c.inspectores, version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien };
      if (version === 0) {
        try {
          return primera(await json<Fila[]>(`/i360_config`, { method: "POST", headers: ret, body: JSON.stringify({ project_id: projectId, ...fila }) }), deConfig, "la configuración");
        } catch (e) {
          if (e instanceof Repetido) throw new ConflictoVersion();
          throw e;
        }
      }
      const filas = await json<Fila[]>(`/i360_config?project_id=${eq(projectId)}&version=eq.${version}`, { method: "PATCH", headers: ret, body: JSON.stringify(fila) });
      if (!filas[0]) throw new ConflictoVersion();
      return deConfig(filas[0]);
    },
    async listarPuntos(projectId) {
      return (await all<Fila>(`/i360_puntos?project_id=${eq(projectId)}&select=*&order=torre,piso,unidad,numero`)).map(dePunto);
    },
    async obtenerPunto(projectId, id) {
      const filas = await json<Fila[]>(`/i360_puntos?project_id=${eq(projectId)}&id=${eq(id)}&select=*`);
      return filas[0] ? dePunto(filas[0]) : null;
    },
    async crearPunto(p) {
      return primera(await json<Fila[]>(`/i360_puntos`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_PUNTO, p)) }), dePunto, "el punto");
    },
    async actualizarPunto(projectId, id, version, cambios) {
      const { id: _i, projectId: _p, codigo: _c, version: _v, ...resto } = cambios;
      const cuerpo = { ...aFila(CAMPOS_PUNTO, resto), version: version + 1, actualizado: new Date().toISOString() };
      const filas = await json<Fila[]>(`/i360_puntos?project_id=${eq(projectId)}&id=${eq(id)}&version=eq.${version}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) });
      if (!filas[0]) throw new ConflictoVersion();
      return dePunto(filas[0]);
    },
    async listarCapturas(projectId, puntoId) {
      const filtro = puntoId ? `&punto_id=${eq(puntoId)}` : "";
      return (await all<Fila>(`/i360_capturas?project_id=${eq(projectId)}${filtro}&select=*&order=tomada_en.desc`)).map(deCaptura);
    },
    async obtenerCaptura(projectId, id) {
      const filas = await json<Fila[]>(`/i360_capturas?project_id=${eq(projectId)}&id=${eq(id)}&select=*`);
      return filas[0] ? deCaptura(filas[0]) : null;
    },
    async crearCaptura(c) {
      return primera(await json<Fila[]>(`/i360_capturas`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_CAPTURA, c)) }), deCaptura, "la captura");
    },
    async actualizarCaptura(projectId, id, cambios) {
      const { id: _i, projectId: _p, ...resto } = cambios;
      const cuerpo = { ...aFila(CAMPOS_CAPTURA, resto), actualizado: new Date().toISOString() };
      return primera(await json<Fila[]>(`/i360_capturas?project_id=${eq(projectId)}&id=${eq(id)}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) }), deCaptura, "la captura");
    },
    async validarCaptura(projectId, id, quien, nota) {
      const ahora = new Date().toISOString();
      const cuerpo = { validada_en: ahora, validada_por: quien.id, validada_por_nombre: quien.nombre, validacion_nota: nota, actualizado: ahora, actualizado_por: quien.nombre || quien.id };
      // Only a ready photo not yet validated (two inspectors at once: the second gets null).
      const filas = await json<Fila[]>(`/i360_capturas?project_id=${eq(projectId)}&id=${eq(id)}&estado=eq.lista&validada_en=is.null`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) });
      return filas[0] ? deCaptura(filas[0]) : null;
    },
    async capturasDeResultados(projectId, ids) {
      if (!ids.length) return new Map();
      const filas = await all<Fila>(`/i360_resultados_ia?project_id=${eq(projectId)}&id=${enLista(ids)}&select=id,captura_id`);
      return new Map(filas.map((f) => [txt(f.id), txt(f.captura_id)]));
    },
    async alinearCaptura(projectId, id, anterior, giro, quien) {
      const ahora = new Date().toISOString();
      const cuerpo = { giro_grados: giro, giro_por: quien, giro_en: ahora, actualizado: ahora, actualizado_por: quien };
      const filas = await json<Fila[]>(`/i360_capturas?project_id=${eq(projectId)}&id=${eq(id)}&giro_grados=eq.${anterior}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) });
      if (filas[0]) return deCaptura(filas[0]);
      const existe = await json<Fila[]>(`/i360_capturas?project_id=${eq(projectId)}&id=${eq(id)}&select=id`);
      if (!existe[0]) throw new StoreError("No se encontró la captura.", 404);
      throw new ConflictoVersion();
    },
    async fotosDe(projectId, capturaIds) {
      const salida: Foto[] = [];
      for (let i = 0; i < capturaIds.length; i += 100) {
        const lote = capturaIds.slice(i, i + 100);
        salida.push(...(await all<Fila>(`/i360_fotos?project_id=${eq(projectId)}&captura_id=${enLista(lote)}&select=*`)).map(deFoto));
      }
      return salida;
    },
    async obtenerFoto(projectId, id) {
      const filas = await json<Fila[]>(`/i360_fotos?project_id=${eq(projectId)}&id=${eq(id)}&select=*`);
      return filas[0] ? deFoto(filas[0]) : null;
    },
    async crearFoto(f) {
      return primera(await json<Fila[]>(`/i360_fotos`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_FOTO, f)) }), deFoto, "la foto");
    },
    async actualizarFoto(projectId, id, cambios) {
      const { id: _i, projectId: _p, ...resto } = cambios;
      const cuerpo = { ...aFila(CAMPOS_FOTO, resto), actualizado: new Date().toISOString() };
      return primera(await json<Fila[]>(`/i360_fotos?project_id=${eq(projectId)}&id=${eq(id)}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) }), deFoto, "la foto");
    },
    async elementosDePunto(projectId, puntoId) {
      const filas = (await all<Fila>(`/i360_punto_elementos?project_id=${eq(projectId)}&punto_id=${eq(puntoId)}&or=(quitado_en.is.null,quitado_a_mano.is.true)&select=*&order=creado`)).map(deElemento);
      return separar(filas);
    },
    async elementosDelProyecto(projectId) {
      const filas = await all<Fila>(`/i360_punto_elementos?project_id=${eq(projectId)}&quitado_en=is.null&select=punto_id,model_id,ifc_guid&order=punto_id,id`);
      return filas.map((f) => ({ puntoId: txt(f.punto_id), modelId: txt(f.model_id), guid: txt(f.ifc_guid) }));
    },
    async buscarElementos(projectId, refs) {
      const pedidos = new Set(refs.map(clave));
      const guids = [...new Set(refs.map((r) => r.guid))];
      const salida: ElementoPunto[] = [];
      for (let i = 0; i < guids.length; i += 150) {
        const filas = await all<Fila>(`/i360_punto_elementos?project_id=${eq(projectId)}&quitado_en=is.null&ifc_guid=${enLista(guids.slice(i, i + 150))}&select=*`);
        salida.push(...filas.map(deElemento).filter((e) => pedidos.has(clave(e))));
      }
      return salida;
    },
    async asociarElementos(projectId, puntoId, cambios, motivo, aMano, quien) {
      const r = await json<Partial<ResultadoAsociacion>>(`/rpc/i360_asociar_elementos`, {
        method: "POST",
        body: JSON.stringify({
          p_project_id: projectId, p_punto_id: puntoId, p_agregar: cambios.agregar, p_quitar: cambios.quitar, p_mover: cambios.mover,
          p_motivo: motivo, p_a_mano: aMano, p_quien: quien.id, p_quien_nombre: quien.nombre,
        }),
      });
      return { agregados: Number(r?.agregados) || 0, movidos: Number(r?.movidos) || 0, quitados: Number(r?.quitados) || 0, conflictos: Array.isArray(r?.conflictos) ? r.conflictos : [] };
    },
    async crearAnalisis(a, resultados) {
      await json<Fila[]>(`/i360_analisis`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_ANALISIS, a)) });
      if (resultados.length) await json<Fila[]>(`/i360_resultados_ia`, { method: "POST", headers: ret, body: JSON.stringify(resultados.map((r) => aFila(CAMPOS_RESULTADO, r))) });
    },
    async analisisDeCaptura(projectId, capturaId) {
      const [analisis, resultados] = await Promise.all([
        all<Fila>(`/i360_analisis?project_id=${eq(projectId)}&captura_id=${eq(capturaId)}&select=${COLUMNAS_ANALISIS}&order=creado.desc`),
        all<Fila>(`/i360_resultados_ia?project_id=${eq(projectId)}&captura_id=${eq(capturaId)}&select=*&order=numero`),
      ]);
      return { analisis: analisis.map(deAnalisis), resultados: resultados.map(deResultado) };
    },
    async obtenerAnalisis(projectId, id) {
      const filas = await json<Fila[]>(`/i360_analisis?project_id=${eq(projectId)}&id=${eq(id)}&select=${COLUMNAS_ANALISIS}`);
      return filas[0] ? deAnalisis(filas[0]) : null;
    },
    async gastoIA(projectId, desde) {
      const filas = await all<Fila>(`/i360_analisis?project_id=${eq(projectId)}&creado=gte.${encodeURIComponent(desde)}&select=costo_cop`);
      return filas.reduce((s, f) => s + (Number(f.costo_cop) || 0), 0);
    },
    async validarResultados(projectId, decisiones, quien) {
      const r = await json<{ validados?: number; omitidos?: number; porcentaje?: boolean; sin_foto?: number; foto_validada?: boolean }>(`/rpc/i360_validar_resultados`, {
        method: "POST",
        body: JSON.stringify({ p_project_id: projectId, p_decisiones: decisiones, p_quien: quien.id, p_quien_nombre: quien.nombre }),
      });
      // The function of bloque 14 answers "porcentaje": an older one saves the states but not a typed %.
      const sinPorcentaje = r?.porcentaje !== true && decisiones.some((d) => d.estado === "en_ejecucion" && d.porcentaje !== null);
      const sinFoto = Number(r?.sin_foto) || 0;
      return { validados: Number(r?.validados) || 0, omitidos: Number(r?.omitidos) || 0, ...(sinPorcentaje ? { sinPorcentaje } : {}), ...(sinFoto ? { sinFoto } : {}) };
    },
    async registrarEstado(projectId, e, quien) {
      const [fila] = await json<Fila[]>(`/i360_estados`, {
        method: "POST",
        headers: ret,
        body: JSON.stringify({
          id: randomUUID(), project_id: projectId, model_id: e.modelId, ifc_guid: e.guid, estado: e.estado, porcentaje: e.porcentaje,
          punto_id: e.puntoId, captura_id: e.capturaId, resultado_id: null, fuente: "manual", nota: e.nota, validado_por: quien.id, validado_por_nombre: quien.nombre,
        }),
      });
      return deVigente(fila);
    },
    async estadosVigentes(projectId) {
      // Every column: works before and after bloque 14 (the %).
      return (await all<Fila>(`/i360_estados_vigentes?project_id=${eq(projectId)}&select=*`)).map(deVigente);
    },
    async resultadosDeElemento(projectId, r) {
      return (await all<Fila>(`/i360_resultados_ia?project_id=${eq(projectId)}&model_id=${eq(r.modelId)}&ifc_guid=${eq(r.guid)}&select=*`)).map(deResultado);
    },
    async historialEstados(projectId, r) {
      return (await all<Fila>(`/i360_estados?project_id=${eq(projectId)}&model_id=${eq(r.modelId)}&ifc_guid=${eq(r.guid)}&select=*&order=validado_en.desc`)).map(deValidado);
    },
    async estadosValidados(projectId) {
      return (await all<Fila>(`/i360_estados?project_id=${eq(projectId)}&select=*&order=validado_en,id`)).map(deValidado);
    },
    async elementosActivos(projectId) {
      return (await all<Fila>(`/i360_punto_elementos?project_id=${eq(projectId)}&quitado_en=is.null&select=*&order=punto_id,id`)).map(deElemento);
    },
    async listarAcciones(projectId, puntoId) {
      return (await all<Fila>(`/i360_acciones?project_id=${eq(projectId)}&punto_id=${eq(puntoId)}&select=*&order=creado,id`)).map(deAccion);
    },
    async listarAccionesProyecto(projectId) {
      return (await all<Fila>(`/i360_acciones?project_id=${eq(projectId)}&select=*&order=creado,id`)).map(deAccion);
    },
    async obtenerAccion(projectId, id) {
      const filas = await json<Fila[]>(`/i360_acciones?project_id=${eq(projectId)}&id=${eq(id)}&select=*`);
      return filas[0] ? deAccion(filas[0]) : null;
    },
    async crearAccion(a) {
      // Without a spot on the map the columns of bloque 8 are left out (it works before that block is run).
      const { plantaX, plantaY, ...resto } = a;
      const fila = aFila(CAMPOS_ACCION, plantaX === null || plantaY === null ? resto : a);
      return primera(await json<Fila[]>(`/i360_acciones`, { method: "POST", headers: ret, body: JSON.stringify(fila) }), deAccion, "la acción");
    },
    async actualizarAccion(projectId, id, version, cambios) {
      const { id: _i, projectId: _p, puntoId: _pu, capturaId: _c, version: _v, creado: _cr, creadoPor: _cp, creadoPorNombre: _cn, ...resto } = cambios;
      const cuerpo = { ...aFila(CAMPOS_ACCION, resto), version: version + 1, actualizado: new Date().toISOString() };
      const filas = await json<Fila[]>(`/i360_acciones?project_id=${eq(projectId)}&id=${eq(id)}&version=eq.${version}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) });
      if (!filas[0]) throw new ConflictoVersion();
      return deAccion(filas[0]);
    },
    async planoActivo(projectId, torre, piso) {
      const filas = await json<Fila[]>(`/i360_planos?project_id=${eq(projectId)}&torre=${eq(torre)}&piso=${eq(piso)}&activo=is.true&select=*`);
      return filas[0] ? dePlano(filas[0]) : null;
    },
    async listarPlanos(projectId) {
      return (await all<Fila>(`/i360_planos?project_id=${eq(projectId)}&activo=is.true&select=*&order=torre,piso`)).map(dePlano);
    },
    async obtenerPlano(projectId, id) {
      const filas = await json<Fila[]>(`/i360_planos?project_id=${eq(projectId)}&id=${eq(id)}&select=*`);
      return filas[0] ? dePlano(filas[0]) : null;
    },
    async crearPlano(p, motivo) {
      const t = new Date().toISOString();
      await json<Fila[]>(`/i360_planos?project_id=${eq(p.projectId)}&torre=${eq(p.torre)}&piso=${eq(p.piso)}&activo=is.true`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), actualizado: t, actualizado_por: p.creadoPor }),
      });
      return primera(await json<Fila[]>(`/i360_planos`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_PLANO, p)) }), dePlano, "el plano");
    },
    async renombrarPunto(projectId, id, version, n, quien) {
      const actual = await json<Fila[]>(`/i360_puntos?project_id=${eq(projectId)}&id=${eq(id)}&select=codigo,codigos_anteriores`);
      if (!actual[0]) throw new ConflictoVersion();
      const previos = Array.isArray(actual[0].codigos_anteriores) ? (actual[0].codigos_anteriores as unknown[]).filter((c): c is string => typeof c === "string") : [];
      const cuerpo = {
        codigo: n.codigo,
        torre: n.torre,
        piso: n.piso,
        codigos_anteriores: [...previos, txt(actual[0].codigo)],
        version: version + 1,
        actualizado: new Date().toISOString(),
        actualizado_por: quien,
      };
      const filas = await json<Fila[]>(`/i360_puntos?project_id=${eq(projectId)}&id=${eq(id)}&version=eq.${version}`, { method: "PATCH", headers: ret, body: JSON.stringify(cuerpo) });
      if (!filas[0]) throw new ConflictoVersion();
      return dePunto(filas[0]);
    },
    async moverPlano(projectId, id, version, torre, piso, quien) {
      const filas = await json<Fila[]>(`/i360_planos?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ torre, piso, version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return dePlano(filas[0]);
    },
    async anularPlano(projectId, id, version, motivo, quien) {
      const filas = await json<Fila[]>(`/i360_planos?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return dePlano(filas[0]);
    },
    async calibrarPlano(projectId, id, version, calibracion, quien) {
      const filas = await json<Fila[]>(`/i360_planos?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ calibracion, version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return dePlano(filas[0]);
    },
    async listarReferenciasPisos(projectId) {
      return (await all<Fila>(`/i360_pisos?project_id=${eq(projectId)}&activo=is.true&select=*&order=torre,piso`)).map(deRefPiso);
    },
    async guardarReferenciaPiso(r, anterior, motivo) {
      if (anterior) {
        const t = new Date().toISOString();
        const filas = await json<Fila[]>(`/i360_pisos?project_id=${eq(r.projectId)}&id=${eq(anterior.id)}&activo=is.true&version=eq.${anterior.version}`, {
          method: "PATCH",
          headers: ret,
          body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), version: anterior.version + 1, actualizado: t, actualizado_por: r.creadoPor }),
        });
        if (!filas[0]) throw new ConflictoVersion();
      }
      return primera(await json<Fila[]>(`/i360_pisos`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_REF_PISO, r)) }), deRefPiso, "el elemento del piso");
    },
    async cambiarReferenciaPiso(projectId, id, version, cambio, quien) {
      const datos = "motivo" in cambio ? { activo: false, motivo: cambio.motivo.slice(0, 300) } : { torre: cambio.torre, piso: cambio.piso };
      const filas = await json<Fila[]>(`/i360_pisos?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ ...datos, version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return deRefPiso(filas[0]);
    },
    async elementosModelo(projectId) {
      return (await all<Fila>(`/i360_elementos_modelo?project_id=${eq(projectId)}&select=*&order=model_id,ifc_guid`)).map(deElementoModelo);
    },
    async elementosModeloDe(projectId, refs) {
      const quiero = new Set(refs.map((r) => `${r.modelId}|${r.guid}`));
      const guids = [...new Set(refs.map((r) => r.guid))];
      const salida: ElementoModeloGuardado[] = [];
      for (let i = 0; i < guids.length; i += 100) {
        const lista = `in.(${guids.slice(i, i + 100).map((g) => encodeURIComponent(`"${g}"`)).join(",")})`;
        const filas = await json<Fila[]>(`/i360_elementos_modelo?project_id=${eq(projectId)}&ifc_guid=${lista}&select=*`);
        salida.push(...filas.map(deElementoModelo).filter((e) => quiero.has(`${e.modelId}|${e.guid}`)));
      }
      return salida;
    },
    async guardarElementosModelo(filas) {
      for (let i = 0; i < filas.length; i += 500) {
        await db.call(`/i360_elementos_modelo?on_conflict=project_id,model_id,ifc_guid`, {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(filas.slice(i, i + 500).map((f) => aFila(CAMPOS_ELEMENTO_MODELO, f))),
        });
      }
    },
    async guardarVista(projectId, userId, vista, creado) {
      await db.call(`/i360_vistas?on_conflict=project_id,user_id`, {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({ project_id: projectId, user_id: userId, titulo: vista.titulo, elementos: vista.elementos, creado, tomada: null }),
      });
    },
    async tomarVista(projectId, userId, ahora) {
      // Only while pending: a second panel (or a reload) finds nothing.
      const filas = await json<{ titulo: string; elementos: unknown; creado: string }[]>(`/i360_vistas?project_id=${eq(projectId)}&user_id=${eq(userId)}&tomada=is.null`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ tomada: ahora }),
      });
      const r = filas[0];
      return r ? { titulo: r.titulo, elementos: Array.isArray(r.elementos) ? (r.elementos as RefElemento[]) : [], creado: r.creado } : null;
    },
    async cambiarPisoElementosModelo(projectId, ids, torre, piso) {
      for (let i = 0; i < ids.length; i += 100) {
        await db.call(`/i360_elementos_modelo?project_id=${eq(projectId)}&id=${enLista(ids.slice(i, i + 100))}`, {
          method: "PATCH",
          headers: { Prefer: "return=minimal" },
          body: JSON.stringify({ torre, piso }),
        });
      }
      return ids.length;
    },
    async listarModelos(projectId) {
      return (await all<Fila>(`/i360_modelos?project_id=${eq(projectId)}&activo=is.true&select=*&order=nombre,model_id`)).map(deModelo);
    },
    async guardarModelo(m, anterior, motivo) {
      if (anterior) await retirar("i360_modelos", m.projectId, anterior, motivo, m.creadoPor);
      return primera(await json<Fila[]>(`/i360_modelos`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_MODELO, m)) }), deModelo, "el modelo");
    },
    async listarUnidades(projectId) {
      return (await all<Fila>(`/i360_unidades_obra?project_id=${eq(projectId)}&activo=is.true&select=*&order=orden,nombre`)).map(deUnidad);
    },
    async guardarUnidad(u, anterior, motivo) {
      if (anterior) await retirar("i360_unidades_obra", u.projectId, anterior, motivo, u.creadoPor);
      return primera(await json<Fila[]>(`/i360_unidades_obra`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_UNIDAD, u)) }), deUnidad, "la unidad");
    },
    async listarTorres(projectId) {
      return (await all<Fila>(`/i360_torres?project_id=${eq(projectId)}&activo=is.true&select=*&order=torre`)).map(deTorre);
    },
    async guardarTorre(t, anterior, motivo) {
      if (anterior) await retirar("i360_torres", t.projectId, anterior, motivo, t.creadoPor);
      return primera(await json<Fila[]>(`/i360_torres`, { method: "POST", headers: ret, body: JSON.stringify(aFila(CAMPOS_TORRE, t)) }), deTorre, "la torre");
    },
    async quitarTorre(projectId, id, version, motivo, quien) {
      const filas = await json<Fila[]>(`/i360_torres?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return deTorre(filas[0]);
    },
    async quitarUnidad(projectId, id, version, motivo, quien) {
      const filas = await json<Fila[]>(`/i360_unidades_obra?project_id=${eq(projectId)}&id=${eq(id)}&activo=is.true&version=eq.${version}`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: new Date().toISOString(), actualizado_por: quien }),
      });
      if (!filas[0]) throw new ConflictoVersion();
      return deUnidad(filas[0]);
    },
    async soltarElementos(projectId, puntoId, quien, motivo) {
      const filas = await json<Fila[]>(`/i360_punto_elementos?project_id=${eq(projectId)}&punto_id=${eq(puntoId)}&quitado_en=is.null`, {
        method: "PATCH",
        headers: ret,
        body: JSON.stringify({ quitado_en: new Date().toISOString(), quitado_por: quien, quitado_motivo: motivo.slice(0, 300), quitado_a_mano: false }),
      });
      return filas.length;
    },
    async nombresUsados(projectId, prefijo) {
      const filas = await json<Fila[]>(`/i360_fotos?project_id=${eq(projectId)}&nombre_archivo=like.${encodeURIComponent(prefijo.replace(/[%_]/g, "\\$&"))}*&select=nombre_archivo`);
      return filas.map((f) => txt(f.nombre_archivo));
    },
  } satisfies I360Store;
}

/** Active rows, and the elements a person removed that are not active in the point again. */
function separar(filas: ElementoPunto[]): { activos: ElementoPunto[]; quitadosAMano: RefElemento[] } {
  const activos = filas.filter((e) => !e.quitadoEn);
  const enUso = new Set(activos.map(clave));
  const quitados = new Map<string, RefElemento>();
  for (const e of filas) if (e.quitadoEn && e.quitadoAMano && !enUso.has(clave(e))) quitados.set(clave(e), { modelId: e.modelId, guid: e.guid });
  return { activos, quitadosAMano: [...quitados.values()] };
}

// -------------------------------------------------------------------- memory

export function archivosEnMemoria(): ArchivosI360 & { contenido: Map<string, Uint8Array> } {
  const contenido = new Map<string, Uint8Array>();
  return {
    disponible: false,
    contenido,
    async firmarSubida(r) {
      return `memoria://${BUCKET}/${r}`;
    },
    async leer(r) {
      return contenido.get(r) ?? null;
    },
    async borrar(rutas) {
      for (const r of rutas) contenido.delete(r);
    },
    async guardar(r, datos) {
      contenido.set(r, datos);
    },
  };
}

export function memoryStore(archivos: ArchivosI360 = archivosEnMemoria()): I360Store {
  const configs = new Map<string, ConfigI360>();
  const puntos = new Map<string, Punto>();
  const capturas = new Map<string, Captura>();
  const fotos = new Map<string, Foto>();
  const elementos: ElementoPunto[] = [];
  const analisisGuardados: Analisis[] = [];
  const resultadosGuardados: ResultadoIA[] = [];
  const estadosGuardados: (EstadoValidado & { projectId: string })[] = [];
  const planos: PlanoPiso[] = [];
  const acciones: Accion[] = [];
  const historialCodigos = new Map<string, string[]>();
  const refsPisos: ReferenciaPiso[] = [];
  const unidades: UnidadConstructiva[] = [];
  const torres: TorreObra[] = [];
  const datosModelo: ElementoModeloGuardado[] = [];
  const modelos: ModeloDisciplina[] = [];
  const vistas = new Map<string, VistaVisor & { creado: string; tomada: string | null }>();
  const copia = <T>(o: T): T => structuredClone(o);
  const ahora = () => new Date().toISOString();
  return {
    archivos,
    async getConfig(projectId) {
      const c = configs.get(projectId);
      return c ? copia(c) : null;
    },
    async saveConfig(projectId, c, version, quien) {
      const actual = configs.get(projectId);
      if ((actual?.version ?? 0) !== version) throw new ConflictoVersion();
      const nuevo: ConfigI360 = { ...c, version: version + 1, actualizado: ahora(), actualizadoPor: quien };
      configs.set(projectId, nuevo);
      return copia(nuevo);
    },
    async listarPuntos(projectId) {
      return [...puntos.values()]
        .filter((p) => p.projectId === projectId)
        .sort((a, b) => a.torre.localeCompare(b.torre) || a.piso.localeCompare(b.piso) || a.unidad.localeCompare(b.unidad) || a.numero - b.numero)
        .map(copia);
    },
    async obtenerPunto(projectId, id) {
      const p = puntos.get(id);
      return p && p.projectId === projectId ? copia(p) : null;
    },
    async crearPunto(p) {
      if ([...puntos.values()].some((o) => o.projectId === p.projectId && o.codigo === p.codigo)) throw new Repetido(p.codigo);
      puntos.set(p.id, copia(p));
      return copia(p);
    },
    async actualizarPunto(projectId, id, version, cambios) {
      const p = puntos.get(id);
      if (!p || p.projectId !== projectId || p.version !== version) throw new ConflictoVersion();
      const { id: _i, projectId: _p, codigo: _c, version: _v, ...resto } = cambios;
      const nuevo = { ...p, ...resto, version: version + 1, actualizado: ahora() };
      puntos.set(id, nuevo);
      return copia(nuevo);
    },
    async listarCapturas(projectId, puntoId) {
      return [...capturas.values()]
        .filter((c) => c.projectId === projectId && (!puntoId || c.puntoId === puntoId))
        .sort((a, b) => Date.parse(b.tomadaEn) - Date.parse(a.tomadaEn))
        .map(copia);
    },
    async obtenerCaptura(projectId, id) {
      const c = capturas.get(id);
      return c && c.projectId === projectId ? copia(c) : null;
    },
    async crearCaptura(c) {
      if (![...puntos.values()].some((p) => p.projectId === c.projectId && p.id === c.puntoId)) throw new StoreError("El punto no existe.", 404);
      capturas.set(c.id, copia(c));
      return copia(c);
    },
    async actualizarCaptura(projectId, id, cambios) {
      const c = capturas.get(id);
      if (!c || c.projectId !== projectId) throw new StoreError("No se encontró la captura.", 404);
      const nuevo = { ...c, ...cambios, id, projectId, actualizado: ahora() };
      // As the trigger of bloque 17: a validated photo stays validated.
      if (c.validadaEn && nuevo.validadaEn !== c.validadaEn) throw new StoreError("Esa foto ya está validada.", 409);
      capturas.set(id, nuevo);
      return copia(nuevo);
    },
    async validarCaptura(projectId, id, quien, nota) {
      const c = capturas.get(id);
      if (!c || c.projectId !== projectId || c.estado !== "lista" || c.validadaEn) return null;
      const t = ahora();
      const nuevo = { ...c, validadaEn: t, validadaPorNombre: quien.nombre, validacionNota: nota, actualizado: t, actualizadoPor: quien.nombre || quien.id };
      capturas.set(id, nuevo);
      return copia(nuevo);
    },
    async capturasDeResultados(projectId, ids) {
      return new Map(resultadosGuardados.filter((r) => r.projectId === projectId && ids.includes(r.id)).map((r) => [r.id, r.capturaId]));
    },
    async alinearCaptura(projectId, id, anterior, giro, quien) {
      const c = capturas.get(id);
      if (!c || c.projectId !== projectId) throw new StoreError("No se encontró la captura.", 404);
      if (c.giroGrados !== anterior) throw new ConflictoVersion();
      const t = ahora();
      const nuevo = { ...c, giroGrados: giro, giroPor: quien, giroEn: t, actualizado: t, actualizadoPor: quien };
      capturas.set(id, nuevo);
      return copia(nuevo);
    },
    async fotosDe(projectId, capturaIds) {
      const ids = new Set(capturaIds);
      return [...fotos.values()].filter((f) => f.projectId === projectId && ids.has(f.capturaId)).map(copia);
    },
    async obtenerFoto(projectId, id) {
      const f = fotos.get(id);
      return f && f.projectId === projectId ? copia(f) : null;
    },
    async crearFoto(f) {
      fotos.set(f.id, copia(f));
      return copia(f);
    },
    async actualizarFoto(projectId, id, cambios) {
      const f = fotos.get(id);
      if (!f || f.projectId !== projectId) throw new StoreError("No se encontró la foto.", 404);
      const nuevo = { ...f, ...cambios, id, projectId, actualizado: ahora() };
      fotos.set(id, nuevo);
      return copia(nuevo);
    },
    async elementosDePunto(projectId, puntoId) {
      return separar(elementos.filter((e) => e.projectId === projectId && e.puntoId === puntoId).map(copia));
    },
    async elementosDelProyecto(projectId) {
      return elementos.filter((e) => e.projectId === projectId && !e.quitadoEn).map((e) => ({ puntoId: e.puntoId, modelId: e.modelId, guid: e.guid }));
    },
    async buscarElementos(projectId, refs) {
      const pedidos = new Set(refs.map(clave));
      return elementos.filter((e) => e.projectId === projectId && !e.quitadoEn && pedidos.has(clave(e))).map(copia);
    },
    async asociarElementos(projectId, puntoId, cambios, motivo, aMano, quien) {
      // Same rules as the SQL function, all or nothing (nothing here can fail half-way).
      const p = puntos.get(puntoId);
      if (!p || p.projectId !== projectId) throw new StoreError("No se encontró el punto.", 404);
      if (p.estado !== "activo" && cambios.agregar.length) throw new PuntoInactivo();
      const t = ahora();
      const nombre = quien.nombre || quien.id;
      const r: ResultadoAsociacion = { agregados: 0, movidos: 0, quitados: 0, conflictos: [] };
      const activo = (ref: RefElemento) => elementos.find((e) => e.projectId === projectId && !e.quitadoEn && clave(e) === clave(ref));
      for (const q of cambios.quitar) {
        const e = activo(q);
        if (!e || e.puntoId !== puntoId) continue;
        Object.assign(e, { quitadoEn: t, quitadoPor: nombre, quitadoMotivo: motivo.slice(0, 300), quitadoAMano: aMano });
        r.quitados++;
      }
      const mover = new Set(cambios.mover.map(clave));
      for (const a of cambios.agregar) {
        const e = activo(a);
        if (e?.puntoId === puntoId) continue;
        if (e) {
          if (!mover.has(clave(a))) {
            r.conflictos.push({ modelId: a.modelId, guid: a.guid, puntoId: e.puntoId, codigo: puntos.get(e.puntoId)?.codigo ?? "", fuente: e.fuente });
            continue;
          }
          Object.assign(e, { quitadoEn: t, quitadoPor: nombre, quitadoMotivo: `Pasado a ${p.codigo}`, quitadoAMano: false });
          r.movidos++;
        } else r.agregados++;
        elementos.push({
          id: randomUUID(), projectId, puntoId, modelId: a.modelId, guid: a.guid, clase: a.clase, nombre: a.nombre, distanciaM: a.distancia, fuente: a.fuente,
          creado: t, creadoPor: quien.id, creadoPorNombre: quien.nombre, quitadoEn: null, quitadoPor: null, quitadoMotivo: "", quitadoAMano: false,
        });
      }
      return r;
    },
    async crearAnalisis(a, resultados) {
      analisisGuardados.push(copia(a));
      resultadosGuardados.push(...resultados.map(copia));
    },
    async analisisDeCaptura(projectId, capturaId) {
      return {
        analisis: analisisGuardados.filter((a) => a.projectId === projectId && a.capturaId === capturaId).sort((a, b) => b.creado.localeCompare(a.creado)).map((a) => ({ ...copia(a), respuesta: null })),
        resultados: resultadosGuardados.filter((r) => r.projectId === projectId && r.capturaId === capturaId).sort((a, b) => a.numero - b.numero).map(copia),
      };
    },
    async obtenerAnalisis(projectId, id) {
      const a = analisisGuardados.find((x) => x.projectId === projectId && x.id === id);
      return a ? { ...copia(a), respuesta: null } : null;
    },
    async gastoIA(projectId, desde) {
      return analisisGuardados.filter((a) => a.projectId === projectId && Date.parse(a.creado) >= Date.parse(desde)).reduce((s, a) => s + a.costoCop, 0);
    },
    async validarResultados(projectId, decisiones, quien) {
      let validados = 0;
      let omitidos = 0;
      let sinFoto = 0;
      for (const d of decisiones) {
        const r = resultadosGuardados.find((x) => x.projectId === projectId && x.id === d.id);
        if (!r || r.decision) {
          omitidos++;
          continue;
        }
        // As the SQL function of bloque 17: only from a validated, ready photo.
        const foto = capturas.get(r.capturaId);
        if (!foto || foto.estado !== "lista" || !foto.validadaEn) {
          sinFoto++;
          continue;
        }
        const t = ahora();
        // As the SQL function: No iniciado / Ejecutado keep 0 / 100, only En ejecución takes the typed %.
        const porcentaje = d.estado === "en_ejecucion" ? d.porcentaje : d.estado === "no_iniciado" ? 0 : d.estado === "ejecutado_visualmente" ? 100 : null;
        Object.assign(r, { decision: d.estado === r.estadoPropuesto ? "aceptado" : "corregido", estadoFinal: d.estado, porcentajeFinal: porcentaje, decididoPor: quien.id, decididoPorNombre: quien.nombre, decididoEn: t, nota: d.nota });
        estadosGuardados.push({ projectId, modelId: r.modelId, guid: r.guid, estado: d.estado, porcentaje, fuente: r.decision === "aceptado" ? "ia_aceptada" : "ia_corregida", puntoId: r.puntoId, capturaId: r.capturaId, validadoEn: t, validadoPorNombre: quien.nombre, nota: d.nota, resultadoId: r.id });
        validados++;
      }
      return { validados, omitidos, ...(sinFoto ? { sinFoto } : {}) };
    },
    async registrarEstado(projectId, e, quien) {
      const foto = capturas.get(e.capturaId);
      if (!foto || foto.projectId !== projectId || foto.estado !== "lista" || !foto.validadaEn) throw new StoreError("La foto no está validada: el inspector debe validarla primero.", 409);
      const guardado = { projectId, modelId: e.modelId, guid: e.guid, estado: e.estado, porcentaje: e.porcentaje, fuente: "manual" as const, puntoId: e.puntoId, capturaId: e.capturaId as string | null, validadoEn: ahora(), validadoPorNombre: quien.nombre, nota: e.nota, resultadoId: null };
      estadosGuardados.push(guardado);
      return (({ projectId: _p, nota: _n, resultadoId: _r, ...resto }) => resto)(copia(guardado));
    },
    async estadosVigentes(projectId) {
      const vigentes = new Map<string, EstadoVigente>();
      for (const e of estadosGuardados) if (e.projectId === projectId) vigentes.set(clave(e), (({ projectId: _p, nota: _n, resultadoId: _r, ...resto }) => resto)(copia(e)));
      return [...vigentes.values()];
    },
    async resultadosDeElemento(projectId, r) {
      return resultadosGuardados.filter((x) => x.projectId === projectId && clave(x) === clave(r)).map(copia);
    },
    async historialEstados(projectId, r) {
      return estadosGuardados
        .filter((e) => e.projectId === projectId && clave(e) === clave(r))
        .map((e) => (({ projectId: _p, ...resto }) => resto)(copia(e)))
        .reverse();
    },
    async estadosValidados(projectId) {
      return estadosGuardados.filter((e) => e.projectId === projectId).map((e) => (({ projectId: _p, ...resto }) => resto)(copia(e)));
    },
    async elementosActivos(projectId) {
      return elementos.filter((e) => e.projectId === projectId && !e.quitadoEn).map(copia);
    },
    async listarAcciones(projectId, puntoId) {
      return acciones.filter((a) => a.projectId === projectId && a.puntoId === puntoId).map(copia);
    },
    async listarAccionesProyecto(projectId) {
      return acciones.filter((a) => a.projectId === projectId).map(copia);
    },
    async obtenerAccion(projectId, id) {
      const a = acciones.find((x) => x.projectId === projectId && x.id === id);
      return a ? copia(a) : null;
    },
    async crearAccion(a) {
      acciones.push(copia(a));
      return copia(a);
    },
    async actualizarAccion(projectId, id, version, cambios) {
      const a = acciones.find((x) => x.projectId === projectId && x.id === id);
      if (!a || a.version !== version) throw new ConflictoVersion();
      const { id: _i, projectId: _p, puntoId: _pu, capturaId: _c, version: _v, creado: _cr, creadoPor: _cp, creadoPorNombre: _cn, ...resto } = cambios;
      Object.assign(a, resto, { version: version + 1, actualizado: ahora() });
      return copia(a);
    },
    async planoActivo(projectId, torre, piso) {
      const p = planos.find((x) => x.projectId === projectId && x.torre === torre && x.piso === piso && x.activo);
      return p ? copia(p) : null;
    },
    async listarPlanos(projectId) {
      return planos.filter((x) => x.projectId === projectId && x.activo).map(copia);
    },
    async obtenerPlano(projectId, id) {
      const p = planos.find((x) => x.projectId === projectId && x.id === id);
      return p ? copia(p) : null;
    },
    async crearPlano(p, motivo) {
      for (const x of planos) if (x.projectId === p.projectId && x.torre === p.torre && x.piso === p.piso && x.activo) Object.assign(x, { activo: false, motivo: motivo.slice(0, 300), actualizado: ahora(), actualizadoPor: p.creadoPor });
      planos.push(copia(p));
      return copia(p);
    },
    async renombrarPunto(projectId, id, version, n, quien) {
      const p = puntos.get(id);
      if (!p || p.projectId !== projectId || p.version !== version) throw new ConflictoVersion();
      historialCodigos.set(id, [...(historialCodigos.get(id) ?? []), p.codigo]);
      const nuevo = { ...p, ...n, version: version + 1, actualizado: ahora(), actualizadoPor: quien };
      puntos.set(id, nuevo);
      return copia(nuevo);
    },
    async moverPlano(projectId, id, version, torre, piso, quien) {
      const p = planos.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!p || p.version !== version) throw new ConflictoVersion();
      Object.assign(p, { torre, piso, version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(p);
    },
    async anularPlano(projectId, id, version, motivo, quien) {
      const p = planos.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!p || p.version !== version) throw new ConflictoVersion();
      Object.assign(p, { activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(p);
    },
    async calibrarPlano(projectId, id, version, calibracion, quien) {
      const p = planos.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!p || p.version !== version) throw new ConflictoVersion();
      Object.assign(p, { calibracion, version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(p);
    },
    async listarReferenciasPisos(projectId) {
      return refsPisos.filter((x) => x.projectId === projectId && x.activo).map(copia);
    },
    async guardarReferenciaPiso(r, anterior, motivo) {
      const enUso = refsPisos.find((x) => x.projectId === r.projectId && x.torre === r.torre && x.piso === r.piso && x.activo);
      if ((enUso?.id ?? null) !== (anterior?.id ?? null) || (enUso && enUso.version !== anterior?.version)) throw new ConflictoVersion();
      if (enUso) Object.assign(enUso, { activo: false, motivo: motivo.slice(0, 300), version: enUso.version + 1, actualizado: ahora(), actualizadoPor: r.creadoPor });
      refsPisos.push(copia(r));
      return copia(r);
    },
    async cambiarReferenciaPiso(projectId, id, version, cambio, quien) {
      const r = refsPisos.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!r || r.version !== version) throw new ConflictoVersion();
      Object.assign(r, "motivo" in cambio ? { activo: false, motivo: cambio.motivo.slice(0, 300) } : cambio, { version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(r);
    },
    async elementosModelo(projectId) {
      return datosModelo.filter((x) => x.projectId === projectId).map(copia);
    },
    async elementosModeloDe(projectId, refs) {
      const quiero = new Set(refs.map((r) => `${r.modelId}|${r.guid}`));
      return datosModelo.filter((x) => x.projectId === projectId && quiero.has(`${x.modelId}|${x.guid}`)).map(copia);
    },
    async guardarElementosModelo(filas) {
      for (const f of filas) {
        const i = datosModelo.findIndex((x) => x.projectId === f.projectId && x.modelId === f.modelId && x.guid === f.guid);
        if (i >= 0) datosModelo[i] = copia(f);
        else datosModelo.push(copia(f));
      }
    },
    async guardarVista(projectId, userId, vista, creado) {
      vistas.set(`${projectId}|${userId}`, { ...copia(vista), creado, tomada: null });
    },
    async tomarVista(projectId, userId, ahora) {
      const v = vistas.get(`${projectId}|${userId}`);
      if (!v || v.tomada) return null;
      v.tomada = ahora;
      return { titulo: v.titulo, elementos: copia(v.elementos), creado: v.creado };
    },
    async cambiarPisoElementosModelo(projectId, ids, torre, piso) {
      const suyos = datosModelo.filter((x) => x.projectId === projectId && ids.includes(x.id));
      for (const x of suyos) Object.assign(x, { torre, piso });
      return suyos.length;
    },
    async listarModelos(projectId) {
      return modelos.filter((x) => x.projectId === projectId && x.activo).map(copia);
    },
    async guardarModelo(m, anterior, motivo) {
      const enUso = modelos.find((x) => x.projectId === m.projectId && x.modelId === m.modelId && x.activo);
      if ((enUso?.id ?? null) !== (anterior?.id ?? null) || (enUso && enUso.version !== anterior?.version)) throw new ConflictoVersion();
      if (enUso) Object.assign(enUso, { activo: false, motivo: motivo.slice(0, 300), version: enUso.version + 1, actualizado: ahora(), actualizadoPor: m.creadoPor });
      modelos.push(copia(m));
      return copia(m);
    },
    async listarUnidades(projectId) {
      return unidades.filter((x) => x.projectId === projectId && x.activo).map(copia);
    },
    async guardarUnidad(u, anterior, motivo) {
      const enUso = unidades.find((x) => x.projectId === u.projectId && x.clave === u.clave && x.activo);
      if ((enUso?.id ?? null) !== (anterior?.id ?? null) || (enUso && enUso.version !== anterior?.version)) throw new ConflictoVersion();
      if (unidades.some((x) => x.projectId === u.projectId && x.activo && x.clave !== u.clave && (x.nombre.toLowerCase() === u.nombre.toLowerCase() || (!!u.sigla && x.sigla === u.sigla)))) throw new Repetido(u.nombre);
      if (enUso) Object.assign(enUso, { activo: false, motivo: motivo.slice(0, 300), version: enUso.version + 1, actualizado: ahora(), actualizadoPor: u.creadoPor });
      unidades.push(copia(u));
      return copia(u);
    },
    async listarTorres(projectId) {
      return torres.filter((x) => x.projectId === projectId && x.activo).map(copia);
    },
    async guardarTorre(t, anterior, motivo) {
      // `anterior` may be under another code: the tower's code was changed (the row moves to the new code).
      const previa = anterior ? torres.find((x) => x.projectId === t.projectId && x.id === anterior.id && x.activo) : undefined;
      if (anterior && (!previa || previa.version !== anterior.version)) throw new ConflictoVersion();
      const enUso = torres.find((x) => x.projectId === t.projectId && x.torre === t.torre && x.activo && x !== previa);
      if (enUso) throw previa ? new Repetido(t.torre) : new ConflictoVersion();
      if (previa) Object.assign(previa, { activo: false, motivo: motivo.slice(0, 300), version: previa.version + 1, actualizado: ahora(), actualizadoPor: t.creadoPor });
      torres.push(copia(t));
      return copia(t);
    },
    async quitarTorre(projectId, id, version, motivo, quien) {
      const t = torres.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!t || t.version !== version) throw new ConflictoVersion();
      Object.assign(t, { activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(t);
    },
    async quitarUnidad(projectId, id, version, motivo, quien) {
      const u = unidades.find((x) => x.projectId === projectId && x.id === id && x.activo);
      if (!u || u.version !== version) throw new ConflictoVersion();
      Object.assign(u, { activo: false, motivo: motivo.slice(0, 300), version: version + 1, actualizado: ahora(), actualizadoPor: quien });
      return copia(u);
    },
    async soltarElementos(projectId, puntoId, quien, motivo) {
      const t = ahora();
      const suyos = elementos.filter((e) => e.projectId === projectId && e.puntoId === puntoId && !e.quitadoEn);
      for (const e of suyos) Object.assign(e, { quitadoEn: t, quitadoPor: quien, quitadoMotivo: motivo.slice(0, 300), quitadoAMano: false });
      return suyos.length;
    },
    async nombresUsados(projectId, prefijo) {
      return [...fotos.values()].filter((f) => f.projectId === projectId && f.nombreArchivo.startsWith(prefijo)).map((f) => f.nombreArchivo);
    },
  };
}

let memoria: I360Store | null = null;

/** Supabase when the server has it configured; otherwise one in-memory store per server process. */
export function i360Store(): I360Store {
  const s = supabaseStore();
  if (s) return s;
  memoria ??= memoryStore();
  return memoria;
}
