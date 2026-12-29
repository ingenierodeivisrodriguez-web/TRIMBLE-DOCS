/**
 * Who may decide about a file in the destination (replace it, keep it, copy
 * it again). Deciding and copying are different things: the connected
 * account only moves the file, so everything here is asked with the real
 * session of the person who pressed the button, never with that account.
 */
import { buscarEnCarpeta, ClienteTrimble, leerCarpeta } from "../compras/cde";
import type { Lado } from "./copiar";
import { PublicarError } from "./errores";
import type { Ctx } from "./service";
import type { Publicacion } from "./types";

export const SIN_PERMISO = "No tienes permiso de edición en esta carpeta del destino para resolver este archivo.";

/** A project through the caller's own session; throws when they can't see it. */
export function ladoDe(ctx: Ctx, projectId: string): Promise<Lado> {
  return projectId === ctx.projectId ? Promise.resolve(ctx.deps.aqui) : ctx.deps.abrir(projectId);
}

/**
 * Whether the caller belongs to the destination project and either
 * administers it or has full access to the folder the file is in (which may
 * be stricter than the published folder above it). `quienCopia` is only used
 * to tell a subfolder that was deleted (its parent decides) from one the
 * caller isn't allowed to see (refused).
 */
export async function puedeEditarDestino(ctx: Ctx, p: Pick<Publicacion, "destinoProyecto" | "destinoCarpetaId">, subcarpeta: string, quienCopia?: ClienteTrimble): Promise<boolean> {
  let c: ClienteTrimble;
  try {
    c = (await ladoDe(ctx, p.destinoProyecto)).cliente;
  } catch {
    return false; // not a member of the destination
  }
  if (await ctx.deps.esAdmin(p.destinoProyecto).catch(() => false)) return true;
  if (!p.destinoCarpetaId) return false;
  let carpetaId = p.destinoCarpetaId;
  for (const parte of subcarpeta.split("/").filter(Boolean)) {
    const hija = await buscarEnCarpeta(c, carpetaId, parte, "FOLDER");
    if (!hija) {
      if (!quienCopia || (await buscarEnCarpeta(quienCopia, carpetaId, parte, "FOLDER"))) return false;
      break;
    }
    carpetaId = hija.id;
  }
  const { carpeta } = await leerCarpeta(c, carpetaId);
  return carpeta?.permiso === "FULL_ACCESS";
}

/** Refuses (403) whoever can't edit the file's folder in the destination. */
export async function exigirEditarDestino(ctx: Ctx, p: Publicacion, subcarpeta: string, quienCopia?: ClienteTrimble): Promise<void> {
  if (!(await puedeEditarDestino(ctx, p, subcarpeta, quienCopia))) throw new PublicarError(SIN_PERMISO, 403, "sin-permiso-destino");
}
