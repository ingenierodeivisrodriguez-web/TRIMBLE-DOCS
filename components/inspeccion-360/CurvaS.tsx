"use client";

// «Curva S» of Seguimiento de obra (Fase 1, 09-12-2026): the earned value of every model element in
// the Presupuesto's baseline, over time, with the indicators at a cut date. The server sends each
// element once; period, cut date, weight and $ / % are recomputed here (lib/inspeccion-360/curvaS.ts).

import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { calcularCurvaS, type CurvaSResponse, lecturaSpi, PERIODICIDADES, type Periodicidad, type PuntoCurva, tablasCurvaS } from "../../lib/inspeccion-360/curvaS";
import { CLAVE_PESO, PESOS_EN_EJECUCION } from "../../lib/inspeccion-360/seguimiento";
import { fechaCorta } from "../../lib/presupuesto/calendario";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { Alternar, compacto, FechaCampo } from "../presupuesto/ProgramacionDialogs";
import { linkButton, message, Notice } from "../presupuesto/ui";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 9px", background: "#fff" };
const CLAVE_PERIODO = "i360-curva-periodo";
const AZUL = "#1f4e9c";
const VERDE = "#2e7d32";
const ROJO = "#d32f2f";

type Medir = "valor" | "pct";

const num1 = (x: number) => x.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pctTexto = (x: number) => `${num1(x)} %`;
/** "2026-10-07" as a time on the chart's axis. */
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const deMs = (x: number) => new Date(x).toISOString().slice(0, 10);

function periodoGuardado(): Periodicidad {
  const v = typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_PERIODO) : null;
  return v === "semana" || v === "mes" || v === "quincena" ? v : "quincena";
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
const sinCorte = (t: string) => t.replace(/ /g, "\u00a0");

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
        <line x1="1" y1="4" x2="25" y2="4" stroke={color} strokeWidth={trazo === "fill" ? 7 : 2.5} strokeDasharray={trazo === "fill" ? undefined : trazo} strokeOpacity={trazo === "fill" ? 0.25 : 1} />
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
}

function Detalle({ active, payload, bac }: { active?: boolean; payload?: { payload: FilaGrafica }[]; bac: number }) {
  const f = active ? payload?.[0]?.payload : undefined;
  if (!f?.p) return null;
  const p = f.p;
  const linea = (color: string, texto: string, v: number | null) =>
    v === null ? null : (
      <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
        <span style={{ color }}>● {texto}</span>
        <b>
          {fmtCop(v)} · {bac > 0 ? pctTexto((v / bac) * 100) : "—"}
        </b>
      </div>
    );
  return (
    <div style={{ background: "#fff", border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: "8px 10px", fontSize: 12, boxShadow: "0 2px 8px rgba(0,0,0,.15)", minWidth: 230 }}>
      <div style={{ fontWeight: 700, marginBottom: 4 }}>
        {p.etiqueta}
        {p.desde ? <span style={{ fontWeight: 400, color: "var(--tc-gray-500)" }}> · {fechaCorta(p.desde)} a {fechaCorta(p.fecha)}</span> : null}
      </div>
      {linea(AZUL, "Planeado", p.pv)}
      {linea(VERDE, "Ganado", p.ev)}
      {p.tipo !== "corte" && linea("#558b2f", "Proyección", p.proyeccion)}
      {p.ev !== null && (
        <div style={{ marginTop: 4, color: "var(--tc-gray-700)" }}>
          SPI <b>{p.pv > 0 ? (p.ev / p.pv).toFixed(2).replace(".", ",") : "—"}</b>
          {p.avanzaron !== null && ` · ${p.avanzaron} ${p.avanzaron === 1 ? "elemento avanzó" : "elementos avanzaron"} en el periodo`}
        </div>
      )}
      {p.medidos !== null && <div style={{ color: "var(--tc-gray-500)" }}>{p.medidos} con estado medible a esa fecha</div>}
    </div>
  );
}

