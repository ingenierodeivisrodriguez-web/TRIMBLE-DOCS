// Programación's 3D panel (redesign, phase 5): which elements an activity has, coloured by the state
// Inspección 360° validated for them, and which 360° points see them. Pure rules: only to look at,
// nothing here is saved.
import type { Estado } from "../inspeccion-360/estados";
import { estadoAlDia, pctDeEstado, type ValidacionFoto } from "../inspeccion-360/seguimiento";
import { elementosDeTarea, porPartidaDe, type ElementoPropio } from "./avance";
import type { ElementoVinculado, TareaBase } from "./types";

/** How an element of the activity is painted. */
export type ColorActividad = "ejecutado" | "en_ejecucion" | "no_iniciado" | "sin_validar";

export const COLOR_ACTIVIDAD: Record<ColorActividad, { texto: string; ayuda: string; rgba: { r: number; g: number; b: number; a: number } }> = {
  ejecutado: { texto: "Ejecutado", ayuda: "Validado como ejecutado desde una foto validada.", rgba: { r: 30, g: 138, b: 68, a: 255 } },
  en_ejecucion: { texto: "En ejecución", ayuda: "Validado como en ejecución desde una foto validada.", rgba: { r: 228, g: 147, b: 37, a: 255 } },
  no_iniciado: { texto: "Sin iniciar", ayuda: "Validado como no iniciado desde una foto validada.", rgba: { r: 245, g: 247, b: 250, a: 255 } },
  sin_validar: {
    texto: "Sin estado validado",
    ayuda: "Ninguna foto validada le dio un estado (o quedó pendiente de revisión, posible no conformidad o no verificable).",
    rgba: { r: 120, g: 170, b: 210, a: 150 },
  },
};

/** A state validated for an element (the latest from a validated photo up to the day). */
export interface Estado360 {
  guid: string;
  modelId: string;
  estado: Estado;
  porcentaje: number | null;
}

/** A 360° point and the elements it sees. */
export interface Punto360 {
  id: string;
  codigo: string;
  modelId: string;
  x: number;
  y: number;
  z: number;
  guids: string[];
}

/** What the server sends for the panel: the validated states of today and the points. */
export interface Estados360Response {
  fecha: string;
  estados: Estado360[];
  puntos: Punto360[];
  /** Why there's nothing validated, when so. */
  aviso: string;
}

/** Each element's latest validated state at the day, only from photos the inspector validated. */
export function estadosAlDia(validaciones: ValidacionFoto[], fechaCaptura: Map<string, number>, dia: string): Estado360[] {
  const porGuid = new Map<string, ValidacionFoto[]>();
  for (const v of validaciones) {
    if (!v.capturaId || !fechaCaptura.has(v.capturaId)) continue;
    porGuid.set(v.guid, [...(porGuid.get(v.guid) ?? []), v]);
  }
  const out: Estado360[] = [];
  for (const [guid, vs] of porGuid) {
    const v = estadoAlDia(vs, fechaCaptura, dia);
    if (v) out.push({ guid, modelId: v.modelId, estado: v.estado, porcentaje: v.porcentaje ?? null });
  }
  return out.sort((a, b) => (a.guid < b.guid ? -1 : 1));
}

export function colorDe(e: Estado360 | undefined): ColorActividad {
  if (e?.estado === "ejecutado_visualmente") return "ejecutado";
  if (e?.estado === "en_ejecucion") return "en_ejecucion";
  if (e?.estado === "no_iniciado") return "no_iniciado";
  return "sin_validar";
}

export interface VistaActividad {
  /** The activity's elements (in its place), by colour. */
  grupos: Record<ColorActividad, { ifcGuid: string; modelId: string }[]>;
  total: number;
  /** % built of the elements with a validated state, weighted like the cut (quantity, else one each); null: none. */
  pct: number | null;
  /** Elements with a state that says how much is built. */
  medidos: number;
  /** The points that see at least one of them, with how many. */
  puntos: (Punto360 & { ven: number })[];
}

/**
 * The elements of an activity — those linked to it by IFCGUID plus those of its partidas in its
 * place (see elementosDeTarea) — painted by their validated state, with the 360° points that see them.
 */
