// «Seguimiento de obra» (Fase 1, owner's OK of 01-12-2026): one row per 360° photo, with the elements
// of its point, what the Presupuesto's baseline planned to have built of them by the photo's date
// (planned value) and what the states a person validated say was built (earned value). Read only:
// nothing here writes to the Presupuesto or to the model.
//
// - An element's planned cost: for each baseline task that does one of its partidas there (by the
//   task's place in the model), the task's cost of that partida shared among the partida's elements
//   in that place by their measured quantity (or by count when none is measured).
// - Planned value at a date: that cost × the share the baseline planned to have done by then.
// - Its % built at a photo: the last state validated from a photo taken up to that one (this photo
//   or an earlier one, of any point), or by hand up to that date. Ejecutado visualmente = 100 %,
//   en ejecución = the % the person typed (bloque 14, 09-12-2026) or, without one, the weight chosen
//   on screen (50 % by default), no iniciado = 0 %. Pendiente por
//   revisión, posible no conformidad, no verificable or no state at all: not measured (counted as 0
//   in the earned value, and shown apart).

import { asignacionesDe, cumpleUbicacion, elementosDeTarea, fraccionPlaneada, Medidor, porPartidaDe } from "../presupuesto/avance";
import type { Tabla } from "../presupuesto/excel";
import type { ElementoActividad, LineaBaseDatos, Memoria } from "../presupuesto/types";
import { NOMBRE_ESTADO } from "./estados";
import type { Estado } from "./estados";
import { enBogota } from "./fechas";
import type { Captura, ElementoPunto, EstadoValidado, Punto } from "./types";

const EPS = 1e-9;
const r2 = (x: number) => Math.round(x * 100) / 100;

/** % given to «En ejecución» when nothing else is chosen. */
export const PESO_EN_EJECUCION = 50;
export const PESOS_EN_EJECUCION = [25, 50, 75] as const;
/** Where the browser keeps the weight chosen last (shared by the cuadro, the colours and Presupuesto). */
export const CLAVE_PESO = "i360-seguimiento-peso";

/** The weight of «En ejecución» chosen last in this browser. */
export function pesoGuardado(): number {
  const guardado = Number(typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_PESO) : NaN);
  return (PESOS_EN_EJECUCION as readonly number[]).includes(guardado) ? guardado : PESO_EN_EJECUCION;
}

export type Semaforo = "pendiente_por_iniciar" | "atrasado" | "al_dia" | "adelantado" | "terminado" | "sin_medir" | "sin_programa";
export const SEMAFOROS: Semaforo[] = ["atrasado", "pendiente_por_iniciar", "al_dia", "adelantado", "terminado", "sin_medir", "sin_programa"];
export const SEMAFORO: Record<Semaforo, { texto: string; color: string; fondo: string; ayuda: string }> = {
  pendiente_por_iniciar: { texto: "Pendiente por iniciar", color: "#5f6368", fondo: "#f1f3f4", ayuda: "Según la línea base todavía no debía empezar, y no ha empezado." },
  atrasado: { texto: "Atrasado", color: "#8a1c14", fondo: "#fdecea", ayuda: "Lo ejecutado va por debajo de lo planeado a la fecha de la foto." },
  al_dia: { texto: "Al día", color: "#1e6b2e", fondo: "#e3f4e6", ayuda: "Lo ejecutado coincide con lo planeado (±0,5 puntos)." },
  adelantado: { texto: "Adelantado", color: "#0b57d0", fondo: "#e8f0fe", ayuda: "Lo ejecutado va por encima de lo planeado a la fecha de la foto." },
  terminado: { texto: "Terminado", color: "#1e6b2e", fondo: "#cdebd3", ayuda: "Ejecutado al 100 %." },
  sin_medir: { texto: "Sin medir", color: "#6d4c00", fondo: "#fff4d6", ayuda: "Ningún elemento tiene un estado validado que diga cuánto va (analice la foto con IA y valide)." },
  sin_programa: { texto: "Sin programa", color: "#616161", fondo: "#eeeeee", ayuda: "Sus elementos no están en partidas de la línea base vigente del Presupuesto." },
};

