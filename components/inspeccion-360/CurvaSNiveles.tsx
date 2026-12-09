"use client";

// «Por nivel / piso» of the Curva S (Fase 3, 09-12-2026): a section of one tower with what is marked,
// each floor's % executed against its % planned and its traffic light, and a table with its SPI and
// trend. A click on a floor filters the whole curve to it (another click takes the filter off).

import { useMemo, useState } from "react";
import { type ElementoCurva, indicadoresCurva, type IndicadoresCurva, type LineaBaseCurva, serieGanada } from "../../lib/inspeccion-360/curvaS";
import { type ContextoCurva, nombreTorreCurva, pisosDe } from "../../lib/inspeccion-360/curvaSGrupos";
import { ordenNivel } from "../../lib/inspeccion-360/pisos";
import { Chip, estadoGrupo, type Formato, num1, pctTexto, Segmentos, spiTexto, Tendencia } from "./curvaSUi";

type Ver = "pct" | "spi" | "ganado";

interface FilaNivel {
  piso: string;
  ind: IndicadoresCurva;
  tendencia: number[];
}

export interface PropsNiveles {
  base: LineaBaseCurva;
  /** What is marked, in every tower (the floor filter does not apply here). */
  elementos: ElementoCurva[];
  ctx: ContextoCurva;
  op: { corte: string; peso: number };
  torres: string[];
  torre: string;
  onTorre: (torre: string) => void;
  /** The floor the curve is filtered to (in this tower), or null. */
  pisoActivo: string | null;
  onPiso: (torre: string, piso: string | null) => void;
  /** The last dates of the curve up to the cut (the trend). */
  fechasTendencia: string[];
  fmt: Formato;
}

