// «Curva S» of Seguimiento de obra (Fase 1, owner's OK of 09-12-2026): the earned value of the whole
// project over time, against the Presupuesto's baseline in force. Read only.
//
// - The elements measured: every model element linked to a partida with a planned cost in the
//   baseline (in a 360° point or not). Its planned cost and its shares of the baseline tasks come
//   from `aportesPorElemento`, the same split the cuadro por foto uses.
// - Planned value at a date: each share × the fraction its task planned to have done by then.
// - Earned value at a date: each element's planned cost × the % its state in force at the end of
//   that day says (`pctDeEstado`; the state of a photo counts from the photo's date). An element
//   without a state that says how much is built counts 0, and the coverage tells how much of the
//   budget is in 360° points (owner's decision 4).
// - The server sends, once, each element's shares and state changes; the browser adds up the
//   elements chosen (period, cut date and weight change nothing on the server).
// - Fase 3 (owner's OK of 09-12-2026): each element also carries what «Datos del modelo» read of it
//   (category, type, tower and floor) and, when its partida measures it, its quantity in each share,
//   so the browser can choose what to measure, group it and measure it in m³, m² or und.

import { redondear } from "../presupuesto/calc";
import { diasEntre, fechaCorta, MESES_CORTOS, sumarDias } from "../presupuesto/calendario";
import type { Tabla } from "../presupuesto/excel";
import { fraccionPlaneada, Medidor, type Planeable } from "../presupuesto/avance";
import { periodos, type Periodo } from "../presupuesto/programacion";
import type { CalendarioLaboral, LineaBaseDatos } from "../presupuesto/types";
import type { Calendario } from "../presupuesto/calendario";
import { type Disciplina, sugerirDisciplina } from "./datosModelo";
import type { Estado } from "./estados";
import { type Familia, familiaDe } from "./familias";
import { aportesPorElemento, type ElementoPartida, pctDeEstado } from "./seguimiento";
import type { Captura, ElementoPunto, EstadoValidado, RefElemento } from "./types";

const EPS = 1e-9;
const r2 = (x: number) => redondear(x, 2);

export type Periodicidad = "semana" | "quincena" | "mes";
export const PERIODICIDADES: [Periodicidad, string][] = [
  ["semana", "Semana"],
  ["quincena", "Quincena"],
  ["mes", "Mes"],
];

/**
 * An element's share of one baseline task: [planned cost, start, end] (working hours of the baseline
 * calendar), and, when its partida measures the element, the quantity in that share and its unit.
 */
export type AporteCurva = [costo: number, es: number, ef: number, cantidad?: number, unidad?: string];
/** A validated state: [instant it counts from (ms), state, % typed for «En ejecución» or null]. */
export type CambioCurva = [cuando: number, estado: Estado, porcentaje: number | null];

/** What the curve needs of a model element. */
export interface ElementoCurva {
  modelId: string;
  guid: string;
  /** Its shares of the baseline tasks (they add up to its planned cost). */
  aportes: AporteCurva[];
  /** Its validated states, in the order they count (the last one by a date is the one in force). */
  cambios: CambioCurva[];
  /** In an active 360° point today. */
  enPunto: boolean;
  /** Its name in the model ("" when not known). */
  nombre: string;
  /** Its category (the family of its IFC class and name); "" while it has not been read from the model. */
  categoria: Familia | "";
  /** Its type in the model (the family in Revit terms; "" when not known). */
  tipo: string;
  /** «Datos del modelo» read it (tower and floor are known; floor "": without floor). */
  leido: boolean;
  torre: string;
  piso: string;
}

/** A model of the curve's elements: its name and discipline (saved in ⚙, or suggested by its file name). */
export interface ModeloCurva {
  modelId: string;
  nombre: string;
  disciplina: Disciplina | null;
  /** The discipline comes from the file's name: nobody saved it yet. */
  sugerida: boolean;
}

/** The baseline, without its tasks: the curve needs its dates, total and calendar. */
export interface LineaBaseCurva {
  nombre: string;
  inicio: string;
  fin: string;
  /** Planned cost of the whole baseline (BAC), with partidas that have no model elements. */
  total: number;
  calendarioInicio: string;
  calendario: CalendarioLaboral;
}