/** Paint of each traffic light in the 3D model and on the point icons ("Sin programa" is not painted). */
export const PINTURA_SEMAFORO: Record<Semaforo, string | null> = {
  atrasado: "#D32F2F",
  pendiente_por_iniciar: "#9E9E9E",
  al_dia: "#43A047",
  adelantado: "#1E88E5",
  terminado: "#1B5E20",
  sin_medir: "#FBC02D",
  sin_programa: null,
};

/** An element of a point painted by its traffic light at the point's latest photo. */
export interface SemaforoModelo {
  puntoId: string;
  modelId: string;
  guid: string;
  semaforo: Semaforo;
}

/** A Presupuesto element linked to a partida (only what the cuadro needs). */
export interface ElementoPartida {
  itemId: string;
  ifcGuid: string;
  modelId: string;
  cantidad: number | null;
  memoria: Memoria | null;
}

/** % built that a state means (En ejecución: the % typed, else the weight); null: the state does not say (not measured). */
export function pctDeEstado(estado: Estado | null | undefined, pesoEnEjecucion: number, porcentaje?: number | null): number | null {
  if (estado === "ejecutado_visualmente") return 100;
  if (estado === "en_ejecucion") return porcentaje ?? pesoEnEjecucion;
  if (estado === "no_iniciado") return 0;
  return null;
}

/** Ahead, behind, on time, not due yet or done: the % built against the % planned. */
export function semaforoDe(pctPlaneado: number, pctReal: number | null): Semaforo {
  if (pctReal === null) return "sin_medir";
  if (pctReal >= 100 - EPS) return "terminado";
  if (pctPlaneado <= EPS && pctReal <= EPS) return "pendiente_por_iniciar";
  if (pctReal > pctPlaneado + 0.5) return "adelantado";
  if (pctReal < pctPlaneado - 0.5) return "atrasado";
  return "al_dia";
}

/** "2026-11-27" in Bogotá of a photo's instant. */
export function diaDe(iso: string): string {
  const l = enBogota(iso);
  return `${l.anio}-${String(l.mes).padStart(2, "0")}-${String(l.dia).padStart(2, "0")}`;
}

interface Aporte {
  costo: number;
  es: number;
  ef: number;
  inicio: string;
  fin: string;
  partida: string;
  /** The partida's item id (its quantity and unit come from it). */
  itemId: string;
}

/** What the baseline plans of each element (by IFC GUID): its share of each task that does it. */
export function aportesPorElemento(base: LineaBaseDatos, elementos: ElementoPartida[]): Map<string, Aporte[]> {
  const porPartida = new Map<string, ElementoPartida[]>();
  for (const e of elementos) porPartida.set(e.itemId, [...(porPartida.get(e.itemId) ?? []), e]);
  const descripcion = new Map(base.tareas.map((t) => [t.id, t.descripcion]));
  const out = new Map<string, Aporte[]>();
  for (const t of base.tareas) {
    if (t.tipo !== "partida") continue;
    for (const a of asignacionesDe(t)) {
      const els = (porPartida.get(a.partida) ?? []).filter((e) => cumpleUbicacion(e.memoria, t.ubicacion));
      if (!els.length || !(a.costo > 0)) continue;
      const porCantidad = els.some((e) => (e.cantidad ?? 0) > 0);
      const peso = (e: ElementoPartida) => (porCantidad ? Math.max(e.cantidad ?? 0, 0) : 1);
      const total = els.reduce((s, e) => s + peso(e), 0);
      if (!(total > 0)) continue;
      for (const e of els) {
        const w = peso(e);
        if (!(w > 0)) continue;
        const ap: Aporte = { costo: (a.costo * w) / total, es: t.es, ef: t.ef, inicio: t.inicio, fin: t.fin, partida: descripcion.get(a.partida) ?? t.descripcion, itemId: a.partida };
        out.set(e.ifcGuid, [...(out.get(e.ifcGuid) ?? []), ap]);
      }
    }
  }
  return out;
}

