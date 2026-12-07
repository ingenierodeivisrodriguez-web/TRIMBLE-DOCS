"use client";

// Before/after comparison of two 360° photos of the same point: both photos stacked, the "después"
// one cut at a vertical bar the person drags sideways, and both cameras turning and zooming
// together. A photo taken with the camera facing another way is lined up by turning it; an editor
// saves the turn in the database so everyone sees the photos aligned. In full screen each date's
// label opens the list of the point's photos to compare another date.

import "@photo-sphere-viewer/core/index.css";
import type { Viewer as VisorPSV } from "@photo-sphere-viewer/core";
import type { MarkerConfig, MarkersPlugin } from "@photo-sphere-viewer/markers-plugin";
import { useEffect, useRef, useState } from "react";
import { borrarGiroLocal, divisionConTecla, divisionDesdePuntero, giroEnRadianes, giroInicial, leerGiroLocal, motivoFechaNo, normalizarGiro, type OpcionFecha } from "../../lib/inspeccion-360/comparar";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { BotonFecha, ListaFechas } from "./ElegirFecha";
import { htmlPin, LANG, type MarcaAccion, type MarcaElemento, marcasDeElementos, tamanoPin } from "./Visor360";

export interface FotoComparada {
  /** The capture's id: the turn is saved under it. */
  id: string;
  url: string;
  /** Date and time shown on the photo (DD-MM-AAAA HH:MM). */
  fecha: string;
  /** The turn saved in the database (degrees). */
  giro: number;
  giroPor?: string | null;
  giroEn?: string | null;
}

export interface VistaCamara {
  yaw: number;
  pitch: number;
  zoom: number;
}

export type Lado = "antes" | "despues";

const COLOR: Record<Lado, string> = { antes: "#455a64", despues: "#EF6C00" };
const NOMBRE: Record<Lado, string> = { antes: "«antes»", despues: "«después»" };

const boton: React.CSSProperties = { border: "1px solid var(--tc-gray-300, #c9ced6)", background: "#fff", borderRadius: 4, fontSize: 12, padding: "3px 7px", cursor: "pointer", fontFamily: "inherit" };

function etiqueta(color: string, lado: "left" | "right"): React.CSSProperties {
  return { position: "absolute", top: 8, [lado]: 8, background: color, color: "#fff", fontSize: 11.5, fontWeight: 600, padding: "3px 8px", borderRadius: 3, whiteSpace: "nowrap", boxShadow: "0 1px 3px rgba(0,0,0,.4)" };
}

const grados = (g: number) => `${g.toLocaleString("es-CO")}°`;

const botonBarra = (activo: boolean): React.CSSProperties => ({
  border: "none",
  background: activo ? "rgba(255,255,255,.2)" : "transparent",
  color: "#fff",
  borderRadius: 5,
  fontSize: 11.5,
  padding: "4px 8px",
  cursor: "pointer",
  fontFamily: "inherit",
  whiteSpace: "nowrap",
});

