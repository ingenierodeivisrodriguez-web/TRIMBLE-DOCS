import { randomUUID } from "node:crypto";
import { type Accion, AccionInvalida, permisoAccion, validarDatosAccion, validarPlanta, validarUbicacion } from "./acciones";
import { buscarEnCarpeta, type Carpeta, type ClienteTrimble, crearCarpeta, estadoSubida, explicarEstado, iniciarSubida as iniciarSubidaCde, leerCarpeta, urlDescarga } from "../compras/cde";
import { Caller, ServiceError } from "../propiedades/service";
import { StoreError } from "../propiedades/store";
import { TrimbleApiError } from "../trimbleApi";
import { armarCodigo, CARPETA_PLANOS, nombreArchivo, nombreArchivoPlano, rutaCarpetas, siguienteNumero } from "./codigos";
import { planRenombrarPiso, planRenombrarTorre, type ReferenciaPiso, validarReferencia } from "./pisos";
import { ordenarUnidades, type TorreObra, type UnidadConstructiva, unidadDeTorre, validarTorre, validarUnidad } from "./unidades";
import { enBogota, fmtFecha, fmtFechaHora } from "./fechas";
import { leerCabeceraJpeg } from "./jpeg";
import { aCop, costoUsd, fmtCop, inicioDeMes } from "../presupuesto/ia/cupo";
import { claveRef, nombreClase } from "./elementos";
import { ESQUEMA_COMPARAR, ESQUEMA_RESPUESTA, leerRespuesta, listaParaIA, NOMBRE_ESTADO, paraAnalizar, porcentajeDe, proponer, type RespuestaElemento, SISTEMA, SISTEMA_COMPARAR, VERSION_INSTRUCCIONES, VERSION_INSTRUCCIONES_COMPARAR, verificablePorFoto } from "./estados";
import type { ClienteVision, ConfigIA, RespuestaVision } from "./ia";
import { ConflictoVersion, I360Store, PuntoInactivo, Repetido } from "./store";
import { leerCalibracion } from "./plano";
import { type FotoAMover, type FotoMovida, esNombreAntiguo, mismoContenido, planReorganizacion } from "./reorganizar";
import { type CopiaPlanoCde, MAX_BYTES_PLANO, type NuevoPlano, type PlanoPiso, type PlanoVista } from "./types";
import type { LecturaPresupuesto } from "../lecturas/presupuesto";
import { PESO_EN_EJECUCION, PESOS_EN_EJECUCION, Seguimiento, type SeguimientoResponse } from "./seguimiento";
import {
  ALTURA_INICIAL_M,
  Analisis,
  AnalisisVista,
  AsociacionResponse,
  CARPETA_INICIAL,
  Captura,
  CapturaVista,
  ConfigI360,
  ElementoDePunto,
  ElementoPunto,
  ElementosPuntoResponse,
  ElementoUbicado,
  EstadoIAResponse,
  EstadoResponse,
  EstadoVigente,
  HistorialElemento,
  ResultadoIA,
  Foto,
  Punto,
  PuntoVista,
  SubidaResponse,
} from "./types";
import { validarAlineacion, validarBusquedaElementos, validarCambioEstado, validarCambiosElementos, validarDecisiones, validarNuevoAnalisis, validarCambiosPunto, validarConfig, validarId, validarMotivo, validarNotaValidacion, validarNuevaSubida, validarNuevoPunto } from "./validate";

/**
 * Rules of Inspección 360° (first stage, owner's decisions of 26-11-2026):
 * - Any member of the project sees the points and their photos.
 * - The project's administrators and the editors they choose create points, upload photos and
 *   cancel captures; only administrators change the configuration.
 * - Nothing is deleted: a point is deactivated and a capture cancelled, always with a reason.
 *   A point's code is never reused.
 * - The photo goes to the CDE (folder Inspección 360 / torre / piso / unidad / punto) with a fixed
 *   name; Supabase only keeps it while it is on its way there.
 * - Model elements (owner's decisions of 30-11-2026): each point lists the elements it sees, by
 *   model file and IFC GUID. An element is active in one point only (the database refuses a
 *   second one); the panel adds what it finds from the tripod, and a person adds, removes or
 *   moves elements. Moving one from another point needs the person's confirmation; removing
 *   keeps the row as history, and what a person removed stays out of that point's automatic run.
 */

export interface DepsI360 {
  /** Trimble Core API client with the caller's token, and the project's root folder. */
  cde?: () => Promise<{ cliente: ClienteTrimble; rootId: string }>;
  /** PUT of the photo to Trimble's signed upload URL (no token, no content type). */
  enviar?: (url: string, datos: Uint8Array) => Promise<number>;
  /** GET of a file's content from Trimble's signed download URL (throws with the reason when it fails). */
  descargar?: (url: string) => Promise<Uint8Array>;
  esperar?: (ms: number) => Promise<void>;
  /** The AI's settings (Vercel variables) and the model client (null when it is off). */
  ia?: () => { config: ConfigIA; cliente: ClienteVision | null };
  /** Read-only access to the Presupuesto of the same project (cuadro de seguimiento). */
  presupuesto?: () => LecturaPresupuesto;
}

export interface Ctx {
  projectId: string;
  caller: Caller;
  store: I360Store;
  deps: DepsI360;
  /** Injected in tests. */
  ahora?: () => Date;
}

const ahoraDe = (ctx: Ctx) => (ctx.ahora ? ctx.ahora() : new Date());
const CONFIG_INICIAL: ConfigI360 = { codigoProyecto: null, carpetaNombre: CARPETA_INICIAL, editores: [], inspectores: [], version: 0, actualizado: null, actualizadoPor: null };

export function traducir(err: unknown): unknown {
  if (err instanceof ConflictoVersion) return new ServiceError("Otra persona guardó cambios antes que usted. Se recargaron los datos; revise y vuelva a guardar.", 409, "version-conflict");
  if (err instanceof Repetido) return new ServiceError("Ya existe un punto con ese código en el proyecto.", 409, "codigo-repetido");
  if (err instanceof PuntoInactivo) return new ServiceError("El punto está inactivo: actívelo antes de asociarle elementos del modelo.", 409, "punto-inactivo");
  if (err instanceof StoreError && err.status === 404) return new ServiceError(err.message, 404, "no-existe");
  return err;
}

async function config(ctx: Ctx): Promise<ConfigI360> {
  return (await ctx.store.getConfig(ctx.projectId)) ?? CONFIG_INICIAL;
}

function puedeEditar(ctx: Ctx, c: ConfigI360): boolean {
  return ctx.caller.isAdmin || c.editores.includes(ctx.caller.id);
}

/** Validates photos and the state of elements (bloque 17): the administrators and the config's inspectors. */
function esInspector(ctx: Ctx, c: ConfigI360): boolean {
  return ctx.caller.isAdmin || c.inspectores.includes(ctx.caller.id);
}

async function exigirInspector(ctx: Ctx): Promise<ConfigI360> {
  const c = await config(ctx);
  if (!esInspector(ctx, c)) throw new ServiceError("Solo los administradores del proyecto y los inspectores de Inspección 360° validan fotos y estados de los elementos.", 403, "sin-permiso");
  return c;
}

async function exigirEditor(ctx: Ctx): Promise<ConfigI360> {
  const c = await config(ctx);
  if (!puedeEditar(ctx, c)) throw new ServiceError("Solo los administradores del proyecto y los editores de Inspección 360° pueden hacer esto.", 403, "sin-permiso");
  return c;
}

export async function estado(ctx: Ctx): Promise<EstadoResponse> {
  const c = await config(ctx);
  return {
    config: c,
    esAdmin: ctx.caller.isAdmin,
    puedeEditar: puedeEditar(ctx, c),
    esInspector: esInspector(ctx, c),
    usuario: { id: ctx.caller.id, nombre: ctx.caller.name },
    almacenamiento: ctx.store.archivos.disponible,
  };
}

export async function guardarConfig(ctx: Ctx, body: unknown): Promise<ConfigI360> {
  if (!ctx.caller.isAdmin) throw new ServiceError("Solo los administradores del proyecto cambian la configuración.", 403, "sin-permiso");
  const v = validarConfig(body);
  const actual = await config(ctx);
  // The project code is in every point code: once there are points it cannot change.
  if (actual.codigoProyecto && v.codigoProyecto !== actual.codigoProyecto && (await ctx.store.listarPuntos(ctx.projectId)).length > 0) {
    throw new ServiceError(`El código del proyecto (${actual.codigoProyecto}) ya está en los códigos de los puntos y no se puede cambiar.`, 409, "codigo-en-uso");
  }
  return ctx.store.saveConfig(
    ctx.projectId,
    { codigoProyecto: v.codigoProyecto, carpetaNombre: v.carpetaNombre ?? actual.carpetaNombre, editores: v.editores, inspectores: v.inspectores ?? actual.inspectores },
    v.version,
    ctx.caller.name || ctx.caller.id,
  );
}

export async function listarPuntos(ctx: Ctx): Promise<PuntoVista[]> {
  const [puntos, capturas] = await Promise.all([ctx.store.listarPuntos(ctx.projectId), ctx.store.listarCapturas(ctx.projectId)]);
  const resumen = new Map<string, { capturas: number; ultima: string | null }>();
  for (const c of capturas) {
    if (c.estado !== "lista") continue;
    const r = resumen.get(c.puntoId) ?? { capturas: 0, ultima: null };
    r.capturas++;
    if (!r.ultima || Date.parse(c.tomadaEn) > Date.parse(r.ultima)) r.ultima = c.tomadaEn;
    resumen.set(c.puntoId, r);
  }
  return puntos.map((p) => ({ ...p, capturas: resumen.get(p.id)?.capturas ?? 0, ultimaCaptura: resumen.get(p.id)?.ultima ?? null }));
}

export async function crearPunto(ctx: Ctx, body: unknown): Promise<PuntoVista> {
  const c = await exigirEditor(ctx);
  if (!c.codigoProyecto) throw new ServiceError("Antes de crear puntos, un administrador debe fijar el código del proyecto (por ejemplo MAL) en la configuración.", 409, "sin-codigo-proyecto");
  const n = validarNuevoPunto(body);
  const existentes = await ctx.store.listarPuntos(ctx.projectId);
  const numero = n.numero ?? siguienteNumero(existentes, n.torre, n.piso, n.unidad);
  const codigo = armarCodigo({ proyecto: c.codigoProyecto, torre: n.torre, piso: n.piso, unidad: n.unidad, numero });
  if (existentes.some((p) => p.codigo === codigo)) throw new ServiceError(`El punto ${codigo} ya existe (los códigos no se reutilizan, aunque el punto esté inactivo).`, 409, "codigo-repetido");
  const altura = n.alturaM ?? ALTURA_INICIAL_M;
  const ahora = ahoraDe(ctx).toISOString();
  const punto: Punto = {
    id: randomUUID(),
    projectId: ctx.projectId,
    codigo,
    torre: n.torre,
    piso: n.piso,
    unidad: n.unidad,
    numero,
    espacio: n.espacio ?? "",
    zona: n.zona ?? "",
    referenciaFisica: n.referenciaFisica ?? "",
    modelId: n.modelId,
    versionId: n.versionId ?? null,
    x: n.piso3d[0],
    y: n.piso3d[1],
    z: n.piso3d[2] + altura,
    alturaM: altura,
    rumboGrados: n.rumboGrados ?? null,
    estado: "activo",
    motivo: "",
    version: 1,
    creado: ahora,
    creadoPor: ctx.caller.id,
    creadoPorNombre: ctx.caller.name,
    actualizado: ahora,
    actualizadoPor: null,
  };
  return { ...(await ctx.store.crearPunto(punto)), capturas: 0, ultimaCaptura: null };
}