export interface CurvaSResponse {
  lineaBase: LineaBaseCurva | null;
  /** Why there is no curve, or what it leaves out ("" when nothing to say). */
  aviso: string;
  /** Today in Bogotá (the default cut date). */
  hoy: string;
  elementos: ElementoCurva[];
  /** The models of the elements (fase 3). */
  modelos: ModeloCurva[];
  /** The towers' names (code → name). */
  torres: { torre: string; nombre: string }[];
}

/** What «Datos del modelo» saved of an element, as the curve needs it. */
export interface DatoModeloCurva extends RefElemento {
  modelo: string;
  clase: string;
  nombre: string;
  tipo: string;
  torre: string;
  piso: string;
}

/** A unit as a key: m3, M3 and m³ are the same unit. */
export const claveUnidad = (u: string) =>
  u.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/³/g, "3").replace(/²/g, "2").replace(/[\s.]/g, "").toLowerCase();

/** A unit as shown: m² and m³ with their superscripts, the rest as typed in Presupuesto. */
export function unidadVisible(u: string): string {
  const k = claveUnidad(u);
  return k === "m2" ? "m²" : k === "m3" ? "m³" : u.trim();
}

/** The models of the curve's elements with their discipline: the saved one, else the one their file name suggests. */
export function modelosCurva(ids: string[], guardados: { modelId: string; nombre: string; disciplina: Disciplina }[], nombres: ReadonlyMap<string, string>): ModeloCurva[] {
  return [...new Set(ids)].sort().map((modelId) => {
    const g = guardados.find((m) => m.modelId === modelId);
    const nombre = g?.nombre || nombres.get(modelId) || "";
    if (g) return { modelId, nombre, disciplina: g.disciplina, sugerida: false };
    const s = nombre ? sugerirDisciplina(nombre) : null;
    return { modelId, nombre, disciplina: s, sugerida: s !== null };
  });
}

/** End of a day in Bogotá (ms): a state counts by a date when it counts by then. */
export const finDelDia = (dia: string) => Date.parse(`${dia}T23:59:59.999-05:00`);

/**
 * The curve's elements (server side): the elements of the baseline's partidas with their planned
 * shares, each with its validated states. A state from a photo counts from the photo's date (a
 * cancelled photo's states do not count); one validated by hand, from when it was validated.
 */
