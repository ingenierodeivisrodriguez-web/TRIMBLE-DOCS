"use client";

// «Curva S» of Seguimiento de obra (Fase 1, 09-12-2026): the earned value of every model element in
// the Presupuesto's baseline, over time, with the indicators at a cut date. The server sends each
// element once; period, cut date, weight and $ / % are recomputed here (lib/inspeccion-360/curvaS.ts).
// Fase 3 (09-12-2026): «Qué medir» (Disciplina › Categoría › Familia › Elemento), «Agrupar por»
// (bands of the chart and rows of the table), tower and floor filters, measuring in quantity, a click
// on a point lists the elements that moved forward, «Por nivel / piso», and «Resaltar en el modelo 3D».

import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { I360Api } from "../../lib/inspeccion-360/client";
import {
  avanzaronEntre,
  calcularCurvaS,
  claveUnidad,
  type CurvaSResponse,
  type ElementoCurva,
  enCantidad,
  indicadoresCurva,
  lecturaSpi,
  PERIODICIDADES,
  type Periodicidad,
  type PuntoCurva,
  serieGanada,
  tablasCurvaS,
  unidadesDe,
} from "../../lib/inspeccion-360/curvaS";
import {
  AGRUPACIONES,
  type Agrupar,
  agruparCurva,
  arbolCurva,
  bandasCurva,
  coloresDeGrupos,
  contextoCurva,
  estadoMarca,
  etiquetaNivel,
  filtrarCurva,
  marcar,
  NOMBRE_CATEGORIA,
  nombreTorreCurva,
  pisosDe,
  SIGUIENTE,
  SIN_LEER,
  soloEstos,
  torresDe,
} from "../../lib/inspeccion-360/curvaSGrupos";
import { CLAVE_PESO, PESOS_EN_EJECUCION } from "../../lib/inspeccion-360/seguimiento";
import type { RefElemento } from "../../lib/inspeccion-360/types";
import { fechaCorta, sumarDias } from "../../lib/presupuesto/calendario";
import { compacto, FechaCampo } from "../presupuesto/ProgramacionDialogs";
import { linkButton, message, Notice } from "../presupuesto/ui";
import CurvaSArbol from "./CurvaSArbol";
import CurvaSNiveles from "./CurvaSNiveles";
import { BarraAvance, Casilla, estadoGrupo, formato, type Formato, num1, pctTexto, Segmentos, spiTexto } from "./curvaSUi";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 9px", background: "#fff" };
const CLAVE_PERIODO = "i360-curva-periodo";
const CLAVE_AGRUPAR = "i360-curva-agrupar";
const AZUL = "#1f4e9c";
const VERDE = "#2e7d32";
const ROJO = "#d32f2f";
/** The elements a view for the 3D viewer can carry (as many as Control de Obra's). */
const MAX_VISTA = 5000;
const MAX_FILAS = 100;
const MAX_AVANCES = 200;

type Medir = "valor" | "pct" | "cantidad";

/** "2026-10-07" as a time on the chart's axis. */
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const deMs = (x: number) => new Date(x).toISOString().slice(0, 10);

function periodoGuardado(): Periodicidad {
  const v = typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_PERIODO) : null;
  return v === "semana" || v === "mes" || v === "quincena" ? v : "quincena";
}
function agruparGuardado(): Agrupar {
  const v = typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_AGRUPAR) : null;
  return AGRUPACIONES.some(([a]) => a === v) ? (v as Agrupar) : "disciplina";
}

/** First days of month between two dates, at most about eight of them. */
function marcasMes(desde: number, hasta: number): number[] {
  const out: number[] = [];
  const d = new Date(desde);
  let y = d.getUTCFullYear();
  let m = d.getUTCMonth() + (d.getUTCDate() > 1 ? 1 : 0);
  for (let n = 0; n < 600; n++) {
    const t = Date.UTC(y + Math.floor(m / 12), m % 12, 1, 12);
    if (t > hasta) break;
    out.push(t);
    m++;
  }
  const paso = Math.max(1, Math.ceil(out.length / 8));
  return out.filter((_, i) => i % paso === 0);
}

/** A round step for about `n` ticks up to `max` (1, 2, 2.5 or 5 × 10^k). */
function pasoRedondo(max: number, n = 5): number {
  const crudo = max / n;
  if (!(crudo > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(crudo));
  const f = crudo / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

/** Axis labels must not break at their spaces. */
const sinCorte = (t: string) => t.replace(/ /g, " ");

/** The projected finish's label, below and to the left of its dot (so it is not cut at the edge). */
function EtiquetaFin({ viewBox, texto }: { viewBox?: { x: number; y: number }; texto: string }) {
  if (!viewBox) return null;
  return (
    <text x={viewBox.x + 8} y={viewBox.y + 26} textAnchor="end" fontSize={11} fontWeight={600} fill={VERDE} stroke="#fff" strokeWidth={4} paintOrder="stroke">
      {texto}
    </text>
  );
}

function Tarjeta({ titulo, valor, sub, color, ayuda, children }: { titulo: string; valor: string; sub?: string; color?: string; ayuda?: string; children?: React.ReactNode }) {
  return (
    <div title={ayuda} style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: "7px 10px", background: "#fff", minWidth: 0 }}>
      <div style={{ fontSize: 11, color: "var(--tc-gray-500)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{titulo}</div>
      <div style={{ fontSize: 17, fontWeight: 700, color: color ?? "var(--tc-gray-900, #202124)", lineHeight: 1.25 }}>{valor}</div>
      {sub && <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>{sub}</div>}
      {children}
    </div>
  );
}

function Leyenda({ trazo, color, texto }: { trazo: string; color: string; texto: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, whiteSpace: "nowrap" }}>
      <svg width="26" height="8" aria-hidden="true">
        <line x1="1" y1="4" x2="25" y2="4" stroke={color} strokeWidth={trazo === "fill" ? 7 : 2.5} strokeDasharray={trazo === "fill" ? undefined : trazo} strokeOpacity={trazo === "fill" ? 0.45 : 1} />
      </svg>
      {texto}
    </span>
  );
}

interface FilaGrafica {
  x: number;
  pv: number;
  ev: number | null;
  proyeccion: number | null;
  p: PuntoCurva | null;
  /** Each band's earned value (not scaled), up to the cut. */
  g: number[] | null;
  /** Each band as a range [bottom, top] on the axis: b0, b1… */
  [banda: `b${number}`]: [number, number] | null;
}

