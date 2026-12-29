/**
 * "Publicar entre proyectos": the destination's reception folders, the
 * publications and their files, keeping them up to date, and the activity.
 * The folder each one arrives in is chosen when publishing (destino.ts).
 *
 * Copies are made with the session of whoever opens the extension (in the
 * origin or the destination), if they belong to both projects; if they don't,
 * they wait for somebody who does. No session is kept on the server.
 * Publishing to a project one isn't a member of needs its consent: a
 * folder someone with access there already authorized. A copy never
 * replaces silently what someone changed in the destination: it stays as a
 * "diferencia" until a person decides, and a copy deleted there isn't made
 * again on its own (who may decide: permiso.ts). Nothing is deleted anywhere.
 */
import { buscarEnCarpeta, ClienteTrimble, crearCarpeta, estadoSubida, explicarEstado, leerCarpeta } from "../compras/cde";
import { fechaHora } from "../compras/formato";
import type { Caller } from "../propiedades/service";
import { TrimbleApiError } from "../trimbleApi";
import { ArchivoTrimble, copiarUltimaVersion, Lado, leerArchivo, situacionDe } from "./copiar";
import { exigirCarpetaDestino } from "./destino";
import { esIdTrimble, PublicarError } from "./errores";
import { hoyEnColombia, siguienteRevision, textoFrecuencia, vence } from "./periodo";
import { exigirEditarDestino, ladoDe, puedeEditarDestino } from "./permiso";
import { decidirRevision } from "./revision";
import type { PublicarStore } from "./store";
import type { AccionActividad, ArchivoSeguido, Comparacion, EntradaActividad, Frecuencia, Modo, PasoArchivo, PlanSincronizacion, Proposito, Publicacion, PublicacionInfo, Recepcion, Tarea, VersionComparada } from "./types";
import { leerFrecuencia, leerModo, leerProposito, leerProximaRevision } from "./validar";

export type { PasoArchivo };

export interface Ctx {
  /** The project the extension is open in. */
  projectId: string;
  caller: Caller;
  store: PublicarStore;
  deps: {
    /** This project through the caller's token. */
    aqui: Lado;
    /** Another project through the caller's token; throws when they can't see it. */
    abrir(projectId: string): Promise<Lado>;
    /** Whether the caller administers a project, asked with their own token. */
    esAdmin(projectId: string): Promise<boolean>;
    /** A project's name; throws when the caller can't see it. */
    nombreProyecto(projectId: string): Promise<string>;
    fetch?: typeof fetch;
    ahora?: () => Date;
  };
}

/** How long a file stays taken while it's copied (and while Trimble confirms an upload). */
const MINUTOS_COPIA = 10;
const MINUTOS_SUBIDA = 15;
/** At most this many files are followed in one published folder. */
export const LIMITE_ARCHIVOS = 2000;
const MAX_NOTA = 500;

const ahoraDe = (ctx: Ctx) => ctx.deps.ahora?.() ?? new Date();
const iso = (ctx: Ctx, minutos = 0) => new Date(ahoraDe(ctx).getTime() + minutos * 60_000).toISOString();

/** A project's name, read with the caller's token. */
export async function nombreDe(ctx: Ctx, projectId: string, porDefecto = ""): Promise<string> {
  const nombre = await ctx.deps.nombreProyecto(projectId).catch(() => ""); // not visible to them
  return nombre || porDefecto || projectId;
}

/**
 * Both projects through the caller's session, the one that copies; or which
 * of the two they don't belong to (never the open one). Throws when Trimble
 * fails for another reason: that says nothing about who they are.
 */
async function ladosPara(ctx: Ctx, origen: string, destino: string): Promise<{ o: Lado; d: Lado } | { ajeno: "origen" | "destino" }> {
  try {
    const [o, d] = await Promise.all([ladoDe(ctx, origen), ladoDe(ctx, destino)]);
    return { o, d };
  } catch (err) {
    if (err instanceof TrimbleApiError && (err.status === 403 || err.status === 404)) return { ajeno: origen === ctx.projectId ? "destino" : "origen" };
    throw err;
  }
}

/** Why a publication wasn't reviewed by someone who isn't in both projects, and what to do. */
function esperaA(ajeno: "origen" | "destino", p: Publicacion): string {
  const inicio = `no perteneces al proyecto ${ajeno}. Se copia cuando abra la extensión alguien que esté en los dos proyectos`;
  return p.revisado ? `${inicio} (la última vez fue el ${fechaHora(p.revisado)})` : `${inicio}; todavía no lo ha hecho nadie: pide que inviten a esa persona en el proyecto que le falte`;
}

function idDe(v: unknown, que: string): string {
  if (!esIdTrimble(v)) throw new PublicarError(`Falta ${que} o no es válido.`);
  return v;
}

async function registrar(
  ctx: Ctx,
  base: { origenProyecto: string; destinoProyecto: string; origenNombre: string; destinoNombre: string; publicacionId?: string | null },
  accion: AccionActividad,
  extra: Partial<Pick<EntradaActividad, "nombre" | "versionOrigen" | "versionDestino" | "nota" | "resultado">> = {}
) {
  await ctx.store.registrar({
    origenProyecto: base.origenProyecto,
    destinoProyecto: base.destinoProyecto,
    origenNombre: base.origenNombre,
    destinoNombre: base.destinoNombre,
    publicacionId: base.publicacionId ?? null,
    accion,
    usuario: ctx.caller.name,
    usuarioId: ctx.caller.id,
    nombre: extra.nombre ?? "",
    versionOrigen: extra.versionOrigen ?? null,
    versionDestino: extra.versionDestino ?? null,
    nota: extra.nota ?? "",
    resultado: extra.resultado ?? "ok",
  });
}

// ---------------------------------------------------------------- Trimble helpers

/** "Proyecto / Planos / Estructura": the way down to a folder, with the project's name at its root. */
export async function rutaCarpeta(c: ClienteTrimble, folderId: string, nombreProyecto: string): Promise<string> {
  const r = await c.pedir("GET", `/folders/${encodeURIComponent(folderId)}?fields=path`);
  const o = (r.cuerpo ?? {}) as { name?: unknown; path?: { id?: unknown; name?: unknown }[]; parentId?: unknown };
  const ancestros = Array.isArray(o.path) ? o.path.filter((p) => typeof p?.name === "string" && p.id !== folderId).map((p) => String(p.name)) : [];
  if (!o.parentId && !ancestros.length) return nombreProyecto;
  return [nombreProyecto, ...ancestros.slice(1), typeof o.name === "string" ? o.name : ""].filter(Boolean).join(" / ");
}

interface ItemTrimble {
  id: string;
  nombre: string;
  tipo: "FILE" | "FOLDER";
  versionId: string | null;
  revision: number | null;
}

/** Every item of a folder, a page at a time (Range header). */
async function itemsDe(c: ClienteTrimble, folderId: string): Promise<ItemTrimble[] | null> {
  const todos: ItemTrimble[] = [];
  for (let inicio = 0; ; inicio += 200) {
    const r = await c.pedir("GET", `/folders/${encodeURIComponent(folderId)}/items`, { encabezados: { Range: `items=${inicio}-${inicio + 199}` } });
    if (r.estado === 404) return inicio === 0 ? null : todos;
    if (r.estado < 200 || r.estado >= 300 || !Array.isArray(r.cuerpo)) throw new PublicarError(`No se pudo leer una carpeta en Trimble: ${explicarEstado(r.estado)}`, 502);
    const pagina = r.cuerpo as Record<string, unknown>[];
    if (pagina.length && todos.some((x) => x.id === pagina[0]?.id)) break;
    for (const x of pagina) {
      if (typeof x.id !== "string" || (x.type !== "FILE" && x.type !== "FOLDER")) continue;
      todos.push({ id: x.id, nombre: String(x.name ?? ""), tipo: x.type, versionId: typeof x.versionId === "string" ? x.versionId : null, revision: typeof x.revision === "number" ? x.revision : null });
    }
    if (pagina.length < 200) break;
  }
  return todos;
}

/** The items of a folder and its subfolders of a destination, each folder listed once per review. */
type LeerCarpeta = (folderId: string) => Promise<ItemTrimble[] | null>;

function lectorDeCarpetas(c: ClienteTrimble): LeerCarpeta {
  const leidas = new Map<string, Promise<ItemTrimble[] | null>>();
  return (id) => {
    if (!leidas.has(id)) leidas.set(id, itemsDe(c, id));
    return leidas.get(id)!;
  };
}