export default function Comparador360({
  antes,
  despues,
  alto = 300,
  llenar = false,
  encima,
  acciones,
  alElegirAccion,
  accionResaltada = null,
  mirar = null,
  elemento = null,
  alPantallaCompleta,
  mapaVisible,
  alMapa,
  pinCursor = false,
  alClicFoto,
  capa,
  division: divisionInicial = 50,
  vista,
  puedeAlinear = false,
  girosIniciales,
  alGuardarGiro,
  alCambiarGiro,
  alCambiarDivision,
  alMoverCamara,
  fechas,
  alElegirFecha,
  estadoFecha,
}: {
  antes: FotoComparada;
  despues: FotoComparada;
  alto?: number | string;
  /** Fill the parent's height (full screen): the photos take what the controls leave. */
  llenar?: boolean;
  /** Drawn over the photos, at the bottom centre (the floor map). */
  encima?: React.ReactNode;
  /** Actions pinned on each photo (bloque 7); a click on one opens it. */
  acciones?: { antes: MarcaAccion[]; despues: MarcaAccion[] };
  alElegirAccion?: (id: string) => void;
  /** The action chosen: its pin is drawn bigger on both photos. */
  accionResaltada?: string | null;
  /** Turn the cameras to look there («Mirar aquí»); a new `n` turns again to the same spot. */
  mirar?: { yaw: number; pitch: number; n: number } | null;
  /** The element highlighted in the model and the lists (fase 3): its outline and «N · name» on both photos. */
  elemento?: { marca: MarcaElemento; color: string } | null;
  /** Given: a «Pantalla completa» button on the photos. */
  alPantallaCompleta?: () => void;
  /** Given (with mapaVisible): a «Mapa radar» button on the photos that shows or hides the floor map. */
  alMapa?: () => void;
  mapaVisible?: boolean;
  /** While placing an action: a small pin follows the pointer. */
  pinCursor?: boolean;
  /** A click on a photo while placing an action: which side and where. */
  alClicFoto?: (lado: Lado, p: { yaw: number; pitch: number }) => void;
  /** Drawn over the photos (the «Nueva acción» button and its form). */
  capa?: React.ReactNode;
  /** Where the bar starts (0–100 %). */
  division?: number;
  /** Where the cameras start looking (from another comparison, for full screen). */
  vista?: VistaCamara;
  /** Editors turn the photos and save the turn; everyone else sees them as saved. */
  puedeAlinear?: boolean;
  /** Turns not saved yet, by capture (brought from the panel to full screen). */
  girosIniciales?: Record<string, number>;
  /** Saves a photo's turn; `anterior` is the saved turn on screen. Rejects with the server's message (code "giro-conflicto" when another person saved first). */
  alGuardarGiro?: (capturaId: string, giro: number, anterior: number) => Promise<void>;
  /** The turn shown for a photo changed (saved or not), e.g. to open full screen as it is. */
  alCambiarGiro?: (capturaId: string, giro: number) => void;
  alCambiarDivision?: (division: number) => void;
  alMoverCamara?: (vista: VistaCamara) => void;
  /** The point's dates: given (with alElegirFecha), each label opens the list to compare another date. */
  fechas?: readonly OpcionFecha[];
  alElegirFecha?: (lado: Lado, capturaId: string) => void;
  /** A date being brought (or why it could not be), shown on the photos. */
  estadoFecha?: { texto: string; error: boolean } | null;
}) {
  const marco = useRef<HTMLDivElement>(null);
  const capaAntes = useRef<HTMLDivElement>(null);
  const capaDespues = useRef<HTMLDivElement>(null);
  const visorAntes = useRef<VisorPSV | null>(null);
  const visorDespues = useRef<VisorPSV | null>(null);
  const cargadas = useRef({ antes: "", despues: "" });
  const [division, setDivision] = useState(divisionInicial);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState("");
  // Turns on screen that differ from the saved ones, by capture.
  const [giros, setGiros] = useState<Record<string, number>>(() => girosIniciales ?? {});
  const [lado, setLado] = useState<Lado>("antes");
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ error: boolean; texto: string } | null>(null);
  // The date list open on the photos, if any.
  const [menu, setMenu] = useState<Lado | null>(null);

  const local = (f: FotoComparada) => leerGiroLocal(f.id);
  const valor = (f: FotoComparada) => giros[f.id] ?? giroInicial(f.giro, local(f), puedeAlinear);
  const gA = valor(antes);
  const gD = valor(despues);
  const foto: Record<Lado, FotoComparada> = { antes, despues };
  const pendiente = (f: FotoComparada) => valor(f) !== f.giro;
  const hayPendiente = puedeAlinear && (pendiente(antes) || pendiente(despues));
  const delNavegador = (f: FotoComparada) => puedeAlinear && f.giro === 0 && giros[f.id] === undefined && local(f) !== 0;

  // The cameras turn together («Sincronizadas»), or each on its own to look around one photo.
  const [juntas, setJuntas] = useState(true);
  const props = useRef({ antes, despues, vista, alMoverCamara, gA, gD, alElegirAccion, alClicFoto, juntas });
  props.current = { antes, despues, vista, alMoverCamara, gA, gD, alElegirAccion, alClicFoto, juntas };
  const marcasAntes = useRef<MarkersPlugin | null>(null);
  const marcasDespues = useRef<MarkersPlugin | null>(null);
  const [listos, setListos] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  // Both viewers, created once; then each photo change only swaps the panorama (the camera stays).
  useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const [{ Viewer }, { MarkersPlugin: Marcas }] = await Promise.all([import("@photo-sphere-viewer/core"), import("@photo-sphere-viewer/markers-plugin")]);
        if (cancelado || !capaAntes.current || !capaDespues.current) return;
        const { antes: a, despues: d, vista: v, gA: ga, gD: gd } = props.current;
        const crear = (contenedor: HTMLDivElement, url: string, giroGrados: number) =>
          new Viewer({
            container: contenedor,
            panorama: url,
            navbar: false,
            loadingTxt: "Cargando foto 360…",
            defaultZoomLvl: v ? v.zoom : 0,
            defaultYaw: v ? v.yaw : 0,
            defaultPitch: v ? v.pitch : 0,
            sphereCorrection: { pan: giroEnRadianes(giroGrados) },
            touchmoveTwoFingers: false,
            mousewheelCtrlKey: false,
            lang: LANG,
            plugins: [[Marcas, {}]],
          });
        visorAntes.current = crear(capaAntes.current, a.url, ga);
        visorDespues.current = crear(capaDespues.current, d.url, gd);
        // The actions' pins and the click that places a new one, on each side.
        for (const [visor, lado, ref] of [[visorAntes.current, "antes", marcasAntes], [visorDespues.current, "despues", marcasDespues]] as const) {
          const plugin = visor.getPlugin<MarkersPlugin>(Marcas);
          ref.current = plugin;
          plugin.addEventListener("select-marker", ({ marker }) => {
            if (typeof marker.id === "string" && marker.id.startsWith("a:") && marker.id !== "a:__nueva") props.current.alElegirAccion?.(marker.id.slice(2));
          });
          visor.addEventListener("click", ({ data }) => {
            if (!data.rightclick) props.current.alClicFoto?.(lado, { yaw: data.yaw, pitch: data.pitch });
          });
        }
        setListos(true);
        cargadas.current = { antes: a.url, despues: d.url };

        // Moving either photo moves the other. PSV fires the event synchronously inside rotate()/zoom(),
        // so a flag set around the call is enough to stop the echo.
        let siguiendo = false;
        const seguir = (de: VisorPSV, a2: VisorPSV) => {
          de.addEventListener("position-updated", ({ position }) => {
            if (siguiendo) return;
            siguiendo = true;
            try {
              if (props.current.juntas) a2.rotate(position);
            } finally {
              siguiendo = false;
            }
            props.current.alMoverCamara?.({ yaw: position.yaw, pitch: position.pitch, zoom: de.getZoomLevel() });
          });
          de.addEventListener("zoom-updated", ({ zoomLevel }) => {
            if (siguiendo) return;
            siguiendo = true;
            try {
              if (props.current.juntas) a2.zoom(zoomLevel);
            } finally {
              siguiendo = false;
            }
            const p = de.getPosition();
            props.current.alMoverCamara?.({ yaw: p.yaw, pitch: p.pitch, zoom: zoomLevel });
          });
        };
        seguir(visorAntes.current, visorDespues.current);
        seguir(visorDespues.current, visorAntes.current);
      } catch (err) {
        if (!cancelado) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelado = true;
      visorAntes.current?.destroy();
      visorDespues.current?.destroy();
      visorAntes.current = null;
      visorDespues.current = null;
    };
  }, []);

  // Another date: the panorama changes and takes its own turn with it.
  useEffect(() => {
    const v = visorAntes.current;
    if (!v || cargadas.current.antes === antes.url) return;
    cargadas.current.antes = antes.url;
    v.setPanorama(antes.url, { transition: false, sphereCorrection: { pan: giroEnRadianes(props.current.gA) } }).catch((err) => setError(String(err)));
  }, [antes.url]);

  useEffect(() => {
    const v = visorDespues.current;
    if (!v || cargadas.current.despues === despues.url) return;
    cargadas.current.despues = despues.url;
    v.setPanorama(despues.url, { transition: false, sphereCorrection: { pan: giroEnRadianes(props.current.gD) } }).catch((err) => setError(String(err)));
  }, [despues.url]);

  // The saved turn changed (saved here, in full screen or by another person): a turn on screen that
  // was just the old saved one follows the new one; a turn the person moved and did not save stays.
  const guardadosPrevios = useRef<Record<string, number>>({});
  useEffect(() => {
    const seguir: string[] = [];
    for (const f of [antes, despues]) {
      const previo = guardadosPrevios.current[f.id];
      if (previo !== undefined && previo !== f.giro && giros[f.id] === previo) seguir.push(f.id);
      guardadosPrevios.current[f.id] = f.giro;
    }
    if (seguir.length)
      setGiros((x) => {
        const y = { ...x };
        for (const id of seguir) delete y[id];
        return y;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [antes.id, antes.giro, despues.id, despues.giro]);

  // The turn on screen goes to the viewer (and to whoever opens full screen).
  useEffect(() => {
    visorAntes.current?.setOption("sphereCorrection", { pan: giroEnRadianes(gA) });
    alCambiarGiro?.(antes.id, gA);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gA, antes.id]);

  useEffect(() => {
    visorDespues.current?.setOption("sphereCorrection", { pan: giroEnRadianes(gD) });
    alCambiarGiro?.(despues.id, gD);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gD, despues.id]);

  // The actions' pins on both photos (the frames are aligned: the same spot on each), and the highlighted
  // element's outline under them.
  useEffect(() => {
    if (!listos) return;
    const resaltado = elemento && !pinCursor ? marcasDeElementos([elemento.marca], { clave: elemento.marca.clave, color: elemento.color }) : [];
    const poner = (plugin: MarkersPlugin | null, lista: MarcaAccion[]) =>
      plugin?.setMarkers([
        ...resaltado,
        ...lista.map<MarkerConfig>((a) => ({
          id: `a:${a.id}`,
          position: { yaw: a.yaw, pitch: a.pitch },
          html: htmlPin(a.color, a.tenue, a.id === accionResaltada),
          size: tamanoPin(a.id === accionResaltada),
          anchor: "bottom center",
          tooltip: { content: a.detalle.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), position: "top center" },
        })),
      ]);
    poner(marcasAntes.current, pinCursor ? [] : acciones?.antes ?? []);
    poner(marcasDespues.current, pinCursor ? [] : acciones?.despues ?? []);
  }, [listos, acciones, pinCursor, accionResaltada, elemento?.marca, elemento?.color]);

  // Back to «Sincronizadas»: the «después» camera goes to where the «antes» one looks.
  useEffect(() => {
    const a = visorAntes.current;
    const d = visorDespues.current;
    if (!juntas || !a || !d) return;
    d.rotate(a.getPosition());
    d.zoom(a.getZoomLevel());
  }, [juntas]);

  // «Mirar aquí»: the cameras turn smoothly toward the spot (the «después» one follows when they go together).
  useEffect(() => {
    if (!listos || !mirar) return;
    const destino = { yaw: mirar.yaw, pitch: mirar.pitch, speed: "8rpm" };
    visorAntes.current?.animate(destino);
    if (!props.current.juntas) visorDespues.current?.animate(destino);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listos, mirar?.n]);

  function moverBarra(v: number) {
    setDivision(v);
    alCambiarDivision?.(v);
  }

  /** Turns the chosen photo from its latest turn (two quick clicks add up). */
  function girar(nuevo: (actual: number) => number) {
    const f = foto[lado];
    setAviso(null);
    setGiros((x) => ({ ...x, [f.id]: normalizarGiro(nuevo(x[f.id] ?? giroInicial(f.giro, local(f), puedeAlinear))) }));
  }

  async function guardar() {
    if (!alGuardarGiro) return;
    setGuardando(true);
    setAviso(null);
    const guardadas: string[] = [];
    try {
      for (const f of [antes, despues]) {
        if (!pendiente(f)) continue;
        const g = valor(f);
        try {
          await alGuardarGiro(f.id, g, f.giro);
        } catch (err) {
          // Another person saved another turn: show theirs. Any other failure keeps this one unsaved, to retry.
          if ((err as { code?: string } | null)?.code === "giro-conflicto") {
            setGiros((x) => {
              const { [f.id]: _quitar, ...resto } = x;
              return resto;
            });
            borrarGiroLocal(f.id);
          }
          throw err;
        }
        borrarGiroLocal(f.id);
        setGiros((x) => ({ ...x, [f.id]: g }));
        guardadas.push(f === antes ? NOMBRE.antes : NOMBRE.despues);
      }
      setAviso({ error: false, texto: `Alineación guardada (${guardadas.join(" y ")}): todas las personas del proyecto verán estas fotos así.` });
    } catch (err) {
      setAviso({ error: true, texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setGuardando(false);
    }
  }

  function deshacer() {
    for (const f of [antes, despues]) borrarGiroLocal(f.id);
    setGiros((x) => ({ ...x, [antes.id]: antes.giro, [despues.id]: despues.giro }));
    setAviso(null);
  }

  function alPuntero(ev: React.PointerEvent) {
    const r = marco.current?.getBoundingClientRect();
    if (r) moverBarra(divisionDesdePuntero(ev.clientX, r.left, r.width));
  }

  const elegida = foto[lado];
  const resto = 100 - division;
  const conFechas = !!fechas?.length && !!alElegirFecha;
  const rotulo = (l: Lado) => `${l === "antes" ? "Antes" : "Después"} · ${foto[l].fecha}`;
  const rotuloEstilo = (l: Lado) => ({ ...etiqueta(COLOR[l], l === "antes" ? "left" : "right"), ...(conFechas ? { fontSize: 13, padding: "5px 10px" } : {}) });
  const guardadoPor = (f: FotoComparada) => (f.giro !== 0 && f.giroPor ? `${grados(f.giro)}, guardado por ${f.giroPor}${f.giroEn ? ` el ${fmtFecha(f.giroEn)}` : ""}` : null);

  return (
    <div style={llenar ? { display: "flex", flexDirection: "column", height: "100%" } : undefined}>
      <div
        ref={marco}
        className={pinCursor ? "i360-pin" : undefined}
        onMouseMove={(ev) => {
          if (!pinCursor) return;
          const r = ev.currentTarget.getBoundingClientRect();
          setCursor({ x: ev.clientX - r.left, y: ev.clientY - r.top });
        }}
        onMouseLeave={() => setCursor(null)}
        style={{ position: "relative", width: "100%", ...(llenar ? { flex: "1 1 auto", minHeight: 0 } : { height: alto }), background: "#111", borderRadius: 4, overflow: "hidden", userSelect: "none" }}
      >
        {pinCursor && <style>{".i360-pin, .i360-pin * { cursor: none !important; }"}</style>}
        {pinCursor && cursor && (
          <div
            aria-hidden
            style={{ position: "absolute", left: cursor.x - 12, top: cursor.y - 32, width: 24, height: 32, pointerEvents: "none", zIndex: 30 }}
            dangerouslySetInnerHTML={{ __html: htmlPin("#E65100").replace('width="30" height="40"', 'width="24" height="32"') }}
          />
        )}
        {capa && <div onPointerDown={(ev) => ev.stopPropagation()}>{capa}</div>}
        <div ref={capaAntes} style={{ position: "absolute", inset: 0 }} />
        <div ref={capaDespues} style={{ position: "absolute", inset: 0, clipPath: `inset(0 0 0 ${division}%)` }} />

        {/* Each date's label lives in its own side of the bar. */}
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", clipPath: `inset(0 ${resto}% 0 0)`, zIndex: 5 }}>
          {conFechas ? (
            <BotonFecha texto={rotulo("antes")} abierto={menu === "antes"} alPulsar={() => setMenu((m) => (m === "antes" ? null : "antes"))} estilo={rotuloEstilo("antes")} titulo="Elegir otra fecha para la foto «antes»" />
          ) : (
            <span style={rotuloEstilo("antes")}>{rotulo("antes")}</span>
          )}
        </div>
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", clipPath: `inset(0 0 0 ${division}%)`, zIndex: 5 }}>
          {conFechas ? (
            <BotonFecha texto={rotulo("despues")} abierto={menu === "despues"} alPulsar={() => setMenu((m) => (m === "despues" ? null : "despues"))} estilo={rotuloEstilo("despues")} titulo="Elegir otra fecha para la foto «después»" />
          ) : (
            <span style={rotuloEstilo("despues")}>{rotulo("despues")}</span>
          )}
        </div>
        {encima && (
          <div style={{ position: "absolute", left: "50%", bottom: 12, transform: "translateX(-50%)", zIndex: 8 }} onPointerDown={(ev) => ev.stopPropagation()}>
            {encima}
          </div>
        )}
        {/* The list opens outside the layers cut by the bar, so it is never cut. */}
        {menu && conFechas && (
          <ListaFechas
            opciones={fechas!}
            elegida={foto[menu].id}
            titulo={menu === "antes" ? "Foto «antes»" : "Foto «después»"}
            motivoNo={(o) => motivoFechaNo(menu, o, { antesId: antes.id, despuesId: despues.id }, fechas!)}
            alElegir={(id) => alElegirFecha!(menu, id)}
            alCerrar={() => setMenu(null)}
            estilo={menu === "antes" ? { top: 44, left: 8 } : { top: 44, right: 8 }}
          />
        )}
        {estadoFecha && (
          <div
            role={estadoFecha.error ? "alert" : "status"}
            style={{ position: "absolute", bottom: 12, left: "50%", transform: "translateX(-50%)", zIndex: 7, maxWidth: "min(560px, calc(100% - 24px))", background: estadoFecha.error ? "rgba(179,38,30,.94)" : "rgba(0,0,0,.78)", color: "#fff", fontSize: 13, padding: "6px 12px", borderRadius: 4, boxShadow: "0 1px 6px rgba(0,0,0,.5)", pointerEvents: "none" }}
          >
            {estadoFecha.texto}
          </div>
        )}

        <div
          role="slider"
          tabIndex={0}
          aria-label="Barra de comparación antes / después"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(division)}
          title="Arrastre para comparar antes y después"
          onPointerDown={(ev) => {
            ev.currentTarget.setPointerCapture(ev.pointerId);
            setArrastrando(true);
            alPuntero(ev);
          }}
          onPointerMove={(ev) => arrastrando && alPuntero(ev)}
          onPointerUp={() => setArrastrando(false)}
          onPointerCancel={() => setArrastrando(false)}
          onKeyDown={(ev) => {
            const v = divisionConTecla(division, ev.key, ev.shiftKey);
            if (v === null) return;
            ev.preventDefault();
            moverBarra(v);
          }}
          style={{ position: "absolute", top: 0, bottom: 0, left: `${division}%`, width: 28, marginLeft: -14, cursor: "ew-resize", zIndex: 6, touchAction: "none", outline: "none" }}
        >
          <div style={{ position: "absolute", top: 0, bottom: 0, left: 13, width: 2, background: "#fff", boxShadow: "0 0 4px rgba(0,0,0,.6)" }} />
          <div
            style={{ position: "absolute", top: "50%", left: 14, transform: "translate(-50%, -50%)", width: 40, height: 40, borderRadius: "50%", background: "rgba(0,0,0,.35)", border: "2px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 6px rgba(0,0,0,.5)" }}
          >
            <svg width="26" height="14" viewBox="0 0 26 14" aria-hidden="true">
              <path d="M8 1 L1 7 L8 13 Z M18 1 L25 7 L18 13 Z" fill="#fff" />
            </svg>
          </div>
        </div>

        {/* The comparison's own buttons, on the photos (bottom left: the «Nueva acción» button is on the right). */}
        <div
          role="toolbar"
          aria-label="Controles de la comparación"
          onPointerDown={(ev) => ev.stopPropagation()}
          style={{ position: "absolute", left: 8, bottom: 8, zIndex: 8, display: "flex", gap: 2, background: "rgba(20,22,26,.8)", borderRadius: 7, padding: 3, boxShadow: "0 1px 6px rgba(0,0,0,.45)" }}
        >
          <button
            type="button"
            style={botonBarra(juntas)}
            aria-pressed={juntas}
            onClick={() => setJuntas((j) => !j)}
            title={juntas ? "Las dos fotos giran juntas. Pulse para girar cada una por su lado." : "Cada foto gira por su lado. Pulse para que vuelvan a girar juntas."}
          >
            {juntas ? "🔒 Sincronizadas" : "🔓 Sueltas"}
          </button>
          {alMapa && (
            <button type="button" style={botonBarra(!!mapaVisible)} aria-pressed={!!mapaVisible} onClick={alMapa} title={mapaVisible ? "Ocultar el mapa del piso" : "Mostrar el mapa del piso con el cono de lo que se ve"}>
              🗺 Mapa radar
            </button>
          )}
          {alPantallaCompleta && (
            <button type="button" style={botonBarra(false)} onClick={alPantallaCompleta} title="Abrir la comparación en pantalla completa">
              ⛶ Pantalla completa
            </button>
          )}
        </div>

        {error && <div style={{ position: "absolute", inset: 0, color: "#fff", padding: 12, fontSize: 13, zIndex: 7, background: "rgba(0,0,0,.6)" }}>No se pudo mostrar la comparación: {error}</div>}
      </div>

      {puedeAlinear ? (
        <div style={{ marginTop: 6, fontSize: 12, ...(llenar ? { width: "100%", maxWidth: 760, alignSelf: "center" } : {}) }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
            <span style={{ color: "var(--tc-gray-600, #555)", marginRight: 2 }} title="Si las dos fotos no miran hacia el mismo lado, gire una hasta que coincidan">
              Alinear:
            </span>
            {(["antes", "despues"] as const).map((l) => (
              <button
                key={l}
                onClick={() => setLado(l)}
                aria-pressed={lado === l}
                style={{ ...boton, borderColor: COLOR[l], background: lado === l ? COLOR[l] : "#fff", color: lado === l ? "#fff" : COLOR[l], fontWeight: 600 }}
              >
                {l === "antes" ? "Antes" : "Después"}
                {pendiente(foto[l]) ? " •" : ""}
              </button>
            ))}
            <b style={{ marginLeft: "auto" }}>{grados(valor(elegida))}</b>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 4 }}>
            <button style={boton} onClick={() => girar((g) => g - 5)} title={`Girar la foto ${NOMBRE[lado]} −5°`}>−5°</button>
            <button style={boton} onClick={() => girar((g) => g - 1)} title={`Girar la foto ${NOMBRE[lado]} −1°`}>−1°</button>
            <input
              type="range"
              min={-180}
              max={180}
              step={1}
              value={valor(elegida)}
              onChange={(e) => {
                const v = Number(e.target.value);
                girar(() => v);
              }}
              aria-label={`Giro de la foto ${NOMBRE[lado]} en grados`}
              style={{ flex: "1 1 90px", minWidth: 70 }}
            />
            <button style={boton} onClick={() => girar((g) => g + 1)} title={`Girar la foto ${NOMBRE[lado]} +1°`}>+1°</button>
            <button style={boton} onClick={() => girar((g) => g + 5)} title={`Girar la foto ${NOMBRE[lado]} +5°`}>+5°</button>
          </div>
          {(delNavegador(antes) || delNavegador(despues)) && (
            <div style={{ marginTop: 4, color: "#8a6d00" }}>Se cargó el giro que había quedado guardado solo en este navegador: guárdelo para que todos lo vean.</div>
          )}
          {hayPendiente && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 6, padding: 6, background: "#fff7e0", border: "1px solid #e6c65c", borderRadius: 4 }}>
              <span style={{ flex: "1 1 120px" }}>Alineación sin guardar.</span>
              <button style={{ ...boton, borderColor: "#2e6b22", background: "#2e6b22", color: "#fff", fontWeight: 600 }} onClick={guardar} disabled={guardando}>
                {guardando ? "Guardando…" : "Guardar alineación"}
              </button>
              <button style={boton} onClick={deshacer} disabled={guardando}>Deshacer</button>
            </div>
          )}
          {aviso && <div style={{ marginTop: 4, color: aviso.error ? "#b3261e" : "#2e6b22" }}>{aviso.texto}</div>}
          {!hayPendiente && guardadoPor(elegida) && <div style={{ marginTop: 4, color: "var(--tc-gray-500, #777)" }}>Giro {NOMBRE[lado]}: {guardadoPor(elegida)}.</div>}
        </div>
      ) : (
        (guardadoPor(antes) || guardadoPor(despues)) && (
          <div style={{ marginTop: 6, fontSize: 12, color: "var(--tc-gray-500, #777)" }}>
            Fotos alineadas{guardadoPor(antes) ? ` · «antes» ${guardadoPor(antes)}` : ""}
            {guardadoPor(despues) ? ` · «después» ${guardadoPor(despues)}` : ""}.
          </div>
        )
      )}
    </div>
  );
}