export function datosCurvaS(d: {
  base: LineaBaseDatos;
  elementosPresupuesto: ElementoPartida[];
  capturas: Captura[];
  estados: EstadoValidado[];
  elementosPunto: ElementoPunto[];
  /** How each partida measures its elements (its unit): without it, no quantities. */
  mediciones?: { itemId: string; unidad: string }[];
  /** What «Datos del modelo» read of each element. */
  datosModelo?: DatoModeloCurva[];
}): ElementoCurva[] {
  const aportes = aportesPorElemento(d.base, d.elementosPresupuesto);
  const modelo = new Map<string, string>();
  const cantidad = new Map<string, number>();
  for (const e of d.elementosPresupuesto) {
    if (!modelo.has(e.ifcGuid)) modelo.set(e.ifcGuid, e.modelId);
    if (e.cantidad !== null && e.cantidad > 0) cantidad.set(`${e.itemId}|${e.ifcGuid}`, e.cantidad);
  }
  const unidad = new Map<string, string>();
  for (const m of d.mediciones ?? []) if (m.unidad.trim()) unidad.set(m.itemId, unidadVisible(m.unidad));
  const leido = new Map<string, DatoModeloCurva>();
  for (const x of d.datosModelo ?? []) {
    leido.set(`${x.modelId}|${x.guid}`, x);
    if (!leido.has(x.guid)) leido.set(x.guid, x);
  }
  const dePunto = new Map<string, ElementoPunto>();
  for (const e of d.elementosPunto) if (!dePunto.has(e.guid) || !e.quitadoEn) dePunto.set(e.guid, e);
  const fechaCaptura = new Map(d.capturas.filter((c) => c.estado === "lista").map((c) => [c.id, Date.parse(c.tomadaEn)]));
  const porGuid = new Map<string, { cuando: number; v: EstadoValidado }[]>();
  for (const v of d.estados) {
    const cuando = v.capturaId ? fechaCaptura.get(v.capturaId) : Date.parse(v.validadoEn);
    if (cuando === undefined || Number.isNaN(cuando)) continue;
    porGuid.set(v.guid, [...(porGuid.get(v.guid) ?? []), { cuando, v }]);
  }
  const enPunto = new Set(d.elementosPunto.filter((e) => !e.quitadoEn).map((e) => e.guid));
  const out: ElementoCurva[] = [];
  for (const [guid, aps] of aportes) {
    const cambios = (porGuid.get(guid) ?? [])
      .sort((a, b) => a.cuando - b.cuando || a.v.validadoEn.localeCompare(b.v.validadoEn))
      .map(({ cuando, v }): CambioCurva => [cuando, v.estado, v.porcentaje ?? null]);
    const modelId = modelo.get(guid) ?? "";
    // The element's quantity in a partida goes to its shares of that partida as their cost does.
    const costoPartida = new Map<string, number>();
    for (const a of aps) costoPartida.set(a.itemId, (costoPartida.get(a.itemId) ?? 0) + a.costo);
    const aportesCurva = aps.map((a): AporteCurva => {
      const base: [number, number, number] = [redondear(a.costo, 4), redondear(a.es, 4), redondear(a.ef, 4)];
      const q = cantidad.get(`${a.itemId}|${guid}`);
      const u = unidad.get(a.itemId);
      const total = costoPartida.get(a.itemId) ?? 0;
      return q !== undefined && u && total > EPS ? [...base, redondear((q * a.costo) / total, 4), u] : base;
    });
    const m = leido.get(`${modelId}|${guid}`) ?? leido.get(guid);
    const p = dePunto.get(guid);
    const clase = m?.clase || p?.clase || "";
    const nombre = m?.nombre || p?.nombre || "";
    out.push({
      modelId,
      guid,
      aportes: aportesCurva,
      cambios,
      enPunto: enPunto.has(guid),
      nombre,
      categoria: clase ? familiaDe(clase, nombre) : "",
      tipo: m?.tipo ?? "",
      leido: Boolean(m),
      torre: m?.torre ?? "",
      piso: m?.piso ?? "",
    });
  }
  return out.sort((a, b) => a.guid.localeCompare(b.guid));
}

/** The periods of the curve: weeks and months as in Presupuesto, and fortnights (1–15 and 16–end of month). */
export function periodosCurva(cal: Calendario, inicio: string, fin: string, tipo: Periodicidad): Periodo[] {
  if (tipo !== "quincena") return periodos({ cal, inicio, fin }, tipo);
  const out: Periodo[] = [];
  let desde = `${inicio.slice(0, 8)}${Number(inicio.slice(8)) <= 15 ? "01" : "16"}`;
  for (let n = 0; desde <= fin && n < 3000; n++) {
    const y = Number(desde.slice(0, 4));
    const m = Number(desde.slice(5, 7));
    const primera = desde.endsWith("-01");
    const siguiente = primera ? `${desde.slice(0, 8)}16` : m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
    const hasta = sumarDias(siguiente, -1);
    out.push({ desde, hasta, etiqueta: `${MESES_CORTOS[m - 1]}-${y} (${primera ? "1-15" : `16-${hasta.slice(8)}`})`, h0: cal.horaDe(desde), h1: cal.horaDe(siguiente) });
    desde = siguiente;
  }
  return out;
}

export interface OpcionesCurva {
  periodicidad: Periodicidad;
  /** YYYY-MM-DD: the earned value is measured up to the end of this day. */
  corte: string;
  /** % of «En ejecución» when no % was typed. */
  peso: number;
}