/** What "Estructura/Detalles" under a folder holds (null: that folder isn't there). Creates nothing. */
async function itemsEnRuta(leer: LeerCarpeta, baseId: string, subcarpeta: string): Promise<ItemTrimble[] | null> {
  let items = await leer(baseId);
  for (const parte of subcarpeta.split("/").filter(Boolean)) {
    const hija: ItemTrimble | undefined = items?.find((x) => x.tipo === "FOLDER" && x.nombre === parte);
    if (!hija) return null;
    items = await leer(hija.id);
  }
  return items;
}

interface EnOrigen {
  fileId: string;
  nombre: string;
  subcarpeta: string;
  versionId: string | null;
  revision: number | null;
}

/** What a publication covers in the origin now (null: it isn't there any more). */
async function contenidoEnOrigen(c: ClienteTrimble, p: Publicacion): Promise<{ archivos: EnOrigen[]; completo: boolean } | null> {
  if (p.tipo === "archivo") {
    const { archivo, respuesta } = await leerArchivo(c, p.itemId);
    if (!archivo) {
      if (respuesta.estado === 404) return null;
      throw new PublicarError(`No se pudo leer “${p.nombre}” en el origen: ${explicarEstado(respuesta.estado)}`, 502);
    }
    return { archivos: [{ fileId: archivo.id, nombre: archivo.nombre, subcarpeta: "", versionId: archivo.versionId, revision: archivo.revision }], completo: true };
  }
  const archivos: EnOrigen[] = [];
  const pendientes: { id: string; ruta: string; nivel: number }[] = [{ id: p.itemId, ruta: "", nivel: 0 }];
  while (pendientes.length) {
    const actual = pendientes.shift()!;
    const items = await itemsDe(c, actual.id);
    if (!items) {
      if (actual.nivel === 0) return null;
      continue;
    }
    for (const it of items) {
      if (it.tipo === "FOLDER") {
        if (actual.nivel < 20) pendientes.push({ id: it.id, ruta: actual.ruta ? `${actual.ruta}/${it.nombre}` : it.nombre, nivel: actual.nivel + 1 });
      } else {
        if (archivos.length >= LIMITE_ARCHIVOS) return { archivos, completo: false };
        archivos.push({ fileId: it.id, nombre: it.nombre, subcarpeta: actual.ruta, versionId: it.versionId, revision: it.revision });
      }
    }
  }
  return { archivos, completo: true };
}

/** The subfolder `nombre` of a folder, created if it isn't there (null: Trimble refused). */
async function asegurarCarpeta(c: ClienteTrimble, padreId: string, nombre: string): Promise<string | null> {
  const existente = await buscarEnCarpeta(c, padreId, nombre, "FOLDER");
  if (existente) return existente.id;
  const { carpeta: padre } = await leerCarpeta(c, padreId);
  if (!padre) return null;
  return (await crearCarpeta(c, padre, nombre)).carpeta?.id ?? null;
}

/** "Estructura/Detalles" under a folder, creating what's missing. */
async function asegurarRuta(c: ClienteTrimble, baseId: string, subcarpeta: string): Promise<string | null> {
  let actual: string | null = baseId;
  for (const parte of subcarpeta.split("/").filter(Boolean)) {
    if (!actual) return null;
    actual = await asegurarCarpeta(c, actual, parte);
  }
  return actual;
}

// ---------------------------------------------------------------- reception folders (this project is the destination)

export async function getRecepciones(ctx: Ctx): Promise<{ esAdmin: boolean; recepciones: Recepcion[] }> {
  return { esAdmin: ctx.caller.isAdmin, recepciones: await ctx.store.recepciones(ctx.projectId) };
}

function exigirAdmin(ctx: Ctx) {
  if (!ctx.caller.isAdmin) throw new PublicarError("Solo un administrador de este proyecto define las carpetas de recepción.", 403, "no-admin");
}

/** { origen, carpetaId, origenNombre? }: where what `origen` publishes here arrives (administrators). */
export async function guardarRecepcion(ctx: Ctx, body: unknown) {
  exigirAdmin(ctx);
  const o = (body ?? {}) as Record<string, unknown>;
  const origen = idDe(o.origen, "el proyecto origen");
  const carpetaId = idDe(o.carpetaId, "la carpeta");
  if (origen === ctx.projectId) throw new PublicarError("El proyecto origen debe ser otro proyecto.");
  const c = ctx.deps.aqui.cliente;
  const { carpeta, respuesta } = await leerCarpeta(c, carpetaId);
  if (!carpeta) throw new PublicarError(`No se pudo leer la carpeta: ${explicarEstado(respuesta.estado)}`, 404);
  if (carpeta.permiso === "READ") throw new PublicarError("Solo tienes lectura en esa carpeta: elige una donde se puedan subir archivos.");
  const [nombreAqui, origenNombre] = await Promise.all([nombreDe(ctx, ctx.projectId), nombreDe(ctx, origen, typeof o.origenNombre === "string" ? o.origenNombre.trim().slice(0, 200) : "")]);
  const carpetaRuta = await rutaCarpeta(c, carpeta.id, nombreAqui);
  const previa = await ctx.store.recepcion(ctx.projectId, origen);
  await ctx.store.guardarRecepcion({
    destinoProyecto: ctx.projectId,
    origenProyecto: origen,
    origenNombre,
    destinoNombre: nombreAqui,
    carpetaId: carpeta.id,
    carpetaRuta,
    activa: true,
    actualizado: iso(ctx),
    actualizadoPor: ctx.caller.name,
    actualizadoPorId: ctx.caller.id,
  });
  const nota = previa?.activa && previa.carpetaId !== carpeta.id ? `Carpeta de recepción cambiada a ${carpetaRuta} (antes ${previa.carpetaRuta}). Lo ya publicado sigue donde está.` : `Carpeta de recepción: ${carpetaRuta}.`;
  await registrar(ctx, { origenProyecto: origen, destinoProyecto: ctx.projectId, origenNombre, destinoNombre: nombreAqui }, "recepcion", { nombre: origenNombre, nota });
  return getRecepciones(ctx);
}

/** { origen }: stops receiving from that project (the definition stays, inactive). */
export async function desactivarRecepcion(ctx: Ctx, body: unknown) {
  exigirAdmin(ctx);
  const origen = idDe((body as Record<string, unknown> | null)?.origen, "el proyecto origen");
  const r = await ctx.store.recepcion(ctx.projectId, origen);
  if (!r) throw new PublicarError("No hay carpeta de recepción para ese proyecto.", 404);
  if (r.activa) {
    await ctx.store.guardarRecepcion({ ...r, activa: false, actualizado: iso(ctx), actualizadoPor: ctx.caller.name, actualizadoPorId: ctx.caller.id });
    await registrar(ctx, { origenProyecto: origen, destinoProyecto: ctx.projectId, origenNombre: r.origenNombre, destinoNombre: await nombreDe(ctx, ctx.projectId) }, "recepcion-desactivada", {
      nombre: r.origenNombre,
      nota: "Las publicaciones nuevas de ese proyecto esperan otra carpeta; las ya copiadas siguen actualizándose donde están.",
    });
  }
  return getRecepciones(ctx);
}

// ---------------------------------------------------------------- publishing (this project is the origin)

/** Where publishing to `destino` would arrive (the caller must belong to it). */
export async function recepcionHacia(ctx: Ctx, destino: string): Promise<{ destinoNombre: string; recepcion: Recepcion | null }> {
  idDe(destino, "el proyecto destino");
  const miembro = await ctx.deps.abrir(destino).then(
    () => true,
    () => false
  );
  const r = await ctx.store.recepcion(destino, ctx.projectId);
  const activa = r?.activa ? r : null;
  if (!miembro && !activa) throw new PublicarError("No eres miembro de ese proyecto y no ha definido una carpeta de recepción para este proyecto.", 403, "sin-acceso");
  return { destinoNombre: await nombreDe(ctx, destino, activa?.destinoNombre), recepcion: activa };
}

/** What someone sends to publish; without `carpetaId`, it arrives in the destination's reception folder. */
interface Pedido {
  carpetaId: string | null;
  modo: Modo;
  proposito: Proposito | null;
  frecuencia: Frecuencia;
  proximaRevision: string | null;
}

function leerPedido(ctx: Ctx, o: Record<string, unknown>): Pedido {
  const modo = leerModo(o.modo);
  // What is copied only once has nothing to keep reviewing.
  const frecuencia = modo === "una-vez" ? "manual" : leerFrecuencia(o.frecuencia);
  return {
    carpetaId: o.carpetaId === undefined || o.carpetaId === null || o.carpetaId === "" ? null : idDe(o.carpetaId, "la carpeta destino"),
    modo,
    proposito: leerProposito(o.proposito),
    frecuencia,
    proximaRevision: leerProximaRevision(o.proximaRevision, frecuencia, hoyEnColombia(ahoraDe(ctx))),
  };
}

