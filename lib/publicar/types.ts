/** What the browser and the server of "Publicar entre proyectos" exchange. */

export interface ProyectoInfo {
  id: string;
  nombre: string;
  /** The project the extension is open in. */
  actual: boolean;
  /** Its region, as Trimble names it ("northAmerica", "europe"...). */
  region: string;
}

export interface ItemCarpeta {
  id: string;
  nombre: string;
  tipo: "carpeta" | "archivo";
  /** Bytes (files only). */
  tamano: number | null;
  /** Number of the latest version (files only). */
  revision: number | null;
  modificado: string | null;
}

export interface CarpetaInfo {
  proyecto: { id: string; nombre: string };
  carpeta: {
    id: string;
    nombre: string;
    /** From the project's root down to this folder (both included). */
    ruta: { id: string; nombre: string }[];
    /** The user's access to it. */
    permiso: "READ" | "FULL_ACCESS" | null;
  };
  /** Folders first, then files, each by name. */
  items: ItemCarpeta[];
}

/**
 * The steps of copying one file to another project, one request each:
 * compare it with what the destination folder has, copy its latest
 * version, follow the upload, and ask how the destination's viewer
 * conversion is going.
 */
export type PasoCopia = "revisar" | "copiar" | "estado-subida" | "estado-visor";

export const PASOS_COPIA: PasoCopia[] = ["revisar", "copiar", "estado-subida", "estado-visor"];

/**
 * What the destination folder has under the file's name: nothing ("nuevo"),
 * the same content ("al-dia") or something else ("distinto", which is only
 * replaced when the person says so).
 */
export type Situacion = "nuevo" | "al-dia" | "distinto";

export interface CopiaResponse {
  paso: PasoCopia;
  ok: boolean;
  /** What happened, in plain words. */
  mensaje: string;
  datos: Record<string, unknown>;
}

// ---------------------------------------------------------------- publishing

/** The folder of this project (destination) where an origin project's publications arrive. */
export interface Recepcion {
  id: string;
  destinoProyecto: string;
  origenProyecto: string;
  origenNombre: string;
  /** This project's name, so publishers who aren't members of it can see where they publish. */
  destinoNombre: string;
  carpetaId: string;
  carpetaRuta: string;
  activa: boolean;
  actualizado: string;
  actualizadoPor: string | null;
  actualizadoPorId: string | null;
}

export type EstadoPublicacion = "activa" | "detenida" | "retirada";
/** "mantener": every new version is copied. "una-vez": copied once, then it stops by itself. */
export type Modo = "mantener" | "una-vez";
export type Proposito = "informacion" | "coordinacion" | "construccion";
/** "manual": reviewed whenever someone opens the extension. The others wait for their date. */
export type Frecuencia = "manual" | "diaria" | "semanal" | "mensual";

export interface Publicacion {
  id: string;
  origenProyecto: string;
  origenNombre: string;
  destinoProyecto: string;
  destinoNombre: string;
  tipo: "archivo" | "carpeta";
  /** The file or folder id in the origin. */
  itemId: string;
  nombre: string;
  ruta: string;
  estado: EstadoPublicacion;
  modo: Modo;
  /** The folder chosen when publishing (null: published before, with the reception folder). */
  carpetaDestinoId: string | null;
  carpetaDestinoRuta: string;
  proposito: Proposito | null;
  frecuencia: Frecuencia;
  /** "AAAA-MM-DD", a Colombian day; null when it isn't periodic. */
  proximaRevision: string | null;
  /** Where it lives in the destination (set with the first copy). */
  destinoCarpetaId: string | null;
  destinoCarpetaRuta: string;
  nota: string;
  publicado: string;
  publicadoPor: string | null;
  publicadoPorId: string | null;
  revisado: string | null;
}

/**
 * "diferencia": the destination has another content and waits for a person;
 * "conservado": a person kept the destination's version; "falta": the copy
 * isn't in the destination any more (never copied again on its own).
 */
export type EstadoArchivo = "pendiente" | "al-dia" | "diferencia" | "conservado" | "falta" | "retirado" | "error";

/** A file a publication follows, and the last version copied. */
export interface ArchivoSeguido {
  id: string;
  publicacionId: string;
  origenFileId: string;
  nombre: string;
  /** Subfolder inside the published folder ("Estructura/Detalles"); "" at its top. */
  subcarpeta: string;
  origenVersionId: string | null;
  origenRevision: number | null;
  destinoFileId: string | null;
  destinoVersionId: string | null;
  destinoRevision: number | null;
  estado: EstadoArchivo;
  mensaje: string;
  enCursoHasta: string | null;
  copiandoUploadId: string | null;
  copiandoVersionId: string | null;
  copiandoRevision: number | null;
  /** The destination version seen when it turned out different (only that one is replaced), or the one a person kept. */
  diferenciaVersionId: string | null;
  /** The origin version that difference was seen against. */
  diferenciaOrigenVersionId: string | null;
  diferenciaOrigenRevision: number | null;
  actualizado: string;
}

export type AccionActividad =
  | "recepcion"
  | "recepcion-desactivada"
  | "publicar"
  | "copiar"
  | "actualizar"
  | "diferencia"
  | "reemplazar"
  | "conservar"
  | "falta"
  | "recopiar"
  | "retirado"
  | "detener"
  | "reanudar"
  | "error";