/** A point of the curve, cumulative at the end of its date. */
export interface PuntoCurva {
  /** YYYY-MM-DD */
  fecha: string;
  /** Start of its period (null for the cut and the projected finish when they fall inside one). */
  desde: string | null;
  tipo: "periodo" | "corte" | "fin_proyectado";
  etiqueta: string;
  pv: number;
  /** Up to the cut; null after it. */
  ev: number | null;
  /** From the cut on, at the current pace; null before it (and when there is no pace to project). */
  proyeccion: number | null;
  /** Elements whose % went up since the previous point (up to the cut). */
  avanzaron: number | null;
  /** Elements with a state that says how much is built (up to the cut). */
  medidos: number | null;
}

export interface IndicadoresCurva {
  corte: string;
  /** Planned cost of the elements measured. */
  bac: number;
  pv: number;
  ev: number;
  pctPlaneado: number;
  pctGanado: number;
  /** EV ÷ PV. */
  spi: number | null;
  /** EV − PV. */
  sv: number;
  /** Earned schedule minus the cut, in working days: negative is behind. */
  svDias: number | null;
  /** Earned schedule ÷ time elapsed (the pace of the projection). */
  spiT: number | null;
  /** The finish at the current pace (the cut when it is all done). */
  finEstimado: string | null;
  /** Calendar days from the baseline's finish to the projected one (positive: later). */
  diasFrenteAFin: number | null;
  terminada: boolean;
  elementos: number;
  /** With a state that says how much is built, at the cut; and their planned cost. */
  medidos: number;
  costoMedido: number;
  /** At 100 % at the cut. */
  ejecutados: number;
  /** In an active 360° point; and their planned cost (the coverage). */
  enPuntos: number;
  costoEnPuntos: number;
}

export interface CurvaS {
  puntos: PuntoCurva[];
  indicadores: IndicadoresCurva;
}

/** % built of an element at the end of each date (dates ascending); null: no state that says it. */
function pctsEn(e: ElementoCurva, fines: number[], peso: number): (number | null)[] {
  const out: (number | null)[] = [];
  let k = -1;
  for (const fin of fines) {
    while (k + 1 < e.cambios.length && e.cambios[k + 1][0] <= fin) k++;
    out.push(k < 0 ? null : pctDeEstado(e.cambios[k][1], peso, e.cambios[k][2]));
  }
  return out;
}

const costoDe = (e: ElementoCurva) => e.aportes.reduce((s, a) => s + a[0], 0);

/** The indicators of some elements at the cut, and what the curve's points need to go on from there. */
function alCorte(base: LineaBaseCurva, elementos: ElementoCurva[], op: Pick<OpcionesCurva, "corte" | "peso">) {
  const m = new Medidor({ calendarioInicio: base.calendarioInicio, calendario: base.calendario, inicio: base.inicio, fin: base.fin, total: base.total, tareas: [] });
  const aportes: Planeable[] = elementos.flatMap((e) => e.aportes.map(([costo, es, ef]) => ({ costo, es, ef })));
  const costos = elementos.map(costoDe);
  const bac = costos.reduce((s, c) => s + c, 0);
  const pvEn = (h: number) => m.pv(h, aportes);

  // At the cut.
  const h = m.hora(op.corte);
  const enCorte = elementos.map((e) => pctsEn(e, [finDelDia(op.corte)], op.peso)[0]);
  let ev = 0;
  let medidos = 0;
  let costoMedido = 0;
  let ejecutados = 0;
  enCorte.forEach((p, i) => {
    if (p === null) return;
    ev += (costos[i] * p) / 100;
    medidos++;
    costoMedido += costos[i];
    if (p >= 100 - EPS) ejecutados++;
  });
  const pv = pvEn(h);
  const terminada = bac > EPS && ev >= bac - 0.005;
  const s0 = aportes.reduce((x, a) => Math.min(x, a.es), Infinity);
  const finH = aportes.reduce((x, a) => Math.max(x, a.ef), 0);
  let svDias: number | null = null;
  let spiT: number | null = null;
  let finEstimado: string | null = terminada ? op.corte : null;
  if (aportes.length && !terminada) {
    const es = m.horaGanada(ev, h, aportes);
    svDias = redondear((es - h) / m.jornada, 1);
    if (h - s0 > EPS) {
      // Nothing earned: no pace to project with.
      spiT = ev <= EPS ? 0 : (es - s0) / (h - s0);
      if (spiT > EPS) finEstimado = m.fechaDeHora(s0 + (finH - s0) / spiT);
    }
  }
  const enPuntos = elementos.filter((e) => e.enPunto);
  const indicadores: IndicadoresCurva = {
    corte: op.corte,
    bac: r2(bac),
    pv: r2(pv),
    ev: r2(ev),
    pctPlaneado: bac > EPS ? r2((pv / bac) * 100) : 0,
    pctGanado: bac > EPS ? r2((ev / bac) * 100) : 0,
    spi: pv > EPS ? redondear(ev / pv, 3) : null,
    sv: r2(ev - pv),
    svDias: svDias === 0 ? 0 : svDias,
    spiT: spiT === null ? null : redondear(spiT, 3),
    finEstimado,
    diasFrenteAFin: finEstimado ? diasEntre(base.fin, finEstimado) : null,
    terminada,
    elementos: elementos.length,
    medidos,
    costoMedido: r2(costoMedido),
    ejecutados,
    enPuntos: enPuntos.length,
    costoEnPuntos: r2(enPuntos.reduce((s, e) => s + costoDe(e), 0)),
  };
  return { indicadores, m, aportes, costos, bac, pvEn, s0, spiT };
}

