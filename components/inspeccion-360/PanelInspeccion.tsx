"use client";

// The Inspección 360° panel of the 3D viewer: the capture points as icons at the tripod's position,
// a click on an icon (or on the list) opens the point with its photos by date, and editors create
// points by clicking the floor where the tripod goes. A new point gets the model elements it sees
// by itself; with no point open, selecting an element in the model says which point has it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import { camaraTrimble, esCaraDePiso } from "../../lib/inspeccion-360/camara";
import { type I360Api, i360Api } from "../../lib/inspeccion-360/client";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import type { EstadoResponse, PuntoVista } from "../../lib/inspeccion-360/types";
import { leerToque } from "../../lib/ra/anclaje";
import type { ShellContext } from "../trimble/ExtensionShell";
import { C, linkButton, message, Notice } from "../presupuesto/ui";
import ConfigInspeccion from "./ConfigInspeccion";
import { SeleccionEnPuntos } from "./ElementosPunto";
import { LectorModelo, type SeleccionVisor } from "./modeloVisor";
import FichaPunto, { type Entrada } from "./FichaPunto";
import { ICONOS } from "./iconos";
import NuevoPunto, { type Toque } from "./NuevoPunto";

type Modo = "lista" | "tomando" | "nuevo" | "config";

function seleccionDe(datos: unknown): SeleccionVisor {
  if (Array.isArray(datos)) return datos as SeleccionVisor;
  const dentro = (datos as { data?: unknown } | null)?.data;
  return Array.isArray(dentro) ? (dentro as SeleccionVisor) : [];
}
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };

export default function PanelInspeccion({
  viewer,
  subscribe,
  projectId,
  projectName,
  tokenSource,
  apiPrueba,
}: ShellContext & { viewer: WorkspaceAPI.ViewerAPI; /** Only for local previews with a fake API. */ apiPrueba?: I360Api }) {
  const api = useMemo(() => apiPrueba ?? i360Api(projectId, tokenSource), [apiPrueba, projectId, tokenSource]);
  const [estado, setEstado] = useState<EstadoResponse | null>(null);
  const [puntos, setPuntos] = useState<PuntoVista[] | null>(null);
  const [cargados, setCargados] = useState<{ id: string; versionId: string | null }[]>([]);
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>("lista");
  const [toque, setToque] = useState<Toque | null>(null);
  const [verInactivos, setVerInactivos] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  // Set when the point was reached walking from another one in the photos.
  const [entrada, setEntrada] = useState<(Entrada & { puntoId: string }) | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionVisor>([]);
  // The point just created: its sheet associates the model elements by itself.
  const [recienCreado, setRecienCreado] = useState<string | null>(null);
  // What was read from the loaded models, kept while the panel is open (one read per model version).
  const [lector] = useState(() => new LectorModelo());
  // Waiting for a click in the model to calibrate a point's rumbo.
  const calibrando = useRef<((lugar: { x: number; y: number; z: number } | null) => void) | null>(null);
  const iconos = useRef(new Map<number, string>());
  const modoRef = useRef<Modo>("lista");
  modoRef.current = modo;

  const recargar = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([api.estado(), api.puntos()]);
      setEstado(e);
      setPuntos(p);
    } catch (err) {
      setError(message(err));
    }
  }, [api]);

  const leerModelos = useCallback(async () => {
    const modelos = (await viewer.getModels("loaded").catch(() => [])) as { id: string; versionId?: string }[];
    setCargados(modelos.map((m) => ({ id: m.id, versionId: m.versionId ?? null })));
  }, [viewer]);

  useEffect(() => {
    recargar();
    leerModelos();
    viewer.getSelection().then((s) => setSeleccion(seleccionDe(s)), () => setSeleccion([]));
  }, [recargar, leerModelos, viewer]);

  // The icons: one per active point whose model is loaded, at the tripod's position.
  useEffect(() => {
    if (!puntos) return;
    let cancelado = false;
    (async () => {
      const actuales = await viewer.getIcon().catch(() => [] as WorkspaceAPI.PointIcon[]);
      // removeIcon() without arguments fails in the viewer (Fase 0): pass the list back.
      if (actuales.length) await viewer.removeIcon(actuales).catch(() => {});
      if (cancelado) return;
      const modelos = new Set(cargados.map((m) => m.id));
      const mapa = new Map<number, string>();
      const lista: WorkspaceAPI.PointIcon[] = [];
      for (const p of puntos) {
        if (p.estado !== "activo" || !modelos.has(p.modelId)) continue;
        const id = lista.length + 1;
        mapa.set(id, p.id);
        const elegido = p.id === elegidoId;
        lista.push({ id, iconPath: elegido ? ICONOS.elegido : p.capturas ? ICONOS.normal : ICONOS.sinFotos, position: { x: p.x, y: p.y, z: p.z }, size: elegido ? 42 : 30 });
      }
      iconos.current = mapa;
      if (lista.length) await viewer.addIcon(lista).catch((err) => setAviso(`El visor no mostró los íconos: ${message(err)}`));
    })();
    return () => {
      cancelado = true;
    };
  }, [viewer, puntos, cargados, elegidoId]);

  // Leaving the panel takes the icons away.
  useEffect(
    () => () => {
      viewer.getIcon().then((l) => (l.length ? viewer.removeIcon(l) : undefined)).catch(() => {});
    },
    [viewer],
  );

  useEffect(
    () =>
      subscribe((evento, datos) => {
        if (evento === "viewer.onModelStateChanged") leerModelos();
        if (evento === "viewer.onSelectionChanged") setSeleccion(seleccionDe(datos));
        if (evento === "viewer.onIconPicked") {
          const lista = ((datos as { data?: unknown } | null)?.data ?? datos) as { providedId?: number; id?: number }[] | undefined;
          const primero = Array.isArray(lista) ? lista[0] : undefined;
          const puntoId = iconos.current.get(primero?.providedId ?? primero?.id ?? -1);
          if (puntoId) {
            if (calibrando.current) cancelarClicModelo();
            setEntrada(null);
            setElegidoId(puntoId);
            setModo("lista");
          }
        }
        if (evento === "viewer.onPicked" && calibrando.current) {
          const t = leerToque(datos);
          if (!t) return setError("Haga clic sobre un elemento del modelo (no en el vacío).");
          setError("");
          const responder = calibrando.current;
          calibrando.current = null;
          viewer.activateTool("reset").catch(() => {});
          responder({ x: t.posicion[0], y: t.posicion[1], z: t.posicion[2] });
          return;
        }
        if (evento === "viewer.onPicked" && modoRef.current === "tomando") {
          const t = leerToque(datos);
          if (!t) return setError("Haga clic sobre el piso del modelo (no en el vacío).");
          if (!esCaraDePiso(t.normal)) return setError("Ese clic no fue sobre un piso (la cara no mira hacia arriba). Haga clic en la losa o el piso donde va el trípode.");
          setError("");
          viewer.activateTool("reset").catch(() => {});
          setToque({ piso3d: t.posicion, modelId: t.modelId, versionId: cargados.find((m) => m.id === t.modelId)?.versionId ?? null });
          setModo("nuevo");
        }
      }),
    [subscribe, viewer, leerModelos, cargados],
  );

  async function empezarPunto() {
    setError("");
    setToque(null);
    setModo("tomando");
    try {
      await viewer.activateTool("picking", { instruction: { title: "Nuevo punto 360", text: "Haga clic en el piso donde va el trípode." } });
    } catch (err) {
      setModo("lista");
      setError(`No se pudo activar el clic en el modelo: ${message(err)}`);
    }
  }

  function cancelarPunto() {
    viewer.activateTool("reset").catch(() => {});
    setToque(null);
    setModo("lista");
  }

  /** The point sheet waits for a click in the model (calibrating the rumbo): its position, or null if cancelled. */
  function pedirClicModelo(): Promise<{ x: number; y: number; z: number } | null> {
    calibrando.current?.(null);
    return new Promise((responder) => {
      calibrando.current = responder;
      viewer
        .activateTool("picking", { instruction: { title: "Calibrar rumbo", text: "Haga clic en el mismo elemento que marcó en la foto." } })
        .catch((err) => {
          calibrando.current = null;
          setError(`No se pudo activar el clic en el modelo: ${message(err)}`);
          responder(null);
        });
    });
  }

  function cancelarClicModelo() {
    const responder = calibrando.current;
    calibrando.current = null;
    viewer.activateTool("reset").catch(() => {});
    responder?.(null);
  }

  /** Opens a point chosen from the list or the model (not walking from another photo). */
  function elegir(id: string | null) {
    if (calibrando.current) cancelarClicModelo();
    setEntrada(null);
    setElegidoId(id);
  }

  async function irAlPunto(p: PuntoVista) {
    try {
      await viewer.setCamera({ position: { x: p.x, y: p.y, z: p.z }, ...camaraTrimble(p.rumboGrados ?? 0) }, { animationTime: 600 });
    } catch (err) {
      setError(`No se pudo mover la cámara: ${message(err)}`);
    }
  }

  const elegido = puntos?.find((p) => p.id === elegidoId) ?? null;
  const modelos = new Set(cargados.map((m) => m.id));
  const visibles = (puntos ?? []).filter((p) => verInactivos || p.estado === "activo");
  const grupos = new Map<string, PuntoVista[]>();
  for (const p of visibles) {
    const k = `${p.torre} · ${p.piso} · ${p.unidad}`;
    grupos.set(k, [...(grupos.get(k) ?? []), p]);
  }
  const inactivos = (puntos ?? []).filter((p) => p.estado === "inactivo").length;
  const sinCodigo = estado && !estado.config.codigoProyecto;
  const sugerencia = elegido ? { torre: elegido.torre, piso: elegido.piso, unidad: elegido.unidad } : null;

  return (
    <main style={{ fontFamily: "inherit", padding: 10, fontSize: 13, color: "var(--tc-gray-700)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: 15, margin: 0, color: C.header }}>Inspección 360°</h1>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{projectName}</div>
        </div>
        {estado?.esAdmin && modo !== "config" && (
          <button style={boton} onClick={() => setModo("config")} title="Configuración (administradores)">⚙</button>
        )}
      </div>

      {error && <Notice kind="error" style={{ marginTop: 8 }}>{error}</Notice>}
      {aviso && <Notice kind="warning" style={{ marginTop: 8 }}>{aviso}</Notice>}
      {estado && !estado.almacenamiento && <Notice kind="warning" style={{ marginTop: 8 }}>El servidor no tiene la base de datos conectada: lo que se cree se pierde al reiniciar.</Notice>}
      {sinCodigo && modo !== "config" && (
        <Notice kind="info" style={{ marginTop: 8 }}>
          {estado?.esAdmin ? "Antes de crear puntos, fije el código del proyecto (por ejemplo MAL) en ⚙." : "Un administrador del proyecto debe configurar Inspección 360° (código del proyecto) antes de crear puntos."}
        </Notice>
      )}

      {modo === "config" && estado && (
        <ConfigInspeccion
          api={api}
          config={estado.config}
          hayPuntos={(puntos?.length ?? 0) > 0}
          alCerrar={() => setModo("lista")}
          alGuardar={() => {
            setModo("lista");
            recargar();
          }}
        />
      )}

      {modo === "tomando" && (
        <div style={{ marginTop: 8 }}>
          <Notice kind="info">Haga clic en el piso del modelo donde va el trípode.</Notice>
          <button style={{ ...boton, marginTop: 6 }} onClick={cancelarPunto}>Cancelar</button>
        </div>
      )}

      {modo === "nuevo" && toque && estado?.config.codigoProyecto && (
        <NuevoPunto
          api={api}
          codigoProyecto={estado.config.codigoProyecto}
          toque={toque}
          puntos={puntos ?? []}
          sugerencia={sugerencia}
          alCancelar={cancelarPunto}
          alGuardar={async (p) => {
            setToque(null);
            setModo("lista");
            await recargar();
            setRecienCreado(p.id);
            elegir(p.id);
          }}
        />
      )}

      {modo === "lista" && elegido && (
        <div style={{ marginTop: 8 }}>
          <FichaPunto
            key={elegido.id}
            api={api}
            punto={elegido}
            puedeEditar={Boolean(estado?.puedeEditar)}
            modeloCargado={modelos.has(elegido.modelId)}
            alVolver={() => elegir(null)}
            alIrAlPunto={() => irAlPunto(elegido)}
            alCambiar={recargar}
            puntos={puntos ?? []}
            entrada={entrada?.puntoId === elegido.id ? entrada : null}
            alIrAPunto={(id, e) => {
              setEntrada({ ...e, puntoId: id });
              setElegidoId(id);
            }}
            alPedirClicModelo={pedirClicModelo}
            alCancelarClicModelo={cancelarClicModelo}
            viewer={viewer}
            lector={lector}
            seleccion={seleccion}
            asociarAlAbrir={recienCreado === elegido.id}
            alTerminarAuto={() => setRecienCreado(null)}
            alAbrirPunto={elegir}
          />
        </div>
      )}

      {modo === "lista" && !elegido && (
        <div style={{ marginTop: 8 }}>
          {estado?.puedeEditar && estado.config.codigoProyecto && (
            <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={empezarPunto}>+ Nuevo punto (clic en el piso)</button>
          )}
          <SeleccionEnPuntos viewer={viewer} api={api} seleccion={seleccion} alAbrirPunto={elegir} />
          {puntos === null && <p style={{ fontSize: 12 }}>Cargando puntos…</p>}
          {puntos?.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay puntos de captura en este proyecto.</p>}
          {cargados.length === 0 && (puntos?.length ?? 0) > 0 && <Notice kind="info" style={{ marginTop: 8 }}>Cargue un modelo en el visor para ver los puntos como íconos.</Notice>}
          {[...grupos.entries()].map(([grupo, lista]) => (
            <div key={grupo} style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--tc-gray-600)" }}>{grupo}</div>
              {lista.map((p) => (
                <button
                  key={p.id}
                  onClick={() => elegir(p.id)}
                  style={{ display: "flex", width: "100%", gap: 6, alignItems: "center", textAlign: "left", border: "none", borderBottom: "1px solid var(--tc-gray-100)", background: "transparent", padding: "5px 2px", cursor: "pointer", fontFamily: "inherit", opacity: p.estado === "inactivo" ? 0.55 : 1 }}
                >
                  <span style={{ width: 10, height: 10, borderRadius: 5, background: p.estado === "inactivo" ? "#bdbdbd" : p.capturas ? "#1565C0" : "#78909C", flex: "0 0 auto" }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}>
                    <b>C{String(p.numero).padStart(2, "0")}</b> {p.espacio}
                    <span style={{ display: "block", fontSize: 11, color: "var(--tc-gray-500)" }}>
                      {p.capturas ? `${p.capturas} foto${p.capturas === 1 ? "" : "s"} · última ${fmtFecha(p.ultimaCaptura!)}` : "sin fotos"}
                      {!modelos.has(p.modelId) ? " · modelo no cargado" : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ))}
          {inactivos > 0 && (
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, marginTop: 10 }}>
              <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} /> Ver puntos inactivos ({inactivos})
            </label>
          )}
        </div>
      )}
    </main>
  );
}