export type FuenteEstado = "esta_foto" | "anterior" | "manual";

export interface DetalleElemento {
  modelId: string;
  guid: string;
  clase: string;
  nombre: string;
  /** Its partidas in the baseline ("" when none). */
  partidas: string;
  /** Planned start and end (earliest / latest of its tasks). */
  inicio: string | null;
  fin: string | null;
  costo: number;
  pv: number;
  pctPlaneado: number;
  estado: Estado | null;
  fuenteEstado: FuenteEstado | null;
  /** When that state was validated. */
  validadoEn: string | null;
  pctReal: number | null;
  ev: number;
  semaforo: Semaforo;
}

export interface FilaSeguimiento {
  capturaId: string;
  puntoId: string;
  codigo: string;
  torre: string;
  piso: string;
  unidad: string;
  espacio: string;
  tomadaEn: string;
  /** YYYY-MM-DD in Bogotá: the date measured against the baseline. */
  dia: string;
  inspector: string;
  elementos: number;
  /** With a state that says how much is built. */
  medidos: number;
  /** With a planned cost in the baseline. */
  conPrograma: number;
  bac: number;
  pv: number;
  ev: number;
  pctPlaneado: number;
  pctReal: number | null;
  spi: number | null;
  semaforo: Semaforo;
  conteo: Partial<Record<Semaforo, number>>;
}

export interface DatosSeguimiento {
  puntos: Punto[];
  capturas: Captura[];
  /** Active elements of the points. */
  elementos: ElementoPunto[];
  /** Every validation of a state (any order). */
  estados: EstadoValidado[];
  base: LineaBaseDatos | null;
  elementosPresupuesto: ElementoPartida[];
  pesoEnEjecucion: number;
}

/** The cuadro: its rows (newest photo first) and, for each photo, its elements. */
export class Seguimiento {
  private readonly medidor: Medidor | null;
  private readonly aportes: Map<string, Aporte[]>;
  private readonly fechaCaptura: Map<string, number>;
  private readonly porElemento = new Map<string, EstadoValidado[]>();
  private readonly porPunto = new Map<string, ElementoPunto[]>();
  private readonly puntos: Map<string, Punto>;

  constructor(private readonly d: DatosSeguimiento) {
    this.medidor = d.base ? new Medidor(d.base) : null;
    this.aportes = d.base ? aportesPorElemento(d.base, d.elementosPresupuesto) : new Map();
    // A cancelled photo's validations do not count.
    this.fechaCaptura = new Map(d.capturas.filter((c) => c.estado === "lista").map((c) => [c.id, Date.parse(c.tomadaEn)]));
    this.puntos = new Map(d.puntos.map((p) => [p.id, p]));
    for (const e of d.estados) {
      const k = `${e.modelId}|${e.guid}`;
      this.porElemento.set(k, [...(this.porElemento.get(k) ?? []), e]);
    }
    for (const e of d.elementos) if (!e.quitadoEn) this.porPunto.set(e.puntoId, [...(this.porPunto.get(e.puntoId) ?? []), e]);
  }

  /** The photos counted: ready ones of points that exist. */
  private capturas(): Captura[] {
    return this.d.capturas.filter((c) => c.estado === "lista" && this.puntos.has(c.puntoId)).sort((a, b) => Date.parse(b.tomadaEn) - Date.parse(a.tomadaEn));
  }

