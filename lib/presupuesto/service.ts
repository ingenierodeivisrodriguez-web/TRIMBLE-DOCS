import { isValidProjectId } from "../access";
import { isIfcGuid } from "../propiedades/ifcGuid";
import { Caller, ServiceError } from "../propiedades/service";
import { StoreError } from "../propiedades/store";
import type { Responsable } from "../propiedades/types";
import type { PropertiesStore } from "../propiedades/store";
import { formatValue } from "../propiedades/values";
import { documentoVacio } from "./doc";
import { numerar } from "./tree";
import type { ClienteIA } from "./ia/claude";
import { revisarFormulaMedicion } from "./actividadElementos";
import { FormulaError } from "./formula";
import { columnasMemoria, memoriaLimpia } from "./memoria";
import type { PresupuestoStore, StoredConfig } from "./store";
import {
  AtributoPropiedad,
  CamposModelo,
  VistaPendiente,
  VISTA_MINUTOS,
  MAX_ELEMENTOS_VISTA,
  CatalogoResponse,
  DocumentoResponse,
  ElementoActividad,
  ElementoVinculado,
  EstadoResponse,
  FORMULA,
  MAX_EDITORES,
  MAX_ELEMENTS_PER_REQUEST,
  MAX_IMPORT_ROWS,
  MAX_MODELOS_BIM,
  ModeloBim,
  OmniclassEntry,
  PresupuestoDoc,
  Programacion,
  ProgramacionResponse,
  ResumenElementos,
  RetiroPartida,
  EventoPaquete,
} from "./types";
import { idsDePartidas, UUID_RE, validarCamposModelo, validarProgramacion, validarColumnasMemoria, validarDocumento, validarInsumo, validarPartida } from "./validate";
import { claveRef, MAX_FUENTE_REF, type FilaRef, type FilaRefGuardada } from "./rendimientosRef";
import type { RevisionModelo } from "./versionModelo";
import { excesosRegla100 } from "./paquete";
import { cambioElementos, cambiosDocumento, insumosDePartida, motivoLimpio, type EntradaHistorial, type RegistroHistorial } from "./historial";

/** What the service needs from Trimble Connect besides the caller of the current project. */
export interface Deps {
  /** The Propiedades app's store, to read attribute values for the memoria de cantidades. */
  propiedades?: () => PropertiesStore;
  /** The caller as a member of another project; throws when they aren't one. */
  callerIn(projectId: string): Promise<Caller>;
  projectName(projectId: string): Promise<string>;
  /** The AI client, or null when the server has no key (ANTHROPIC_API_KEY). */
  ia?: () => ClienteIA | null;
  /** The platform project whose administrators set the AI quotas (PRESUPUESTO_IA_PROYECTO_GESTOR). */
  iaGestor?: string | null;
  /** The current time (tests fix it). */
  ahora?: () => Date;
  /** Read-only access to Inspección 360°'s validated states («Leer el avance de las fotos 360°»). */
  inspeccion360?: () => import("../lecturas/inspeccion360").LecturaInspeccion360;
  /** Read-only: which partidas Compras or Control de Obra keep by their id («Unir partidas repetidas»). */
  referenciasPartida?: () => import("../lecturas/referenciasPartida").LecturaReferenciasPartida;
}

export interface Ctx {
  projectId: string;
  caller: Caller;
  store: PresupuestoStore;
  deps: Deps;
}

const MAX_DOC_BYTES = 4_000_000;
const MAX_OMNICLASS = 5000;

function bad(message: string): never {
  throw new ServiceError(message, 400);
}

async function configDe(store: PresupuestoStore, projectId: string): Promise<StoredConfig> {
  return (await store.getConfig(projectId)) ?? { baseProjectId: projectId, baseProjectName: "", editores: [] };
}

/** Administrators, the people named editors, and members of the groups named editors. */
export async function esEditor(caller: Caller, editores: Responsable[]): Promise<boolean> {
  if (caller.isAdmin) return true;
  if (editores.some((r) => r.type === "user" && r.id === caller.id)) return true;
  const groups = editores.filter((r) => r.type === "group").map((r) => r.id);
  if (groups.length && caller.memberOfGroups) return (await caller.memberOfGroups(groups)).size > 0;
  return false;
}

/** Whether the caller can change the catalogs this project uses (they live in its base project). */
async function permisoBase(ctx: Ctx, config: StoredConfig): Promise<{ ok: boolean; note: string }> {
  if (config.baseProjectId === ctx.projectId) {
    const ok = await esEditor(ctx.caller, config.editores);
    return { ok, note: ok ? "" : "Solo los administradores y los editores del presupuesto modifican los catálogos." };
  }
  const nombre = config.baseProjectName || config.baseProjectId;
  const note = `Los catálogos son del proyecto base "${nombre}": los modifican sus administradores y editores.`;
  let enBase: Caller;
  try {
    enBase = await ctx.deps.callerIn(config.baseProjectId);
  } catch {
    return { ok: false, note };
  }
  const ok = await esEditor(enBase, (await configDe(ctx.store, config.baseProjectId)).editores);
  return { ok, note: ok ? "" : note };
}

/** Whether the caller may change the budget. */
export async function puedeEditar(ctx: Ctx): Promise<boolean> {
  const config = await configDe(ctx.store, ctx.projectId);
  return esEditor(ctx.caller, config.editores);
}