export async function editarPunto(ctx: Ctx, id: string, body: unknown): Promise<Punto> {
  await exigirEditor(ctx);
  const actual = await ctx.store.obtenerPunto(ctx.projectId, validarId(id));
  if (!actual) throw new ServiceError("Ese punto no existe en este proyecto.", 404, "no-existe");
  const c = validarCambiosPunto(body);
  const cambios: Partial<Punto> = { actualizadoPor: ctx.caller.name || ctx.caller.id };
  if (c.espacio !== undefined) cambios.espacio = c.espacio;
  if (c.zona !== undefined) cambios.zona = c.zona;
  if (c.referenciaFisica !== undefined) cambios.referenciaFisica = c.referenciaFisica;
  if (c.rumboGrados !== undefined) cambios.rumboGrados = c.rumboGrados;
  if (c.alturaM !== undefined && c.alturaM !== actual.alturaM) {
    // The stored z is floor + tripod height: keep the floor, change the height.
    cambios.alturaM = c.alturaM;
    cambios.z = actual.z - actual.alturaM + c.alturaM;
  }
  if (c.estado) {
    cambios.estado = c.estado;
    cambios.motivo = c.estado === "inactivo" ? c.motivo ?? "" : "";
  }
  const guardado = await ctx.store.actualizarPunto(ctx.projectId, actual.id, c.version, cambios);
  if (guardado.estado === "inactivo" && actual.estado === "activo") {
    // An inactive point lets go of its elements so other points can take them (history kept).
    await ctx.store.soltarElementos(ctx.projectId, actual.id, ctx.caller.name || ctx.caller.id, `Punto desactivado: ${guardado.motivo}`).catch((err) => {
      if (!(err instanceof StoreError && /inspeccion-360\.sql/.test(err.message))) console.error("[inspeccion-360] No se soltaron los elementos del punto desactivado:", err);
    });
  }
  return guardado;
}

const porClase = (a: ElementoPunto, b: ElementoPunto) => a.clase.localeCompare(b.clase) || a.nombre.localeCompare(b.nombre) || a.guid.localeCompare(b.guid);

async function puntoExistente(ctx: Ctx, id: string) {
  const punto = await ctx.store.obtenerPunto(ctx.projectId, validarId(id));
  if (!punto) throw new ServiceError("Ese punto no existe en este proyecto.", 404, "no-existe");
  return punto;
}

/** The model elements a point sees, and the ones a person removed from it. */
export async function elementosDePunto(ctx: Ctx, puntoId: string): Promise<ElementosPuntoResponse> {
  const punto = await puntoExistente(ctx, puntoId);
  const r = await ctx.store.elementosDePunto(ctx.projectId, punto.id);
  return { elementos: r.activos.sort(porClase), descartados: r.quitadosAMano };
}

/**
 * Adds and removes elements of a point (editors). Elements already in another point stay there
 * unless they come in `mover`; they return as conflicts so the person decides.
 */
export async function asociarElementos(ctx: Ctx, puntoId: string, body: unknown): Promise<AsociacionResponse> {
  await exigirEditor(ctx);
  const punto = await puntoExistente(ctx, puntoId);
  const cambios = validarCambiosElementos(body);
  if (punto.estado !== "activo" && cambios.agregar.length) throw traducir(new PuntoInactivo());
  const r = await ctx.store.asociarElementos(ctx.projectId, punto.id, cambios, "Quitado a mano", true, { id: ctx.caller.id, nombre: ctx.caller.name });
  return { ...r, ...(await elementosDePunto(ctx, punto.id)) };
}

/** Every element linked to a point in the project (to paint each point's elements in its colour). */
export async function elementosDelProyecto(ctx: Ctx): Promise<ElementoDePunto[]> {
  return ctx.store.elementosDelProyecto(ctx.projectId);
}

/** Which point sees each of these elements (only the ones that are in a point come back). */
export async function buscarElementos(ctx: Ctx, body: unknown): Promise<ElementoUbicado[]> {
  const refs = validarBusquedaElementos(body);
  if (!refs.length) return [];
  const [filas, puntos] = await Promise.all([ctx.store.buscarElementos(ctx.projectId, refs), ctx.store.listarPuntos(ctx.projectId)]);
  const codigo = new Map(puntos.map((p) => [p.id, p.codigo]));
  return filas.map((e) => ({ modelId: e.modelId, guid: e.guid, puntoId: e.puntoId, codigo: codigo.get(e.puntoId) ?? "", clase: e.clase, nombre: e.nombre, fuente: e.fuente, distanciaM: e.distanciaM }));
}

function vistaCaptura(ctx: Ctx, c: Captura, f: Foto | undefined, editor: boolean, inspector = false): CapturaVista {
  const foto = f ? (({ rutaTemporal: _r, ...resto }) => resto)(f) : null;
  return { ...c, foto, puedeAnular: editor && c.estado !== "anulada", puedeValidar: inspector && c.estado === "lista" && !c.validadaEn };
}

/**
 * The inspector validates a ready photo (bloque 17, owner's rule of 14-12-2026): only from a validated
 * photo are the states of its elements validated, and only those count in the schedule's cut. A
 * validated photo is not un-validated (it can be annulled with its reason, as always).
 */
export async function validarCaptura(ctx: Ctx, id: string, body: unknown): Promise<CapturaVista> {
  const c = await exigirInspector(ctx);
  const nota = validarNotaValidacion(body);
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, validarId(id));
  if (!captura) throw new ServiceError("Esa foto no existe en este proyecto.", 404, "no-existe");
  if (captura.validadaEn) throw new ServiceError(`Esa foto ya la validó ${captura.validadaPorNombre || "otra persona"} el ${fmtFechaHora(captura.validadaEn)}.`, 409, "ya-validada");
  if (captura.estado !== "lista") throw new ServiceError(captura.estado === "anulada" ? "La foto está anulada: no se valida." : "La foto todavía no está en Trimble Connect: se valida cuando termine de subir.", 409, "no-lista");
  const validada = await ctx.store.validarCaptura(ctx.projectId, captura.id, { id: ctx.caller.id, nombre: ctx.caller.name }, nota);
  if (!validada) {
    const ahora = await ctx.store.obtenerCaptura(ctx.projectId, captura.id);
    throw new ServiceError(ahora?.validadaEn ? `Esa foto ya la validó ${ahora.validadaPorNombre || "otra persona"} el ${fmtFechaHora(ahora.validadaEn)}.` : "La foto cambió mientras usted la validaba: vuelva a abrirla.", 409, "ya-validada");
  }
  const [foto] = await ctx.store.fotosDe(ctx.projectId, [captura.id]);
  return vistaCaptura(ctx, validada, foto, puedeEditar(ctx, c), true);
}

export async function listarCapturas(ctx: Ctx, puntoId: string): Promise<CapturaVista[]> {
  const id = validarId(puntoId);
  const [c, capturas] = await Promise.all([config(ctx), ctx.store.listarCapturas(ctx.projectId, id)]);
  const fotos = await ctx.store.fotosDe(ctx.projectId, capturas.map((x) => x.id));
  const porCaptura = new Map(fotos.filter((f) => f.tipo === "360").map((f) => [f.capturaId, f]));
  // Uploads abandoned more than a day ago are hidden (the person closed the window mid-way).
  const limite = ahoraDe(ctx).getTime() - 24 * 3600 * 1000;
  return capturas
    .filter((x) => x.estado !== "subiendo" || Date.parse(x.creado) > limite)
    .map((x) => vistaCaptura(ctx, x, porCaptura.get(x.id), puedeEditar(ctx, c), esInspector(ctx, c)));
}

export async function iniciarSubida(ctx: Ctx, body: unknown): Promise<SubidaResponse> {
  const c = await exigirEditor(ctx);
  const s = validarNuevaSubida(body, ahoraDe(ctx));
  const punto = await ctx.store.obtenerPunto(ctx.projectId, s.puntoId);
  if (!punto) throw new ServiceError("Ese punto no existe en este proyecto.", 404, "no-existe");
  if (punto.estado !== "activo") throw new ServiceError("El punto está inactivo: actívelo antes de subir fotos.", 409, "punto-inactivo");
  const local = enBogota(s.tomadaEn);
  const base = nombreArchivo(punto.codigo, local).replace(/\.jpg$/, "");
  const usados = new Set(await ctx.store.nombresUsados(ctx.projectId, base));
  let repetido = 1;
  while (usados.has(nombreArchivo(punto.codigo, local, repetido))) repetido++;
  const ahora = ahoraDe(ctx).toISOString();
  const captura: Captura = {
    id: randomUUID(),
    projectId: ctx.projectId,
    puntoId: punto.id,
    tomadaEn: s.tomadaEn,
    observaciones: s.observaciones ?? "",
    estado: "subiendo",
    motivo: "",
    inspectorId: ctx.caller.id,
    inspectorNombre: ctx.caller.name,
    creado: ahora,
    actualizado: ahora,
    actualizadoPor: null,
    giroGrados: 0,
    giroPor: null,
    giroEn: null,
    validadaEn: null,
    validadaPorNombre: "",
    validacionNota: "",
  };
  const fotoId = randomUUID();
  const rutaTemporal = `${ctx.projectId}/${fotoId}.jpg`;
  const foto: Foto = {
    id: fotoId,
    projectId: ctx.projectId,
    capturaId: captura.id,
    tipo: "360",
    nombreArchivo: nombreArchivo(punto.codigo, local, repetido),
    nombreOriginal: s.nombreOriginal,
    tamano: s.tamano,
    ancho: s.ancho ?? null,
    alto: s.alto ?? null,
    miniatura: s.miniatura,
    rutaTemporal,
    cdeCarpetaId: null,
    cdeFileId: null,
    cdeVersionId: null,
    estado: "subiendo",
    error: "",
    creado: ahora,
    actualizado: ahora,
  };
  const url = await ctx.store.archivos.firmarSubida(rutaTemporal);
  const guardada = await ctx.store.crearCaptura(captura);
  const f = await ctx.store.crearFoto(foto);
  return { captura: vistaCaptura(ctx, guardada, f, puedeEditar(ctx, c)), url };
}

/** Finds or creates each folder of the path under the project's root. */
async function carpetaDeRuta(cliente: ClienteTrimble, rootId: string, nombres: string[]): Promise<Carpeta> {
  const raiz = await leerCarpeta(cliente, rootId);
  if (!raiz.carpeta) throw new Error(`no se pudo leer la carpeta raíz del proyecto (${explicarEstado(raiz.respuesta.estado)})`);
  let padre = raiz.carpeta;
  for (const nombre of nombres) {
    const hallada = await buscarEnCarpeta(cliente, padre.id, nombre, "FOLDER");
    if (hallada) {
      padre = { id: hallada.id, versionId: hallada.versionId, nombre, permiso: null };
      continue;
    }
    const creada = await crearCarpeta(cliente, padre, nombre);
    if (!creada.carpeta) throw new Error(`no se pudo crear la carpeta "${nombre}" (${explicarEstado(creada.respuesta.estado)})`);
    padre = creada.carpeta;
  }
  return padre;
}

