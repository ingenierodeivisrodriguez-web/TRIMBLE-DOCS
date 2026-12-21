// The assistant's rules: who uses it (the budget's editors), who sets its
// quota (the administrators of the platform's "gestor" project), what each
// call costs, and drafts that only reach the budget when a person accepts them.
import { isValidProjectId } from "../../access";
import { ServiceError } from "../../propiedades/service";
import { redondear } from "../calc";
import { JORNADA } from "../doc";
import { plegar } from "../format";
import { Ctx, requireEdit, puedeEditar } from "../service";
import { MAX_ASIGNACIONES, TipoInsumo, TIPOS_INSUMO } from "../types";
import { claveLinea, ESQUEMA_APU, leerApu, MAX_CUADRILLA, maxTokensApu, mensajeApu, SISTEMA_APU, VERSION_PROMPT_APU } from "./apu";
import { ESQUEMA_CHAT, leerChat, mensajeChat, presupuestoComoDatos, SISTEMA_CHAT, VERSION_PROMPT_CHAT } from "./chat";
import { ESQUEMA_CHAT_PROG, leerChatProg, mensajeChatProg, programacionComoDatos, SISTEMA_CHAT_PROG, VERSION_PROMPT_CHAT_PROG } from "./chatProgramacion";
import { errorDeIA, RespuestaIA } from "./claude";
import {
  ESQUEMA_SECUENCIA,
  leerSecuencia,
  MAX_ACTIVIDADES_SECUENCIA_IA,
  maxTokensSecuencia,
  MAX_INSTRUCCION_IA,
  mensajeSecuencia,
  SISTEMA_SECUENCIA,
  VERSION_PROMPT_SECUENCIA,
  type ActividadSecuenciaIA,
  type SugerenciaSecuencia,
} from "./secuencia";
import { ESQUEMA_PROGRAMA, leerPrograma, MAX_NIVELES_MODELO, maxTokensPrograma, mensajePrograma, SISTEMA_PROGRAMA, VERSION_PROMPT_PROGRAMA } from "./programa";
import {
  ESQUEMA_PARTIDAS_BIM,
  GrupoBimIA,
  leerPartidasBim,
  MAX_GRUPOS_BIM_IA,
  MAX_PARTIDAS_BIM_IA,
  maxTokensPartidasBim,
  mensajePartidasBim,
  PartidaBimIA,
  PropuestaPartidaBim,
  SISTEMA_PARTIDAS_BIM,
  VERSION_PROMPT_PARTIDAS_BIM,
} from "./partidasBim";
import {
  catalogoFamiliasTexto,
  ESQUEMA_FAMILIAS_BIM,
  leerFamiliasBim,
  MAX_CATALOGO_FAMILIAS_IA,
  MAX_FAMILIAS_BIM_IA,
  maxTokensFamiliasBim,
  mensajeFamiliasBim,
  SISTEMA_FAMILIAS_BIM,
  VERSION_PROMPT_FAMILIAS_BIM,
  type FamiliaBimIA,
  type PropuestaFamiliaBim,
} from "./familiasBim";
import {
  catalogoFaltantesTexto,
  ESQUEMA_PARTIDAS_FALTANTES,
  leerPartidasFaltantes,
  MAX_PARTIDAS_FALTANTES_IA,
  MAX_TIPOS_FALTANTES_IA,
  maxTokensPartidasFaltantes,
  mensajePartidasFaltantes,
  SISTEMA_PARTIDAS_FALTANTES,
  VERSION_PROMPT_PARTIDAS_FALTANTES,
  type PartidaListaIA,
  type PropuestaFaltantes,
  type TipoActividadIA,
} from "./partidasFaltantes";
import {
  ESQUEMA_RENDIMIENTOS,
  leerRendimientos,
  MAX_CANDIDATOS_REND_IA,
  MAX_PARTIDAS_REND_IA,
  maxTokensRendimientos,
  mensajeRendimientos,
  SISTEMA_RENDIMIENTOS,
  VERSION_PROMPT_RENDIMIENTOS,
  type EmparejamientoRend,
  type PartidaRendIA,
} from "./rendimientos";
import { aCop, costoUsd, disponibleCop, estadoCupo, estimarCostoCop, fmtCop, globalPorDefecto, inicioDeMes } from "./cupo";
import { ESQUEMA_EDT, leerRespuestaEdt, maxTokensEdt, mensajeEdt, SISTEMA_EDT, VERSION_PROMPT_EDT } from "./edt";
import {
  catalogoPartidasTexto,
  ESQUEMA_CAPITULOS,
  ESQUEMA_PARTIDAS,
  leerCapitulos,
  leerPartidas,
  MAX_CAPITULOS,
  MAX_PARTIDAS_CAPITULO,
  mensajeCapitulos,
  mensajePartidas,
  SISTEMA_CAPITULOS,
  SISTEMA_PARTIDAS,
  VERSION_PROMPT_ESTRUCTURA,
} from "./estructura";
import { catalogoInsumosTexto, ESQUEMA_INSUMOS, leerInsumos, maxTokensInsumos, mensajeInsumos, SISTEMA_INSUMOS, VERSION_PROMPT_INSUMOS } from "./insumos";
import {
  ActividadProgramaIA,
  BorradorProgramaIA,
  MAX_ACTIVIDADES_PROGRAMA_IA,
  PropuestaPrograma,
  BorradorApuIA,
  BorradorEstructuraIA,
  BorradorGenerico,
  BorradorIA,
  BorradorInsumoIA,
  CapituloIA,
  CupoGlobalIA,
  CupoIA,
  CupoProyectoIA,
  EstadoCupo,
  EstadoIAResponse,
  GenerarApuResponse,
  GenerarEdtResponse,
  GenerarInsumosResponse,
  InsumoCatalogoIA,
  LineaApuIA,
  MAX_CATALOGO_IA,
  MAX_CONTEXTO_CHAT,
  MAX_CONTEXTO_CHAT_PROG,
  MAX_CONTEXTO_IA,
  MAX_HISTORIAL_CHAT,
  MAX_LINEAS_APU,
  MAX_LLAMADAS_MINUTO_IA,
  MAX_PARTIDAS_LOTE_APU,
  MAX_PARTIDAS_LOTE_IA,
  MAX_PREGUNTA_CHAT,
  MAX_REFERENCIAS_APU,
  MAX_TEXTO_EDT_IA,
  MensajeChatIA,
  PartidaApuIA,
  PartidaCatalogoIA,
  PartidaEdtIA,
  PartidaInsumosIA,
  PeticionEstructura,
  PropuestaApu,
  PropuestaCapitulo,
  PropuestaInsumo,
  ReferenciaApuIA,
  RegistroUsoIA,
  RespuestaChatIA,
  RespuestaChatProgIA,
  ResumenesIA,
  TareaIA,
  TAREAS_CON_BORRADORES,
} from "./tipos";

type PropuestaEdtFinal = { descripcion: string; criterios: string };

