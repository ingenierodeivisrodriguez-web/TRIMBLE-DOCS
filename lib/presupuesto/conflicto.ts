// Save conflict (redesign, phase 6): when someone else saved the budget while
// this person was editing, compare the version both started from (base), the
// one stored now (suya) and the one on screen (mia), partida by partida, so the
// person sees what the other one changed before deciding.
import { calcularApu, redondear } from "./calc";
import { resolverPresupuesto } from "./doc";
import { fmt } from "./format";
import { sumaLineas } from "./metradoManual";
import { numerar } from "./tree";
import type { ItemPartida, PresupuestoDoc } from "./types";

/** One field of a partida the other person changed: the three values, as text. */
export interface CampoConflicto {
  campo: string;
  base: string;
  suya: string;
  mia: string;
  /** This person also changed it, to something else. */
  choque: boolean;
}

export interface PartidaConflicto {
  itemId: string;
  /** "2.1 SUMINISTRO DE CONCRETO" as the other person's version numbers it. */
  nombre: string;
  subpresupuesto: string;
  tipo: "cambiada" | "creada" | "eliminada";
  campos: CampoConflicto[];
  /** This person changed (or deleted) the same partida. */
  choque: boolean;
}

export interface PrecioConflicto {
  insumoId: string;
  descripcion: string;
  base: string;
  suya: string;
  mia: string;
  choque: boolean;
}

export interface Conflicto {
  partidas: PartidaConflicto[];
  precios: PrecioConflicto[];
  /** Other things the other person changed (chapters, footer, general expenses...). */
  otros: string[];
  /** How many of the other person's changes this person also changed differently. */
  choques: number;
}

interface Ubicada {
  item: ItemPartida;
  sp: string;
  numero: string;
}

function partidas(doc: PresupuestoDoc): Map<string, Ubicada> {
  const out = new Map<string, Ubicada>();
  for (const sp of doc.subpresupuestos) {
    const numeros = numerar(sp.items);
    sp.items.forEach((i, k) => {
      if (i.tipo === "partida") out.set(i.id, { item: i, sp: sp.nombre, numero: numeros[k] });
    });
  }
  return out;
}

const cant = (n: number) => fmt(n, 4).replace(/\.?0+$/, "");

/** The fields compared, each as the text the person reads. */
function campos(p: ItemPartida | undefined, doc: PresupuestoDoc): Record<string, string> {
  if (!p) return {};
  const cu = redondear(calcularApu(p, resolverPresupuesto(doc)).cu, 2);
  return {
    Descripción: p.descripcion,
    Unidad: p.unidad,
    Metrado: p.modo === "3d" ? "del modelo" : `${cant(p.metrado)} ${p.unidad}`,
    "Metrado manual": p.lineasMetrado?.length ? `${p.lineasMetrado.length} línea(s) · ${cant(sumaLineas(p.lineasMetrado) ?? 0)} ${p.unidad}` : "—",
    Rendimiento: `${cant(p.rendimiento)} ${p.unidad}/día`,
    Jornada: `${cant(p.jornada)} h`,
    // The analysis is compared by its resources; its unit cost is what the person reads.
    "Análisis (CU)": `${fmt(cu)} · ${p.componentes.length} insumo(s)`,
    Especificación: [p.edt?.descripcion, p.edt?.criterios, p.edt?.responsable].filter(Boolean).join(" · ") || "—",
  };
}

/** A key that changes when the analysis's resources change (the CU text also moves with prices). */
const firmaApu = (p: ItemPartida | undefined) => (p ? JSON.stringify(p.componentes.map((c) => [c.tipo, c.id, c.cuadrilla, c.cantidad])) : "");

function camposDistintos(base: ItemPartida | undefined, suya: ItemPartida | undefined, mia: ItemPartida | undefined, docs: { base: PresupuestoDoc; suya: PresupuestoDoc; mia: PresupuestoDoc }): CampoConflicto[] {
  const b = campos(base, docs.base);
  const s = campos(suya, docs.suya);
  const m = campos(mia, docs.mia);
  const out: CampoConflicto[] = [];
  for (const campo of Object.keys(s)) {
    // The CU moves with prices too: the analysis counts as changed only when its resources did.
    const cambioSuyo = campo === "Análisis (CU)" ? firmaApu(base) !== firmaApu(suya) : b[campo] !== s[campo];
    if (!cambioSuyo) continue;
    const cambioMio = campo === "Análisis (CU)" ? firmaApu(base) !== firmaApu(mia) : b[campo] !== m[campo];
    const valorMio = m[campo] ?? "(eliminada)";
    out.push({ campo, base: b[campo] ?? "—", suya: s[campo], mia: valorMio, choque: cambioMio && valorMio !== s[campo] });
  }
  return out;
}