export const EN_ESPERA = "Publicación guardada en espera: se copia cuando abra la extensión alguien que esté en los dos proyectos.";

/**
 * { destino, carpetaId?, items: [{ tipo, id }], nota, modo, proposito, frecuencia, proximaRevision }:
 * publishes files and folders of this project there. `espera` says why nothing is copied yet, if so.
 */
export async function publicar(ctx: Ctx, body: unknown): Promise<{ publicadas: string[]; avisos: string[]; espera: string }> {
  const o = (body ?? {}) as Record<string, unknown>;
  const destino = idDe(o.destino, "el proyecto destino");
  if (destino === ctx.projectId) throw new PublicarError("Elige otro proyecto: se publica en un proyecto distinto.");
  const items = Array.isArray(o.items) ? o.items : [];
  if (!items.length || items.length > 200) throw new PublicarError("Elige entre 1 y 200 archivos o carpetas.");
  const nota = typeof o.nota === "string" ? o.nota.trim() : "";
  if (nota.length > MAX_NOTA) throw new PublicarError(`La nota puede tener hasta ${MAX_NOTA} caracteres.`);
  const pedido = leerPedido(ctx, o);
  const [recepcion, paquetes] = await Promise.all([ctx.store.recepcion(destino, ctx.projectId), ctx.store.paquetes(ctx.projectId)]);
  if (!pedido.carpetaId && !recepcion?.activa) {
    // Publishing where one isn't a member needs the destination's consent.
    await ctx.deps.abrir(destino).catch(() => {
      throw new PublicarError("No perteneces a ese proyecto: elige una carpeta que ya haya autorizado alguien con permiso allá.", 403, "sin-recepcion");
    });
  }
  const [origenNombre, destinoNombre] = await Promise.all([
    nombreDe(ctx, ctx.projectId),
    nombreDe(ctx, destino, recepcion?.destinoNombre || paquetes.find((p) => p.destinoProyecto === destino)?.destinoNombre),
  ]);
  const carpeta = pedido.carpetaId ? await exigirCarpetaDestino(ctx, destino, pedido.carpetaId, (lado) => rutaCarpeta(lado.cliente, pedido.carpetaId!, destinoNombre)) : null;
  // The destination's administrator may not see this project: give its reception folder the real name.
  if (recepcion && (!recepcion.origenNombre || recepcion.origenNombre === ctx.projectId) && origenNombre !== ctx.projectId) {
    const { id: _id, ...resto } = recepcion;
    await ctx.store.guardarRecepcion({ ...resto, origenNombre });
  }
  const c = ctx.deps.aqui.cliente;
  const publicadas: string[] = [];
  const avisos: string[] = [];
  for (const raw of items) {
    const it = (raw ?? {}) as Record<string, unknown>;
    const tipo = it.tipo === "carpeta" ? "carpeta" : it.tipo === "archivo" ? "archivo" : null;
    if (!tipo) throw new PublicarError("Cada elemento debe ser un archivo o una carpeta.");
    const id = idDe(it.id, "el archivo o la carpeta");
    let nombre: string;
    let ruta: string;
    if (tipo === "archivo") {
      const { archivo } = await leerArchivo(c, id);
      if (!archivo) {
        avisos.push("Un archivo elegido ya no está en este proyecto.");
        continue;
      }
      nombre = archivo.nombre;
      ruta = archivo.padreId ? `${await rutaCarpeta(c, archivo.padreId, origenNombre)} / ${nombre}` : nombre;
    } else {
      const { carpeta: elegida } = await leerCarpeta(c, id);
      if (!elegida) {
        avisos.push("Una carpeta elegida ya no está en este proyecto.");
        continue;
      }
      nombre = elegida.nombre;
      ruta = await rutaCarpeta(c, id, origenNombre);
    }
    const existente = await ctx.store.buscarPublicacion(ctx.projectId, destino, id);
    const mismaCarpeta =
      !carpeta || !existente || (existente.carpetaDestinoId ? existente.carpetaDestinoId === carpeta.id : (existente.tipo === "archivo" && existente.destinoCarpetaId ? existente.destinoCarpetaId : recepcion?.carpetaId) === carpeta.id);
    if (existente?.estado === "activa") {
      const impide = mismaCarpeta ? await ajustar(ctx, existente, nombre, pedido) : await impideOtraCarpeta(ctx, existente, nombre, recepcion?.carpetaRuta || destinoNombre);
      if (impide) {
        avisos.push(impide);
        continue;
      }
    }
    const datos = {
      origenNombre,
      destinoNombre,
      nombre,
      ruta,
      estado: "activa" as const,
      nota,
      publicado: iso(ctx),
      publicadoPor: ctx.caller.name,
      publicadoPorId: ctx.caller.id,
      modo: pedido.modo,
      proposito: pedido.proposito,
      frecuencia: pedido.frecuencia,
      proximaRevision: pedido.proximaRevision,
      revisado: null,
      ...(carpeta ? { carpetaDestinoId: carpeta.id, carpetaDestinoRuta: carpeta.ruta } : {}),
    };
    let p: Publicacion;
    if (existente) {
      p = await ctx.store.actualizarPublicacion(existente.id, { ...datos, ...(mismaCarpeta ? {} : { destinoCarpetaId: null, destinoCarpetaRuta: "" }) });
      // Another folder: what was copied to the earlier one stays there, and here everything is new.
      if (!mismaCarpeta) for (const s of await ctx.store.archivos([p.id])) await ctx.store.actualizarArchivo(s.id, { ...SIN_COPIAR, actualizado: iso(ctx) });
    } else {
      p = await ctx.store.crearPublicacion({ carpetaDestinoId: null, carpetaDestinoRuta: "", ...datos, origenProyecto: ctx.projectId, destinoProyecto: destino, tipo, itemId: id, destinoCarpetaId: null, destinoCarpetaRuta: "" });
    }
    await registrar(ctx, { ...p, publicacionId: p.id }, "publicar", {
      nombre: tipo === "carpeta" ? `${nombre} (carpeta)` : nombre,
      nota: [nota || (existente ? "Publicado otra vez." : ""), comoSeActualiza(p)].filter(Boolean).join(" · "),
    });
    publicadas.push(p.id);
  }
  // It's already published: if Trimble fails here, the review that follows says so.
  const lados = publicadas.length ? await ladosPara(ctx, ctx.projectId, destino).catch(() => null) : null;
  return { publicadas, avisos, espera: lados && "ajeno" in lados ? EN_ESPERA : "" };
}

/** Only what isn't the usual: "Copia única", "Actualización cada semana, próxima el 30-12-2026". */
function comoSeActualiza(p: Pick<Publicacion, "modo" | "frecuencia" | "proximaRevision">): string {
  return p.modo === "una-vez" ? "Copia única." : p.frecuencia === "manual" ? "" : `Actualización ${textoFrecuencia(p.frecuencia, p.proximaRevision)}.`;
}

/**
 * Why something active can't be sent to another folder now, or "". What is
 * kept up to date is paused first; a single copy still under way has no such
 * button, so publishing it again is enough (unless it's being copied).
 */
async function impideOtraCarpeta(ctx: Ctx, p: Publicacion, nombre: string, porOmision: string): Promise<string> {
  const ya = `“${nombre}” ya está publicado en «${p.destinoCarpetaRuta || p.carpetaDestinoRuta || porOmision}»`;
  if (p.modo === "mantener") return `${ya}: para enviarlo a otra carpeta, primero deja de actualizarlo.`;
  if (!puedeAjustar(ctx, p)) return `${ya}. Solo quien lo publicó o un administrador lo envía a otra carpeta.`;
  const copiando = (await ctx.store.archivos([p.id])).some((s) => s.enCursoHasta && s.enCursoHasta > iso(ctx));
  return copiando ? `${ya} y se está copiando ahora: cuando termine, publícalo en la otra carpeta.` : "";
}