const GLOBAL = "_global";
/** Short answers: low effort keeps each call quick (the acceptance rates tell if it is enough). */
const ESFUERZO = "low";
const ID_RE = /^[A-Za-z0-9-]{1,64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DECISIONES = 500;

function bad(message: string): never {
  throw new ServiceError(message, 400);
}

/** The defaults (and the exchange rate) for projects without their own quota. */
async function cupoGlobal(ctx: Ctx): Promise<CupoGlobalIA> {
  const g = await ctx.store.getCupoIA(GLOBAL);
  const def = globalPorDefecto();
  if (!g) return def;
  return { habilitada: g.habilitada, cupoProyectoCop: g.cupoProyectoCop, cupoUsuarioCop: g.cupoUsuarioCop, trm: g.trm && g.trm > 0 ? g.trm : def.trm };
}

/** Administrators of the "gestor" project (PRESUPUESTO_IA_PROYECTO_GESTOR) manage the quotas. */
export async function esGestorIA(ctx: Ctx): Promise<boolean> {
  const gestor = ctx.deps.iaGestor;
  if (!gestor) return false;
  if (gestor === ctx.projectId) return ctx.caller.isAdmin;
  try {
    return (await ctx.deps.callerIn(gestor)).isAdmin;
  } catch {
    return false;
  }
}

async function cupoActual(ctx: Ctx): Promise<EstadoCupo> {
  const [propio, global] = await Promise.all([ctx.store.getCupoIA(ctx.projectId), cupoGlobal(ctx)]);
  const mes = inicioDeMes(ctx.deps.ahora?.() ?? new Date());
  const gasto = await ctx.store.gastoIA(ctx.projectId, mes.desde, ctx.caller.id);
  return estadoCupo(propio, global, gasto, mes.fecha);
}

export async function getEstadoIA(ctx: Ctx): Promise<EstadoIAResponse> {
  const [puedeUsar, puedeAdministrar] = await Promise.all([puedeEditar(ctx), esGestorIA(ctx)]);
  const cliente = ctx.deps.ia?.() ?? null;
  const ve = puedeUsar || puedeAdministrar;
  const [cupo, usos, resumen, global] = await Promise.all([
    cupoActual(ctx),
    ve ? ctx.store.usosIA(ctx.projectId, 50) : Promise.resolve([] as RegistroUsoIA[]),
    ve ? ctx.store.resumenBorradoresIA(ctx.projectId) : Promise.resolve<ResumenesIA>({}),
    puedeAdministrar ? cupoGlobal(ctx) : Promise.resolve(null),
  ]);
  const proyectos = puedeAdministrar ? await proyectosConCupo(ctx) : null;
  return {
    disponible: !!cliente,
    proveedor: cliente?.proveedor ?? "",
    modelo: cliente?.modelo ?? "",
    puedeUsar,
    puedeAdministrar,
    gestorConfigurado: !!ctx.deps.iaGestor,
    cupo,
    global,
    proyectos,
    usos,
    resumen,
  };
}

/** Every project with its own quota and what it spent this month. */
async function proyectosConCupo(ctx: Ctx): Promise<CupoProyectoIA[]> {
  const mes = inicioDeMes(ctx.deps.ahora?.() ?? new Date());
  const [cupos, gastos] = await Promise.all([ctx.store.listarCuposIA(), ctx.store.gastoProyectosIA(mes.desde)]);
  return cupos.map((c) => ({
    projectId: c.projectId,
    nombre: c.projectName || c.projectId,
    habilitada: c.habilitada,
    cupoProyectoCop: c.cupoProyectoCop,
    cupoUsuarioCop: c.cupoUsuarioCop,
    gastoMesCop: gastos.get(c.projectId) ?? 0,
    updatedAt: c.updatedAt ?? null,
    updatedBy: c.updatedBy ?? null,
  }));
}

/** "https://web.connect.trimble.com/projects/AbC123/data" or "AbC123" -> "AbC123". */
export function idDeProyecto(text: string): string {
  const t = text.trim();
  const m = /projects\/([A-Za-z0-9_-]{4,64})/.exec(t);
  return m ? m[1] : t;
}

function pesos(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) bad(`${what}: se esperaba un valor en pesos mayor o igual a 0.`);
  if (value > 10_000_000_000) bad(`${what}: el valor es demasiado grande.`);
  return Math.round(value * 100) / 100;
}

function validarCupo(value: unknown, what: string): CupoIA {
  const o = (value ?? {}) as Record<string, unknown>;
  if (typeof o.habilitada !== "boolean") bad(`${what}: falta si está habilitado.`);
  return { habilitada: o.habilitada, cupoProyectoCop: pesos(o.cupoProyectoCop, `${what}: cupo del proyecto`), cupoUsuarioCop: pesos(o.cupoUsuarioCop, `${what}: cupo por persona`) };
}

/**
 * { proyecto?: CupoIA, otro?: { proyecto: id or URL, cupo: CupoIA }, global?: CupoGlobalIA }:
 * the quota of this project, of another one, or the defaults. Only the platform's administrators.
 */
export async function guardarCupoIA(ctx: Ctx, body: unknown): Promise<EstadoIAResponse> {
  if (!(await esGestorIA(ctx))) {
    throw new ServiceError("Solo los administradores de la plataforma (proyecto gestor) cambian los cupos del asistente IA.", 403, "not-ia-admin");
  }
  const o = (body ?? {}) as { proyecto?: unknown; global?: unknown; otro?: unknown };
  if (o.proyecto === undefined && o.global === undefined && o.otro === undefined) bad("No hay cambios de cupo.");
  const nombreDe = (id: string) => ctx.deps.projectName(id).catch(() => "");
  if (o.global !== undefined) {
    const g = validarCupo(o.global, "Valores por defecto");
    const trm = (o.global as { trm?: unknown }).trm;
    if (typeof trm !== "number" || !Number.isFinite(trm) || trm < 100 || trm > 100_000) bad("TRM: se esperaban los pesos por dólar (entre 100 y 100.000).");
    await ctx.store.saveCupoIA(GLOBAL, { ...g, trm: Math.round(trm * 100) / 100 }, ctx.caller.name);
  }
  if (o.proyecto !== undefined) {
    const cupo = validarCupo(o.proyecto, "Cupo del proyecto");
    await ctx.store.saveCupoIA(ctx.projectId, { ...cupo, projectName: (await nombreDe(ctx.projectId)) || null }, ctx.caller.name);
  }
  if (o.otro !== undefined) {
    const otro = (o.otro ?? {}) as { proyecto?: unknown; cupo?: unknown };
    const id = typeof otro.proyecto === "string" ? idDeProyecto(otro.proyecto) : "";
    if (!isValidProjectId(id) || id === GLOBAL) bad("Escribe el id del proyecto o pega su dirección de Trimble Connect (la que contiene /projects/...).");
    const cupo = validarCupo(otro.cupo, "Cupo del proyecto");
    await ctx.store.saveCupoIA(id, { ...cupo, projectName: (await nombreDe(id)) || null }, ctx.caller.name);
  }
  return getEstadoIA(ctx);
}

function texto(value: unknown, what: string, max: number, required = false): string {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string") bad(`${what}: se esperaba texto.`);
  const t = value.trim();
  if (required && !t) bad(`${what} es obligatorio.`);
  if (t.length > max) bad(`${what}: máximo ${max} caracteres.`);
  return t;
}

function validarPeticionEdt(body: unknown): { contexto: string; partidas: PartidaEdtIA[] } {
  const o = (body ?? {}) as { contexto?: unknown; partidas?: unknown };
  const contexto = texto(o.contexto, "Contexto del proyecto", MAX_CONTEXTO_IA);
  if (!Array.isArray(o.partidas) || o.partidas.length === 0) bad("No hay partidas para enviar.");
  if (o.partidas.length > MAX_PARTIDAS_LOTE_IA) bad(`Máximo ${MAX_PARTIDAS_LOTE_IA} partidas por lote.`);
  const ids = new Set<string>();
  const partidas = o.partidas.map((v, i): PartidaEdtIA => {
    const p = (v ?? {}) as Record<string, unknown>;
    const what = `Partida ${i + 1}`;
    if (typeof p.id !== "string" || !ID_RE.test(p.id)) bad(`${what}: id no válido.`);
    if (ids.has(p.id)) bad(`${what}: está repetida.`);
    ids.add(p.id);
    const a = p.actual as { descripcion?: unknown; criterios?: unknown } | null | undefined;
    return {
      id: p.id,
      item: texto(p.item, `${what}: item`, 40),
      descripcion: texto(p.descripcion, `${what}: descripción`, 300, true),
      unidad: texto(p.unidad, `${what}: unidad`, 40),
      capitulo: texto(p.capitulo, `${what}: capítulo`, 400),
      omniclass: texto(p.omniclass, `${what}: OmniClass`, 40),
      actual: a ? { descripcion: texto(a.descripcion, `${what}: descripción actual`, MAX_TEXTO_EDT_IA), criterios: texto(a.criterios, `${what}: criterios actuales`, MAX_TEXTO_EDT_IA) } : null,
    };
  });
  return { contexto, partidas };
}

// ---------------------------------------------------------------- one call to the model

interface Llamada<T> {
  tarea: TareaIA;
  version: string;
  sistema: string;
  datosFijos?: string;
  usuario: string;
  esquema: Record<string, unknown>;
  maxTokens: number;
  esfuerzo: "low" | "medium" | "high";
  /** Partidas or chapters it is about (for the log). */
  items: number;
  /** Reads the answer; an error here is logged and reported. */
  leer: (texto: string) => T;
  /** What the log says when it goes well. */
  resumen: (r: T) => string;
}

/** Logs a call (also the failed ones, which may have cost something). */
async function registrar(
  ctx: Ctx,
  r: { tarea: TareaIA; version: string; modelo: string; items: number; respuesta: RespuestaIA | null; trm: number; estado: RegistroUsoIA["estado"]; detalle: string }
): Promise<{ id: number; costoCop: number }> {
  const tokens = r.respuesta?.tokens ?? [];
  const usd = costoUsd(tokens);
  const costoCop = aCop(usd, r.trm);
  const suma = (k: "entrada" | "salida" | "cacheEscritura" | "cacheLectura") => tokens.reduce((s, t) => s + t[k], 0);
  const id = await ctx.store.registrarUsoIA({
    projectId: ctx.projectId,
    userId: ctx.caller.id,
    userName: ctx.caller.name,
    tarea: r.tarea,
    modelo: r.respuesta?.modelo ?? r.modelo,
    items: r.items,
    tokensEntrada: suma("entrada"),
    tokensSalida: suma("salida"),
    tokensCacheEscritura: suma("cacheEscritura"),
    tokensCacheLectura: suma("cacheLectura"),
    costoUsd: usd,
    trm: r.trm,
    costoCop,
    versionPrompt: r.version,
    estado: r.estado,
    detalle: r.detalle,
  });
  return { id, costoCop };
}