/** Uploads a file to a CDE folder and waits until Trimble registers it; throws with the reason (`que`: «la foto», «el plano»). */
async function subirAlCde(ctx: Ctx, cliente: ClienteTrimble, carpetaId: string, nombre: string, datos: Uint8Array, opciones: { soloNuevo?: boolean; siVersion?: string }, que: string): Promise<{ fileId: string; versionId: string }> {
  const enviar = ctx.deps.enviar;
  if (!enviar) throw new Error("la conexión con Trimble Connect no está disponible");
  const esperar = ctx.deps.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const s = await iniciarSubidaCde(cliente, carpetaId, nombre, opciones);
  if (!s.uploadId || !s.url) throw new Error(`Trimble no aceptó iniciar la subida (${s.errorReason || explicarEstado(s.respuesta.estado)})`);
  const http = await enviar(s.url, datos);
  if (http < 200 || http >= 300) throw new Error(`el almacenamiento de Trimble rechazó ${que} (HTTP ${http})`);
  let e = await estadoSubida(cliente, s.uploadId);
  for (let i = 0; i < 20 && e.status !== "DONE" && e.status !== "ERROR" && e.status !== "EXPIRED"; i++) {
    await esperar(1500);
    e = await estadoSubida(cliente, s.uploadId);
  }
  if (e.status !== "DONE" || !e.fileId || !e.versionId) throw new Error(`Trimble no terminó de registrar ${que} (${e.status ?? "sin estado"}${e.errorReason ? `: ${e.errorReason}` : ""})`);
  return { fileId: e.fileId, versionId: e.versionId };
}

/**
 * The browser already put the photo in Supabase: copy it to its folder in the CDE, register it
 * and remove the temporary copy. A retry never creates a second file (fixed name; if Trimble
 * already has it, it is only confirmed).
 */
export async function confirmarSubida(ctx: Ctx, fotoId: string): Promise<CapturaVista> {
  const c = await exigirEditor(ctx);
  const foto = await ctx.store.obtenerFoto(ctx.projectId, validarId(fotoId));
  if (!foto) throw new ServiceError("Esa foto no existe en este proyecto.", 404, "no-existe");
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, foto.capturaId);
  if (!captura) throw new ServiceError("La captura de la foto no existe.", 404, "no-existe");
  if (foto.estado === "en_cde") return vistaCaptura(ctx, captura, foto, true);
  if (captura.estado === "anulada") throw new ServiceError("La captura está anulada.", 409, "anulada");
  const punto = await ctx.store.obtenerPunto(ctx.projectId, captura.puntoId);
  if (!punto) throw new ServiceError("El punto de la foto no existe.", 404, "no-existe");
  if (!foto.rutaTemporal) throw new ServiceError("La foto no tiene copia temporal: vuelva a subirla.", 409, "sin-archivo");
  const datos = await ctx.store.archivos.leer(foto.rutaTemporal);
  if (!datos) throw new ServiceError("La foto no llegó al almacenamiento temporal: vuelva a subirla.", 409, "sin-archivo");
  if (datos.length !== foto.tamano) throw new ServiceError(`La foto llegó incompleta (${datos.length} de ${foto.tamano} bytes): vuelva a subirla.`, 409, "incompleta");
  if (!leerCabeceraJpeg(datos.subarray(0, 1 << 20))) throw new ServiceError("El archivo no es una imagen JPG.", 400, "no-es-jpeg");
  if (!ctx.deps.cde || !ctx.deps.enviar) throw new ServiceError("La conexión con Trimble Connect no está disponible.", 503, "sin-trimble");
  try {
    const { cliente, rootId } = await ctx.deps.cde();
    const carpeta = await carpetaDeRuta(cliente, rootId, rutaCarpetas(c.carpetaNombre, punto));
    let fileId: string;
    let versionId: string;
    const existente = await buscarEnCarpeta(cliente, carpeta.id, foto.nombreArchivo, "FILE");
    if (existente?.versionId) {
      fileId = existente.id;
      versionId = existente.versionId;
    } else {
      ({ fileId, versionId } = await subirAlCde(ctx, cliente, carpeta.id, foto.nombreArchivo, datos, { soloNuevo: true }, "la foto"));
    }
    const lista = await ctx.store.actualizarFoto(ctx.projectId, foto.id, { estado: "en_cde", cdeCarpetaId: carpeta.id, cdeFileId: fileId, cdeVersionId: versionId, rutaTemporal: null, error: "" });
    const capturaLista = await ctx.store.actualizarCaptura(ctx.projectId, captura.id, { estado: "lista" });
    await ctx.store.archivos.borrar([foto.rutaTemporal]).catch(() => {});
    return vistaCaptura(ctx, capturaLista, lista, true);
  } catch (err) {
    if (err instanceof TrimbleApiError && err.status === 401) throw err;
    const mensaje = err instanceof Error ? err.message : String(err);
    await ctx.store.actualizarFoto(ctx.projectId, foto.id, { estado: "error", error: mensaje.slice(0, 2000) }).catch(() => {});
    await ctx.store.actualizarCaptura(ctx.projectId, captura.id, { estado: "error" }).catch(() => {});
    throw new ServiceError(`La foto quedó guardada temporalmente pero no pasó a Trimble Connect: ${mensaje}. Puede reintentar.`, 502, "cde");
  }
}

export async function anularCaptura(ctx: Ctx, id: string, body: unknown): Promise<CapturaVista> {
  await exigirEditor(ctx);
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, validarId(id));
  if (!captura) throw new ServiceError("Esa captura no existe en este proyecto.", 404, "no-existe");
  const motivo = validarMotivo(body);
  const anulada = await ctx.store.actualizarCaptura(ctx.projectId, captura.id, { estado: "anulada", motivo, actualizadoPor: ctx.caller.name || ctx.caller.id });
  const [foto] = await ctx.store.fotosDe(ctx.projectId, [captura.id]);
  return vistaCaptura(ctx, anulada, foto, true);
}

/**
 * Saves the turn that lines a photo up with the other dates of its point, so everyone sees the
 * photos aligned. Only editors; another person's newer turn is never overwritten silently.
 */
export async function alinearCaptura(ctx: Ctx, id: string, body: unknown): Promise<CapturaVista> {
  await exigirEditor(ctx);
  const { giro, anterior } = validarAlineacion(body);
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, validarId(id));
  if (!captura) throw new ServiceError("Esa captura no existe en este proyecto.", 404, "no-existe");
  if (captura.estado === "anulada") throw new ServiceError("La captura está anulada: no se alinea.", 409, "anulada");
  let guardada = captura;
  if (captura.giroGrados !== giro) {
    try {
      guardada = await ctx.store.alinearCaptura(ctx.projectId, captura.id, anterior, giro, ctx.caller.name || ctx.caller.id);
    } catch (err) {
      if (!(err instanceof ConflictoVersion)) throw err;
      const actual = await ctx.store.obtenerCaptura(ctx.projectId, captura.id);
      const g = actual ? `${actual.giroGrados.toLocaleString("es-CO")}°` : "otro";
      const quien = actual?.giroPor ? ` (${actual.giroPor})` : "";
      throw new ServiceError(`Otra persona${quien} guardó un giro de ${g} para esta foto mientras usted la alineaba. Se cargó ese giro: revíselo y vuelva a guardar si hace falta.`, 409, "giro-conflicto");
    }
  }
  const fotos = await ctx.store.fotosDe(ctx.projectId, [captura.id]);
  return vistaCaptura(ctx, guardada, fotos.find((f) => f.tipo === "360"), true);
}

/** Which CDE file to stream for a photo (any member may see it). */
export async function archivoFoto(ctx: Ctx, fotoId: string): Promise<{ fileId: string; versionId: string; nombre: string }> {
  const foto = await ctx.store.obtenerFoto(ctx.projectId, validarId(fotoId));
  if (!foto) throw new ServiceError("Esa foto no existe en este proyecto.", 404, "no-existe");
  if (foto.estado !== "en_cde" || !foto.cdeFileId || !foto.cdeVersionId) throw new ServiceError("La foto todavía no está en Trimble Connect.", 409, "no-en-cde");
  return { fileId: foto.cdeFileId, versionId: foto.cdeVersionId, nombre: foto.nombreArchivo };
}

// ------------------------------------------------------------------ photos of the old folder structure (fase 3b)

function exigirAdmin(ctx: Ctx): void {
  if (!ctx.caller.isAdmin) throw new ServiceError("Solo los administradores del proyecto reorganizan las fotos en Trimble Connect.", 403, "sin-permiso");
}

async function planDelProyecto(ctx: Ctx, c: ConfigI360): Promise<FotoAMover[]> {
  const [capturas, puntos] = await Promise.all([ctx.store.listarCapturas(ctx.projectId), ctx.store.listarPuntos(ctx.projectId)]);
  const fotos = await ctx.store.fotosDe(ctx.projectId, capturas.map((x) => x.id));
  return planReorganizacion(c.carpetaNombre, fotos, capturas, puntos);
}

/** The photos still in «Inspección 360 / torre / piso / unidad / Cnn» with the old name, and where each goes (administrators). */
export async function fotosAntiguas(ctx: Ctx): Promise<FotoAMover[]> {
  exigirAdmin(ctx);
  return planDelProyecto(ctx, await config(ctx));
}

/** A file's content from the CDE (a version of it). */
async function bajarDelCde(ctx: Ctx, cliente: ClienteTrimble, fileId: string, versionId: string | null): Promise<Uint8Array> {
  const descargar = ctx.deps.descargar;
  if (!descargar) throw new Error("la conexión con Trimble Connect no está disponible");
  const r = await urlDescarga(cliente, fileId, versionId);
  if (!r.url) throw new Error(`Trimble no dio el enlace para leer la foto (${explicarEstado(r.respuesta.estado)})`);
  return descargar(r.url);
}

/**
 * Copies one old photo to its unit's folder with the new name and points its record to the copy
 * (administrators). The original stays in its old folder: nothing is deleted, the person removes it by
 * hand once the photos open well. A retry never makes a second file: if Trimble already has a file with
 * that name and it is this same photo (an earlier attempt), it is only registered; if it is a different
 * file, it is not touched and the person is told (rule 2).
 */