/** The indicators of some elements at the cut (a group of the table, a floor). */
export function indicadoresCurva(base: LineaBaseCurva, elementos: ElementoCurva[], op: Pick<OpcionesCurva, "corte" | "peso">): IndicadoresCurva {
  return alCorte(base, elementos, op).indicadores;
}

/**
 * The curve of the elements given, and its indicators at the cut (browser side). The projection
 * follows the baseline's curve at the current pace (earned schedule ÷ time elapsed), as Presupuesto's
 * «Terminación estimada»; the chart goes at most twice the baseline's length past its start.
 */
export function calcularCurvaS(base: LineaBaseCurva, elementos: ElementoCurva[], op: OpcionesCurva): CurvaS {
  const { indicadores, m, costos, bac, pvEn, s0, spiT } = alCorte(base, elementos, op);
  const { finEstimado, terminada } = indicadores;
  const ev = indicadores.ev;

  // The dates of the curve: each period's end, the cut and the projected finish.
  const tope = sumarDias(base.inicio, 2 * Math.max(diasEntre(base.inicio, base.fin), 30));
  let fin = op.corte > base.fin ? op.corte : base.fin;
  if (finEstimado && finEstimado > fin) fin = finEstimado < tope ? finEstimado : tope > fin ? tope : fin;
  const per = periodosCurva(m.cal, base.inicio, fin, op.periodicidad);
  const fechas = new Map<string, Pick<PuntoCurva, "desde" | "tipo" | "etiqueta">>();
  for (const p of per) fechas.set(p.hasta, { desde: p.desde, tipo: "periodo", etiqueta: p.etiqueta });
  const extra = (fecha: string, tipo: PuntoCurva["tipo"], etiqueta: string) => {
    const ya = fechas.get(fecha);
    fechas.set(fecha, ya ? { ...ya, tipo, etiqueta: `${ya.etiqueta} · ${etiqueta}` } : { desde: null, tipo, etiqueta });
  };
  if (finEstimado && !terminada && finEstimado > op.corte && finEstimado <= fin) extra(finEstimado, "fin_proyectado", `Terminación proyectada ${fechaCorta(finEstimado)}`);
  extra(op.corte, "corte", `Corte ${fechaCorta(op.corte)}`);
  const orden = [...fechas.keys()].sort();

  // The % of each element at each date up to the cut, and how many moved forward since the previous one.
  const hastaCorte = orden.filter((f) => f <= op.corte);
  const antes = finDelDia(sumarDias(per[0]?.desde ?? base.inicio, -1));
  const evs = hastaCorte.map(() => 0);
  const medidosEn = hastaCorte.map(() => 0);
  const avanzaron = hastaCorte.map(() => 0);
  elementos.forEach((e, i) => {
    if (!e.cambios.length) return;
    const ps = pctsEn(e, [antes, ...hastaCorte.map(finDelDia)], op.peso);
    for (let k = 0; k < hastaCorte.length; k++) {
      const p = ps[k + 1];
      if (p === null) continue;
      evs[k] += (costos[i] * p) / 100;
      medidosEn[k]++;
      if (p > (ps[k] ?? 0) + EPS) avanzaron[k]++;
    }
  });
  const proyectar = spiT !== null && spiT > EPS && !terminada;
  const puntos = orden.map((fecha): PuntoCurva => {
    const k = hastaCorte.indexOf(fecha);
    const hf = m.hora(fecha);
    const enElCorte = fecha === op.corte;
    return {
      fecha,
      ...fechas.get(fecha)!,
      pv: r2(pvEn(hf)),
      ev: k >= 0 ? r2(evs[k]) : null,
      proyeccion: enElCorte ? r2(ev) : fecha > op.corte && proyectar ? r2(Math.min(pvEn(s0 + (hf - s0) * spiT!), bac)) : null,
      avanzaron: k >= 0 ? avanzaron[k] : null,
      medidos: k >= 0 ? medidosEn[k] : null,
    };
  });
  return { puntos, indicadores };
}