export interface EntradaActividad {
  id: number;
  creado: string;
  origenProyecto: string;
  destinoProyecto: string;
  origenNombre: string;
  destinoNombre: string;
  publicacionId: string | null;
  accion: AccionActividad;
  usuario: string | null;
  usuarioId: string | null;
  nombre: string;
  versionOrigen: number | null;
  versionDestino: number | null;
  nota: string;
  resultado: "ok" | "aviso" | "error";
}

/** A publication with its files, as the screens show it. */
export interface PublicacionInfo extends Publicacion {
  archivos: ArchivoSeguido[];
}

/** One file to copy now, as the review of the publications leaves it. */
export interface Tarea {
  archivoId: string;
  publicacionId: string;
  nombre: string;
  subcarpeta: string;
  /** "nuevo": never copied; "version": the origin has a newer version. */
  motivo: "nuevo" | "version";
}

export interface PlanSincronizacion {
  tareas: Tarea[];
  /** What couldn't be reviewed and why (no reception folder, no access to the other project...). */
  avisos: string[];
  /** Files that differ in the destination and wait for someone to decide. */
  diferencias: number;
  /** Files whose copy isn't in the destination any more. */
  faltan: number;
  revisadas: number;
  /** Publications with some notice above. */
  conAvisos: number;
  /** Publications waiting for a user who belongs to both projects. */
  sinUsuario: number;
  /** New versions of periodic publications that wait for their date. */
  programadas: number;
}

/** One side of a file waiting for a decision, as Trimble has it now. */
export interface VersionComparada {
  versionId: string | null;
  revision: number | null;
  tamano: number | null;
  modificado: string | null;
  modificadoPor: string;
}

/** Both versions of a file, to decide which one stays in the destination. */
export interface Comparacion {
  archivoId: string;
  nombre: string;
  subcarpeta: string;
  estado: EstadoArchivo;
  mensaje: string;
  origenNombre: string;
  destinoNombre: string;
  destinoRuta: string;
  /** Which side the open project is. */
  esteProyecto: "origen" | "destino";
  /** The extension had copied it before (false: the destination already had a file of that name). */
  copiadoAntes: boolean;
  /** null: it isn't there, or nobody at hand can read it. */
  origen: VersionComparada | null;
  destino: VersionComparada | null;
  /** The caller may edit the file's folder in the destination (asked with their own session). */
  puedeDecidir: boolean;
}

/** The answer to copying (or confirming) one followed file. */
export interface PasoArchivo {
  ok: boolean;
  mensaje: string;
  /** Done (nothing to wait for). */
  listo?: boolean;
  /** An upload Trimble still has to confirm ("confirmar"). */
  uploadId?: string;
  /** Someone else is copying it right now. */
  ocupado?: boolean;
  /** The destination has another content: a person decides. */
  diferencia?: boolean;
}

/** A folder of another project where this one may publish even without belonging there. */
export interface CarpetaAutorizada {
  id: string;
  ruta: string;
  por: "recepcion" | "paquete";
}

export interface ElementoPaquete {
  tipo: "archivo" | "carpeta";
  id: string;
  nombre: string;
  ruta: string;
}

/** What is published often, saved by name in the origin project. */
export interface Paquete {
  id: string;
  nombre: string;
  origenProyecto: string;
  elementos: ElementoPaquete[];
  destinoProyecto: string;
  destinoNombre: string;
  carpetaId: string;
  carpetaRuta: string;
  /** Saved by someone with full access to that folder: the others may publish there too. */
  carpetaAutorizada: boolean;
  proposito: Proposito | null;
  frecuencia: Frecuencia;
  activo: boolean;
  creadoPor: string | null;
  creadoPorId: string | null;
  creado: string;
  actualizado: string;
}

/** A project one can publish to: one of the user's, or one with a folder authorized for this project. */
export interface DestinoInfo {
  id: string;
  nombre: string;
  /** The user belongs to it (otherwise only the folders below, and someone else's session copies). */
  miembro: boolean;
  carpetas: CarpetaAutorizada[];
}

/** A pair of projects that publish to each other, and the account that copies between them (never its tokens). */
export interface Pareja {
  origenProyecto: string;
  origenNombre: string;
  destinoProyecto: string;
  destinoNombre: string;
  cuenta: {
    nombre: string;
    email: string;
    /** The account shared by every pair, not one connected for this pair. */
    general: boolean;
    conectadaEn: string | null;
    /** The caller may disconnect it. */
    puedeDesconectar: boolean;
  } | null;
  /** Why the connected account can't be used, if so (its session lapsed...). */
  problema: string;
  /** The connected account opens both projects. */
  enAmbos: boolean;
  /** The caller belongs to both, so they may connect their own account. */
  yoEnAmbos: boolean;
  /** It reads what is published / has full access where it arrives; null: nothing to check yet. */
  lectura: boolean | null;
  escritura: boolean | null;
  comprobaciones: Comprobacion[];
}

/** One check of what the connected account can do. */
export interface Comprobacion {
  que: string;
  ok: boolean;
  mensaje: string;
}

/** The step of reviewing and copying the publications (the browser runs them in order). */
export type PasoSincronizar = "plan" | "copiar" | "confirmar" | "comparar" | "reemplazar" | "conservar" | "recopiar";