/**
 * The common path of every task: permission, key, quota (and the most the
 * call could cost), the call, refusals and cut answers, reading the answer,
 * and the log.
 */
async function llamar<T>(ctx: Ctx, l: Llamada<T>): Promise<{ resultado: T; usoId: number; costoCop: number }> {
  await requireEdit(ctx);
  const cliente = ctx.deps.ia?.() ?? null;
  if (!cliente) {
    throw new ServiceError("El asistente IA no está configurado: falta la clave del proveedor (ANTHROPIC_API_KEY o GEMINI_API_KEY) en Vercel.", 503, "ia-sin-clave");
  }
  const haceUnMinuto = new Date((ctx.deps.ahora?.() ?? new Date()).getTime() - 60_000).toISOString();
  const [cupo, recientes] = await Promise.all([cupoActual(ctx), ctx.store.llamadasIA(ctx.projectId, ctx.caller.id, haceUnMinuto)]);
  if (cupo.nivel === "deshabilitada" || cupo.nivel === "agotado") throw new ServiceError(cupo.mensaje, 402, "ia-cupo");
  if (recientes >= MAX_LLAMADAS_MINUTO_IA) {
    throw new ServiceError("Hiciste muchas solicitudes al asistente en el último minuto. Espera un momento y continúa.", 429, "ia-frecuencia");
  }
  const tope = estimarCostoCop(cliente.modelo, l.sistema.length + (l.datosFijos?.length ?? 0) + l.usuario.length, l.maxTokens, cupo.trm);
  const queda = disponibleCop(cupo);
  if (tope > queda) {
    throw new ServiceError(
      `Esta solicitud puede costar hasta ${fmtCop(tope)} y quedan ${fmtCop(queda)} de cupo este mes. Envía menos partidas por lote o pide más cupo.`,
      402,
      "ia-cupo"
    );
  }

  const base = { tarea: l.tarea, version: l.version, modelo: cliente.modelo, items: l.items, trm: cupo.trm };
  let respuesta: RespuestaIA;
  try {
    respuesta = await cliente.generar({ sistema: l.sistema, datosFijos: l.datosFijos, usuario: l.usuario, esquema: l.esquema, maxTokens: l.maxTokens, esfuerzo: l.esfuerzo });
  } catch (err) {
    const e = err instanceof ServiceError ? err : errorDeIA(err);
    await registrar(ctx, { ...base, respuesta: null, estado: "error", detalle: e.message });
    throw e;
  }
  if (respuesta.stopReason === "refusal") {
    await registrar(ctx, { ...base, respuesta, estado: "rechazado", detalle: `Rechazo: ${respuesta.rechazo}` });
    throw new ServiceError("La IA no respondió esta solicitud por sus filtros de seguridad. Revisa el texto enviado o intenta con otro.", 422, "ia-rechazo");
  }
  if (respuesta.stopReason === "max_tokens") {
    await registrar(ctx, { ...base, respuesta, estado: "incompleto", detalle: "La respuesta superó el máximo de tokens." });
    throw new ServiceError("La respuesta de la IA quedó incompleta. Envía menos partidas por lote o elige menos detalle.", 502, "ia-incompleto");
  }
  let resultado: T;
  try {
    resultado = l.leer(respuesta.texto ?? "");
  } catch (err) {
    const mensaje = err instanceof Error ? err.message : "Respuesta no válida.";
    await registrar(ctx, { ...base, respuesta, estado: "error", detalle: mensaje });
    throw new ServiceError(`${mensaje} Intenta de nuevo.`, 502, "ia-respuesta");
  }
  const uso = await registrar(ctx, { ...base, respuesta, estado: "ok", detalle: l.resumen(resultado) });
  return { resultado, usoId: uso.id, costoCop: uso.costoCop };
}

function nuevoBorrador<B extends BorradorGenerico>(ctx: Ctx, b: Pick<B, "tarea" | "itemId" | "referencia" | "propuesta" | "anterior"> & { usoId: number }): B {
  return {
    id: globalThis.crypto.randomUUID(),
    ...b,
    referencia: b.referencia.slice(0, 300),
    estado: "pendiente",
    editado: false,
    final: null,
    creado: new Date().toISOString(),
    creadoPor: ctx.caller.name,
    decidido: null,
    decididoPor: null,
  } as unknown as B;
}

// ---------------------------------------------------------------- phase 1: the EDT dictionary

/**
 * Proposes the EDT dictionary (work description and acceptance criteria) of
 * a batch of partidas. The proposals are saved as drafts for review.
 */
export async function generarEdtIA(ctx: Ctx, body: unknown): Promise<GenerarEdtResponse> {
  await requireEdit(ctx);
  const { contexto, partidas } = validarPeticionEdt(body);
  const { resultado: leida, usoId, costoCop } = await llamar(ctx, {
    tarea: "edt",
    version: VERSION_PROMPT_EDT,
    sistema: SISTEMA_EDT,
    usuario: mensajeEdt(contexto, partidas),
    esquema: ESQUEMA_EDT,
    maxTokens: maxTokensEdt(partidas.length),
    esfuerzo: ESFUERZO,
    items: partidas.length,
    leer: (texto) => leerRespuestaEdt(texto, partidas),
    resumen: (r) => `${r.propuestas.size} de ${partidas.length} propuestas`,
  });
  const porId = new Map(partidas.map((p) => [p.id, p]));
  const borradores = [...leida.propuestas].map(([itemId, propuesta]) => {
    const p = porId.get(itemId)!;
    return nuevoBorrador<BorradorIA>(ctx, { tarea: "edt", itemId, referencia: `${p.item} ${p.descripcion}`, propuesta, anterior: p.actual, usoId });
  });
  await ctx.store.guardarBorradoresIA(ctx.projectId, borradores);
  return { borradores, faltantes: leida.faltantes, costoCop, cupo: await cupoActual(ctx) };
}

// ---------------------------------------------------------------- phase 3: the EDT from the description

function validarEstructura(body: unknown): PeticionEstructura {
  const o = (body ?? {}) as Record<string, unknown>;
  const descripcion = texto(o.descripcion, "Descripción del proyecto", MAX_CONTEXTO_IA, true);
  if (descripcion.length < 15) bad("Describe el proyecto con un poco más de detalle (tipo de obra, pisos, usos, áreas...).");
  const agrupacion = o.agrupacion === "pisos" ? "pisos" : "capitulos";
  const detalle = o.detalle === "detallado" ? "detallado" : "resumido";
  return { descripcion, agrupacion, detalle };
}

/** Phase 3, step 1: the chapters of the EDT of the described project. */
export async function proponerCapitulosIA(ctx: Ctx, body: unknown): Promise<{ capitulos: CapituloIA[]; costoCop: number; cupo: EstadoCupo }> {
  const pedido = validarEstructura(body);
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "estructura",
    version: VERSION_PROMPT_ESTRUCTURA,
    sistema: SISTEMA_CAPITULOS,
    usuario: mensajeCapitulos(pedido),
    esquema: ESQUEMA_CAPITULOS,
    maxTokens: 6000,
    esfuerzo: ESFUERZO,
    items: 0,
    leer: (t) => leerCapitulos(t, pedido.agrupacion),
    resumen: (r) => `${r.length} capítulos propuestos`,
  });
  return { capitulos: resultado, costoCop, cupo: await cupoActual(ctx) };
}

function validarCatalogo<T>(value: unknown, what: string, una: (o: Record<string, unknown>, i: number) => T): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) bad(`${what}: se esperaba una lista.`);
  if (value.length > MAX_CATALOGO_IA) bad(`${what}: máximo ${MAX_CATALOGO_IA}.`);
  return value.map((v, i) => una((v ?? {}) as Record<string, unknown>, i));
}

function idValido(value: unknown, what: string): string {
  if (typeof value !== "string" || !ID_RE.test(value)) bad(`${what}: id no válido.`);
  return value;
}