/** The earned value of some elements at the end of each date (dates ascending): a group's band of the stacked areas. */
export function serieGanada(elementos: ElementoCurva[], fechas: string[], peso: number): number[] {
  const fines = fechas.map(finDelDia);
  const out = fechas.map(() => 0);
  for (const e of elementos) {
    if (!e.cambios.length) continue;
    const costo = costoDe(e);
    pctsEn(e, fines, peso).forEach((p, k) => {
      if (p !== null) out[k] += (costo * p) / 100;
    });
  }
  return out.map(r2);
}

/** An element that moved forward between two dates of the curve. */
export interface AvanceElemento {
  modelId: string;
  guid: string;
  /** % built at the end of the earlier date (null: no state that said it). */
  antes: number | null;
  despues: number;
  /** What it earned in between (its planned cost × the % it went up). */
  ganado: number;
}

/** The elements whose % went up from the end of `desde` (null: from the start) to the end of `hasta`, the most earned first. */
export function avanzaronEntre(elementos: ElementoCurva[], desde: string | null, hasta: string, peso: number): AvanceElemento[] {
  const fines = [desde ? finDelDia(desde) : -Infinity, finDelDia(hasta)];
  const out: AvanceElemento[] = [];
  for (const e of elementos) {
    if (!e.cambios.length) continue;
    const [antes, despues] = pctsEn(e, fines, peso);
    if (despues === null || despues <= (antes ?? 0) + EPS) continue;
    out.push({ modelId: e.modelId, guid: e.guid, antes, despues, ganado: r2((costoDe(e) * (despues - (antes ?? 0))) / 100) });
  }
  return out.sort((a, b) => b.ganado - a.ganado || a.guid.localeCompare(b.guid));
}

/** A unit the elements are measured in: what its shares cost and add up to. */
export interface UnidadCurva {
  unidad: string;
  costo: number;
  cantidad: number;
  elementos: number;
}

/** The units of some elements' shares, the one with most cost first (m3 and m³ are one unit). */
export function unidadesDe(elementos: ElementoCurva[]): UnidadCurva[] {
  const porClave = new Map<string, UnidadCurva & { guids: Set<string> }>();
  for (const e of elementos) {
    for (const a of e.aportes) {
      if (a[3] === undefined || !a[4]) continue;
      const k = claveUnidad(a[4]);
      const u = porClave.get(k) ?? { unidad: a[4], costo: 0, cantidad: 0, elementos: 0, guids: new Set<string>() };
      u.costo += a[0];
      u.cantidad += a[3];
      u.guids.add(e.guid);
      porClave.set(k, u);
    }
  }
  return [...porClave.values()]
    .map(({ guids, ...u }) => ({ ...u, costo: r2(u.costo), cantidad: redondear(u.cantidad, 4), elementos: guids.size }))
    .sort((a, b) => b.costo - a.costo || a.unidad.localeCompare(b.unidad));
}