/** Publishing again what is already active in that folder only changes how it's kept up to date. Returns what to say. */
async function ajustar(ctx: Ctx, p: Publicacion, nombre: string, pedido: Pedido): Promise<string> {
  const ya = `“${nombre}” ya está publicado en ${p.destinoNombre}`;
  const cambia = p.frecuencia !== pedido.frecuencia || p.proximaRevision !== pedido.proximaRevision || p.proposito !== pedido.proposito || p.modo !== pedido.modo;
  if (!cambia) return `${ya}.`;
  if (pedido.modo === "una-vez" && p.modo === "mantener") return `${ya} y se mantiene al día: no hace falta copiarlo aparte.`;
  if (!puedeAjustar(ctx, p)) return `${ya}. Solo quien lo publicó o un administrador cambia cómo se actualiza.`;
  const nueva = await ctx.store.actualizarPublicacion(p.id, { modo: pedido.modo, proposito: pedido.proposito, frecuencia: pedido.frecuencia, proximaRevision: pedido.proximaRevision });
  await registrar(ctx, { ...p, publicacionId: p.id }, "publicar", { nombre: p.tipo === "carpeta" ? `${nombre} (carpeta)` : nombre, nota: `Cambió cómo se actualiza: ${textoFrecuencia(nueva.frecuencia, nueva.proximaRevision)}.` });
  return `${ya}: ahora se actualiza ${textoFrecuencia(nueva.frecuencia, nueva.proximaRevision)}.`;
}

/** A followed file as if it had never been copied. */
const SIN_COPIAR: Partial<ArchivoSeguido> = {
  estado: "pendiente",
  mensaje: "",
  origenVersionId: null,
  origenRevision: null,
  destinoFileId: null,
  destinoVersionId: null,
  destinoRevision: null,
  enCursoHasta: null,
  copiandoUploadId: null,
  copiandoVersionId: null,
  copiandoRevision: null,
  diferenciaVersionId: null,
  diferenciaOrigenVersionId: null,
  diferenciaOrigenRevision: null,
};

/** The publications from or to this project, with their files. */
export async function getPublicaciones(ctx: Ctx): Promise<{ esAdmin: boolean; yo: string; publicaciones: PublicacionInfo[] }> {
  const pubs = await ctx.store.publicaciones(ctx.projectId);
  const archivos = await ctx.store.archivos(pubs.map((p) => p.id));
  return { esAdmin: ctx.caller.isAdmin, yo: ctx.caller.id, publicaciones: pubs.map((p) => ({ ...p, archivos: archivos.filter((a) => a.publicacionId === p.id) })) };
}

async function publicacionDeAqui(ctx: Ctx, id: string): Promise<Publicacion> {
  const p = await ctx.store.publicacion(id);
  if (!p || (p.origenProyecto !== ctx.projectId && p.destinoProyecto !== ctx.projectId)) throw new PublicarError("No se encontró la publicación.", 404);
  return p;
}

/** Who changes how a publication is updated: whoever published it, or an administrator of the project it comes from. */
const puedeAjustar = (ctx: Ctx, p: Publicacion) => p.publicadoPorId === ctx.caller.id || (ctx.caller.isAdmin && ctx.projectId === p.origenProyecto);

/** { id, accion: "detener" | "reanudar" }. Something copied only once has no updating to pause. */
export async function cambiarEstado(ctx: Ctx, body: unknown) {
  const o = (body ?? {}) as Record<string, unknown>;
  const p = await publicacionDeAqui(ctx, String(o.id ?? ""));
  if (!puedeAjustar(ctx, p)) throw new PublicarError(`Solo quien la publicó o un administrador de ${p.origenNombre || "el proyecto origen"} puede pausarla o reanudarla.`, 403, "no-autorizado");
  if (o.accion === "detener" && p.estado === "activa") {
    if (p.modo === "una-vez") throw new PublicarError("Se copia una sola vez: no tiene una actualización que pausar.");
    await ctx.store.actualizarPublicacion(p.id, { estado: "detenida" });
    await registrar(ctx, { ...p, publicacionId: p.id }, "detener", { nombre: p.nombre, nota: "En pausa: no se envían versiones nuevas; lo copiado queda en el destino." });
  } else if (o.accion === "reanudar" && p.estado === "detenida") {
    // A single copy that finished has nothing left to do: resuming it means keeping it up to date.
    const pasa = p.modo === "una-vez" && (await todoResuelto(ctx, p.id));
    await ctx.store.actualizarPublicacion(p.id, { estado: "activa", ...(pasa ? { modo: "mantener" as const } : {}) });
    await registrar(ctx, { ...p, publicacionId: p.id }, "reanudar", { nombre: p.nombre, nota: pasa ? "Era una copia única: desde ahora se mantiene al día." : "" });
  } else {
    throw new PublicarError(p.estado === "retirada" ? "Esa publicación ya no está en el origen." : "Esa publicación ya está así.");
  }
  return getPublicaciones(ctx);
}

// ---------------------------------------------------------------- keeping them up to date

/**
 * { paso, archivoId?, siVersion?, origenVisto? }. "plan", "copiar" and "confirmar" keep the
 * publications up to date; "comparar", "reemplazar", "conservar" and
 * "recopiar" are what a person decides about one file.
 */
export async function sincronizar(ctx: Ctx, body: unknown) {
  const o = (body ?? {}) as Record<string, unknown>;
  if (o.paso === "plan") return plan(ctx);
  if (o.paso === "copiar") return copiarArchivo(ctx, idDe(o.archivoId, "el archivo"), {});
  if (o.paso === "reemplazar") return reemplazar(ctx, idDe(o.archivoId, "el archivo"), idDe(o.siVersion, "la versión vista"));
  if (o.paso === "conservar") return conservar(ctx, idDe(o.archivoId, "el archivo"), idDe(o.siVersion, "la versión vista"), o.origenVisto ? idDe(o.origenVisto, "la versión del origen") : null);
  if (o.paso === "recopiar") return recopiar(ctx, idDe(o.archivoId, "el archivo"));
  if (o.paso === "comparar") return comparar(ctx, idDe(o.archivoId, "el archivo"));
  if (o.paso === "confirmar") return confirmar(ctx, idDe(o.archivoId, "el archivo"));
  throw new PublicarError("Paso no válido.");
}

const nombreCompleto = (a: { subcarpeta: string; nombre: string }) => (a.subcarpeta ? `${a.subcarpeta}/${a.nombre}` : a.nombre);

const FALTA = "Ya no está en su carpeta del destino: lo borraron, lo movieron o le cambiaron el nombre. No se copia solo.";
const VOLVIO_A_CAMBIAR = "El archivo volvió a cambiar en el destino. Revisa la versión nueva y confirma de nuevo.";

/** "versión 3, Ana Ruiz, 27-10-2026 10:20" */
function describir(b: ArchivoTrimble): string {
  return [`versión ${b.revision ?? "?"}`, b.modificadoPor, b.modificado ? fechaHora(b.modificado) : ""].filter(Boolean).join(", ");
}

/** The fields of a file that differs in the destination (`a`: the origin's version, `b`: the destination's). */
function comoDiferencia(a: { versionId: string | null; revision: number | null }, b: ArchivoTrimble, mensaje: string): Partial<ArchivoSeguido> {
  return { estado: "diferencia", mensaje, diferenciaVersionId: b.versionId, diferenciaOrigenVersionId: a.versionId, diferenciaOrigenRevision: a.revision };
}

/**
 * Reviews the active publications from or to this project: fixes where each
 * one lives in the destination (its reception folder, plus a folder of its
 * name for a published folder), lists what the origin and the destination
 * have now, and leaves as tasks the files never copied or with a newer
 * version. A copy someone changed in the destination becomes a "diferencia"
 * and one that isn't there any more, "falta", even if the origin didn't
 * change. Files gone from the origin are marked "retirado" (the destination
 * keeps its copy). A periodic publication copies new versions and new files
 * only from its date on; one copied once only follows what that copy left
 * pending.
 */
