"use client";

// «Seguimiento de obra». Two views: the «Curva S» of the whole project (main page only, 09-12-2026,
// see CurvaS.tsx) and the cuadro por foto (Fase 1): one card per 360° photo with the planned value,
// the % built, the earned value and the traffic light of its point's elements at the photo's date,
// against the Presupuesto's baseline in force. A card opens its elements. Read only.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { RefElemento } from "../../lib/inspeccion-360/types";
import { COLOR_ESTADO, NOMBRE_ESTADO } from "../../lib/inspeccion-360/estados";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import { type DetalleElemento, type FilaSeguimiento, PESO_EN_EJECUCION, PESOS_EN_EJECUCION, type Semaforo, SEMAFORO, SEMAFOROS, type SeguimientoResponse, tablasSeguimiento, CLAVE_PESO, pesoGuardado } from "../../lib/inspeccion-360/seguimiento";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { Alternar } from "../presupuesto/ProgramacionDialogs";
import { linkButton, message, Notice } from "../presupuesto/ui";
import CurvaS from "./CurvaS";
import { codigoCorto } from "./ElementosPunto";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const select: React.CSSProperties = { fontSize: 12, padding: "2px 4px", fontFamily: "inherit", maxWidth: "100%" };
const pct = (x: number | null) => (x === null ? "—" : `${x.toLocaleString("es-CO", { maximumFractionDigits: 1 })} %`);
/** "2026-10-07" → "07-10-2026". */
const dma = (d: string | null) => (d ? d.split("-").reverse().join("-") : "—");

function Chip({ s, n }: { s: Semaforo; n?: number }) {
  const x = SEMAFORO[s];
  return (
    <span title={x.ayuda} style={{ display: "inline-block", fontSize: 11, fontWeight: 600, color: x.color, background: x.fondo, border: `1px solid ${x.color}33`, borderRadius: 10, padding: "1px 7px", whiteSpace: "nowrap" }}>
      {x.texto}
      {n !== undefined ? ` (${n})` : ""}
    </span>
  );
}

/** The % built against the % planned: a bar with a mark where the plan is. */
function Barra({ plan, real }: { plan: number; real: number | null }) {
  const color = real === null ? "#bdbdbd" : real + 0.5 < plan ? "#d93025" : "#2e8540";
  return (
    <div title={`Planeado ${pct(plan)} · ejecutado ${pct(real)}`} style={{ position: "relative", height: 7, background: "#eceff1", borderRadius: 4, marginTop: 4 }}>
      <div style={{ width: `${Math.min(real ?? 0, 100)}%`, height: "100%", background: color, borderRadius: 4 }} />
      <div style={{ position: "absolute", left: `calc(${Math.min(plan, 100)}% - 1px)`, top: -2, width: 2, height: 11, background: "#263238" }} />
    </div>
  );
}

function Dato({ t, v, fuerte }: { t: string; v: string; fuerte?: boolean }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 10.5, color: "var(--tc-gray-500)" }}>{t}</div>
      <div style={{ fontSize: 12, fontWeight: fuerte ? 700 : 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v}</div>
    </div>
  );
}

const FUENTE: Record<NonNullable<DetalleElemento["fuenteEstado"]>, string> = { esta_foto: "de esta foto", anterior: "de una foto anterior", manual: "validado a mano" };

