"use client";

// The floor map of the 360° photo viewer: the plan of the floor (from the model's boxes), the points
// of the same tower and floor (a click walks to one) and the radar, the slice of the floor the photo
// looks at, turning with the photo. Drawn in screen pixels with one scale for x and y, so the point
// marks and labels are sharp and never stretched. Only the map redraws while the photo turns: the
// camera comes through a CanalVista instead of the sheet's state. The actions of the point show as
// pins of their colour; an editor drags one to where it really is, and the 3D viewer puts it there.
// Look of 04-12-2026 (owner's OK of the mock): a header with the floor, the point and where the photo
// looks (degrees from the model's north), the radar in Modus blue with its axis, the points coloured
// by their actions (estadosDePuntos), a north arrow, a zoom around the point, a legend, and notes for
// loading, no plan, no radar, read only and a failed read (with Reintentar).
// "Plano técnico" (04-12-2026, owner's reference image): a light grid under the plan, slabs light and
// walls dark navy; an uploaded or 3D plan goes through a filter that turns any colours into dark navy
// lines on a light background (the person may switch back to the original colours; kept in this
// browser). The points are white discs with a camera, ringed with their state's colour, named by
// their space below.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { anguloVisible, azimutDeVista, COLOR_ESTADO_PUNTO, type DatosMapa, fondoNoCubre, NOMBRE_ESTADO_PUNTO, rumboDeBrujula, proyeccionConFondo, proyeccionSinFondo, sectorEnPantalla } from "../../lib/inspeccion-360/mapa";
import type { VistaFoto } from "./Visor360";
import { dentroDelRango } from "../../lib/inspeccion-360/acciones3d";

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