async function plan(ctx: Ctx): Promise<PlanSincronizacion> {
  const pubs = (await ctx.store.publicaciones(ctx.projectId)).filter((p) => p.estado === "activa");
  const hoy = hoyEnColombia(ahoraDe(ctx));
  const pares = new Map<string, ReturnType<typeof ladosPara>>();
  const ladosDe = (p: Publicacion) => {
    const clave = `${p.origenProyecto}>${p.destinoProyecto}`;
    if (!pares.has(clave)) pares.set(clave, ladosPara(ctx, p.origenProyecto, p.destinoProyecto));
    return pares.get(clave)!;
  };
  const lectores = new Map<string, LeerCarpeta>();
  // Shared by the publications of the same pair of projects.
  const lectorDe = (p: Publicacion, d: Lado) => {
    const clave = `${p.origenProyecto}>${p.destinoProyecto}`;
    if (!lectores.has(clave)) lectores.set(clave, lectorDeCarpetas(d.cliente));
    return lectores.get(clave)!;
  };
  const resultado: PlanSincronizacion = { tareas: [], avisos: [], diferencias: 0, faltan: 0, revisadas: 0, conAvisos: 0, sinUsuario: 0, programadas: 0 };
  for (const p of pubs) {
    const antes = resultado.avisos.length;
    await revisarUna(p);
    if (resultado.avisos.length > antes) resultado.conAvisos++;
  }
  return resultado;

  async function revisarUna(p0: Publicacion): Promise<void> {
    let p = p0;
    const etiqueta = `“${p.nombre}” (${p.origenNombre} → ${p.destinoNombre})`;
    let lados: Awaited<ReturnType<typeof ladosPara>>;
    try {
      lados = await ladosDe(p);
    } catch (err) {
      if (err instanceof TrimbleApiError && err.status === 401) throw err; // their session ended: nothing can be reviewed
      resultado.avisos.push(`${etiqueta}: no se pudo abrir el otro proyecto (${(err instanceof Error ? err.message : String(err)).replace(/\.$/, "")}).`);
      return;
    }
    if ("ajeno" in lados) {
      resultado.avisos.push(`${etiqueta}: ${esperaA(lados.ajeno, p)}.`);
      resultado.sinUsuario++;
      return;
    }
    const { o, d } = lados;
    if (!p.destinoCarpetaId) {
      const elegida = p.carpetaDestinoId ? { carpetaId: p.carpetaDestinoId, carpetaRuta: p.carpetaDestinoRuta, activa: true } : null;
      const r = elegida ?? (await ctx.store.recepcion(p.destinoProyecto, p.origenProyecto));
      if (!r?.activa) {
        resultado.avisos.push(`${etiqueta}: espera que un administrador de ${p.destinoNombre} defina la carpeta de recepción para ${p.origenNombre}.`);
        return;
      }
      let carpetaId: string | null = r.carpetaId;
      let carpetaRuta = r.carpetaRuta;
      if (p.tipo === "carpeta") {
        carpetaId = await asegurarCarpeta(d.cliente, r.carpetaId, p.nombre);
        carpetaRuta = `${r.carpetaRuta} / ${p.nombre}`;
      }
      if (!carpetaId) {
        resultado.avisos.push(`${etiqueta}: no se pudo crear la carpeta “${p.nombre}” en «${r.carpetaRuta}» del destino: quien copia necesita acceso completo ahí.`);
        return;
      }
      p = await ctx.store.actualizarPublicacion(p.id, { destinoCarpetaId: carpetaId, destinoCarpetaRuta: carpetaRuta });
    }
    const ahora = await contenidoEnOrigen(o.cliente, p);
    // The first copy is made at once; from then on, only what its rhythm allows.
    const primera = !p.revisado;
    const unaVez = p.modo === "una-vez" && !primera;
    const enEspera = !primera && !vence(p, hoy);
    const todos = await ctx.store.archivos([p.id]);
    const seguidos = unaVez ? todos.filter((s) => !RESUELTOS.includes(s.estado)) : todos;
    if (!ahora) {
      await ctx.store.actualizarPublicacion(p.id, { estado: "retirada", revisado: iso(ctx) });
      for (const s of seguidos) if (s.estado !== "retirado") await ctx.store.actualizarArchivo(s.id, { estado: "retirado", mensaje: "Ya no está en el origen.", actualizado: iso(ctx) });
      await registrar(ctx, { ...p, publicacionId: p.id }, "retirado", { nombre: p.nombre, nota: "Ya no está en el origen: en el destino queda como estaba y deja de actualizarse.", resultado: "aviso" });
      resultado.avisos.push(`${etiqueta}: ya no está en el origen; en el destino queda como estaba.`);
      return;
    }
    if (!ahora.completo) resultado.avisos.push(`${etiqueta}: tiene más de ${LIMITE_ARCHIVOS} archivos; solo se siguen los primeros ${LIMITE_ARCHIVOS}.`);
    // Without reading the destination nothing is said about it (never "falta" because of a failed call).
    const base = p.destinoCarpetaId!;
    let leer: LeerCarpeta | null = lectorDe(p, d);
    try {
      for (const sub of new Set(seguidos.filter((s) => s.estado !== "retirado").map((s) => s.subcarpeta))) await itemsEnRuta(leer, base, sub);
    } catch (err) {
      leer = null;
      resultado.avisos.push(`${etiqueta}: no se pudo revisar lo que hay en el destino (${(err instanceof Error ? err.message : String(err)).replace(/\.$/, "")}).`);
    }
    const faltan: ArchivoSeguido[] = [];
    let nuevasFaltas = 0;
    for (const f of ahora.archivos) {
      const s = seguidos.find((x) => x.origenFileId === f.fileId);
      const tarea = (a: ArchivoSeguido, motivo: Tarea["motivo"]) => resultado.tareas.push({ archivoId: a.id, publicacionId: p.id, nombre: a.nombre, subcarpeta: a.subcarpeta, motivo });
      if (!s) {
        if (unaVez) continue;
        if (enEspera) {
          resultado.programadas++;
          continue;
        }
        const nuevo = await ctx.store.crearArchivo({
          publicacionId: p.id,
          origenFileId: f.fileId,
          nombre: f.nombre,
          subcarpeta: f.subcarpeta,
          origenVersionId: null,
          origenRevision: null,
          destinoFileId: null,
          destinoVersionId: null,
          destinoRevision: null,
          estado: "pendiente",
          mensaje: "",
          enCursoHasta: null,
          copiandoUploadId: null,
          copiandoVersionId: null,
          copiandoRevision: null,
          diferenciaVersionId: null,
          diferenciaOrigenVersionId: null,
          diferenciaOrigenRevision: null,
          actualizado: iso(ctx),
        });
        tarea(nuevo, "nuevo");
        continue;
      }
      const copiar = async () => {
        if (enEspera && s.estado === "al-dia") {
          resultado.programadas++;
          return;
        }
        const a = s.estado === "pendiente" && s.nombre === f.nombre && s.subcarpeta === f.subcarpeta ? s : await ctx.store.actualizarArchivo(s.id, { estado: "pendiente", mensaje: "", nombre: f.nombre, subcarpeta: f.subcarpeta, actualizado: iso(ctx) });
        tarea(a, s.origenVersionId ? "version" : "nuevo");
      };
      const enCurso = !!s.enCursoHasta && s.enCursoHasta > iso(ctx);
      if (!leer || enCurso) {
        if (s.estado === "diferencia") resultado.diferencias++;
        else if (s.estado === "falta") resultado.faltan++;
        else if (s.estado !== "conservado" && (s.origenVersionId !== f.versionId || s.estado !== "al-dia")) await copiar();
        continue;
      }
      const items = await itemsEnRuta(leer, base, s.subcarpeta);
      let alla: { id: string; versionId: string | null } | null = items?.find((x) => x.tipo === "FILE" && x.nombre === s.nombre) ?? null;
      // A copy that didn't finish after the origin renamed or moved the file: the earlier copy is under its old name.
      if (!alla && s.destinoFileId && (s.estado === "pendiente" || s.estado === "error")) alla = (await leerArchivo(d.cliente, s.destinoFileId)).archivo;
      const decision = decidirRevision(s, f.versionId, alla);
      if (decision === "copiar") await copiar();
      else if (decision === "espera") resultado.diferencias++;
      else if (decision === "volvio") await ctx.store.actualizarArchivo(s.id, { estado: "al-dia", mensaje: "", diferenciaVersionId: null, diferenciaOrigenVersionId: null, diferenciaOrigenRevision: null, actualizado: iso(ctx) });
      else if (decision === "falta" || decision === "sigue-falta") {
        resultado.faltan++;
        faltan.push(s);
        if (decision === "falta") {
          nuevasFaltas++;
          await ctx.store.actualizarArchivo(s.id, { estado: "falta", mensaje: FALTA, diferenciaVersionId: null, diferenciaOrigenVersionId: null, diferenciaOrigenRevision: null, actualizado: iso(ctx) });
          // A whole folder gone makes one row below, not one per file.
          if (items) await registrar(ctx, { ...p, publicacionId: p.id }, "falta", { nombre: nombreCompleto(s), versionOrigen: s.origenRevision, versionDestino: s.destinoRevision, nota: FALTA, resultado: "aviso" });
        }
      } else if (decision === "comparar" || decision === "preguntar-otra-vez") {
        const [{ archivo: a }, { archivo: b }] = await Promise.all([leerArchivo(o.cliente, f.fileId), leerArchivo(d.cliente, alla!.id)]);
        if (!a || !b) continue; // gone between the listing and now: the next review sees it
        const esLaNuestra = !!s.destinoVersionId && b.versionId === s.destinoVersionId && a.versionId === s.origenVersionId;
        if (esLaNuestra || situacionDe(a, b) === "al-dia") {
          // Our copy after all, or another version with the same content: nothing to decide.
          await ctx.store.actualizarArchivo(s.id, {
            estado: "al-dia",
            mensaje: "",
            origenVersionId: a.versionId,
            origenRevision: a.revision,
            destinoFileId: b.id,
            destinoVersionId: b.versionId,
            destinoRevision: b.revision,
            diferenciaVersionId: null,
            diferenciaOrigenVersionId: null,
            diferenciaOrigenRevision: null,
            actualizado: iso(ctx),
          });
          continue;
        }
        const mensaje =
          decision === "preguntar-otra-vez"
            ? `Se conservó la versión del destino, y en el origen hay una nueva (versión ${a.revision ?? "?"}). No se reemplaza sin confirmación.`
            : `En el destino hay otra versión de “${s.nombre}” (${describir(b)}) distinta de la que se copió. No se reemplaza sin confirmación.`;
        await ctx.store.actualizarArchivo(s.id, { ...comoDiferencia(a, b, mensaje), actualizado: iso(ctx) });
        if (s.estado !== "diferencia") await registrar(ctx, { ...p, publicacionId: p.id }, "diferencia", { nombre: nombreCompleto(s), versionOrigen: a.revision, versionDestino: b.revision, nota: mensaje, resultado: "aviso" });
        resultado.diferencias++;
      }
    }
    if (faltan.length) {
      resultado.avisos.push(
        `${etiqueta}: ${faltan.length === 1 ? `“${nombreCompleto(faltan[0])}” falta en el destino` : `${faltan.length} archivos faltan en el destino`} (se borró, se movió o cambió de nombre). No se copia solo: alguien con permiso en esa carpeta puede volver a copiarlo desde la pestaña Publicar${ctx.projectId === p.origenProyecto ? "" : ` de ${p.origenNombre}`}, con el filtro «Falta en destino».`
      );
      if (nuevasFaltas && leer) {
        const sinCarpeta: ArchivoSeguido[] = [];
        for (const s of faltan) if (s.estado !== "falta" && !(await itemsEnRuta(leer, base, s.subcarpeta))) sinCarpeta.push(s);
        for (const sub of new Set(sinCarpeta.map((s) => s.subcarpeta))) {
          const n = sinCarpeta.filter((s) => s.subcarpeta === sub).length;
          await registrar(ctx, { ...p, publicacionId: p.id }, "falta", {
            nombre: sub ? `${sub} (carpeta)` : p.tipo === "carpeta" ? `${p.nombre} (carpeta)` : nombreCompleto(sinCarpeta[0]),
            nota: `No se encuentra la carpeta «${[p.destinoCarpetaRuta, ...sub.split("/").filter(Boolean)].join(" / ")}» del destino: ${n === 1 ? "falta 1 archivo" : `faltan ${n} archivos`}. No se ${n === 1 ? "copia solo" : "copian solos"}.`,
            resultado: "aviso",
          });
        }
      }
    }
    for (const s of seguidos) {
      if (s.estado === "retirado" || ahora.archivos.some((f) => f.fileId === s.origenFileId)) continue;
      if (!ahora.completo) continue;
      await ctx.store.actualizarArchivo(s.id, { estado: "retirado", mensaje: "Ya no está en el origen.", actualizado: iso(ctx) });
      await registrar(ctx, { ...p, publicacionId: p.id }, "retirado", { nombre: nombreCompleto(s), nota: "Ya no está en el origen: en el destino queda como estaba y deja de actualizarse.", resultado: "aviso" });
    }
    const avanza = p.frecuencia !== "manual" && p.proximaRevision && p.proximaRevision <= hoy;
    await ctx.store.actualizarPublicacion(p.id, { revisado: iso(ctx), ...(avanza ? { proximaRevision: siguienteRevision(p.proximaRevision!, p.frecuencia, hoy) } : {}) });
    await cerrarCopiaUnica(ctx, p);
    resultado.revisadas++;
  }
}