export default function CurvaSNiveles({ base, elementos, ctx, op, torres, torre, onTorre, pisoActivo, onPiso, fechasTendencia, fmt }: PropsNiveles) {
  const [ver, setVer] = useState<Ver>("pct");
  const deTorre = useMemo(() => elementos.filter((e) => e.leido && e.torre === torre), [elementos, torre]);
  const { filas, total } = useMemo(() => {
    // Top floor first, as a section of the building; «Sin piso» at the end.
    const pisos = pisosDe(deTorre, torre);
    const conPiso = pisos.filter(Boolean).reverse();
    const orden = pisos.includes("") ? [...conPiso, ""] : conPiso;
    const filas: FilaNivel[] = orden.map((piso) => {
      const els = deTorre.filter((e) => e.piso === piso);
      const ind = indicadoresCurva(base, els, op);
      const tendencia = serieGanada(els, fechasTendencia, op.peso).map((v) => (ind.bac > 0 ? (v / ind.bac) * 100 : 0));
      return { piso, ind, tendencia };
    });
    return { filas, total: indicadoresCurva(base, deTorre, op) };
  }, [deTorre, torre, base, op, fechasTendencia]);
  const maxBac = Math.max(...filas.map((f) => f.ind.bac), 1);
  const etiquetaPiso = (p: string) => p || "Sin piso";
  const elegir = (p: string) => onPiso(torre, pisoActivo === p ? null : p);

  const barra = (f: FilaNivel) => {
    const e = estadoGrupo(f.ind);
    const [ancho, marca, texto] =
      ver === "pct"
        ? [f.ind.pctGanado, f.ind.pctPlaneado, pctTexto(f.ind.pctGanado)]
        : ver === "spi"
          ? [f.ind.spi === null ? 0 : Math.min(f.ind.spi / 1.5, 1) * 100, 100 / 1.5, spiTexto(f.ind.spi)]
          : [(f.ind.ev / maxBac) * 100, (f.ind.pv / maxBac) * 100, fmt.corto(f.ind.ev)];
    return { e, ancho, marca, texto };
  };

  // The ground line goes above the first basement.
  const primerSotano = filas.findIndex((f) => f.piso && ordenNivel(f.piso) < 0);
  const celda: React.CSSProperties = { padding: "3px 6px", textAlign: "right", whiteSpace: "nowrap" };

  return (
    <div style={{ marginTop: 10, border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#fff", padding: "8px 10px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", alignItems: "center", marginBottom: 6 }}>
        <b style={{ fontSize: 13 }}>Por nivel / piso</b>
        {torres.length > 1 ? (
          <select value={torre} onChange={(e) => onTorre(e.target.value)} style={{ fontSize: 12.5, padding: "2px 4px", fontFamily: "inherit" }} aria-label="Torre del corte por nivel">
            {torres.map((t) => (
              <option key={t} value={t}>
                {nombreTorreCurva(t, ctx)}
              </option>
            ))}
          </select>
        ) : (
          <b style={{ fontSize: 13 }}>· {nombreTorreCurva(torre, ctx)}</b>
        )}
        <span style={{ fontSize: 11.5, color: "var(--tc-gray-500)", marginRight: "auto" }}>corte de la torre con lo marcado · clic en un piso: la curva solo de ese piso (otro clic lo quita)</span>
        <Segmentos label="Qué muestran las barras" value={ver} onChange={setVer} opciones={[["pct", "% ejecutado"], ["spi", "SPI"], ["ganado", fmt.unidad ? "Ejecutado" : "$ ganado"]]} />
      </div>
      {!filas.length ? (
        <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: 0 }}>Nada de lo marcado está en esta torre.</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "flex-start" }}>
          <div style={{ flex: "0 1 340px", minWidth: 260 }}>
            {filas.map((f, i) => {
              const { e, ancho, marca, texto } = barra(f);
              const activo = pisoActivo === f.piso;
              return (
                <div key={f.piso || "-"}>
                  {i === primerSotano && i > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 4, margin: "1px 0" }}>
                      <span style={{ width: 84, textAlign: "right", fontSize: 10, color: "var(--tc-gray-500)" }}>±0,00</span>
                      <span style={{ flex: 1, borderTop: "2px solid #8d6e63" }} />
                    </div>
                  )}
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => elegir(f.piso)}
                    onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && elegir(f.piso)}
                    title={`${etiquetaPiso(f.piso)}: ${pctTexto(f.ind.pctGanado)} ejecutado, ${pctTexto(f.ind.pctPlaneado)} planeado · ${e.texto}`}
                    style={{ display: "flex", alignItems: "center", gap: 4, padding: "2px 0", cursor: "pointer" }}
                  >
                    <span style={{ width: 84, textAlign: "right", fontSize: 12, fontWeight: activo ? 700 : 400, color: activo ? "#0b57d0" : undefined, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{etiquetaPiso(f.piso)}</span>
                    <span style={{ position: "relative", flex: 1, height: 18, background: "#eef1f5", border: activo ? "2px solid #0b57d0" : "1px solid #dadce0", borderRadius: 2 }}>
                      <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(Math.max(ancho, 0), 100)}%`, background: e.barra }} />
                      <span style={{ position: "absolute", left: `${Math.min(Math.max(marca, 0), 100)}%`, top: -3, bottom: -3, width: 2, marginLeft: -1, background: "#202124" }} />
                    </span>
                    <span style={{ width: 62, fontSize: 11.5, fontWeight: 600, color: e.color, whiteSpace: "nowrap" }}>{texto}</span>
                  </div>
                </div>
              );
            })}
            <div style={{ display: "flex", gap: 12, fontSize: 11, color: "var(--tc-gray-600)", margin: "6px 0 0 88px", flexWrap: "wrap" }}>
              <span>
                <span style={{ display: "inline-block", width: 10, height: 8, background: "#d32f2f", marginRight: 4 }} />
                ejecutado (color del semáforo)
              </span>
              <span>
                <span style={{ display: "inline-block", width: 2, height: 10, background: "#202124", marginRight: 4, verticalAlign: "middle" }} />
                {ver === "spi" ? "SPI 1,00" : "planeado al corte"}
              </span>
            </div>
          </div>
          <div style={{ flex: "1 1 520px", minWidth: 0, overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 12, width: "100%" }}>
              <thead>
                <tr style={{ background: "#f1f3f4" }}>
                  {["Nivel", fmt.unidad ? "Cantidad" : "Presupuesto", "Planeado", fmt.unidad ? "Ejecutado" : "Ganado", "% planeado", "% ejecutado", "SPI", "Estado", "Elem. ejecutados", "Tendencia"].map((h, i) => (
                    <th key={h} style={{ ...celda, textAlign: i === 0 || i === 7 ? "left" : "right", fontWeight: 600 }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => {
                  const e = estadoGrupo(f.ind);
                  const activo = pisoActivo === f.piso;
                  return (
                    <tr key={f.piso || "-"} onClick={() => elegir(f.piso)} style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)", cursor: "pointer", background: activo ? "#e8f0fe" : undefined, boxShadow: activo ? "inset 3px 0 0 #0b57d0" : undefined }}>
                      <td style={{ ...celda, textAlign: "left", fontWeight: 600 }}>{etiquetaPiso(f.piso)}</td>
                      <td style={celda}>{fmt.corto(f.ind.bac)}</td>
                      <td style={celda}>{fmt.corto(f.ind.pv)}</td>
                      <td style={celda}>{fmt.corto(f.ind.ev)}</td>
                      <td style={celda}>{pctTexto(f.ind.pctPlaneado)}</td>
                      <td style={{ ...celda, fontWeight: 600 }}>{pctTexto(f.ind.pctGanado)}</td>
                      <td style={{ ...celda, color: e.color, fontWeight: 600 }}>{f.ind.pv > 0 ? spiTexto(f.ind.spi) : "—"}</td>
                      <td style={{ ...celda, textAlign: "left" }}>
                        <Chip texto={e.texto} color={e.color} fondo={e.fondo} />
                      </td>
                      <td style={celda}>
                        {f.ind.ejecutados.toLocaleString("es-CO")} / {f.ind.elementos.toLocaleString("es-CO")}
                      </td>
                      <td style={celda} title={f.tendencia.length > 1 ? `% ejecutado en los últimos periodos: ${f.tendencia.map((v) => num1(v)).join(" → ")}` : undefined}>
                        <Tendencia valores={f.tendencia} color={e.barra} />
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ borderTop: "2px solid var(--tc-gray-300)", fontWeight: 700 }}>
                  <td style={{ ...celda, textAlign: "left" }}>Total {nombreTorreCurva(torre, ctx)}</td>
                  <td style={celda}>{fmt.corto(total.bac)}</td>
                  <td style={celda}>{fmt.corto(total.pv)}</td>
                  <td style={celda}>{fmt.corto(total.ev)}</td>
                  <td style={celda}>{pctTexto(total.pctPlaneado)}</td>
                  <td style={celda}>{pctTexto(total.pctGanado)}</td>
                  <td style={{ ...celda, color: estadoGrupo(total).color }}>{total.pv > 0 ? spiTexto(total.spi) : "—"}</td>
                  <td style={{ ...celda, textAlign: "left" }}>
                    <Chip {...estadoGrupo(total)} />
                  </td>
                  <td style={celda}>
                    {total.ejecutados.toLocaleString("es-CO")} / {total.elementos.toLocaleString("es-CO")}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