export async function reorganizarFoto(ctx: Ctx, fotoId: string): Promise<FotoMovida> {
  exigirAdmin(ctx);
  const c = await config(ctx);
  const id = validarId(fotoId);
  const foto = await ctx.store.obtenerFoto(ctx.projectId, id);
  if (!foto) throw new ServiceError("Esa foto no existe en este proyecto.", 404, "no-existe");
  if (!esNombreAntiguo(foto.nombreArchivo)) {
    return { fotoId: id, nombreNuevo: foto.nombreArchivo, ruta: foto.nombreArchivo, carpetaAntigua: "", yaEstaba: true };
  }
  if (foto.estado !== "en_cde" || !foto.cdeFileId) throw new ServiceError("La foto todavía no está en Trimble Connect: no hay nada que reorganizar.", 409, "no-en-cde");
  const plan = (await planDelProyecto(ctx, c)).find((x) => x.fotoId === id);
  if (!plan) throw new ServiceError("No se encontró la captura o el punto de la foto.", 404, "no-existe");
  if (!ctx.deps.cde || !ctx.deps.enviar || !ctx.deps.descargar) throw new ServiceError("La conexión con Trimble Connect no está disponible.", 503, "sin-trimble");
  const ruta = [...plan.carpetaNueva, plan.nombreNuevo].join(" / ");
  try {
    const { cliente, rootId } = await ctx.deps.cde();
    const datos = await bajarDelCde(ctx, cliente, foto.cdeFileId, foto.cdeVersionId);
    if (foto.tamano > 0 && datos.length !== foto.tamano) throw new Error(`la foto llegó incompleta desde Trimble (${datos.length} de ${foto.tamano} bytes)`);
    if (!leerCabeceraJpeg(datos.subarray(0, 1 << 20))) throw new Error("el archivo que entregó Trimble no es una imagen JPG");
    const carpeta = await carpetaDeRuta(cliente, rootId, plan.carpetaNueva);
    let fileId: string;
    let versionId: string;
    const existente = await buscarEnCarpeta(cliente, carpeta.id, plan.nombreNuevo, "FILE");
    if (existente) {
      const otro = await bajarDelCde(ctx, cliente, existente.id, existente.versionId);
      if (!mismoContenido(datos, otro) || !existente.versionId) {
        throw new ServiceError(`En ${plan.carpetaNueva.join(" / ")} ya hay otro archivo llamado ${plan.nombreNuevo} que no es esta foto: no se tocó. Revíselo en Trimble Connect (cámbiele el nombre o bórrelo si sobra) y vuelva a intentar.`, 409, "otro-archivo");
      }
      fileId = existente.id;
      versionId = existente.versionId;
    } else {
      ({ fileId, versionId } = await subirAlCde(ctx, cliente, carpeta.id, plan.nombreNuevo, datos, { soloNuevo: true }, "la foto"));
    }
    await ctx.store.actualizarFoto(ctx.projectId, foto.id, { nombreArchivo: plan.nombreNuevo, cdeCarpetaId: carpeta.id, cdeFileId: fileId, cdeVersionId: versionId });
    return { fotoId: id, nombreNuevo: plan.nombreNuevo, ruta, carpetaAntigua: plan.carpetaAntigua.join(" / "), yaEstaba: false };
  } catch (err) {
    if (err instanceof ServiceError) throw err;
    if (err instanceof TrimbleApiError && err.status === 401) throw err;
    const mensaje = err instanceof Error ? err.message : String(err);
    throw new ServiceError(`La foto sigue en su carpeta antigua y abre igual; no se pudo copiar a la nueva: ${mensaje}. Puede reintentar.`, 502, "cde");
  }
}

// ------------------------------------------------------------------ AI analysis of a photo (Fase B)

const SIN_IA: ConfigIA = { habilitada: false, proveedor: null, modelo: "", cupoCop: 0, trm: 4000, motivo: "La IA no está configurada en el servidor." };
/** A photo costs around 150–300 pesos: with less than this left, the month's quota is used up. */
const COSTO_MINIMO_COP = 400;

function nivelIA(config: ConfigIA, gasto: number, mes: string): EstadoIAResponse {
  const base = { habilitada: config.habilitada, modelo: config.modelo, cupoCop: config.cupoCop, gastoCop: Math.round(gasto * 100) / 100, mes };
  if (!config.habilitada) return { ...base, nivel: "deshabilitada", mensaje: config.motivo };
  if (config.cupoCop - gasto < COSTO_MINIMO_COP) {
    return { ...base, nivel: "agotado", mensaje: `Se agotó el cupo de IA de este mes (${fmtCop(config.cupoCop)}). Se renueva el primer día del mes siguiente.` };
  }
  if (gasto >= 0.8 * config.cupoCop) {
    return { ...base, nivel: "aviso", mensaje: `Ya se usó el ${Math.floor((gasto / config.cupoCop) * 100)} % del cupo de IA de este mes (${fmtCop(gasto)} de ${fmtCop(config.cupoCop)}).` };
  }
  return { ...base, nivel: "ok", mensaje: "" };
}

/** Whether the AI can be used now, and the month's quota and spending (hora de Colombia). */
export async function estadoIA(ctx: Ctx): Promise<EstadoIAResponse> {
  const config = ctx.deps.ia?.().config ?? SIN_IA;
  const mes = inicioDeMes(ahoraDe(ctx));
  return nivelIA(config, config.habilitada ? await ctx.store.gastoIA(ctx.projectId, mes.desde) : 0, mes.fecha);
}

const rutaVista = (projectId: string, analisisId: string, n: number, cual: "actual" | "anterior" = "actual") =>
  `ia/${projectId}/${analisisId}/${cual === "anterior" ? "anterior" : "vista"}-${n}.jpg`;
const redondo3 = (v: number) => Math.round(v * 1000) / 1000;

function bytesDeVista(dataUrl: string): Uint8Array {
  const bytes = new Uint8Array(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new ServiceError("Una de las vistas no es una imagen JPEG.", 400, "datos");
  return bytes;
}

function vistaDe(a: Analisis, resultados: ResultadoIA[]): AnalisisVista {
  const { respuesta: _r, ...resto } = a;
  return { ...resto, resultados: resultados.filter((r) => r.analisisId === a.id).sort((x, y) => x.numero - y.numero) };
}

/**
 * Asks the AI for the state of each element of a photo (editors). The panel sends the marked views
 * and the number of each element on them; the elements must be the point's. The model answers in a
 * fixed JSON; the evidence rules turn it into proposals; nothing is validated. Every call is logged
 * with its cost (also the failed ones), and the views are kept to review later what the AI saw.
 */
export async function analizarCaptura(ctx: Ctx, capturaId: string, body: unknown): Promise<AnalisisVista> {
  await exigirEditor(ctx);
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, validarId(capturaId));
  if (!captura) throw new ServiceError("Esa foto no existe en este proyecto.", 404, "no-existe");
  if (captura.estado !== "lista") throw new ServiceError("Solo se analizan fotos que ya están en el CDE y no están anuladas.", 409, "captura-no-lista");
  const punto = await ctx.store.obtenerPunto(ctx.projectId, captura.puntoId);
  if (!punto || punto.estado !== "activo") throw new ServiceError("El punto está inactivo: actívelo antes de analizar sus fotos.", 409, "punto-inactivo");
  if (punto.rumboGrados === null) throw new ServiceError("Calibre el rumbo del punto antes de analizar: sin él, las marcas no caen sobre los elementos.", 409, "sin-rumbo");
  const pedido = validarNuevoAnalisis(body);
  const { activos } = await ctx.store.elementosDePunto(ctx.projectId, punto.id);
  const delPunto = new Map(activos.map((e) => [claveRef(e), e]));
  const delPedido = pedido.elementos.filter((e) => delPunto.has(claveRef(e))).map((e) => ({ numero: e.numero, el: delPunto.get(claveRef(e))! }));
  if (!delPedido.length) throw new ServiceError("Ninguno de esos elementos está asociado a este punto.", 409, "sin-elementos");
  // 09-12-2026 (owner): elements already validated as executed are not analyzed again unless the person asks.
  const validados = new Map((await ctx.store.estadosVigentes(ctx.projectId)).map((v) => [claveRef(v), v.estado]));
  const elementos = paraAnalizar(delPedido, (x) => claveRef(x.el), validados, pedido.incluirEjecutados).enviar;
  if (!elementos.length)
    throw new ServiceError("Todos esos elementos ya están validados como «Ejecutado visualmente»: marque «Revisar también los ya ejecutados» si quiere que la IA los mire otra vez.", 409, "todos-ejecutados");
  const vistas = pedido.vistas.map(bytesDeVista);
  // Fase C: the point's previous photo, with its views made with the same numbers.
  let anterior: Captura | null = null;
  let vistasAnteriores: Uint8Array[] = [];
  if (pedido.anterior) {
    anterior = await ctx.store.obtenerCaptura(ctx.projectId, pedido.anterior.capturaId);
    if (!anterior || anterior.puntoId !== punto.id || anterior.estado !== "lista") throw new ServiceError("La foto anterior no es de este punto o ya no está disponible.", 409, "anterior-no-valida");
    if (Date.parse(anterior.tomadaEn) >= Date.parse(captura.tomadaEn)) throw new ServiceError("La foto anterior debe ser de una fecha más vieja que la que se analiza.", 409, "anterior-no-valida");
    vistasAnteriores = pedido.anterior.vistas.map(bytesDeVista);
  }
  const fechaAnterior = anterior ? fmtFecha(anterior.tomadaEn) : undefined;

  const ia = ctx.deps.ia?.();
  const config = ia?.config ?? SIN_IA;
  const mes = inicioDeMes(ahoraDe(ctx));
  const cupo = nivelIA(config, config.habilitada ? await ctx.store.gastoIA(ctx.projectId, mes.desde) : 0, mes.fecha);
  if (cupo.nivel === "deshabilitada" || cupo.nivel === "agotado") throw new ServiceError(cupo.mensaje, 409, "ia-no-disponible");
  if (!ia?.cliente) throw new ServiceError(config.motivo || "La IA no está disponible.", 503, "ia-no-disponible");

  const verificables = elementos.filter((x) => verificablePorFoto(x.el.clase));
  const analisis: Analisis = {
    id: randomUUID(),
    projectId: ctx.projectId,
    puntoId: punto.id,
    capturaId: captura.id,
    modelo: ia.cliente.modelo,
    versionInstrucciones: anterior ? VERSION_INSTRUCCIONES_COMPARAR : VERSION_INSTRUCCIONES,
    estado: "ok",
    detalle: "",
    elementos: elementos.length,
    vistas: vistas.length,
    tokensEntrada: 0,
    tokensSalida: 0,
    tokensCacheEscritura: 0,
    tokensCacheLectura: 0,
    costoUsd: 0,
    trm: config.trm,
    costoCop: 0,
    respuesta: null,
    creado: ahoraDe(ctx).toISOString(),
    creadoPor: ctx.caller.id,
    creadoPorNombre: ctx.caller.name,
    // Without comparison these stay out of the row (it works before block 5 of the SQL is run).
    ...(anterior ? { capturaAnteriorId: anterior.id, vistasAnteriores: vistasAnteriores.length } : {}),
  };

  let respuestas = new Map<number, RespuestaElemento>();
  if (verificables.length) {
    let r: RespuestaVision;
    try {
      const fechas = `Foto actual: ${fmtFechaHora(captura.tomadaEn)}.${anterior ? ` Foto anterior: ${fmtFechaHora(anterior.tomadaEn)}.` : ""}`;
      r = await ia.cliente.analizar({
        sistema: anterior ? SISTEMA + SISTEMA_COMPARAR : SISTEMA,
        texto: `Punto ${punto.codigo}. ${fechas} Elementos marcados en las vistas:\n${listaParaIA(verificables.map((x) => ({ numero: x.numero, nombre: x.el.nombre || nombreClase(x.el.clase), claseNombre: nombreClase(x.el.clase), distancia: x.el.distanciaM })))}`,
        imagenes: [
          ...pedido.vistas.map((v, i) => ({ etiqueta: anterior ? `Vista ${i + 1} (actual)` : `Vista ${i + 1}`, base64: v.slice(v.indexOf(",") + 1) })),
          ...(pedido.anterior?.vistas ?? []).map((v, i) => ({ etiqueta: `Vista ${i + 1} (anterior, ${fechaAnterior})`, base64: v.slice(v.indexOf(",") + 1) })),
        ],
        esquema: (anterior ? ESQUEMA_COMPARAR : ESQUEMA_RESPUESTA) as unknown as Record<string, unknown>,
        maxTokens: Math.min(16_000, 800 + (anterior ? 260 : 220) * verificables.length),
      });
    } catch (err) {
      // Errors of the service are not charged: logged with no cost.
      await ctx.store.crearAnalisis({ ...analisis, estado: "error", detalle: (err instanceof Error ? err.message : String(err)).slice(0, 2000) }, []).catch(() => {});
      throw err;
    }
    const usd = costoUsd(r.tokens);
    analisis.modelo = r.modelo;
    analisis.tokensEntrada = r.tokens.reduce((s, t) => s + t.entrada, 0);
    analisis.tokensSalida = r.tokens.reduce((s, t) => s + t.salida, 0);
    analisis.tokensCacheEscritura = r.tokens.reduce((s, t) => s + t.cacheEscritura, 0);
    analisis.tokensCacheLectura = r.tokens.reduce((s, t) => s + t.cacheLectura, 0);
    analisis.costoUsd = usd;
    analisis.costoCop = aCop(usd, config.trm);
    if (r.rechazo || !r.texto) {
      const motivo = r.rechazo ?? "sin respuesta";
      await ctx.store.crearAnalisis({ ...analisis, estado: "rechazado", detalle: `La IA no quiso analizar la foto (${motivo}).` }, []);
      throw new ServiceError(`La IA no analizó esta foto (${motivo}). No quedó ninguna propuesta.`, 422, "ia-rechazo");
    }
    try {
      analisis.respuesta = JSON.parse(r.texto);
      respuestas = leerRespuesta(r.texto, verificables.map((x) => x.numero)).elementos;
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : String(err);
      await ctx.store.crearAnalisis({ ...analisis, estado: "error", detalle: mensaje }, []);
      throw new ServiceError(mensaje, 502, "ia-formato");
    }
  }

  const resultados: ResultadoIA[] = elementos.map(({ numero, el }) => {
    const resp = respuestas.get(numero);
    const p = proponer(el.clase, resp, validados.get(claveRef(el)) ?? null, fechaAnterior);
    const preguntado = verificablePorFoto(el.clase);
    return {
      id: randomUUID(),
      projectId: ctx.projectId,
      analisisId: analisis.id,
      capturaId: captura.id,
      puntoId: punto.id,
      modelId: el.modelId,
      guid: el.guid,
      numero,
      clase: el.clase,
      nombre: el.nombre,
      estadoIa: preguntado ? (resp?.estado ?? null) : null,
      estadoPropuesto: p.estado,
      regla: p.regla,
      motivo: p.motivo.slice(0, 500),
      confianza: resp ? redondo3(resp.confianza) : null,
      visibilidad: resp?.visibilidad ?? "",
      fraccionVisible: resp ? redondo3(resp.fraccionVisible) : null,
      vista: resp?.vista ?? null,
      evidencia: resp?.evidencia ?? "",
      defecto: resp?.defecto ?? "",
      decision: null,
      estadoFinal: null,
      decididoPor: null,
      decididoPorNombre: "",
      decididoEn: null,
      nota: "",
      ...(anterior ? { cambio: preguntado ? (resp?.cambio ?? "no_comparable") : null } : {}),
    };
  });
  // The views the AI saw (a failure here does not lose the analysis).
  await Promise.all(
    [...vistas.map((v, i) => [rutaVista(ctx.projectId, analisis.id, i + 1), v] as const), ...vistasAnteriores.map((v, i) => [rutaVista(ctx.projectId, analisis.id, i + 1, "anterior"), v] as const)].map(([ruta, v]) =>
      ctx.store.archivos.guardar(ruta, v).catch((err) => console.error("[inspeccion-360] No se guardó una vista del análisis:", err)),
    ),
  );
  await ctx.store.crearAnalisis(analisis, resultados);
  return vistaDe(analisis, resultados);
}

