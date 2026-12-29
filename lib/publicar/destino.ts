/**
 * The folder of the destination someone publishes to. Whoever has full
 * access there (asked with their own session) may pick any folder; the
 * others, only one that somebody with that access already authorized: the
 * destination's reception folder for this project, or the folder of a
 * package saved by someone who may write in it.
 */
import { leerCarpeta } from "../compras/cde";
import { PublicarError } from "./errores";
import { ladoDe } from "./permiso";
import type { Ctx } from "./service";
import type { CarpetaAutorizada, Paquete, Recepcion } from "./types";

/** The folders of `destino` already authorized for this project, without repeating. */
export function carpetasAutorizadas(destino: string, recepciones: Recepcion[], paquetes: Paquete[]): CarpetaAutorizada[] {
  const lista: CarpetaAutorizada[] = [
    ...recepciones.filter((r) => r.activa && r.destinoProyecto === destino).map((r) => ({ id: r.carpetaId, ruta: r.carpetaRuta, por: "recepcion" as const })),
    ...paquetes.filter((p) => p.activo && p.carpetaAutorizada && p.destinoProyecto === destino).map((p) => ({ id: p.carpetaId, ruta: p.carpetaRuta, por: "paquete" as const })),
  ];
  return lista.filter((c, i) => lista.findIndex((x) => x.id === c.id) === i);
}

export async function autorizadasEn(ctx: Ctx, destino: string): Promise<CarpetaAutorizada[]> {
  const [r, paquetes] = await Promise.all([ctx.store.recepcion(destino, ctx.projectId), ctx.store.paquetes(ctx.projectId)]);
  return carpetasAutorizadas(destino, r ? [r] : [], paquetes);
}

export interface CarpetaElegida {
  id: string;
  ruta: string;
  /** The caller has full access to it (so their choice authorizes it for the others). */
  conPermiso: boolean;
}

/** Checks that the caller may publish to that folder of `destino`; throws otherwise. `ruta` names it. */
export async function exigirCarpetaDestino(ctx: Ctx, destino: string, carpetaId: string, ruta: (lado: Awaited<ReturnType<typeof ladoDe>>) => Promise<string>): Promise<CarpetaElegida> {
  const lado = await ladoDe(ctx, destino).catch(() => null);
  if (lado) {
    const { carpeta, respuesta } = await leerCarpeta(lado.cliente, carpetaId);
    // Folder ids are unique in a region, so a folder of a third project could be named here.
    const proyecto = (respuesta.cuerpo as { projectId?: unknown } | null)?.projectId;
    if (carpeta && typeof proyecto === "string" && proyecto !== destino) throw new PublicarError("Esa carpeta no es del proyecto destino.", 400);
    if (carpeta && (carpeta.permiso === "FULL_ACCESS" || (await ctx.deps.esAdmin(destino).catch(() => false)))) {
      return { id: carpeta.id, ruta: await ruta(lado), conPermiso: true };
    }
  }
  const autorizada = (await autorizadasEn(ctx, destino)).find((c) => c.id === carpetaId);
  if (autorizada) return { id: autorizada.id, ruta: autorizada.ruta, conPermiso: false };
  throw new PublicarError(
    lado
      ? "No tienes permiso para subir archivos en esa carpeta del destino. Elige otra donde tengas acceso completo."
      : "No perteneces a ese proyecto: solo puedes publicar en las carpetas que ya autorizó alguien con permiso allá.",
    403,
    "carpeta-sin-permiso"
  );
}