/** Phase 3, step 2: the partidas of one chapter, preferring the catalog's; saved as a draft. */
export async function proponerPartidasIA(ctx: Ctx, body: unknown): Promise<{ borrador: BorradorEstructuraIA; costoCop: number; cupo: EstadoCupo }> {
  const pedido = validarEstructura(body);
  const o = (body ?? {}) as Record<string, unknown>;
  const c = (o.capitulo ?? {}) as Record<string, unknown>;
  const capitulo: CapituloIA = {
    titulo: texto(c.titulo, "Capítulo", 120, true).toUpperCase(),
    alcance: texto(c.alcance, "Alcance del capítulo", 300),
    porPiso: pedido.agrupacion === "pisos" && c.porPiso === true,
  };
  const otros = Array.isArray(o.otros) ? o.otros.filter((x): x is string => typeof x === "string").slice(0, MAX_CAPITULOS).map((x) => x.slice(0, 120)) : [];
  const catalogo = validarCatalogo<PartidaCatalogoIA>(o.catalogo, "Catálogo de partidas", (p, i) => ({
    id: idValido(p.id, `Partida del catálogo ${i + 1}`),
    descripcion: texto(p.descripcion, `Partida del catálogo ${i + 1}`, 300, true),
    unidad: texto(p.unidad, `Unidad de la partida del catálogo ${i + 1}`, 20),
  }));
  const { resultado: partidas, usoId, costoCop } = await llamar(ctx, {
    tarea: "estructura",
    version: VERSION_PROMPT_ESTRUCTURA,
    sistema: SISTEMA_PARTIDAS,
    datosFijos: catalogoPartidasTexto(catalogo),
    usuario: mensajePartidas(pedido, capitulo, otros),
    esquema: ESQUEMA_PARTIDAS,
    maxTokens: pedido.detalle === "detallado" ? 8000 : 5000,
    esfuerzo: ESFUERZO,
    items: 1,
    leer: (t) => leerPartidas(t, catalogo),
    resumen: (r) => `${capitulo.titulo}: ${r.length} partidas (${r.filter((x) => x.catalogoId).length} del catálogo)`,
  });
  const borrador = nuevoBorrador<BorradorEstructuraIA>(ctx, {
    tarea: "estructura",
    itemId: `cap:${plegar(capitulo.titulo).replace(/[^a-z0-9]+/g, "-").slice(0, 60)}`,
    referencia: capitulo.titulo,
    propuesta: { ...capitulo, partidas },
    anterior: null,
    usoId,
  });
  await ctx.store.guardarBorradoresIA(ctx.projectId, [borrador]);
  return { borrador, costoCop, cupo: await cupoActual(ctx) };
}

// ---------------------------------------------------------------- phase 2: the resources

/** The catalog resources offered to the model (units as long as the catalog allows). */
function validarCatalogoInsumos(value: unknown): InsumoCatalogoIA[] {
  return validarCatalogo<InsumoCatalogoIA>(value, "Catálogo de insumos", (x, i) => {
    if (!TIPOS_INSUMO.includes(x.tipo as TipoInsumo)) bad(`Insumo del catálogo ${i + 1}: tipo no válido.`);
    return {
      id: idValido(x.id, `Insumo del catálogo ${i + 1}`),
      descripcion: texto(x.descripcion, `Insumo del catálogo ${i + 1}`, 300, true),
      unidad: texto(x.unidad, `Unidad del insumo del catálogo ${i + 1}`, 40),
      tipo: x.tipo as TipoInsumo,
    };
  });
}

/** Phase 2: the resources a batch of partidas needs; the missing ones are saved as drafts to create. */
export async function generarInsumosIA(ctx: Ctx, body: unknown): Promise<GenerarInsumosResponse> {
  const o = (body ?? {}) as Record<string, unknown>;
  const contexto = texto(o.contexto, "Contexto del proyecto", MAX_CONTEXTO_IA);
  if (!Array.isArray(o.partidas) || o.partidas.length === 0) bad("No hay partidas para enviar.");
  if (o.partidas.length > MAX_PARTIDAS_LOTE_IA) bad(`Máximo ${MAX_PARTIDAS_LOTE_IA} partidas por lote.`);
  const ids = new Set<string>();
  const partidas = o.partidas.map((v, i): PartidaInsumosIA => {
    const p = (v ?? {}) as Record<string, unknown>;
    const id = idValido(p.id, `Partida ${i + 1}`);
    if (ids.has(id)) bad(`Partida ${i + 1}: está repetida.`);
    ids.add(id);
    return {
      id,
      item: texto(p.item, `Partida ${i + 1}: item`, 40),
      descripcion: texto(p.descripcion, `Partida ${i + 1}: descripción`, 300, true),
      unidad: texto(p.unidad, `Partida ${i + 1}: unidad`, 40),
      capitulo: texto(p.capitulo, `Partida ${i + 1}: capítulo`, 400),
    };
  });
  const catalogo = validarCatalogoInsumos(o.catalogo);
  const { resultado, usoId, costoCop } = await llamar(ctx, {
    tarea: "insumos",
    version: VERSION_PROMPT_INSUMOS,
    sistema: SISTEMA_INSUMOS,
    datosFijos: catalogoInsumosTexto(catalogo),
    usuario: mensajeInsumos(contexto, partidas),
    esquema: ESQUEMA_INSUMOS,
    maxTokens: maxTokensInsumos(partidas.length),
    esfuerzo: ESFUERZO,
    items: partidas.length,
    leer: (t) => leerInsumos(t, partidas, catalogo),
    resumen: (r) => `${r.delCatalogo.size} del catálogo, ${r.nuevos.size} nuevos`,
  });
  const ref = new Map(partidas.map((p) => [p.id, `${p.item} ${p.descripcion}`.slice(0, 120)]));
  const porId = new Map(catalogo.map((c) => [c.id, c]));
  const borradores = [...resultado.nuevos].map(([clave, n]) =>
    nuevoBorrador<BorradorInsumoIA>(ctx, {
      tarea: "insumos",
      itemId: `ins:${clave}`.slice(0, 200),
      referencia: n.descripcion,
      propuesta: { descripcion: n.descripcion, unidad: n.unidad, tipo: n.tipo, usadoEn: [...n.partidas].map((id) => ref.get(id) ?? id) },
      anterior: null,
      usoId,
    })
  );
  // A resource already proposed by an earlier batch keeps the partidas that batch found too.
  const previos = new Map(((await ctx.store.borradoresIA(ctx.projectId, { estado: "pendiente", tarea: "insumos" })) as BorradorInsumoIA[]).map((b) => [b.itemId, b]));
  for (const b of borradores) {
    const antes = previos.get(b.itemId);
    if (antes) b.propuesta.usadoEn = [...new Set([...antes.propuesta.usadoEn, ...b.propuesta.usadoEn])].slice(0, 200);
  }
  await ctx.store.guardarBorradoresIA(ctx.projectId, borradores);
  return {
    borradores,
    delCatalogo: [...resultado.delCatalogo].map(([id, usan]) => ({ id, descripcion: porId.get(id)?.descripcion ?? id, partidas: [...usan].map((x) => ref.get(x) ?? x) })),
    costoCop,
    cupo: await cupoActual(ctx),
  };
}

// ---------------------------------------------------------------- phase 4: the unit cost analysis

/** A number within limits (null when `nulo` allows it). */
function cifra(value: unknown, what: string, max: number, nulo = false): number | null {
  if (nulo && (value === null || value === undefined)) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) bad(`${what}: se esperaba un número mayor o igual a 0.`);
  if (value > max) bad(`${what}: máximo ${max}.`);
  return value;
}

function validarReferencia(value: unknown, what: string, ids: Set<string>): ReferenciaApuIA {
  const r = (value ?? {}) as Record<string, unknown>;
  const rendimiento = cifra(r.rendimiento, `${what}: rendimiento`, 1_000_000)!;
  const lineas = Array.isArray(r.lineas) ? r.lineas.slice(0, MAX_LINEAS_APU) : [];
  return {
    descripcion: texto(r.descripcion, what, 300, true),
    unidad: texto(r.unidad, `${what}: unidad`, 40),
    rendimiento,
    lineas: lineas
      .map((v, k) => {
        const l = (v ?? {}) as Record<string, unknown>;
        return {
          insumoId: typeof l.insumoId === "string" ? l.insumoId : "",
          cuadrilla: cifra(l.cuadrilla, `${what}: línea ${k + 1}`, 1000, true),
          cantidad: cifra(l.cantidad ?? 0, `${what}: línea ${k + 1}`, 10_000_000)!,
        };
      })
      // Only resources that were offered can be named by their code.
      .filter((l) => ids.has(l.insumoId)),
    subpartidas: (Array.isArray(r.subpartidas) ? r.subpartidas : []).filter((s): s is string => typeof s === "string").slice(0, 10).map((s) => s.slice(0, 200)),
  };
}