  /** The state in force for an element at a photo (see the header). */
  estadoEn(ref: { modelId: string; guid: string }, captura: Captura): { estado: Estado; porcentaje: number | null; fuente: FuenteEstado; validadoEn: string } | null {
    const hasta = Date.parse(captura.tomadaEn);
    // A state validated by hand counts from the end of its day: compare with the photo's day.
    const finDelDia = Date.parse(`${diaDe(captura.tomadaEn)}T23:59:59.999-05:00`);
    let mejor: { e: EstadoValidado; cuando: number } | null = null;
    for (const e of this.porElemento.get(`${ref.modelId}|${ref.guid}`) ?? []) {
      const deFoto = e.capturaId ? this.fechaCaptura.get(e.capturaId) : undefined;
      const cuando = e.capturaId ? deFoto : Date.parse(e.validadoEn);
      if (cuando === undefined || Number.isNaN(cuando)) continue;
      if (e.capturaId ? cuando > hasta : cuando > finDelDia) continue;
      if (!mejor || cuando > mejor.cuando || (cuando === mejor.cuando && e.validadoEn > mejor.e.validadoEn)) mejor = { e, cuando };
    }
    if (!mejor) return null;
    const fuente: FuenteEstado = !mejor.e.capturaId ? "manual" : mejor.e.capturaId === captura.id ? "esta_foto" : "anterior";
    return { estado: mejor.e.estado, porcentaje: mejor.e.porcentaje ?? null, fuente, validadoEn: mejor.e.validadoEn };
  }

  /** Every element of the photo's point, measured at the photo's date. */
  detalle(captura: Captura): DetalleElemento[] {
    const dia = diaDe(captura.tomadaEn);
    const h = this.medidor ? this.medidor.hora(dia) : 0;
    return (this.porPunto.get(captura.puntoId) ?? []).map((e) => {
      const aps = this.aportes.get(e.guid) ?? [];
      const costo = aps.reduce((s, a) => s + a.costo, 0);
      const pv = aps.reduce((s, a) => s + a.costo * fraccionPlaneada(a, h), 0);
      const pctPlaneado = costo > EPS ? r2((pv / costo) * 100) : 0;
      const est = this.estadoEn(e, captura);
      const pctReal = pctDeEstado(est?.estado, this.d.pesoEnEjecucion, est?.porcentaje);
      const ev = costo * ((pctReal ?? 0) / 100);
      return {
        modelId: e.modelId,
        guid: e.guid,
        clase: e.clase,
        nombre: e.nombre,
        partidas: [...new Set(aps.map((a) => a.partida))].join(" · "),
        inicio: aps.length ? aps.map((a) => a.inicio).sort()[0] : null,
        fin: aps.length ? aps.map((a) => a.fin).sort().at(-1)! : null,
        costo: r2(costo),
        pv: r2(pv),
        pctPlaneado,
        estado: est?.estado ?? null,
        fuenteEstado: est?.fuente ?? null,
        validadoEn: est?.validadoEn ?? null,
        pctReal,
        ev: r2(ev),
        semaforo: costo > EPS ? semaforoDe(pctPlaneado, pctReal) : "sin_programa",
      };
    });
  }

  fila(captura: Captura): FilaSeguimiento {
    const p = this.puntos.get(captura.puntoId)!;
    const det = this.detalle(captura);
    const conCosto = det.filter((x) => x.costo > EPS);
    const medidos = det.filter((x) => x.pctReal !== null);
    const bac = conCosto.reduce((s, x) => s + x.costo, 0);
    const pv = conCosto.reduce((s, x) => s + x.pv, 0);
    const ev = conCosto.reduce((s, x) => s + x.ev, 0);
    const pctPlaneado = bac > EPS ? r2((pv / bac) * 100) : 0;
    const medidosConCosto = conCosto.some((x) => x.pctReal !== null);
    const pctReal = bac > EPS && medidosConCosto ? r2((ev / bac) * 100) : null;
    const conteo: Partial<Record<Semaforo, number>> = {};
    for (const x of det) conteo[x.semaforo] = (conteo[x.semaforo] ?? 0) + 1;
    return {
      capturaId: captura.id,
      puntoId: p.id,
      codigo: p.codigo,
      torre: p.torre,
      piso: p.piso,
      unidad: p.unidad,
      espacio: p.espacio,
      tomadaEn: captura.tomadaEn,
      dia: diaDe(captura.tomadaEn),
      inspector: captura.inspectorNombre,
      elementos: det.length,
      medidos: medidos.length,
      conPrograma: conCosto.length,
      bac: r2(bac),
      pv: r2(pv),
      ev: r2(ev),
      pctPlaneado,
      pctReal,
      spi: pv > EPS && pctReal !== null ? Math.round((ev / pv) * 1000) / 1000 : null,
      semaforo: bac > EPS ? semaforoDe(pctPlaneado, pctReal) : det.length && !medidos.length ? "sin_medir" : "sin_programa",
      conteo,
    };
  }

