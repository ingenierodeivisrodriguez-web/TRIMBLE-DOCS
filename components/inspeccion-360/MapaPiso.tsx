"use client";

// The floor map of the 360° photo viewer: the plan of the floor (from the model's boxes), the points
// of the same tower and floor (a click walks to one) and the radar, the slice of the floor the photo
// looks at, turning with the photo. Drawn in screen pixels with one scale for x and y, so the point
// marks and labels are sharp and never stretched. Only the map redraws while the photo turns: the
// camera comes through a CanalVista instead of the sheet's state.

import { useEffect, useMemo, useRef, useState } from "react";
import { anguloVisible, azimutDeVista, type DatosMapa, proyeccionConFondo, proyeccionSinFondo, sectorEnPantalla } from "../../lib/inspeccion-360/mapa";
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
const R = 7;
/** Where the person left the movable map (shift from its place, px), kept in this browser. */
const CLAVE_POSICION = "i360-mapa-posicion";
function posicionGuardada(): { dx: number; dy: number } {
  try {
    const o = JSON.parse(window.localStorage.getItem(CLAVE_POSICION) ?? "null") as { dx?: unknown; dy?: unknown } | null;
    return o && typeof o.dx === "number" && typeof o.dy === "number" && Number.isFinite(o.dx) && Number.isFinite(o.dy) ? { dx: o.dx, dy: o.dy } : { dx: 0, dy: 0 };
  } catch {
    return { dx: 0, dy: 0 };
  }
}

