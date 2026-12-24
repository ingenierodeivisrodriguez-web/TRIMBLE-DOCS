// Change history of the budget (redesign, phase 5): what each save changed in
// each partida (its analysis, quantity, specification) and in the budget's
// prices, written as lines a person reads. The history is append-only.
import { fmt } from "./format";
import { formulaLinea, mismasMedidas, nombreLinea, parcialLinea } from "./metradoManual";
import type { Componente, InsumoPresupuesto, ItemPartida, PresupuestoDoc, Subpartida } from "./types";

export type AccionHistorial = "creo" | "modifico" | "elimino" | "vinculo" | "desvinculo" | "precio";

/** One entry: something that happened to a partida (itemId) or to a price (insumoId). */
export interface EntradaHistorial {
  itemId: string | null;
  insumoId: string | null;
  accion: AccionHistorial;
  /** The partida or resource as it was named then ("2.1 CONCRETO 3000 PSI"). */
  descripcion: string;
  /** What changed, one line each. */
  detalle: string[];
}

/** An entry as it is stored and read back. */
export interface RegistroHistorial extends EntradaHistorial {
  id: number;
  motivo: string | null;
  version: number | null;
  creadoAt: string;
  creadoPor: string | null;
}

export const MAX_LINEAS_HISTORIAL = 20;
export const MAX_TEXTO_HISTORIAL = 300;
export const MAX_MOTIVO = 300;

const cant = (n: number) => fmt(n, 4).replace(/\.?0+$/, "");