/** The states of a file that needs nothing more (for a publication copied only once). */
const RESUELTOS: ArchivoSeguido["estado"][] = ["al-dia", "conservado", "retirado"];

async function todoResuelto(ctx: Ctx, publicacionId: string): Promise<boolean> {
  return (await ctx.store.archivos([publicacionId])).every((s) => RESUELTOS.includes(s.estado));
}

/** A publication copied only once stops by itself when none of its files needs anything more. */
async function cerrarCopiaUnica(ctx: Ctx, p: Publicacion): Promise<void> {
  if (p.modo !== "una-vez" || !(await todoResuelto(ctx, p.id))) return;
  await ctx.store.actualizarPublicacion(p.id, { estado: "detenida" });
  await registrar(ctx, { ...p, publicacionId: p.id }, "detener", { nombre: p.nombre, nota: "Copia única terminada: no se copian versiones nuevas." });
}

async function seguido(ctx: Ctx, archivoId: string) {
  const s = await ctx.store.archivo(archivoId);
  if (!s) throw new PublicarError("No se encontró el archivo.", 404);
  return { s, p: await publicacionDeAqui(ctx, s.publicacionId) };
}

async function contexto(ctx: Ctx, archivoId: string) {
  const { s, p } = await seguido(ctx, archivoId);
  const lados = await ladosPara(ctx, p.origenProyecto, p.destinoProyecto);
  if ("ajeno" in lados) throw new PublicarError(`No se puede copiar: no perteneces al proyecto ${lados.ajeno}. Puede hacerlo alguien que esté en los dos proyectos.`, 403, "sin-acceso");
  return { s, p, ...lados };
}

/** Records a finished copy and frees the file. */
async function terminar(
  ctx: Ctx,
  s: ArchivoSeguido,
  p: Publicacion,
  origen: { versionId: string | null; revision: number | null },
  destino: { fileId: string | null; versionId: string | null; revision: number | null }
) {
  const accion = s.estado === "diferencia" ? "reemplazar" : s.estado === "falta" ? "recopiar" : s.origenVersionId ? "actualizar" : "copiar";
  await ctx.store.actualizarArchivo(s.id, {
    estado: "al-dia",
    mensaje: "",
    origenVersionId: origen.versionId,
    origenRevision: origen.revision,
    destinoFileId: destino.fileId,
    destinoVersionId: destino.versionId,
    destinoRevision: destino.revision,
    enCursoHasta: null,
    copiandoUploadId: null,
    copiandoVersionId: null,
    copiandoRevision: null,
    diferenciaVersionId: null,
    diferenciaOrigenVersionId: null,
    diferenciaOrigenRevision: null,
    actualizado: iso(ctx),
  });
  const nota = {
    copiar: p.modo === "una-vez" ? "Copia única en el destino." : "Primera copia en el destino.",
    actualizar: `Actualización automática – versión ${origen.revision ?? "?"} del origen.`,
    reemplazar: "Reemplazó lo que había en el destino, con la confirmación de quien lo revisó.",
    recopiar: "Se volvió a copiar porque faltaba en el destino, por decisión de quien lo revisó.",
  }[accion];
  await registrar(ctx, { ...p, publicacionId: p.id }, accion, { nombre: nombreCompleto(s), versionOrigen: origen.revision, versionDestino: destino.revision, nota });
  await cerrarCopiaUnica(ctx, p);
}

/**
 * Copies the latest version of one followed file. If the destination has a
 * file of that name that isn't the last copy made (someone changed it), it
 * becomes a "diferencia" unless it's the same content; `siVersion` replaces
 * it, only if it's still the version the person saw. `recopiar` puts back a
 * copy that isn't there any more. Both are decisions: their callers check
 * the person's permission first (reemplazar, recopiar).
 */