function validarPartidasApu(value: unknown, catalogo: InsumoCatalogoIA[]): PartidaApuIA[] {
  if (!Array.isArray(value) || value.length === 0) bad("No hay partidas para enviar.");
  if (value.length > MAX_PARTIDAS_LOTE_APU) bad(`Máximo ${MAX_PARTIDAS_LOTE_APU} partidas por lote.`);
  const ofrecidos = new Set(catalogo.map((c) => c.id));
  const ids = new Set<string>();
  return value.map((v, i) => {
    const p = (v ?? {}) as Record<string, unknown>;
    const what = `Partida ${i + 1}`;
    const id = idValido(p.id, what);
    if (ids.has(id)) bad(`${what}: está repetida.`);
    ids.add(id);
    const refs = Array.isArray(p.referencias) ? p.referencias.slice(0, MAX_REFERENCIAS_APU) : [];
    return {
      id,
      item: texto(p.item, `${what}: item`, 40),
      descripcion: texto(p.descripcion, `${what}: descripción`, 300, true),
      unidad: texto(p.unidad, `${what}: unidad`, 40),
      capitulo: texto(p.capitulo, `${what}: capítulo`, 400),
      jornada: typeof p.jornada === "number" && p.jornada > 0 && p.jornada <= 24 ? p.jornada : JORNADA,
      referencias: refs.map((r, k) => validarReferencia(r, `${what}: partida parecida ${k + 1}`, ofrecidos)),
    };
  });
}

/**
 * Phase 4: the unit cost analysis of a batch of partidas, with the catalog's
 * resources and similar catalog partidas as examples. Saved as drafts, or,
 * with `evaluar`, only returned (to compare with the catalog's own analysis).
 */
export async function generarApuIA(ctx: Ctx, body: unknown): Promise<GenerarApuResponse> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const contexto = texto(o.contexto, "Contexto del proyecto", MAX_CONTEXTO_IA);
  const evaluar = o.evaluar === true;
  const catalogo = validarCatalogoInsumos(o.catalogo);
  const partidas = validarPartidasApu(o.partidas, catalogo);
  const { resultado, usoId, costoCop } = await llamar(ctx, {
    tarea: "apu",
    version: VERSION_PROMPT_APU,
    sistema: SISTEMA_APU,
    datosFijos: catalogoInsumosTexto(catalogo),
    usuario: mensajeApu(contexto, partidas, catalogo),
    esquema: ESQUEMA_APU,
    maxTokens: maxTokensApu(partidas.length),
    esfuerzo: ESFUERZO,
    items: partidas.length,
    leer: (t) => leerApu(t, partidas, catalogo),
    resumen: (r) => {
      const nuevos = [...r.propuestas.values()].reduce((s, x) => s + x.lineas.filter((l) => !l.insumoId).length, 0);
      return `${evaluar ? "Evaluación: " : ""}${r.propuestas.size} de ${partidas.length} análisis, ${nuevos} insumo(s) nuevo(s)`;
    },
  });
  const propuestas = [...resultado.propuestas].map(([itemId, propuesta]) => ({ itemId, propuesta }));
  const porId = new Map(partidas.map((p) => [p.id, p]));
  const borradores = evaluar
    ? []
    : propuestas.map(({ itemId, propuesta }) =>
        nuevoBorrador<BorradorApuIA>(ctx, { tarea: "apu", itemId, referencia: `${porId.get(itemId)!.item} ${porId.get(itemId)!.descripcion}`, propuesta, anterior: null, usoId })
      );
  await ctx.store.guardarBorradoresIA(ctx.projectId, borradores);
  return { borradores, propuestas, faltantes: resultado.faltantes, costoCop, cupo: await cupoActual(ctx) };
}

// ---------------------------------------------------------------- the schedule: work packages and sequence

/**
 * { contexto, alcance, actividades }: proposes the work package (a path
 * inside the scope node) and the predecessors of a batch of activities,
 * saved as a draft for review.
 */
export async function generarProgramaIA(ctx: Ctx, body: unknown): Promise<{ borrador: BorradorProgramaIA; faltantes: string[]; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const contexto = texto(o.contexto, "Descripción del proyecto", MAX_CONTEXTO_IA);
  const alcance = o.alcance === null || o.alcance === undefined ? null : idValido(o.alcance, "Alcance");
  if (!Array.isArray(o.actividades) || o.actividades.length === 0) bad("No hay actividades para enviar.");
  if (o.actividades.length > MAX_ACTIVIDADES_PROGRAMA_IA) bad(`Máximo ${MAX_ACTIVIDADES_PROGRAMA_IA} actividades por solicitud: elige un paquete más pequeño.`);
  const ids = new Set<string>();
  const actividades = o.actividades.map((v, i): ActividadProgramaIA => {
    const a = (v ?? {}) as Record<string, unknown>;
    const what = `Actividad ${i + 1}`;
    const id = idValido(a.id, what);
    if (ids.has(id)) bad(`${what}: está repetida.`);
    ids.add(id);
    return {
      id,
      nombre: texto(a.nombre, `${what}: nombre`, 300, true),
      unidad: texto(a.unidad, `${what}: unidad`, 40),
      cantidad: typeof a.cantidad === "number" && Number.isFinite(a.cantidad) ? redondear(a.cantidad, 4) : null,
      duracion: cifra(a.duracion ?? 0, `${what}: duración`, 100_000)!,
      ruta: texto(a.ruta, `${what}: paquete`, 600),
    };
  });
  const niveles = listaTextos(o.niveles, "Niveles del modelo", MAX_NIVELES_MODELO, 120);
  const { resultado, usoId, costoCop } = await llamar(ctx, {
    tarea: "programa",
    version: VERSION_PROMPT_PROGRAMA,
    sistema: SISTEMA_PROGRAMA,
    usuario: mensajePrograma(contexto, actividades, niveles),
    esquema: ESQUEMA_PROGRAMA,
    maxTokens: maxTokensPrograma(actividades.length),
    esfuerzo: ESFUERZO,
    items: actividades.length,
    leer: (t) => leerPrograma(t, actividades),
    resumen: (r) => `${r.propuestas.length} de ${actividades.length} actividades, ${r.propuestas.reduce((s, x) => s + x.predecesoras.length, 0)} enlaces${r.ciclos ? `, ${r.ciclos} enlace(s) descartados por ciclo` : ""}`,
  });
  const borrador = nuevoBorrador<BorradorProgramaIA>(ctx, {
    tarea: "programa",
    itemId: `programa:${alcance ?? "todo"}`,
    referencia: `Paquetes y secuencia de ${resultado.propuestas.length} actividades`,
    propuesta: { alcance, actividades: resultado.propuestas },
    anterior: null,
    usoId,
  });
  await ctx.store.guardarBorradoresIA(ctx.projectId, [borrador]);
  return { borrador, faltantes: resultado.faltantes, costoCop, cupo: await cupoActual(ctx) };
}

/** Short texts (levels, names...), at most `max`, each cut to `largo`; missing: none. */
function listaTextos(value: unknown, what: string, max: number, largo: number): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) bad(`${what}: se esperaba una lista.`);
  if (value.length > max) bad(`${what}: máximo ${max}.`);
  return value.map((v, i) => texto(v, `${what} ${i + 1}`, largo, true));
}

/** BIM sequence: for each type of model element without partida, the partida of the budget the AI proposes (a person confirms). */
export async function proponerPartidasBimIA(ctx: Ctx, body: unknown): Promise<{ propuestas: PropuestaPartidaBim[]; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(o.grupos) || o.grupos.length === 0) bad("No hay elementos sin partida para enviar.");
  if (o.grupos.length > MAX_GRUPOS_BIM_IA) bad(`Máximo ${MAX_GRUPOS_BIM_IA} tipos de elemento por solicitud.`);
  if (!Array.isArray(o.partidas) || o.partidas.length === 0) bad("El presupuesto no tiene partidas para proponer.");
  if (o.partidas.length > MAX_PARTIDAS_BIM_IA) bad(`Máximo ${MAX_PARTIDAS_BIM_IA} partidas por solicitud.`);
  const grupos = o.grupos.map((v, i): GrupoBimIA => {
    const g = (v ?? {}) as Record<string, unknown>;
    const what = `Tipo ${i + 1}`;
    return {
      clase: texto(g.clase, `${what}: clase`, 120, true),
      elementos: cifra(g.elementos ?? 0, `${what}: elementos`, 1_000_000)!,
      niveles: listaTextos(g.niveles, `${what}: niveles`, MAX_NIVELES_MODELO, 120),
      ejemplos: listaTextos(g.ejemplos, `${what}: ejemplos`, 3, 200),
    };
  });
  const ids = new Set<string>();
  const partidas = o.partidas.map((v, i): PartidaBimIA => {
    const p = (v ?? {}) as Record<string, unknown>;
    const what = `Partida ${i + 1}`;
    const id = idValido(p.id, what);
    if (ids.has(id)) bad(`${what}: está repetida.`);
    ids.add(id);
    return { id, numero: texto(p.numero, `${what}: número`, 40), descripcion: texto(p.descripcion, `${what}: descripción`, 300, true), unidad: texto(p.unidad, `${what}: unidad`, 40) };
  });
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "programa",
    version: VERSION_PROMPT_PARTIDAS_BIM,
    sistema: SISTEMA_PARTIDAS_BIM,
    usuario: mensajePartidasBim(grupos, partidas),
    esquema: ESQUEMA_PARTIDAS_BIM,
    maxTokens: maxTokensPartidasBim(grupos.length),
    esfuerzo: ESFUERZO,
    items: grupos.length,
    leer: (t) => leerPartidasBim(t, grupos.length, partidas),
    resumen: (r) => `Partidas del modelo BIM: ${r.filter((x) => x.partida).length} de ${grupos.length} tipos con partida propuesta`,
  });
  return { propuestas: resultado, costoCop, cupo: await cupoActual(ctx) };
}