function corto(t: string, max = 120): string {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

interface Ubicada {
  item: ItemPartida;
  sp: string;
}

function partidas(doc: PresupuestoDoc | null): Map<string, Ubicada> {
  const out = new Map<string, Ubicada>();
  for (const sp of doc?.subpresupuestos ?? []) for (const i of sp.items) if (i.tipo === "partida") out.set(i.id, { item: i, sp: sp.nombre });
  return out;
}

function nombreComponente(c: Componente, doc: PresupuestoDoc): string {
  if (c.tipo === "insumo") return doc.insumos[c.id]?.descripcion || "insumo";
  return (doc.subpartidas as Record<string, Subpartida>)[c.id]?.descripcion || "subpartida";
}

/** Lines that describe how the analysis's resources changed (added, removed, crew or quantity). */
function cambiosComponentes(antes: ItemPartida, despues: ItemPartida, docAntes: PresupuestoDoc, docDespues: PresupuestoDoc): string[] {
  const clave = (c: Componente) => `${c.tipo}:${c.id}`;
  const a = new Map(antes.componentes.map((c) => [clave(c), c]));
  const d = new Map(despues.componentes.map((c) => [clave(c), c]));
  const out: string[] = [];
  for (const [k, c] of d) {
    const previo = a.get(k);
    const nombre = nombreComponente(c, docDespues);
    if (!previo) {
      out.push(`Agregó ${nombre}${c.cuadrilla !== null ? ` (cuadrilla ${cant(c.cuadrilla)})` : ` (cantidad ${cant(c.cantidad)})`}.`);
      continue;
    }
    if ((previo.cuadrilla ?? null) !== (c.cuadrilla ?? null)) {
      out.push(`Cuadrilla de ${nombre}: ${previo.cuadrilla === null ? "—" : cant(previo.cuadrilla)} → ${c.cuadrilla === null ? "—" : cant(c.cuadrilla)}.`);
    } else if (c.cuadrilla === null && previo.cantidad !== c.cantidad) {
      out.push(`Cantidad de ${nombre}: ${cant(previo.cantidad)} → ${cant(c.cantidad)}.`);
    }
  }
  for (const [k, c] of a) if (!d.has(k)) out.push(`Quitó ${nombreComponente(c, docAntes)}.`);
  return out;
}

/** What changed in one partida between two saves. */
function cambiosPartida(antes: ItemPartida, despues: ItemPartida, docAntes: PresupuestoDoc, docDespues: PresupuestoDoc): string[] {
  const out: string[] = [];
  if (antes.descripcion !== despues.descripcion) out.push(`Descripción: «${corto(antes.descripcion, 80)}» → «${corto(despues.descripcion, 80)}».`);
  if (antes.unidad !== despues.unidad) out.push(`Unidad: ${antes.unidad || "—"} → ${despues.unidad || "—"}.`);
  const modoA = antes.modo ?? null;
  const modoD = despues.modo ?? null;
  if (modoA !== modoD) out.push(`Origen del metrado: ${modoD === "manual" ? "escrito a mano" : "del modelo"}.`);
  // A partida measured from the model ("3d") doesn't use its typed quantity: that one isn't recorded.
  if (modoD !== "3d" && antes.metrado !== despues.metrado) {
    out.push(`${modoD === "manual" ? "Metrado" : "Metrado escrito"}: ${cant(antes.metrado)} → ${cant(despues.metrado)} ${despues.unidad}.`);
  }
  if (antes.rendimiento !== despues.rendimiento) out.push(`Rendimiento: ${cant(antes.rendimiento)} → ${cant(despues.rendimiento)} ${despues.unidad}/día.`);
  if (antes.jornada !== despues.jornada) out.push(`Jornada: ${cant(antes.jornada)} → ${cant(despues.jornada)} h.`);
  out.push(...cambiosComponentes(antes, despues, docAntes, docDespues));
  out.push(...cambiosLineas(antes, despues));
  const ea = antes.edt;
  const ed = despues.edt;
  if ((ea?.descripcion ?? "") !== (ed?.descripcion ?? "")) out.push("Cambió la descripción del trabajo.");
  if ((ea?.criterios ?? "") !== (ed?.criterios ?? "")) out.push("Cambió los criterios de aceptación.");
  if ((ea?.responsable ?? "") !== (ed?.responsable ?? "")) out.push(`Responsable: ${ea?.responsable || "—"} → ${ed?.responsable || "—"}.`);
  return out;
}

/** The manual metrado lines added, changed or removed. */
function cambiosLineas(antes: ItemPartida, despues: ItemPartida): string[] {
  const previas = new Map((antes.lineasMetrado ?? []).map((l) => [l.id, l]));
  const ahora = new Set((despues.lineasMetrado ?? []).map((l) => l.id));
  const und = despues.unidad;
  const out: string[] = [];
  for (const l of despues.lineasMetrado ?? []) {
    const p = previas.get(l.id);
    if (!p) {
      out.push(`Metrado manual: agregó ${nombreLinea(l)}, ${formulaLinea(l)} = ${cant(parcialLinea(l))} ${und}.`);
      continue;
    }
    const medidas = !mismasMedidas(p, l);
    if (!medidas && p.descripcion === l.descripcion && p.ubicacion === l.ubicacion) continue;
    const a = parcialLinea(p);
    const d = parcialLinea(l);
    out.push(`Metrado manual: cambió ${nombreLinea(l)}${medidas ? `, ${formulaLinea(l)}` : ""}${a !== d ? `: ${cant(a)} → ${cant(d)} ${und}` : ""}.`);
  }
  for (const p of antes.lineasMetrado ?? []) {
    if (!ahora.has(p.id)) out.push(`Metrado manual: quitó ${nombreLinea(p)}, ${cant(parcialLinea(p))} ${und}.`);
  }
  return out;
}

function recortar(lineas: string[]): string[] {
  const l = lineas.map((x) => corto(x, MAX_TEXTO_HISTORIAL));
  if (l.length <= MAX_LINEAS_HISTORIAL) return l;
  return [...l.slice(0, MAX_LINEAS_HISTORIAL - 1), `… y ${l.length - MAX_LINEAS_HISTORIAL + 1} cambio(s) más.`];
}

const nombrePartida = (p: ItemPartida) => corto(`${p.codigo ? `${p.codigo} ` : ""}${p.descripcion}`, MAX_TEXTO_HISTORIAL);

/**
 * The entries one save adds: partidas created, changed or deleted, and prices
 * changed. `antes` is null for the first save (nothing is recorded for it:
 * there is nothing to compare with).
 */
export function cambiosDocumento(antes: PresupuestoDoc | null, despues: PresupuestoDoc): EntradaHistorial[] {
  if (!antes) return [];
  const out: EntradaHistorial[] = [];
  const pa = partidas(antes);
  const pd = partidas(despues);
  for (const [id, { item, sp }] of pd) {
    const previa = pa.get(id);
    if (!previa) {
      out.push({ itemId: id, insumoId: null, accion: "creo", descripcion: nombrePartida(item), detalle: [`Creó la partida en «${corto(sp, 80)}»: ${cant(item.metrado)} ${item.unidad}.`] });
      continue;
    }
    const lineas = cambiosPartida(previa.item, item, antes, despues);
    if (lineas.length) out.push({ itemId: id, insumoId: null, accion: "modifico", descripcion: nombrePartida(item), detalle: recortar(lineas) });
  }
  for (const [id, { item, sp }] of pa) {
    if (!pd.has(id)) out.push({ itemId: id, insumoId: null, accion: "elimino", descripcion: nombrePartida(item), detalle: [`Eliminó la partida de «${corto(sp, 80)}».`] });
  }
  for (const [id, ins] of Object.entries(despues.insumos) as [string, InsumoPresupuesto][]) {
    const previo = antes.insumos[id];
    if (previo && previo.precio !== ins.precio) {
      out.push({ itemId: null, insumoId: id, accion: "precio", descripcion: corto(ins.descripcion, MAX_TEXTO_HISTORIAL), detalle: [`Precio de ${corto(ins.descripcion, 80)}: ${fmt(previo.precio)} → ${fmt(ins.precio)} por ${ins.unidad}.`] });
    }
  }
  return out;
}

/** The entry for model elements linked to or unlinked from a partida. */
export function cambioElementos(itemId: string, descripcion: string, vinculados: number, quitados: number): EntradaHistorial[] {
  const out: EntradaHistorial[] = [];
  if (vinculados) out.push({ itemId, insumoId: null, accion: "vinculo", descripcion, detalle: [`Vinculó o volvió a medir ${vinculados} elemento(s) del modelo.`] });
  if (quitados) out.push({ itemId, insumoId: null, accion: "desvinculo", descripcion, detalle: [`Quitó ${quitados} elemento(s) del modelo.`] });
  return out;
}

/** The ids of the resources a partida uses directly (to show their price changes in its history). */
export function insumosDePartida(p: Pick<ItemPartida, "componentes">): string[] {
  return [...new Set(p.componentes.filter((c) => c.tipo === "insumo").map((c) => c.id))];
}

/** A short reason typed when saving: trimmed, or null. */
export function motivoLimpio(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX_MOTIVO) : null;
}