async function copiarArchivo(ctx: Ctx, archivoId: string, { siVersion = null, recopiar: otraVez = false }: { siVersion?: string | null; recopiar?: boolean }): Promise<PasoArchivo> {
  const { s, p, o, d } = await contexto(ctx, archivoId);
  if (p.estado !== "activa") return { ok: false, pausada: p.estado === "detenida", mensaje: "Esa publicación no está activa." };
  if (!p.destinoCarpetaId) return { ok: false, mensaje: "La publicación aún no tiene carpeta en el destino." };
  if (siVersion && s.estado !== "diferencia") return { ok: false, mensaje: "Ese archivo no tiene una diferencia por decidir." };
  if (otraVez && s.estado !== "falta") return { ok: false, mensaje: "Ese archivo no falta en el destino." };
  // What waits for a person is never copied on its own, even from an old review.
  if (!siVersion && !otraVez && (s.estado === "diferencia" || s.estado === "conservado" || s.estado === "falta")) return { ok: false, diferencia: s.estado === "diferencia", mensaje: "Ese archivo espera la decisión de una persona." };
  if (!(await ctx.store.tomarArchivo(s.id, iso(ctx, MINUTOS_COPIA), iso(ctx)))) return { ok: false, ocupado: true, mensaje: "Otra persona lo está copiando en este momento." };
  const soltar = (cambios: Partial<ArchivoSeguido>) => ctx.store.actualizarArchivo(s.id, { ...cambios, enCursoHasta: null, actualizado: iso(ctx) });
  // A decision that couldn't be carried out still waits for a person, with the reason.
  const fallo = (mensaje: string) => soltar({ ...(siVersion || otraVez ? {} : { estado: "error" as const }), mensaje });
  try {
    const { archivo: a, respuesta } = await leerArchivo(o.cliente, s.origenFileId);
    if (!a) {
      if (respuesta.estado !== 404) {
        await fallo(`No se pudo leer en el origen: ${explicarEstado(respuesta.estado)}`);
        return { ok: false, mensaje: `No se pudo leer “${s.nombre}” en el origen: ${explicarEstado(respuesta.estado)}` };
      }
      await soltar({ estado: "retirado", mensaje: "Ya no está en el origen." });
      await registrar(ctx, { ...p, publicacionId: p.id }, "retirado", { nombre: nombreCompleto(s), nota: "Ya no está en el origen: en el destino queda como estaba.", resultado: "aviso" });
      return { ok: false, mensaje: `“${s.nombre}” ya no está en el origen.` };
    }
    const carpetaId = s.subcarpeta ? await asegurarRuta(d.cliente, p.destinoCarpetaId, s.subcarpeta) : p.destinoCarpetaId;
    if (!carpetaId) {
      await fallo(`No se pudo crear la subcarpeta “${s.subcarpeta}” en el destino.`);
      return { ok: false, mensaje: `No se pudo crear la subcarpeta “${s.subcarpeta}” en el destino.` };
    }
    const hallado = await buscarEnCarpeta(d.cliente, carpetaId, a.nombre, "FILE");
    const b: ArchivoTrimble | null = hallado ? (await leerArchivo(d.cliente, hallado.id)).archivo : null;

    if (siVersion) {
      if (!b) {
        await marcarFalta(ctx, s, p);
        throw new PublicarError("El archivo ya no está en el destino: puedes volver a copiarlo.", 409, "destino-falta");
      }
      if (b.versionId !== siVersion) {
        await soltar(comoDiferencia(a, b, `En el destino hay otra versión de “${a.nombre}” (${describir(b)}) distinta de la que se copió. No se reemplaza sin confirmación.`));
        throw await conflicto(ctx, s.id);
      }
    } else if (!b && !otraVez && s.destinoFileId && !(await leerArchivo(d.cliente, s.destinoFileId)).archivo) {
      // Copied before and deleted since the review: not made again on its own.
      await marcarFalta(ctx, s, p);
      return { ok: false, mensaje: `“${s.nombre}” falta en el destino. ${FALTA}` };
    } else if (b) {
      const esLaNuestra = !!s.destinoVersionId && b.versionId === s.destinoVersionId;
      if (situacionDe(a, b) === "al-dia") {
        // Same content already there (ours or not): just remember it.
        await terminar(ctx, s, p, a, { fileId: b.id, versionId: b.versionId, revision: b.revision });
        return { ok: true, listo: true, mensaje: `“${s.nombre}” ya estaba igual en el destino.` };
      }
      if (!esLaNuestra) {
        const mensaje = `En el destino hay otra versión de “${a.nombre}” (${describir(b)}) distinta de la que se copió. No se reemplaza sin confirmación.`;
        await soltar(comoDiferencia(a, b, mensaje));
        await registrar(ctx, { ...p, publicacionId: p.id }, "diferencia", { nombre: nombreCompleto(s), versionOrigen: a.revision, versionDestino: b.revision, nota: mensaje, resultado: "aviso" });
        return { ok: false, diferencia: true, mensaje };
      }
    }

    const base = { origen: o, destino: d, archivo: a, carpetaId, enDestino: b ? { versionId: b.versionId } : null, fetch: ctx.deps.fetch };
    let r = await copiarUltimaVersion(base);
    if (!r.ok && r.reintentarSinModelo) r = await copiarUltimaVersion({ ...base, sinModelo: true });
    if (!r.ok) {
      if (r.http === 412) {
        // It changed while copying: record the version that is there now, or it could never be decided.
        const mensaje = "El archivo cambió en el destino mientras se copiaba. No se reemplazó.";
        const otro = await buscarEnCarpeta(d.cliente, carpetaId, a.nombre, "FILE");
        const nuevo = otro ? (await leerArchivo(d.cliente, otro.id)).archivo : null;
        await soltar(nuevo ? comoDiferencia(a, nuevo, mensaje) : { estado: "error", mensaje });
        if (siVersion) throw await conflicto(ctx, s.id);
        if (nuevo) await registrar(ctx, { ...p, publicacionId: p.id }, "diferencia", { nombre: nombreCompleto(s), versionOrigen: a.revision, versionDestino: nuevo.revision, nota: mensaje, resultado: "aviso" });
        return { ok: false, diferencia: !!nuevo, mensaje };
      }
      await fallo(r.mensaje);
      await registrar(ctx, { ...p, publicacionId: p.id }, "error", { nombre: nombreCompleto(s), versionOrigen: a.revision, nota: r.mensaje, resultado: "error" });
      return { ok: false, mensaje: r.mensaje };
    }
    if (r.metodo === "trimble") {
      await terminar(ctx, s, p, a, { fileId: r.fileId ?? null, versionId: r.versionId ?? null, revision: r.revision ?? null });
      return { ok: true, listo: true, mensaje: r.mensaje };
    }
    await ctx.store.actualizarArchivo(s.id, { copiandoUploadId: r.uploadId ?? null, copiandoVersionId: a.versionId, copiandoRevision: a.revision, enCursoHasta: iso(ctx, MINUTOS_SUBIDA), actualizado: iso(ctx) });
    return { ok: true, listo: false, uploadId: r.uploadId, mensaje: r.mensaje };
  } catch (err) {
    // A 409 already left the file as it is now, for the person to decide again.
    if (err instanceof PublicarError && err.status === 409) throw err;
    await fallo(err instanceof Error ? err.message : String(err)).catch(() => undefined);
    throw err;
  }
}

// ---------------------------------------------------------------- what a person decides

async function marcarFalta(ctx: Ctx, s: ArchivoSeguido, p: Publicacion) {
  await ctx.store.actualizarArchivo(s.id, { estado: "falta", mensaje: FALTA, enCursoHasta: null, diferenciaVersionId: null, diferenciaOrigenVersionId: null, diferenciaOrigenRevision: null, actualizado: iso(ctx) });
  await registrar(ctx, { ...p, publicacionId: p.id }, "falta", { nombre: nombreCompleto(s), versionOrigen: s.origenRevision, versionDestino: s.destinoRevision, nota: FALTA, resultado: "aviso" });
}

/** The 409 of a file that changed again in the destination, with both versions as they are now. */
async function conflicto(ctx: Ctx, archivoId: string): Promise<PublicarError> {
  return new PublicarError(VOLVIO_A_CAMBIAR, 409, "destino-cambio", await comparar(ctx, archivoId));
}

/** The file of the destination a followed file corresponds to, as it is now. */
async function leerEnDestino(c: ClienteTrimble, p: Publicacion, s: ArchivoSeguido): Promise<ArchivoTrimble | null> {
  if (!p.destinoCarpetaId) return null;
  let carpetaId = p.destinoCarpetaId;
  for (const parte of s.subcarpeta.split("/").filter(Boolean)) {
    const hija = await buscarEnCarpeta(c, carpetaId, parte, "FOLDER");
    if (!hija) return null;
    carpetaId = hija.id;
  }
  const hallado = await buscarEnCarpeta(c, carpetaId, s.nombre, "FILE");
  return hallado ? (await leerArchivo(c, hallado.id)).archivo : null;
}

const comparada = (x: ArchivoTrimble): VersionComparada => ({ versionId: x.versionId, revision: x.revision, tamano: x.tamano, modificado: x.modificado, modificadoPor: x.modificadoPor });

/**
 * Both versions of a file as Trimble has them now, and what the caller may
 * do: someone who only belongs to the destination can keep its version, but
 * not bring the origin's. If the destination changed again, the record follows it.
 */
