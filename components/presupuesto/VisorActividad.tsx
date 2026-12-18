"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { CameraMode, PointIcon } from "trimble-connect-workspace-api";
import { ICONOS } from "../inspeccion-360/iconos";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { modelosDe } from "../../lib/presupuesto/miniVisor";
import type { ElementoVinculado, TareaBase } from "../../lib/presupuesto/types";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { COLOR_ACTIVIDAD, vistaActividad, type ColorActividad, type Estados360Response, type VistaActividad } from "../../lib/presupuesto/visorActividad";
import { conLimite, UI_OCULTA, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import { visorDePrueba } from "./MiniVisor";
import m from "./modus.module.css";
import { fmt } from "../../lib/presupuesto/format";
import { message } from "./ui";
import ElegirModelos, { type ModeloElegido } from "./ElegirModelos";

const AZUL_TRIMBLE = { r: 0, g: 99, b: 163, a: 255 };
const ORDEN: ColorActividad[] = ["ejecutado", "en_ejecucion", "no_iniciado", "sin_validar"];
/** The rest of the model in «Rayos X»: grey and see-through, for context. */
const GRIS = { r: 150, g: 156, b: 166, a: 38 };

/**
 * Trimble's 3D viewer in Programación's side panel (redesign, phase 5): it loads the models of the
 * chosen activity, paints its elements by the state validated in 360° photos (green built, amber in
 * progress, white not started) and shows the 360° points that see them. Only to look at.
 */
export default function VisorActividad({
  api,
  projectId,
  tarea,
  nombre,
  datos360,
  onTotal,
  onVista,
  onVisor,
  recarga = 0,
  colorUnico = false,
  aisladoInicial = false,
}: {
  api: Pick<PresupuestoApi, "tokenTrimble" | "elementosDe" | "carpeta">;
  projectId: string;
  tarea: Pick<TareaBase, "id" | "tipo" | "costo" | "asignaciones" | "ubicacion">;
  /** "1.2 MAMPOSTERÍA PISO 01", for messages. */
  nombre: string;
  datos360: Estados360Response | null;
  /** How many model elements the activity has (for the tab's name). */
  onTotal?: (n: number) => void;
  /** The activity's view and its elements, for the photos tab and the synced card. */
  onVista?: (v: VistaActividad, elementos: ElementoVinculado[]) => void;
  /** The viewer once open (the assistant reads the model and paints its candidates in it). */
  onVisor?: (v: WorkspaceAPI.WorkspaceAPI["viewer"] | null) => void;
  /** Changes when elements were linked elsewhere: the activity's elements are read again. */
  recarga?: number;
  /** Paint every element of the activity in Trimble blue instead of by its 360° state. */
  colorUnico?: boolean;
  /** Start with the rest of the model hidden. */
  aisladoInicial?: boolean;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const ws = useRef<WorkspaceAPI.WorkspaceAPI | null>(null);
  const conectando = useRef(false);
  const mapa = useRef(new MapaGuids());
  const seq = useRef(0);
  const iconos = useRef<PointIcon[]>([]);
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState("Abriendo el visor de Trimble...");
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [elementos, setElementos] = useState<ElementoVinculado[] | null>(null);
  const [grupos, setGrupos] = useState<Map<ColorActividad, Map<string, number[]>>>(new Map());
  const [aislado, setAislado] = useState(aisladoInicial);
  const [rayosX, setRayosX] = useState(false);
  const [elegir, setElegir] = useState(false);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const modos = useRef({ aislado, rayosX, colorUnico });
  modos.current = { aislado, rayosX, colorUnico };

  const partidas = useMemo(() => {
    const a = tarea.asignaciones?.map((x) => x.partida) ?? (tarea.tipo === "partida" ? [tarea.id] : []);
    return [...new Set(a)];
  }, [tarea]);
  const vista = useMemo(
    () => (elementos ? vistaActividad(tarea, elementos, datos360?.estados ?? [], datos360?.puntos ?? []) : null),
    [tarea, elementos, datos360],
  );

  // The activity's elements (its partidas', filtered by its place in vistaActividad).
  useEffect(() => {
    let vivo = true;
    setElementos(null);
    if (!partidas.length) {
      setElementos([]);
      return;
    }
    api
      .elementosDe({ itemIds: partidas })
      .then((l) => vivo && setElementos(l))
      .catch((err) => vivo && setError(message(err)));
    return () => {
      vivo = false;
    };
  }, [api, partidas, recarga]);

  useEffect(() => {
    if (vista) onTotal?.(vista.total);
    if (vista && elementos) onVista?.(vista, elementos);
  }, [vista, elementos, onTotal, onVista]);

  async function ocultarBarras() {
    for (const name of UI_OCULTA) await conLimite(ws.current!.ui.setUI({ name, state: "hidden" }), 10_000, "sin respuesta").catch(() => undefined);
  }

  /** When the embedded page loads: connect, hand over the session, open the project, hide Trimble's bars. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current || !api.tokenTrimble) return;
    conectando.current = true;
    try {
      ws.current = await (visorDePrueba.conectar ?? ((cb: (evento: string) => void) => WorkspaceAPI.connect(el, cb, 30000)))((evento: string) => {
        if (/session\.?invalid/i.test(evento)) void api.tokenTrimble?.(true).then((t) => (t ? ws.current?.embed.setTokens({ accessToken: t }) : undefined));
      });
      const token = await api.tokenTrimble();
      if (!token) throw new Error("No hay una sesión de Trimble disponible: recargue Trimble Connect (F5).");
      if (!(await conLimite(ws.current.embed.setTokens({ accessToken: token }), 45_000, "El visor no respondió al entregarle la sesión."))) throw new Error("El visor no aceptó la sesión.");
      if (!(await conLimite(ws.current.embed.init3DViewer({ projectId }), 45_000, "El visor no respondió al abrir el proyecto."))) throw new Error("El visor no abrió el proyecto.");
      await ocultarBarras();
      setListo(true);
      onVisor?.(ws.current.viewer);
    } catch (err) {
      setError(message(err));
      setEstado("");
    }
    conectando.current = false;
  }

  /** Loads the activity's models, finds its elements, paints them by state and shows the 360° points. */
  async function mostrar() {
    const v = ws.current?.viewer;
    if (!v || !vista) return;
    const id = ++seq.current;
    const vigente = () => id === seq.current;
    setError("");
    setGrupos(new Map());
    try {
      await v.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => undefined);
      if (iconos.current.length) await v.removeIcon(iconos.current).catch(() => undefined);
      iconos.current = [];
      const todos = ORDEN.flatMap((c) => vista.grupos[c]);
      if (!todos.length) {
        setEstado(`La actividad no tiene elementos del modelo vinculados a sus partidas en su ubicación.${api.carpeta ? " Para ver un modelo, ábralo con «📁 Modelos…»." : ""}`);
        return;
      }
      setEstado("Cargando los modelos...");
      await conLimite(v.toggleModel(modelosDe(todos), true, false), 180_000, "El visor no cargó los modelos en 3 minutos.");
      setAbiertos((a) => new Set([...a, ...modelosDe(todos)]));
      await ocultarBarras();
      if (!vigente()) return;
      const ub = await mapa.current.ubicar(v, todos, (t) => vigente() && setEstado(t));
      if (!vigente()) return;
      const porColor = new Map<ColorActividad, Map<string, number[]>>();
      for (const c of ORDEN) {
        const pm = new Map<string, number[]>();
        for (const e of vista.grupos[c]) {
          const u = ub.ubicacion.get(e.ifcGuid);
          if (u) pm.set(u.viewerModelId, [...(pm.get(u.viewerModelId) ?? []), u.runtimeId]);
        }
        if (pm.size) porColor.set(c, pm);
      }
      setGrupos(porColor);
      await pintar(porColor, ub.porModelo, true);
      // The 360° points that see the activity, as icons where the tripod stands.
      const lista: PointIcon[] = vista.puntos.map((p, i) => ({ id: i + 1, iconPath: ICONOS.normal, position: { x: p.x, y: p.y, z: p.z }, size: 30 }));
      if (lista.length) {
        await v.addIcon(lista).catch((err) => setNota(`El visor no mostró los puntos 360°: ${message(err)}`));
        iconos.current = lista;
      }
      const faltan = ub.noEncontrados + ub.sinModelo;
      setEstado(
        `${ub.encontrados.toLocaleString("es-CO")} de ${todos.length.toLocaleString("es-CO")} elementos de la actividad en el visor.` +
          (faltan ? ` ${faltan.toLocaleString("es-CO")} no están en los modelos de esta versión.` : ""),
      );
    } catch (err) {
      if (!vigente()) return;
      setError(message(err));
      setEstado("");
    }
  }

  /** Each state's colour; «Aislar» hides the rest, «Rayos X» makes it grey and see-through. */
  async function pintar(porColor: Map<ColorActividad, Map<string, number[]>>, todos: Map<string, number[]>, encuadrar: boolean) {
    const v = ws.current?.viewer;
    if (!v || !todos.size) return;
    const s = selector(todos);
    await v.setObjectState(undefined, { color: modos.current.rayosX ? GRIS : "reset", visible: modos.current.aislado ? false : "reset" }).catch(() => undefined);
    if (modos.current.aislado) await v.setObjectState(s, { visible: true }).catch(() => undefined);
    if (modos.current.colorUnico) await v.setObjectState(s, { color: AZUL_TRIMBLE }).catch(() => undefined);
    else for (const [c, pm] of porColor) await v.setObjectState(selector(pm), { color: COLOR_ACTIVIDAD[c].rgba }).catch(() => undefined);
    if (encuadrar) await v.setCamera(s, { animationTime: 400 }).catch(() => undefined);
  }

  const todosUbicados = useMemo(() => {
    const out = new Map<string, number[]>();
    for (const pm of grupos.values()) for (const [k, ids] of pm) out.set(k, [...(out.get(k) ?? []), ...ids]);
    return out;
  }, [grupos]);

  useEffect(() => {
    setNota("");
    if (listo && vista) void mostrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, vista]);

  // Repaint when «Aislar» or «Rayos X» change.
  useEffect(() => {
    if (listo && todosUbicados.size) void pintar(grupos, todosUbicados, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aislado, rayosX, colorUnico]);

  /** Opens the model files chosen in the floating explorer (only to see them; nothing is linked). */
  async function abrirModelos(lista: ModeloElegido[]) {
    setElegir(false);
    const v = ws.current?.viewer;
    if (!v || !lista.length) return;
    const ids = lista.map((x) => x.id);
    setError("");
    setNota(`Abriendo ${lista.length === 1 ? lista[0].nombre : `${lista.length} modelos`}…`);
    try {
      await conLimite(v.toggleModel(ids, true, !todosUbicados.size), 180_000, "El visor no abrió los modelos en 3 minutos.");
      await ocultarBarras();
      setAbiertos((a) => new Set([...a, ...ids]));
      setNota(`Abiertos en el visor: ${lista.map((x) => x.nombre).join(", ")}. Solo para verlos: no se vincula nada.`);
      // The activity's elements may be in the new models: find and paint them again.
      if (vista && vista.total > todosUbicados.size) void mostrar();
    } catch (err) {
      setNota("");
      setError(message(err));
    }
  }

  async function modoCamara(modo: "rotate" | "pan") {
    await ws.current?.viewer.setCameraMode(modo as CameraMode).catch(() => undefined);
    setNota(modo === "rotate" ? "Arrastre con el mouse sobre el modelo para girarlo; la rueda acerca y aleja." : "Arrastre con el mouse para desplazar la vista; la rueda acerca y aleja.");
  }

  async function encuadrar() {
    if (todosUbicados.size) await ws.current?.viewer.setCamera(selector(todosUbicados), { animationTime: 400 }).catch(() => undefined);
  }

  if (!api.tokenTrimble) return <div className={m.inspNota}>El visor 3D solo se abre dentro de Trimble Connect.</div>;

  const hay = todosUbicados.size > 0;
  return (
    <div className={m.visorCaja}>
      {vista && (
        <div className={m.visorResumen} data-resumen>
          <b>Avance validado: {vista.pct === null ? "sin medir" : `${fmt(vista.pct)} %`}</b> · {vista.total.toLocaleString("es-CO")} elementos IFC
          {vista.medidos > 0 && vista.medidos < vista.total && ` (${vista.medidos.toLocaleString("es-CO")} con estado validado)`}
        </div>
      )}
      <iframe ref={marco} src={URL_VISOR_INCRUSTADO} onLoad={() => void conectar()} title={`Visor 3D de ${nombre}`} className={m.visorMarco} allow="fullscreen" />
      <div className={m.visorHerr} role="toolbar" aria-label="Herramientas del visor">
        {api.carpeta && (
          <button type="button" className={m.visorBtn} disabled={!listo} onClick={() => setElegir(true)} title="Recorrer las carpetas del proyecto y abrir modelos BIM en este visor">
            📁 Modelos…
          </button>
        )}
        <button type="button" className={m.visorBtn} disabled={!listo} onClick={() => void modoCamara("rotate")} title="Girar el modelo arrastrando con el mouse">
          ⟳ Orbitar
        </button>
        <button type="button" className={m.visorBtn} disabled={!listo} onClick={() => void modoCamara("pan")} title="Desplazar la vista arrastrando con el mouse">
          ✥ Panear
        </button>
        <button type="button" className={m.visorBtn} disabled={!listo || !hay} onClick={() => void encuadrar()} title="Acercar la vista a los elementos de la actividad">
          ⛶ Encuadrar
        </button>
        <button type="button" className={aislado ? m.visorBtnActivo : m.visorBtn} aria-pressed={aislado} disabled={!listo || !hay} onClick={() => setAislado((x) => !x)} title={aislado ? "Volver a mostrar todo el modelo" : "Ocultar todo lo que no es de la actividad"}>
          ◧ Aislar
        </button>
        <button type="button" className={rayosX ? m.visorBtnActivo : m.visorBtn} aria-pressed={rayosX} disabled={!listo || !hay} onClick={() => setRayosX((x) => !x)} title={rayosX ? "Volver a los colores del modelo" : "El resto del modelo en gris transparente, para ver la actividad a través"}>
          ◌ Rayos X
        </button>
      </div>
      {estado && <div className={m.visorEstado}>{estado}</div>}
      {nota && <div className={m.visorNota}>{nota}</div>}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {vista && vista.total > 0 && colorUnico && (
        <ul className={m.visorLeyenda} aria-label="Colores del modelo">
          <li title="Todos los elementos de las partidas del paquete, en su ubicación">
            <i className={m.col_paquete} />
            Elementos del paquete: <b>{vista.total.toLocaleString("es-CO")}</b>
          </li>
        </ul>
      )}
      {vista && vista.total > 0 && !colorUnico && (
        <ul className={m.visorLeyenda} aria-label="Colores del modelo">
          {ORDEN.map((c) => (
            <li key={c} title={COLOR_ACTIVIDAD[c].ayuda}>
              <i className={m[`col_${c}`]} />
              {COLOR_ACTIVIDAD[c].texto}: <b>{vista.grupos[c].length.toLocaleString("es-CO")}</b>
            </li>
          ))}
        </ul>
      )}
      {vista && vista.puntos.length > 0 && (
        <div className={m.visorPuntos}>
          <b>Puntos 360° que ven la actividad</b> (íconos azules en el modelo):
          <ul>
            {vista.puntos.map((p) => (
              <li key={p.id}>
                <b>{p.codigo.split("-").pop()}</b> · {p.codigo} · ve {p.ven.toLocaleString("es-CO")} elemento(s)
              </li>
            ))}
          </ul>
        </div>
      )}
      {datos360?.aviso && <div className={m.visorNota}>{datos360.aviso}</div>}
      {elegir && api.carpeta && <ElegirModelos api={{ carpeta: api.carpeta }} cargados={abiertos} onElegir={(l) => void abrirModelos(l)} onClose={() => setElegir(false)} />}
    </div>
  );
}
