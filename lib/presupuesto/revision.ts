// «Revisadas X de Y» (redesign, phase 7): a partida is reviewed when its
// analysis is complete and, if it measures model elements, the quantity from
// the model is the one it uses. The reasons are shown so the person can fix them.
import type { FilaPresupuesto, MetradoModelo } from "./calc";
import { fmt } from "./format";

export interface Revision {
  total: number;
  revisadas: number;
  /** Pending partidas and why, by item id. */
  pendientes: Map<string, string[]>;
}

const cant = (n: number) => fmt(n, 4).replace(/\.?0+$/, "");

/** Why a partida is not reviewed yet (empty: it is). */
export function motivosPartida(
  fila: FilaPresupuesto,
  modelo: { mide: boolean; metrado: MetradoModelo | null }
): string[] {
  const item = fila.item;
  if (item.tipo !== "partida") return [];
  const out: string[] = [];
  const lineas = fila.apu?.lineas ?? [];
  if (!item.componentes.length) out.push("El análisis no tiene insumos.");
  if (item.componentes.some((c) => c.cuadrilla !== null) && !(item.rendimiento > 0)) out.push("El rendimiento está en cero.");
  if (!(item.jornada > 0)) out.push("La jornada está en cero.");
  const sinPrecio: string[] = [];
  const sinCantidad: string[] = [];
  for (const l of lineas) {
    if (l.error) out.push(`${l.descripcion}: ${l.error}`);
    else if (!l.porcentaje && !(l.precio > 0)) sinPrecio.push(l.descripcion);
    else if (!l.porcentaje && !(l.cantidad > 0)) sinCantidad.push(l.descripcion);
  }
  if (sinPrecio.length) out.push(`Sin precio: ${sinPrecio.join(", ")}.`);
  if (sinCantidad.length) out.push(`Cantidad en cero: ${sinCantidad.join(", ")}.`);
  if (item.componentes.length && !out.length && !((fila.cu ?? 0) > 0)) out.push("El costo unitario da cero.");

  if (modelo.mide) {
    if (!modelo.metrado) out.push("Mide elementos del modelo, pero no tiene elementos vinculados.");
    else if (item.modo === "manual" && Math.abs(item.metrado - modelo.metrado.valor) > 0.005) {
      out.push(`El metrado escrito (${cant(item.metrado)}) no es el del modelo (${cant(modelo.metrado.valor)} ${item.unidad}).`);
    }
  }
  if (!((fila.metrado ?? 0) > 0)) out.push("El metrado está en cero.");
  return out;
}

/** Reviewed partidas of a subbudget. `mide`: partidas set to measure model elements; `modelo`: their quantity from the model. */
export function revisarSubpresupuesto(filas: FilaPresupuesto[], mide: Set<string>, modelo: Map<string, MetradoModelo>): Revision {
  const pendientes = new Map<string, string[]>();
  let total = 0;
  for (const f of filas) {
    if (f.item.tipo !== "partida") continue;
    total++;
    const motivos = motivosPartida(f, { mide: mide.has(f.item.id), metrado: modelo.get(f.item.id) ?? null });
    if (motivos.length) pendientes.set(f.item.id, motivos);
  }
  return { total, revisadas: total - pendientes.size, pendientes };
}

/** Only the pending partidas, with the chapters above them (to see where each one is). */
export function filasPendientes(filas: FilaPresupuesto[], pendientes: Map<string, string[]>): FilaPresupuesto[] {
  const out: FilaPresupuesto[] = [];
  const abiertos: FilaPresupuesto[] = [];
  const puestos = new Set<string>();
  for (const f of filas) {
    while (abiertos.length && abiertos[abiertos.length - 1].item.nivel >= f.item.nivel) abiertos.pop();
    if (f.item.tipo === "titulo") {
      abiertos.push(f);
      continue;
    }
    if (!pendientes.has(f.item.id)) continue;
    for (const t of abiertos) {
      if (puestos.has(t.item.id)) continue;
      puestos.add(t.item.id);
      out.push(t);
    }
    out.push(f);
  }
  return out;
}
