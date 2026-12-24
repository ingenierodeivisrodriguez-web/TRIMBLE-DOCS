// Shared by the API, the budget screen (project menu) and the 3D viewer panel.
import type { Responsable } from "../propiedades/types";

// ---------------------------------------------------------------- resources (insumos)

/** Kinds of resource: labor, materials, equipment and tools, subcontracts. */
export type TipoInsumo = "MO" | "MT" | "EQ" | "SC";
export const TIPOS_INSUMO: TipoInsumo[] = ["MO", "MT", "EQ", "SC"];
export const TIPO_LABELS: Record<TipoInsumo, string> = {
  MO: "Mano de obra",
  MT: "Materiales",
  EQ: "Equipos y herramientas",
  SC: "Subcontratos",
};

/** The columns a unit cost splits into: the four kinds of resources plus subpartidas. */
export type Rubro = TipoInsumo | "SP";
export const RUBROS: Rubro[] = ["MO", "MT", "EQ", "SC", "SP"];
export const RUBRO_NOMBRES: Record<Rubro, string> = {
  MO: "Mano de Obra",
  MT: "Materiales",
  EQ: "Equipos",
  SC: "Subcontratos",
  SP: "Subpartidas",
};
export const RUBRO_COLORS: Record<Rubro, string> = {
  MO: "#e8833a",
  MT: "#4a77e8",
  EQ: "#5aa55a",
  SC: "#7d2a8c",
  SP: "#1f2f7a",
};

export interface InsumoData {
  codigo: string;
  descripcion: string;
  unidad: string;
  precio: number;
  tipo: TipoInsumo;
  /** Índice unificado (price index the resource follows), free text. */
  iu: string;
  /** OmniClass code, e.g. "23-13 35 11". */
  omniclass: string;
}