  filas(): FilaSeguimiento[] {
    return this.capturas().map((c) => this.fila(c));
  }

  /** The latest photo of each point that has one. */
  ultimas(): Captura[] {
    const vistos = new Set<string>();
    return this.capturas().filter((c) => !vistos.has(c.puntoId) && Boolean(vistos.add(c.puntoId)));
  }

  /** Every element of a point with photos, with its traffic light at the point's latest photo. */
  modelo(): SemaforoModelo[] {
    return this.ultimas().flatMap((c) => this.detalle(c).map((e) => ({ puntoId: c.puntoId, modelId: e.modelId, guid: e.guid, semaforo: e.semaforo })));
  }
}

/** What the cuadro shows: the baseline measured against, and its rows (or one photo's elements). */
export interface SeguimientoResponse {
  lineaBase: { nombre: string; inicio: string; fin: string } | null;
  /** Why there are no amounts, when there are none. */
  aviso: string;
  pesoEnEjecucion: number;
  filas: FilaSeguimiento[];
  /** Only when one photo was asked for. */
  detalle?: DetalleElemento[];
  /** Only when asked for the model: the elements of each point at its latest photo. */
  modelo?: SemaforoModelo[];
  /** Only when asked for everything (Excel): the elements of each photo, by capture id. */
  detalles?: Record<string, DetalleElemento[]>;
}