interface Banda {
  etiqueta: string;
  color: string;
}

function Detalle({ active, payload, bac, fmt, bandas }: { active?: boolean; payload?: { payload: FilaGrafica }[]; bac: number; fmt: Formato; bandas: Banda[] }) {
  const f = active ? payload?.[0]?.payload : undefined;
  if (!f?.p) return null;
  const p = f.p;
  const linea = (color: string, texto: string, v: number | null) =>
    v === null ? null : (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
        <span style={{ color }}>● {texto}</span>
        <b>
          {fmt.completo(v)} · {bac > 0 ? pctTexto((v / bac) * 100) : "—"}
        </b>
      </div>
    );
  return (
    <div style={{ background: "#fff", border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: "8px 10px", fontSize: 12, boxShadow: "0 2px 8px rgba(0,0,0,.15)", minWidth: 240, maxWidth: 340 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {p.etiqueta}
        {p.desde ? <span style={{ fontWeight: 400, color: "var(--tc-gray-500)" }}> · {fechaCorta(p.desde)} a {fechaCorta(p.fecha)}</span> : null}
      </div>
      {linea(AZUL, "Planeado", p.pv)}
      {linea(VERDE, "Ganado", p.ev)}
      {bandas.length > 1 &&
        f.g?.map((v, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 14, paddingLeft: 12, color: "var(--tc-gray-700)" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              <span style={{ color: bandas[i].color }}>■</span> {bandas[i].etiqueta}
            </span>
            <span>{fmt.completo(v)}</span>
          </div>
        ))}
      {p.tipo !== "corte" && linea("#558b2f", "Proyección", p.proyeccion)}
      {p.ev !== null && (
        <div style={{ marginTop: 4, color: "var(--tc-gray-700)" }}>
          SPI <b>{p.pv > 0 ? spiTexto(p.ev / p.pv) : "—"}</b>
          {p.avanzaron !== null && ` · ${p.avanzaron} ${p.avanzaron === 1 ? "elemento avanzó" : "elementos avanzaron"} en el periodo`}
        </div>
      )}
      {p.medidos !== null && <div style={{ color: "var(--tc-gray-500)" }}>{p.medidos} con estado medible a esa fecha</div>}
      {p.ev !== null && Boolean(p.avanzaron) && <div style={{ marginTop: 4, color: "#0063a3", fontWeight: 600 }}>Clic: ver esos elementos y resaltarlos en el modelo →</div>}
    </div>
  );
}

export interface PropsCurvaS {
  api: I360Api;
  proyecto: string;
  peso: number;
  alCambiarPeso: (peso: number) => void;
  /**
   * Leaves some elements for this person's 3D viewer and opens it: resolves with what to tell them
   * (rejects with the reason). Absent: «Resaltar en el modelo 3D» is not offered.
   */
  alResaltar?: (titulo: string, elementos: RefElemento[]) => Promise<string>;
}

export default function CurvaS({ api, proyecto, peso, alCambiarPeso, alResaltar }: PropsCurvaS) {
  const [datos, setDatos] = useState<CurvaSResponse | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [periodicidad, setPeriodicidad] = useState<Periodicidad>("quincena");
  const [corte, setCorte] = useState<string | null>(null);
  const [medir, setMedir] = useState<Medir>("valor");
  const [unidadElegida, setUnidadElegida] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [verTabla, setVerTabla] = useState(false);
  const [agrupar, setAgrupar] = useState<Agrupar>("disciplina");
  const [torre, setTorre] = useState<string | null>(null);
  const [piso, setPiso] = useState<string | null>(null);
  const [torreNiveles, setTorreNiveles] = useState<string | null>(null);
  // The elements left out of what is measured (by IFC GUID): new elements come in marked.
  const [fuera, setFuera] = useState<Set<string>>(() => new Set());
  const [puntoElegido, setPuntoElegido] = useState<string | null>(null);
  const [resaltando, setResaltando] = useState(false);
  // The answer to «Resaltar en el modelo 3D», shown only while it still describes what is on screen.
  const [nota, setNota] = useState<{ donde: "arbol" | "periodo"; kind: "info" | "error"; text: string; de: readonly ElementoCurva[]; punto: string | null } | null>(null);

  useEffect(() => {
    setPeriodicidad(periodoGuardado());
    setAgrupar(agruparGuardado());
  }, []);

  const cargar = useCallback(async () => {
    setError("");
    setCargando(true);
    try {
      setDatos(await api.curvaS());
    } catch (e) {
      setError(message(e));
    } finally {
      setCargando(false);
    }
  }, [api]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const elegirAgrupar = (a: Agrupar) => {
    window.localStorage.setItem(CLAVE_AGRUPAR, a);
    setAgrupar(a);
  };

  const base = datos?.lineaBase ?? null;
  const corteUsado = corte ?? datos?.hoy ?? "";
  const op = useMemo(() => ({ periodicidad, corte: corteUsado, peso }), [periodicidad, corteUsado, peso]);
  const todos = useMemo(() => datos?.elementos ?? [], [datos]);
  const ctx = useMemo(() => contextoCurva(datos ?? { elementos: [], modelos: [], torres: [] }), [datos]);
  const torres = useMemo(() => torresDe(todos), [todos]);
  const pisos = useMemo(() => pisosDe(todos, torre), [todos, torre]);
  const universo = useMemo(() => filtrarCurva(todos, torre, piso), [todos, torre, piso]);
  const marcados = useMemo(() => universo.filter((e) => !fuera.has(e.guid)), [universo, fuera]);
  const unidades = useMemo(() => unidadesDe(marcados), [marcados]);
  const unidad = medir === "cantidad" ? (unidades.find((u) => claveUnidad(u.unidad) === claveUnidad(unidadElegida ?? ""))?.unidad ?? unidades[0]?.unidad ?? null) : null;
  const medirUsado: Medir = medir === "cantidad" && !unidad ? "valor" : medir;
  const fmt = useMemo(() => formato(unidad), [unidad]);
  const aMedida = useCallback((els: ElementoCurva[]) => (unidad ? enCantidad(els, unidad) : els), [unidad]);
  const medidos = useMemo(() => aMedida(marcados), [aMedida, marcados]);
  const curva = useMemo(() => (base && medidos.length && corteUsado ? calcularCurvaS(base, medidos, op) : null), [base, medidos, op, corteUsado]);
  const ind = curva?.indicadores ?? null;
  const bac = ind?.bac ?? 0;
  const escala = useCallback((v: number | null) => (v === null ? null : medirUsado === "pct" ? (bac > 0 ? (v / bac) * 100 : 0) : v), [medirUsado, bac]);
  const porGuid = useMemo(() => new Map(todos.map((e) => [e.guid, e])), [todos]);
  const costoTotal = useMemo(() => todos.reduce((s, e) => s + e.aportes.reduce((x, a) => x + a[0], 0), 0), [todos]);

  // Groups: the bands of the chart (what is marked) and the rows of the table (everything the filter shows).
  const colores = useMemo(() => coloresDeGrupos(todos, agrupar, ctx), [todos, agrupar, ctx]);
  const bandas = useMemo(() => (curva ? bandasCurva(agruparCurva(medidos, agrupar, ctx, colores)) : []), [curva, medidos, agrupar, ctx, colores]);
  const fechasEv = useMemo(() => (curva ? curva.puntos.filter((p) => p.ev !== null).map((p) => p.fecha) : []), [curva]);
  const series = useMemo(() => (bandas.length > 1 ? bandas.map((b) => serieGanada(b.elementos, fechasEv, peso)) : []), [bandas, fechasEv, peso]);
  const todosGrupos = useMemo(() => agruparCurva(universo, agrupar, ctx, colores), [universo, agrupar, ctx, colores]);
  // In quantity, a group with nothing measured in that unit (walls when adding up m³) has no row.
  const grupos = useMemo(() => (unidad ? todosGrupos.filter((g) => aMedida(g.elementos).length > 0) : todosGrupos), [todosGrupos, unidad, aMedida]);
  const filasGrupo = useMemo(
    () =>
      base && corteUsado
        ? grupos.slice(0, MAX_FILAS).map((g) => {
            const marca = estadoMarca(g.elementos, fuera);
            const m = g.elementos.filter((e) => !fuera.has(e.guid));
            return { g, marca, ind: indicadoresCurva(base, aMedida(marca === "nada" ? g.elementos : m), op) };
          })
        : [],
    [base, corteUsado, grupos, fuera, aMedida, op],
  );
  const arbol = useMemo(() => arbolCurva(universo, ctx), [universo, ctx]);

  const filas = useMemo((): FilaGrafica[] => {
    if (!curva || !base) return [];
    const primero = curva.puntos[0];
    const inicio = primero?.desde && primero.desde < base.inicio ? primero.desde : base.inicio;
    const conBandas = series.length > 1;
    const rangos = (vals: number[] | null) => {
      const out: Record<`b${number}`, [number, number] | null> = {};
      let acum = 0;
      series.forEach((_, i) => {
        if (!vals) out[`b${i}`] = null;
        else {
          const lo = escala(acum)!;
          acum += vals[i];
          out[`b${i}`] = [lo, escala(acum)!];
        }
      });
      return out;
    };
    const conEv = corteUsado >= inicio;
    const origen: FilaGrafica = { x: ms(inicio), pv: 0, ev: conEv ? 0 : null, proyeccion: null, p: null, g: null, ...(conBandas ? rangos(conEv ? series.map(() => 0) : null) : {}) };
    return [
      origen,
      ...curva.puntos
        .filter((p) => p.fecha > inicio)
        .map((p) => {
          const k = fechasEv.indexOf(p.fecha);
          const g = conBandas && k >= 0 ? series.map((s) => s[k]) : null;
          return { x: ms(p.fecha), pv: escala(p.pv)!, ev: escala(p.ev), proyeccion: escala(p.proyeccion), p, g, ...(conBandas ? rangos(g) : {}) };
        }),
    ];
  }, [curva, base, corteUsado, escala, series, fechasEv]);

  const tope = medirUsado === "pct" ? 100 : bac;
  const maxY = Math.max(tope, ...filas.map((f) => Math.max(f.pv, f.ev ?? 0, f.proyeccion ?? 0))) * 1.06 || 1;
  const x0 = filas[0]?.x ?? 0;
  const x1 = filas.at(-1)?.x ?? 1;
  const marcas = useMemo(() => marcasMes(x0, x1), [x0, x1]);
  const ticksPct = [0, 0.25, 0.5, 0.75, 1].map((k) => k * tope);
  const paso = pasoRedondo(maxY);
  const ticksV = Array.from({ length: Math.floor(maxY / paso + 1e-9) + 1 }, (_, k) => k * paso);
  const enCorte = curva?.puntos.find((p) => p.tipo === "corte") ?? null;
  const spi = ind ? lecturaSpi(ind.spi, ind.terminada) : null;
  const etiquetaY = (v: number) => sinCorte(medirUsado === "pct" ? `${Math.round(v)} %` : unidad ? `${compacto.format(v)} ${unidad}` : `$ ${compacto.format(v)}`);

  // The point clicked: the elements that moved forward since the previous date of the curve.
  const elegido = curva?.puntos.find((p) => p.fecha === puntoElegido && p.ev !== null) ?? null;
  const previo = elegido ? (fechasEv.filter((f) => f < elegido.fecha).at(-1) ?? null) : null;
  const avances = useMemo(() => (elegido ? avanzaronEntre(medidos, previo, elegido.fecha, peso) : []), [elegido, medidos, previo, peso]);

  const sinLeer = useMemo(() => todos.filter((e) => !e.leido).length, [todos]);
  const sugeridas = (datos?.modelos ?? []).filter((m) => m.sugerida).length;
  const sinDisciplina = (datos?.modelos ?? []).filter((m) => !m.disciplina).length;
  const etiquetaAgrupar = AGRUPACIONES.find(([a]) => a === agrupar)?.[1] ?? "";
  const siguiente = SIGUIENTE[agrupar];
  const filtroTexto = [torre !== null ? nombreTorreCurva(torre, ctx) : "", piso !== null ? piso || "Sin piso" : ""].filter(Boolean).join(" · ");

  async function resaltar(titulo: string, elementos: ElementoCurva[], donde: "arbol" | "periodo") {
    if (!alResaltar) return;
    setResaltando(true);
    setNota(null);
    try {
      const texto = await alResaltar(titulo, elementos.slice(0, MAX_VISTA).map((e) => ({ modelId: e.modelId, guid: e.guid })));
      const recortado = elementos.length > MAX_VISTA ? ` Se enviaron los primeros ${MAX_VISTA.toLocaleString("es-CO")} de ${elementos.length.toLocaleString("es-CO")}.` : "";
      setNota({ donde, kind: "info", text: texto + recortado, de: medidos, punto: puntoElegido });
    } catch (e) {
      setNota({ donde, kind: "error", text: message(e), de: medidos, punto: puntoElegido });
    } finally {
      setResaltando(false);
    }
  }

  async function exportar() {
    if (!curva || !base) return;
    setExportando(true);
    setError("");
    try {
      const { exportarExcel, nombreSeguro } = await import("../../lib/presupuesto/excel");
      const marcado = [filtroTexto, fuera.size && marcados.length < universo.length ? `${marcados.length.toLocaleString("es-CO")} de ${universo.length.toLocaleString("es-CO")} elementos marcados` : ""].filter(Boolean).join(" · ");
      const filasExcel = filasGrupo.filter((f) => f.marca !== "nada").map((f) => ({ etiqueta: f.g.etiqueta, indicadores: f.ind }));
      await exportarExcel(
        tablasCurvaS(base, curva, op, proyecto, { marcado, grupos: { titulo: `Por ${etiquetaAgrupar.toLowerCase()}`, filas: filasExcel }, ...(unidad ? { unidad } : {}) }),
        `${nombreSeguro(`Curva S ${proyecto}`)} ${fechaCorta(op.corte)}.xlsx`,
      );
    } catch (e) {
      setError(`No se pudo exportar: ${message(e)}`);
    } finally {
      setExportando(false);
    }
  }

  const etiquetaControl: React.CSSProperties = { fontSize: 11, color: "var(--tc-gray-500)", marginBottom: 3 };
  const selector: React.CSSProperties = { fontSize: 13, padding: "4px 6px", fontFamily: "inherit", height: 30, maxWidth: 170 };
  const notaEn = (donde: "arbol" | "periodo") =>
    nota?.donde === donde && nota.de === medidos && (donde === "arbol" || nota.punto === puntoElegido) ? (
      <Notice kind={nota.kind} style={{ marginTop: 6, fontSize: 12 }}>
        {nota.text}
      </Notice>
    ) : null;
  const celda: React.CSSProperties = { padding: "3px 6px", textAlign: "right", whiteSpace: "nowrap" };
  const torreCard = torreNiveles && torres.includes(torreNiveles) ? torreNiveles : torre !== null && torres.includes(torre) ? torre : (torres[0] ?? null);
  const marcadosTodos = useMemo(() => aMedida(todos.filter((e) => !fuera.has(e.guid))), [aMedida, todos, fuera]);
  const noLeidosMarcados = useMemo(() => marcados.filter((e) => !e.leido).length, [marcados]);

  return (
    <div style={{ marginTop: 8 }}>
      {base && (
        <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "0 0 8px" }}>
          Línea base «{base.nombre}» ({fechaCorta(base.inicio)} a {fechaCorta(base.fin)}) · valores del Presupuesto repartidos entre los elementos del modelo por su cantidad · ganado según los estados validados en las fotos 360° (o a mano).
        </p>
      )}
      {error && <Notice kind="error" style={{ marginBottom: 8 }}>{error}</Notice>}
      {datos?.aviso && <Notice kind="warning" style={{ marginBottom: 8 }}>{datos.aviso}</Notice>}
      {!datos && !error && <p style={{ fontSize: 12 }}>Calculando la curva S…</p>}
      {base && todos.length > 0 && (sinLeer > 0 || sugeridas > 0 || sinDisciplina > 0) && (
        <Notice kind="info" style={{ marginBottom: 8, fontSize: 12 }}>
          {sinLeer > 0 && (
            <>
              {sinLeer.toLocaleString("es-CO")} de {todos.length.toLocaleString("es-CO")} elementos aún no se han leído del modelo: quedan en «{SIN_LEER}», sin categoría, familia ni piso.{" "}
            </>
          )}
          {sugeridas > 0 && <>{sugeridas === 1 ? "Un modelo toma" : `${sugeridas} modelos toman`} la disciplina del nombre de su archivo. </>}
          {sinDisciplina > 0 && <>{sinDisciplina === 1 ? "Un modelo no tiene" : `${sinDisciplina} modelos no tienen`} disciplina. </>}
          Revíselo en el visor 3D, en el panel Inspección 360°: ⚙ Configuración › «Datos del modelo».
        </Notice>
      )}

      {base && datos && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "flex-end", padding: "8px 10px", border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#f7f9fc" }}>
          {torres.length > 0 && (
            <>
              <div>
                <div style={etiquetaControl}>Torre</div>
                <select
                  value={torre ?? ""}
                  onChange={(e) => {
                    const t = e.target.value || null;
                    setTorre(t);
                    if (piso !== null && !pisosDe(todos, t).includes(piso)) setPiso(null);
                  }}
                  style={selector}
                >
                  <option value="">Todas ({torres.length})</option>
                  {torres.map((t) => (
                    <option key={t} value={t}>
                      {nombreTorreCurva(t, ctx)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div style={etiquetaControl}>Nivel / piso</div>
                <select value={piso === null ? "*" : piso} onChange={(e) => setPiso(e.target.value === "*" ? null : e.target.value)} style={selector}>
                  <option value="*">Todos ({pisos.filter(Boolean).length})</option>
                  {[...pisos].reverse().filter(Boolean).concat(pisos.includes("") ? [""] : []).map((p) => (
                    <option key={p || "-"} value={p}>
                      {p || "Sin piso"}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          <div>
            <div style={etiquetaControl}>Medir en</div>
            <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              <Segmentos
                label="Medir en"
                value={medirUsado}
                opciones={[
                  ["valor", "$ Valor"],
                  ["pct", "% avance"],
                  ["cantidad", "Cantidad", unidades.length ? undefined : "Lo marcado no tiene cantidades: sus partidas no miden los elementos del modelo (Presupuesto → memoria de cantidades)."],
                ]}
                onChange={setMedir}
              />
              {medirUsado === "cantidad" && unidades.length > 1 && (
                <select value={unidad ?? ""} onChange={(e) => setUnidadElegida(e.target.value)} style={{ ...selector, maxWidth: 110 }} aria-label="Unidad" title="Lo marcado se mide en varias unidades: escoja cuál sumar">
                  {unidades.map((u) => (
                    <option key={u.unidad} value={u.unidad}>
                      {u.unidad}
                    </option>
                  ))}
                </select>
              )}
            </span>
          </div>
          <div>
            <div style={etiquetaControl}>Cada</div>
            <Segmentos
              label="Periodo"
              value={periodicidad}
              opciones={PERIODICIDADES}
              onChange={(v) => {
                window.localStorage.setItem(CLAVE_PERIODO, v);
                setPeriodicidad(v);
              }}
            />
          </div>
          <div>
            <div style={etiquetaControl}>
              Fecha de corte{" "}
              {corte !== null && corte !== datos.hoy && (
                <button type="button" style={{ ...linkButton, fontSize: 11, padding: 0, color: "#0063a3" }} onClick={() => setCorte(null)} title="Volver a la fecha de hoy">
                  (hoy)
                </button>
              )}
            </div>
            <FechaCampo id="i360-curva-corte" value={corteUsado || null} onChange={(f) => f && setCorte(f)} width={130} />
          </div>
          <div>
            <div style={etiquetaControl} title="Cuánto vale un elemento «En ejecución» al que no se le escribió el % ejecutado">«En ejecución» vale</div>
            <select
              value={peso}
              onChange={(e) => {
                const v = Number(e.target.value);
                window.localStorage.setItem(CLAVE_PESO, String(v));
                alCambiarPeso(v);
              }}
              style={selector}
            >
              {PESOS_EN_EJECUCION.map((p) => (
                <option key={p} value={p}>
                  % escrito (o {p} %)
                </option>
              ))}
            </select>
          </div>
          <span style={{ flex: 1 }} />
          <span style={{ display: "flex", gap: 4 }}>
            <button style={boton} onClick={exportar} disabled={exportando || !curva} title="Descarga en Excel los valores de cada periodo, los indicadores al corte y la tabla por grupo">
              {exportando ? "⏳ Excel" : "⬇ Excel"}
            </button>
            <button style={boton} onClick={cargar} disabled={cargando} title="Volver a leer el Presupuesto, los estados validados y los datos del modelo">
              {cargando ? "⏳" : "↻"}
            </button>
          </span>
        </div>
      )}
      {medirUsado === "cantidad" && unidad && (
        <p style={{ fontSize: 11.5, color: "var(--tc-gray-600)", margin: "6px 0 0" }}>
          Midiendo en <b>{unidad}</b>: solo las partidas medidas en {unidad} ({medidos.length.toLocaleString("es-CO")} de {marcados.length.toLocaleString("es-CO")} elementos marcados). El SPI y las fechas salen de esas cantidades.
        </p>
      )}
      {filtroTexto && noLeidosMarcados === 0 && sinLeer > 0 && (
        <p style={{ fontSize: 11.5, color: "var(--tc-gray-600)", margin: "6px 0 0" }}>Con el filtro de torre o piso quedan por fuera los {sinLeer.toLocaleString("es-CO")} elementos sin leer del modelo.</p>
      )}

      {base && datos && !todos.length && !datos.aviso && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>No hay elementos del modelo en las partidas de la línea base.</p>}
      {base && corteUsado && corteUsado < base.inicio && (
        <Notice kind="info" style={{ marginTop: 8 }}>
          La fecha de corte es anterior al inicio de la línea base ({fechaCorta(base.inicio)}): todavía no había nada planeado.
        </Notice>
      )}

      {base && todos.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-start", marginTop: 10 }}>
          <div style={{ flex: "1 1 280px", maxWidth: 340, minWidth: 250 }}>
            <CurvaSArbol
              nodos={arbol}
              fuera={fuera}
              onFuera={setFuera}
              agrupar={agrupar}
              onAgrupar={elegirAgrupar}
              costoTotal={costoTotal}
              onResaltar={alResaltar ? () => resaltar(filtroTexto ? `Lo marcado (${filtroTexto})` : "Lo marcado", marcados, "arbol") : undefined}
              resaltando={resaltando}
              nota={notaEn("arbol")}
            />
          </div>
          <div style={{ flex: "999 1 560px", minWidth: 0 }}>
            {!curva && <Notice kind="info">No hay nada marcado para medir{medirUsado === "cantidad" ? ` en ${unidad}` : ""}: marque algo en «Qué medir» o quite el filtro.</Notice>}
            {curva && ind && spi && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                  <Tarjeta
                    titulo={unidad ? "Cantidad de lo marcado" : "Presupuesto de lo marcado"}
                    valor={fmt.completo(ind.bac)}
                    sub={unidad ? `${ind.elementos.toLocaleString("es-CO")} elementos` : `de ${fmt.completo(costoTotal)} de los elementos vinculados (${fmt.completo(base.total)} en la línea base)`}
                    ayuda="Costo planeado de los elementos marcados en «Qué medir» (con el filtro de torre y piso). Las partidas sin elementos del modelo (preliminares, administración…) quedan por fuera."
                  />
                  <Tarjeta titulo={`Planeado al ${fechaCorta(ind.corte)}`} valor={fmt.completo(ind.pv)} sub={`${pctTexto(ind.pctPlaneado)} de lo marcado`} />
                  <Tarjeta titulo={unidad ? "Ejecutado" : "Valor ganado"} valor={fmt.completo(ind.ev)} sub={`${pctTexto(ind.pctGanado)} · ${ind.ejecutados} ${ind.ejecutados === 1 ? "elemento ejecutado" : "elementos ejecutados"}`} />
                  <Tarjeta titulo={unidad ? "SPI (ejecutado ÷ planeado)" : "SPI (ganado ÷ planeado)"} valor={spiTexto(ind.spi)} color={spi.color}>
                    <span style={{ display: "inline-block", marginTop: 2, fontSize: 11, fontWeight: 600, color: spi.color, background: spi.fondo, borderRadius: 10, padding: "1px 7px" }}>{spi.texto}</span>
                  </Tarjeta>
                  <Tarjeta
                    titulo="Variación de cronograma"
                    valor={`${ind.sv < 0 ? "− " : ind.sv > 0 ? "+ " : ""}${fmt.completo(Math.abs(ind.sv))}`}
                    color={ind.sv < -0.005 ? ROJO : ind.sv > 0.005 ? "#0b57d0" : undefined}
                    sub={ind.terminada ? "Terminado" : ind.svDias === null ? "—" : ind.svDias === 0 ? "Al día" : `≈ ${num1(Math.abs(ind.svDias)).replace(",0", "")} ${Math.abs(ind.svDias) === 1 ? "día hábil" : "días hábiles"} de ${ind.svDias < 0 ? "atraso" : "adelanto"}`}
                    ayuda="Ganado menos planeado; en días, por cronograma ganado: cuándo planeaba la línea base tener hecho lo que se ganó, frente a la fecha de corte."
                  />
                  <Tarjeta
                    titulo="Terminación proyectada"
                    valor={ind.finEstimado ? fechaCorta(ind.finEstimado) : "—"}
                    color={ind.diasFrenteAFin !== null && ind.diasFrenteAFin > 0 ? ROJO : undefined}
                    sub={
                      ind.terminada
                        ? "Todo ejecutado"
                        : ind.finEstimado && ind.diasFrenteAFin !== null
                          ? ind.diasFrenteAFin === 0
                            ? `igual al fin de la línea base`
                            : `${ind.diasFrenteAFin > 0 ? "+" : "−"}${Math.abs(ind.diasFrenteAFin)} días frente al ${fechaCorta(base.fin)}`
                          : "Sin ritmo para proyectar todavía"
                    }
                    ayuda="Al ritmo actual: la línea base estirada por el SPI del cronograma ganado (lo ganado frente al tiempo transcurrido)."
                  />
                </div>
                <p style={{ fontSize: 11.5, color: "var(--tc-gray-600)", margin: "6px 0 0" }}>
                  <b>Cobertura:</b> {fmt.completo(ind.costoEnPuntos)} de {fmt.completo(ind.bac)} de lo marcado está en puntos 360° ({bac > 0 ? pctTexto((ind.costoEnPuntos / bac) * 100) : "—"}; {ind.enPuntos} de {ind.elementos} elementos). Con estado medible al corte: {fmt.completo(ind.costoMedido)} ({ind.medidos} elementos). Lo que no tiene estado validado cuenta 0 en lo ganado.
                </p>

                <div style={{ marginTop: 10, border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#fff", padding: "8px 8px 2px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", alignItems: "center", padding: "0 4px 4px" }}>
                    <b style={{ fontSize: 13, marginRight: "auto" }}>Curva S · {unidad ? `cantidad ejecutada (${unidad})` : "valor ganado"} de lo marcado</b>
                    <Leyenda trazo="6 4" color={AZUL} texto="Planeado (línea base)" />
                    <Leyenda trazo="0" color={VERDE} texto="Ganado (estados validados)" />
                    <Leyenda trazo="2 4" color={VERDE} texto="Proyección al ritmo actual" />
                    {series.length > 1 && bandas.map((b) => <Leyenda key={b.clave} trazo="fill" color={b.color} texto={b.etiqueta} />)}
                  </div>
                  <div style={{ height: 380 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={filas}
                        margin={{ top: 22, right: 8, bottom: 4, left: 8 }}
                        style={{ cursor: "pointer" }}
                        onClick={(s) => {
                          const x = Number(s?.activeLabel);
                          const f = filas.find((r) => r.x === x) ?? filas[Number(s?.activeTooltipIndex ?? s?.activeIndex)];
                          if (f?.p && f.p.ev !== null) setPuntoElegido(f.p.fecha === puntoElegido ? null : f.p.fecha);
                        }}
                      >
                        <CartesianGrid stroke="#eef1f5" />
                        <XAxis dataKey="x" type="number" scale="time" domain={[x0, x1]} ticks={marcas} tickFormatter={(v: number) => fechaCorta(deMs(v))} tick={{ fontSize: 11 }} />
                        <YAxis yAxisId="v" domain={[0, maxY]} ticks={ticksV} tick={{ fontSize: 11 }} width={medirUsado === "pct" ? 48 : 80} tickFormatter={etiquetaY} />
                        <YAxis yAxisId="p" orientation="right" hide={medirUsado === "pct"} domain={[0, maxY]} ticks={ticksPct} tick={{ fontSize: 11 }} width={48} tickFormatter={(v: number) => sinCorte(`${Math.round((v / (tope || 1)) * 100)} %`)} />
                        <Tooltip content={<Detalle bac={bac} fmt={fmt} bandas={series.length > 1 ? bandas : []} />} />
                        <ReferenceLine yAxisId="v" y={tope} stroke="#9aa0a6" strokeDasharray="2 3" label={{ value: medirUsado === "pct" ? "100 %" : `100 % = ${fmt.completo(bac)}`, position: "insideTopLeft", fontSize: 10.5, fill: "#5f6368" }} />
                        <ReferenceLine yAxisId="v" x={ms(base.fin)} stroke="#9aa0a6" strokeDasharray="4 3" label={{ value: `Fin línea base ${fechaCorta(base.fin)}`, position: "insideBottomRight", fontSize: 10.5, fill: "#5f6368" }} />
                        {series.length > 1 ? (
                          bandas.map((b, i) => <Area key={b.clave} yAxisId="v" type="monotone" dataKey={`b${i}`} stroke="none" fill={b.color} fillOpacity={0.4} connectNulls={false} isAnimationActive={false} activeDot={false} />)
                        ) : (
                          <Area yAxisId="v" type="monotone" dataKey="ev" stroke="none" fill={VERDE} fillOpacity={0.13} connectNulls={false} isAnimationActive={false} activeDot={false} />
                        )}
                        <Line yAxisId="v" type="monotone" dataKey="pv" stroke={AZUL} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                        <Line yAxisId="p" type="monotone" dataKey="pv" stroke="none" dot={false} activeDot={false} legendType="none" isAnimationActive={false} />
                        <Line yAxisId="v" type="monotone" dataKey="proyeccion" stroke={VERDE} strokeWidth={2} strokeDasharray="2 4" dot={false} connectNulls={false} isAnimationActive={false} />
                        <Line yAxisId="v" type="monotone" dataKey="ev" stroke={VERDE} strokeWidth={2.5} dot={{ r: 3, fill: "#fff", strokeWidth: 2 }} activeDot={{ r: 6 }} connectNulls={false} isAnimationActive={false} />
                        <ReferenceLine yAxisId="v" x={ms(ind.corte)} stroke={ROJO} strokeWidth={1.5} label={{ value: `Corte ${fechaCorta(ind.corte)}`, position: "top", fontSize: 11, fontWeight: 700, fill: ROJO }} />
                        {elegido && <ReferenceLine yAxisId="v" x={ms(elegido.fecha)} stroke="#0063a3" strokeDasharray="3 3" />}
                        {enCorte && (
                          <ReferenceDot yAxisId="v" x={ms(enCorte.fecha)} y={escala(enCorte.pv)!} r={4} fill={AZUL} stroke="#fff" label={{ value: `Planeado ${pctTexto(ind.pctPlaneado)}`, position: "left", fontSize: 11, fill: AZUL, fontWeight: 600 }} />
                        )}
                        {enCorte && enCorte.ev !== null && (
                          <ReferenceDot yAxisId="v" x={ms(enCorte.fecha)} y={escala(enCorte.ev)!} r={5} fill="#fff" stroke={VERDE} strokeWidth={2.5} label={{ value: `Ganado ${pctTexto(ind.pctGanado)}`, position: "right", fontSize: 11, fill: VERDE, fontWeight: 600 }} />
                        )}
                        {ind.finEstimado && !ind.terminada && ms(ind.finEstimado) <= x1 && (
                          <ReferenceDot yAxisId="v" x={ms(ind.finEstimado)} y={tope} r={4} fill="#fff" stroke={VERDE} strokeWidth={2} label={<EtiquetaFin texto={`Terminación proyectada ${fechaCorta(ind.finEstimado)}`} />} />
                        )}
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                  {!elegido && <div style={{ fontSize: 11, color: "var(--tc-gray-500)", padding: "0 4px 6px" }}>Clic en un punto de la curva ganada: los elementos que avanzaron en ese periodo.</div>}
                </div>

                {elegido && (
                  <div style={{ marginTop: 8, border: "1px solid #a8c7fa", borderRadius: 6, background: "#f8fbff", padding: "8px 10px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                      <b style={{ fontSize: 13, marginRight: "auto" }}>
                        {elegido.etiqueta}: {avances.length.toLocaleString("es-CO")} {avances.length === 1 ? "elemento avanzó" : "elementos avanzaron"}
                        <span style={{ fontWeight: 400, color: "var(--tc-gray-600)" }}>
                          {" "}
                          ({previo ? `del ${fechaCorta(sumarDias(previo, 1))} al ${fechaCorta(elegido.fecha)}` : `hasta el ${fechaCorta(elegido.fecha)}`}) · ganaron {fmt.completo(avances.reduce((s, a) => s + a.ganado, 0))}
                        </span>
                      </b>
                      {alResaltar && avances.length > 0 && (
                        <button
                          style={{ ...boton, color: "#0063a3", borderColor: "#0063a3" }}
                          disabled={resaltando}
                          onClick={() => resaltar(`Avanzaron ${previo ? `del ${fechaCorta(sumarDias(previo, 1))} al ${fechaCorta(elegido.fecha)}` : `hasta el ${fechaCorta(elegido.fecha)}`}`, avances.map((a) => porGuid.get(a.guid)!).filter(Boolean), "periodo")}
                          title="Abre el visor 3D y selecciona allí estos elementos"
                        >
                          {resaltando ? "⏳ Resaltando…" : "Resaltar en el modelo 3D"}
                        </button>
                      )}
                      <button style={boton} onClick={() => setPuntoElegido(null)}>
                        Cerrar
                      </button>
                    </div>
                    {notaEn("periodo")}
                    {avances.length > 0 ? (
                      <div style={{ overflowX: "auto", maxHeight: 280, overflowY: "auto", marginTop: 6 }}>
                        <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
                          <thead>
                            <tr style={{ background: "#eef3fb", position: "sticky", top: 0 }}>
                              {["Elemento", "Categoría · familia", "Nivel", "Antes", "Después", unidad ? "Ejecutado" : "Ganado"].map((h, i) => (
                                <th key={h} style={{ ...celda, textAlign: i < 3 ? "left" : "right", fontWeight: 600 }}>
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {avances.slice(0, MAX_AVANCES).map((a) => {
                              const e = porGuid.get(a.guid);
                              return (
                                <tr key={a.guid} style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)" }}>
                                  <td style={{ ...celda, textAlign: "left", maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis" }} title={a.guid}>
                                    {e?.nombre || a.guid}
                                  </td>
                                  <td style={{ ...celda, textAlign: "left", maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis" }}>
                                    {e?.categoria ? `${NOMBRE_CATEGORIA[e.categoria]}${e.tipo ? ` · ${e.tipo}` : ""}` : SIN_LEER}
                                  </td>
                                  <td style={{ ...celda, textAlign: "left" }}>{e?.leido ? etiquetaNivel(e.torre, e.piso, ctx) : "—"}</td>
                                  <td style={celda}>{a.antes === null ? "sin estado" : `${num1(a.antes).replace(",0", "")} %`}</td>
                                  <td style={{ ...celda, fontWeight: 600 }}>{num1(a.despues).replace(",0", "")} %</td>
                                  <td style={celda}>{fmt.completo(a.ganado)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {avances.length > MAX_AVANCES && <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", padding: 4 }}>… y {(avances.length - MAX_AVANCES).toLocaleString("es-CO")} más (todos van al resaltar en el modelo).</div>}
                      </div>
                    ) : (
                      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "6px 0 0" }}>Ningún elemento marcado avanzó en este periodo.</p>
                    )}
                  </div>
                )}

                <div style={{ marginTop: 10, border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#fff", padding: "8px 10px" }}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 10px", alignItems: "baseline", marginBottom: 4 }}>
                    <b style={{ fontSize: 13 }}>Por {etiquetaAgrupar.toLowerCase()}</b>
                    <span style={{ fontSize: 11.5, color: "var(--tc-gray-500)" }}>
                      clic en una fila: solo esa en la curva{siguiente ? ` · doble clic: abrir por ${AGRUPACIONES.find(([a]) => a === siguiente)?.[1].toLowerCase()}` : ""}
                      {unidad && todosGrupos.length > grupos.length && ` · ${todosGrupos.length - grupos.length} sin cantidades en ${unidad} no se muestran`}
                    </span>
                  </div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
                      <thead>
                        <tr style={{ background: "#f1f3f4" }}>
                          <th style={{ width: 22 }} />
                          {[etiquetaAgrupar, unidad ? "Cantidad" : "Presupuesto", "Planeado", unidad ? "Ejecutado" : "Ganado", "% planeado", "% ejecutado", "SPI", "Avance (▮ planeado)", "Elem. ejecutados"].map((h, i) => (
                            <th key={h} style={{ ...celda, textAlign: i === 0 || i === 7 ? "left" : "right", fontWeight: 600 }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filasGrupo.map(({ g, marca, ind: gi }) => {
                          const e = estadoGrupo(gi);
                          const apagada = marca === "nada";
                          return (
                            <tr
                              key={g.clave}
                              onClick={() => setFuera(soloEstos(universo, g.elementos, fuera))}
                              onDoubleClick={() => {
                                setFuera(soloEstos(universo, g.elementos, fuera));
                                if (siguiente) elegirAgrupar(siguiente);
                              }}
                              title={siguiente ? `Clic: solo «${g.etiqueta}» · doble clic: abrirlo por ${AGRUPACIONES.find(([a]) => a === siguiente)?.[1].toLowerCase()}` : `Clic: solo «${g.etiqueta}»`}
                              style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)", cursor: "pointer", color: apagada ? "var(--tc-gray-500)" : undefined, userSelect: "none" }}
                            >
                              <td style={{ padding: "3px 4px" }} onDoubleClick={(ev) => ev.stopPropagation()}>
                                <Casilla estado={marca} onChange={(m) => setFuera(marcar(fuera, g.elementos, m))} titulo={marca === "todo" ? "Quitar de lo que se mide" : "Medir"} />
                              </td>
                              <td style={{ ...celda, textAlign: "left", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", fontWeight: 600 }}>
                                <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: g.color, marginRight: 5, opacity: apagada ? 0.4 : 1 }} />
                                {g.etiqueta}
                              </td>
                              <td style={celda}>{fmt.corto(gi.bac)}</td>
                              <td style={celda}>{fmt.corto(gi.pv)}</td>
                              <td style={celda}>{fmt.corto(gi.ev)}</td>
                              <td style={celda}>{pctTexto(gi.pctPlaneado)}</td>
                              <td style={{ ...celda, fontWeight: 600 }}>{pctTexto(gi.pctGanado)}</td>
                              <td style={{ ...celda, color: apagada ? undefined : e.color, fontWeight: 600 }}>{gi.pv > 0 ? spiTexto(gi.spi) : "—"}</td>
                              <td style={{ ...celda, textAlign: "left" }}>
                                <BarraAvance hecho={gi.pctGanado} planeado={gi.pctPlaneado} color={apagada ? "#bdc1c6" : e.barra} />
                              </td>
                              <td style={celda}>
                                {gi.ejecutados.toLocaleString("es-CO")} / {gi.elementos.toLocaleString("es-CO")}
                              </td>
                            </tr>
                          );
                        })}
                        <tr style={{ borderTop: "2px solid var(--tc-gray-300)", fontWeight: 700 }}>
                          <td />
                          <td style={{ ...celda, textAlign: "left" }}>Total marcado</td>
                          <td style={celda}>{fmt.corto(ind.bac)}</td>
                          <td style={celda}>{fmt.corto(ind.pv)}</td>
                          <td style={celda}>{fmt.corto(ind.ev)}</td>
                          <td style={celda}>{pctTexto(ind.pctPlaneado)}</td>
                          <td style={celda}>{pctTexto(ind.pctGanado)}</td>
                          <td style={{ ...celda, color: estadoGrupo(ind).color }}>{ind.pv > 0 ? spiTexto(ind.spi) : "—"}</td>
                          <td style={{ ...celda, textAlign: "left" }}>
                            <BarraAvance hecho={ind.pctGanado} planeado={ind.pctPlaneado} color={estadoGrupo(ind).barra} />
                          </td>
                          <td style={celda}>
                            {ind.ejecutados.toLocaleString("es-CO")} / {ind.elementos.toLocaleString("es-CO")}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    {grupos.length > MAX_FILAS && <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", padding: 4 }}>Se muestran los {MAX_FILAS} de más presupuesto de {grupos.length.toLocaleString("es-CO")}: use «Qué medir» o los filtros para ver los demás.</div>}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {base && curva && torreCard !== null && (
        <CurvaSNiveles
          base={base}
          elementos={marcadosTodos}
          ctx={ctx}
          op={op}
          torres={torres}
          torre={torreCard}
          onTorre={setTorreNiveles}
          pisoActivo={torre === torreCard ? piso : null}
          onPiso={(t, p) => {
            setTorre(p === null && torre === null ? null : t);
            setPiso(p);
          }}
          fechasTendencia={fechasEv.slice(-6)}
          fmt={fmt}
        />
      )}
      {base && curva && torreCard === null && todos.length > 0 && (
        <p style={{ fontSize: 12, color: "var(--tc-gray-500)", marginTop: 10 }}>«Por nivel / piso» aparece cuando se leen los datos del modelo (visor 3D → panel Inspección 360° → ⚙ Configuración › «Datos del modelo»).</p>
      )}

      {curva && (
        <>
          <button type="button" style={{ ...linkButton, fontSize: 12, marginTop: 6, color: "#0063a3", padding: 0 }} onClick={() => setVerTabla(!verTabla)}>
            {verTabla ? "▾ Ocultar los valores de cada periodo" : "▸ Ver los valores de cada periodo"}
          </button>
          {verTabla && (
            <div style={{ overflowX: "auto", marginTop: 4 }}>
              <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
                <thead>
                  <tr style={{ background: "#f1f3f4" }}>
                    {["Periodo", "Hasta", "Planeado", "% planeado", unidad ? "Ejecutado" : "Ganado", unidad ? "% ejecutado" : "% ganado", "SPI", "Avanzaron", "Proyección"].map((h) => (
                      <th key={h} style={{ textAlign: h === "Periodo" ? "left" : "right", padding: "4px 6px", fontWeight: 600, whiteSpace: "nowrap" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {curva.puntos.map((p) => (
                    <tr key={p.fecha} style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)", fontWeight: p.tipo === "corte" ? 700 : 400, background: p.tipo === "corte" ? "#fff5f5" : undefined }}>
                      <td style={{ padding: "3px 6px" }}>{p.etiqueta}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{fechaCorta(p.fecha)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{fmt.completo(p.pv)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{bac > 0 ? pctTexto((p.pv / bac) * 100) : "—"}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null ? "" : fmt.completo(p.ev)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null || bac <= 0 ? "" : pctTexto((p.ev / bac) * 100)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null || p.pv <= 0 ? "" : spiTexto(p.ev / p.pv)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.avanzaron ?? ""}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.proyeccion === null || p.tipo === "corte" ? "" : fmt.completo(p.proyeccion)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