/**
 * The assistant's step 2: for each family of model elements, the partidas it still lacks (a column: formwork, steel, concrete),
 * from the budget, else from the master catalog, else new (description and unit). A person accepts each one.
 */
export async function proponerFamiliasBimIA(ctx: Ctx, body: unknown): Promise<{ propuestas: PropuestaFamiliaBim[]; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(o.familias) || o.familias.length === 0) bad("No hay familias del modelo para enviar.");
  if (o.familias.length > MAX_FAMILIAS_BIM_IA) bad(`Máximo ${MAX_FAMILIAS_BIM_IA} familias por solicitud.`);
  // An empty budget is fine: the catalog or new partidas take its place.
  const enviadas = o.partidas === undefined ? [] : o.partidas;
  if (!Array.isArray(enviadas)) bad("Partidas del presupuesto: se esperaba una lista.");
  if (enviadas.length > MAX_PARTIDAS_BIM_IA) bad(`Máximo ${MAX_PARTIDAS_BIM_IA} partidas por solicitud.`);
  const ids = new Set<string>();
  const partidas = enviadas.map((v, i): PartidaBimIA => {
    const p = (v ?? {}) as Record<string, unknown>;
    const what = `Partida ${i + 1}`;
    const id = idValido(p.id, what);
    if (ids.has(id)) bad(`${what}: está repetida.`);
    ids.add(id);
    return { id, numero: texto(p.numero, `${what}: número`, 40), descripcion: texto(p.descripcion, `${what}: descripción`, 300, true), unidad: texto(p.unidad, `${what}: unidad`, 40) };
  });
  const familias = o.familias.map((v, i): FamiliaBimIA => {
    const g = (v ?? {}) as Record<string, unknown>;
    const what = `Familia ${i + 1}`;
    const vinculadas = Array.isArray(g.vinculadas) ? g.vinculadas : [];
    if (vinculadas.length > 50) bad(`${what}: máximo 50 partidas vinculadas.`);
    return {
      clase: texto(g.clase, `${what}: clase`, 120, true),
      familia: texto(g.familia, `${what}: nombre`, 200, true),
      elementos: cifra(g.elementos ?? 0, `${what}: elementos`, 1_000_000)!,
      niveles: listaTextos(g.niveles, `${what}: niveles`, MAX_NIVELES_MODELO, 120),
      // Only partidas of the list count (the rest are ignored, never sent).
      vinculadas: vinculadas.map((x, k) => idValido(x, `${what}: vinculada ${k + 1}`)).filter((x) => ids.has(x)),
    };
  });
  const catalogo = ((): PartidaListaIA[] => {
    if (o.catalogo === undefined) return [];
    if (!Array.isArray(o.catalogo)) bad("Partidas del catálogo: se esperaba una lista.");
    if (o.catalogo.length > MAX_CATALOGO_FAMILIAS_IA) bad(`Máximo ${MAX_CATALOGO_FAMILIAS_IA} partidas del catálogo por solicitud.`);
    const vistos = new Set<string>();
    return o.catalogo.map((v, i) => {
      const p = (v ?? {}) as Record<string, unknown>;
      const what = `Partida del catálogo ${i + 1}`;
      const id = idValido(p.id, what);
      if (vistos.has(id)) bad(`${what}: está repetida.`);
      vistos.add(id);
      return { id, descripcion: texto(p.descripcion, `${what}: descripción`, 300, true), unidad: texto(p.unidad, `${what}: unidad`, 40) };
    });
  })();
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "programa",
    version: VERSION_PROMPT_FAMILIAS_BIM,
    sistema: SISTEMA_FAMILIAS_BIM,
    datosFijos: catalogoFamiliasTexto(catalogo),
    usuario: mensajeFamiliasBim(familias, partidas),
    esquema: ESQUEMA_FAMILIAS_BIM,
    maxTokens: maxTokensFamiliasBim(familias.length),
    esfuerzo: ESFUERZO,
    items: familias.length,
    leer: (t) => leerFamiliasBim(t, familias, partidas, catalogo),
    resumen: (r) => `Partidas por familia del modelo: ${r.length} propuesta(s) para ${new Set(r.map((x) => x.familia)).size} de ${familias.length} familias`,
  });
  return { propuestas: resultado, costoCop, cupo: await cupoActual(ctx) };
}

/** The schedule: for the kinds of activity a person chose, the partidas missing to build their elements (a person accepts each one). */
export async function proponerPartidasFaltantesIA(ctx: Ctx, body: unknown): Promise<{ propuestas: PropuestaFaltantes[]; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const contexto = texto(o.contexto, "Contexto del proyecto", MAX_CONTEXTO_IA);
  if (!Array.isArray(o.tipos) || o.tipos.length === 0) bad("Elige al menos un tipo de actividad.");
  if (o.tipos.length > MAX_TIPOS_FALTANTES_IA) bad(`Máximo ${MAX_TIPOS_FALTANTES_IA} tipos de actividad por solicitud.`);
  const lista = (value: unknown, what: string, max: number): PartidaListaIA[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) bad(`${what}: se esperaba una lista.`);
    if (value.length > max) bad(`${what}: máximo ${max}.`);
    const ids = new Set<string>();
    return value.map((v, i) => {
      const p = (v ?? {}) as Record<string, unknown>;
      const id = idValido(p.id, `${what} ${i + 1}`);
      if (ids.has(id)) bad(`${what} ${i + 1}: está repetida.`);
      ids.add(id);
      return { id, descripcion: texto(p.descripcion, `${what} ${i + 1}: descripción`, 300, true), unidad: texto(p.unidad, `${what} ${i + 1}: unidad`, 20) };
    });
  };
  const presupuesto = lista(o.presupuesto, "Partida del presupuesto", MAX_PARTIDAS_FALTANTES_IA);
  const catalogo = lista(o.catalogo, "Partida del catálogo", MAX_CATALOGO_IA);
  const enPresupuesto = new Set(presupuesto.map((p) => p.id));
  const tieneIds: Set<string>[] = [];
  const tipos = o.tipos.map((v, i): TipoActividadIA => {
    const t = (v ?? {}) as Record<string, unknown>;
    const what = `Tipo ${i + 1}`;
    const ids = listaTextos(t.tieneIds, `${what}: partidas`, MAX_ASIGNACIONES * 4, 80);
    tieneIds.push(new Set(ids.filter((id) => enPresupuesto.has(id))));
    return {
      nombre: texto(t.nombre, `${what}: nombre`, 200, true),
      clases: listaTextos(t.clases, `${what}: clases`, 20, 80),
      elementos: cifra(t.elementos ?? 0, `${what}: elementos`, 1_000_000)!,
      ejemplos: listaTextos(t.ejemplos, `${what}: ejemplos`, 3, 200),
      tiene: listaTextos(t.tiene, `${what}: partidas que tiene`, MAX_ASIGNACIONES * 4, 300),
    };
  });
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "programa",
    version: VERSION_PROMPT_PARTIDAS_FALTANTES,
    sistema: SISTEMA_PARTIDAS_FALTANTES,
    datosFijos: catalogoFaltantesTexto(catalogo),
    usuario: mensajePartidasFaltantes(contexto, tipos, presupuesto),
    esquema: ESQUEMA_PARTIDAS_FALTANTES,
    maxTokens: maxTokensPartidasFaltantes(tipos.length),
    esfuerzo: ESFUERZO,
    items: tipos.length,
    leer: (t) => leerPartidasFaltantes(t, tipos.length, presupuesto, catalogo, (i) => tieneIds[i] ?? new Set()),
    resumen: (r) => `Partidas faltantes: ${r.reduce((s, x) => s + x.partidas.length, 0)} para ${tipos.length} tipo(s) de actividad`,
  });
  return { propuestas: resultado, costoCop, cupo: await cupoActual(ctx) };
}

/**
 * Programación's «IA Predecesoras» (redesign, phase 7): reviews the sequence the schedule has and proposes
 * links to add or remove and warnings. Nothing is saved: a person accepts each one on the Gantt.
 */
