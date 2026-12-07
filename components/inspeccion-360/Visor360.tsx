"use client";

// The 360° viewer (Photo Sphere Viewer, MIT, chosen in the plan's entregable 2). Loaded only when a
// photo is opened: it brings its own copy of three.js. It can show the neighbouring capture points
// as markers on the floor (a click walks there), take a click on the photo (to calibrate the
// rumbo) and open a photo looking a given way (when arriving from another point). It can also
// draw the point's model elements: the edges of each box and its number (a click highlights it in
// the 3D model, the lists and here).

import "@photo-sphere-viewer/core/index.css";
import "@photo-sphere-viewer/markers-plugin/index.css";
import type { Viewer as VisorPSV } from "@photo-sphere-viewer/core";
import type { MarkerConfig, MarkersPlugin } from "@photo-sphere-viewer/markers-plugin";
import { useEffect, useRef, useState } from "react";
import { giroEnRadianes } from "../../lib/inspeccion-360/comparar";
import { textoEtiqueta } from "../../lib/inspeccion-360/resaltado";

export const LANG = {
  zoom: "Zoom",
  zoomOut: "Alejar",
  zoomIn: "Acercar",
  moveUp: "Arriba",
  moveDown: "Abajo",
  moveLeft: "Izquierda",
  moveRight: "Derecha",
  fullscreen: "Pantalla completa",
  menu: "Menú",
  close: "Cerrar",
  twoFingers: "Use dos dedos para moverse",
  ctrlZoom: "Use Ctrl + rueda para acercar",
  loadError: "La foto no se pudo cargar",
  webglError: "El navegador no puede mostrar fotos 360 (WebGL)",
};

/** Where the camera looks (radians) and its zoom (0–100). */
export interface VistaFoto {
  yaw: number;
  pitch: number;
  zoom: number;
}

/** A neighbouring point drawn on the photo. */
export interface MarcadorPunto {
  puntoId: string;
  yaw: number;
  pitch: number;
  /** Short text inside the marker (C02). */
  etiqueta: string;
  /** Tooltip (code, space, distance). */
  detalle: string;
}

/** An action pinned on the photo (bloque 7). */
export interface MarcaAccion {
  id: string;
  yaw: number;
  pitch: number;
  color: string;
  /** Marked on another date of the point: drawn fainter. */
  tenue: boolean;
  /** Tooltip (title, state, due date). */
  detalle: string;
}

/** The pin's size on the photo: bigger for the action chosen (on the map, the list or the photo). */
export const tamanoPin = (grande: boolean) => (grande ? { width: 40, height: 53 } : { width: 30, height: 40 });

/** The pin of an action (its tip on the spot); `grande`: the action chosen. */
export function htmlPin(color: string, tenue = false, grande = false): string {
  const { width, height } = tamanoPin(grande);
  return (
    `<svg width="${width}" height="${height}" viewBox="0 0 30 40" style="opacity:${tenue && !grande ? 0.55 : 1};filter:drop-shadow(0 2px 2px rgba(0,0,0,.5))">` +
    `<path d="M15 39C15 39 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 39 15 39z" fill="${color}" stroke="#fff" stroke-width="2.5"/>` +
    `<circle cx="15" cy="14.5" r="5" fill="#fff"/></svg>`
  );
}

/** A model element drawn on the photo: the edges of its box and its number. */
export interface MarcaElemento {
  clave: string;
  numero: number;
  /** Tooltip (name and class). */
  nombre: string;
  color: string;
  contorno: { yaw: number; pitch: number }[];
  etiqueta: { yaw: number; pitch: number };
}

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function htmlMarcador(etiqueta: string): string {
  return (
    `<div style="width:46px;height:46px;border-radius:50%;background:rgba(239,108,0,.88);border:3px solid #fff;` +
    `box-shadow:0 2px 10px rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;` +
    `color:#fff;font:700 12px system-ui,sans-serif;cursor:pointer">${esc(etiqueta)}</div>`
  );
}

function htmlNumero(numero: number, color: string, tenue = false): string {
  return (
    `<div style="min-width:24px;height:24px;padding:0 4px;box-sizing:border-box;border-radius:12px;background:${color};border:2px solid #111;opacity:${tenue ? 0.5 : 1};` +
    `display:flex;align-items:center;justify-content:center;color:#111;font:700 12px system-ui,sans-serif;cursor:pointer;` +
    `box-shadow:0 1px 6px rgba(0,0,0,.6)">${numero}</div>`
  );
}

/** The active element's label: its number and name on its highlight colour. */
function htmlEtiquetaActiva(texto: string, color: string): string {
  return (
    `<div style="height:26px;padding:0 9px;box-sizing:border-box;border-radius:13px;background:${color};border:2px solid #fff;` +
    `display:flex;align-items:center;color:#fff;font:700 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap;` +
    `box-shadow:0 1px 8px rgba(0,0,0,.7)">${esc(texto)}</div>`
  );
}

/**
 * The markers of the point's elements on a photo: each box's edges and its number. The highlighted one goes
 * last (drawn over the others), thicker, in its colour and with «N · name»; the others fainter.
 */
