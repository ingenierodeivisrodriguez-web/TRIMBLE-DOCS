// Inspección 360°: shapes shared by the server, the browser and the tests.

export type Vec3 = [number, number, number];

/** Largest 360° photo accepted (the bucket refuses more too). */
export const MAX_BYTES_FOTO = 60 * 1024 * 1024;
/** Largest thumbnail (data URL) kept in the database. */
export const MAX_MINIATURA = 300_000;
export const CARPETA_INICIAL = "Inspección 360";
export const ALTURA_INICIAL_M = 1.5;

export interface ConfigI360 {
  codigoProyecto: string | null;
  carpetaNombre: string;
  /** Trimble user ids that create points and upload photos besides the project's administrators. */
  editores: string[];
  /** Trimble user ids that validate photos and the state of elements besides the administrators (bloque 17). */
  inspectores: string[];
  version: number;
  actualizado: string | null;
  actualizadoPor: string | null;
}

export interface Punto {
  id: string;
  projectId: string;
  codigo: string;
  torre: string;
  piso: string;
  unidad: string;
  numero: number;
  espacio: string;
  zona: string;
  referenciaFisica: string;
  modelId: string;
  versionId: string | null;
  /** Viewer frame, metres, tripod height included in z. */
  x: number;
  y: number;
  z: number;
  alturaM: number;
  rumboGrados: number | null;
  estado: "activo" | "inactivo";
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  creadoPorNombre: string;
  actualizado: string;
  actualizadoPor: string | null;
}

export interface PuntoVista extends Punto {
  /** Ready captures (photo already in the CDE). */
  capturas: number;
  ultimaCaptura: string | null;
}

export type EstadoCaptura = "subiendo" | "lista" | "error" | "anulada";
export type EstadoFoto = "subiendo" | "en_cde" | "error";

export interface Captura {
  id: string;
  projectId: string;
  puntoId: string;
  tomadaEn: string;
  observaciones: string;
  estado: EstadoCaptura;
  motivo: string;
  inspectorId: string;
  inspectorNombre: string;
  creado: string;
  actualizado: string;
  actualizadoPor: string | null;
  /** Turn of the photo (degrees, −180 excluded to 180) that lines it up with the other dates of the point; 0 = as taken. */
  giroGrados: number;
  /** Who saved the turn, and when. */
  giroPor: string | null;
  giroEn: string | null;
  /** When an inspector validated the photo (bloque 17); null: not validated. A validated photo stays so. */
  validadaEn: string | null;
  validadaPorNombre: string;
  validacionNota: string;
}

export interface Foto {
  id: string;
  projectId: string;
  capturaId: string;
  tipo: "360" | "convencional";
  nombreArchivo: string;
  nombreOriginal: string;
  tamano: number;
  ancho: number | null;
  alto: number | null;
  miniatura: string;
  rutaTemporal: string | null;
  cdeCarpetaId: string | null;
  cdeFileId: string | null;
  cdeVersionId: string | null;
  estado: EstadoFoto;
  error: string;
  creado: string;
  actualizado: string;
}

/** A capture as the panel lists it: the photo without the temporary path. */
export interface CapturaVista extends Captura {
  foto: Omit<Foto, "rutaTemporal"> | null;
  puedeAnular: boolean;
  /** The person may validate it now (an inspector, the photo is ready and not validated yet). */
  puedeValidar: boolean;
}

export interface EstadoResponse {
  config: ConfigI360;
  esAdmin: boolean;
  puedeEditar: boolean;
  /** Validates photos and the state of elements (an administrator or one of the config's inspectores). */
  esInspector: boolean;
  usuario: { id: string; nombre: string };
  /** False when the server has no Supabase configured (only in memory). */
  almacenamiento: boolean;
}

export interface NuevoPunto {
  torre: string;
  piso: string;
  unidad: string;
  /** Omitted: the next free number of that unit. */
  numero?: number;
  espacio?: string;
  zona?: string;
  referenciaFisica?: string;
  modelId: string;
  versionId?: string | null;
  /** The clicked floor point (viewer frame, metres); the server adds the tripod height. */
  piso3d: Vec3;
  alturaM?: number;
  rumboGrados?: number | null;
}

export interface CambiosPunto {
  version: number;
  espacio?: string;
  zona?: string;
  referenciaFisica?: string;
  alturaM?: number;
  rumboGrados?: number | null;
  /** "inactivo" needs a reason; "activo" brings it back. */
  estado?: "activo" | "inactivo";
  motivo?: string;
}

export interface NuevaSubida {
  puntoId: string;
  /** ISO with offset; from the photo's EXIF or typed by the person. */
  tomadaEn: string;
  observaciones?: string;
  nombreOriginal: string;
  tamano: number;
  ancho?: number | null;
  alto?: number | null;
  miniatura: string;
}