/**
 * The elements measured in one unit: each share's quantity in place of its cost, so the curve adds
 * up m³ instead of pesos. Shares in other units, and elements without any in this one, drop out.
 */
export function enCantidad(elementos: ElementoCurva[], unidad: string): ElementoCurva[] {
  const k = claveUnidad(unidad);
  const out: ElementoCurva[] = [];
  for (const e of elementos) {
    const aportes = e.aportes.filter((a) => a[3] !== undefined && a[4] && claveUnidad(a[4]) === k).map((a): AporteCurva => [a[3]!, a[1], a[2]]);
    if (aportes.length) out.push({ ...e, aportes });
  }
  return out;
}

/** Ahead, behind or on time by the SPI (half a point of margin, as the cuadro). */
export function lecturaSpi(spi: number | null, terminada: boolean): { texto: string; color: string; fondo: string } {
  if (terminada) return { texto: "Terminado", color: "#1e6b2e", fondo: "#cdebd3" };
  if (spi === null) return { texto: "Sin programa a la fecha", color: "#5f6368", fondo: "#f1f3f4" };
  if (spi < 0.995) return { texto: "Atrasado", color: "#8a1c14", fondo: "#fdecea" };
  if (spi > 1.005) return { texto: "Adelantado", color: "#0b57d0", fondo: "#e8f0fe" };
  return { texto: "Al día", color: "#1e6b2e", fondo: "#e3f4e6" };
}

const NOMBRE_PERIODICIDAD: Record<Periodicidad, string> = { semana: "semanal", quincena: "quincenal", mes: "mensual" };

/** A row of the table by group (a discipline, a floor…) for the Excel file. */
export interface FilaGrupoCurva {
  etiqueta: string;
  indicadores: IndicadoresCurva;
}

/** What the file says besides the curve: what was marked, by which groups, and the unit when measured in quantity. */
export interface ExtraTablasCurva {
  /** "Disciplinas EST, ARQ · Torre 1 · P03" ("" when everything is measured). */
  marcado?: string;
  grupos?: { titulo: string; filas: FilaGrupoCurva[] };
  /** The unit of the quantities (measured in quantity); absent: in pesos. */
  unidad?: string;
}