export async function revisarSecuenciaIA(ctx: Ctx, body: unknown): Promise<{ sugerencias: SugerenciaSecuencia[]; descartadas: number; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const contexto = texto(o.contexto, "Descripción del proyecto", MAX_CONTEXTO_IA);
  const instruccion = texto(o.instruccion, "Instrucción", MAX_INSTRUCCION_IA);
  if (!Array.isArray(o.actividades) || o.actividades.length < 2) bad("Se necesitan al menos dos actividades para revisar la secuencia.");
  if (o.actividades.length > MAX_ACTIVIDADES_SECUENCIA_IA) bad(`Máximo ${MAX_ACTIVIDADES_SECUENCIA_IA} actividades por revisión: elija un grupo más pequeño.`);
  const ids = new Set<string>();
  const brutas = o.actividades.map((v, i) => {
    const a = (v ?? {}) as Record<string, unknown>;
    const what = `Actividad ${i + 1}`;
    const id = idValido(a.id, what);
    if (ids.has(id)) bad(`${what}: está repetida.`);
    ids.add(id);
    if (a.predecesoras !== undefined && (!Array.isArray(a.predecesoras) || a.predecesoras.length > 20)) bad(`${what}: predecesoras no válidas.`);
    return { a, what, id };
  });
  const actividades = brutas.map(({ a, what, id }): ActividadSecuenciaIA => ({
    id,
    nombre: texto(a.nombre, `${what}: nombre`, 300, true),
    unidad: texto(a.unidad, `${what}: unidad`, 40),
    duracion: cifra(a.duracion ?? 0, `${what}: duración`, 100_000)!,
    ruta: texto(a.ruta, `${what}: grupo`, 600),
    critica: a.critica === true,
    estimada: a.estimada === true,
    cuadrillas: typeof a.cuadrillas === "number" && Number.isFinite(a.cuadrillas) ? Math.min(Math.max(Math.round(a.cuadrillas), 1), 1000) : 1,
    avance: typeof a.avance === "number" && Number.isFinite(a.avance) ? Math.min(Math.max(a.avance, 0), 100) : null,
    predecesoras: ((a.predecesoras as unknown[] | undefined) ?? []).flatMap((v) => {
      const d = (v ?? {}) as Record<string, unknown>;
      const de = typeof d.id === "string" ? d.id : "";
      const tipo = d.tipo;
      if (!ids.has(de) || de === id || (tipo !== "FC" && tipo !== "CC" && tipo !== "FF")) return [];
      const desfase = typeof d.desfase === "number" && Number.isFinite(d.desfase) ? redondear(d.desfase, 2) : 0;
      return [{ id: de, tipo, desfase }];
    }),
  }));
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "programa",
    version: VERSION_PROMPT_SECUENCIA,
    sistema: SISTEMA_SECUENCIA,
    usuario: mensajeSecuencia(contexto, actividades, instruccion),
    esquema: ESQUEMA_SECUENCIA,
    maxTokens: maxTokensSecuencia(actividades.length),
    esfuerzo: ESFUERZO,
    items: actividades.length,
    leer: (t) => leerSecuencia(t, actividades),
    resumen: (r) => `Revisión de la secuencia: ${r.sugerencias.length} sugerencia(s) para ${actividades.length} actividades${r.descartadas ? `, ${r.descartadas} descartada(s)` : ""}`,
  });
  return { ...resultado, costoCop, cupo: await cupoActual(ctx) };
}

/** Reference rendimientos: for each partida, the row of the owner's table that is the same work (descriptions only; a person decides). */
export async function emparejarRendimientosIA(ctx: Ctx, body: unknown): Promise<{ propuestas: EmparejamientoRend[]; costoCop: number; cupo: EstadoCupo }> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(o.partidas) || o.partidas.length === 0) bad("Elige al menos una partida.");
  if (o.partidas.length > MAX_PARTIDAS_REND_IA) bad(`Máximo ${MAX_PARTIDAS_REND_IA} partidas por solicitud.`);
  const partidas = o.partidas.map((v, i): PartidaRendIA => {
    const p = (v ?? {}) as Record<string, unknown>;
    const what = `Partida ${i + 1}`;
    if (!Array.isArray(p.candidatos) || p.candidatos.length === 0) bad(`${what}: sin renglones de la tabla.`);
    if (p.candidatos.length > MAX_CANDIDATOS_REND_IA) bad(`${what}: máximo ${MAX_CANDIDATOS_REND_IA} renglones.`);
    return {
      descripcion: texto(p.descripcion, `${what}: descripción`, 300, true),
      unidad: texto(p.unidad, `${what}: unidad`, 20),
      candidatos: p.candidatos.map((c, k) => {
        const x = (c ?? {}) as Record<string, unknown>;
        return { descripcion: texto(x.descripcion, `${what}: renglón ${k + 1}`, 300, true), fuente: texto(x.fuente, `${what}: fuente ${k + 1}`, 120) };
      }),
    };
  });
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "apu",
    version: VERSION_PROMPT_RENDIMIENTOS,
    sistema: SISTEMA_RENDIMIENTOS,
    usuario: mensajeRendimientos(partidas),
    esquema: ESQUEMA_RENDIMIENTOS,
    maxTokens: maxTokensRendimientos(partidas.length),
    esfuerzo: ESFUERZO,
    items: partidas.length,
    leer: (t) => leerRendimientos(t, partidas),
    resumen: (r) => `Rendimientos de referencia: ${r.filter((x) => x.candidato !== null).length} de ${partidas.length} partidas emparejadas`,
  });
  return { propuestas: resultado, costoCop, cupo: await cupoActual(ctx) };
}

/** What was applied of a sequence: for each activity, its package (or none: [] ) and some of its proposed predecessors. */
function validarFinalPrograma(f: Record<string, unknown>, what: string, b: BorradorProgramaIA): PropuestaPrograma {
  const lista = Array.isArray(f.actividades) ? f.actividades : bad(`${what}: faltan las actividades.`);
  const propuestas = new Map(b.propuesta.actividades.map((a) => [a.id, a]));
  const vistas = new Set<string>();
  return {
    alcance: b.propuesta.alcance,
    actividades: lista.map((v, i) => {
      const x = (v ?? {}) as Record<string, unknown>;
      const p = typeof x.id === "string" ? propuestas.get(x.id) : undefined;
      if (!p || vistas.has(p.id)) bad(`${what}: la actividad ${i + 1} no es de la propuesta.`);
      vistas.add(p.id);
      const paquete = Array.isArray(x.paquete) && x.paquete.length ? p.paquete : [];
      const elegidas = new Set((Array.isArray(x.predecesoras) ? x.predecesoras : []).map((d) => (d as { id?: unknown })?.id));
      return { id: p.id, paquete, predecesoras: p.predecesoras.filter((d) => elegidas.has(d.id)) };
    }),
  };
}

// ---------------------------------------------------------------- phase 5: questions about the budget

function validarHistorial(value: unknown): MensajeChatIA[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) bad("Conversación: se esperaba una lista.");
  return value.slice(-MAX_HISTORIAL_CHAT).map((v, i) => {
    const m = (v ?? {}) as Record<string, unknown>;
    if (m.rol !== "usuario" && m.rol !== "asistente") bad(`Conversación ${i + 1}: rol no válido.`);
    return { rol: m.rol, texto: texto(m.texto, `Conversación ${i + 1}`, 8000, true) };
  });
}

/**
 * Phase 5: answers a question about the open budget, which the browser sends
 * as text (as computed on screen). It only reads: nothing is saved but the log.
 */
export async function chatIA(ctx: Ctx, body: unknown): Promise<RespuestaChatIA> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const pregunta = texto(o.pregunta, "La pregunta", MAX_PREGUNTA_CHAT, true);
  const contexto = texto(o.contexto, "El presupuesto", MAX_CONTEXTO_CHAT, true);
  const historial = validarHistorial(o.historial);
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "chat",
    version: VERSION_PROMPT_CHAT,
    sistema: SISTEMA_CHAT,
    datosFijos: presupuestoComoDatos(contexto),
    usuario: mensajeChat(historial, pregunta),
    esquema: ESQUEMA_CHAT,
    maxTokens: 6000,
    esfuerzo: ESFUERZO,
    items: 0,
    leer: leerChat,
    resumen: () => `Pregunta: ${pregunta.replace(/\s+/g, " ").slice(0, 120)}`,
  });
  return { ...resultado, costoCop, cupo: await cupoActual(ctx) };
}

/**
 * The schedule assistant's chat: the browser sends what is on screen as text
 * (no prices); the model says what kind of request it is and answers. It only
 * reads: nothing is saved but the log.
 */