/** What the other person changed since `base`, with what this person has for the same things. */
export function compararConflicto(base: PresupuestoDoc, mia: PresupuestoDoc, suya: PresupuestoDoc): Conflicto {
  const pb = partidas(base);
  const pm = partidas(mia);
  const ps = partidas(suya);
  const docs = { base, suya, mia };
  const out: PartidaConflicto[] = [];

  for (const [id, s] of ps) {
    const b = pb.get(id);
    const m = pm.get(id);
    const nombre = `${s.numero} ${s.item.descripcion}`;
    if (!b) {
      out.push({ itemId: id, nombre, subpresupuesto: s.sp, tipo: "creada", campos: [], choque: false });
      continue;
    }
    const c = camposDistintos(b.item, s.item, m?.item, docs);
    if (c.length) out.push({ itemId: id, nombre, subpresupuesto: s.sp, tipo: "cambiada", campos: c, choque: !m || c.some((x) => x.choque) });
  }
  for (const [id, b] of pb) {
    if (ps.has(id)) continue;
    const m = pm.get(id);
    // Deleting a partida this person changed loses those changes: that is a clash.
    const cambiadaPorMi = !!m && camposDistintos(b.item, m.item, m.item, { base, suya: mia, mia }).length > 0;
    out.push({ itemId: id, nombre: `${b.numero} ${b.item.descripcion}`, subpresupuesto: b.sp, tipo: "eliminada", campos: [], choque: cambiadaPorMi });
  }

  const precios: PrecioConflicto[] = [];
  for (const [id, s] of Object.entries(suya.insumos)) {
    const b = base.insumos[id];
    if (!b || b.precio === s.precio) continue;
    const m = mia.insumos[id];
    const miPrecio = m ? m.precio : null;
    precios.push({
      insumoId: id,
      descripcion: s.descripcion,
      base: fmt(b.precio),
      suya: fmt(s.precio),
      mia: miPrecio === null ? "—" : fmt(miPrecio),
      choque: miPrecio !== null && miPrecio !== b.precio && miPrecio !== s.precio,
    });
  }

  const otros: string[] = [];
  const estructura = (d: PresupuestoDoc) => JSON.stringify(d.subpresupuestos.map((sp) => [sp.id, sp.nombre]));
  if (estructura(base) !== estructura(suya)) otros.push("Subpresupuestos (agregó, quitó o renombró alguno).");
  const titulos = (d: PresupuestoDoc) => JSON.stringify(d.subpresupuestos.map((sp) => sp.items.filter((i) => i.tipo === "titulo").map((i) => [i.id, i.descripcion, i.nivel])));
  if (titulos(base) !== titulos(suya)) otros.push("Capítulos (agregó, quitó o renombró alguno).");
  const orden = (d: PresupuestoDoc) => JSON.stringify(d.subpresupuestos.map((sp) => sp.items.map((i) => [i.id, i.nivel])));
  if (orden(base) !== orden(suya) && titulos(base) === titulos(suya) && out.every((p) => p.tipo === "cambiada")) otros.push("El orden de las filas.");
  const pie = (d: PresupuestoDoc) => JSON.stringify(d.subpresupuestos.map((sp) => sp.pie));
  if (pie(base) !== pie(suya)) otros.push("El pie del presupuesto (utilidad, impuestos…).");
  if (JSON.stringify(base.gastos) !== JSON.stringify(suya.gastos)) otros.push("Los gastos generales.");

  out.sort((a, b) => Number(b.choque) - Number(a.choque));
  const choques = out.filter((p) => p.choque).length + precios.filter((p) => p.choque).length;
  return { partidas: out, precios, otros, choques };
}

/** Nothing the other person changed shows up (e.g. they saved without changes). */
export function conflictoVacio(c: Conflicto): boolean {
  return !c.partidas.length && !c.precios.length && !c.otros.length;
}