export async function requireEdit(ctx: Ctx): Promise<void> {
  if (!(await puedeEditar(ctx))) {
    throw new ServiceError("Solo los administradores del proyecto y los editores designados pueden modificar el presupuesto.", 403, "not-editor");
  }
}

/** The base project id, if the caller may change its catalogs. */
async function requireEditBase(ctx: Ctx): Promise<string> {
  const config = await configDe(ctx.store, ctx.projectId);
  const permiso = await permisoBase(ctx, config);
  if (!permiso.ok) throw new ServiceError(permiso.note, 403, "not-base-editor");
  return config.baseProjectId;
}

function storeErrors(err: unknown): never {
  if (err instanceof StoreError && err.message === "duplicate-code") {
    throw new ServiceError("Ya existe otro registro con ese código en el catálogo. Los códigos no se pueden repetir.", 409, "duplicate-code");
  }
  throw err;
}

// ---------------------------------------------------------------- state and configuration

export async function getEstado(ctx: Ctx): Promise<EstadoResponse> {
  const config = await configDe(ctx.store, ctx.projectId);
  const [canEdit, base] = await Promise.all([esEditor(ctx.caller, config.editores), permisoBase(ctx, config)]);
  return {
    projectId: ctx.projectId,
    config: { ...config, memoriaColumnas: columnasMemoria(config.memoriaColumnas) },
    esBasePropia: config.baseProjectId === ctx.projectId,
    isAdmin: ctx.caller.isAdmin,
    canEdit,
    canEditBase: base.ok,
    baseNote: base.note,
    user: { id: ctx.caller.id, name: ctx.caller.name },
  };
}