export interface SubidaResponse {
  captura: CapturaVista;
  /** Where the browser PUTs the photo (Supabase Storage, one object, no key). */
  url: string;
}

export interface MiembroProyecto {
  id: string;
  nombre: string;
  esAdmin: boolean;
}

// ------------------------------------------------------------- model elements per point

/** "auto": the panel found it from the tripod; "manual": a person added it. */
export type FuenteElemento = "auto" | "manual";

/** Most elements one request adds or removes (a point sees a few hundred at most). */
export const MAX_ELEMENTOS_CAMBIO = 3000;
/** Most elements one lookup asks for. */
export const MAX_ELEMENTOS_BUSQUEDA = 5000;

/** A model element: the model's file id (the same in every version) and its 22-char IFC GUID. */
export interface RefElemento {
  modelId: string;
  guid: string;
}

/** An element linked to a point. Removing it fills quitadoEn: the row stays as history. */
export interface ElementoPunto extends RefElemento {
  id: string;
  projectId: string;
  puntoId: string;
  clase: string;
  nombre: string;
  /** From the tripod to the element, metres. */
  distanciaM: number | null;
  fuente: FuenteElemento;
  creado: string;
  creadoPor: string;
  creadoPorNombre: string;
  quitadoEn: string | null;
  quitadoPor: string | null;
  quitadoMotivo: string;
  /** Removed by a person: the automatic association of that point leaves it out. */
  quitadoAMano: boolean;
}

export interface ElementoNuevo extends RefElemento {
  clase: string;
  nombre: string;
  distancia: number | null;
  fuente: FuenteElemento;
}

export interface CambiosElementos {
  agregar: ElementoNuevo[];
  quitar: RefElemento[];
  /** Elements the person agreed to take from the point they are in now. */
  mover: RefElemento[];
}

/** An element that is already in another point (it was not moved). */
export interface ConflictoElemento extends RefElemento {
  puntoId: string;
  codigo: string;
  fuente: FuenteElemento;
}

export interface ElementosPuntoResponse {
  /** The point's elements now. */
  elementos: ElementoPunto[];
  /** Removed from this point by a person (and not added back). */
  descartados: RefElemento[];
}

export interface AsociacionResponse extends ElementosPuntoResponse {
  agregados: number;
  movidos: number;
  quitados: number;
  conflictos: ConflictoElemento[];
}

/** An element and the point it is in (for painting every point's elements). */
export interface ElementoDePunto extends RefElemento {
  puntoId: string;
}

/** Which point sees an element (lookup by GUID). */
export interface ElementoUbicado extends RefElemento {
  puntoId: string;
  codigo: string;
  clase: string;
  nombre: string;
  fuente: FuenteElemento;
  distanciaM: number | null;
}

// ------------------------------------------------------------- AI analysis of a photo (Fase B)

/** Largest marked view accepted (JPEG data URL of a 768 px view). */
export const MAX_VISTA_IA = 700_000;
/** Most elements one analysis covers. */
export const MAX_ELEMENTOS_ANALISIS = 300;

export type EstadoAnalisis = "ok" | "error" | "rechazado";

export interface Analisis {
  id: string;
  projectId: string;
  puntoId: string;
  capturaId: string;
  modelo: string;
  versionInstrucciones: string;
  estado: EstadoAnalisis;
  detalle: string;
  elementos: number;
  vistas: number;
  tokensEntrada: number;
  tokensSalida: number;
  tokensCacheEscritura: number;
  tokensCacheLectura: number;
  costoUsd: number;
  trm: number;
  costoCop: number;
  /** The model's raw answer (for audit). */
  respuesta: unknown | null;
  /** The point's previous photo compared with this one (Fase C; absent without comparison). */
  capturaAnteriorId?: string | null;
  vistasAnteriores?: number;
  creado: string;
  creadoPor: string;
  creadoPorNombre: string;
}

/** One element of an analysis: what the AI said, what the rules proposed and what a person decided. */
export interface ResultadoIA extends RefElemento {
  id: string;
  projectId: string;
  analisisId: string;
  capturaId: string;
  puntoId: string;
  numero: number;
  clase: string;
  nombre: string;
  /** null when the model was not asked (not verifiable by photo). */
  estadoIa: import("./estados").EstadoIA | null;
  estadoPropuesto: import("./estados").Estado;
  regla: string;
  motivo: string;
  confianza: number | null;
  visibilidad: string;
  fraccionVisible: number | null;
  vista: number | null;
  evidencia: string;
  defecto: string;
  decision: "aceptado" | "corregido" | null;
  estadoFinal: import("./estados").Estado | null;
  decididoPor: string | null;
  decididoPorNombre: string;
  decididoEn: string | null;
  nota: string;
  /** Against the previous photo (Fase C; absent without comparison, null when not asked). */
  cambio?: import("./estados").Cambio | null;
  /** The % executed saved with the decision (bloque 14; absent before it is run). */
  porcentajeFinal?: number | null;
}