export function vistaActividad(
  tarea: Pick<TareaBase, "id" | "tipo" | "costo" | "asignaciones" | "ubicacion">,
  elementos: ElementoVinculado[],
  estados: Estado360[],
  puntos: Punto360[],
  pesoEnEjecucion = 50,
  propios: readonly ElementoPropio[] = [],
): VistaActividad {
  const grupos: VistaActividad["grupos"] = { ejecutado: [], en_ejecucion: [], no_iniciado: [], sin_validar: [] };
  const estadoDe = new Map(estados.map((e) => [e.guid, e]));
  const { partidas, sueltos } = elementosDeTarea(tarea, porPartidaDe(elementos), propios);
  const vistos = new Set<string>();
  let peso = 0;
  let ganado = 0;
  let medidos = 0;
  // Each partida weighs by its cost in the activity (m² and ML can't be added); inside it, each
  // element by its quantity — the same rule as the Gantt's traffic light. Elements linked only to
  // the activity have no cost: one each while the activity has no partida element, else nothing.
  const mios: { ifcGuid: string; modelId: string; w: number }[] = [];
  for (const { costo, elementos: els } of partidas) {
    const porCantidad = els.some((e) => (e.cantidad ?? 0) > 0);
    const w = (e: ElementoVinculado) => (porCantidad ? Math.max(e.cantidad ?? 0, 0) : 1);
    const total = els.reduce((s, e) => s + w(e), 0);
    for (const e of els) mios.push({ ifcGuid: e.ifcGuid, modelId: e.modelId, w: total > 0 ? ((costo > 0 ? costo : 1) * w(e)) / total : 0 });
  }
  const sinPartidas = mios.length === 0;
  for (const e of sueltos) mios.push({ ...e, w: sinPartidas ? 1 : 0 });
  for (const e of mios) {
    if (vistos.has(e.ifcGuid)) continue;
    vistos.add(e.ifcGuid);
    const est = estadoDe.get(e.ifcGuid);
    grupos[colorDe(est)].push({ ifcGuid: e.ifcGuid, modelId: e.modelId });
    const p = pctDeEstado(est?.estado, pesoEnEjecucion, est?.porcentaje);
    if (p === null) continue;
    medidos++;
    peso += e.w;
    ganado += (e.w * p) / 100;
  }
  const lista = puntos
    .map((p) => ({ ...p, ven: p.guids.filter((g) => vistos.has(g)).length }))
    .filter((p) => p.ven > 0)
    .sort((a, b) => b.ven - a.ven || (a.codigo < b.codigo ? -1 : 1));
  return {
    grupos,
    total: vistos.size,
    pct: medidos && peso > 0 ? Math.round(Math.min((ganado / peso) * 100, 100) * 100) / 100 : medidos ? 0 : null,
    medidos,
    puntos: lista,
  };
}

// ---------------------------------------------------------------- phase 6: photos and the synced card

/** A ready 360° photo of a point that sees the activity. */
export interface Captura360 {
  id: string;
  puntoId: string;
  /** ISO instant it was taken. */
  tomadaEn: string;
  inspector: string;
  /** When an inspector validated it (null: not yet). */
  validadaEn: string | null;
  validadaPor: string;
  /** Small JPEG as a data URI ("" when there's none). */
  miniatura: string;
}

export interface Capturas360Response {
  capturas: Captura360[];
  aviso: string;
}

/** The newest validated photo (null: none validated). */
export function ultimaValidada(capturas: Captura360[]): Captura360 | null {
  let mejor: Captura360 | null = null;
  for (const c of capturas) if (c.validadaEn && (!mejor || c.tomadaEn > mejor.tomadaEn)) mejor = c;
  return mejor;
}

/**
 * Working days the activity goes ahead (+) or behind (−) its schedule today: the % validated against
 * the share of its duration that should be done by the end of today. null: nothing validated.
 */
export function adelantoDias(t: { es: number; ef: number }, pct: number | null, horaFinHoy: number, jornada: number): number | null {
  if (pct === null || !(jornada > 0)) return null;
  const dur = Math.max(t.ef - t.es, 0);
  const plan = Math.min(Math.max(horaFinHoy - t.es, 0), dur);
  return Math.round(((((pct / 100) * dur - plan) / jornada) * 10)) / 10;
}

/** The quantity validated (built, or its % in progress) and the total, when the elements carry quantities. */
export function metradoValidado(
  tarea: Pick<TareaBase, "id" | "tipo" | "asignaciones" | "ubicacion">,
  elementos: ElementoVinculado[],
  estados: Estado360[],
  pesoEnEjecucion = 50,
  propios: readonly ElementoPropio[] = [],
): { validado: number; total: number } | null {
  const estadoDe = new Map(estados.map((e) => [e.guid, e]));
  const vistos = new Set<string>();
  let total = 0;
  let validado = 0;
  // Only elements of its partidas carry a quantity (those linked only to the activity have none).
  for (const e of elementosDeTarea({ ...tarea, costo: 0 }, porPartidaDe(elementos), propios).partidas.flatMap((p) => p.elementos)) {
    if (vistos.has(e.ifcGuid)) continue;
    vistos.add(e.ifcGuid);
    const q = Math.max(e.cantidad ?? 0, 0);
    total += q;
    const est = estadoDe.get(e.ifcGuid);
    const p = pctDeEstado(est?.estado, pesoEnEjecucion, est?.porcentaje) ?? 0;
    validado += (q * p) / 100;
  }
  if (!(total > 0)) return null;
  const r = (x: number) => Math.round(x * 100) / 100;
  return { validado: r(validado), total: r(total) };
}
