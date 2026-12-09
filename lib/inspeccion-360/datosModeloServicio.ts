// The server side of «Datos del modelo» (curva S, fase 2, 09-12-2026): the elements linked in the
// Presupuesto (GET only) and what the 3D viewer said of each, the floor their height gives against the
// reference floors, and the discipline of each model. Kept apart from service.ts like the curve.

import { randomUUID } from "node:crypto";
import { ServiceError } from "../propiedades/service";
import {
  type DatosModeloResponse,
  franjasDePisos,
  type ModeloDisciplina,
  NOMBRE_DISCIPLINA,
  planGuardado,
  pisosDesactualizados,
  type ResultadoLectura,
  resumenDatosModelo,
  validarDatosElementos,
  validarDisciplinas,
} from "./datosModelo";
import { estado, type Ctx } from "./service";
import { ConflictoVersion, Repetido } from "./store";
import type { RefElemento } from "./types";

const ahoraDe = (ctx: Ctx) => (ctx.ahora ? ctx.ahora() : new Date()).toISOString();
const quienDe = (ctx: Ctx) => ctx.caller.name || ctx.caller.id;

async function exigirEditor(ctx: Ctx): Promise<void> {
  if (!(await estado(ctx)).puedeEditar) throw new ServiceError("Solo los administradores del proyecto y los editores de Inspección 360° pueden hacer esto.", 403, "sin-permiso");
}

/** ⚙ › Datos del modelo: the linked elements, the models with their discipline and the counts. Any member reads it. */
export async function datosModelo(ctx: Ctx): Promise<DatosModeloResponse> {
  const [filas, modelos, referencias, e] = await Promise.all([
    ctx.store.elementosModelo(ctx.projectId),
    ctx.store.listarModelos(ctx.projectId),
    ctx.store.listarReferenciasPisos(ctx.projectId),
    estado(ctx),
  ]);
  let vinculados: RefElemento[] = [];
  let aviso = "";
  try {
    const lectura = ctx.deps.presupuesto?.();
    if (lectura) vinculados = (await lectura.elementosConPartida(ctx.projectId)).map((x) => ({ modelId: x.modelId, guid: x.ifcGuid }));
  } catch (err) {
    console.error("[inspeccion-360] datos del modelo: no se pudo leer el Presupuesto", err);
    aviso = "No se pudo leer el Presupuesto de este proyecto (los elementos vinculados a partidas). Intente de nuevo con ↻.";
  }
  const resumen = resumenDatosModelo({ vinculados, filas, modelos, pisos: franjasDePisos(referencias) });
  if (!aviso && !resumen.vinculados.length) aviso = "Ningún elemento del modelo está vinculado a partidas del Presupuesto: vincúlelos allá para leer sus datos.";
  return { ...resumen, puedeEditar: e.puedeEditar, aviso };
}

/** { elementos: [...] }: one batch of what the viewer read (editors). Each element gets its floor here. */
export async function guardarDatosModelo(ctx: Ctx, body: unknown): Promise<ResultadoLectura> {
  await exigirEditor(ctx);
  const datos = validarDatosElementos(body);
  if (typeof datos === "string") throw new ServiceError(datos, 400);
  const [existentes, referencias] = await Promise.all([ctx.store.elementosModeloDe(ctx.projectId, datos), ctx.store.listarReferenciasPisos(ctx.projectId)]);
  const { filas, resultado } = planGuardado(datos, existentes, franjasDePisos(referencias), { projectId: ctx.projectId, quien: quienDe(ctx), ahora: ahoraDe(ctx), nuevoId: randomUUID });
  await ctx.store.guardarElementosModelo(filas);
  return resultado;
}

/** Gives the stored elements the floor the reference floors give today (editors): how many changed. */
export async function actualizarPisosModelo(ctx: Ctx): Promise<{ actualizados: number }> {
  await exigirEditor(ctx);
  const [filas, referencias] = await Promise.all([ctx.store.elementosModelo(ctx.projectId), ctx.store.listarReferenciasPisos(ctx.projectId)]);
  const cambios = pisosDesactualizados(filas, franjasDePisos(referencias));
  // One update per destination floor.
  const porPiso = new Map<string, { torre: string; piso: string; ids: string[] }>();
  for (const c of cambios) {
    const k = `${c.torre}|${c.piso}`;
    const g = porPiso.get(k) ?? { torre: c.torre, piso: c.piso, ids: [] };
    g.ids.push(c.id);
    porPiso.set(k, g);
  }
  let actualizados = 0;
  for (const g of porPiso.values()) actualizados += await ctx.store.cambiarPisoElementosModelo(ctx.projectId, g.ids, g.torre, g.piso);
  return { actualizados };
}

/**
 * { cambios: [{ modelId, nombre, disciplina, version }] }: the discipline of some models (editors).
 * `version` is the one in force the person saw (0 without one): replacing a choice nobody saw is refused;
 * the replaced one stays inactive with its reason (nothing is deleted).
 */
export async function guardarDisciplinas(ctx: Ctx, body: unknown): Promise<{ guardados: number }> {
  await exigirEditor(ctx);
  const cambios = validarDisciplinas(body);
  if (typeof cambios === "string") throw new ServiceError(cambios, 400);
  const actuales = await ctx.store.listarModelos(ctx.projectId);
  // All or nothing on versions: check every model before saving any.
  for (const c of cambios) if ((actuales.find((m) => m.modelId === c.modelId)?.version ?? 0) !== c.version) throw new ConflictoVersion();
  const quien = quienDe(ctx);
  const t = ahoraDe(ctx);
  let guardados = 0;
  for (const c of cambios) {
    const actual = actuales.find((m) => m.modelId === c.modelId) ?? null;
    if (actual && actual.disciplina === c.disciplina && (actual.nombre === c.nombre || !c.nombre)) continue;
    const nuevo: ModeloDisciplina = { id: randomUUID(), projectId: ctx.projectId, modelId: c.modelId, nombre: c.nombre || actual?.nombre || "", disciplina: c.disciplina, activo: true, motivo: "", version: 1, creado: t, creadoPor: quien, actualizado: t, actualizadoPor: null };
    const motivo = !actual ? "" : actual.disciplina !== c.disciplina ? `Disciplina cambiada de ${NOMBRE_DISCIPLINA[actual.disciplina]} a ${NOMBRE_DISCIPLINA[c.disciplina]}` : "Nombre del archivo actualizado";
    try {
      await ctx.store.guardarModelo(nuevo, actual ? { id: actual.id, version: actual.version } : null, motivo);
    } catch (e) {
      if (e instanceof Repetido) throw new ConflictoVersion();
      throw e;
    }
    guardados++;
  }
  return { guardados };
}