function readEditores(value: unknown): Responsable[] {
  if (!Array.isArray(value)) bad("Los editores deben ser una lista.");
  if (value.length > MAX_EDITORES) bad(`Máximo ${MAX_EDITORES} editores.`);
  const seen = new Set<string>();
  const out: Responsable[] = [];
  for (const v of value) {
    const r = v as Partial<Responsable> | null;
    if (!r || (r.type !== "user" && r.type !== "group") || typeof r.id !== "string" || !r.id || r.id.length > 100) {
      bad("Editor no válido.");
    }
    const key = `${r.type}:${r.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ type: r.type, id: r.id, name: typeof r.name === "string" ? r.name.slice(0, 200) : r.id });
  }
  return out;
}

/** Administrators choose the editors and the base project (they must belong to it). */
export async function updateConfig(ctx: Ctx, body: unknown): Promise<EstadoResponse> {
  const o = (body ?? {}) as { baseProjectId?: unknown; editores?: unknown; memoriaColumnas?: unknown };
  const config = await configDe(ctx.store, ctx.projectId);
  if ((o.baseProjectId !== undefined || o.editores !== undefined) && !ctx.caller.isAdmin) {
    throw new ServiceError("Solo los administradores del proyecto cambian esta configuración.", 403, "not-admin");
  }
  if (o.memoriaColumnas !== undefined && !(await esEditor(ctx.caller, config.editores))) {
    throw new ServiceError("Solo los administradores y editores del presupuesto cambian las columnas de la memoria.", 403, "not-editor");
  }
  const next: StoredConfig = { ...config };
  if (o.editores !== undefined) next.editores = readEditores(o.editores);
  if (o.memoriaColumnas !== undefined) next.memoriaColumnas = validarColumnasMemoria(o.memoriaColumnas);
  if (o.baseProjectId !== undefined) {
    const raw = typeof o.baseProjectId === "string" ? o.baseProjectId.trim() : "";
    const base = raw || ctx.projectId;
    if (!isValidProjectId(base)) bad("El id del proyecto base no es válido.");
    if (base === ctx.projectId) {
      next.baseProjectId = ctx.projectId;
      next.baseProjectName = "";
    } else if (base !== config.baseProjectId) {
      // Linking shares the base's catalogs (and prices) with this project's team:
      // only someone who maintains the base can do it.
      let enBase: Caller;
      try {
        enBase = await ctx.deps.callerIn(base);
      } catch {
        throw new ServiceError(
          "No se pudo abrir ese proyecto con tu usuario: para usarlo como base de catálogos debes ser miembro de él.",
          403,
          "not-base-member"
        );
      }
      if (!(await esEditor(enBase, (await configDe(ctx.store, base)).editores))) {
        throw new ServiceError(
          "Para usar ese proyecto como base debes ser administrador o editor del presupuesto en él (así nadie comparte sus precios sin permiso).",
          403,
          "not-base-editor"
        );
      }
      next.baseProjectId = base;
      next.baseProjectName = await ctx.deps.projectName(base).catch(() => "");
    }
  }
  await ctx.store.saveConfig(ctx.projectId, next, ctx.caller.name);
  return getEstado(ctx);
}

// ---------------------------------------------------------------- catalogs

export async function getCatalogo(ctx: Ctx): Promise<CatalogoResponse> {
  const { baseProjectId } = await configDe(ctx.store, ctx.projectId);
  const [insumos, partidas, omniclass] = await Promise.all([
    ctx.store.listInsumos(baseProjectId),
    ctx.store.listPartidas(baseProjectId),
    ctx.store.listOmniclass(baseProjectId),
  ]);
  return { baseProjectId, insumos, partidas, omniclass };
}

function rows(body: unknown, key: string): unknown[] {
  const list = (body as Record<string, unknown> | null)?.[key];
  if (!Array.isArray(list) || list.length === 0) bad("No hay nada que guardar.");
  if (list.length > MAX_IMPORT_ROWS) bad(`Máximo ${MAX_IMPORT_ROWS} registros por envío.`);
  return list;
}

function rowId(value: unknown): string {
  const id = (value as { id?: unknown } | null)?.id;
  if (typeof id !== "string" || !UUID_RE.test(id)) bad("Registro sin id válido.");
  return id.toLowerCase();
}

function sinCodigosRepetidos(list: { codigo: string }[]) {
  const seen = new Set<string>();
  for (const r of list) {
    const key = r.codigo.trim().toLowerCase();
    if (!key) continue;
    if (seen.has(key)) bad(`El código "${r.codigo}" está repetido.`);
    seen.add(key);
  }
}

export async function guardarInsumos(ctx: Ctx, body: unknown): Promise<{ guardados: number }> {
  const baseId = await requireEditBase(ctx);
  const list = rows(body, "insumos").map((r, i) => ({ id: rowId(r), ...validarInsumo(r, `Insumo ${i + 1}`) }));
  sinCodigosRepetidos(list);
  try {
    return { guardados: await ctx.store.saveInsumos(baseId, list, ctx.caller.name) };
  } catch (err) {
    storeErrors(err);
  }
}

export async function guardarPartidas(ctx: Ctx, body: unknown): Promise<{ guardados: number }> {
  const baseId = await requireEditBase(ctx);
  const list = rows(body, "partidas").map((r, i) => {
    const id = rowId(r);
    const p = validarPartida(r, `Partida ${i + 1}`);
    if (p.componentes.some((c) => c.tipo === "subpartida" && c.id === id)) bad(`"${p.descripcion}" no puede ser subpartida de sí misma.`);
    return { id, ...p };
  });
  sinCodigosRepetidos(list);
  try {
    return { guardados: await ctx.store.savePartidas(baseId, list, ctx.caller.name) };
  } catch (err) {
    storeErrors(err);
  }
}

function enUso(nombre: string, partidas: { descripcion: string }[]): never {
  const lista = partidas.slice(0, 3).map((p) => `"${p.descripcion}"`).join(", ");
  throw new ServiceError(
    `${nombre} se usa en ${partidas.length === 20 ? "20 o más" : partidas.length} partida(s) del catálogo (${lista}${partidas.length > 3 ? "..." : ""}). Quítalo de ellas antes de eliminarlo.`,
    409,
    "in-use"
  );
}

export async function eliminarInsumo(ctx: Ctx, id: string): Promise<void> {
  const baseId = await requireEditBase(ctx);
  if (!UUID_RE.test(id)) bad("Id no válido.");
  const usan = await ctx.store.partidasQueUsan(baseId, id);
  if (usan.length) enUso("El insumo", usan);
  if (!(await ctx.store.deleteInsumo(baseId, id))) throw new ServiceError("El insumo no existe en el catálogo.", 404);
}

export async function eliminarPartida(ctx: Ctx, id: string): Promise<void> {
  const baseId = await requireEditBase(ctx);
  if (!UUID_RE.test(id)) bad("Id no válido.");
  const usan = (await ctx.store.partidasQueUsan(baseId, id)).filter((p) => p.id !== id);
  if (usan.length) enUso("La partida", usan);
  if (!(await ctx.store.deletePartida(baseId, id))) throw new ServiceError("La partida no existe en el catálogo.", 404);
}

// ---------------------------------------------------------------- reference rendimientos

/** The base project's reference rendimientos, and whether the caller may change them. */
export async function getRendimientosRef(ctx: Ctx): Promise<{ filas: FilaRefGuardada[]; puedeEditar: boolean; nota: string }> {
  const config = await configDe(ctx.store, ctx.projectId);
  const [filas, permiso] = await Promise.all([ctx.store.listRendimientosRef(config.baseProjectId), permisoBase(ctx, config)]);
  return { filas, puedeEditar: permiso.ok, nota: permiso.note };
}

/** { filas: [{ fuente, codigo, descripcion, unidad, rendimiento, jornada, cuadrilla }] }: adds or updates reference rows. */
export async function guardarRendimientosRef(ctx: Ctx, body: unknown): Promise<{ guardados: number }> {
  const baseId = await requireEditBase(ctx);
  const vistas = new Set<string>();
  const list = rows(body, "filas").map((v, i) => {
    const o = (v ?? {}) as Record<string, unknown>;
    const what = `Fila ${i + 1}`;
    const str = (x: unknown, campo: string, max: number, requerido = false) => {
      const s = typeof x === "string" ? x.replace(/\s+/g, " ").trim() : x === undefined || x === null ? "" : bad(`${what}: ${campo} no válido.`);
      if (requerido && !s) bad(`${what}: falta ${campo}.`);
      if (s.length > max) bad(`${what}: ${campo} demasiado largo.`);
      return s;
    };
    const n = (x: unknown, campo: string, max: number) => {
      if (typeof x !== "number" || !Number.isFinite(x) || x <= 0 || x > max) bad(`${what}: ${campo} no válido.`);
      return x;
    };
    const f: FilaRef = {
      fuente: str(o.fuente, "la fuente", MAX_FUENTE_REF, true),
      codigo: str(o.codigo, "el código", 60),
      descripcion: str(o.descripcion, "la descripción", 300, true),
      unidad: str(o.unidad, "la unidad", 20, true),
      rendimiento: n(o.rendimiento, "el rendimiento", 1e9),
      jornada: n(o.jornada ?? 8, "la jornada", 24),
      cuadrilla: str(o.cuadrilla, "la cuadrilla", 200),
    };
    const clave = claveRef(f);
    if (vistas.has(`${f.fuente}|${clave}`)) bad(`${what}: «${f.descripcion}» está repetida.`);
    vistas.add(`${f.fuente}|${clave}`);
    return { ...f, clave };
  });
  return { guardados: await ctx.store.saveRendimientosRef(baseId, list, ctx.caller.name) };
}

/** { fuente, activo }: activates or deactivates a source (it is never deleted). */
export async function activarFuenteRef(ctx: Ctx, body: unknown): Promise<{ ok: true }> {
  const baseId = await requireEditBase(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  if (typeof o.fuente !== "string" || !o.fuente.trim() || o.fuente.length > MAX_FUENTE_REF) bad("Fuente no válida.");
  if (typeof o.activo !== "boolean") bad("Indica si la fuente queda activa.");
  await ctx.store.activarFuenteRef(baseId, o.fuente, o.activo, ctx.caller.name);
  return { ok: true };
}

export async function guardarOmniclass(ctx: Ctx, body: unknown): Promise<{ guardados: number }> {
  const baseId = await requireEditBase(ctx);
  const list = (body as { entradas?: unknown } | null)?.entradas;
  if (!Array.isArray(list) || list.length === 0) bad("No hay códigos que importar.");
  if (list.length > MAX_OMNICLASS) bad(`Máximo ${MAX_OMNICLASS} códigos por envío.`);
  const entradas: OmniclassEntry[] = list.map((v) => {
    const o = (v ?? {}) as { codigo?: unknown; titulo?: unknown };
    const codigo = typeof o.codigo === "string" ? o.codigo.trim() : "";
    const titulo = typeof o.titulo === "string" ? o.titulo.trim() : "";
    if (!codigo || codigo.length > 60 || !titulo || titulo.length > 300) bad(`Código OmniClass no válido: "${codigo}".`);
    return { codigo, titulo };
  });
  const unicos = [...new Map(entradas.map((e) => [e.codigo, e])).values()];
  return { guardados: await ctx.store.saveOmniclass(baseId, unicos) };
}

// ---------------------------------------------------------------- the budget

export async function getDocumento(ctx: Ctx): Promise<DocumentoResponse> {
  const stored = await ctx.store.getDocumento(ctx.projectId);
  if (!stored) return { doc: documentoVacio(), version: 0, updatedAt: null, updatedBy: null };
  return { doc: stored.data as PresupuestoDoc, version: stored.version, updatedAt: stored.updatedAt, updatedBy: stored.updatedBy };
}

export async function guardarDocumento(ctx: Ctx, body: unknown): Promise<{ version: number; historial: boolean }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { doc?: unknown; version?: unknown; motivo?: unknown };
  if (!Number.isInteger(o.version) || (o.version as number) < 0) bad("Falta la versión del presupuesto.");
  const doc = validarDocumento(o.doc);
  if (JSON.stringify(doc).length > MAX_DOC_BYTES) bad("El presupuesto es demasiado grande para guardarlo de una vez.");
  // The version being replaced, to record what this save changes (only if it is still the one saved).
  const previo = await ctx.store.getDocumento(ctx.projectId);
  const anterior = previo && previo.version === o.version ? (previo.data as PresupuestoDoc) : null;
  const result = await ctx.store.saveDocumento(ctx.projectId, doc, o.version as number, ctx.caller.name);
  if (result === "conflict") {
    throw new ServiceError(
      "Otra persona guardó el presupuesto mientras lo editabas. Tus cambios siguen en pantalla: recarga para ver los suyos y vuelve a aplicarlos.",
      409,
      "version-conflict"
    );
  }
  const historial = await registrarHistorial(ctx, cambiosDocumento(anterior, doc), motivoLimpio(o.motivo), result);
  return { version: result, historial };
}

/**
 * Adds entries to the change history. The budget is already saved when this
 * runs, so a failure (e.g. the table isn't created yet) doesn't undo it: it
 * answers false and the screen says the history wasn't recorded.
 */
async function registrarHistorial(ctx: Ctx, entradas: EntradaHistorial[], motivo: string | null, version: number | null): Promise<boolean> {
  if (!entradas.length) return true;
  try {
    await ctx.store.addHistorial(ctx.projectId, entradas, { motivo, version, user: ctx.caller.name });
    return true;
  } catch (err) {
    console.error("presupuesto: no se registró el historial", err);
    return false;
  }
}

const MAX_HISTORIAL = 200;

/** A partida's change history and the price changes of its resources, newest first (any member of the project). */
export async function getHistorial(ctx: Ctx, itemId: unknown): Promise<{ registros: RegistroHistorial[] }> {
  if (typeof itemId !== "string" || !ITEM_ID(itemId)) bad("Falta la partida.");
  const stored = await ctx.store.getDocumento(ctx.projectId);
  let insumoIds: string[] = [];
  for (const sp of (stored?.data as PresupuestoDoc | undefined)?.subpresupuestos ?? []) {
    const p = sp.items.find((i) => i.id === itemId);
    if (p?.tipo === "partida") insumoIds = insumosDePartida(p);
  }
  return { registros: await ctx.store.listHistorial(ctx.projectId, { itemId, insumoIds, limite: MAX_HISTORIAL }) };
}

// ---------------------------------------------------------------- schedule

const MAX_PROGRAMACION_BYTES = 2_000_000;

/** The schedule (Gantt) of the budget; null until it is first saved. */
export async function getProgramacion(ctx: Ctx): Promise<ProgramacionResponse> {
  const stored = await ctx.store.getProgramacion(ctx.projectId);
  if (!stored) return { programacion: null, version: 0, updatedAt: null, updatedBy: null };
  return { programacion: stored.data as Programacion, version: stored.version, updatedAt: stored.updatedAt, updatedBy: stored.updatedBy };
}

export async function guardarProgramacion(ctx: Ctx, body: unknown): Promise<{ version: number }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { programacion?: unknown; version?: unknown };
  if (!Number.isInteger(o.version) || (o.version as number) < 0) bad("Falta la versión de la programación.");
  const programacion = validarProgramacion(o.programacion);
  if (JSON.stringify(programacion).length > MAX_PROGRAMACION_BYTES) bad("La programación es demasiado grande para guardarla de una vez.");
  const previo = await ctx.store.getProgramacion(ctx.projectId);
  const antes = previo ? (previo.data as Programacion) : null;
  const excesos = excesosRegla100(antes, programacion);
  if (excesos.length) {
    const cuantas = excesos.length === 1 ? "una partida quedaría" : `${excesos.length} partidas quedarían`;
    bad(`Regla del 100 %: ${cuantas} por encima de 100 % (hasta ${Math.max(...excesos.map((e) => e.pct))} %). Bájele el % en algún paquete antes de guardar.`);
  }
  // Who took a partida out is whoever saves it now, not what the browser says.
  const clave = (a: string, r: RetiroPartida) => `${a}|${r.partida}|${r.fecha}|${r.motivo}`;
  const yaEstaban = new Set((antes?.actividades ?? []).flatMap((a) => (a.retiros ?? []).map((r) => clave(a.id, r))));
  for (const a of programacion.actividades ?? []) for (const r of a.retiros ?? []) if (!yaEstaban.has(clave(a.id, r))) r.por = ctx.caller.name;
  // The same for the packages' history and their annulment.
  const claveEv = (a: string, e: EventoPaquete) => [a, e.accion, e.fecha, e.partida, e.antes, e.despues, e.motivo, e.texto].join("|");
  const paquetesAntes = [...(antes?.actividades ?? []), ...(antes?.anuladas ?? [])];
  const eventosAntes = new Set(paquetesAntes.flatMap((a) => (a.historial ?? []).map((e) => claveEv(a.id, e))));
  for (const a of [...(programacion.actividades ?? []), ...(programacion.anuladas ?? [])]) {
    for (const e of a.historial ?? []) if (!eventosAntes.has(claveEv(a.id, e))) e.por = ctx.caller.name;
  }
  const anuladasAntes = new Set((antes?.anuladas ?? []).map((a) => `${a.id}|${a.anulacion.fecha}|${a.anulacion.motivo}`));
  for (const a of programacion.anuladas ?? []) if (!anuladasAntes.has(`${a.id}|${a.anulacion.fecha}|${a.anulacion.motivo}`)) a.anulacion.por = ctx.caller.name;
  const result = await ctx.store.saveProgramacion(ctx.projectId, programacion, o.version as number, ctx.caller.name);
  if (result === "conflict") {
    throw new ServiceError(
      "Otra persona guardó la programación mientras la editabas. Tus cambios siguen en pantalla: recarga para ver los suyos y vuelve a aplicarlos.",
      409,
      "version-conflict"
    );
  }
  return { version: result };
}

// ---------------------------------------------------------------- model elements

export async function getResumen(ctx: Ctx): Promise<ResumenElementos> {
  const [mediciones, resumen] = await Promise.all([ctx.store.listMediciones(ctx.projectId), ctx.store.resumenElementos(ctx.projectId)]);
  return { mediciones, resumen };
}

function stringList(value: unknown, what: string, check: (s: string) => boolean): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) bad(`${what}: se esperaba una lista.`);
  if (value.length > MAX_ELEMENTS_PER_REQUEST) bad(`${what}: máximo ${MAX_ELEMENTS_PER_REQUEST} por consulta.`);
  for (const v of value) if (typeof v !== "string" || !check(v)) bad(`${what}: valor no válido.`);
  return [...new Set(value as string[])];
}

const ITEM_ID = (s: string) => /^[A-Za-z0-9-]{1,64}$/.test(s);

export async function consultarElementos(ctx: Ctx, body: unknown): Promise<{ elementos: ElementoVinculado[] }> {
  const o = (body ?? {}) as { itemIds?: unknown; ifcGuids?: unknown };
  const itemIds = stringList(o.itemIds, "Partidas", ITEM_ID);
  const ifcGuids = stringList(o.ifcGuids, "Elementos", isIfcGuid);
  const elementos = [
    ...(itemIds.length ? await ctx.store.getElementos(ctx.projectId, { itemIds }) : []),
    ...(ifcGuids.length ? await ctx.store.getElementos(ctx.projectId, { ifcGuids }) : []),
  ];
  return { elementos: await conValoresDePropiedades(ctx, elementos) };
}

/**
 * { itemIds }: which of these partidas another extension keeps by its id (a Compras requisition
 * line, a Control de Obra measurement): «Unir partidas repetidas» never removes one of those rows.
 */
export async function usosDePartidas(ctx: Ctx, body: unknown): Promise<{ usos: Record<string, { compras: number; obra: number }> }> {
  const o = (body ?? {}) as { itemIds?: unknown };
  const itemIds = stringList(o.itemIds, "Partidas", ITEM_ID);
  if (!itemIds.length) return { usos: {} };
  const lectura = ctx.deps.referenciasPartida?.();
  // Without it nothing could tell a used row apart: the join is refused rather than risked.
  if (!lectura) throw new ServiceError("No se pudo revisar si Compras o Control de Obra usan estas partidas. Intente de nuevo más tarde.", 503);
  return { usos: await lectura.usos(ctx.projectId, itemIds) };
}

/** Leaves, for this user's viewer panel, the elements they asked to see in 3D (any member of the project may). */
export async function pedirVista(ctx: Ctx, body: unknown): Promise<{ elementos: number }> {
  const o = (body ?? {}) as { itemId?: unknown; elementos?: unknown };
  if (typeof o.itemId !== "string" || !ITEM_ID(o.itemId)) bad("Falta la partida.");
  if (!Array.isArray(o.elementos) || o.elementos.length === 0) bad("No hay elementos que mostrar.");
  if (o.elementos.length > MAX_ELEMENTOS_VISTA) bad(`Máximo ${MAX_ELEMENTOS_VISTA} elementos a la vez.`);
  const elementos = o.elementos.map((v) => {
    const e = (v ?? {}) as { ifcGuid?: unknown; modelId?: unknown };
    if (typeof e.ifcGuid !== "string" || !isIfcGuid(e.ifcGuid)) bad("Elemento sin IFCGUID válido.");
    if (typeof e.modelId !== "string" || !e.modelId || e.modelId.length > 100) bad("Elemento sin modelo.");
    return { ifcGuid: e.ifcGuid, modelId: e.modelId };
  });
  await ctx.store.saveVista(ctx.projectId, ctx.caller.id, { tarea: "ver", itemId: o.itemId, elementos });
  return { elementos: elementos.length };
}

/**
 * Asks the viewer panel to update the memoria de cantidades of every partida
 * the next time this user opens it (only the viewer can read the models).
 * Answers which model to open the viewer with: the one with most elements.
 */
export async function pedirActualizacionMemoria(ctx: Ctx): Promise<{ modelId: string; modelos: number; elementos: number }> {
  await requireEdit(ctx);
  const usados = [...(await ctx.store.modelosUsados(ctx.projectId))].sort((a, b) => b.elementos - a.elementos);
  if (usados.length === 0) bad("Todavía no hay elementos del modelo asociados a ninguna partida.");
  await ctx.store.saveVista(ctx.projectId, ctx.caller.id, { tarea: "memoria", itemId: "", elementos: [] });
  return { modelId: usados[0].modelId, modelos: usados.length, elementos: usados.reduce((sum, m) => sum + m.elementos, 0) };
}

/**
 * The model files with elements linked to the budget, most linked first, with
 * their name and version from Trimble Connect (`detalle`; null when the file
 * can't be read any more).
 */
export async function modelosBim(ctx: Ctx, detalle: (fileId: string) => Promise<{ nombre: string; versionId: string } | null>): Promise<{ modelos: ModeloBim[] }> {
  const usados = [...(await ctx.store.modelosUsados(ctx.projectId))].sort((a, b) => b.elementos - a.elementos).slice(0, MAX_MODELOS_BIM);
  const modelos = await Promise.all(
    usados.map(async (u): Promise<ModeloBim | null> => {
      const d = await detalle(u.modelId).catch(() => null);
      return d ? { fileId: u.modelId, versionId: d.versionId, nombre: d.nombre, elementos: u.elementos, esIfc: /\.ifc$/i.test(d.nombre) } : null;
    })
  );
  return { modelos: modelos.filter((m): m is ModeloBim => m !== null) };
}

/** What this user asked to see in 3D, once (it is removed when read), if it is recent. */
export async function tomarVista(ctx: Ctx): Promise<{ vista: VistaPendiente | null }> {
  try {
    return { vista: await ctx.store.takeVista(ctx.projectId, ctx.caller.id, VISTA_MINUTOS) };
  } catch {
    return { vista: null }; // nothing pending, or the table isn't there until supabase/presupuesto.sql is run again
  }
}

/** The attributes of the Propiedades app that can be columns of the memoria de cantidades. */
export async function getAtributos(ctx: Ctx): Promise<{ atributos: AtributoPropiedad[]; modelo: CamposModelo | null }> {
  let atributos: AtributoPropiedad[] = [];
  try {
    const defs = await ctx.deps.propiedades?.().listDefinitions(ctx.projectId);
    atributos = (defs ?? []).filter((d) => d.active).map((d) => ({ id: d.id, title: d.title, dataType: d.dataType }));
  } catch {
    // Propiedades is optional
  }
  let modelo: CamposModelo | null = null;
  try {
    modelo = await ctx.store.getCamposModelo(ctx.projectId);
  } catch {
    // Not read yet, or the table isn't there until supabase/presupuesto.sql is run again
  }
  return { atributos, modelo };
}

/** Saves the properties of the models loaded in the viewer (read there), to pick columns from the project's menu. */
export async function guardarCamposModelo(ctx: Ctx, body: unknown): Promise<{ guardadas: number }> {
  await requireEdit(ctx);
  const data = validarCamposModelo(body);
  if (data.campos.length === 0) bad("No se encontraron propiedades en los modelos.");
  await ctx.store.saveCamposModelo(ctx.projectId, data, ctx.caller.name);
  return { guardadas: data.campos.length };
}

/** Adds, to each element, the current values of the Propiedades attributes chosen as columns. */
async function conValoresDePropiedades(ctx: Ctx, elementos: ElementoVinculado[]): Promise<ElementoVinculado[]> {
  const columnas = columnasMemoria((await configDe(ctx.store, ctx.projectId)).memoriaColumnas).filter((c) => c.fuente === "propiedad");
  if (!columnas.length || !elementos.length || !ctx.deps.propiedades) return elementos;
  try {
    const store = ctx.deps.propiedades();
    const defs = new Map((await store.listDefinitions(ctx.projectId)).map((d) => [d.id, d]));
    const valores = await store.getValues(ctx.projectId, [...new Set(elementos.map((e) => e.ifcGuid))]);
    const porClave = new Map(valores.map((v) => [`${v.ifcGuid}|${v.attributeId}`, v.value]));
    return elementos.map((e) => {
      const memoria = { ...(e.memoria ?? {}) };
      for (const c of columnas) {
        const def = defs.get(c.clave);
        const v = porClave.get(`${e.ifcGuid}|${c.clave}`);
        memoria[c.id] = def && v !== undefined ? formatValue(def.dataType, v) : "";
      }
      return { ...e, memoria };
    });
  } catch {
    return elementos; // the Propiedades data is optional: without it those columns stay empty
  }
}

async function requirePartidaGuardada(ctx: Ctx, itemId: unknown): Promise<string> {
  if (typeof itemId !== "string" || !ITEM_ID(itemId)) bad("Falta la partida.");
  const stored = await ctx.store.getDocumento(ctx.projectId);
  if (!stored || !idsDePartidas(stored.data as PresupuestoDoc).has(itemId)) {
    bad("Esa partida no está en el presupuesto guardado. Guarda el presupuesto en el menú del proyecto y vuelve a intentarlo.");
  }
  return itemId;
}

export async function guardarElementos(ctx: Ctx, body: unknown): Promise<{ ok: true; historial: boolean }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { itemId?: unknown; upsert?: unknown; remove?: unknown; motivo?: unknown };
  const itemId = await requirePartidaGuardada(ctx, o.itemId);
  const nombre = await nombrePartidaGuardada(ctx, itemId);
  const upsertRaw = o.upsert ?? [];
  if (!Array.isArray(upsertRaw)) bad("Elementos: se esperaba una lista.");
  if (upsertRaw.length > MAX_ELEMENTS_PER_REQUEST) bad(`Máximo ${MAX_ELEMENTS_PER_REQUEST} elementos por envío.`);
  const upsert = upsertRaw.map((v) => {
    const e = (v ?? {}) as { ifcGuid?: unknown; modelId?: unknown; cantidad?: unknown; memoria?: unknown };
    if (typeof e.ifcGuid !== "string" || !isIfcGuid(e.ifcGuid)) bad("Elemento sin IFCGUID válido.");
    if (typeof e.modelId !== "string" || !e.modelId || e.modelId.length > 100) bad("Elemento sin modelo.");
    const cantidad = e.cantidad === null || e.cantidad === undefined ? null : Number(e.cantidad);
    if (cantidad !== null && !Number.isFinite(cantidad)) bad("Cantidad de elemento no válida.");
    return { ifcGuid: e.ifcGuid, modelId: e.modelId, cantidad, memoria: memoriaLimpia(e.memoria) };
  });
  const remove = stringList(o.remove, "Quitar", isIfcGuid);
  await ctx.store.saveElementos(ctx.projectId, itemId, upsert, remove, ctx.caller.name);
  const historial = await registrarHistorial(ctx, cambioElementos(itemId, nombre, upsert.length, remove.length), motivoLimpio(o.motivo), null);
  return { ok: true, historial };
}

/** "2.1 SUMINISTRO DE CONCRETO" as the saved budget numbers it (for the history). */
async function nombrePartidaGuardada(ctx: Ctx, itemId: string): Promise<string> {
  const stored = await ctx.store.getDocumento(ctx.projectId);
  for (const sp of (stored?.data as PresupuestoDoc | undefined)?.subpresupuestos ?? []) {
    const numeros = numerar(sp.items);
    const i = sp.items.findIndex((x) => x.id === itemId);
    if (i >= 0) return `${numeros[i]} ${sp.items[i].descripcion}`.slice(0, 300);
  }
  return itemId;
}

/** The elements of some activities, or the activities of some elements (any member of the project). */
export async function consultarElementosActividad(ctx: Ctx, body: unknown): Promise<{ elementos: ElementoActividad[] }> {
  const o = (body ?? {}) as { actividadIds?: unknown; ifcGuids?: unknown };
  const actividadIds = stringList(o.actividadIds, "Actividades", ITEM_ID);
  const ifcGuids = stringList(o.ifcGuids, "Elementos", isIfcGuid);
  if (actividadIds.length + ifcGuids.length > MAX_ELEMENTS_PER_REQUEST) bad(`Máximo ${MAX_ELEMENTS_PER_REQUEST} por consulta.`);
  return { elementos: await ctx.store.getElementosActividad(ctx.projectId, { actividadIds, ifcGuids }) };
}

/** { actividadId, upsert: [{ ifcGuid, modelId }], remove: [ifcGuid] }: the model elements an activity builds. */
export async function guardarElementosActividad(ctx: Ctx, body: unknown): Promise<{ ok: true }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { actividadId?: unknown; upsert?: unknown; remove?: unknown };
  if (typeof o.actividadId !== "string" || !ITEM_ID(o.actividadId)) bad("Falta la actividad.");
  const actividadId = o.actividadId;
  const stored = await ctx.store.getProgramacion(ctx.projectId);
  const actividades = (stored?.data as Programacion | undefined)?.actividades ?? [];
  if (!actividades.some((a) => a.id === actividadId)) {
    bad("Esa actividad no está en la programación guardada. Guarda la programación y vuelve a intentarlo.");
  }
  const upsertRaw = o.upsert ?? [];
  if (!Array.isArray(upsertRaw)) bad("Elementos: se esperaba una lista.");
  if (upsertRaw.length > MAX_ELEMENTS_PER_REQUEST) bad(`Máximo ${MAX_ELEMENTS_PER_REQUEST} elementos por envío.`);
  const upsert = upsertRaw.map((v) => {
    const e = (v ?? {}) as { ifcGuid?: unknown; modelId?: unknown };
    if (typeof e.ifcGuid !== "string" || !isIfcGuid(e.ifcGuid)) bad("Elemento sin IFCGUID válido.");
    if (typeof e.modelId !== "string" || !e.modelId || e.modelId.length > 100) bad("Elemento sin modelo.");
    return { ifcGuid: e.ifcGuid, modelId: e.modelId };
  });
  const remove = stringList(o.remove, "Quitar", isIfcGuid);
  if (remove.length > MAX_ELEMENTS_PER_REQUEST) bad(`Máximo ${MAX_ELEMENTS_PER_REQUEST} elementos por envío.`);
  await ctx.store.saveElementosActividad(ctx.projectId, actividadId, upsert, remove, ctx.caller.name);
  return { ok: true };
}

// ---------------------------------------------------------------- new model versions (phase 8)

const MAX_MODELOS_REVISION = 30;
const MODEL_ID = (s: string) => s.length > 0 && s.length <= 100;

/** { modelIds }: the reviewed versions and every link (to partidas and activities) of these models (any member). */
export async function revisionModelos(
  ctx: Ctx,
  body: unknown
): Promise<{ revisiones: RevisionModelo[]; elementos: ElementoVinculado[]; actividades: ElementoActividad[] }> {
  const modelIds = stringList((body as { modelIds?: unknown } | null)?.modelIds, "Modelos", MODEL_ID);
  if (modelIds.length === 0) bad("Elige al menos un modelo.");
  if (modelIds.length > MAX_MODELOS_REVISION) bad(`Máximo ${MAX_MODELOS_REVISION} modelos.`);
  const [revisiones, elementos, actividades] = await Promise.all([
    ctx.store.listModelosRevisados(ctx.projectId),
    ctx.store.getElementos(ctx.projectId, { modelIds }),
    ctx.store.getElementosActividad(ctx.projectId, { modelIds }),
  ]);
  const enModelos = new Set(modelIds);
  return { revisiones: revisiones.filter((r) => enModelos.has(r.modelId)), elementos, actividades };
}

/** { modelId, versionId, resumen }: a person reviewed what a model's version changes. */
export async function marcarModeloRevisado(ctx: Ctx, body: unknown): Promise<{ ok: true }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { modelId?: unknown; versionId?: unknown; resumen?: unknown };
  if (typeof o.modelId !== "string" || !MODEL_ID(o.modelId)) bad("Falta el modelo.");
  if (typeof o.versionId !== "string" || !MODEL_ID(o.versionId)) bad("Falta la versión del modelo.");
  const resumen: Record<string, number> = {};
  const r = (o.resumen ?? {}) as Record<string, unknown>;
  for (const k of ["faltanPartidas", "faltanActividades", "cantidades", "reparto", "datos"]) {
    const v = r[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1e7) resumen[k] = v;
  }
  await ctx.store.saveModeloRevisado(ctx.projectId, o.modelId, o.versionId, resumen, ctx.caller.name);
  return { ok: true };
}

export async function guardarMedicion(ctx: Ctx, body: unknown): Promise<{ ok: true }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as { itemId?: unknown; campo?: unknown; campoLabel?: unknown; unidad?: unknown; formula?: unknown };
  const itemId = await requirePartidaGuardada(ctx, o.itemId);
  if (o.campo !== null && (typeof o.campo !== "string" || !o.campo || o.campo.length > 300)) bad("Medición no válida.");
  // A formula only goes with campo = FORMULA, and then it is required.
  let formula = null;
  if (o.campo === FORMULA) {
    try {
      formula = revisarFormulaMedicion(o.formula);
    } catch (err) {
      if (err instanceof FormulaError) bad(err.message);
      throw err;
    }
  }
  await ctx.store.saveMedicion(
    ctx.projectId,
    {
      itemId,
      formula,
      campo: o.campo as string | null,
      campoLabel: typeof o.campoLabel === "string" ? o.campoLabel.slice(0, 300) : "",
      unidad: typeof o.unidad === "string" ? o.unidad.slice(0, 20) : "",
    },
    ctx.caller.name
  );
  return { ok: true };
}