export default function CurvaS({ api, proyecto, peso, alCambiarPeso }: { api: I360Api; proyecto: string; peso: number; alCambiarPeso: (peso: number) => void }) {
  const [datos, setDatos] = useState<CurvaSResponse | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const [periodicidad, setPeriodicidad] = useState<Periodicidad>("quincena");
  const [corte, setCorte] = useState<string | null>(null);
  const [medir, setMedir] = useState<Medir>("valor");
  const [exportando, setExportando] = useState(false);
  const [verTabla, setVerTabla] = useState(false);

  useEffect(() => setPeriodicidad(periodoGuardado()), []);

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

  const base = datos?.lineaBase ?? null;
  const corteUsado = corte ?? datos?.hoy ?? "";
  const op = useMemo(() => ({ periodicidad, corte: corteUsado, peso }), [periodicidad, corteUsado, peso]);
  const curva = useMemo(() => (base && datos?.elementos.length && corteUsado ? calcularCurvaS(base, datos.elementos, op) : null), [base, datos, op, corteUsado]);
  const ind = curva?.indicadores ?? null;
  const bac = ind?.bac ?? 0;
  const escala = useCallback((v: number | null) => (v === null ? null : medir === "pct" ? (bac > 0 ? (v / bac) * 100 : 0) : v), [medir, bac]);

  const filas = useMemo((): FilaGrafica[] => {
    if (!curva || !base) return [];
    const primero = curva.puntos[0];
    const inicio = primero?.desde && primero.desde < base.inicio ? primero.desde : base.inicio;
    const origen: FilaGrafica = { x: ms(inicio), pv: 0, ev: corteUsado >= inicio ? 0 : null, proyeccion: null, p: null };
    return [origen, ...curva.puntos.filter((p) => p.fecha > inicio).map((p) => ({ x: ms(p.fecha), pv: escala(p.pv)!, ev: escala(p.ev), proyeccion: escala(p.proyeccion), p }))];
  }, [curva, base, corteUsado, escala]);

  const tope = medir === "pct" ? 100 : bac;
  const maxY = Math.max(tope, ...filas.map((f) => Math.max(f.pv, f.ev ?? 0, f.proyeccion ?? 0))) * 1.06 || 1;
  const x0 = filas[0]?.x ?? 0;
  const x1 = filas.at(-1)?.x ?? 1;
  const marcas = useMemo(() => marcasMes(x0, x1), [x0, x1]);
  const ticksPct = [0, 0.25, 0.5, 0.75, 1].map((k) => k * tope);
  const paso = pasoRedondo(maxY);
  const ticksV = Array.from({ length: Math.floor(maxY / paso + 1e-9) + 1 }, (_, k) => k * paso);
  const enCorte = curva?.puntos.find((p) => p.tipo === "corte") ?? null;
  const spi = ind ? lecturaSpi(ind.spi, ind.terminada) : null;

  async function exportar() {
    if (!curva || !base) return;
    setExportando(true);
    setError("");
    try {
      const { exportarExcel, nombreSeguro } = await import("../../lib/presupuesto/excel");
      await exportarExcel(tablasCurvaS(base, curva, op, proyecto), `${nombreSeguro(`Curva S ${proyecto}`)} ${fechaCorta(op.corte)}.xlsx`);
    } catch (e) {
      setError(`No se pudo exportar: ${message(e)}`);
    } finally {
      setExportando(false);
    }
  }

  const etiquetaControl: React.CSSProperties = { fontSize: 11, color: "var(--tc-gray-500)", marginBottom: 3 };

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

      {base && datos && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "flex-end", padding: "8px 10px", border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#f7f9fc" }}>
          <div>
            <div style={etiquetaControl}>Medir en</div>
            <Alternar label="Medir en" value={medir} opciones={[["valor", "$ Valor"], ["pct", "% avance"]]} onChange={setMedir} />
          </div>
          <div>
            <div style={etiquetaControl}>Cada</div>
            <Alternar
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
              style={{ fontSize: 13, padding: "4px 6px", fontFamily: "inherit", height: 30 }}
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
            <button style={boton} onClick={exportar} disabled={exportando || !curva} title="Descarga en Excel los valores de cada periodo y los indicadores al corte">
              {exportando ? "⏳ Excel" : "⬇ Excel"}
            </button>
            <button style={boton} onClick={cargar} disabled={cargando} title="Volver a leer el Presupuesto y los estados validados">
              {cargando ? "⏳" : "↻"}
            </button>
          </span>
        </div>
      )}

      {base && datos && !datos.elementos.length && !datos.aviso && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>No hay elementos del modelo en las partidas de la línea base.</p>}
      {base && corteUsado && corteUsado < base.inicio && (
        <Notice kind="info" style={{ marginTop: 8 }}>
          La fecha de corte es anterior al inicio de la línea base ({fechaCorta(base.inicio)}): todavía no había nada planeado.
        </Notice>
      )}

      {curva && ind && base && spi && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 8, marginTop: 10 }}>
            <Tarjeta
              titulo="Presupuesto medido"
              valor={fmtCop(ind.bac)}
              sub={`de ${fmtCop(base.total)} de la línea base`}
              ayuda="Costo planeado de los elementos del modelo vinculados a partidas de la línea base. Las partidas sin elementos (preliminares, administración…) quedan por fuera."
            />
            <Tarjeta titulo={`Planeado al ${fechaCorta(ind.corte)}`} valor={fmtCop(ind.pv)} sub={`${pctTexto(ind.pctPlaneado)} del presupuesto medido`} />
            <Tarjeta titulo="Valor ganado" valor={fmtCop(ind.ev)} sub={`${pctTexto(ind.pctGanado)} · ${ind.ejecutados} ${ind.ejecutados === 1 ? "elemento ejecutado" : "elementos ejecutados"}`} />
            <Tarjeta titulo="SPI (ganado ÷ planeado)" valor={ind.spi === null ? "—" : ind.spi.toFixed(2).replace(".", ",")} color={spi.color}>
              <span style={{ display: "inline-block", marginTop: 2, fontSize: 11, fontWeight: 600, color: spi.color, background: spi.fondo, borderRadius: 10, padding: "1px 7px" }}>{spi.texto}</span>
            </Tarjeta>
            <Tarjeta
              titulo="Variación de cronograma"
              valor={`${ind.sv < 0 ? "− " : ind.sv > 0 ? "+ " : ""}${fmtCop(Math.abs(ind.sv))}`}
              color={ind.sv < -0.5 ? ROJO : ind.sv > 0.5 ? "#0b57d0" : undefined}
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
            <b>Cobertura:</b> {fmtCop(ind.costoEnPuntos)} de {fmtCop(ind.bac)} del presupuesto medido está en puntos 360° ({bac > 0 ? pctTexto((ind.costoEnPuntos / bac) * 100) : "—"}; {ind.enPuntos} de {ind.elementos} elementos). Con estado medible al corte: {fmtCop(ind.costoMedido)} ({ind.medidos} elementos). Lo que no tiene estado validado cuenta 0 en lo ganado.
          </p>

          <div style={{ marginTop: 10, border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#fff", padding: "8px 8px 2px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", alignItems: "center", padding: "0 4px 4px" }}>
              <b style={{ fontSize: 13, marginRight: "auto" }}>Curva S · valor ganado de los elementos del modelo</b>
              <Leyenda trazo="6 4" color={AZUL} texto="Planeado (línea base)" />
              <Leyenda trazo="0" color={VERDE} texto="Ganado (estados validados)" />
              <Leyenda trazo="2 4" color={VERDE} texto="Proyección al ritmo actual" />
            </div>
            <div style={{ height: 380 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={filas} margin={{ top: 22, right: 8, bottom: 4, left: 8 }}>
                  <CartesianGrid stroke="#eef1f5" />
                  <XAxis dataKey="x" type="number" scale="time" domain={[x0, x1]} ticks={marcas} tickFormatter={(v: number) => fechaCorta(deMs(v))} tick={{ fontSize: 11 }} />
                  <YAxis
                    yAxisId="v"
                    domain={[0, maxY]}
                    ticks={ticksV}
                    tick={{ fontSize: 11 }}
                    width={medir === "pct" ? 48 : 76}
                    tickFormatter={(v: number) => sinCorte(medir === "pct" ? `${Math.round(v)} %` : `$ ${compacto.format(v)}`)}
                  />
                  <YAxis yAxisId="p" orientation="right" hide={medir === "pct"} domain={[0, maxY]} ticks={ticksPct} tick={{ fontSize: 11 }} width={48} tickFormatter={(v: number) => sinCorte(`${Math.round((v / (tope || 1)) * 100)} %`)} />
                  <Tooltip content={<Detalle bac={bac} />} />
                  <ReferenceLine yAxisId="v" y={tope} stroke="#9aa0a6" strokeDasharray="2 3" label={{ value: medir === "pct" ? "100 %" : `100 % = ${fmtCop(bac)}`, position: "insideTopLeft", fontSize: 10.5, fill: "#5f6368" }} />
                  <ReferenceLine yAxisId="v" x={ms(base.fin)} stroke="#9aa0a6" strokeDasharray="4 3" label={{ value: `Fin línea base ${fechaCorta(base.fin)}`, position: "insideBottomRight", fontSize: 10.5, fill: "#5f6368" }} />
                  <Area yAxisId="v" type="monotone" dataKey="ev" stroke="none" fill={VERDE} fillOpacity={0.13} connectNulls={false} isAnimationActive={false} activeDot={false} />
                  <Line yAxisId="v" type="monotone" dataKey="pv" stroke={AZUL} strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                  <Line yAxisId="p" type="monotone" dataKey="pv" stroke="none" dot={false} activeDot={false} legendType="none" isAnimationActive={false} />
                  <Line yAxisId="v" type="monotone" dataKey="proyeccion" stroke={VERDE} strokeWidth={2} strokeDasharray="2 4" dot={false} connectNulls={false} isAnimationActive={false} />
                  <Line yAxisId="v" type="monotone" dataKey="ev" stroke={VERDE} strokeWidth={2.5} dot={{ r: 3, fill: "#fff", strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
                  <ReferenceLine yAxisId="v" x={ms(ind.corte)} stroke={ROJO} strokeWidth={1.5} label={{ value: `Corte ${fechaCorta(ind.corte)}`, position: "top", fontSize: 11, fontWeight: 700, fill: ROJO }} />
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
          </div>

          <button type="button" style={{ ...linkButton, fontSize: 12, marginTop: 6, color: "#0063a3", padding: 0 }} onClick={() => setVerTabla(!verTabla)}>
            {verTabla ? "▾ Ocultar los valores de cada periodo" : "▸ Ver los valores de cada periodo"}
          </button>
          {verTabla && (
            <div style={{ overflowX: "auto", marginTop: 4 }}>
              <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
                <thead>
                  <tr style={{ background: "#f1f3f4" }}>
                    {["Periodo", "Hasta", "Planeado", "% planeado", "Ganado", "% ganado", "SPI", "Avanzaron", "Proyección"].map((h) => (
                      <th key={h} style={{ textAlign: h === "Periodo" ? "left" : "right", padding: "4px 6px", fontWeight: 600, whiteSpace: "nowrap" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {curva.puntos.map((p) => (
                    <tr key={p.fecha} style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)", fontWeight: p.tipo === "corte" ? 700 : 400, background: p.tipo === "corte" ? "#fff5f5" : undefined }}>
                      <td style={{ padding: "3px 6px" }}>{p.etiqueta}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{fechaCorta(p.fecha)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{fmtCop(p.pv)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{bac > 0 ? pctTexto((p.pv / bac) * 100) : "—"}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null ? "" : fmtCop(p.ev)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null || bac <= 0 ? "" : pctTexto((p.ev / bac) * 100)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.ev === null || p.pv <= 0 ? "" : (p.ev / p.pv).toFixed(2).replace(".", ",")}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.avanzaron ?? ""}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{p.proyeccion === null || p.tipo === "corte" ? "" : fmtCop(p.proyeccion)}</td>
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
