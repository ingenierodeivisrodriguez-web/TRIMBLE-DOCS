// The server side of the «Curva S» (Fase 1, 09-12-2026): reads the Presupuesto's baseline in force
// and its linked elements (GET only), and Inspección 360°'s validated states, and sends each element
// once. Kept apart from service.ts so the cuadro por foto and the curve evolve independently.

import type { LecturaPresupuesto } from "../lecturas/presupuesto";
import type { LineaBaseDatos } from "../presupuesto/types";
import { type CurvaSResponse, datosCurvaS } from "./curvaS";
import { diaDe } from "./seguimiento";
import type { Ctx } from "./service";

/** The curve's data: every element of the baseline's partidas with its shares and states. Any member reads it; it writes nothing. */
export async function curvaS(ctx: Ctx): Promise<CurvaSResponse> {
  const [capturas, elementosPunto, estados] = await Promise.all([
    ctx.store.listarCapturas(ctx.projectId),
    ctx.store.elementosActivos(ctx.projectId),
    ctx.store.estadosValidados(ctx.projectId),
  ]);
  const hoy = diaDe((ctx.ahora ? ctx.ahora() : new Date()).toISOString());
  let base: { nombre: string; datos: LineaBaseDatos } | null = null;
  let elementosPresupuesto: Awaited<ReturnType<LecturaPresupuesto["elementosConPartida"]>> = [];
  try {
    const lectura = ctx.deps.presupuesto?.();
    if (lectura) [base, elementosPresupuesto] = await Promise.all([lectura.lineaBaseVigente(ctx.projectId), lectura.elementosConPartida(ctx.projectId)]);
  } catch (err) {
    console.error("[inspeccion-360] curva S: no se pudo leer el Presupuesto", err);
    return { lineaBase: null, aviso: "No se pudo leer el Presupuesto de este proyecto: sin él no hay curva S. Intente de nuevo con ↻.", hoy, elementos: [] };
  }
  if (!base) return { lineaBase: null, aviso: "El Presupuesto de este proyecto no tiene una línea base vigente: guárdela en Presupuesto → Programación para ver la curva S.", hoy, elementos: [] };
  const d = base.datos;
  const lineaBase = { nombre: base.nombre, inicio: d.inicio, fin: d.fin, total: d.total, calendarioInicio: d.calendarioInicio, calendario: d.calendario };
  const elementos = datosCurvaS({ base: d, elementosPresupuesto, capturas, estados, elementosPunto });
  const aviso = !elementosPresupuesto.length
    ? "Ningún elemento del modelo está vinculado a partidas del Presupuesto: vincúlelos para ver la curva S."
    : !elementos.length
      ? "Los elementos vinculados no están en partidas con costo de la línea base vigente (o no cumplen la ubicación de sus tareas)."
      : "";
  return { lineaBase, aviso, hoy, elementos };
}