function Detalle({ api, fila, peso, alAbrirPunto }: { api: I360Api; fila: FilaSeguimiento; peso: number; alAbrirPunto: (id: string) => void }) {
  const [detalle, setDetalle] = useState<DetalleElemento[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vivo = true;
    setDetalle(null);
    api.seguimiento(peso, fila.capturaId).then(
      (r) => vivo && setDetalle(r.detalle ?? []),
      (e) => vivo && setError(message(e)),
    );
    return () => {
      vivo = false;
    };
  }, [api, fila.capturaId, peso]);
  const orden: Semaforo[] = SEMAFOROS;
  const lista = useMemo(() => [...(detalle ?? [])].sort((a, b) => orden.indexOf(a.semaforo) - orden.indexOf(b.semaforo) || b.costo - a.costo), [detalle, orden]);
  return (
    <div style={{ marginTop: 6, borderTop: "1px dashed var(--tc-gray-300)", paddingTop: 6 }}>
      <button style={{ ...boton, marginBottom: 6 }} onClick={() => alAbrirPunto(fila.puntoId)}>Abrir el punto y sus fotos →</button>
      {error && <Notice kind="error">{error}</Notice>}
      {!detalle && !error && <p style={{ fontSize: 12, margin: 0 }}>Cargando elementos…</p>}
      {detalle?.length === 0 && <p style={{ fontSize: 12, margin: 0, color: "var(--tc-gray-500)" }}>El punto no tiene elementos del modelo asociados.</p>}
      {lista.map((e) => (
        <div key={`${e.modelId}|${e.guid}`} style={{ padding: "5px 0", borderBottom: "1px solid var(--tc-gray-100)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
            <span style={{ fontSize: 12, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={`${e.nombre} · ${e.clase} · ${e.guid}`}>
              {e.nombre || e.clase || e.guid}
            </span>
            <Chip s={e.semaforo} />
          </div>
          <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>
            {e.partidas ? `${e.partidas} · planeado ${dma(e.inicio)} a ${dma(e.fin)}` : "Sin partida en la línea base"}
          </div>
          <div style={{ fontSize: 11, display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "center", marginTop: 2 }}>
            {e.estado ? (
              <span title={e.validadoEn ? `Validado el ${fmtFechaHora(e.validadoEn)}` : undefined}>
                <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: COLOR_ESTADO[e.estado], marginRight: 3 }} />
                {NOMBRE_ESTADO[e.estado]} <span style={{ color: "var(--tc-gray-500)" }}>({FUENTE[e.fuenteEstado!]})</span>
              </span>
            ) : (
              <span style={{ color: "var(--tc-gray-500)" }}>Sin estado validado</span>
            )}
            {e.costo > 0 && (
              <span>
                Plan {pct(e.pctPlaneado)} · Ejec. {pct(e.pctReal)} · PV {fmtCop(e.pv)} · EV {fmtCop(e.ev)}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

export { pesoGuardado };

interface PropsSeguimiento {
  api: I360Api;
  proyecto: string;
  peso: number;
  alCambiarPeso: (peso: number) => void;
  alVolver: () => void;
  alAbrirPunto: (puntoId: string) => void;
  /** «Resaltar en el modelo 3D» of the curve (the project's page only). */
  alResaltar?: (titulo: string, elementos: RefElemento[]) => Promise<string>;
}

const CLAVE_VISTA = "i360-seguimiento-vista";
type Vista = "curva" | "cuadro";

/** The tab: the «Curva S» (when `curva`, the main page) or the cuadro por foto (the 3D viewer's panel too). */
export default function SeguimientoObra({ curva, ...props }: PropsSeguimiento & { curva?: boolean }) {
  const [vista, setVista] = useState<Vista>("curva");
  useEffect(() => {
    if (window.localStorage.getItem(CLAVE_VISTA) === "cuadro") setVista("cuadro");
  }, []);
  const verCurva = Boolean(curva) && vista === "curva";
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <b style={{ fontSize: 14, color: "#4a148c" }}>Seguimiento de obra</b>
        <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          {curva && (
            <Alternar
              label="Vista del seguimiento"
              value={vista}
              opciones={[["curva", "📈 Curva S"], ["cuadro", "Por foto (cuadro)"]]}
              onChange={(v) => {
                window.localStorage.setItem(CLAVE_VISTA, v);
                setVista(v);
              }}
            />
          )}
          <button style={boton} onClick={props.alVolver}>← Volver</button>
        </span>
      </div>
      {verCurva ? <CurvaS api={props.api} proyecto={props.proyecto} peso={props.peso} alCambiarPeso={props.alCambiarPeso} alResaltar={props.alResaltar} /> : <CuadroPorFoto {...props} />}
    </div>
  );
}

function CuadroPorFoto({ api, proyecto, peso, alCambiarPeso, alAbrirPunto }: PropsSeguimiento) {
  const setPeso = alCambiarPeso;
  const [exportando, setExportando] = useState(false);
  const [datos, setDatos] = useState<SeguimientoResponse | null>(null);
  const [error, setError] = useState("");
  const [torre, setTorre] = useState("");
  const [piso, setPiso] = useState("");
  const [semaforo, setSemaforo] = useState<Semaforo | "">("");
  const [soloUltima, setSoloUltima] = useState(true);
  const [abierta, setAbierta] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setError("");
    try {
      setDatos(await api.seguimiento(peso));
    } catch (e) {
      setError(message(e));
    }
  }, [api, peso]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const filas = datos?.filas ?? [];
  const torres = [...new Set(filas.map((f) => f.torre))].sort();
  const pisos = [...new Set(filas.filter((f) => !torre || f.torre === torre).map((f) => f.piso))].sort();
  const visibles = useMemo(() => {
    const vistos = new Set<string>();
    return filas.filter((f) => {
      if ((torre && f.torre !== torre) || (piso && f.piso !== piso)) return false;
      // Rows come newest first: the first one of each point is its latest photo.
      if (soloUltima) {
        if (vistos.has(f.puntoId)) return false;
        vistos.add(f.puntoId);
      }
      return !semaforo || f.semaforo === semaforo;
    });
  }, [filas, torre, piso, semaforo, soloUltima]);

  // Totals of the latest photo of each point shown (adding several photos of one point would count it twice).
  const resumen = useMemo(() => {
    const vistos = new Set<string>();
    const ultimas = filas.filter((f) => {
      if ((torre && f.torre !== torre) || (piso && f.piso !== piso) || vistos.has(f.puntoId)) return false;
      vistos.add(f.puntoId);
      return true;
    });
    const bac = ultimas.reduce((s, f) => s + f.bac, 0);
    const pv = ultimas.reduce((s, f) => s + f.pv, 0);
    const ev = ultimas.reduce((s, f) => s + f.ev, 0);
    const conteo = new Map<Semaforo, number>();
    for (const f of ultimas) conteo.set(f.semaforo, (conteo.get(f.semaforo) ?? 0) + 1);
    return { puntos: ultimas.length, elementos: ultimas.reduce((s, f) => s + f.elementos, 0), bac, pv, ev, pctPlan: bac > 0 ? (pv / bac) * 100 : 0, pctReal: bac > 0 ? (ev / bac) * 100 : null, spi: pv > 0 ? ev / pv : null, conteo };
  }, [filas, torre, piso]);

  /** The photos shown (with the filters) and their elements, as an Excel workbook. */
  async function exportar() {
    setExportando(true);
    setError("");
    try {
      const todo = await api.seguimientoCon(peso, "todo");
      const ids = new Set(visibles.map((f) => f.capturaId));
      const filasExcel = todo.filas.filter((f) => ids.has(f.capturaId));
      const { exportarExcel, nombreSeguro } = await import("../../lib/presupuesto/excel");
      const hoy = new Date();
      const dos = (n: number) => String(n).padStart(2, "0");
      await exportarExcel(tablasSeguimiento(todo, filasExcel, todo.detalles ?? {}, proyecto), `${nombreSeguro(`Seguimiento de obra ${proyecto}`)} ${dos(hoy.getDate())}-${dos(hoy.getMonth() + 1)}-${hoy.getFullYear()}.xlsx`);
    } catch (e) {
      setError(`No se pudo exportar: ${message(e)}`);
    } finally {
      setExportando(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
        <span style={{ display: "flex", gap: 4 }}>
          <button style={boton} onClick={exportar} disabled={exportando || !visibles.length} title="Descarga en Excel las fotos que se ven (con los filtros) y los elementos de cada una">
            {exportando ? "⏳ Excel" : "⬇ Excel"}
          </button>
          <button style={boton} onClick={cargar} title="Volver a calcular con los últimos estados validados">↻</button>
        </span>
      </div>
      <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "4px 0 0" }}>
        Cada foto contra la línea base del Presupuesto a la fecha en que se tomó.
        {datos?.lineaBase ? ` Línea base: «${datos.lineaBase.nombre}» (${dma(datos.lineaBase.inicio)} a ${dma(datos.lineaBase.fin)}).` : ""}
      </p>
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      {datos?.aviso && <Notice kind="warning" style={{ marginTop: 6 }}>{datos.aviso}</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
        <label style={{ fontSize: 11.5 }}>
          Torre
          <select style={{ ...select, display: "block", width: "100%" }} value={torre} onChange={(e) => { setTorre(e.target.value); setPiso(""); }}>
            <option value="">Todas</option>
            {torres.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 11.5 }}>
          Piso
          <select style={{ ...select, display: "block", width: "100%" }} value={piso} onChange={(e) => setPiso(e.target.value)}>
            <option value="">Todos</option>
            {pisos.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 11.5 }}>
          Semáforo
          <select style={{ ...select, display: "block", width: "100%" }} value={semaforo} onChange={(e) => setSemaforo(e.target.value as Semaforo | "")}>
            <option value="">Todos</option>
            {SEMAFOROS.map((s) => <option key={s} value={s}>{SEMAFORO[s].texto}</option>)}
          </select>
        </label>
        <label style={{ fontSize: 11.5 }} title="Cuánto vale un elemento «En ejecución» en el % de ejecución">
          «En ejecución» vale
          <select
            style={{ ...select, display: "block", width: "100%" }}
            value={peso}
            onChange={(e) => {
              const v = Number(e.target.value);
              window.localStorage.setItem(CLAVE_PESO, String(v));
              setPeso(v);
            }}
          >
            {PESOS_EN_EJECUCION.map((p) => <option key={p} value={p}>{p} %</option>)}
          </select>
        </label>
      </div>
      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, marginTop: 6 }}>
        <input type="checkbox" checked={soloUltima} onChange={(e) => setSoloUltima(e.target.checked)} /> Solo la última foto de cada punto
      </label>

      {datos && resumen.puntos > 0 && (
        <div style={{ marginTop: 8, padding: 8, border: "1px solid #d1c4e9", borderRadius: 6, background: "#faf8ff" }}>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", marginBottom: 4 }}>
            Última foto de {resumen.puntos} {resumen.puntos === 1 ? "punto" : "puntos"} · {resumen.elementos} elementos
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            <Dato t="Valor planeado" v={fmtCop(resumen.pv)} fuerte />
            <Dato t="Valor ganado" v={fmtCop(resumen.ev)} fuerte />
            <Dato t="SPI" v={resumen.spi === null ? "—" : resumen.spi.toFixed(2)} />
            <Dato t="% planeado" v={pct(Math.round(resumen.pctPlan * 10) / 10)} />
            <Dato t="% ejecutado" v={pct(resumen.pctReal === null ? null : Math.round(resumen.pctReal * 10) / 10)} />
            <Dato t="Presupuesto" v={fmtCop(resumen.bac)} />
          </div>
          <Barra plan={resumen.pctPlan} real={resumen.pctReal} />
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
            {SEMAFOROS.filter((s) => resumen.conteo.get(s)).map((s) => <Chip key={s} s={s} n={resumen.conteo.get(s)} />)}
          </div>
        </div>
      )}

      {!datos && !error && <p style={{ fontSize: 12 }}>Calculando el cuadro…</p>}
      {datos && filas.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay fotos 360° en este proyecto.</p>}
      {datos && filas.length > 0 && visibles.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Ninguna foto cumple los filtros.</p>}

      {visibles.map((f) => (
        <div key={f.capturaId} style={{ marginTop: 8, padding: 8, borderWidth: "1px 1px 1px 4px", borderStyle: "solid", borderColor: `${Array(3).fill(abierta === f.capturaId ? "#7e57c2" : "var(--tc-gray-300)").join(" ")} ${SEMAFORO[f.semaforo].color}`, borderRadius: 6, background: "#fff" }}>
          <button
            onClick={() => setAbierta(abierta === f.capturaId ? null : f.capturaId)}
            style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "transparent", padding: 0, cursor: "pointer", fontFamily: "inherit" }}
            title="Clic para ver sus elementos"
          >
            <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "baseline" }}>
              <span style={{ fontSize: 12.5 }}>
                <b>{fmtFecha(f.tomadaEn)}</b> {fmtFechaHora(f.tomadaEn).slice(11)} · <b>{codigoCorto(f.codigo)}</b> {f.espacio}
              </span>
              <Chip s={f.semaforo} />
            </div>
            <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>
              {[f.torre, f.piso, f.unidad].filter(Boolean).join(" · ")} · {f.inspector}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 5 }}>
              <Dato t="Elementos" v={`${f.elementos}`} />
              <Dato t="Valor planeado" v={f.bac > 0 ? fmtCop(f.pv) : "—"} />
              <Dato t="% ejecución" v={f.bac > 0 ? pct(f.pctReal) : "—"} fuerte />
              <Dato t="Valor ganado" v={f.bac > 0 ? fmtCop(f.ev) : "—"} />
            </div>
            {f.bac > 0 && <Barra plan={f.pctPlaneado} real={f.pctReal} />}
            <div style={{ fontSize: 10.5, color: "var(--tc-gray-500)", marginTop: 3 }}>
              {f.medidos} de {f.elementos} con estado medible · {f.conPrograma} en la línea base
              {f.bac > 0 ? ` · planeado ${pct(f.pctPlaneado)}` : ""}
              {f.spi !== null ? ` · SPI ${f.spi.toFixed(2)}` : ""}
            </div>
          </button>
          {abierta === f.capturaId && <Detalle api={api} fila={f} peso={peso} alAbrirPunto={alAbrirPunto} />}
        </div>
      ))}
    </div>
  );
}