/** The AI analyses of a photo, newest first, with their results and decisions. */
export async function analisisDeCaptura(ctx: Ctx, capturaId: string): Promise<AnalisisVista[]> {
  const r = await ctx.store.analisisDeCaptura(ctx.projectId, validarId(capturaId));
  return r.analisis.map((a) => vistaDe(a, r.resultados));
}

/** One of the views an analysis saw (JPEG): of the photo analysed, or of the previous one it was compared with. */
export async function vistaAnalisis(ctx: Ctx, analisisId: string, n: number, cual: "actual" | "anterior" = "actual"): Promise<Uint8Array> {
  if (!Number.isInteger(n) || n < 1 || n > 8) throw new ServiceError("Esa vista no existe.", 404, "no-existe");
  const a = await ctx.store.obtenerAnalisis(ctx.projectId, validarId(analisisId));
  if (!a || n > (cual === "anterior" ? (a.vistasAnteriores ?? 0) : a.vistas)) throw new ServiceError("Esa vista no existe.", 404, "no-existe");
  const bytes = await ctx.store.archivos.leer(rutaVista(ctx.projectId, a.id, n, cual));
  if (!bytes) throw new ServiceError("Esa vista no quedó guardada.", 404, "no-existe");
  return bytes;
}

/**
 * An inspector accepts or corrects the AI's proposals, with the % executed. Already decided ones are
 * skipped. Only from a validated photo (bloque 17): if a proposal's photo is not validated, nothing
 * is saved and the answer says so.
 */
export async function validarResultados(ctx: Ctx, body: unknown): Promise<{ validados: number; omitidos: number; sinPorcentaje?: boolean; sinFoto?: number }> {
  await exigirInspector(ctx);
  const decisiones = validarDecisiones(body);
  const deCaptura = await ctx.store.capturasDeResultados(ctx.projectId, [...new Set(decisiones.map((d) => d.resultadoId))]);
  for (const capturaId of new Set(deCaptura.values())) {
    const foto = await ctx.store.obtenerCaptura(ctx.projectId, capturaId);
    if (!foto || foto.estado !== "lista" || !foto.validadaEn) {
      throw new ServiceError(`Primero valide la foto${foto ? ` del ${fmtFechaHora(foto.tomadaEn)}` : ""}: solo desde una foto validada se valida el estado de sus elementos.`, 409, "foto-sin-validar");
    }
  }
  return ctx.store.validarResultados(
    ctx.projectId,
    decisiones.map((d) => ({ id: d.resultadoId, estado: d.estado, porcentaje: d.porcentaje ?? null, nota: d.nota ?? "" })),
    { id: ctx.caller.id, nombre: ctx.caller.name },
  );
}

/**
 * A state and % changed by hand from the element's history (editors; fase 2 of the %, 09-12-2026).
 * The element must be one of the point's; if its state changed since the person saw it, nothing is
 * saved (owner's rule 2: never overwrite silently) and the answer says what it is now.
 */
export async function cambiarEstado(ctx: Ctx, body: unknown): Promise<EstadoVigente> {
  await exigirInspector(ctx);
  const c = validarCambioEstado(body);
  const punto = await ctx.store.obtenerPunto(ctx.projectId, c.puntoId);
  if (!punto) throw new ServiceError("Ese punto no existe en este proyecto.", 404, "no-existe");
  const { activos } = await ctx.store.elementosDePunto(ctx.projectId, punto.id);
  if (!activos.some((e) => claveRef(e) === claveRef(c))) throw new ServiceError("Ese elemento no está asociado a este punto.", 409, "sin-elementos");
  const [actual] = await ctx.store.historialEstados(ctx.projectId, c);
  if ((actual?.validadoEn ?? null) !== c.vistoEn) {
    const ahora = actual ? `«${NOMBRE_ESTADO[actual.estado]}${porcentajeDe(actual) !== null ? ` · ${porcentajeDe(actual)} %` : ""}» (por ${actual.validadoPorNombre} el ${fmtFechaHora(actual.validadoEn)})` : "sin estado";
    throw new ServiceError(`El estado de este elemento cambió mientras usted lo editaba: ahora es ${ahora}. Revíselo y vuelva a guardar.`, 409, "version-conflict");
  }
  if (actual && actual.estado === c.estado && porcentajeDe(actual) === c.porcentaje) throw new ServiceError("No cambió nada: el elemento ya tiene ese estado y ese %.", 409, "sin-cambios");
  // Bloque 17: the change rests on the point's last validated photo (it is the evidence of the state).
  const foto = ultimaFotoValidada(await ctx.store.listarCapturas(ctx.projectId, punto.id));
  if (!foto) throw new ServiceError("Este punto no tiene una foto validada: el estado de un elemento solo se cambia desde una foto que el inspector validó.", 409, "foto-sin-validar");
  return ctx.store.registrarEstado(ctx.projectId, { modelId: c.modelId, guid: c.guid, estado: c.estado, porcentaje: c.porcentaje, puntoId: punto.id, capturaId: foto.id, nota: c.nota }, { id: ctx.caller.id, nombre: ctx.caller.name });
}

/** The newest validated, ready photo of a point (by the date it was taken); null: none. */
export function ultimaFotoValidada(capturas: Captura[]): Captura | null {
  return capturas.filter((x) => x.estado === "lista" && x.validadaEn).sort((a, b) => Date.parse(b.tomadaEn) - Date.parse(a.tomadaEn))[0] ?? null;
}

/** The last validated state of every element of the project. */
export async function estadosVigentes(ctx: Ctx): Promise<EstadoVigente[]> {
  return ctx.store.estadosVigentes(ctx.projectId);
}

/**
 * The history of an element (Fase C): what the AI saw at each date (newest first), with the date of
 * the photo it was compared with, and every validation of its state.
 */
export async function historialElemento(ctx: Ctx, consulta: { modelId: unknown; guid: unknown }): Promise<HistorialElemento> {
  const [ref] = validarBusquedaElementos({ elementos: [{ modelId: consulta.modelId, guid: consulta.guid }] });
  const [resultados, estados] = await Promise.all([ctx.store.resultadosDeElemento(ctx.projectId, ref), ctx.store.historialEstados(ctx.projectId, ref)]);
  const analisis = new Map<string, Analisis>();
  for (const id of new Set(resultados.map((r) => r.analisisId))) {
    const a = await ctx.store.obtenerAnalisis(ctx.projectId, id);
    if (a) analisis.set(id, a);
  }
  const capturas = new Map<string, Captura>();
  const ids = new Set([...resultados.map((r) => r.capturaId), ...[...analisis.values()].map((a) => a.capturaAnteriorId).filter((x): x is string => Boolean(x))]);
  for (const id of ids) {
    const c = await ctx.store.obtenerCaptura(ctx.projectId, id);
    if (c) capturas.set(id, c);
  }
  return {
    resultados: resultados
      .map((r) => {
        const a = analisis.get(r.analisisId);
        const anteriorId = a?.capturaAnteriorId ?? null;
        return { ...r, tomadaEn: capturas.get(r.capturaId)?.tomadaEn ?? "", capturaAnteriorId: anteriorId, tomadaEnAnterior: anteriorId ? (capturas.get(anteriorId)?.tomadaEn ?? null) : null, vistasAnteriores: a?.vistasAnteriores ?? 0, creadoAnalisis: a?.creado ?? "" };
      })
      .sort((x, y) => y.tomadaEn.localeCompare(x.tomadaEn) || y.creadoAnalisis.localeCompare(x.creadoAnalisis))
      .map(({ creadoAnalisis: _c, ...r }) => r),
    estados,
  };
}

/**
 * The cuadro de seguimiento de obra: one row per ready photo with the planned value, the % built and
 * the earned value of its point's elements at the photo's date, against the Presupuesto's baseline in
 * force. With `capturaId`, only that photo's row and its elements. Any member reads it; it writes
 * nothing.
 */
