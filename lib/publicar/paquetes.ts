/**
 * Packages: what is published often (elements, destination, folder, purpose
 * and frequency), saved by name for everyone in the origin project. Nothing
 * is deleted: "eliminar" deactivates. Saving one with full access to its
 * folder also authorizes that folder for whoever doesn't belong there.
 */
import { exigirCarpetaDestino } from "./destino";
import { esIdTrimble, PublicarError } from "./errores";
import { Ctx, nombreDe, rutaCarpeta } from "./service";
import type { ElementoPaquete, Frecuencia, Paquete, Proposito } from "./types";
import { leerFrecuencia, leerProposito } from "./validar";

const MAX_NOMBRE = 80;
const MAX_ELEMENTOS = 200;
const MAX_PAQUETES = 100;

export async function getPaquetes(ctx: Ctx): Promise<{ paquetes: Paquete[] }> {
  return { paquetes: await ctx.store.paquetes(ctx.projectId) };
}

function leerElementos(v: unknown): ElementoPaquete[] {
  if (!Array.isArray(v) || !v.length || v.length > MAX_ELEMENTOS) throw new PublicarError(`Un paquete lleva entre 1 y ${MAX_ELEMENTOS} archivos o carpetas.`);
  const elementos = v.map((raw) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    if ((e.tipo !== "archivo" && e.tipo !== "carpeta") || !esIdTrimble(e.id)) throw new PublicarError("Cada elemento del paquete debe ser un archivo o una carpeta.");
    const texto = (x: unknown, max: number) => (typeof x === "string" ? x.trim().slice(0, max) : "");
    return { tipo: e.tipo, id: e.id, nombre: texto(e.nombre, 300) || e.id, ruta: texto(e.ruta, 1000) } as ElementoPaquete;
  });
  return elementos.filter((e, i) => elementos.findIndex((x) => x.id === e.id) === i);
}

/** { id?, nombre, elementos, destino, carpetaId, proposito, frecuencia }: creates a package, or changes one of this project. */
export async function guardarPaquete(ctx: Ctx, body: unknown): Promise<{ paquetes: Paquete[]; id: string }> {
  const o = (body ?? {}) as Record<string, unknown>;
  const nombre = typeof o.nombre === "string" ? o.nombre.trim() : "";
  if (!nombre || nombre.length > MAX_NOMBRE) throw new PublicarError(`Escribe un nombre para el paquete (hasta ${MAX_NOMBRE} caracteres).`);
  const destino = o.destino;
  if (!esIdTrimble(destino)) throw new PublicarError("Falta el proyecto destino o no es válido.");
  if (destino === ctx.projectId) throw new PublicarError("El proyecto destino debe ser otro proyecto.");
  if (!esIdTrimble(o.carpetaId)) throw new PublicarError("Elige la carpeta destino.");
  const elementos = leerElementos(o.elementos);
  const proposito: Proposito | null = leerProposito(o.proposito);
  const frecuencia: Frecuencia = leerFrecuencia(o.frecuencia);
  const existentes = await ctx.store.paquetes(ctx.projectId);
  const previo = o.id === undefined || o.id === null || o.id === "" ? null : (existentes.find((p) => p.id === o.id) ?? null);
  if (o.id && !previo) throw new PublicarError("Ese paquete ya no existe.", 404);
  if (previo) exigirDueno(ctx, previo, "cambiarlo");
  if (!previo && existentes.length >= MAX_PAQUETES) throw new PublicarError(`Este proyecto ya tiene ${MAX_PAQUETES} paquetes: elimina alguno que no se use.`);
  const igual = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;
  if (existentes.some((p) => p.id !== previo?.id && igual(p.nombre, nombre))) throw new PublicarError(`Ya hay un paquete llamado “${nombre}”: usa otro nombre.`, 409, "nombre-repetido");
  const destinoNombre = await nombreDe(ctx, destino, previo?.destinoProyecto === destino ? previo.destinoNombre : (await ctx.store.recepcion(destino, ctx.projectId))?.destinoNombre);
  const carpeta = await exigirCarpetaDestino(ctx, destino, o.carpetaId, (lado) => rutaCarpeta(lado.cliente, o.carpetaId as string, destinoNombre));
  const ahora = (ctx.deps.ahora?.() ?? new Date()).toISOString();
  const datos = {
    nombre,
    elementos,
    destinoProyecto: destino,
    destinoNombre,
    carpetaId: carpeta.id,
    carpetaRuta: carpeta.ruta,
    // Editing the rest of the package doesn't undo what somebody with access authorized.
    carpetaAutorizada: carpeta.conPermiso || (previo?.carpetaId === carpeta.id && previo.destinoProyecto === destino && previo.carpetaAutorizada),
    proposito,
    frecuencia,
    actualizado: ahora,
  };
  const p = previo ? await ctx.store.actualizarPaquete(previo.id, datos) : await ctx.store.crearPaquete({ ...datos, origenProyecto: ctx.projectId, activo: true, creadoPor: ctx.caller.name, creadoPorId: ctx.caller.id, creado: ahora });
  return { ...(await getPaquetes(ctx)), id: p.id };
}

/** { id }: takes it off the list (what was published with it stays as it is). */
export async function eliminarPaquete(ctx: Ctx, body: unknown): Promise<{ paquetes: Paquete[] }> {
  const id = (body as Record<string, unknown> | null)?.id;
  const p = (await ctx.store.paquetes(ctx.projectId)).find((x) => x.id === id);
  if (!p) throw new PublicarError("Ese paquete ya no existe.", 404);
  exigirDueno(ctx, p, "eliminarlo");
  await ctx.store.actualizarPaquete(p.id, { activo: false, actualizado: (ctx.deps.ahora?.() ?? new Date()).toISOString() });
  return getPaquetes(ctx);
}

function exigirDueno(ctx: Ctx, p: Paquete, que: string) {
  if (p.creadoPorId !== ctx.caller.id && !ctx.caller.isAdmin) throw new PublicarError(`Solo quien guardó el paquete o un administrador del proyecto puede ${que}.`, 403, "no-autorizado");
}
