import { redondear, type MetradoModelo } from "./calc";
import { fmtCantidad } from "./format";
import type { ItemPartida, LineaMetrado, PresupuestoDoc } from "./types";

/**
 * The manual metrado of a partida: lines for what the model doesn't have (or to correct it),
 * each N.º de veces × largo × ancho × alto or a quantity written directly, added to what the
 * partida's model elements add up to. The same rule for the budget screen and for the other
 * extensions that read the budget (Compras, Control de Obra), so the metrado is one number.
 */

type Medidas = Pick<LineaMetrado, "veces" | "largo" | "ancho" | "alto" | "cantidad">;

/** A line's quantity: the times (1 when empty) by the quantity written or by its dimensions, 4 decimals. */
export function parcialLinea(l: Medidas): number {
  const veces = l.veces ?? 1;
  if (l.cantidad !== null) return redondear(veces * l.cantidad, 4);
  const dims = [l.largo, l.ancho, l.alto].filter((x): x is number => x !== null);
  if (!dims.length) return 0;
  return redondear(dims.reduce((p, x) => p * x, veces), 4);
}

/** The times as written: "2", "0.5", "-1". */
const vecesTexto = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : fmtCantidad(n));

/** How a line is computed, as the memoria shows it: "2 × 4.00 × 3.00 × 0.15" (times of 1 left out). */
export function formulaLinea(l: Medidas): string {
  const partes: string[] = [];
  if (l.veces !== null && l.veces !== 1) partes.push(vecesTexto(l.veces));
  if (l.cantidad !== null) partes.push(fmtCantidad(l.cantidad));
  else for (const d of [l.largo, l.ancho, l.alto]) if (d !== null) partes.push(fmtCantidad(d));
  return partes.join(" × ") || "—";
}

/** Whether a partida's manual lines count: not while its quantity is typed by hand. */
export const cuentanLineas = (item: Pick<ItemPartida, "modo">) => item.modo !== "manual";

/** What some manual lines add up to (null: there are none). */
export function sumaLineas(lineas: readonly Medidas[] | undefined): number | null {
  if (!lineas?.length) return null;
  return redondear(
    lineas.reduce((s, l) => s + parcialLinea(l), 0),
    4
  );
}

/**
 * A partida's quantity when it isn't typed: what its model elements add up to plus its manual
 * lines. Null when it is typed by hand ("manual"), or when it has neither (its typed metrado
 * counts, as before).
 */
export function metradoConsolidado(item: Pick<ItemPartida, "modo" | "lineasMetrado">, modelo: MetradoModelo | null): MetradoModelo | null {
  if (!cuentanLineas(item)) return null;
  const manual = sumaLineas(item.lineasMetrado);
  if (manual === null) return modelo;
  return {
    valor: redondear((modelo?.valor ?? 0) + manual, 4),
    elementos: modelo?.elementos ?? 0,
    campoLabel: modelo?.campoLabel ?? "",
    manual,
    lineas: item.lineasMetrado?.length ?? 0,
  };
}

/** Every partida's quantity from its model elements and its manual lines (the typed ones left out). */
export function metradosConsolidados(doc: PresupuestoDoc | null | undefined, modelo: ReadonlyMap<string, MetradoModelo>): Map<string, MetradoModelo> {
  const out = new Map<string, MetradoModelo>();
  for (const sp of doc?.subpresupuestos ?? []) {
    for (const i of sp.items) {
      if (i.tipo !== "partida") continue;
      const m = metradoConsolidado(i, modelo.get(i.id) ?? null);
      if (m) out.set(i.id, m);
    }
  }
  return out;
}

/** A line's name in lists and in the history: «Losa de escalera» (Eje 3-4). */
export function nombreLinea(l: Pick<LineaMetrado, "descripcion" | "ubicacion">, max = 80): string {
  const corto = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
  return `«${corto(l.descripcion, max)}»${l.ubicacion ? ` (${corto(l.ubicacion, 40)})` : ""}`;
}

/** Whether two lines measure the same (their text aside). */
export const mismasMedidas = (a: Medidas, b: Medidas) =>
  a.veces === b.veces && a.largo === b.largo && a.ancho === b.ancho && a.alto === b.alto && a.cantidad === b.cantidad;