export interface AnalisisVista extends Omit<Analisis, "respuesta"> {
  resultados: ResultadoIA[];
}

/** What the panel sends to analyse a photo: the elements by the number drawn on the views, and the views. */
export interface NuevoAnalisis {
  elementos: (RefElemento & { numero: number })[];
  /** JPEG data URLs, in order (view 1 first). */
  vistas: string[];
  /** The point's previous photo, with its views made with the same numbers (Fase C). */
  anterior?: { capturaId: string; vistas: string[] };
  /** Also send the elements already validated as executed (to look for damage or going back); left out otherwise. */
  incluirEjecutados?: boolean;
}

export interface DecisionResultado {
  resultadoId: string;
  estado: import("./estados").Estado;
  /** % executed (only En ejecución takes a typed one; No iniciado / Ejecutado keep 0 / 100). */
  porcentaje?: number | null;
  nota?: string;
}

/** A state and % changed by hand from the element's history (fase 2 of the %, 09-12-2026). */
export interface CambioEstado extends RefElemento {
  puntoId: string;
  estado: import("./estados").Estado;
  porcentaje: number | null;
  /** Why (required: the change stays in the history). */
  nota: string;
  /** When the state the person saw was validated (null: it had none); if it changed meanwhile, nothing is saved. */
  vistoEn: string | null;
}

/** The state a person validated last for an element. */
export interface EstadoVigente extends RefElemento {
  estado: import("./estados").Estado;
  /** % executed (bloque 14): saved with the state; absent or null in rows saved before (see porcentajeDe). */
  porcentaje?: number | null;
  fuente: "ia_aceptada" | "ia_corregida" | "manual";
  puntoId: string | null;
  capturaId: string | null;
  validadoEn: string;
  validadoPorNombre: string;
}

/** Whether the AI can be used in the project now, and the month's quota. */
export interface EstadoIAResponse {
  habilitada: boolean;
  modelo: string;
  cupoCop: number;
  gastoCop: number;
  /** First day of the month counted (YYYY-MM-DD). */
  mes: string;
  nivel: "ok" | "aviso" | "agotado" | "deshabilitada";
  mensaje: string;
}

/** One validation of an element's state (history). */
export interface EstadoValidado extends EstadoVigente {
  nota: string;
  resultadoId: string | null;
}

/** One AI result of an element, with the dates of its photo and of the photo it was compared with. */
export interface ResultadoEnHistorial extends ResultadoIA {
  tomadaEn: string;
  capturaAnteriorId: string | null;
  tomadaEnAnterior: string | null;
  vistasAnteriores: number;
}

/** The history of an element: what the AI saw at each date and what people validated. */
export interface HistorialElemento {
  resultados: ResultadoEnHistorial[];
  estados: EstadoValidado[];
}

// ------------------------------------------------------------- background plan of a floor's map (bloque 6)

/** Largest plan image accepted (JPEG, after the browser shrinks it). */
export const MAX_BYTES_PLANO = Math.round(2.5 * 1024 * 1024);

/** A floor's background plan: the image (in the bucket) and its calibration. */
export interface PlanoPiso {
  id: string;
  projectId: string;
  torre: string;
  piso: string;
  /** "visor": a top view of the 3D viewer; "archivo": a PDF or image uploaded. */
  origen: "visor" | "archivo";
  nombreOriginal: string;
  ruta: string;
  ancho: number;
  alto: number;
  tamano: number;
  calibracion: import("./plano").Calibracion | null;
  activo: boolean;
  motivo: string;
  version: number;
  creado: string;
  creadoPor: string;
  creadoPorNombre: string;
  actualizado: string;
  actualizadoPor: string | null;
}

/** A plan as the browser sees it (without the storage path). */
export type PlanoVista = Omit<PlanoPiso, "ruta" | "projectId">;

/** Where a floor's plan was copied in the CDE: "Inspección 360 / _Configuracion_y_Planos / TR1-P04_plano-calibrado.jpg". */
export interface CopiaPlanoCde {
  ruta: string;
  fileId: string;
  versionId: string;
  /** The floor already had a plan file there: this one went in as a new version of it. */
  nuevaVersion: boolean;
  /** Only the missing ones were asked for and the floor's file was already there: nothing was uploaded. */
  yaEstaba: boolean;
}

export interface NuevoPlano {
  torre: string;
  piso: string;
  origen: "visor" | "archivo";
  nombreOriginal?: string;
  /** "data:image/jpeg;base64,…" */
  imagen: string;
  calibracion: import("./plano").Calibracion | null;
}