const MODUS = "#0063A3";
const MURO = "#1E293B";
const LOSA = "#F1F5F9";
const GRILLA = "#E2E8F0";
/** The plan in "técnico" colours (else as it came), kept in this browser. */
const CLAVE_TECNICO = "i360-mapa-tecnico";
/** A space's name for its label under the point (short, in capitals). */
function nombreCorto(p: { espacio: string; etiqueta: string }): string {
  const t = (p.espacio || p.etiqueta).trim().toUpperCase();
  return t.length > 14 ? `${t.slice(0, 13)}…` : t;
}
const R = 9;
const GR = 180 / Math.PI;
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
  alMoverAccion,
  alElegirAccion,
  accionResaltada = null,
  soloLectura = false,
  aviso = "",
  alReintentar,
  notaSinRadar = "Sin radar: calibre el rumbo del punto.",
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
  /** An action's pin dropped on the map (model x, y): saved; an error text when it could not be. */
  alMoverAccion?: (id: string, version: number, p: { x: number; y: number }) => Promise<string | null>;
  /** A click on an action's pin (without dragging it): the photo turns to look at it. */
  alElegirAccion?: (id: string) => void;
  /** The action chosen: its pin is drawn bigger, with a ring. */
  accionResaltada?: string | null;
  /** The person cannot move the actions (a lock in the header). */
  soloLectura?: boolean;
  /** Something could not be read (the points' states): shown in red, with Reintentar when given. */
  aviso?: string;
  alReintentar?: () => void;
  /** The note under the map when there is no radar (the new point's form says something else). */
  notaSinRadar?: string;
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
  // An action's pin being dragged (map px), the ones dropped and not yet back from the panel (model m), and the last error.
  const lienzo = useRef<SVGSVGElement>(null);
  const arrastrePin = useRef<{ id: string; x0: number; y0: number; movio: boolean } | null>(null);
  const [pinEnVuelo, setPinEnVuelo] = useState<{ id: string; X: number; Y: number } | null>(null);
  const [soltadas, setSoltadas] = useState<Map<string, { x: number; y: number }>>(() => new Map());
  const [errorPin, setErrorPin] = useState("");
  useEffect(() => setSoltadas((m) => (m.size ? new Map() : m)), [datos.acciones]);
  const [vista, setVista] = useState<VistaFoto | undefined>(canal.ultima);
  const [abierto, setAbierto] = useState(true);
  const [grande, setGrande] = useState(false);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [tecnico, setTecnico] = useState(() => {
    try {
      return typeof window === "undefined" || window.localStorage.getItem(CLAVE_TECNICO) !== "0";
    } catch {
      return true;
    }
  });
  function cambiarTecnico() {
    setTecnico((t) => {
      try {
        window.localStorage.setItem(CLAVE_TECNICO, t ? "0" : "1");
      } catch {
        // Without storage it just is not remembered.
      }
      return !t;
    });
  }
  const idRadar = `radar${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  useEffect(() => canal.escuchar(setVista), [canal]);

  const { limites: l, puntos, plano, rumbo, actualId, fondo: fondoDelPiso } = datos;
  // A calibrated plan that misses the point (calibrated with another model's points, say) is set aside: the
  // model's plan instead, with a notice, so the radar and the points still show.
  const fueraDelFondo = useMemo(() => (fondoDelPiso ? fondoNoCubre(fondoDelPiso, puntos, actualId) : false), [fondoDelPiso, puntos, actualId]);
  const imagenFondo = fueraDelFondo ? null : fondoDelPiso;
  const W = grande ? Math.round(ancho * 1.7) : ancho;
  // Over the calibrated plan when the floor has one; else the model's frame with the plan read from the boxes.
  const pr = useMemo(() => (imagenFondo ? proyeccionConFondo(imagenFondo, puntos, W) : proyeccionSinFondo(l, W)), [imagenFondo, puntos, l, W]);
  const H = pr.alto;
  const fondo = useMemo(() => {
    if (imagenFondo && pr.imagen)
      return <image href={imagenFondo.url} x={pr.imagen.x} y={pr.imagen.y} width={pr.imagen.ancho} height={pr.imagen.alto} preserveAspectRatio="none" filter={tecnico ? `url(#${idRadar}t)` : undefined} />;
    const rx = (r: [number, number, number, number]) => {
      const a = pr.punto(r[0], r[3]);
      const b = pr.punto(r[2], r[1]);
      return { x: a.X, y: a.Y, width: Math.max(b.X - a.X, 1), height: Math.max(b.Y - a.Y, 1) };
    };
    return (
      <g shapeRendering="crispEdges">
        {plano?.losas.map((q, i) => <rect key={`l${i}`} {...rx(q)} fill={LOSA} fillOpacity={0.9} />)}
        {plano?.muros.map((q, i) => <rect key={`m${i}`} {...rx(q)} fill={MURO} />)}
      </g>
    );
  }, [imagenFondo, plano, pr, tecnico, idRadar]);
  const actual = puntos.find((p) => p.id === actualId);
  const enActual = actual ? pr.punto(actual.x, actual.y) : null;
  // The radar keeps its size on screen when the plan is zoomed (as the marks do).
  const radioRadar = Math.min(Math.max(Math.min(W, H) * 0.32, 40), 120);
  const anguloVista = enActual && rumbo !== null && vista ? pr.angulo(azimutDeVista(rumbo, vista.yaw)) : null;
  const radar = enActual && anguloVista !== null && vista ? sectorEnPantalla(enActual.X, enActual.Y, anguloVista, anguloVisible(vista.zoom, aspecto), radioRadar / zoom) : null;
  const eje = enActual && anguloVista !== null ? { x: enActual.X + (radioRadar / zoom) * Math.cos(anguloVista / GR), y: enActual.Y - (radioRadar / zoom) * Math.sin(anguloVista / GR) } : null;
  const grados = rumbo !== null && vista ? rumboDeBrujula(azimutDeVista(rumbo, vista.yaw)) : null;
  // The north arrow: the model's +Y (azimuth 90°) on screen, as a clockwise turn of an arrow pointing up.
  const giroNorte = Math.round((90 - pr.angulo(90)) * 10) / 10;
  // The part of the map shown: all of it, or around the current point when zoomed (inside the map).
  const vb = useMemo(() => {
    const w = W / zoom;
    const h = H / zoom;
    const c = enActual ?? { X: W / 2, Y: H / 2 };
    return { x: Math.min(Math.max(c.X - w / 2, 0), W - w), y: Math.min(Math.max(c.Y - h / 2, 0), H - h), w, h };
  }, [W, H, zoom, enActual?.X, enActual?.Y]); // eslint-disable-line react-hooks/exhaustive-deps

  /** The pointer as a spot of the map (px), kept inside it. */
  function enMapa(ev: React.PointerEvent): { X: number; Y: number } | null {
    const r = lienzo.current?.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return { X: Math.min(Math.max(vb.x + ((ev.clientX - r.left) * vb.w) / r.width, 0), W), Y: Math.min(Math.max(vb.y + ((ev.clientY - r.top) * vb.h) / r.height, 0), H) };
  }
  function tomarPin(ev: React.PointerEvent<SVGGElement>, id: string) {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.stopPropagation();
    ev.preventDefault();
    ev.currentTarget.setPointerCapture?.(ev.pointerId);
    arrastrePin.current = { id, x0: ev.clientX, y0: ev.clientY, movio: false };
    setErrorPin("");
  }
  function moverPin(ev: React.PointerEvent<SVGGElement>) {
    const a = arrastrePin.current;
    if (!a) return;
    ev.stopPropagation();
    if (!a.movio && Math.hypot(ev.clientX - a.x0, ev.clientY - a.y0) < 3) return;
    a.movio = true;
    const p = enMapa(ev);
    if (p) setPinEnVuelo({ id: a.id, ...p });
  }
  function soltarPin(ev: React.PointerEvent<SVGGElement>) {
    const a = arrastrePin.current;
    arrastrePin.current = null;
    if (!a) return;
    ev.stopPropagation();
    const p = a.movio ? enMapa(ev) : null;
    setPinEnVuelo(null);
    if (!a.movio) alElegirAccion?.(a.id);
    const accion = datos.acciones?.find((x) => x.id === a.id);
    if (!p || !accion || !alMoverAccion) return;
    const m = dentroDelRango(pr.modelo(p.X, p.Y), datos.limites);
    const sitio = { x: Math.round(m.x * 1000) / 1000, y: Math.round(m.y * 1000) / 1000 };
    setSoltadas((s) => new Map(s).set(a.id, sitio));
    alMoverAccion(a.id, accion.version, sitio).then(
      (error) => {
        if (!error) return;
        setErrorPin(error);
        setSoltadas((s) => {
          const n = new Map(s);
          n.delete(a.id);
          return n;
        });
      },
      () => undefined,
    );
  }

  const barra: React.CSSProperties = { display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#0F172A", padding: "4px 6px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", borderRadius: "6px 6px 0 0" };
  const botonito: React.CSSProperties = { border: "1px solid #CBD5E1", background: "#fff", borderRadius: 4, fontSize: 12, lineHeight: "16px", padding: "0 6px", cursor: "pointer", fontFamily: "inherit", color: "#334155" };
  const etiquetaGrados: React.CSSProperties = { fontSize: 10.5, fontWeight: 600, color: MODUS, background: "#E0F2FE", border: "1px solid #BAE6FD", borderRadius: 4, padding: "0 5px", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  const botonZoom = (activo: boolean): React.CSSProperties => ({ display: "block", width: 22, height: 21, padding: 0, border: "none", background: "#fff", cursor: activo ? "pointer" : "default", opacity: activo ? 1 : 0.4, fontSize: 13, lineHeight: "21px", color: "#334155", fontFamily: "inherit" });
  const nota: React.CSSProperties = { fontSize: 11, color: "#475569", margin: "4px 6px 5px", padding: "3px 6px", border: "1px dashed #CBD5E1", borderRadius: 4, background: "#F9FAFB" };
  const sinPlano = !plano && !imagenFondo;
  const s = 1 / zoom;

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
      style={{ background: "#fff", border: "1px solid #D1D5DB", borderRadius: 6, boxShadow: "0 2px 10px rgba(0,0,0,.3)", width: W, fontFamily: "system-ui, sans-serif", ...estilo, ...movido }}
    >
      <div
        style={{ ...barra, ...(arrastrable ? { cursor: arrastrando ? "grabbing" : "grab", touchAction: "none", userSelect: "none" } : {}) }}
        onPointerDown={empezarArrastre}
        onPointerMove={moverArrastre}
        onPointerUp={terminarArrastre}
        onPointerCancel={terminarArrastre}
        title={arrastrable ? "Arrastre esta barra para mover el mapa" : undefined}
      >
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: MODUS, flex: "none" }} />
        <b style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {datos.titulo}
          {actual && <span style={{ fontWeight: 400, color: "#64748B" }}> · {actual.etiqueta}</span>}
        </b>
        {soloLectura && (
          <span style={{ fontSize: 10.5 }} title="Solo lectura: puede mirar el mapa, pero no mover las acciones">
            🔒
          </span>
        )}
        {grados !== null && (
          <span style={etiquetaGrados} title="Hacia dónde mira la foto: grados desde el norte del modelo (+Y), en sentido horario">
            {grados}°
          </span>
        )}
        {imagenFondo && (
          <button type="button" style={{ ...botonito, ...(tecnico ? { background: "#E0F2FE", borderColor: "#BAE6FD", color: MODUS } : {}) }} onClick={cambiarTecnico} title={tecnico ? "Plano técnico (muros oscuros sobre fondo claro). Clic: ver los colores originales del plano" : "Colores originales del plano. Clic: ver como plano técnico"}>
            ◐
          </button>
        )}
        <button type="button" style={botonito} onClick={() => setGrande((g) => !g)} title={grande ? "Achicar el mapa" : "Agrandar el mapa"}>
          {grande ? "−" : "+"}
        </button>
        <button type="button" style={botonito} onClick={() => setAbierto(false)} title="Ocultar el mapa">
          ×
        </button>
      </div>
      <div style={{ position: "relative" }}>
        <svg ref={lienzo} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} width={W} height={H} style={{ display: "block", background: "#F8FAFC" }} role="img" aria-label={`Mapa del piso ${datos.titulo}`}>
          <defs>
            {enActual && (
              <radialGradient id={idRadar} cx={enActual.X} cy={enActual.Y} r={radioRadar * s} gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor={MODUS} stopOpacity={0.45} />
                <stop offset="0.85" stopColor={MODUS} stopOpacity={0.12} />
                <stop offset="1" stopColor={MODUS} stopOpacity={0} />
              </radialGradient>
            )}
            <pattern id={`${idRadar}g`} width={12} height={12} patternUnits="userSpaceOnUse">
              <path d="M12 0H0V12" fill="none" stroke={GRILLA} strokeWidth={0.6} />
            </pattern>
            {/* Any plan to dark navy lines on a light background: grey, more contrast, then tinted. */}
            <filter id={`${idRadar}t`} colorInterpolationFilters="sRGB">
              <feColorMatrix type="saturate" values="0" />
              <feComponentTransfer>
                <feFuncR type="linear" slope={2} intercept={-0.55} />
                <feFuncG type="linear" slope={2} intercept={-0.55} />
                <feFuncB type="linear" slope={2} intercept={-0.55} />
              </feComponentTransfer>
              <feComponentTransfer>
                <feFuncR type="table" tableValues="0.118 0.945" />
                <feFuncG type="table" tableValues="0.161 0.961" />
                <feFuncB type="table" tableValues="0.231 0.976" />
              </feComponentTransfer>
            </filter>
          </defs>
          <rect x={0} y={0} width={W} height={H} fill={`url(#${idRadar}g)`} />
          {fondo}
          {radar && <path d={radar} fill={`url(#${idRadar})`} stroke={MODUS} strokeOpacity={0.6} strokeWidth={1.2 * s} strokeLinejoin="round" />}
          {eje && enActual && <line x1={enActual.X} y1={enActual.Y} x2={eje.x} y2={eje.y} stroke={MODUS} strokeWidth={1.2 * s} strokeDasharray={`${3 * s} ${2 * s}`} />}
          {puntos.map((p) => {
            const esActual = p.id === actualId;
            const visitable = !esActual && p.conFotos && !!alIr;
            const estado = p.estado ?? "pendiente";
            const color = COLOR_ESTADO_PUNTO[estado];
            const { X: cx, Y: cy } = pr.punto(p.x, p.y);
            const r = (esActual ? R + 2 : R) * s;
            return (
              <g
                key={p.id}
                onClick={visitable ? () => alIr!(p.id, p.etiqueta) : undefined}
                style={{ cursor: visitable ? "pointer" : "default" }}
                role={visitable ? "button" : undefined}
                aria-label={visitable ? `Ir a ${p.etiqueta} ${p.espacio}` : undefined}
              >
                <title>{`${p.codigo} · ${p.espacio || "sin espacio"} · ${NOMBRE_ESTADO_PUNTO[estado]}${esActual ? " (aquí)" : p.conFotos ? (alIr ? " — clic para ir" : "") : " (sin fotos)"}`}</title>
                {visitable && <circle cx={cx} cy={cy} r={r + 6 * s} fill="transparent" />}
                {esActual && <circle cx={cx} cy={cy} r={r + 5 * s} fill={MODUS} fillOpacity={0.14} stroke={MODUS} strokeWidth={2.5 * s} />}
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="#fff"
                  stroke={color}
                  strokeWidth={(esActual ? 2.2 : 1.8) * s}
                  strokeDasharray={!esActual && !p.conFotos ? `${2.2 * s} ${1.6 * s}` : undefined}
                />
                {/* A camera, as in the owner's reference image. */}
                <g transform={`translate(${cx} ${cy}) scale(${(r / 9) * 0.95})`} style={{ pointerEvents: "none" }}>
                  <rect x={-5} y={-3} width={10} height={7} rx={1.3} fill={MURO} />
                  <rect x={-2.2} y={-4.6} width={4.4} height={2} rx={0.6} fill={MURO} />
                  <circle cx={0} cy={0.5} r={2.3} fill="#fff" />
                  <circle cx={0} cy={0.5} r={1.2} fill={MURO} />
                </g>
                <text x={cx} y={cy + r + 11 * s} textAnchor="middle" fontSize={9.5 * s} fontWeight={esActual ? 700 : 500} letterSpacing={0.3 * s} fill={MURO} stroke="#fff" strokeWidth={3 * s} paintOrder="stroke" style={{ pointerEvents: "none" }}>
                  {nombreCorto(p)}
                </text>
              </g>
            );
          })}
          {datos.acciones?.map((a) => {
            const enVuelo = pinEnVuelo?.id === a.id ? pinEnVuelo : null;
            const soltada = soltadas.get(a.id);
            const { X, Y } = enVuelo ?? pr.punto(soltada?.x ?? a.x, soltada?.y ?? a.y);
            const movible = a.movible && !!alMoverAccion;
            const elegida = a.id === accionResaltada;
            const k = (elegida ? 20 / 30 : 14 / 30) * s;
            return (
              <g
                key={`a:${a.id}`}
                transform={`translate(${X - 15 * k} ${Y - 40 * k}) scale(${k})`}
                onClick={!movible && alElegirAccion ? () => alElegirAccion(a.id) : undefined}
                onPointerDown={movible ? (ev) => tomarPin(ev, a.id) : undefined}
                onPointerMove={movible ? moverPin : undefined}
                onPointerUp={movible ? soltarPin : undefined}
                onPointerCancel={movible ? soltarPin : undefined}
                style={{ cursor: movible ? (enVuelo ? "grabbing" : "grab") : alElegirAccion ? "pointer" : "default", touchAction: "none", opacity: soltada ? 0.7 : 1 }}
              >
                <title>{`${a.detalle}${a.ubicada ? " · ubicada en el mapa" : ""}${alElegirAccion ? " — clic: mirar en la foto" : ""}${movible ? " — arrastre el pin hasta su sitio real en el espacio" : ""}`}</title>
                {elegida && <circle cx={15} cy={39} r={9} fill="none" stroke={a.color} strokeWidth={3} />}
                <path d="M15 39C15 39 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 39 15 39z" fill={a.color} stroke="#fff" strokeWidth={3} />
                <circle cx={15} cy={14.5} r={5} fill="#fff" />
                {a.ubicada && <circle cx={15} cy={14.5} r={2.4} fill={a.color} />}
              </g>
            );
          })}
        </svg>
        <div
          title="Norte del modelo (+Y)"
          style={{ position: "absolute", top: 5, right: 5, width: 22, height: 27, background: "rgba(255,255,255,.95)", border: "1px solid #CBD5E1", borderRadius: 4, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 1, pointerEvents: "none" }}
        >
          <span style={{ fontSize: 8.5, fontWeight: 700, color: MODUS, lineHeight: 1 }}>N</span>
          <svg width={10} height={12} viewBox="0 0 10 12" style={{ transform: `rotate(${giroNorte}deg)` }} aria-hidden="true">
            <path d="M5 0 L9.5 11 L5 8.4 L0.5 11 Z" fill="#334155" />
          </svg>
        </div>
        <div style={{ position: "absolute", bottom: 5, right: 5, border: "1px solid #CBD5E1", borderRadius: 4, overflow: "hidden", background: "#fff" }}>
          <button type="button" style={botonZoom(zoom < 2)} onClick={() => setZoom((z) => (z === 1 ? 1.5 : 2))} aria-label="Acercar el plano" title="Acercar el plano (alrededor de este punto)">
            +
          </button>
          <button type="button" style={{ ...botonZoom(zoom > 1), borderTop: "1px solid #E2E8F0" }} onClick={() => setZoom((z) => (z === 2 ? 1.5 : 1))} aria-label="Alejar el plano" title="Alejar el plano">
            −
          </button>
          <button type="button" style={{ ...botonZoom(zoom > 1), borderTop: "1px solid #E2E8F0", fontSize: 11 }} onClick={() => setZoom(1)} aria-label="Ver todo el piso" title="Ver todo el piso">
            ⟲
          </button>
        </div>
        {cargando && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(243,244,246,.75)", pointerEvents: "none" }}>
            <span style={{ fontSize: 11, color: "#4B5563", background: "#fff", border: "1px solid #D1D5DB", borderRadius: 4, padding: "3px 8px" }}>⏳ {cargando}</span>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 9px", fontSize: 10, color: "#64748B", padding: "3px 6px", borderTop: "1px solid #E2E8F0" }}>
        {(["verificado", "pendiente", "no_conformidad"] as const).map((e) => (
          <span key={e} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", border: `2px solid ${COLOR_ESTADO_PUNTO[e]}`, background: "#fff" }} />
            {NOMBRE_ESTADO_PUNTO[e]}
          </span>
        ))}
      </div>
      {errorPin && (
        <div style={{ fontSize: 11, color: "#b3261e", padding: "3px 6px 5px" }} role="alert">
          {errorPin}
        </div>
      )}
      {aviso && (
        <div style={{ ...nota, color: "#991B1B", borderColor: "#FCA5A5", borderStyle: "solid", background: "#FEF2F2", display: "flex", alignItems: "center", gap: 6 }} role="alert">
          <span style={{ flex: 1 }}>⚠ {aviso}</span>
          {alReintentar && (
            <button type="button" onClick={alReintentar} style={{ ...botonito, background: MODUS, borderColor: MODUS, color: "#fff" }}>
              Reintentar
            </button>
          )}
        </div>
      )}
      {fueraDelFondo && (
        <div style={{ ...nota, color: "#92400E", borderColor: "#FCD34D", borderStyle: "solid", background: "#FFFBEB" }} role="status">
          ⚠ {actual ? "Este punto cae" : "Los puntos caen"} fuera del plano calibrado del piso: {plano ? "se muestra la planta del modelo" : "se muestran sin plano"}. Recalibre el plano en ⚙ › Planos de los pisos.
        </div>
      )}
      {!cargando && ((sinPlano && !fueraDelFondo) || rumbo === null) && (
        <div style={nota}>
          {sinPlano && !fueraDelFondo ? "Sin plano: cargue el modelo del piso en el visor 3D. " : ""}
          {rumbo === null ? notaSinRadar : ""}
        </div>
      )}
    </div>
  );
}