export function marcasDeElementos(elementos: readonly MarcaElemento[], resaltado: { clave: string; color: string } | null): MarkerConfig[] {
  const lista: MarkerConfig[] = [];
  const activo = resaltado ? elementos.find((e) => e.clave === resaltado.clave) : undefined;
  for (const e of [...elementos.filter((x) => x !== activo), ...(activo ? [activo] : [])]) {
    const detalle = { content: esc(`${e.numero}. ${e.nombre}`), position: "top center" as const };
    const esActivo = e === activo;
    const tenue = Boolean(activo) && !esActivo;
    const color = esActivo ? resaltado!.color : e.color;
    lista.push({
      id: `el:${e.clave}`,
      polyline: e.contorno.map((d) => [d.yaw, d.pitch] as [number, number]),
      svgStyle: { stroke: color, strokeWidth: esActivo ? "4px" : "2px", strokeOpacity: tenue ? "0.45" : "1", fill: "none", strokeLinejoin: "round" },
      tooltip: detalle,
      data: { elemento: e.clave },
    });
    lista.push({
      id: `en:${e.clave}`,
      position: e.etiqueta,
      html: esActivo ? htmlEtiquetaActiva(textoEtiqueta(e.numero, e.nombre.split(" · ")[0]), color) : htmlNumero(e.numero, e.color, tenue),
      anchor: "center center",
      tooltip: detalle,
      data: { elemento: e.clave },
    });
  }
  return lista;
}

const MARCA_CALIBRACION =
  `<div style="width:30px;height:30px;border-radius:50%;border:3px solid #ff1744;box-shadow:0 0 0 2px #fff;` +
  `background:rgba(255,23,68,.18)"></div>`;

