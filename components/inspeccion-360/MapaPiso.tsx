"use client";

// The floor map of the 360° photo viewer: the plan of the floor (from the model's boxes), the points
// of the same tower and floor (a click walks to one) and the radar, the slice of the floor the photo
// looks at, turning with the photo. Only the map redraws while the photo turns: the camera comes
// through a CanalVista instead of the sheet's state.

import { useEffect, useMemo, useState } from "react";
import { anguloVisible, azimutDeVista, type DatosMapa, sectorRadar } from "../../lib/inspeccion-360/mapa";
import type { VistaFoto } from "./Visor360";

/** Where the photo looks, told to whoever listens (the map), without re-rendering the sheet. */
export class CanalVista {
  private oyentes = new Set<(v: VistaFoto) => void>();
  ultima: VistaFoto | undefined;
  emitir(v: VistaFoto) {
    this.ultima = v;
    for (const f of this.oyentes) f(v);
  }
  escuchar(f: (v: VistaFoto) => void): () => void {
    this.oyentes.add(f);
    return () => {
      this.oyentes.delete(f);
    };
  }
}

const AZUL = "#1565C0";
const NARANJA = "#E65100";
const GRIS = "#90A4AE";

export default function MapaPiso({
  datos,
  canal,
  aspecto = 1.6,
  alIr,
  ancho = 240,
  estilo,
  cargando,
}: {
  datos: DatosMapa;
  canal: CanalVista;
  /** Width / height of the photo on screen (for the radar's angle). */
  aspecto?: number;
  /** Walk to a point (only points with photos, not the current one). */
  alIr?: (puntoId: string, etiqueta: string) => void;
  /** Width in px when open. */
  ancho?: number;
  estilo?: React.CSSProperties;
  /** Text while the plan is read from the model. */
  cargando?: string;
}) {
  const [vista, setVista] = useState<VistaFoto | undefined>(canal.ultima);
  const [abierto, setAbierto] = useState(true);
  const [grande, setGrande] = useState(false);
  useEffect(() => canal.escuchar(setVista), [canal]);

  const { limites: l, puntos, plano, rumbo, actualId } = datos;
  const w = Math.max(l.maxX - l.minX, 1);
  const h = Math.max(l.maxY - l.minY, 1);
  const lado = Math.max(w, h);
  const r = Math.min(Math.max(lado * 0.022, 0.25), 0.8);
  const actual = puntos.find((p) => p.id === actualId);
  const fondo = useMemo(
    () => (
      <>
        {plano?.losas.map((q, i) => <rect key={`l${i}`} x={q[0]} y={-q[3]} width={q[2] - q[0]} height={q[3] - q[1]} fill="#6f7377" />)}
        {plano?.muros.map((q, i) => <rect key={`m${i}`} x={q[0]} y={-q[3]} width={q[2] - q[0]} height={q[3] - q[1]} fill="#fafafa" stroke="#b0b6bb" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />)}
      </>
    ),
    [plano],
  );
  const radar =
    actual && rumbo !== null && vista
      ? sectorRadar(actual.x, actual.y, azimutDeVista(rumbo, vista.yaw), anguloVisible(vista.zoom, aspecto), Math.min(Math.max(lado * 0.28, 2.5), 9))
      : null;
  const anchoPx = grande ? Math.round(ancho * 1.7) : ancho;
  const altoPx = Math.round(Math.min(Math.max((anchoPx * h) / w, anchoPx * 0.55), anchoPx * 1.1));

  const barra: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, fontSize: 11, color: "#37474f", padding: "2px 4px" };
  const botonito: React.CSSProperties = { border: "1px solid #cfd8dc", background: "#fff", borderRadius: 3, fontSize: 11, lineHeight: "14px", padding: "0 5px", cursor: "pointer", fontFamily: "inherit" };

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} style={{ ...botonito, padding: "4px 8px", boxShadow: "0 1px 4px rgba(0,0,0,.3)", ...estilo }} title="Mostrar el mapa del piso">
        🗺 Mapa
      </button>
    );
  }
  return (
    <div style={{ background: "rgba(255,255,255,.96)", border: "1px solid #cfd8dc", borderRadius: 6, boxShadow: "0 2px 8px rgba(0,0,0,.35)", width: anchoPx, fontFamily: "system-ui, sans-serif", ...estilo }}>
      <div style={barra}>
        <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>🗺 {datos.titulo}</b>
        <button type="button" style={botonito} onClick={() => setGrande((g) => !g)} title={grande ? "Achicar el mapa" : "Agrandar el mapa"}>
          {grande ? "−" : "+"}
        </button>
        <button type="button" style={botonito} onClick={() => setAbierto(false)} title="Ocultar el mapa">
          ×
        </button>
      </div>
      <svg viewBox={`${l.minX} ${-l.maxY} ${w} ${h}`} width={anchoPx} height={altoPx} style={{ display: "block", background: "#eceff1", borderRadius: "0 0 6px 6px" }} role="img" aria-label={`Mapa del piso ${datos.titulo}`}>
        {fondo}
        {radar && <path d={radar} fill="rgba(0,188,212,.35)" stroke="#00ACC1" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
        {puntos.map((p) => {
          const esActual = p.id === actualId;
          const visitable = !esActual && p.conFotos && !!alIr;
          return (
            <g
              key={p.id}
              onClick={visitable ? () => alIr!(p.id, p.etiqueta) : undefined}
              style={{ cursor: visitable ? "pointer" : "default" }}
              role={visitable ? "button" : undefined}
              aria-label={visitable ? `Ir a ${p.etiqueta} ${p.espacio}` : undefined}
            >
              <title>{`${p.codigo} · ${p.espacio || "sin espacio"}${esActual ? " (aquí)" : p.conFotos ? (alIr ? " — clic para ir" : "") : " (sin fotos)"}`}</title>
              <circle cx={p.x} cy={-p.y} r={esActual ? r * 1.35 : r} fill={esActual ? NARANJA : p.conFotos ? AZUL : GRIS} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
              <circle cx={p.x} cy={-p.y} r={(esActual ? r * 1.35 : r) * 0.38} fill="#fff" />
              <text x={p.x + r * 1.5} y={-p.y + r * 0.45} fontSize={r * 1.3} fill="#263238" stroke="#fff" strokeWidth={r * 0.25} paintOrder="stroke" style={{ pointerEvents: "none", fontWeight: esActual ? 700 : 500 }}>
                {p.etiqueta}
              </text>
            </g>
          );
        })}
      </svg>
      {(cargando || (!plano && !cargando) || rumbo === null) && (
        <div style={{ fontSize: 10.5, color: "#5f6368", padding: "2px 6px 4px" }}>
          {cargando ? `⏳ ${cargando}` : !plano ? "Sin plano: cargue el modelo del piso en el visor 3D. " : ""}
          {rumbo === null ? "Sin radar: calibre el rumbo del punto." : ""}
        </div>
      )}
    </div>
  );
}