export async function seguimiento(ctx: Ctx, consulta: { capturaId?: unknown; peso?: unknown; incluir?: unknown }): Promise<SeguimientoResponse> {
  const incluir = consulta.incluir === undefined || consulta.incluir === null || consulta.incluir === "" ? null : consulta.incluir;
  if (incluir !== null && incluir !== "modelo" && incluir !== "todo") throw new ServiceError("Consulta no válida.", 400);
  const peso = consulta.peso === undefined || consulta.peso === null || consulta.peso === "" ? PESO_EN_EJECUCION : Number(consulta.peso);
  if (!(PESOS_EN_EJECUCION as readonly number[]).includes(peso)) throw new ServiceError("El peso de «En ejecución» debe ser 25, 50 o 75 %.", 400);
  const capturaId = consulta.capturaId === undefined || consulta.capturaId === null || consulta.capturaId === "" ? null : validarId(String(consulta.capturaId));
  const [puntos, capturas, elementos, estados] = await Promise.all([
    ctx.store.listarPuntos(ctx.projectId),
    ctx.store.listarCapturas(ctx.projectId),
    ctx.store.elementosActivos(ctx.projectId),
    ctx.store.estadosValidados(ctx.projectId),
  ]);
  let base: { nombre: string; datos: import("../presupuesto/types").LineaBaseDatos } | null = null;
  let elementosPresupuesto: Awaited<ReturnType<LecturaPresupuesto["elementosConPartida"]>> = [];
  let aviso = "";
  try {
    const lectura = ctx.deps.presupuesto?.();
    if (lectura) [base, elementosPresupuesto] = await Promise.all([lectura.lineaBaseVigente(ctx.projectId), lectura.elementosConPartida(ctx.projectId)]);
  } catch (err) {
    console.error("[inspeccion-360] seguimiento: no se pudo leer el Presupuesto", err);
    aviso = "No se pudo leer el Presupuesto de este proyecto: el cuadro muestra los elementos y sus estados, sin valores en pesos.";
  }
  if (!aviso && !base) aviso = "El Presupuesto de este proyecto no tiene una línea base vigente: guárdela en Presupuesto → Programación para ver el valor planeado y el valor ganado.";
  else if (!aviso && !elementosPresupuesto.length) aviso = "Ningún elemento del modelo está vinculado a partidas del Presupuesto: vincúlelos para ver el valor planeado y el valor ganado.";
  const s = new Seguimiento({ puntos, capturas, elementos, estados, base: base?.datos ?? null, elementosPresupuesto, pesoEnEjecucion: peso });
  const lineaBase = base ? { nombre: base.nombre, inicio: base.datos.inicio, fin: base.datos.fin } : null;
  if (!capturaId) {
    const filas = s.filas();
    if (incluir === "modelo") return { lineaBase, aviso, pesoEnEjecucion: peso, filas, modelo: s.modelo() };
    if (incluir === "todo") {
      const detalles: Record<string, ReturnType<Seguimiento["detalle"]>> = {};
      for (const c of capturas) if (filas.some((f) => f.capturaId === c.id)) detalles[c.id] = s.detalle(c);
      return { lineaBase, aviso, pesoEnEjecucion: peso, filas, detalles };
    }
    return { lineaBase, aviso, pesoEnEjecucion: peso, filas };
  }
  const c = capturas.find((x) => x.id === capturaId);
  if (!c || c.estado !== "lista" || !puntos.some((p) => p.id === c.puntoId)) throw new ServiceError("No se encontró esa foto.", 404, "no-existe");
  return { lineaBase, aviso, pesoEnEjecucion: peso, filas: [s.fila(c)], detalle: s.detalle(c) };
}

// ---------------------------------------------------------------- background plan of a floor's map (bloque 6)

const CODIGO_LUGAR = /^[A-Z0-9]{2,6}$/;

function lugar(torre: unknown, piso: unknown): { torre: string; piso: string } {
  if (typeof torre !== "string" || !CODIGO_LUGAR.test(torre) || typeof piso !== "string" || !CODIGO_LUGAR.test(piso)) throw new ServiceError("Torre o piso no válidos.", 400);
  return { torre, piso };
}

const vistaPlano = ({ ruta: _r, projectId: _p, ...resto }: PlanoPiso): PlanoVista => resto;

/** Every floor's plan in force (any member). */
export async function planosDelProyecto(ctx: Ctx): Promise<PlanoVista[]> {
  return (await ctx.store.listarPlanos(ctx.projectId)).map(vistaPlano);
}

/** The floor's plan in force (any member), or null. */
export async function planoDePiso(ctx: Ctx, torre: unknown, piso: unknown): Promise<PlanoVista | null> {
  const l = lugar(torre, piso);
  const p = await ctx.store.planoActivo(ctx.projectId, l.torre, l.piso);
  return p ? vistaPlano(p) : null;
}

/**
 * { torre, piso, origen, nombreOriginal, imagen, calibracion }: a new plan for a floor (editors). The
 * image is a JPEG the browser made (a top view of the 3D viewer, or a PDF / image shrunk); the one in
 * force stays as history, inactive.
 */
export async function subirPlano(ctx: Ctx, body: unknown): Promise<PlanoVista> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Partial<Record<keyof NuevoPlano, unknown>>;
  const l = lugar(o.torre, o.piso);
  if (o.origen !== "visor" && o.origen !== "archivo") throw new ServiceError("Origen del plano no válido.", 400);
  const nombre = typeof o.nombreOriginal === "string" ? o.nombreOriginal.trim().slice(0, 200) : "";
  const prefijo = "data:image/jpeg;base64,";
  if (typeof o.imagen !== "string" || !o.imagen.startsWith(prefijo)) throw new ServiceError("El plano debe llegar como imagen JPG.", 400, "no-es-jpeg");
  const datos = new Uint8Array(Buffer.from(o.imagen.slice(prefijo.length), "base64"));
  if (datos.length > MAX_BYTES_PLANO) throw new ServiceError(`El plano pesa ${(datos.length / 1048576).toFixed(1)} MB: el máximo es ${MAX_BYTES_PLANO / 1048576} MB.`, 400);
  const cabecera = leerCabeceraJpeg(datos);
  if (!cabecera || !cabecera.ancho || !cabecera.alto) throw new ServiceError("El archivo no es una imagen JPG.", 400, "no-es-jpeg");
  const calibracion = o.calibracion === null || o.calibracion === undefined ? null : leerCalibracion(o.calibracion);
  if (o.calibracion && !calibracion) throw new ServiceError("La calibración del plano no es válida.", 400);
  const id = randomUUID();
  const ruta = `planos/${ctx.projectId}/${id}.jpg`;
  await ctx.store.archivos.guardar(ruta, datos);
  const t = ahoraDe(ctx).toISOString();
  const quien = ctx.caller.name || ctx.caller.id;
  const nuevo = await ctx.store.crearPlano(
    {
      id, projectId: ctx.projectId, torre: l.torre, piso: l.piso, origen: o.origen, nombreOriginal: nombre, ruta, ancho: cabecera.ancho, alto: cabecera.alto,
      tamano: datos.length, calibracion, activo: true, motivo: "", version: 1, creado: t, creadoPor: ctx.caller.id, creadoPorNombre: ctx.caller.name, actualizado: t, actualizadoPor: ctx.caller.id,
    },
    `Reemplazado por otro plano el ${fmtFecha(t)} por ${quien}.`,
  );
  return vistaPlano(nuevo);
}

/** { version, calibracion }: calibrates a floor's plan in force again (editors). */
export async function calibrarPlano(ctx: Ctx, id: string, body: unknown): Promise<PlanoVista> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as { version?: unknown; calibracion?: unknown };
  if (!Number.isInteger(o.version) || (o.version as number) < 1) throw new ServiceError("Falta la versión del plano.", 400);
  const calibracion = leerCalibracion(o.calibracion);
  if (!calibracion) throw new ServiceError("La calibración del plano no es válida.", 400);
  return vistaPlano(await ctx.store.calibrarPlano(ctx.projectId, validarId(id), o.version as number, calibracion, ctx.caller.id));
}

/** The plan's image (any member). */
export async function imagenPlano(ctx: Ctx, id: string): Promise<Uint8Array> {
  const p = await ctx.store.obtenerPlano(ctx.projectId, validarId(id));
  if (!p) throw new ServiceError("No se encontró el plano.", 404, "no-existe");
  const datos = await ctx.store.archivos.leer(p.ruta);
  if (!datos) throw new ServiceError("La imagen del plano ya no está en el almacenamiento: vuelva a ponerle un plano al piso.", 404, "no-existe");
  return datos;
}

/**
 * Copies the floor's plan in force to the CDE (editors): <root> / _Configuracion_y_Planos / TR1-P04_plano-calibrado.jpg.
 * One file per floor: a newer plan goes in as a new version of it (Trimble keeps the previous ones). The map
 * keeps reading the plan from Supabase; this copy is for the project's documents. A replaced plan is not copied.
 * `soloSiFalta` (the plans saved before this copy existed): a floor whose file is already there is left alone.
 */
export async function copiarPlanoACde(ctx: Ctx, id: string, opciones: { soloSiFalta?: boolean } = {}): Promise<CopiaPlanoCde> {
  const c = await exigirEditor(ctx);
  const p = await ctx.store.obtenerPlano(ctx.projectId, validarId(id));
  if (!p) throw new ServiceError("No se encontró el plano.", 404, "no-existe");
  if (!p.activo) throw new ServiceError("Ese plano ya fue reemplazado por otro: no se copia a Trimble Connect.", 409, "plano-inactivo");
  const datos = await ctx.store.archivos.leer(p.ruta);
  if (!datos) throw new ServiceError("La imagen del plano ya no está en el almacenamiento: vuelva a ponerle un plano al piso.", 404, "no-existe");
  if (!ctx.deps.cde || !ctx.deps.enviar) throw new ServiceError("La conexión con Trimble Connect no está disponible.", 503, "sin-trimble");
  const ruta = [c.carpetaNombre, CARPETA_PLANOS];
  const nombre = nombreArchivoPlano(p.torre, p.piso);
  try {
    const { cliente, rootId } = await ctx.deps.cde();
    const carpeta = await carpetaDeRuta(cliente, rootId, ruta);
    const existente = await buscarEnCarpeta(cliente, carpeta.id, nombre, "FILE");
    if (existente && opciones.soloSiFalta) return { ruta: [...ruta, nombre].join(" / "), fileId: existente.id, versionId: existente.versionId ?? "", nuevaVersion: false, yaEstaba: true };
    const r = await subirAlCde(ctx, cliente, carpeta.id, nombre, datos, existente?.versionId ? { siVersion: existente.versionId } : { soloNuevo: true }, "el plano");
    return { ruta: [...ruta, nombre].join(" / "), fileId: r.fileId, versionId: r.versionId, nuevaVersion: !!existente, yaEstaba: false };
  } catch (err) {
    if (err instanceof TrimbleApiError && err.status === 401) throw err;
    const mensaje = err instanceof Error ? err.message : String(err);
    throw new ServiceError(`El plano quedó guardado, pero no se copió a Trimble Connect: ${mensaje}.`, 502, "cde");
  }
}

// ---------------------------------------------------------------- actions pinned on the photos (bloque 7)

/** An action as the browser sees it: what the caller may change of it. */
export type AccionVista = Accion & { permiso: "todo" | "estado" | "nada" };

function invalida<T>(f: () => T): T {
  try {
    return f();
  } catch (err) {
    if (err instanceof AccionInvalida) throw new ServiceError(err.message, 400);
    throw err;
  }
}

async function vistaAccion(ctx: Ctx, a: Accion, editor?: boolean): Promise<AccionVista> {
  const esEditor = editor ?? puedeEditar(ctx, await config(ctx));
  return { ...a, permiso: permisoAccion(a, ctx.caller.id, esEditor) };
}

