"use client";

// The background plan of a floor's map (bloque 6; «Configuración inicial» approved by the owner on
// 01-12-2026): an editor uploads a PDF / image or takes a top view of the 3D viewer, and calibrates
// it with two clicks on the plan and the same two spots in the 3D model (corners, columns), or with
// two capture points of the tower when there are some. A plan may be saved uncalibrated and
// calibrated later: the photo map uses it only once calibrated. Nothing is saved until «Guardar
// plano»; a new plan leaves the previous one as history.

import { useMemo, useRef, useState } from "react";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import type { Limites, PuntoMapa } from "../../lib/inspeccion-360/mapa";
import { aPixel, type Calibracion, calibrarConDos } from "../../lib/inspeccion-360/plano";
import type { PlanoVista } from "../../lib/inspeccion-360/types";
import { acceptButton, linkButton, message, Notice } from "../presupuesto/ui";
import { imagenDeArchivo, recortarImagen, tomarVistaActual } from "./planoVisor";
import { contornoEnImagen, hipotesisDeEscala, orthoSizeDe, revisarPlanta } from "../../lib/inspeccion-360/capturaPlanta";
import type { Caja } from "../../lib/inspeccion-360/elementos";
import { probarPlantaDelModelo, type ResultadoPrueba } from "./capturaVisor";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
type Lugar3D = { x: number; y: number; z: number };
type Px = { u: number; v: number };

interface Trabajo {
  url: string;
  ancho: number;
  alto: number;
  calibracion: Calibracion | null;
  /** A new image not saved yet. */
  nueva: { origen: "visor" | "archivo"; nombre: string; dataUrl: string } | null;
  /** The calibration is the viewer's estimate (to be checked). */
  estimada: boolean;
}

/** Calibrating: with two spots of the 3D model, or with two capture points. */
type Calibrando =
  | { modo: "modelo"; paso: "plano1" | "modelo1" | "plano2" | "modelo2"; p1?: Px; m1?: Lugar3D; p2?: Px }
  | { modo: "puntos"; paso: 1 | 2; p1?: Px };

/** The two points farthest apart (the best pair to calibrate with). */
function parInicial(puntos: PuntoMapa[]): [string, string] | null {
  let mejor: [string, string] | null = null;
  let d = -1;
  for (let i = 0; i < puntos.length; i++)
    for (let j = i + 1; j < puntos.length; j++) {
      const x = Math.hypot(puntos[i].x - puntos[j].x, puntos[i].y - puntos[j].y);
      if (x > d) [d, mejor] = [x, [puntos[i].id, puntos[j].id]];
    }
  return mejor;
}