export default function Visor360({
  url,
  titulo,
  alto = 240,
  giro = 0,
  vista,
  marcadores,
  alElegirMarcador,
  alClicFoto,
  marcaCalibracion,
  alMoverCamara,
  elementos,
  alElegirElemento,
  elementoResaltado = null,
  acciones,
  alElegirAccion,
  accionResaltada = null,
  mirar = null,
  pinCursor = false,
  children,
}: {
  url: string;
  titulo?: string;
  alto?: number | string;
  /** The photo's saved alignment turn in degrees (the same one the comparison uses). */
  giro?: number;
  /** Where to look when this photo opens (arriving from another point); without it the camera stays. */
  vista?: VistaFoto;
  marcadores?: MarcadorPunto[];
  alElegirMarcador?: (puntoId: string) => void;
  /** While set, a click on the photo reports where it was (to calibrate the rumbo). */
  alClicFoto?: (p: { yaw: number; pitch: number }) => void;
  /** The spot clicked while calibrating. */
  marcaCalibracion?: { yaw: number; pitch: number } | null;
  alMoverCamara?: (v: VistaFoto) => void;
  /** The point's model elements to draw on the photo (needs the rumbo). */
  elementos?: MarcaElemento[];
  alElegirElemento?: (clave: string) => void;
  /** The active element (two-way selection): its outline thicker in that colour, its number and name; the rest fainter. */
  elementoResaltado?: { clave: string; color: string } | null;
  /** Actions pinned on the photo; a click on one opens it. */
  acciones?: MarcaAccion[];
  alElegirAccion?: (id: string) => void;
  /** The action chosen: its pin is drawn bigger. */
  accionResaltada?: string | null;
  /** Turn the camera to look there («Mirar aquí»); a new `n` turns again to the same spot. */
  mirar?: { yaw: number; pitch: number; n: number } | null;
  /** While placing an action: a small pin follows the pointer over the photo. */
  pinCursor?: boolean;
  /** Drawn over the photo (the «Nueva acción» button). */
  children?: React.ReactNode;
}) {
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const visor = useRef<VisorPSV | null>(null);
  const plugin = useRef<MarkersPlugin | null>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState("");
  const ultimos = useRef({ giro, vista, alElegirMarcador, alClicFoto, alMoverCamara, alElegirElemento, alElegirAccion });
  ultimos.current = { giro, vista, alElegirMarcador, alClicFoto, alMoverCamara, alElegirElemento, alElegirAccion };

  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const [{ Viewer }, { MarkersPlugin: Marcas }] = await Promise.all([import("@photo-sphere-viewer/core"), import("@photo-sphere-viewer/markers-plugin")]);
        if (cancelado || !contenedor.current) return;
        const { giro: g, vista: v } = ultimos.current;
        const correccion = { pan: giroEnRadianes(g) };
        if (!visor.current) {
          const nuevo = new Viewer({
            container: contenedor.current,
            panorama: url,
            caption: titulo,
            loadingTxt: "Cargando foto 360…",
            navbar: ["zoom", "move", "caption", "fullscreen"],
            defaultZoomLvl: v ? v.zoom : 0,
            defaultYaw: v ? v.yaw : 0,
            defaultPitch: v ? v.pitch : 0,
            touchmoveTwoFingers: false,
            mousewheelCtrlKey: false,
            lang: LANG,
            sphereCorrection: correccion,
            plugins: [[Marcas, {}]],
          });
          visor.current = nuevo;
          plugin.current = nuevo.getPlugin<MarkersPlugin>(Marcas);
          plugin.current.addEventListener("select-marker", ({ marker }) => {
            if (typeof marker.id === "string" && marker.id.startsWith("p:")) ultimos.current.alElegirMarcador?.(marker.id.slice(2));
            else if (typeof marker.id === "string" && marker.id.startsWith("a:")) ultimos.current.alElegirAccion?.(marker.id.slice(2));
            else if (typeof marker.data?.elemento === "string") ultimos.current.alElegirElemento?.(marker.data.elemento);
          });
          nuevo.addEventListener("click", ({ data }) => {
            if (!data.rightclick) ultimos.current.alClicFoto?.({ yaw: data.yaw, pitch: data.pitch });
          });
          const avisar = () => {
            const p = nuevo.getPosition();
            ultimos.current.alMoverCamara?.({ yaw: p.yaw, pitch: p.pitch, zoom: nuevo.getZoomLevel() });
          };
          nuevo.addEventListener("position-updated", avisar);
          nuevo.addEventListener("zoom-updated", avisar);
          nuevo.addEventListener("ready", avisar, { once: true });
          setListo(true);
        } else {
          await visor.current.setPanorama(url, {
            caption: titulo,
            transition: false,
            sphereCorrection: correccion,
            ...(v ? { position: { yaw: v.yaw, pitch: v.pitch }, zoom: v.zoom } : {}),
          });
        }
      } catch (err) {
        if (!cancelado) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [url, titulo]);

  useEffect(() => {
    visor.current?.setOption("sphereCorrection", { pan: giroEnRadianes(giro) });
  }, [giro]);

  // Neighbours on the floor (hidden while waiting for the calibration click) and the calibration spot.
  useEffect(() => {
    if (!listo || !plugin.current) return;
    const lista: MarkerConfig[] = [];
    if (marcaCalibracion) {
      lista.push({ id: "calibracion", position: marcaCalibracion, html: MARCA_CALIBRACION, size: { width: 30, height: 30 }, anchor: "center center" });
    }
    if (!alClicFoto) {
      lista.push(...marcasDeElementos(elementos ?? [], elementoResaltado ?? null));
      for (const a of acciones ?? []) {
        lista.push({
          id: `a:${a.id}`,
          position: { yaw: a.yaw, pitch: a.pitch },
          html: htmlPin(a.color, a.tenue, a.id === accionResaltada),
          size: tamanoPin(a.id === accionResaltada),
          anchor: "bottom center",
          tooltip: { content: esc(a.detalle), position: "top center" },
        });
      }
      for (const m of marcadores ?? []) {
        lista.push({
          id: `p:${m.puntoId}`,
          position: { yaw: m.yaw, pitch: m.pitch },
          html: htmlMarcador(m.etiqueta),
          size: { width: 46, height: 46 },
          anchor: "center center",
          tooltip: { content: esc(m.detalle), position: "top center" },
        });
      }
    }
    plugin.current.setMarkers(lista);
  }, [listo, marcadores, marcaCalibracion, alClicFoto, elementos, elementoResaltado?.clave, elementoResaltado?.color, acciones, accionResaltada]);

  // «Mirar aquí»: the camera turns smoothly toward the spot.
  useEffect(() => {
    if (!listo || !mirar || !visor.current) return;
    visor.current.animate({ yaw: mirar.yaw, pitch: mirar.pitch, speed: "8rpm" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, mirar?.n]);

  useEffect(
    () => () => {
      visor.current?.destroy();
      visor.current = null;
      plugin.current = null;
    },
    [],
  );

  return (
    <div
      className={pinCursor ? "i360-pin" : undefined}
      style={{ position: "relative", width: "100%", height: alto, background: "#111", borderRadius: 4, overflow: "hidden", cursor: pinCursor ? "none" : alClicFoto ? "crosshair" : undefined }}
      onMouseMove={(ev) => {
        if (!pinCursor) return;
        const r = ev.currentTarget.getBoundingClientRect();
        setCursor({ x: ev.clientX - r.left, y: ev.clientY - r.top });
      }}
      onMouseLeave={() => setCursor(null)}
    >
      <div ref={contenedor} style={{ width: "100%", height: "100%", cursor: pinCursor ? "none" : undefined }} />
      {pinCursor && <style>{".i360-pin, .i360-pin * { cursor: none !important; }"}</style>}
      {pinCursor && cursor && (
        <div
          aria-hidden
          style={{ position: "absolute", left: cursor.x - 12, top: cursor.y - 32, width: 24, height: 32, pointerEvents: "none", zIndex: 30 }}
          dangerouslySetInnerHTML={{ __html: htmlPin("#E65100").replace('width="30" height="40"', 'width="24" height="32"') }}
        />
      )}
      {children}
      {error && <div style={{ position: "absolute", inset: 0, color: "#fff", padding: 12, fontSize: 13 }}>No se pudo mostrar la foto: {error}</div>}
    </div>
  );
}