export async function chatProgramacionIA(ctx: Ctx, body: unknown): Promise<RespuestaChatProgIA> {
  await requireEdit(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const pregunta = texto(o.pregunta, "La pregunta", MAX_PREGUNTA_CHAT, true);
  const contexto = texto(o.contexto, "La programación", MAX_CONTEXTO_CHAT_PROG, true);
  const historial = validarHistorial(o.historial);
  const { resultado, costoCop } = await llamar(ctx, {
    tarea: "chat",
    version: VERSION_PROMPT_CHAT_PROG,
    sistema: SISTEMA_CHAT_PROG,
    datosFijos: programacionComoDatos(contexto),
    usuario: mensajeChatProg(historial, pregunta),
    esquema: ESQUEMA_CHAT_PROG,
    maxTokens: 4000,
    esfuerzo: ESFUERZO,
    items: 0,
    leer: leerChatProg,
    resumen: (r) => `Programación (${r.intencion}): ${pregunta.replace(/\s+/g, " ").slice(0, 120)}`,
  });
  return { ...resultado, costoCop, cupo: await cupoActual(ctx) };
}

// ---------------------------------------------------------------- drafts

/** The drafts of a task waiting for review. */
export async function listarBorradoresIA(ctx: Ctx, tarea: unknown = "edt"): Promise<{ borradores: BorradorGenerico[] }> {
  await requireEdit(ctx);
  const t: TareaIA = TAREAS_CON_BORRADORES.includes(tarea as TareaIA) ? (tarea as TareaIA) : "edt";
  return { borradores: await ctx.store.borradoresIA(ctx.projectId, { estado: "pendiente", tarea: t }) };
}

/**
 * JSON with its keys sorted: what was proposed comes back from the database
 * (jsonb) with its keys in another order, so comparing plain JSON would count
 * every accepted draft as edited.
 */
export function canonico(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonico).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** What was applied of an analysis: its lines (some may be removed) with their crews or quantities, and the yield. */
function validarFinalApu(f: Record<string, unknown>, what: string, b: BorradorApuIA): PropuestaApu {
  const p = b.propuesta;
  const rendimiento = cifra(f.rendimiento, `${what}: rendimiento`, 1_000_000)!;
  if (!(rendimiento > 0)) bad(`${what}: el rendimiento debe ser mayor que 0.`);
  const lineas = Array.isArray(f.lineas) ? f.lineas : bad(`${what}: faltan las líneas del análisis.`);
  if (lineas.length > MAX_LINEAS_APU) bad(`${what}: máximo ${MAX_LINEAS_APU} líneas.`);
  const propuestas = new Map(p.lineas.map((l) => [claveLinea(l), l]));
  return {
    rendimiento: redondear(rendimiento, 4),
    lineas: lineas.map((v, i): LineaApuIA => {
      const x = (v ?? {}) as Record<string, unknown>;
      const l = propuestas.get(
        claveLinea({ insumoId: typeof x.insumoId === "string" ? x.insumoId : null, descripcion: String(x.descripcion ?? ""), unidad: String(x.unidad ?? "") })
      );
      if (!l) bad(`${what}: la línea ${i + 1} no es de la propuesta.`);
      return l.cuadrilla === null
        ? { ...l, cantidad: redondear(cifra(x.cantidad, `${what}: cantidad de la línea ${i + 1}`, 10_000_000)!, 4) }
        : { ...l, cuadrilla: redondear(cifra(x.cuadrilla, `${what}: cuadrilla de la línea ${i + 1}`, MAX_CUADRILLA)!, 4) };
    }),
    supuestos: p.supuestos,
    confianza: p.confianza,
  };
}

function validarFinalEdt(f: Record<string, unknown>, what: string): PropuestaEdtFinal {
  return { descripcion: texto(f.descripcion, `${what}: descripción`, MAX_TEXTO_EDT_IA), criterios: texto(f.criterios, `${what}: criterios`, MAX_TEXTO_EDT_IA) };
}

function validarFinalInsumo(f: Record<string, unknown>, what: string, b: BorradorInsumoIA): PropuestaInsumo {
  if (!TIPOS_INSUMO.includes(f.tipo as TipoInsumo)) bad(`${what}: tipo no válido.`);
  return {
    descripcion: texto(f.descripcion, `${what}: descripción`, 300, true).toUpperCase(),
    unidad: texto(f.unidad, `${what}: unidad`, 20).toUpperCase(),
    tipo: f.tipo as TipoInsumo,
    usadoEn: b.propuesta.usadoEn,
  };
}

function validarFinalCapitulo(f: Record<string, unknown>, what: string, b: BorradorEstructuraIA): PropuestaCapitulo {
  const partidas = Array.isArray(f.partidas) ? f.partidas : bad(`${what}: faltan las partidas.`);
  if (partidas.length > MAX_PARTIDAS_CAPITULO) bad(`${what}: máximo ${MAX_PARTIDAS_CAPITULO} partidas.`);
  const delCatalogo = new Set(b.propuesta.partidas.map((p) => p.catalogoId).filter(Boolean));
  return {
    titulo: texto(f.titulo, `${what}: título`, 120, true).toUpperCase(),
    alcance: texto(f.alcance, `${what}: alcance`, 300),
    porPiso: f.porPiso === true,
    partidas: partidas.map((v, i) => {
      const p = (v ?? {}) as Record<string, unknown>;
      const catalogoId = typeof p.catalogoId === "string" && delCatalogo.has(p.catalogoId) ? p.catalogoId : null;
      return { catalogoId, descripcion: texto(p.descripcion, `${what}: partida ${i + 1}`, 300, true), unidad: texto(p.unidad, `${what}: unidad ${i + 1}`, 20) };
    }),
  };
}

/**
 * { decisiones: [{ id, estado: "aceptado" | "rechazado", final? }] }, for drafts of any task.
 * The budget or the catalog change in the browser (and are saved as always);
 * this records what was accepted, edited or rejected. `final` is what was
 * applied (the proposal if not given); it counts as edited when it differs.
 */
export async function decidirBorradoresIA(ctx: Ctx, body: unknown): Promise<{ decididos: number; resumen: ResumenesIA }> {
  await requireEdit(ctx);
  const lista = (body as { decisiones?: unknown } | null)?.decisiones;
  if (!Array.isArray(lista) || lista.length === 0) bad("No hay decisiones.");
  if (lista.length > MAX_DECISIONES) bad(`Máximo ${MAX_DECISIONES} decisiones por envío.`);
  const pedidas = lista.map((v, i) => {
    const d = (v ?? {}) as Record<string, unknown>;
    if (typeof d.id !== "string" || !UUID_RE.test(d.id)) bad(`Decisión ${i + 1}: id no válido.`);
    if (d.estado !== "aceptado" && d.estado !== "rechazado") bad(`Decisión ${i + 1}: debe ser aceptado o rechazado.`);
    return { id: d.id, estado: d.estado as "aceptado" | "rechazado", final: d.final as Record<string, unknown> | undefined, n: i + 1 };
  });
  const borradores = new Map((await ctx.store.borradoresIA(ctx.projectId, { estado: "pendiente", ids: pedidas.map((d) => d.id) })).map((b) => [b.id, b]));
  const decisiones = pedidas
    .filter((d) => borradores.has(d.id))
    .map((d) => {
      const b = borradores.get(d.id)!;
      if (d.estado === "rechazado") return { id: d.id, estado: d.estado, editado: false, final: null };
      const what = `Decisión ${d.n}`;
      const f = d.final && typeof d.final === "object" ? d.final : null;
      const final =
        b.tarea === "edt"
          ? f
            ? validarFinalEdt(f, what)
            : { descripcion: (b as BorradorIA).propuesta.descripcion, criterios: (b as BorradorIA).propuesta.criterios }
          : b.tarea === "insumos"
            ? f
              ? validarFinalInsumo(f, what, b as BorradorInsumoIA)
              : (b as BorradorInsumoIA).propuesta
            : b.tarea === "apu"
              ? f
                ? validarFinalApu(f, what, b as BorradorApuIA)
                : (b as BorradorApuIA).propuesta
              : b.tarea === "programa"
                ? f
                  ? validarFinalPrograma(f, what, b as BorradorProgramaIA)
                  : (b as BorradorProgramaIA).propuesta
              : f
                ? validarFinalCapitulo(f, what, b as BorradorEstructuraIA)
                : (b as BorradorEstructuraIA).propuesta;
      const propuesta = b.tarea === "edt" ? { descripcion: (b as BorradorIA).propuesta.descripcion, criterios: (b as BorradorIA).propuesta.criterios } : b.propuesta;
      return { id: d.id, estado: d.estado, editado: canonico(final) !== canonico(propuesta), final };
    });
  const decididos = decisiones.length ? await ctx.store.decidirBorradoresIA(ctx.projectId, decisiones, ctx.caller.name) : 0;
  return { decididos, resumen: await ctx.store.resumenBorradoresIA(ctx.projectId) };
}