export default function PlanoPiso({
  api,
  viewer,
  torre,
  piso,
  puntos,
  actual,
  referencia,
  alPedirClicModelo,
  alCancelarClicModelo,
  alGuardar,
  alCerrar,
}: {
  api: I360Api;
  viewer?: ViewerAPI;
  torre: string;
  piso: string;
  /** The floor's level (m); null when the floor has no point yet (a click on its floor gives it). */
  pisoZ: number | null;
  /** The tower's active points (its floors stand one over the other: same place on the plan). */
  puntos: (PuntoMapa & { mismoPiso: boolean })[];
  /** Around the floor's points; null without points (the click on the floor centres the view). */
  limites: Limites | null;
  actual: { vista: PlanoVista; url: string } | null;
  /** The floor's reference element (📍), for the plan taken from the model (fase 2: a test). */
  referencia?: { nombre: string; caja: Caja } | null;
  /** Waits for a click in the 3D model (its position, or null if cancelled). */
  alPedirClicModelo?: () => Promise<Lugar3D | null>;
  alCancelarClicModelo?: () => void;
  alGuardar: () => void;
  alCerrar: () => void;
}) {
  const [trabajo, setTrabajo] = useState<Trabajo | null>(() =>
    actual ? { url: actual.url, ancho: actual.vista.ancho, alto: actual.vista.alto, calibracion: actual.vista.calibracion, nueva: null, estimada: false } : null,
  );
  const [ocupado, setOcupado] = useState("");
  // Fase 2 (04-12-2026): the test of the plan taken from the model, to measure the viewer in Trimble.
  const [prueba, setPrueba] = useState<ResultadoPrueba | null>(null);
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const par = useMemo(() => parInicial(puntos), [puntos]);
  const [idA, setIdA] = useState(par?.[0] ?? "");
  const [idB, setIdB] = useState(par?.[1] ?? "");
  const [cal, setCal] = useState<Calibrando | null>(null);
  // Choosing the area of a new image (image pixels): dragged, or one click on a corner and another
  // on the opposite one (the rectangle follows the pointer in between).
  const [recorte, setRecorte] = useState<{ desde?: Px; hasta?: Px; fase: "nada" | "arrastrando" | "segundaEsquina" | "listo" } | null>(null);
  // Where the pointer went down (screen px): a press that hardly moves is a click, not a drag.
  const inicioPx = useRef<{ x: number; y: number } | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const puntoA = puntos.find((p) => p.id === idA);
  const puntoB = puntos.find((p) => p.id === idB);
  const delPiso = puntos.filter((p) => p.mismoPiso);
  const cambio = !!trabajo && (!!trabajo.nueva || JSON.stringify(trabajo.calibracion) !== JSON.stringify(actual?.vista.calibracion ?? null));
  // Why «Guardar plano» cannot be pressed now (shown under it). A new plan may be saved uncalibrated.
  const porQueNo = !trabajo
    ? ""
    : ocupado
      ? ocupado
      : recorte
        ? "Termine de elegir el área del plano (o use toda la imagen)."
        : cal
        ? "Termine la calibración (o pulse «Cancelar»)."
        : !trabajo.calibracion && !trabajo.nueva
          ? "Falta calibrar el plano."
          : !cambio
            ? "No hay cambios que guardar."
            : "";

  function cancelar() {
    if (cal?.modo === "modelo" && cal.paso.startsWith("modelo")) alCancelarClicModelo?.();
    setCal(null);
  }

  /** Fase 2: takes the floor from the model (cut both ways) and shows it with the outlines to compare. */
  async function probarDesdeModelo() {
    if (!viewer || !referencia) return;
    setError("");
    setPrueba(null);
    setOcupado("Probando el plano desde el modelo 3D…");
    try {
      setPrueba(await probarPlantaDelModelo(viewer, referencia.caja, setOcupado));
    } catch (err) {
      setError(`La prueba no se pudo hacer: ${message(err)}`);
    } finally {
      setOcupado("");
    }
  }

  /** The 3D viewer's view as the person left it (area, orientation, zoom); then they mark the area. */
  async function delVisor() {
    if (!viewer) return;
    setError("");
    cancelar();
    setOcupado("Tomando la vista del visor 3D tal como está…");
    try {
      const r = await tomarVistaActual(viewer);
      setTrabajo({ url: r.dataUrl, ancho: r.ancho, alto: r.alto, calibracion: null, nueva: { origen: "visor", nombre: `Vista del visor 3D (${torre} · ${piso})`, dataUrl: r.dataUrl }, estimada: false });
      setRecorte({ fase: "nada" });
    } catch (err) {
      setError(`No se pudo tomar la vista del visor: ${message(err)}`);
    } finally {
      setOcupado("");
    }
  }

  /** Keeps only the marked area of the new image (the calibration is done after it). */
  async function usarArea() {
    if (!trabajo?.nueva || !recorte?.desde || !recorte.hasta || !areaValida) return;
    setOcupado("Recortando el área…");
    try {
      const r = await recortarImagen(trabajo.nueva.dataUrl, { u0: recorte.desde.u, v0: recorte.desde.v, u1: recorte.hasta.u, v1: recorte.hasta.v });
      setTrabajo({ ...trabajo, url: r.dataUrl, ancho: r.ancho, alto: r.alto, calibracion: null, estimada: false, nueva: { ...trabajo.nueva, dataUrl: r.dataUrl } });
      setRecorte(null);
      setError("");
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  /** Where the pointer is on the image, in image pixels. */
  function enImagen(ev: React.MouseEvent<HTMLDivElement> | React.PointerEvent<HTMLDivElement>): Px | null {
    if (!trabajo) return null;
    const r = ev.currentTarget.getBoundingClientRect();
    return { u: Math.min(Math.max(((ev.clientX - r.left) / r.width) * trabajo.ancho, 0), trabajo.ancho), v: Math.min(Math.max(((ev.clientY - r.top) / r.height) * trabajo.alto, 0), trabajo.alto) };
  }

  async function deArchivo(f: File | undefined) {
    if (!f) return;
    setError("");
    cancelar();
    setOcupado(`Preparando ${f.name}…`);
    try {
      const r = await imagenDeArchivo(f);
      setTrabajo({ url: r.dataUrl, ancho: r.ancho, alto: r.alto, calibracion: null, nueva: { origen: "archivo", nombre: f.name, dataUrl: r.dataUrl }, estimada: false });
      setRecorte({ fase: "nada" });
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
      if (archivo.current) archivo.current.value = "";
    }
  }

  function terminar(m1: { x: number; y: number }, p1: Px, m2: { x: number; y: number }, p2: Px) {
    const c = calibrarConDos(m1, p1, m2, p2);
    setCal(null);
    if (typeof c === "string") return setError(c);
    setError("");
    setTrabajo((t) => (t ? { ...t, calibracion: c, estimada: false } : t));
  }

  /** The model click of a «modelo» calibration step. */
  async function pedirModelo(siguiente: Calibrando & { modo: "modelo" }) {
    setCal(siguiente);
    const m = (await alPedirClicModelo?.()) ?? null;
    if (!m) return setCal(null);
    if (siguiente.paso === "modelo1") setCal({ modo: "modelo", paso: "plano2", p1: siguiente.p1, m1: m });
    else terminar(siguiente.m1!, siguiente.p1!, m, siguiente.p2!);
  }

  function clicEnPlano(ev: React.MouseEvent<HTMLDivElement>) {
    if (!cal || !trabajo || recorte) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const p = { u: ((ev.clientX - r.left) / r.width) * trabajo.ancho, v: ((ev.clientY - r.top) / r.height) * trabajo.alto };
    if (cal.modo === "puntos") {
      if (!puntoA || !puntoB) return;
      if (cal.paso === 1) return setCal({ modo: "puntos", paso: 2, p1: p });
      return terminar(puntoA, cal.p1!, puntoB, p);
    }
    if (cal.paso === "plano1") pedirModelo({ modo: "modelo", paso: "modelo1", p1: p });
    else if (cal.paso === "plano2") pedirModelo({ modo: "modelo", paso: "modelo2", p1: cal.p1, m1: cal.m1, p2: p });
  }

  async function guardar() {
    if (!trabajo) return;
    setError("");
    setOcupado("Guardando el plano…");
    try {
      if (trabajo.nueva) await api.subirPlano({ torre, piso, origen: trabajo.nueva.origen, nombreOriginal: trabajo.nueva.nombre, imagen: trabajo.nueva.dataUrl, calibracion: trabajo.calibracion });
      else if (actual && trabajo.calibracion) await api.calibrarPlano(actual.vista.id, actual.vista.version, trabajo.calibracion);
      alGuardar();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  const anchoArea = recorte?.desde && recorte.hasta ? Math.round(Math.abs(recorte.hasta.u - recorte.desde.u)) : 0;
  const altoArea = recorte?.desde && recorte.hasta ? Math.round(Math.abs(recorte.hasta.v - recorte.desde.v)) : 0;
  const areaValida = recorte?.fase === "listo" && anchoArea >= 10 && altoArea >= 10;

  // Marks drawn over the image, in image pixels; about 7 screen px whatever the zoom.
  const anchoVisto = (caja.current?.clientWidth ?? 360) * zoom;
  const r = trabajo ? (trabajo.ancho / Math.max(anchoVisto, 1)) * 7 : 7;
  const marcas: Px[] = cal ? [cal.p1, cal.modo === "modelo" ? cal.p2 : undefined].filter((x): x is Px => !!x) : [];
  const instruccion = !cal
    ? ""
    : cal.modo === "puntos"
      ? `Clic ${cal.paso} de 2: haga clic en el plano exactamente donde está ${(cal.paso === 1 ? puntoA : puntoB)?.etiqueta ?? ""} (${(cal.paso === 1 ? puntoA : puntoB)?.espacio || "sin espacio"}), donde va el trípode.${(cal.paso === 1 ? puntoA : puntoB)?.mismoPiso === false ? " Es de otro piso de la torre: como los pisos están uno encima de otro, va en el mismo sitio del plano." : ""}`
      : {
          plano1: "Sitio 1 de 2: haga clic en el plano sobre un sitio que reconozca también en el modelo (una esquina de muro, una columna).",
          modelo1: "Sitio 1 de 2: ahora haga clic en ese mismo sitio en el modelo 3D (fuera de este panel).",
          plano2: "Sitio 2 de 2: haga clic en el plano sobre otro sitio, lo más lejos posible del primero.",
          modelo2: "Sitio 2 de 2: ahora haga clic en ese mismo sitio en el modelo 3D.",
        }[cal.paso];

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#fff", overflow: "auto", padding: 10, fontSize: 13, fontFamily: "inherit" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <b style={{ flex: 1, fontSize: 14 }}>🗺 Plano del piso {torre} · {piso}</b>
        <button style={boton} onClick={() => { cancelar(); alCerrar(); }}>Cerrar</button>
      </div>
      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "4px 0 8px" }}>
        {actual
          ? `Plano actual: ${actual.vista.origen === "visor" ? "vista de planta del visor 3D" : actual.vista.nombreOriginal || "archivo cargado"}, puesto por ${actual.vista.creadoPorNombre || "—"} el ${fmtFecha(actual.vista.creado)}${actual.vista.calibracion ? "" : " (sin calibrar)"}.`
          : "Este piso todavía no tiene plano."}{" "}
        Al guardar un plano nuevo, el anterior queda en el historial.
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button style={boton} disabled={!!ocupado} onClick={() => archivo.current?.click()}>📄 Cargar PDF o imagen</button>
        <button style={boton} disabled={!!ocupado || !viewer} onClick={delVisor} title="Toma la vista del visor 3D tal como está ahora: área, orientación y zoom">
          📷 Tomar la vista del visor 3D
        </button>
        <input ref={archivo} type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => deArchivo(e.target.files?.[0])} />
      </div>
      <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "4px 0 0" }}>
        Para tomar la vista del visor: antes deje el modelo 3D como quiere ver el plano (vista de planta, girada y con el zoom que prefiera, con los cortes que quiera). Se toma tal cual y luego marca el área.
      </p>
      {ocupado && <p style={{ fontSize: 12, margin: "6px 0 0" }}>⏳ {ocupado}</p>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}

      {viewer && referencia && (
        <div style={{ marginTop: 8, padding: 6, background: "#f3f8fc", border: "1px dashed #0063A3", borderRadius: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 160, fontSize: 12 }}>
              🧪 <b>Prueba: plano desde el modelo 3D</b> con 📍 {referencia.nombre || "el elemento de referencia"}. No guarda nada; su vista del visor vuelve a quedar como estaba.
            </span>
            <button style={boton} disabled={!!ocupado} onClick={probarDesdeModelo}>Probar</button>
            {prueba && <button style={boton} onClick={() => setPrueba(null)}>Cerrar prueba</button>}
          </div>
          {prueba && (
            <>
              {(() => {
                const im = prueba.imagenes[0];
                if (!im) return <Notice kind="error" style={{ marginTop: 6 }}>El visor no devolvió la imagen.</Notice>;
                const leido = (prueba.camaraLeida as { orthoSize?: unknown } | null)?.orthoSize;
                const hip = hipotesisDeEscala(prueba.encuadre, im.ancho, im.alto, typeof leido === "number" ? leido : null);
                const cm = typeof prueba.calibracionMarcas === "string" ? null : prueba.calibracionMarcas;
                const grosor = Math.max(im.ancho / 300, 2);
                const revisada = cm ?? hip[0].calibracion;
                return (
                  <>
                    <p style={{ fontSize: 12, margin: "6px 0 0" }}>
                      Dígale a Claude: <b>1)</b> si ve los dos círculos de color (magenta y cian) en la imagen y <b>2)</b> qué contorno cae sobre el elemento 📍: <b style={{ color: "#7B1FA2" }}>morado</b> (calibrado con las marcas), <b style={{ color: "#DA212C" }}>rojo</b> (escala que dice el visor) u otro.
                    </p>
                    <figure style={{ margin: "8px 0 0" }}>
                      <figcaption style={{ fontSize: 12, fontWeight: 600 }}>Corte +Z · {im.ancho} × {im.alto} px</figcaption>
                      <svg viewBox={`${-im.ancho * 0.3} ${-im.alto * 0.3} ${im.ancho * 1.6} ${im.alto * 1.6}`} style={{ width: "100%", display: "block", border: "1px solid #CBCDD6", background: "#f4f5f7" }}>
                        <rect x={0} y={0} width={im.ancho} height={im.alto} fill="#fff" stroke="#9aa0a6" strokeWidth={2} />
                        <image href={im.dataUrl} x={0} y={0} width={im.ancho} height={im.alto} />
                        {hip.map((h) => (
                          <polygon key={h.clave} points={contornoEnImagen(h.calibracion, referencia.caja)} fill="none" stroke={h.color} strokeWidth={grosor} strokeDasharray={h.clave === "leido" ? undefined : "12 8"} />
                        ))}
                        {cm && <polygon points={contornoEnImagen(cm, referencia.caja)} fill="none" stroke="#7B1FA2" strokeWidth={grosor * 1.5} />}
                        {prueba.marcas.map((m, i) => m.imagen && <circle key={i} cx={m.imagen.u} cy={m.imagen.v} r={grosor * 8} fill="none" stroke="#111" strokeWidth={grosor} />)}
                      </svg>
                    </figure>
                    <ul style={{ fontSize: 11.5, margin: "6px 0 0", paddingLeft: 18 }}>
                      <li style={{ color: "#7B1FA2" }}>morado: calibrado con las dos marcas{cm ? ` (equivale a ${orthoSizeDe(cm, im.alto)} m de alto)` : ` — ${prueba.calibracionMarcas}`}</li>
                      {hip.map((h) => (
                        <li key={h.clave} style={{ color: h.color }}>{h.nombre}</li>
                      ))}
                    </ul>
                    <p style={{ fontSize: 11.5, margin: "4px 0 0", color: "var(--tc-gray-600)" }}>
                      Marcas: {prueba.marcas.map((m, i) => `${i ? "cian" : "magenta"} ${m.imagen ? `encontrada (${m.imagen.n} px)` : "no encontrada"}`).join(" · ")}. Revisión ({cm ? "con las marcas" : "con la escala del visor"}): {revisarPlanta(revisada, referencia.caja, im.ancho, im.alto) ?? "el elemento queda completo en la imagen."}
                    </p>
                  </>
                );
              })()}
              {prueba.avisos.map((a) => <Notice key={a} kind="warning" style={{ marginTop: 4 }}>{a}</Notice>)}
              <details style={{ fontSize: 11, marginTop: 4 }}>
                <summary>Datos técnicos para Claude</summary>
                <pre style={{ whiteSpace: "pre-wrap", wordBreak: "break-all", margin: 0 }}>{JSON.stringify({ pedida: prueba.encuadre.camara, leida: prueba.camaraLeida, caja: referencia.caja, marcas: prueba.marcas, calibracionMarcas: prueba.calibracionMarcas }, null, 1)}</pre>
              </details>
            </>
          )}
        </div>
      )}

      {trabajo && (
        <>
          {recorte && (
            <div style={{ marginTop: 8, padding: 6, background: "#fff8f0", border: "1px solid #ffcc80", borderRadius: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Área del plano</div>
              <p style={{ fontSize: 12, margin: 0 }}>
                {recorte.fase === "segundaEsquina"
                  ? "Ahora haga clic en la esquina opuesta del área."
                  : "Arrastre sobre la imagen para marcar el área que quiere como plano, o haga clic en una esquina y luego en la esquina opuesta."}
              </p>
              {areaValida && <p style={{ fontSize: 12, margin: "4px 0 0", color: "#1e6b2e" }}>Área marcada: {anchoArea.toLocaleString("es-CO")} × {altoArea.toLocaleString("es-CO")} px. Si no es la que quiere, vuelva a marcarla.</p>}
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                <button
                  style={{ ...boton, borderColor: "#E65100", color: "#E65100", ...(!areaValida || ocupado ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}
                  disabled={!areaValida || !!ocupado}
                  onClick={usarArea}
                  title={areaValida ? "Deja solo el área marcada como plano" : "Primero marque el área sobre la imagen"}
                >
                  ✂ Usar el área marcada
                </button>
                <button style={boton} disabled={!!ocupado} onClick={() => setRecorte(null)}>Usar toda la imagen</button>
              </div>
            </div>
          )}
          {!recorte && (
          <div style={{ marginTop: 8, padding: 6, background: "#f6f8fb", border: "1px solid var(--tc-gray-300)", borderRadius: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ flex: 1 }}>Calibrar (escala, giro y posición del plano)</span>
              {trabajo.nueva && !cal && (
                <button style={{ ...boton, fontWeight: 400 }} onClick={() => setRecorte({ fase: "nada" })}>✂ Recortar</button>
              )}
            </div>
            {cal ? (
              <>
                <Notice kind="info">{instruccion} Use el zoom para afinar.</Notice>
                <button style={{ ...boton, marginTop: 6 }} onClick={cancelar}>Cancelar</button>
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <button
                    style={{ ...boton, borderColor: "#E65100", color: "#E65100" }}
                    disabled={!alPedirClicModelo}
                    onClick={() => setCal({ modo: "modelo", paso: "plano1" })}
                    title="Dos sitios que se reconozcan en el plano y en el modelo: esquinas de muros, columnas"
                  >
                    🎯 Con dos sitios del modelo 3D
                  </button>
                  <span style={{ fontSize: 11.5, color: "var(--tc-gray-500)" }}>clic en el plano y luego en el mismo sitio del modelo, dos veces</span>
                </div>
                {puntos.length >= 2 && (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                    <button style={boton} onClick={() => setCal({ modo: "puntos", paso: 1 })}>🎯 Con dos puntos de captura</button>
                    <select value={idA} onChange={(e) => setIdA(e.target.value)} style={{ fontSize: 12 }}>
                      {puntos.map((p) => <option key={p.id} value={p.id} disabled={p.id === idB}>{p.etiqueta} {p.espacio}{p.mismoPiso ? "" : " (otro piso)"}</option>)}
                    </select>
                    y
                    <select value={idB} onChange={(e) => setIdB(e.target.value)} style={{ fontSize: 12 }}>
                      {puntos.map((p) => <option key={p.id} value={p.id} disabled={p.id === idA}>{p.etiqueta} {p.espacio}{p.mismoPiso ? "" : " (otro piso)"}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}
            {!cal && trabajo.calibracion && (
              <p style={{ fontSize: 12, margin: "6px 0 0", color: trabajo.estimada ? "#8a6d00" : "#1e6b2e" }}>
                {trabajo.estimada
                  ? "Calibración estimada desde la cámara del visor: revise que los círculos caigan sobre sus puntos; si no, calibre."
                  : delPiso.length
                    ? "✓ Calibrado. Los círculos azules muestran dónde quedan los puntos del piso: revise que caigan en su sitio."
                    : "✓ Calibrado."}
              </p>
            )}
            {!cal && !trabajo.calibracion && (
              <p style={{ fontSize: 12, margin: "6px 0 0", color: "#8a6d00" }}>Sin calibrar: puede guardarlo así y calibrarlo después; el mapa de las fotos lo usa cuando esté calibrado.</p>
            )}
          </div>
          )}

          <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0", fontSize: 12 }}>
            Zoom
            {[1, 2, 3, 4].map((z) => (
              <button key={z} style={{ ...boton, ...(zoom === z ? { background: "#263238", color: "#fff", borderColor: "#263238" } : {}) }} onClick={() => setZoom(z)}>
                {z}×
              </button>
            ))}
          </div>
          <div ref={caja} style={{ overflow: "auto", maxHeight: "62vh", border: "1px solid var(--tc-gray-300)", borderRadius: 4, background: "#eceff1" }}>
            <div
              onClick={clicEnPlano}
              onPointerDown={(ev) => {
                if (!recorte || (ev.pointerType === "mouse" && ev.button !== 0)) return;
                ev.preventDefault();
                const p = enImagen(ev);
                if (!p) return;
                setError("");
                if (recorte.fase === "segundaEsquina") {
                  // Second click of the two-click way: the opposite corner.
                  inicioPx.current = null;
                  setRecorte((r) => (r ? { ...r, hasta: p, fase: "listo" } : r));
                  return;
                }
                inicioPx.current = { x: ev.clientX, y: ev.clientY };
                ev.currentTarget.setPointerCapture?.(ev.pointerId);
                setRecorte({ desde: p, hasta: p, fase: "arrastrando" });
              }}
              onPointerMove={(ev) => {
                if (recorte?.fase !== "arrastrando" && recorte?.fase !== "segundaEsquina") return;
                const p = enImagen(ev);
                if (p) setRecorte((r) => (r && (r.fase === "arrastrando" || r.fase === "segundaEsquina") ? { ...r, hasta: p } : r));
              }}
              onPointerUp={(ev) => {
                if (recorte?.fase !== "arrastrando") return;
                const ini = inicioPx.current;
                inicioPx.current = null;
                // Hardly moved: it was a click on the first corner; the next click closes the area.
                const clic = !ini || Math.abs(ev.clientX - ini.x) + Math.abs(ev.clientY - ini.y) < 6;
                const p = enImagen(ev);
                setRecorte((r) => (r ? { ...r, hasta: clic ? r.hasta : (p ?? r.hasta), fase: clic ? "segundaEsquina" : "listo" } : r));
              }}
              onPointerCancel={() => {
                inicioPx.current = null;
                setRecorte((r) => (r ? { fase: "nada" } : r));
              }}
              style={{ position: "relative", width: `${zoom * 100}%`, cursor: recorte || (cal && (cal.modo === "puntos" || cal.paso.startsWith("plano"))) ? "crosshair" : "default", lineHeight: 0, touchAction: recorte ? "none" : "auto" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={trabajo.url} alt={`Plano del piso ${torre} · ${piso}`} style={{ width: "100%", height: "auto", display: "block", userSelect: "none" }} draggable={false} />
              <svg viewBox={`0 0 ${trabajo.ancho} ${trabajo.alto}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
                {trabajo.calibracion &&
                  !cal &&
                  !recorte &&
                  puntos.map((p) => {
                    const q = aPixel(trabajo.calibracion!, p.x, p.y);
                    return (
                      <g key={p.id}>
                        <circle cx={q.u} cy={q.v} r={r} fill={p.mismoPiso ? "#1565C0" : "#64B5F6"} stroke="#fff" strokeWidth={r * 0.3} />
                        <text x={q.u + r * 1.4} y={q.v + r * 0.5} fontSize={r * 1.6} fontWeight={700} fill="#0d47a1" stroke="#fff" strokeWidth={r * 0.4} paintOrder="stroke">
                          {p.etiqueta}
                        </text>
                      </g>
                    );
                  })}
                {recorte?.desde && recorte.hasta && (
                  <rect
                    x={Math.min(recorte.desde.u, recorte.hasta.u)}
                    y={Math.min(recorte.desde.v, recorte.hasta.v)}
                    width={Math.abs(recorte.hasta.u - recorte.desde.u)}
                    height={Math.abs(recorte.hasta.v - recorte.desde.v)}
                    fill="rgba(230,81,0,.12)"
                    stroke="#E65100"
                    strokeWidth={r * 0.35}
                    strokeDasharray={`${r} ${r * 0.6}`}
                  />
                )}
                {marcas.map((m, i) => (
                  <g key={i}>
                    <circle cx={m.u} cy={m.v} r={r} fill="none" stroke="#E65100" strokeWidth={r * 0.4} />
                    <text x={m.u + r * 1.4} y={m.v + r * 0.5} fontSize={r * 1.6} fontWeight={700} fill="#E65100" stroke="#fff" strokeWidth={r * 0.4} paintOrder="stroke">
                      {i + 1}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button
              style={{ ...acceptButton, ...(porQueNo ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}
              disabled={!!porQueNo}
              onClick={guardar}
              title={porQueNo || "Guarda el plano para este piso"}
            >
              {trabajo.calibracion || !trabajo.nueva ? "Guardar plano" : "Guardar plano sin calibrar"}
            </button>
            <button style={boton} onClick={() => { cancelar(); alCerrar(); }}>Cerrar sin guardar</button>
          </div>
          {porQueNo && <p style={{ fontSize: 12, margin: "4px 0 0", color: "#8a6d00" }}>{ocupado ? `⏳ ${porQueNo}` : porQueNo}</p>}
          {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
        </>
      )}
    </div>
  );
}