async function comparar(ctx: Ctx, archivoId: string): Promise<Comparacion> {
  const { s, p } = await seguido(ctx, archivoId);
  const lados = await ladosPara(ctx, p.origenProyecto, p.destinoProyecto);
  const [o, d] = "ajeno" in lados ? [lados.ajeno === "origen" ? null : ctx.deps.aqui, lados.ajeno === "destino" ? null : ctx.deps.aqui] : [lados.o, lados.d];
  const [a, b, puedeDecidir] = await Promise.all([
    o ? leerArchivo(o.cliente, s.origenFileId).then((r) => r.archivo) : null,
    d ? leerEnDestino(d.cliente, p, s) : null,
    puedeEditarDestino(ctx, p, s.subcarpeta, s.estado === "falta"),
  ]);
  let mensaje = s.mensaje;
  if (s.estado === "diferencia" && b && b.versionId !== s.diferenciaVersionId) {
    mensaje = `En el destino hay otra versión de “${s.nombre}” (${describir(b)}) distinta de la que se copió. No se reemplaza sin confirmación.`;
    await ctx.store.actualizarArchivo(s.id, { mensaje, diferenciaVersionId: b.versionId, actualizado: iso(ctx) });
  }
  return {
    archivoId: s.id,
    nombre: s.nombre,
    subcarpeta: s.subcarpeta,
    estado: s.estado,
    mensaje,
    origenNombre: p.origenNombre,
    destinoNombre: p.destinoNombre,
    destinoRuta: [p.destinoCarpetaRuta, ...s.subcarpeta.split("/").filter(Boolean)].filter(Boolean).join(" / "),
    esteProyecto: p.destinoProyecto === ctx.projectId ? "destino" : "origen",
    copiadoAntes: !!s.destinoVersionId,
    origen: a ? comparada(a) : s.diferenciaOrigenVersionId ? { versionId: s.diferenciaOrigenVersionId, revision: s.diferenciaOrigenRevision, tamano: null, modificado: null, modificadoPor: "" } : null,
    destino: b ? comparada(b) : null,
    puedeDecidir,
    puedeCopiar: !("ajeno" in lados),
  };
}

/** Puts the origin's version over the destination's, if it's still the one the person saw (`siVersion`). */
async function reemplazar(ctx: Ctx, archivoId: string, siVersion: string): Promise<PasoArchivo> {
  const { s, p } = await seguido(ctx, archivoId);
  await exigirEditarDestino(ctx, p, s.subcarpeta);
  return copiarArchivo(ctx, archivoId, { siVersion });
}

/**
 * Keeps the destination's version (`siVersion`, the one the person saw). The
 * origin's (`origenVisto`) isn't copied; when it has a newer one, the person
 * is asked again.
 */
async function conservar(ctx: Ctx, archivoId: string, siVersion: string, origenVisto: string | null): Promise<PasoArchivo> {
  const { s, p } = await seguido(ctx, archivoId);
  await exigirEditarDestino(ctx, p, s.subcarpeta);
  if (s.estado !== "diferencia") return { ok: false, mensaje: "Ese archivo no tiene una diferencia por decidir." };
  if (s.enCursoHasta && s.enCursoHasta > iso(ctx)) return { ok: false, ocupado: true, mensaje: "Otra persona lo está copiando en este momento." };
  // Whoever may decide sees the destination with their own session.
  const b = await leerEnDestino((await ladoDe(ctx, p.destinoProyecto)).cliente, p, s);
  if (!b) {
    await marcarFalta(ctx, s, p);
    throw new PublicarError("El archivo ya no está en el destino: puedes volver a copiarlo.", 409, "destino-falta");
  }
  if (b.versionId !== siVersion) throw await conflicto(ctx, s.id);
  let { origen } = await comparar(ctx, archivoId);
  // The origin changed after the person looked: only what they saw is settled.
  if (origenVisto && origen?.versionId !== origenVisto) {
    origen = { versionId: origenVisto, revision: origenVisto === s.diferenciaOrigenVersionId ? s.diferenciaOrigenRevision : null, tamano: null, modificado: null, modificadoPor: "" };
  }
  await ctx.store.actualizarArchivo(s.id, {
    estado: "conservado",
    mensaje: "Se conservó la versión del destino. Si el origen tiene una versión nueva, se vuelve a preguntar.",
    // The origin's version is settled; destinoVersionId stays as the last copy made, so what
    // the person kept is never taken for ours and overwritten.
    origenVersionId: origen?.versionId ?? s.origenVersionId,
    origenRevision: origen?.revision ?? s.origenRevision,
    destinoFileId: b.id,
    destinoRevision: b.revision,
    diferenciaVersionId: b.versionId,
    actualizado: iso(ctx),
  });
  await registrar(ctx, { ...p, publicacionId: p.id }, "conservar", {
    nombre: nombreCompleto(s),
    versionOrigen: origen?.revision ?? null,
    versionDestino: b.revision,
    nota: `Se conservó la versión del destino (${describir(b)}); la del origen no se copió.`,
  });
  await cerrarCopiaUnica(ctx, p);
  return { ok: true, listo: true, mensaje: `Se conservó la versión ${b.revision ?? "?"} de “${s.nombre}” en el destino.` };
}

/** Copies again a file whose copy isn't in the destination any more. */
async function recopiar(ctx: Ctx, archivoId: string): Promise<PasoArchivo> {
  const { s, p } = await seguido(ctx, archivoId);
  await exigirEditarDestino(ctx, p, s.subcarpeta, true);
  if (p.destinoCarpetaId && !(await leerCarpeta((await ladoDe(ctx, p.destinoProyecto)).cliente, p.destinoCarpetaId)).carpeta) {
    return { ok: false, mensaje: `La carpeta «${p.destinoCarpetaRuta}» ya no está en el destino: ${p.modo === "una-vez" ? "publica otra vez en otra carpeta" : "deja de actualizar esta publicación y publica otra vez"}.` };
  }
  return copiarArchivo(ctx, archivoId, { recopiar: true });
}

/** Checks with Trimble an upload started by "copiar" and records it when it's done. */
async function confirmar(ctx: Ctx, archivoId: string): Promise<PasoArchivo> {
  const { s, p, d } = await contexto(ctx, archivoId);
  if (!s.copiandoUploadId) return { ok: s.estado === "al-dia", listo: true, mensaje: s.estado === "al-dia" ? "Ya está al día." : "No hay una copia en curso." };
  const e = await estadoSubida(d.cliente, s.copiandoUploadId);
  if (e.status === "DONE") {
    await terminar(ctx, s, p, { versionId: s.copiandoVersionId, revision: s.copiandoRevision }, { fileId: e.fileId, versionId: e.versionId, revision: e.revision });
    return { ok: true, listo: true, mensaje: `Trimble confirmó la carga: versión ${e.revision ?? "?"} en el destino.` };
  }
  if (e.status === "ERROR" || e.status === "EXPIRED" || e.respuesta.estado === 404) {
    const mensaje = `Trimble no completó la carga (${e.errorReason ?? e.status ?? explicarEstado(e.respuesta.estado)}).`;
    await ctx.store.actualizarArchivo(s.id, { estado: "error", mensaje, enCursoHasta: null, copiandoUploadId: null, actualizado: iso(ctx) });
    await registrar(ctx, { ...p, publicacionId: p.id }, "error", { nombre: nombreCompleto(s), versionOrigen: s.copiandoRevision, nota: mensaje, resultado: "error" });
    return { ok: false, mensaje };
  }
  return { ok: true, listo: false, uploadId: s.copiandoUploadId, mensaje: "Trimble aún no confirma la carga." };
}

// ---------------------------------------------------------------- activity

/** "2026-10-28" (a day in Colombia) -> the moment it starts. */
function inicioDelDia(dia: string): string {
  return new Date(`${dia}T00:00:00-05:00`).toISOString();
}

/** ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD (both days included): the activity of this project, newest first. */
export async function getActividad(ctx: Ctx, q: { desde?: string | null; hasta?: string | null }) {
  const dia = (v: string | null | undefined) => {
    if (!v) return undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new PublicarError("La fecha no es válida.");
    return v;
  };
  const desde = dia(q.desde);
  const hasta = dia(q.hasta);
  const finDelDia = hasta ? new Date(new Date(inicioDelDia(hasta)).getTime() + 86_400_000).toISOString() : undefined;
  return { entradas: await ctx.store.actividad(ctx.projectId, { desde: desde ? inicioDelDia(desde) : undefined, hasta: finDelDia, limite: 1000 }) };
}