/** The actions of a point's photos (any member), cancelled ones included. */
export async function accionesDePunto(ctx: Ctx, puntoId: string): Promise<AccionVista[]> {
  const id = validarId(puntoId);
  const [lista, c] = await Promise.all([ctx.store.listarAcciones(ctx.projectId, id), config(ctx)]);
  const editor = puedeEditar(ctx, c);
  return Promise.all(lista.map((a) => vistaAccion(ctx, a, editor)));
}

/** { capturaId, yaw, pitch, titulo, …, estado }: a new action on a photo of the point (editors). */
export async function crearAccion(ctx: Ctx, puntoId: string, body: unknown): Promise<AccionVista> {
  await exigirEditor(ctx);
  const pid = validarId(puntoId);
  const o = (body ?? {}) as Record<string, unknown>;
  const datos = invalida(() => validarDatosAccion(o));
  const sitio = invalida(() => validarUbicacion(o));
  const punto = await ctx.store.obtenerPunto(ctx.projectId, pid);
  if (!punto) throw new ServiceError("No se encontró el punto.", 404, "no-existe");
  const capturaId = validarId(String(o.capturaId ?? ""));
  const captura = await ctx.store.obtenerCaptura(ctx.projectId, capturaId);
  if (!captura || captura.puntoId !== pid || captura.estado !== "lista") throw new ServiceError("La foto ya no está disponible en este punto.", 404, "no-existe");
  const t = ahoraDe(ctx).toISOString();
  const a = await ctx.store.crearAccion({
    ...datos,
    ...sitio,
    plantaX: null,
    plantaY: null,
    id: randomUUID(),
    projectId: ctx.projectId,
    puntoId: pid,
    capturaId,
    anulada: false,
    motivo: "",
    version: 1,
    creado: t,
    creadoPor: ctx.caller.id,
    creadoPorNombre: ctx.caller.name,
    actualizado: t,
    actualizadoPor: ctx.caller.id,
    actualizadoPorNombre: ctx.caller.name,
  });
  return vistaAccion(ctx, a, true);
}

/**
 * { version, …datos }: changes an action. Editors change everything; its addressee only the state;
 * the version keeps two people from overwriting each other.
 */
export async function editarAccion(ctx: Ctx, id: string, body: unknown): Promise<AccionVista> {
  const aid = validarId(id);
  const o = (body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(o.version) || (o.version as number) < 1) throw new ServiceError("Falta la versión de la acción.", 400);
  const a = await ctx.store.obtenerAccion(ctx.projectId, aid);
  if (!a) throw new ServiceError("No se encontró la acción.", 404, "no-existe");
  const editor = puedeEditar(ctx, await config(ctx));
  const permiso = permisoAccion(a, ctx.caller.id, editor);
  if (permiso === "nada") throw new ServiceError(a.anulada ? "La acción está anulada: ya no se cambia." : "Solo los editores de Inspección 360° y el destinatario cambian esta acción.", 403, "sin-permiso");
  const datos = invalida(() => validarDatosAccion({ ...a, ...o }));
  if (permiso === "estado") {
    const { estado, ...resto } = datos;
    const { estado: _e, ...antes } = validarDatosAccion(a);
    if (JSON.stringify(resto) !== JSON.stringify(antes)) throw new ServiceError("Como destinatario solo puede cambiar el estado de la acción.", 403, "sin-permiso");
    datos.estado = estado;
  }
  const nueva = await ctx.store.actualizarAccion(ctx.projectId, aid, o.version as number, { ...datos, actualizadoPor: ctx.caller.id, actualizadoPorNombre: ctx.caller.name });
  return vistaAccion(ctx, nueva, editor);
}

/**
 * { version, planta?: {x, y} | null, yaw?, pitch? }: where the action is on the floor map and/or on the
 * photo (editors), kept together by the browser so the photo, the map and the 3D viewer show the same
 * spot; planta null goes back to the spot worked out from the photo.
 */
export async function ubicarAccionEnPlanta(ctx: Ctx, id: string, body: unknown): Promise<AccionVista> {
  await exigirEditor(ctx);
  const aid = validarId(id);
  const o = (body ?? {}) as { version?: unknown; planta?: unknown; yaw?: unknown; pitch?: unknown };
  if (!Number.isInteger(o.version) || (o.version as number) < 1) throw new ServiceError("Falta la versión de la acción.", 400);
  const a = await ctx.store.obtenerAccion(ctx.projectId, aid);
  if (!a) throw new ServiceError("No se encontró la acción.", 404, "no-existe");
  if (a.anulada) throw new ServiceError("La acción está anulada: ya no se cambia.", 403, "sin-permiso");
  const punto = await ctx.store.obtenerPunto(ctx.projectId, a.puntoId);
  if (!punto) throw new ServiceError("No se encontró el punto de la acción.", 404, "no-existe");
  if (o.planta === undefined && o.yaw === undefined && o.pitch === undefined) throw new ServiceError("Falta el sitio de la acción.", 400);
  const planta = o.planta === undefined ? undefined : invalida(() => validarPlanta(o.planta, punto));
  const sitio = o.yaw === undefined && o.pitch === undefined ? undefined : invalida(() => validarUbicacion(o));
  const nueva = await ctx.store.actualizarAccion(ctx.projectId, aid, o.version as number, {
    ...(planta === undefined ? {} : { plantaX: planta?.x ?? null, plantaY: planta?.y ?? null }),
    ...(sitio ?? {}),
    actualizadoPor: ctx.caller.id,
    actualizadoPorNombre: ctx.caller.name,
  });
  return vistaAccion(ctx, nueva, true);
}

/** { version, motivo }: cancels an action (editors); it stays, cancelled, with the reason. */
export async function anularAccion(ctx: Ctx, id: string, body: unknown): Promise<AccionVista> {
  await exigirEditor(ctx);
  const aid = validarId(id);
  const o = (body ?? {}) as { version?: unknown; motivo?: unknown };
  if (!Number.isInteger(o.version) || (o.version as number) < 1) throw new ServiceError("Falta la versión de la acción.", 400);
  const motivo = typeof o.motivo === "string" ? o.motivo.trim() : "";
  if (motivo.length < 3) throw new ServiceError("Escriba el motivo para anular la acción.", 400);
  const a = await ctx.store.obtenerAccion(ctx.projectId, aid);
  if (!a) throw new ServiceError("No se encontró la acción.", 404, "no-existe");
  if (a.anulada) throw new ServiceError("La acción ya está anulada.", 409);
  const nueva = await ctx.store.actualizarAccion(ctx.projectId, aid, o.version as number, { anulada: true, motivo: motivo.slice(0, 300), actualizadoPor: ctx.caller.id, actualizadoPorNombre: ctx.caller.name });
  return vistaAccion(ctx, nueva, true);
}

/** An action of the project's list: also when its photo was taken (to open it there). */
export type AccionDeLista = AccionVista & { tomadaEn: string | null };

/** Every action of the project (any member), with the date of the photo it was marked on. */
export async function accionesDelProyecto(ctx: Ctx): Promise<AccionDeLista[]> {
  const [lista, capturas, c] = await Promise.all([ctx.store.listarAccionesProyecto(ctx.projectId), ctx.store.listarCapturas(ctx.projectId), config(ctx)]);
  const fecha = new Map(capturas.map((x) => [x.id, x.tomadaEn]));
  const editor = puedeEditar(ctx, c);
  return lista.map((a) => ({ ...a, permiso: permisoAccion(a, ctx.caller.id, editor), tomadaEn: fecha.get(a.capturaId) ?? null }));
}

// ---------------------------------------------------------------- editing and removing floors (bloque 9)

/**
 * { torre, piso, nuevaTorre, nuevoPiso }: renames a floor (editors). Its points change code (the old one
 * stays in their history) and its plan moves with it. Joining another floor is allowed unless both have
 * a plan (one of them would be lost) or a new code is already taken.
 */
export async function renombrarPiso(ctx: Ctx, body: unknown): Promise<{ torre: string; piso: string; puntos: number; plano: boolean }> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const torre = typeof o.torre === "string" ? o.torre : "";
  const piso = typeof o.piso === "string" ? o.piso : "";
  if (!torre || !piso) throw new ServiceError("Falta el piso que se cambia.", 400);
  const todos = await ctx.store.listarPuntos(ctx.projectId);
  const plan = planRenombrarPiso(todos, { torre, piso }, { torre: String(o.nuevaTorre ?? ""), piso: String(o.nuevoPiso ?? "") });
  if ("error" in plan) throw new ServiceError(plan.error, 409, "piso-no-valido");
  const [origen, destino, refs] = await Promise.all([ctx.store.planoActivo(ctx.projectId, torre, piso), ctx.store.planoActivo(ctx.projectId, plan.torre, plan.piso), referenciasSiHay(ctx)]);
  if (origen && destino) throw new ServiceError(`${plan.torre} · ${plan.piso} ya tiene plano y ${torre} · ${piso} también: cambie o quite uno de los dos planos antes de unir los pisos.`, 409, "piso-con-plano");
  const refOrigen = refs.find((r) => r.torre === torre && r.piso === piso);
  const refDestino = refs.find((r) => r.torre === plan.torre && r.piso === plan.piso);
  if (refOrigen && refDestino) throw new ServiceError(`${plan.torre} · ${plan.piso} ya tiene elemento de referencia y ${torre} · ${piso} también: quite uno de los dos antes de unir los pisos.`, 409, "piso-con-referencia");
  const quien = ctx.caller.name || ctx.caller.id;
  if (origen) await ctx.store.moverPlano(ctx.projectId, origen.id, origen.version, plan.torre, plan.piso, quien);
  if (refOrigen) await ctx.store.cambiarReferenciaPiso(ctx.projectId, refOrigen.id, refOrigen.version, { torre: plan.torre, piso: plan.piso }, quien);
  for (const c of plan.cambios) await ctx.store.renombrarPunto(ctx.projectId, c.id, c.version, { codigo: c.codigo, torre: plan.torre, piso: plan.piso }, quien);
  return { torre: plan.torre, piso: plan.piso, puntos: plan.cambios.length, plano: !!origen };
}

/**
 * { torre, piso, motivo }: removes a floor without active points (editors): its plan stops being in
 * force, with the reason (nothing is deleted). A floor with points is renamed or its points deactivated first.
 */
export async function quitarPiso(ctx: Ctx, body: unknown): Promise<{ plano: boolean }> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const torre = typeof o.torre === "string" ? o.torre : "";
  const piso = typeof o.piso === "string" ? o.piso : "";
  if (!torre || !piso) throw new ServiceError("Falta el piso que se quita.", 400);
  const activos = (await ctx.store.listarPuntos(ctx.projectId)).filter((p) => p.torre === torre && p.piso === piso && p.estado === "activo").length;
  if (activos) throw new ServiceError(`${torre} · ${piso} tiene ${activos} punto${activos === 1 ? "" : "s"} activo${activos === 1 ? "" : "s"}: edite el piso para pasarlos a otro, o desactive los puntos, antes de quitarlo.`, 409, "piso-con-puntos");
  const plano = await ctx.store.planoActivo(ctx.projectId, torre, piso);
  if (plano) {
    const motivo = typeof o.motivo === "string" ? o.motivo.trim() : "";
    if (motivo.length < 3) throw new ServiceError("Escriba el motivo para quitar el piso (su plano queda en el historial).", 400);
    await ctx.store.anularPlano(ctx.projectId, plano.id, plano.version, `Piso quitado: ${motivo}`, ctx.caller.name || ctx.caller.id);
  }
  const ref = (await referenciasSiHay(ctx)).find((r) => r.torre === torre && r.piso === piso);
  if (ref) await ctx.store.cambiarReferenciaPiso(ctx.projectId, ref.id, ref.version, { motivo: `Piso quitado: ${typeof o.motivo === "string" ? o.motivo.trim() : ""}`.trim() }, ctx.caller.name || ctx.caller.id);
  return { plano: !!plano };
}

