// The server side of «Resaltar en el modelo 3D» (curva S, fase 3, 09-12-2026): the page leaves the
// elements for its own person's viewer panel, which takes them once. Any member may: it only
// selects elements in their own viewer, it changes no data.

import { ServiceError } from "../propiedades/service";
import type { Ctx } from "./service";
import { modelosDeVista, validarVista, VISTA_MINUTOS, type VistaVisor } from "./vistas";

const ahoraDe = (ctx: Ctx) => (ctx.ahora ? ctx.ahora() : new Date());

/** Leaves the elements for this person's viewer panel (a new one replaces the one before); answers which model to open the viewer with. */
export async function pedirVista(ctx: Ctx, body: unknown): Promise<{ elementos: number; modelos: string[] }> {
  const v = validarVista(body);
  if (typeof v === "string") throw new ServiceError(v, 400, "invalido");
  await ctx.store.guardarVista(ctx.projectId, ctx.caller.id, v, ahoraDe(ctx).toISOString());
  return { elementos: v.elementos.length, modelos: modelosDeVista(v.elementos) };
}

/** What this person asked to highlight, once (it stays marked as taken), if it is recent. */
export async function tomarVista(ctx: Ctx): Promise<{ vista: VistaVisor | null }> {
  try {
    const v = await ctx.store.tomarVista(ctx.projectId, ctx.caller.id, ahoraDe(ctx).toISOString());
    if (!v || ahoraDe(ctx).getTime() - Date.parse(v.creado) > VISTA_MINUTOS * 60_000) return { vista: null };
    return { vista: { titulo: v.titulo, elementos: v.elementos } };
  } catch {
    return { vista: null }; // nothing pending, or the table is not there until block 16 of the SQL is run
  }
}
