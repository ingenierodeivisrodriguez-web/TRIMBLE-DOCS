// The server side of the «Curva S» (Fase 1, 09-12-2026): reads the Presupuesto's baseline in force
// and its linked elements (GET only), and Inspección 360°'s validated states, and sends each element
// once. Kept apart from service.ts so the cuadro por foto and the curve evolve independently.
// Fase 3: it also sends what «Datos del modelo» read of each element, the models' disciplines, the
// towers' names and each partida's unit (to measure in quantity).

import type { LecturaPresupuesto } from "../lecturas/presupuesto";
import type { LineaBaseDatos } from "../presupuesto/types";
import { type CurvaSResponse, datosCurvaS, modelosCurva } from "./curvaS";
import { diaDe } from "./seguimiento";
import type { Ctx } from "./service";

/** A read that may fail before the SQL of its block is run: the curve goes on without it. */
const opcional = <T>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

/** The curve's data: every element of the baseline's partidas with its shares and states. Any member reads it; it writes nothing. */
export async function curvaS(ctx: Ctx): Promise<CurvaSResponse> {
  const p = ctx.projectId;
  const [capturas, elementosPunto, estados, datosModelo, guardados, torres] = await Promise.all([
    ctx.store.listarCapturas(p),
    ctx.store.elementosActivos(p),
    ctx.store.estadosValidados(p),
    opcional(ctx.store.elementosModelo(p)),
    opcional(ctx.store.listarModelos(p)),
    opcional(ctx.store.listarTorres(p)),
  ]);
  const hoy = diaDe((ctx.ahora ? ctx.ahora() : new Date()).toISOString());
  const vacia = (aviso: string): CurvaSResponse => ({ lineaBase: null, aviso, hoy, elementos: [], modelos: [], torres: [] });
  let base: { nombre: string; datos: LineaBaseDatos } | null = null;
  let elementosPresupuesto: Awaited<ReturnType<LecturaPresupuesto["elementosConPartida"]>> = [];
  let mediciones: Awaited<ReturnType<LecturaPresupuesto["mediciones"]>> = [];
  try {
    const lectura = ctx.deps.presupuesto?.();
    if (lectura) [base, elementosPresupuesto, mediciones] = await Promise.all([lectura.lineaBaseVigente(p), lectura.elementosConPartida(p), opcional(lectura.mediciones(p))]);
  } catch (err) {
    console.error("[inspeccion-360] curva S: no se pudo leer el Presupuesto", err);
    return vacia("No se pudo leer el Presupuesto de este proyecto: sin él no hay curva S. Intente de nuevo con ↻.");
  }
  if (!base) return vacia("El Presupuesto de este proyecto no tiene una línea base vigente: guárdela en Presupuesto → Programación para ver la curva S.");
  const d = base.datos;
  const lineaBase = { nombre: base.nombre, inicio: d.inicio, fin: d.fin, total: d.total, calendarioInicio: d.calendarioInicio, calendario: d.calendario };
  const elementos = datosCurvaS({ base: d, elementosPresupuesto, capturas, estados, elementosPunto, mediciones, datosModelo });
  const aviso = !elementosPresupuesto.length
    ? "Ningún elemento del modelo está vinculado a partidas del Presupuesto: vincúlelos para ver la curva S."
    : !elementos.length
      ? "Los elementos vinculados no están en partidas con costo de la línea base vigente (o no cumplen la ubicación de sus tareas)."
      : "";
  const nombres = new Map<string, string>();
  for (const x of datosModelo) if (x.modelo && !nombres.has(x.modelId)) nombres.set(x.modelId, x.modelo);
  return {
    lineaBase,
    aviso,
    hoy,
    elementos,
    modelos: modelosCurva(elementos.map((e) => e.modelId).filter(Boolean), guardados, nombres),
    torres: torres.filter((t) => t.nombre).map((t) => ({ torre: t.torre, nombre: t.nombre })),
  };
}