export default function MapaPiso({
  datos,
  canal,
  aspecto = 1.6,
  alIr,
  ancho = 240,
  estilo,
  cargando,
  arrastrable = false,
  opacidad = 1,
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
  /** Over the photo: moved by dragging its title bar (the place is kept in this browser). */
  arrastrable?: boolean;
  /** How opaque it is while the pointer is not over it (0–1). */
  opacidad?: number;
}) {
  const [mov, setMov] = useState<{ dx: number; dy: number }>(() => (arrastrable && typeof window !== "undefined" ? posicionGuardada() : { dx: 0, dy: 0 }));
  const [encima, setEncima] = useState(false);
  const tarjeta = useRef<HTMLDivElement>(null);
  // While dragging: where it started and how far it may go without leaving the window.
  const arrastre = useRef<{ x: number; y: number; dx: number; dy: number; min: { x: number; y: number }; max: { x: number; y: number } } | null>(null);
  const [arrastrando, setArrastrando] = useState(false);

  function empezarArrastre(ev: React.PointerEvent<HTMLDivElement>) {
    if (!arrastrable || (ev.target as HTMLElement).closest("button") || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    const r = tarjeta.current?.getBoundingClientRect();
    if (!r) return;
    ev.preventDefault();
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    arrastre.current = {
      x: ev.clientX,
      y: ev.clientY,
      dx: mov.dx,
      dy: mov.dy,
      min: { x: mov.dx - r.left, y: mov.dy - r.top },
      max: { x: mov.dx + (window.innerWidth - r.right), y: mov.dy + (window.innerHeight - r.bottom) },
    };
    setArrastrando(true);
  }
  function moverArrastre(ev: React.PointerEvent<HTMLDivElement>) {
    const a = arrastre.current;
    if (!a) return;
    setMov({ dx: Math.min(Math.max(a.dx + ev.clientX - a.x, a.min.x), a.max.x), dy: Math.min(Math.max(a.dy + ev.clientY - a.y, a.min.y), a.max.y) });
  }
  function terminarArrastre() {
    if (!arrastre.current) return;
    arrastre.current = null;
    setArrastrando(false);
    setMov((m) => {
      try {
        window.localStorage.setItem(CLAVE_POSICION, JSON.stringify(m));
      } catch {
        // Without storage it just is not remembered.
      }
      return m;
    });
  }
  const movido: React.CSSProperties = arrastrable
    ? { transform: `${estilo?.transform ?? ""} translate(${Math.round(mov.dx)}px, ${Math.round(mov.dy)}px)`.trim(), opacity: encima || arrastrando ? 0.95 : opacidad, transition: "opacity .15s" }
    : {};
  const [vista, setVista] = useState<VistaFoto | undefined>(canal.ultima);
  const [abierto, setAbierto] = useState(true);
  const [grande, setGrande] = useState(false);
  useEffect(() => canal.escuchar(setVista), [canal]);

  const { limites: l, puntos, plano, rumbo, actualId, fondo: imagenFondo } = datos;
  const W = grande ? Math.round(ancho * 1.7) : ancho;
  // Over the calibrated plan when the floor has one; else the model's frame with the plan read from the boxes.
  const pr = useMemo(() => (imagenFondo ? proyeccionConFondo(imagenFondo, puntos, W) : proyeccionSinFondo(l, W)), [imagenFondo, puntos, l, W]);
  const H = pr.alto;
  const fondo = useMemo(() => {
    if (imagenFondo && pr.imagen) return <image href={imagenFondo.url} x={pr.imagen.x} y={pr.imagen.y} width={pr.imagen.ancho} height={pr.imagen.alto} preserveAspectRatio="none" />;
    const rx = (r: [number, number, number, number]) => {
      const a = pr.punto(r[0], r[3]);
      const b = pr.punto(r[2], r[1]);
      return { x: a.X, y: a.Y, width: Math.max(b.X - a.X, 1), height: Math.max(b.Y - a.Y, 1) };
    };
    return (
      <g shapeRendering="crispEdges">
        {plano?.losas.map((q, i) => <rect key={`l${i}`} {...rx(q)} fill="#e3e7ea" />)}
        {plano?.muros.map((q, i) => <rect key={`m${i}`} {...rx(q)} fill="#455a64" />)}
      </g>
    );
  }, [imagenFondo, plano, pr]);
  const actual = puntos.find((p) => p.id === actualId);
  const enActual = actual ? pr.punto(actual.x, actual.y) : null;
  const radar =
    enActual && rumbo !== null && vista
      ? sectorEnPantalla(enActual.X, enActual.Y, pr.angulo(azimutDeVista(rumbo, vista.yaw)), anguloVisible(vista.zoom, aspecto), Math.min(Math.max(Math.min(W, H) * 0.32, 40), 120))
      : null;

  const barra: React.CSSProperties = { display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, color: "#37474f", padding: "3px 5px" };
  const botonito: React.CSSProperties = { border: "1px solid #cfd8dc", background: "#fff", borderRadius: 3, fontSize: 12, lineHeight: "15px", padding: "0 6px", cursor: "pointer", fontFamily: "inherit" };

  if (!abierto) {
    return (
      <button type="button" onClick={() => setAbierto(true)} style={{ ...botonito, padding: "4px 10px", boxShadow: "0 1px 4px rgba(0,0,0,.3)", ...estilo, ...movido }} title="Mostrar el mapa del piso">
        🗺 Mapa
      </button>
    );
  }
  return (
    <div
      ref={tarjeta}
      onPointerEnter={() => setEncima(true)}
      onPointerLeave={() => setEncima(false)}
      style={{ background: "#fff", border: "1px solid #cfd8dc", borderRadius: 6, boxShadow: "0 2px 10px rgba(0,0,0,.35)", width: W, fontFamily: "system-ui, sans-serif", ...estilo, ...movido }}
    >
      <div
        style={{ ...barra, ...(arrastrable ? { cursor: arrastrando ? "grabbing" : "grab", touchAction: "none", userSelect: "none" } : {}) }}
        onPointerDown={empezarArrastre}
        onPointerMove={moverArrastre}
        onPointerUp={terminarArrastre}
        onPointerCancel={terminarArrastre}
        title={arrastrable ? "Arrastre esta barra para mover el mapa" : undefined}
      >
        <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>🗺 {datos.titulo}</b>
        <button type="button" style={botonito} onClick={() => setGrande((g) => !g)} title={grande ? "Achicar el mapa" : "Agrandar el mapa"}>
          {grande ? "−" : "+"}
        </button>
        <button type="button" style={botonito} onClick={() => setAbierto(false)} title="Ocultar el mapa">
          ×
        </button>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} style={{ display: "block", background: "#fafbfc", borderTop: "1px solid #eceff1", borderRadius: "0 0 6px 6px" }} role="img" aria-label={`Mapa del piso ${datos.titulo}`}>
        {fondo}
        {radar && <path d={radar} fill="rgba(0,172,193,.30)" stroke="#00838F" strokeWidth={1.5} strokeLinejoin="round" />}
        {puntos.map((p) => {
          const esActual = p.id === actualId;
          const visitable = !esActual && p.conFotos && !!alIr;
          const { X: cx, Y: cy } = pr.punto(p.x, p.y);
          const r = esActual ? R + 2 : R;
          return (
            <g
              key={p.id}
              onClick={visitable ? () => alIr!(p.id, p.etiqueta) : undefined}
              style={{ cursor: visitable ? "pointer" : "default" }}
              role={visitable ? "button" : undefined}
              aria-label={visitable ? `Ir a ${p.etiqueta} ${p.espacio}` : undefined}
            >
              <title>{`${p.codigo} · ${p.espacio || "sin espacio"}${esActual ? " (aquí)" : p.conFotos ? (alIr ? " — clic para ir" : "") : " (sin fotos)"}`}</title>
              {visitable && <circle cx={cx} cy={cy} r={r + 6} fill="transparent" />}
              <circle cx={cx} cy={cy} r={r} fill={esActual ? NARANJA : p.conFotos ? AZUL : GRIS} stroke="#fff" strokeWidth={2} />
              <circle cx={cx} cy={cy} r={r * 0.36} fill="#fff" />
              <text x={cx + r + 3} y={cy + 4} fontSize={11} fontWeight={esActual ? 700 : 600} fill="#263238" stroke="#fff" strokeWidth={3} paintOrder="stroke" style={{ pointerEvents: "none" }}>
                {p.etiqueta}
              </text>
            </g>
          );
        })}
      </svg>
      {(cargando || (!plano && !imagenFondo) || rumbo === null) && (
        <div style={{ fontSize: 11, color: "#5f6368", padding: "3px 6px 5px" }}>
          {cargando ? `⏳ ${cargando}` : !plano && !imagenFondo ? "Sin plano: cargue el modelo del piso en el visor 3D. " : ""}
          {rumbo === null ? "Sin radar: calibre el rumbo del punto." : ""}
        </div>
      )}
    </div>
  );
}