/** The floors' references, or none while bloque 10 of the SQL has not been run (renaming and removing floors keep working). */
async function referenciasSiHay(ctx: Ctx): Promise<ReferenciaPiso[]> {
  try {
    return await ctx.store.listarReferenciasPisos(ctx.projectId);
  } catch (e) {
    if (e instanceof StoreError) return [];
    throw e;
  }
}

/** A floor's reference as the browser sees it. */
export type ReferenciaPisoVista = Omit<ReferenciaPiso, "projectId">;
const vistaReferencia = ({ projectId: _p, ...resto }: ReferenciaPiso): ReferenciaPisoVista => resto;

// ---------------------------------------------------------------- constructive units and towers (bloque 12)

/** A constructive unit as the browser sees it. */
export type UnidadVista = Omit<UnidadConstructiva, "projectId">;
/** A tower code's name and unit as the browser sees it. */
export type TorreVista = Omit<TorreObra, "projectId">;
/** A saved tower, and what moved when its code was changed (0 and 0 when it was not). */
export type TorreGuardada = TorreVista & { puntos: number; planos: number };
/** The units in force (list order) and the towers in force (code order). */
export interface UnidadesYTorres {
  unidades: UnidadVista[];
  torres: TorreVista[];
}
const vistaUnidad = ({ projectId: _p, ...resto }: UnidadConstructiva): UnidadVista => resto;
const vistaTorre = ({ projectId: _p, ...resto }: TorreObra): TorreVista => resto;

/** The constructive units and towers in force (any member). */
export async function unidadesDelProyecto(ctx: Ctx): Promise<UnidadesYTorres> {
  const [unidades, torres] = await Promise.all([ctx.store.listarUnidades(ctx.projectId), ctx.store.listarTorres(ctx.projectId)]);
  return {
    unidades: ordenarUnidades(unidades).map(vistaUnidad),
    torres: [...torres].sort((a, b) => a.torre.localeCompare(b.torre, "es", { numeric: true })).map(vistaTorre),
  };
}

const versionDe = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0);

/**
 * { clave, tipo, nombre, orden, version }: creates a unit (no `clave`, version 0) or changes one (editors).
 * `version` is the unit in force's: changing one a person did not see, or one already removed, is
 * refused; the previous one stays inactive with its reason (nothing is deleted).
 */
export async function guardarUnidad(ctx: Ctx, body: unknown): Promise<UnidadVista> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const clave = typeof o.clave === "string" && o.clave ? o.clave : null;
  const vigentes = await ctx.store.listarUnidades(ctx.projectId);
  const d = validarUnidad(o, clave, vigentes);
  if (typeof d === "string") throw new ServiceError(d, 400);
  const actual = clave ? vigentes.find((u) => u.clave === clave) : null;
  if (clave && !actual) throw new ConflictoVersion();
  if ((actual?.version ?? 0) !== versionDe(o.version)) throw new ConflictoVersion();
  const quien = ctx.caller.name || ctx.caller.id;
  const t = ahoraDe(ctx).toISOString();
  // The version keeps counting from the replaced row's, so a screen that saw the old one is refused.
  const nueva: UnidadConstructiva = { id: randomUUID(), projectId: ctx.projectId, clave: actual?.clave ?? randomUUID(), ...d, activo: true, motivo: "", version: (actual?.version ?? 0) + 1, creado: t, creadoPor: quien, actualizado: t, actualizadoPor: null };
  try {
    return vistaUnidad(await ctx.store.guardarUnidad(nueva, actual ? { id: actual.id, version: actual.version } : null, `Cambiada por: ${d.nombre}`));
  } catch (e) {
    if (e instanceof Repetido) throw new ServiceError(`Ya hay una unidad con el nombre «${d.nombre}»${d.sigla ? ` o con la sigla «${d.sigla}»` : ""}: use otro.`, 409);
    throw e;
  }
}

/** { clave, version, motivo }: the unit stops being in force (editors); its towers are then without a unit. Nothing is deleted. */
export async function quitarUnidad(ctx: Ctx, body: unknown): Promise<{ clave: string }> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const actual = (await ctx.store.listarUnidades(ctx.projectId)).find((u) => u.clave === o.clave);
  if (!actual || actual.version !== o.version) throw new ConflictoVersion();
  const motivo = typeof o.motivo === "string" && o.motivo.trim() ? o.motivo.trim().slice(0, 300) : "Quitada";
  await ctx.store.quitarUnidad(ctx.projectId, actual.id, actual.version, motivo, ctx.caller.name || ctx.caller.id);
  return { clave: actual.clave };
}

/**
 * { torre, nuevaTorre?, nombre, unidad, version }: a tower code's name and the unit it belongs to (`unidad`:
 * a unit's `clave`, or null for none; editors). `version` is the tower in force's (0 when the code has none).
 * With `nuevaTorre` the tower's code changes too: its points (on every floor; the old code stays in their
 * history), plans and floor references move to the new code. A code another tower already uses is refused.
 */
export async function guardarTorre(ctx: Ctx, body: unknown): Promise<TorreGuardada> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  if (typeof o.torre !== "string" || !CODIGO_LUGAR.test(o.torre)) throw new ServiceError("Código de torre no válido.", 400);
  const torre = o.torre;
  const [unidades, torres] = await Promise.all([ctx.store.listarUnidades(ctx.projectId), ctx.store.listarTorres(ctx.projectId)]);
  const d = validarTorre(o, torre, unidades, torres);
  if (typeof d === "string") throw new ServiceError(d, 400);
  const actual = torres.find((x) => x.torre === torre) ?? null;
  if ((actual?.version ?? 0) !== versionDe(o.version)) throw new ConflictoVersion();
  const quien = ctx.caller.name || ctx.caller.id;
  const pedido = typeof o.nuevaTorre === "string" && o.nuevaTorre.trim() ? o.nuevaTorre : torre;
  const movido = pedido === torre ? { torre, puntos: 0, planos: 0 } : await moverTorre(ctx, torre, pedido, torres, quien);
  const t = ahoraDe(ctx).toISOString();
  const nueva: TorreObra = { id: randomUUID(), projectId: ctx.projectId, torre: movido.torre, ...d, activo: true, motivo: "", version: (actual?.version ?? 0) + 1, creado: t, creadoPor: quien, actualizado: t, actualizadoPor: null };
  const unidad = unidades.find((u) => u.clave === d.unidad);
  const antes = actual ? unidades.find((u) => u.clave === unidadDeTorre(actual, unidades)) : undefined;
  const codigo = movido.torre === torre ? "" : `Código cambiado de ${torre} a ${movido.torre}. `;
  const motivo = `${codigo}Cambiada por: ${d.nombre}${unidad ? ` en ${unidad.nombre}` : " sin unidad"}${antes ? ` (antes en ${antes.nombre})` : ""}`;
  try {
    const guardada = await ctx.store.guardarTorre(nueva, actual ? { id: actual.id, version: actual.version } : null, motivo);
    return { ...vistaTorre(guardada), puntos: movido.puntos, planos: movido.planos };
  } catch (e) {
    if (e instanceof Repetido) throw new ServiceError(`La torre ${movido.torre} ya existe: escoja otro código.`, 409, "torre-repetida");
    throw e;
  }
}

/**
 * Moves everything of tower code `de` to code `pedido`: its plans, floor references and points (each point
 * keeps its old code in its history). Refused before anything moves when another tower uses that code.
 */
async function moverTorre(ctx: Ctx, de: string, pedido: string, torres: readonly TorreObra[], quien: string): Promise<{ torre: string; puntos: number; planos: number }> {
  const [puntos, planos, refs] = await Promise.all([ctx.store.listarPuntos(ctx.projectId), ctx.store.listarPlanos(ctx.projectId), referenciasSiHay(ctx)]);
  const plan = planRenombrarTorre(puntos, de, pedido);
  if ("error" in plan) throw new ServiceError(plan.error, 409, "torre-no-valida");
  const a = plan.torre;
  if (torres.some((x) => x.torre === a) || planos.some((p) => p.torre === a) || refs.some((r) => r.torre === a)) throw new ServiceError(`La torre ${a} ya existe: escoja otro código.`, 409, "torre-repetida");
  const suyos = planos.filter((p) => p.torre === de);
  for (const p of suyos) await ctx.store.moverPlano(ctx.projectId, p.id, p.version, a, p.piso, quien);
  for (const r of refs.filter((x) => x.torre === de)) await ctx.store.cambiarReferenciaPiso(ctx.projectId, r.id, r.version, { torre: a, piso: r.piso }, quien);
  for (const c of plan.cambios) await ctx.store.renombrarPunto(ctx.projectId, c.id, c.version, { codigo: c.codigo, torre: a, piso: c.piso }, quien);
  return { torre: a, puntos: plan.cambios.length, planos: suyos.length };
}

/** { torre, version, motivo }: the tower code goes back to no name or unit (editors; a tower added by mistake). Nothing is deleted. */
export async function quitarTorre(ctx: Ctx, body: unknown): Promise<{ torre: string }> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const actual = (await ctx.store.listarTorres(ctx.projectId)).find((t) => t.torre === o.torre);
  if (!actual || actual.version !== o.version) throw new ConflictoVersion();
  const motivo = typeof o.motivo === "string" && o.motivo.trim() ? o.motivo.trim().slice(0, 300) : "Quitada";
  await ctx.store.quitarTorre(ctx.projectId, actual.id, actual.version, motivo, ctx.caller.name || ctx.caller.id);
  return { torre: actual.torre };
}

/** The reference element in force of every floor (any member). */
export async function referenciasDePisos(ctx: Ctx): Promise<ReferenciaPisoVista[]> {
  return (await ctx.store.listarReferenciasPisos(ctx.projectId)).map(vistaReferencia);
}

/**
 * { torre, piso, refs, nombre, caja, version }: the element(s) of the 3D model that say where a floor is
 * (editors). `version` is the reference in force's (0 when it has none): replacing one a person did not
 * see is refused; the replaced one stays inactive with its reason (nothing is deleted).
 */
export async function asociarPiso(ctx: Ctx, body: unknown): Promise<ReferenciaPisoVista> {
  await exigirEditor(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const l = lugar(o.torre, o.piso);
  const v = validarReferencia(o);
  if (typeof v === "string") throw new ServiceError(v, 400);
  const version = typeof o.version === "number" && Number.isInteger(o.version) && o.version >= 0 ? o.version : 0;
  const actual = (await ctx.store.listarReferenciasPisos(ctx.projectId)).find((r) => r.torre === l.torre && r.piso === l.piso) ?? null;
  if ((actual?.version ?? 0) !== version) throw new ConflictoVersion();
  const quien = ctx.caller.name || ctx.caller.id;
  const t = ahoraDe(ctx).toISOString();
  const nueva: ReferenciaPiso = { id: randomUUID(), projectId: ctx.projectId, ...l, ...v, activo: true, motivo: "", version: 1, creado: t, creadoPor: quien, actualizado: t, actualizadoPor: null };
  try {
    return vistaReferencia(await ctx.store.guardarReferenciaPiso(nueva, actual ? { id: actual.id, version: actual.version } : null, `Cambiado por: ${v.nombre || "otro elemento"}`));
  } catch (e) {
    if (e instanceof Repetido) throw new ConflictoVersion();
    throw e;
  }
}
