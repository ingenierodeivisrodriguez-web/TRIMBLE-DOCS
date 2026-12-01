"use client";

// The background plan of a floor's map (bloque 6, owner's OK of 01-12-2026): an editor takes a top
// view of the 3D viewer or uploads a PDF / image, checks the floor's points over it and, when they
// do not fall in place, calibrates it with two clicks (where two known points are on the plan).
// Nothing is saved until «Guardar plano»; a new plan leaves the previous one as history.

import { useMemo, useRef, useState } from "react";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import type { Limites, PuntoMapa } from "../../lib/inspeccion-360/mapa";
import { aPixel, type Calibracion, calibrarConDos } from "../../lib/inspeccion-360/plano";
import type { PlanoVista } from "../../lib/inspeccion-360/types";
import { acceptButton, linkButton, message, Notice } from "../presupuesto/ui";
import { imagenDeArchivo, tomarPlanta } from "./planoVisor";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };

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
  pisoZ,
  puntos,
  limites,
  actual,
  alGuardar,
  alCerrar,
}: {
  api: I360Api;
  viewer?: ViewerAPI;
  torre: string;
  piso: string;
  pisoZ: number;
  /** The tower's active points (its floors stand one over the other: same place on the plan). */
  puntos: (PuntoMapa & { mismoPiso: boolean })[];
  limites: Limites | null;
  actual: { vista: PlanoVista; url: string } | null;
  alGuardar: () => void;
  alCerrar: () => void;
}) {
  const [trabajo, setTrabajo] = useState<Trabajo | null>(() =>
    actual ? { url: actual.url, ancho: actual.vista.ancho, alto: actual.vista.alto, calibracion: actual.vista.calibracion, nueva: null, estimada: false } : null,
  );
  const [ocupado, setOcupado] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const par = useMemo(() => parInicial(puntos), [puntos]);
  const [idA, setIdA] = useState(par?.[0] ?? "");
  const [idB, setIdB] = useState(par?.[1] ?? "");
  // Calibrating: which click is next, and the first one.
  const [clic, setClic] = useState<{ paso: 1 | 2; p1?: { u: number; v: number } } | null>(null);
  const caja = useRef<HTMLDivElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const puntoA = puntos.find((p) => p.id === idA);
  const puntoB = puntos.find((p) => p.id === idB);
  const cambio = !!trabajo && (!!trabajo.nueva || JSON.stringify(trabajo.calibracion) !== JSON.stringify(actual?.vista.calibracion ?? null));
  // Why «Guardar plano» cannot be pressed now (shown under it).
  const porQueNo = !trabajo
    ? ""
    : ocupado
      ? ocupado
      : clic
        ? "Termine los dos clics de la calibración (o pulse «Cancelar»)."
        : !trabajo.calibracion
          ? "Falta calibrar el plano: use «Calibrar con dos clics»."
          : !cambio
            ? "No hay cambios que guardar."
            : "";

  async function delVisor() {
    if (!viewer || !limites) return;
    setError("");
    setClic(null);
    setOcupado("Tomando la vista de planta en el visor 3D… (la cámara vuelve sola a donde estaba)");
    try {
      const r = await tomarPlanta(viewer, limites, pisoZ);
      setTrabajo({ url: r.dataUrl, ancho: r.ancho, alto: r.alto, calibracion: r.calibracion, nueva: { origen: "visor", nombre: `Vista de planta del visor 3D (${torre} · ${piso})`, dataUrl: r.dataUrl }, estimada: true });
    } catch (err) {
      setError(`No se pudo tomar la vista del visor: ${message(err)}`);
    } finally {
      setOcupado("");
    }
  }

  async function deArchivo(f: File | undefined) {
    if (!f) return;
    setError("");
    setOcupado(`Preparando ${f.name}…`);
    try {
      const r = await imagenDeArchivo(f);
      setTrabajo({ url: r.dataUrl, ancho: r.ancho, alto: r.alto, calibracion: null, nueva: { origen: "archivo", nombre: f.name, dataUrl: r.dataUrl }, estimada: false });
      setClic({ paso: 1 });
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
      if (archivo.current) archivo.current.value = "";
    }
  }

  function clicEnPlano(ev: React.MouseEvent<HTMLDivElement>) {
    if (!clic || !trabajo || !puntoA || !puntoB) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const p = { u: ((ev.clientX - r.left) / r.width) * trabajo.ancho, v: ((ev.clientY - r.top) / r.height) * trabajo.alto };
    if (clic.paso === 1) return setClic({ paso: 2, p1: p });
    const c = calibrarConDos(puntoA, clic.p1!, puntoB, p);
    setClic(null);
    if (typeof c === "string") return setError(c);
    setError("");
    setTrabajo({ ...trabajo, calibracion: c, estimada: false });
  }

  async function guardar() {
    if (!trabajo?.calibracion) return;
    setError("");
    setOcupado("Guardando el plano…");
    try {
      if (trabajo.nueva) await api.subirPlano({ torre, piso, origen: trabajo.nueva.origen, nombreOriginal: trabajo.nueva.nombre, imagen: trabajo.nueva.dataUrl, calibracion: trabajo.calibracion });
      else if (actual) await api.calibrarPlano(actual.vista.id, actual.vista.version, trabajo.calibracion);
      alGuardar();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  // Marks drawn over the image, in image pixels; about 7 screen px whatever the zoom.
  const anchoVisto = (caja.current?.clientWidth ?? 360) * zoom;
  const r = trabajo ? (trabajo.ancho / Math.max(anchoVisto, 1)) * 7 : 7;
  const objetivo = clic ? (clic.paso === 1 ? puntoA : puntoB) : null;

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#fff", overflow: "auto", padding: 10, fontSize: 13, fontFamily: "inherit" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <b style={{ flex: 1, fontSize: 14 }}>🗺 Plano del piso {torre} · {piso}</b>
        <button style={boton} onClick={alCerrar}>Cerrar</button>
      </div>
      <p style={{ fontSize: 12, color: "var(--tc-gray-600)", margin: "4px 0 8px" }}>
        {actual
          ? `Plano actual: ${actual.vista.origen === "visor" ? "vista de planta del visor 3D" : actual.vista.nombreOriginal || "archivo cargado"}, puesto por ${actual.vista.creadoPorNombre || "—"} el ${fmtFecha(actual.vista.creado)}${actual.vista.calibracion ? "" : " (sin calibrar)"}.`
          : "Este piso todavía no tiene plano de fondo: el mapa usa el plano aproximado que sale del modelo."}{" "}
        Al guardar un plano nuevo, el anterior queda en el historial.
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button style={boton} disabled={!!ocupado || !viewer || !limites} onClick={delVisor} title="Cámara de planta sobre el piso, con el modelo cortado a 1,2 m; la cámara vuelve a donde estaba">
          📷 Tomar vista de planta del visor 3D
        </button>
        <button style={boton} disabled={!!ocupado} onClick={() => archivo.current?.click()}>📄 Cargar PDF o imagen</button>
        <input ref={archivo} type="file" accept="application/pdf,.pdf,image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => deArchivo(e.target.files?.[0])} />
      </div>
      {ocupado && <p style={{ fontSize: 12, margin: "6px 0 0" }}>⏳ {ocupado}</p>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}

      {trabajo && (
        <>
          <div style={{ marginTop: 8, padding: 6, background: "#f6f8fb", border: "1px solid var(--tc-gray-200)", borderRadius: 6 }}>
            {puntos.length < 2 ? (
              <span style={{ fontSize: 12 }}>Para calibrar hacen falta dos puntos de captura en esta torre.</span>
            ) : (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
                Calibrar con
                <select value={idA} onChange={(e) => setIdA(e.target.value)} style={{ fontSize: 12 }} disabled={!!clic}>
                  {puntos.map((p) => <option key={p.id} value={p.id} disabled={p.id === idB}>{p.etiqueta} {p.espacio}{p.mismoPiso ? "" : " (otro piso)"}</option>)}
                </select>
                y
                <select value={idB} onChange={(e) => setIdB(e.target.value)} style={{ fontSize: 12 }} disabled={!!clic}>
                  {puntos.map((p) => <option key={p.id} value={p.id} disabled={p.id === idA}>{p.etiqueta} {p.espacio}{p.mismoPiso ? "" : " (otro piso)"}</option>)}
                </select>
                {clic ? (
                  <button style={boton} onClick={() => setClic(null)}>Cancelar</button>
                ) : (
                  <button style={{ ...boton, borderColor: "#E65100", color: "#E65100" }} onClick={() => setClic({ paso: 1 })}>🎯 Calibrar con dos clics</button>
                )}
              </div>
            )}
            {objetivo && (
              <Notice kind="info" style={{ marginTop: 6 }}>
                Clic {clic!.paso} de 2: haga clic en el plano exactamente donde está <b>{objetivo.etiqueta}</b> ({objetivo.espacio || "sin espacio"}), es decir, donde va el trípode.
                {objetivo.mismoPiso ? "" : " Es de otro piso de la torre: como los pisos están uno encima de otro, va en el mismo sitio del plano."}
                {trabajo.nueva?.origen === "visor" ? " En la vista del visor se ven los íconos de los puntos." : ""} Use el zoom para afinar.
              </Notice>
            )}
            {!clic && trabajo.calibracion && (
              <p style={{ fontSize: 12, margin: "6px 0 0", color: trabajo.estimada ? "#8a6d00" : "#1e6b2e" }}>
                {trabajo.estimada
                  ? "Calibración estimada desde la cámara del visor: revise que cada círculo azul caiga sobre su punto. Si no caen, use «Calibrar con dos clics»."
                  : "Los círculos azules muestran dónde quedan los puntos con esta calibración: revise que caigan en su sitio."}
              </p>
            )}
            {!clic && !trabajo.calibracion && <p style={{ fontSize: 12, margin: "6px 0 0", color: "#8a6d00" }}>Falta calibrar el plano.</p>}
          </div>

          <div style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0", fontSize: 12 }}>
            Zoom
            {[1, 2, 3, 4].map((z) => (
              <button key={z} style={{ ...boton, ...(zoom === z ? { background: "#263238", color: "#fff", borderColor: "#263238" } : {}) }} onClick={() => setZoom(z)}>
                {z}×
              </button>
            ))}
          </div>
          <div ref={caja} style={{ overflow: "auto", maxHeight: "62vh", border: "1px solid var(--tc-gray-300)", borderRadius: 4, background: "#eceff1" }}>
            <div onClick={clicEnPlano} style={{ position: "relative", width: `${zoom * 100}%`, cursor: clic ? "crosshair" : "default", lineHeight: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={trabajo.url} alt={`Plano del piso ${torre} · ${piso}`} style={{ width: "100%", height: "auto", display: "block", userSelect: "none" }} draggable={false} />
              <svg viewBox={`0 0 ${trabajo.ancho} ${trabajo.alto}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
                {trabajo.calibracion &&
                  !clic &&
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
                {clic?.p1 && <circle cx={clic.p1.u} cy={clic.p1.v} r={r} fill="none" stroke="#E65100" strokeWidth={r * 0.4} />}
              </svg>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            <button
              style={{ ...acceptButton, ...(porQueNo ? { opacity: 0.45, cursor: "not-allowed" } : {}) }}
              disabled={!!porQueNo}
              onClick={guardar}
              title={porQueNo || "Guarda el plano y su calibración para este piso"}
            >
              Guardar plano
            </button>
            <button style={boton} onClick={alCerrar}>Cerrar sin guardar</button>
          </div>
          {porQueNo && <p style={{ fontSize: 12, margin: "4px 0 0", color: "#8a6d00" }}>{ocupado ? `⏳ ${porQueNo}` : porQueNo}</p>}
          {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
        </>
      )}
    </div>
  );
}