const FUENTE_TEXTO: Record<FuenteEstado, string> = { esta_foto: "Esta foto", anterior: "Foto anterior", manual: "Validado a mano" };
/** "2026-10-07" → "07-10-2026". */
const dma = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");
const dmaHora = (iso: string) => {
  const l = enBogota(iso);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${dos(l.dia)}-${dos(l.mes)}-${l.anio} ${dos(l.hora)}:${dos(l.minuto)}`;
};

/** The cuadro as two Excel sheets: the photos shown, and the elements of each of them. */
export function tablasSeguimiento(r: Pick<SeguimientoResponse, "lineaBase" | "pesoEnEjecucion">, filas: FilaSeguimiento[], detalles: Record<string, DetalleElemento[]>, proyecto: string): Tabla[] {
  const sub = [
    proyecto,
    r.lineaBase ? `Línea base «${r.lineaBase.nombre}» (${dma(r.lineaBase.inicio)} a ${dma(r.lineaBase.fin)})` : "Sin línea base vigente en el Presupuesto",
    `«En ejecución» vale ${r.pesoEnEjecucion} %`,
  ].filter(Boolean).join(" · ");
  const n = (x: number | null, conCosto: boolean) => (conCosto ? x : null);
  return [
    {
      titulo: "Seguimiento de obra por foto",
      subtitulo: sub,
      hoja: "Fotos",
      columnas: [
        { header: "Fecha de la foto", width: 17 },
        { header: "Punto", width: 24 },
        { header: "Torre", width: 8 },
        { header: "Piso", width: 8 },
        { header: "Unidad", width: 10 },
        { header: "Espacio", width: 18 },
        { header: "Inspector", width: 18 },
        { header: "Nº elementos", width: 11, decimales: 0 },
        { header: "Con estado medible", width: 11, decimales: 0 },
        { header: "En la línea base", width: 11, decimales: 0 },
        { header: "Presupuesto (BAC)", width: 16, decimales: 0 },
        { header: "Valor planeado (PV)", width: 16, decimales: 0 },
        { header: "% planeado", width: 10, decimales: 1 },
        { header: "% ejecución", width: 10, decimales: 1 },
        { header: "Valor ganado (EV)", width: 16, decimales: 0 },
        { header: "SPI", width: 7, decimales: 2 },
        { header: "Semáforo", width: 20 },
      ],
      filas: filas.map((f) => ({
        celdas: [
          dmaHora(f.tomadaEn), f.codigo, f.torre, f.piso, f.unidad, f.espacio, f.inspector, f.elementos, f.medidos, f.conPrograma,
          n(f.bac, f.bac > 0), n(f.pv, f.bac > 0), n(f.pctPlaneado, f.bac > 0), f.bac > 0 ? f.pctReal : null, n(f.ev, f.bac > 0), f.spi, SEMAFORO[f.semaforo].texto,
        ],
      })),
    },
    {
      titulo: "Elementos de cada foto",
      subtitulo: sub,
      hoja: "Elementos",
      columnas: [
        { header: "Fecha de la foto", width: 17 },
        { header: "Punto", width: 24 },
        { header: "Elemento", width: 26 },
        { header: "Clase", width: 14 },
        { header: "IFC GUID", width: 24 },
        { header: "Partida(s)", width: 32 },
        { header: "Inicio planeado", width: 12 },
        { header: "Fin planeado", width: 12 },
        { header: "Estado", width: 22 },
        { header: "De dónde viene el estado", width: 16 },
        { header: "Costo planeado", width: 14, decimales: 0 },
        { header: "Valor planeado (PV)", width: 14, decimales: 0 },
        { header: "% planeado", width: 10, decimales: 1 },
        { header: "% ejecución", width: 10, decimales: 1 },
        { header: "Valor ganado (EV)", width: 14, decimales: 0 },
        { header: "Semáforo", width: 20 },
      ],
      filas: filas.flatMap((f) =>
        (detalles[f.capturaId] ?? []).map((e) => ({
          celdas: [
            dmaHora(f.tomadaEn), f.codigo, e.nombre, e.clase, e.guid, e.partidas, dma(e.inicio), dma(e.fin),
            e.estado ? NOMBRE_ESTADO[e.estado] : "Sin estado validado", e.fuenteEstado ? FUENTE_TEXTO[e.fuenteEstado] : "",
            n(e.costo, e.costo > 0), n(e.pv, e.costo > 0), n(e.pctPlaneado, e.costo > 0), e.pctReal, n(e.ev, e.costo > 0), SEMAFORO[e.semaforo].texto,
          ],
        })),
      ),
    },
  ];
}

// ---------------------------------------------------------------- Fase 3: the photos' progress for a corte of Presupuesto

/** A validated state, as Presupuesto reads it from Inspección 360°. */
export interface ValidacionFoto {
  modelId: string;
  guid: string;
  estado: Estado;
  /** The % typed for En ejecución (bloque 14); absent or null: the weight chosen. */
  porcentaje?: number | null;
  capturaId: string | null;
  validadoEn: string;
}

/**
 * The state in force for an element at the end of a day: the last one validated from a ready photo
 * taken by then, or by hand by then. `fechaCaptura`: ready photos only (instant, ms).
 */
export function estadoAlDia(validaciones: ValidacionFoto[], fechaCaptura: Map<string, number>, dia: string): ValidacionFoto | null {
  const fin = Date.parse(`${dia}T23:59:59.999-05:00`);
  let mejor: { v: ValidacionFoto; cuando: number } | null = null;
  for (const v of validaciones) {
    const cuando = v.capturaId ? fechaCaptura.get(v.capturaId) : Date.parse(v.validadoEn);
    if (cuando === undefined || Number.isNaN(cuando) || cuando > fin) continue;
    if (!mejor || cuando > mejor.cuando || (cuando === mejor.cuando && v.validadoEn > mejor.v.validadoEn)) mejor = { v, cuando };
  }
  return mejor?.v ?? null;
}

/** What the photos say of a baseline task at a cut date. */
export interface AvanceTareaFotos {
  tareaId: string;
  /** % built of the elements measured in photos, weighted by their planned cost; null: none measured. */
  pct: number | null;
  /** Elements of the task with a state that says how much is built. */
  medidos: number;
  /** Elements of the task (in its place). */
  total: number;
  /** Share of the task's planned cost that was measured, 0 to 100. */
  cobertura: number;
}

/**
 * Each partida task of the baseline, by the photos: for each of its partidas, the elements in the
 * task's place, weighted by the task's cost of that partida shared by quantity (or by count), as the
 * cuadro de seguimiento does. Elements linked straight to the task by IFCGUID (`propios`) count too:
 * in their partida when they have one of the task's, else one each while the task has no partida
 * element (see elementosDeTarea). Only the measured elements make the %; the coverage says how much
 * of the task that is. Tasks without elements are left out.
 */
export function avanceDeFotos(
  base: LineaBaseDatos,
  elementos: ElementoPartida[],
  validaciones: ValidacionFoto[],
  fechaCaptura: Map<string, number>,
  dia: string,
  pesoEnEjecucion: number,
  propios: readonly ElementoActividad[] = [],
): AvanceTareaFotos[] {
  const porPartida = porPartidaDe(elementos);
  const propiosDe = new Map<string, ElementoActividad[]>();
  for (const e of propios) propiosDe.set(e.actividadId, [...(propiosDe.get(e.actividadId) ?? []), e]);
  const porGuid = new Map<string, ValidacionFoto[]>();
  for (const v of validaciones) porGuid.set(v.guid, [...(porGuid.get(v.guid) ?? []), v]);
  const pctDe = new Map<string, number | null>();
  const pctElemento = (guid: string) => {
    if (!pctDe.has(guid)) {
      const v = estadoAlDia(porGuid.get(guid) ?? [], fechaCaptura, dia);
      pctDe.set(guid, pctDeEstado(v?.estado, pesoEnEjecucion, v?.porcentaje));
    }
    return pctDe.get(guid)!;
  };
  const out: AvanceTareaFotos[] = [];
  for (const t of base.tareas) {
    if (t.tipo !== "partida") continue;
    let peso = 0;
    let pesoMedido = 0;
    let ganado = 0;
    const vistos = new Set<string>();
    const medidos = new Set<string>();
    const { partidas, sueltos } = elementosDeTarea(t, porPartida, propiosDe.get(t.id));
    for (const a of partidas) {
      const els = a.elementos;
      if (!els.length) continue;
      const porCantidad = els.some((e) => (e.cantidad ?? 0) > 0);
      const w = (e: ElementoPartida) => (porCantidad ? Math.max(e.cantidad ?? 0, 0) : 1);
      const total = els.reduce((s, e) => s + w(e), 0);
      if (!(total > 0)) continue;
      const costo = a.costo > 0 ? a.costo : 1;
      for (const e of els) {
        const we = (costo * w(e)) / total;
        vistos.add(e.ifcGuid);
        peso += we;
        const p = pctElemento(e.ifcGuid);
        if (p === null) continue;
        medidos.add(e.ifcGuid);
        pesoMedido += we;
        ganado += (we * p) / 100;
      }
    }
    // Linked only to the task (no cost): they weigh one each while no partida element did.
    const sinPartidas = peso <= EPS;
    for (const e of sueltos) {
      if (vistos.has(e.ifcGuid)) continue;
      vistos.add(e.ifcGuid);
      const we = sinPartidas ? 1 : 0;
      peso += we;
      const p = pctElemento(e.ifcGuid);
      if (p === null) continue;
      medidos.add(e.ifcGuid);
      pesoMedido += we;
      ganado += (we * p) / 100;
    }
    if (!vistos.size) continue;
    out.push({
      tareaId: t.id,
      pct: pesoMedido > EPS ? r2(Math.min((ganado / pesoMedido) * 100, 100)) : null,
      medidos: medidos.size,
      total: vistos.size,
      cobertura: peso > EPS ? r2((pesoMedido / peso) * 100) : 0,
    });
  }
  return out;
}

/**
 * The schedule's traffic light (Programación, phase 3 of the redesign): only to look at, never saved.
 * completa = 100 % validated; en_tiempo = on or ahead of the baseline at the date; atrasada = behind it;
 * por_iniciar = not due and not started; sin_medir = has elements but none validated; sin_vinculo = no
 * element of the model is linked to it.
 */
export type SemaforoGantt = "completa" | "en_tiempo" | "atrasada" | "por_iniciar" | "sin_medir" | "sin_vinculo";

export const SEMAFORO_GANTT: Record<SemaforoGantt, { texto: string; ayuda: string }> = {
  completa: { texto: "Completa", ayuda: "Todos sus elementos medidos están ejecutados y validados desde fotos validadas." },
  en_tiempo: { texto: "En ejecución", ayuda: "Lo validado va igual o por encima de lo planeado en la línea base a la fecha." },
  atrasada: { texto: "Atrasada", ayuda: "Lo validado va por debajo de lo planeado en la línea base a la fecha." },
  por_iniciar: { texto: "Por iniciar", ayuda: "Según la línea base todavía no debía empezar, y no ha empezado." },
  sin_medir: { texto: "Sin medir", ayuda: "Tiene elementos del modelo, pero ninguno con un estado validado desde una foto validada." },
  sin_vinculo: { texto: "Sin vínculo 3D", ayuda: "Ningún elemento del modelo está vinculado a sus partidas en su ubicación." },
};

/** A baseline activity with its traffic light at a date. */
export interface SemaforoTarea extends AvanceTareaFotos {
  /** % the baseline plans done by the end of the date. */
  pctPlaneado: number;
  semaforo: SemaforoGantt;
}

/** Each partida task of the baseline with the photos' % (see avanceDeFotos) against the % it plans by `dia`. */
export function semaforoProgramacion(base: LineaBaseDatos, avance: AvanceTareaFotos[], dia: string): SemaforoTarea[] {
  const h = new Medidor(base).hora(dia);
  const porTarea = new Map(avance.map((a) => [a.tareaId, a]));
  return base.tareas
    .filter((t) => t.tipo === "partida")
    .map((t) => {
      const pctPlaneado = r2(fraccionPlaneada(t, h) * 100);
      const a = porTarea.get(t.id);
      if (!a) return { tareaId: t.id, pct: null, medidos: 0, total: 0, cobertura: 0, pctPlaneado, semaforo: "sin_vinculo" as const };
      const s = semaforoDe(pctPlaneado, a.pct);
      const semaforo: SemaforoGantt =
        s === "terminado" ? "completa" : s === "atrasado" ? "atrasada" : s === "pendiente_por_iniciar" ? "por_iniciar" : s === "sin_medir" ? "sin_medir" : "en_tiempo";
      return { ...a, pctPlaneado, semaforo };
    });
}

/** The answer of Programación's traffic light. */
export interface SemaforoProgramacionResponse {
  fecha: string;
  pesoEnEjecucion: number;
  tareas: SemaforoTarea[];
  /** Why there is no light to show, when there is none. */
  aviso: string;
}

/** The answer of Presupuesto's «Leer el avance de las fotos 360°». */
export interface AvanceFotosResponse {
  fecha: string;
  pesoEnEjecucion: number;
  tareas: AvanceTareaFotos[];
  /** Why there is nothing to propose, when there is nothing. */
  aviso: string;
}