/** The curve as Excel sheets: the values of each period, the indicators at the cut and, when given, the table by group. */
export function tablasCurvaS(base: LineaBaseCurva, curva: CurvaS, op: OpcionesCurva, proyecto: string, extra: ExtraTablasCurva = {}): Tabla[] {
  const i = curva.indicadores;
  const u = extra.unidad;
  const sub = [
    proyecto,
    `Línea base «${base.nombre}» (${fechaCorta(base.inicio)} a ${fechaCorta(base.fin)})`,
    `Corte ${fechaCorta(op.corte)}`,
    `Periodo ${NOMBRE_PERIODICIDAD[op.periodicidad]}`,
    `«En ejecución» sin % escrito vale ${op.peso} %`,
    extra.marcado ? `Medido: ${extra.marcado}` : "",
    u ? `En cantidad (${u})` : "",
  ].filter(Boolean).join(" · ");
  const planeado = u ? `Cantidad planeada acumulada (${u})` : "Valor planeado acumulado (PV)";
  const ganado = u ? `Cantidad ejecutada acumulada (${u})` : "Valor ganado acumulado (EV)";
  const dec = u ? 2 : 0;
  const pct = (x: number | null) => (x === null || i.bac <= EPS ? null : redondear((x / i.bac) * 100, 2));
  return [
    {
      titulo: "Curva S · valor ganado de los elementos del modelo",
      subtitulo: sub,
      hoja: "Curva S",
      columnas: [
        { header: "Periodo", width: 26 },
        { header: "Desde", width: 12 },
        { header: "Hasta", width: 12 },
        { header: planeado, width: 18, decimales: dec },
        { header: "% planeado", width: 10, decimales: 1 },
        { header: ganado, width: 18, decimales: dec },
        { header: "% ganado", width: 10, decimales: 1 },
        { header: "SPI", width: 7, decimales: 2 },
        { header: "Proyección al ritmo actual", width: 18, decimales: dec },
        { header: "Elementos que avanzaron", width: 12, decimales: 0 },
        { header: "Elementos con estado medible", width: 12, decimales: 0 },
      ],
      filas: curva.puntos.map((p) => ({
        negrita: p.tipo === "corte",
        celdas: [
          p.etiqueta,
          p.desde ? fechaCorta(p.desde) : "",
          fechaCorta(p.fecha),
          p.pv,
          pct(p.pv),
          p.ev,
          pct(p.ev),
          p.ev !== null && p.pv > EPS ? redondear(p.ev / p.pv, 3) : null,
          p.proyeccion,
          p.avanzaron,
          p.medidos,
        ],
      })),
    },
    {
      titulo: `Indicadores al ${fechaCorta(op.corte)}`,
      subtitulo: sub,
      hoja: "Indicadores",
      columnas: [
        { header: "Indicador", width: 46 },
        { header: "Valor", width: 20, decimales: 2 },
      ],
      filas: (
        [
          [u ? `Cantidad medida (${u})` : "Presupuesto de los elementos medidos (BAC)", i.bac],
          ["Presupuesto total de la línea base", r2(base.total)],
          [u ? `Cantidad planeada al corte (${u})` : "Valor planeado al corte (PV)", i.pv],
          [u ? `Cantidad ejecutada al corte (${u})` : "Valor ganado al corte (EV)", i.ev],
          ["% planeado", i.pctPlaneado],
          ["% ganado", i.pctGanado],
          ["SPI (EV ÷ PV)", i.spi],
          [u ? `Variación de cronograma en cantidad (${u})` : "Variación de cronograma en pesos (EV − PV)", i.sv],
          ["Variación de cronograma en días hábiles (cronograma ganado)", i.svDias],
          ["Terminación proyectada", i.finEstimado ? fechaCorta(i.finEstimado) : "—"],
          ["Fin de la línea base", fechaCorta(base.fin)],
          ["Elementos medidos", i.elementos],
          ["Elementos con estado medible al corte", i.medidos],
          ["Elementos ejecutados al 100 % al corte", i.ejecutados],
          ["Elementos en puntos 360°", i.enPuntos],
          [u ? `Cantidad de los elementos en puntos 360° (${u})` : "Presupuesto de los elementos en puntos 360°", i.costoEnPuntos],
        ] as [string, string | number | null][]
      ).map(([t, v]) => ({ celdas: [t, v] })),
    },
    ...(extra.grupos?.filas.length
      ? [
          {
            titulo: `${extra.grupos.titulo} al ${fechaCorta(op.corte)}`,
            subtitulo: sub,
            hoja: "Por grupo",
            columnas: [
              { header: extra.grupos.titulo.replace(/^Por /, "").replace(/^./, (c) => c.toUpperCase()), width: 34 },
              { header: u ? `Cantidad (${u})` : "Presupuesto", width: 16, decimales: dec },
              { header: u ? "Planeada" : "Planeado", width: 16, decimales: dec },
              { header: u ? "Ejecutada" : "Ganado", width: 16, decimales: dec },
              { header: "% planeado", width: 10, decimales: 1 },
              { header: "% ejecutado", width: 10, decimales: 1 },
              { header: "SPI", width: 7, decimales: 2 },
              { header: "Elementos ejecutados", width: 11, decimales: 0 },
              { header: "Elementos", width: 10, decimales: 0 },
            ],
            filas: extra.grupos.filas.map((f) => ({
              celdas: [f.etiqueta, f.indicadores.bac, f.indicadores.pv, f.indicadores.ev, f.indicadores.pctPlaneado, f.indicadores.pctGanado, f.indicadores.spi, f.indicadores.ejecutados, f.indicadores.elementos],
            })),
          },
        ]
      : []),
  ];
}