export interface Insumo extends InsumoData {
  id: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

// ---------------------------------------------------------------- unit cost analysis (APU)

/**
 * A line of a unit cost analysis: a resource or a subpartida. For labor and
 * equipment, `cuadrilla` (crew size) sets the quantity: cuadrilla × jornada ÷
 * rendimiento by the hour, cuadrilla ÷ rendimiento by the day; without it the
 * quantity is typed directly.
 */
export interface Componente {
  tipo: "insumo" | "subpartida";
  id: string;
  cuadrilla: number | null;
  cantidad: number;
}

export interface Apu {
  /** Units of the partida produced per day. */
  rendimiento: number;
  /** Hours per working day. */
  jornada: number;
  componentes: Componente[];
}

export interface PartidaData extends Apu {
  codigo: string;
  descripcion: string;
  unidad: string;
  /** OmniClass Table 22 (Work Results) code, e.g. "22-03 30 00". */
  omniclass: string;
  /** Work breakdown dictionary data. */
  edt?: Edt;
}

/** A partida of the catalog (base de datos de partidas). */
export interface PartidaCatalogo extends PartidaData {
  id: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface OmniclassEntry {
  codigo: string;
  titulo: string;
}

// ---------------------------------------------------------------- the budget

/** A resource as priced in this budget (copied from the catalog when first used). */
export type InsumoPresupuesto = InsumoData;

/** A subpartida of the budget: an APU used inside other partidas. */
export interface Subpartida extends PartidaData {
  /** The catalog partida it was copied from, if any. */
  origenId: string | null;
}

export interface ItemTitulo {
  id: string;
  tipo: "titulo";
  /** Depth in the outline: 0 for top-level rows. */
  nivel: number;
  descripcion: string;
}

export interface ItemPartida extends PartidaData {
  id: string;
  tipo: "partida";
  nivel: number;
  /** Typed quantity; replaced by the model's when the partida measures its elements. */
  metrado: number;
  origenId: string | null;
  /**
   * Where the quantity comes from: typed ("manual") or from the linked model
   * elements ("3d"). Not set: from the model when the partida measures them.
   */
  modo?: ModoMetrado;
  /** The reference row its rendimiento was taken from (shown while the rendimiento is still that value). */
  rendimientoRef?: RendimientoRefPartida;
  /**
   * The manual metrado: lines for what the model doesn't have (or to correct it), added to the
   * quantity of its elements. They don't count while the quantity is typed ("manual").
   */
  lineasMetrado?: LineaMetrado[];
}

/**
 * A line of a partida's manual metrado: N.º de veces × largo × ancho × alto (the dimensions
 * left empty don't multiply), or a quantity written directly in the partida's unit.
 */
export interface LineaMetrado {
  id: string;
  descripcion: string;
  /** Where it is (piso, eje, tramo...), free text. */
  ubicacion: string;
  /** N.º de veces; negative for a deduction. Empty counts as 1. */
  veces: number | null;
  /** Dimensions in metres. */
  largo: number | null;
  ancho: number | null;
  alto: number | null;
  /** A quantity written instead of the dimensions. */
  cantidad: number | null;
}

/** At most this many manual lines in a partida. */
export const MAX_LINEAS_METRADO = 500;

/** Where a partida's rendimiento came from: a row of the reference table. */
export interface RendimientoRefPartida {
  fuente: string;
  descripcion: string;
  /** The rendimiento it gave (in the partida's jornada). */
  valor: number;
}

/** The quantity the model's elements give a partida. */
export interface MetradoModeloInfo {
  valor: number;
  elementos: number;
  campoLabel: string;
  /** What its manual metrado lines add, and how many there are. */
  manual?: number;
  lineas?: number;
}

export type ModoMetrado = "manual" | "3d";

/** EDT dictionary of a partida: what the work is, how it is accepted, and who answers for it. */
export interface Edt {
  descripcion: string;
  criterios: string;
  responsable: string;
}

export type Item = ItemTitulo | ItemPartida;

/** A row of the budget footer: variable = formula of CD and the rows above. */
export interface FilaPie {
  variable: string;
  descripcion: string;
  formula: string;
  iu: string;
  resaltar: boolean;
}

export interface Subpresupuesto {
  id: string;
  nombre: string;
  /** The outline in order; titles contain the rows below them with a deeper `nivel`. */
  items: Item[];
  pie: FilaPie[];
}

export type FormatoGasto = "general" | "personal";
export const FORMATO_LABELS: Record<FormatoGasto, string> = {
  general: "General (cantidad × precio)",
  personal: "Personal (cantidad × % participación × tiempo × precio)",
};

export interface ItemGasto {
  id: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  precio: number;
  /** % of participation (personal format). */
  participacion: number;
  /** Time, e.g. months (personal format). */
  tiempo: number;
}

export interface TituloGasto {
  id: string;
  descripcion: string;
  formato: FormatoGasto;
  items: ItemGasto[];
}

export interface GastosGenerales {
  fijos: TituloGasto[];
  variables: TituloGasto[];
}

export interface PresupuestoDoc {
  subpresupuestos: Subpresupuesto[];
  /** Prices of this budget, by catalog resource id. */
  insumos: Record<string, InsumoPresupuesto>;
  subpartidas: Record<string, Subpartida>;
  gastos: GastosGenerales;
}

export interface DocumentoResponse {
  doc: PresupuestoDoc;
  /** 0 until the budget is first saved; saving sends it back to detect concurrent edits. */
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

// ---------------------------------------------------------------- configuration and permissions

export interface PresupuestoConfig {
  /** The project whose catalogs (insumos and partidas) this one uses: itself, or a shared "base" project. */
  baseProjectId: string;
  baseProjectName: string;
  /** Who can edit besides the project administrators. */
  editores: Responsable[];
  /** Columns of the memoria de cantidades. */
  memoriaColumnas: ColumnaMemoria[];
}

export interface EstadoResponse {
  projectId: string;
  config: PresupuestoConfig;
  /** True when the project uses its own catalogs. */
  esBasePropia: boolean;
  isAdmin: boolean;
  /** Can edit the budget and link elements in the viewer. */
  canEdit: boolean;
  /** Can edit the catalogs (administrators and editors of the base project). */
  canEditBase: boolean;
  /** Why the catalogs are read-only, when they are. */
  baseNote: string;
  user: { id: string; name: string };
}

// ---------------------------------------------------------------- model elements

/** "Measure by": count the elements instead of adding up a property. */
export const CONTEO = "@count";
/** The partida is measured with a formula of each element's data (see Medicion.formula). */
export const FORMULA = "@formula";

export interface ElementoVinculado {
  itemId: string;
  ifcGuid: string;
  modelId: string;
  /** The element's quantity for the partida's measure (null: not measured). */
  cantidad: number | null;
  /** Where the element is, read from its model properties when it was linked. */
  memoria: Memoria | null;
  /** The day it was built for this partida (YYYY-MM-DD), marked in the viewer; null: not yet. */
  ejecutado?: string | null;
}

/** Data of a linked element for the columns of the memoria de cantidades, by column id. */
export type Memoria = Record<string, string>;

/** A column the user chose for the memoria de cantidades. */
export interface ColumnaMemoria {
  /** Stable id (the key of the value in `Memoria`). */
  id: string;
  label: string;
  /**
   * Where the value comes from: a property of the model (read when the element
   * is linked), an attribute of the Propiedades app (read live, by IFCGUID), or
   * the element's own IFCGUID.
   */
  fuente: "modelo" | "propiedad" | "ifcguid";
  /** Property name (or "Set · Property") for "modelo", attribute id for "propiedad". */
  clave: string;
}

/** How many columns of its own a project adds to the fixed model data. */
export const MAX_COLUMNAS_MEMORIA = 6;

/** Property key meaning "the element's level, found by itself" (Nivel, Level, Restricción de base...). */
export const NIVEL_AUTOMATICO = "@nivel";
/** Property key meaning "the element's material, found by itself" (Material estructural, Material...). */
export const MATERIAL_AUTOMATICO = "@material";
/** Property key meaning "the element's code, found by itself" (Marca, Mark, Marca de tipo...). */
export const CODIGO_AUTOMATICO = "@codigo";
/** Property key meaning "what the element is, found by itself" (its type in the model, else its name). */
export const ELEMENTO_AUTOMATICO = "@elemento";

/**
 * The model data every memoria reads: four to group its elements by (level, structural
 * unit, IFC class, material) and two to name each one (its code and what it is). Always
 * there, before the project's own columns. Only their property can change: the structural
 * unit's (tower, block) is chosen by the project; the others are found by themselves
 * unless a property is chosen for them; the IFC class is always the element's.
 */
export const COLUMNAS_FIJAS_MEMORIA: ColumnaMemoria[] = [
  { id: "bim-nivel", label: "Nivel / Piso", fuente: "modelo", clave: NIVEL_AUTOMATICO },
  { id: "bim-unidad", label: "Unidad estructural", fuente: "modelo", clave: "" },
  { id: "bim-clase", label: "Clase IFC", fuente: "modelo", clave: "@class" },
  { id: "bim-material", label: "Material", fuente: "modelo", clave: MATERIAL_AUTOMATICO },
  { id: "bim-codigo", label: "Código", fuente: "modelo", clave: CODIGO_AUTOMATICO },
  { id: "bim-elemento", label: "Elemento", fuente: "modelo", clave: ELEMENTO_AUTOMATICO },
];

/** The project's own columns until it chooses some: none (the fixed model data come first anyway). */
export const DEFAULT_COLUMNAS_MEMORIA: ColumnaMemoria[] = [];

/** An element to show in the 3D viewer. */
export interface ElementoRef {
  ifcGuid: string;
  modelId: string;
}

/** Elements somebody asked to see in 3D, waiting for the viewer panel to pick them up. */
export interface VistaPendiente {
  /** "ver": select `elementos` in 3D. "memoria": update the memoria de cantidades of every partida. */
  tarea: "ver" | "memoria";
  itemId: string;
  elementos: ElementoRef[];
}

/** A model that has elements linked to partidas. */
export interface ModeloUsado {
  modelId: string;
  elementos: number;
}

/** A model file of the project with elements linked to the budget (for the 3D viewer of the AI sequence). */
export interface ModeloBim {
  fileId: string;
  versionId: string;
  nombre: string;
  /** Elements of it linked to partidas. */
  elementos: number;
  /** Only IFC files can be read in the page (a Revit model is exported to IFC first). */
  esIfc: boolean;
}

/** Most models listed for the 3D viewer of the AI sequence. */
export const MAX_MODELOS_BIM = 30;

export const MAX_ELEMENTOS_VISTA = 2000;
export const VISTA_MINUTOS = 30;

/** A property found in the models loaded in the viewer. */
export interface CampoModelo {
  /** "Set · Property" (or "@name"...), what a column of the memoria uses to find it. */
  key: string;
  label: string;
  group: string;
  kind: "number" | "text" | "date";
  /** Elements that carry it, among those read. */
  count: number;
}

/** The properties of the models, as last read in the viewer. */
export interface CamposModelo {
  leido: string;
  leidoPor: string | null;
  modelos: string[];
  campos: CampoModelo[];
}

export const MAX_CAMPOS_MODELO = 2000;

/** An attribute of the Propiedades app that can be a column. */
export interface AtributoPropiedad {
  id: string;
  title: string;
  dataType: string;
}

/** How a partida takes its quantity from its elements: a property, a count, or not at all (campo null). */
export interface Medicion {
  itemId: string;
  campo: string | null;
  campoLabel: string;
  unidad: string;
  /** Set when campo is FORMULA: how each element's quantity is worked out from its data. */
  formula?: FormulaMedicion | null;
}

/**
 * A quantity worked out from an element's data, e.g. the formwork of a column:
 * "A - B * 2" with A = total area and B = section area.
 */
export interface FormulaMedicion {
  /** + - * / and parentheses over the variables (letters). */
  expresion: string;
  /** Each variable: the element's property ("Set · Property") it takes. */
  variables: Record<string, string>;
}

export const MAX_VARIABLES_FORMULA = 10;

export interface ResumenItem {
  itemId: string;
  elementos: number;
  suma: number;
}

export interface ResumenElementos {
  mediciones: Medicion[];
  resumen: ResumenItem[];
}

export interface CatalogoResponse {
  baseProjectId: string;
  insumos: Insumo[];
  partidas: PartidaCatalogo[];
  omniclass: OmniclassEntry[];
}

// ---------------------------------------------------------------- limits

export const MAX_TEXT = 300;
export const MAX_SHORT_TEXT = 40;
export const MAX_COMPONENTES = 200;
export const MAX_SUBPRESUPUESTOS = 50;
export const MAX_ITEMS = 10_000;
export const MAX_PIE = 30;
export const MAX_NIVEL = 9;
export const MAX_IMPORT_ROWS = 1000;
export const MAX_ELEMENTS_PER_REQUEST = 500;
export const MAX_EDITORES = 50;

// ---------------------------------------------------------------- schedule (programación / Gantt)

/** How a task depends on another: Fin-Comienzo, Comienzo-Comienzo, Fin-Fin, Comienzo-Fin. */
export type TipoDependencia = "FC" | "CC" | "FF" | "CF";
export const TIPOS_DEPENDENCIA: TipoDependencia[] = ["FC", "CC", "FF", "CF"];
export const TIPO_DEPENDENCIA_NOMBRES: Record<TipoDependencia, string> = {
  FC: "Fin a comienzo (FC)",
  CC: "Comienzo a comienzo (CC)",
  FF: "Fin a fin (FF)",
  CF: "Comienzo a fin (CF)",
};

export interface Dependencia {
  /** The predecessor partida's id. */
  id: string;
  tipo: TipoDependencia;
  /** Working days after the predecessor's date; negative to start in advance (adelanto). */
  desfase: number;
}

/** What the user set for a partida in the schedule (the rest comes from the budget). */
export interface TareaProgramada {
  /** Working days. Not set: estimated from metrado ÷ (rendimiento × cuadrillas). */
  duracion?: number;
  /** Crews working at once (for the estimate). Default 1. */
  cuadrillas?: number;
  predecesoras?: Dependencia[];
  /** "Don't start before" this date (YYYY-MM-DD). */
  inicio?: string;
}

export interface DiaEspecial {
  /** YYYY-MM-DD */
  fecha: string;
  /** Hours worked that day: 0 for a holiday. */
  horas: number;
  nombre: string;
}

export interface CalendarioLaboral {
  /** Hours worked each day of the week, Monday first. */
  horasSemana: number[];
  /** Hours of a working day: one day of duration is this many hours. */
  jornada: number;
  /** Holidays and days with other hours. */
  especiales: DiaEspecial[];
}

/** How estimated durations are rounded up. */
export type RedondeoDuracion = "dia" | "medio" | "no";

export interface Programacion {
  /** Project start (YYYY-MM-DD). */
  inicio: string;
  /** Date the project should end by (YYYY-MM-DD), to compare. */
  finObjetivo: string | null;
  calendario: CalendarioLaboral;
  redondeo: RedondeoDuracion;
  /** By partida id (while the schedule follows the budget outline: each partida is a task). */
  tareas: Record<string, TareaProgramada>;
  /**
   * The schedule's own work breakdown (EDT/WBS by deliverable and location). When it is set,
   * the tasks are `actividades`, not the partidas, and `tareas` is not used.
   */
  edt?: NodoEdt[];
  actividades?: Actividad[];
  /** Packages annulled with a reason: out of the schedule, kept to reactivate. */
  anuladas?: ActividadAnulada[];
}

/** The elements whose column of the memoria de cantidades has this value (e.g. Nivel = PISO 3). */
export interface FiltroUbicacion {
  /** The column's id (see ColumnaMemoria). */
  columna: string;
  valor: string;
}

/**
 * A node of the schedule's EDT (WBS): a deliverable, or a work package when it holds
 * activities. In the order they are shown among their siblings.
 */
export interface NodoEdt {
  id: string;
  /** null at the top. */
  padre: string | null;
  nombre: string;
  /** Who answers for it: its activities are its control account. */
  responsable: string;
  /** Where it is in the model: its activities only take the elements there (inherited by what it holds). */
  ubicacion: FiltroUbicacion[];
  /** What level of the breakdown it is (set by the model analysis; absent in older schedules). */
  tipo?: TipoNodoEdt;
  /** The work package dictionary (PMI): what is done and how it is accepted. */
  diccionario?: DiccionarioPaquete;
}

export const TIPOS_NODO_EDT = ["etapa", "torre", "nivel", "sistema", "paquete"] as const;
export type TipoNodoEdt = (typeof TIPOS_NODO_EDT)[number];

export interface DiccionarioPaquete {
  descripcion: string;
  criterios: string;
}

/** A model element an activity builds (by IFCGUID). One element may be in several activities. */
export interface ElementoActividad {
  actividadId: string;
  ifcGuid: string;
  modelId: string;
}

/** The part of a partida an activity does: a % of its metrado (and of its cost). */
export interface Asignacion {
  partida: string;
  pct: number;
}

/** A partida taken out of an activity: kept with who, when and why (never silently). */
export interface RetiroPartida {
  partida: string;
  /** The % the activity had of it. */
  pct: number;
  motivo: string;
  /** YYYY-MM-DD */
  fecha: string;
  por: string;
}

/** A task of the schedule: what is done, of which partidas, in which work package. */
export interface Actividad extends TareaProgramada {
  id: string;
  /** Its work package (EDT node). */
  nodo: string;
  nombre: string;
  /** None: an activity without cost (a milestone, curing, a permit...). */
  asignaciones: Asignacion[];
  /** Partidas taken out of it with the package editor, newest last (the first version; now in historial). */
  retiros?: RetiroPartida[];
  /** What changed in the package, who and when (newest last). */
  historial?: EventoPaquete[];
}

export const ACCIONES_PAQUETE = ["agrego", "cambio", "quito", "datos", "anulo", "reactivo"] as const;
export type AccionPaquete = (typeof ACCIONES_PAQUETE)[number];

/** One change of a package: a partida added, its % changed or taken out, its dates, annulled... */
export interface EventoPaquete {
  accion: AccionPaquete;
  /** YYYY-MM-DD */
  fecha: string;
  por: string;
  partida?: string;
  /** The partida's % before and after. */
  antes?: number;
  despues?: number;
  /** Required to take a partida out and to annul. */
  motivo?: string;
  /** What else changed ("Duración 15 → 12 d"). */
  texto?: string;
}

/** Why and when a package was annulled, and the links of others to it (put back if reactivated). */
export interface Anulacion {
  motivo: string;
  fecha: string;
  por: string;
  sucesoras: { actividad: string; dep: Dependencia }[];
}

/** A package taken out of the schedule: never deleted, it can be reactivated. */
export interface ActividadAnulada extends Actividad {
  anulacion: Anulacion;
}

export const MAX_RETIROS = 100;
export const MAX_HISTORIAL_PAQUETE = 200;
export const MAX_MOTIVO_RETIRO = 300;
export const MAX_ANULADAS = 1000;

/** A location filter with this value takes the elements that have no value in that column. */
export const SIN_DATO_UBICACION = "(sin dato)";

export const MAX_NODOS_EDT = 3000;
export const MAX_ASIGNACIONES = 30;
export const MAX_FILTROS_UBICACION = 4;

export interface ProgramacionResponse {
  /** null until the schedule is first saved. */
  programacion: Programacion | null;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export const MAX_DIAS_ESPECIALES = 1000;
export const MAX_PREDECESORAS = 50;
export const MAX_DURACION_DIAS = 10_000;

// ---------------------------------------------------------------- baseline and progress (valor ganado)

/** A row of a baseline: what was planned for a partida, or for the title or subpresupuesto that holds partidas. */
export interface TareaBase {
  /** The item's id; "sp:<id>" for a subpresupuesto. */
  id: string;
  tipo: "sp" | "titulo" | "partida";
  spId: string;
  nivel: number;
  numero: string;
  descripcion: string;
  unidad: string;
  /** The rows that contain it, outermost first. */
  ancestros: string[];
  metrado: number | null;
  /** Planned cost (its amount in the budget when the baseline was saved). */
  costo: number;
  /** Working hours from the baseline calendar's start. */
  es: number;
  ef: number;
  /** YYYY-MM-DD */
  inicio: string;
  fin: string;
  /** Working days. */
  duracion: number;
  /** A task's part of each partida, with its planned cost (not set in baselines of the budget outline: the task is its partida). */
  asignaciones?: { partida: string; pct: number; costo: number }[];
  /** An EDT node's person in charge. */
  responsable?: string;
  /** Where a task is in the model (its node's and its ancestors' filters). */
  ubicacion?: FiltroUbicacion[];
}

/** The approved schedule, frozen: dates, durations and planned costs. */
export interface LineaBaseDatos {
  /** The date the calendar counts hours from (the schedule's start setting). */
  calendarioInicio: string;
  calendario: CalendarioLaboral;
  inicio: string;
  fin: string;
  /** Planned cost of the whole budget (BAC). */
  total: number;
  /** In the order of the schedule. */
  tareas: TareaBase[];
}

export interface LineaBaseResumen {
  id: string;
  nombre: string;
  /** Progress is measured against it. */
  vigente: boolean;
  creada: string;
  creadaPor: string | null;
  inicio: string;
  fin: string;
  total: number;
  partidas: number;
}

export interface LineaBase extends LineaBaseResumen {
  datos: LineaBaseDatos;
}

/** What a partida had done at a cut date. */
export interface AvancePartida {
  /** Cumulative % done, 0 to 100. */
  pct: number;
  /** Actual cost to date (cumulative), when it is recorded. */
  costo?: number;
}

/** A progress report: each partida's cumulative progress at a date. */
export interface CorteAvance {
  id: string;
  /** YYYY-MM-DD */
  fecha: string;
  nota: string;
  /** By partida id; a partida that isn't listed is at 0 %. */
  partidas: Record<string, AvancePartida>;
}

export interface ControlAvance {
  /** By date. */
  cortes: CorteAvance[];
}

export interface AvanceResponse {
  /** null until the progress is first saved. */
  avance: ControlAvance | null;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
  lineasBase: LineaBaseResumen[];
  /** The baseline in force, with its rows. */
  lineaBase: LineaBase | null;
}

/** How many of a partida's elements were built by a date, and their quantities. */
export interface EjecucionItem {
  itemId: string;
  elementos: number;
  ejecutados: number;
  suma: number;
  sumaEjecutada: number;
}

/** An element's mark for a partida (built that day, or not: null). */
export interface MarcaEjecucion {
  itemId: string;
  ifcGuid: string;
}

export const MAX_CORTES = 400;
export const MAX_LINEAS_BASE = 50;
