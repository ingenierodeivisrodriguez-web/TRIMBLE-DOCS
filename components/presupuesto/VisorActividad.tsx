"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { CameraMode, PointIcon } from "trimble-connect-workspace-api";
import { ICONOS } from "../inspeccion-360/iconos";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { modelosDe } from "../../lib/presupuesto/miniVisor";
import type { ElementoVinculado, ModeloBim, TareaBase } from "../../lib/presupuesto/types";
import { planLigar, planQuitar, type PlanQuitar } from "../../lib/presupuesto/ligarActividad";
import { readSelection } from "../../lib/propiedades/selection";
import { ConfirmDialog } from "./SimpleDialogs";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { COLOR_ACTIVIDAD, vistaActividad, type ColorActividad, type Estados360Response, type VistaActividad } from "../../lib/presupuesto/visorActividad";
import { conLimite, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import { abrirVisorIncrustado, ocultarBarras as ocultarBarrasDe } from "./visorConexion";
import m from "./modus.module.css";
import { fmt } from "../../lib/presupuesto/format";
import { message } from "./ui";
import ElegirModelos, { type ModeloElegido } from "./ElegirModelos";
import { visual4D, type Estado4D, type Visual4D } from "../../lib/presupuesto/simulacion4d";
import { unirVinculos, type ElementoPropio } from "../../lib/presupuesto/avance";
import { ESTILO_4D, MUESTRA_4D } from "./estilo4D";

/** Programación's 4D simulation in this viewer: the project's elements with dates, and each one's state on the player's day (by IFCGUID). */
export interface Simulacion4DProyecto {
  elementos: { ifcGuid: string; modelId: string }[];
  estados: Map<string, Estado4D>;
  pendiente: "oculto" | "transparente";
}

const AZUL_TRIMBLE = { r: 0, g: 99, b: 163, a: 255 };
const ORDEN: ColorActividad[] = ["ejecutado", "en_ejecucion", "no_iniciado", "sin_validar"];
/** The rest of the model in «Rayos X»: grey and see-through, for context. */
const GRIS = { r: 150, g: 156, b: 166, a: 38 };
/** At most this many of the budget's models open by themselves for an activity without elements. */
const MAX_MODELOS_SOLOS = 5;

/** «＋ Ligar» / «− Quitar» in the viewer: Programación writes the links (at once, or on «Guardar» for a new activity). */
export interface LigarEnVisor {
  /** Links these elements to the activity; returns what to tell the person. */
  onLigar: (anadir: { ifcGuid: string; modelId: string }[]) => Promise<string>;
  /** Takes these elements (linked by hand) off the activity; returns what to tell the person. */
  onQuitar: (guids: string[]) => Promise<string>;
  /** Why the buttons are off now (the AI draft is open…); null: on. */
  bloqueado?: string | null;
}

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
  simulacion4d = null,
  propiosPendientes,
  rayosXInicial = false,
  onSeleccionModelo,
  abrirModelosSiVacia = false,
  ligar,
}: {
  api: Pick<PresupuestoApi, "tokenTrimble" | "elementosDe" | "carpeta" | "elementosDeActividades" | "modelosBim">;
  projectId: string;
  /** null: no activity (only the 4D simulation). */
  tarea: Pick<TareaBase, "id" | "tipo" | "costo" | "asignaciones" | "ubicacion"> | null;
  /** "1.2 MAMPOSTERÍA PISO 01", for messages. */
  nombre: string;
  datos360: Estados360Response | null;
  /** How many model elements the activity has (for the tab's name). */
  onTotal?: (n: number) => void;
  /** The activity's view, its partidas' elements and those linked to it, for the photos tab and the synced card. */
  onVista?: (v: VistaActividad, elementos: ElementoVinculado[], propios: ElementoPropio[]) => void;
  /** The viewer once open (the assistant reads the model and paints its candidates in it). */
  onVisor?: (v: WorkspaceAPI.WorkspaceAPI["viewer"] | null) => void;
  /** Changes when elements were linked elsewhere: the activity's elements are read again. */
  recarga?: number;
  /** Paint every element of the activity in Trimble blue instead of by its 360° state. */
  colorUnico?: boolean;
  /** Start with the rest of the model hidden. */
  aisladoInicial?: boolean;
  /** While set, the viewer shows the whole project's 4D simulation instead of the activity. */
  simulacion4d?: Simulacion4DProyecto | null;
  /** Elements linked to the activity and not saved yet (they count before «Guardar»). */
  propiosPendientes?: readonly ElementoPropio[];
  /** Start with the rest of the model grey and see-through (the activity stands out). */
  rayosXInicial?: boolean;
  /** Elements picked by hand in the viewer: their IFCGUIDs (empty when none could be read) and how many were picked. */
  onSeleccionModelo?: (x: { guids: string[]; seleccionados: number }) => void;
  /** An activity without elements opens the budget's models by itself (to pick its elements in them). */
  abrirModelosSiVacia?: boolean;
  /** Shows «＋ Ligar» and «− Quitar» (who can edit the schedule). */
  ligar?: LigarEnVisor;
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
  /** Elements linked straight to the activity by IFCGUID, saved on the server. */
  const [propiosGuardados, setPropiosGuardados] = useState<ElementoPropio[] | null>(null);
  const [grupos, setGrupos] = useState<Map<ColorActividad, Map<string, number[]>>>(new Map());
  const [aislado, setAislado] = useState(aisladoInicial);
  const [rayosX, setRayosX] = useState(rayosXInicial);
  const [elegir, setElegir] = useState(false);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const alSeleccionarRef = useRef(onSeleccionModelo);
  alSeleccionarRef.current = onSeleccionModelo;
  const [seleccionados, setSeleccionados] = useState(0);
  const [ocupado, setOcupado] = useState(false);
  /** What «＋ Ligar» / «− Quitar» did: kept while the activity's elements are read again. */
  const [avisoLigar, setAvisoLigar] = useState("");
  const [confirmarQuitar, setConfirmarQuitar] = useState<PlanQuitar | null>(null);
  /** «Ligando»: what is picked in the viewer is for «＋ Ligar», so it doesn't move the Gantt to another activity. */
  const [ligando, setLigando] = useState(false);
  const ligandoRef = useRef(false);
  ligandoRef.current = ligando;
  /** The models with elements linked to partidas (read once, for an activity without elements). */
  const modelosPresupuesto = useRef<ModeloBim[] | null>(null);
  const modos = useRef({ aislado, rayosX, colorUnico });
  modos.current = { aislado, rayosX, colorUnico };

  const partidas = useMemo(() => {
    if (!tarea) return [];
    const a = tarea.asignaciones?.map((x) => x.partida) ?? (tarea.tipo === "partida" ? [tarea.id] : []);
    return [...new Set(a)];
  }, [tarea]);
  const propios = useMemo(
    () => (tarea && propiosGuardados ? unirVinculos(propiosGuardados.map((e) => ({ ...e, actividadId: tarea.id })), { [tarea.id]: propiosPendientes ?? [] }) : null),
    [tarea, propiosGuardados, propiosPendientes],
  );
  const vista = useMemo(
    () => (tarea && elementos && propios ? vistaActividad(tarea, elementos, datos360?.estados ?? [], datos360?.puntos ?? [], 50, propios) : null),
    [tarea, elementos, propios, datos360],
  );
  const modo4d = !!simulacion4d;
  const elementos4d = simulacion4d?.elementos ?? null;
  const sim4dRef = useRef(simulacion4d);
  sim4dRef.current = simulacion4d;
  /** The 4D elements found in the viewer (by IFCGUID), and how each one is painted now. */
  const ubic4d = useRef(new Map<string, { viewerModelId: string; runtimeId: number }>());
  const aplicado4d = useRef(new Map<string, Visual4D>());
  const [ubicados4d, setUbicados4d] = useState(0);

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

  // The elements linked straight to the activity (owner's rule, 22-12-2026: they count with its partidas').
  const tareaId = tarea?.id ?? null;
  useEffect(() => {
    setAvisoLigar("");
    setConfirmarQuitar(null);
    setLigando(false);
  }, [tareaId]);
  useEffect(() => {
    let vivo = true;
    setPropiosGuardados(null);
    if (!tareaId || !api.elementosDeActividades) {
      setPropiosGuardados([]);
      return;
    }
    api
      .elementosDeActividades({ actividadIds: [tareaId] })
      .then((l) => vivo && setPropiosGuardados(l.map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId }))))
      .catch((err) => {
        if (!vivo) return;
        setError(message(err));
        setPropiosGuardados([]);
      });
    return () => {
      vivo = false;
    };
  }, [api, tareaId, recarga]);

  useEffect(() => {
    if (vista) onTotal?.(vista.total);
    if (vista && elementos && propios) onVista?.(vista, elementos, propios);
  }, [vista, elementos, propios, onTotal, onVista]);

  async function ocultarBarras() {
    await ocultarBarrasDe(ws.current!);
  }

  /** When the embedded page loads: connect, hand over the session, open the project, hide Trimble's bars. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current || !api.tokenTrimble) return;
    conectando.current = true;
    try {
      ws.current = await abrirVisorIncrustado(el, projectId, api.tokenTrimble, (evento) => {
        if (evento === "viewer.onSelectionChanged") void alSeleccionar();
      });
      setListo(true);
      onVisor?.(ws.current.viewer);
    } catch (err) {
      setError(message(err));
      setEstado("");
    }
    conectando.current = false;
  }

  /** A click on the model: the IFCGUIDs of what is selected now, for whoever listens (the Gantt finds its activities). */
  async function alSeleccionar() {
    const v = ws.current?.viewer;
    if (!v) return;
    const sel = ((await v.getSelection().catch(() => [])) ?? []) as { modelId: string; objectRuntimeIds?: number[] }[];
    const seleccionados = sel.reduce((n, x) => n + (x.objectRuntimeIds?.length ?? 0), 0);
    setSeleccionados(seleccionados);
    if (!seleccionados || !alSeleccionarRef.current || ligandoRef.current) return;
    const guids = await mapa.current.guidsDe(v, sel).catch(() => [] as string[]);
    alSeleccionarRef.current?.({ guids, seleccionados });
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
        const abiertosAhora = abrirModelosSiVacia ? await abrirModelosDelPresupuesto(vigente) : [];
        if (!vigente()) return;
        if (!abiertosAhora.length) {
          setEstado(`La actividad no tiene elementos del modelo: ninguno ligado a ella ni de sus partidas en su ubicación.${api.carpeta ? " Para ver un modelo, ábralo con «📁 Modelos…»." : ""}`);
          return;
        }
        // Nothing of it yet: what is picked now is for it.
        if (ligar && !ligar.bloqueado) setLigando(true);
        const cuales = abiertosAhora.length === 1 ? `Está abierto «${abiertosAhora[0].nombre}», el modelo del presupuesto` : `Están abiertos los ${abiertosAhora.length} modelos del presupuesto`;
        const resto = (modelosPresupuesto.current?.length ?? 0) > abiertosAhora.length && api.carpeta ? " Los demás se abren con «📁 Modelos…»." : "";
        setEstado(
          `La actividad todavía no tiene elementos del modelo. ${cuales}` +
            (ligar ? ": selecciónelos en el visor y pulse «＋ Ligar»." : ".") +
            resto,
        );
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

  /** Opens the models the budget's partidas have elements in (the ones the budget's viewer uses), framed. */
  async function abrirModelosDelPresupuesto(vigente: () => boolean): Promise<ModeloBim[]> {
    const v = ws.current?.viewer;
    if (!v || !api.modelosBim) return [];
    if (!modelosPresupuesto.current) modelosPresupuesto.current = await api.modelosBim().catch(() => [] as ModeloBim[]);
    const lista = modelosPresupuesto.current.slice(0, MAX_MODELOS_SOLOS);
    if (!lista.length || !vigente()) return [];
    setEstado(lista.length === 1 ? `Abriendo «${lista[0].nombre}», el modelo del presupuesto...` : `Abriendo los ${lista.length} modelos del presupuesto...`);
    const ids = lista.map((x) => x.fileId);
    await conLimite(v.toggleModel(ids, true, true), 180_000, "El visor no abrió los modelos en 3 minutos.");
    setAbiertos((a) => new Set([...a, ...ids]));
    await ocultarBarras();
    return lista;
  }

  /** The activity's elements now (from its partidas and linked to it), by IFCGUID. */
  function deLaActividad(): Set<string> {
    const out = new Set<string>(vista ? ORDEN.flatMap((c) => vista.grupos[c].map((e) => e.ifcGuid)) : []);
    for (const e of propios ?? []) out.add(e.ifcGuid);
    return out;
  }

  /** «＋ Ligar»: what is selected in the viewer goes to the activity (only what it doesn't have yet). */
  async function ligarSeleccion() {
    const v = ws.current?.viewer;
    if (!v || !ligar) return;
    setOcupado(true);
    setAvisoLigar("");
    setError("");
    try {
      const sel = ((await v.getSelection().catch(() => [])) ?? []) as { modelId: string; objectRuntimeIds?: number[] }[];
      if (!sel.some((g) => g.objectRuntimeIds?.length)) {
        setAvisoLigar("Seleccione primero en el visor los elementos que quiere ligar a la actividad (clic; Ctrl + clic para varios).");
        return;
      }
      const r = await readSelection(v, sel, (hechos, total) => setAvisoLigar(`Leyendo la selección: ${hechos} de ${total}...`));
      const plan = planLigar(
        r.elements.map((e) => ({ guid: e.resolution.guid, modelId: e.fileId })),
        deLaActividad(),
      );
      const otros: string[] = [];
      if (plan.yaEstaban) otros.push(`${plan.yaEstaban} ya eran de la actividad y se dejaron como estaban.`);
      if (plan.sinGuid) otros.push(`${plan.sinGuid} no tienen IFCGUID y no se pueden ligar.`);
      if (!plan.anadir.length) {
        setAvisoLigar(otros.join(" ") || "No hay elementos nuevos que ligar.");
        return;
      }
      const texto = await ligar.onLigar(plan.anadir);
      setAvisoLigar([texto, ...otros].join(" "));
    } catch (err) {
      setAvisoLigar("");
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  /** «− Quitar»: asks before taking off the selected elements that were linked to the activity by hand. */
  async function prepararQuitar() {
    const v = ws.current?.viewer;
    if (!v || !ligar) return;
    setAvisoLigar("");
    setError("");
    const sel = ((await v.getSelection().catch(() => [])) ?? []) as { modelId: string; objectRuntimeIds?: number[] }[];
    if (!sel.some((g) => g.objectRuntimeIds?.length)) {
      setAvisoLigar("Seleccione primero en el visor los elementos que quiere quitar de la actividad.");
      return;
    }
    const guids = await mapa.current.guidsDe(v, sel).catch(() => [] as string[]);
    const plan = planQuitar(guids, (propios ?? []).map((e) => e.ifcGuid), deLaActividad());
    if (!plan.quitar.length) {
      const partes = ["Lo seleccionado no está ligado a mano a la actividad."];
      if (plan.dePartida) partes.push(`${plan.dePartida} llegan por sus partidas: se quitan en Presupuesto, en la partida.`);
      setAvisoLigar(partes.join(" "));
      return;
    }
    setConfirmarQuitar(plan);
  }

  async function quitar(plan: PlanQuitar) {
    if (!ligar) return;
    setConfirmarQuitar(null);
    setOcupado(true);
    try {
      const texto = await ligar.onQuitar(plan.quitar);
      setAvisoLigar(texto + (plan.dePartida ? ` ${plan.dePartida} llegan por sus partidas y se quedan.` : ""));
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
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
    if (listo && vista && !modo4d) void mostrar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, vista, modo4d]);

  // Repaint when «Aislar» or «Rayos X» change.
  useEffect(() => {
    if (listo && todosUbicados.size && !modo4d) void pintar(grupos, todosUbicados, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aislado, rayosX, colorUnico]);

  // The 4D simulation: load the project's models once, then repaint only what changes each day.
  useEffect(() => {
    if (!listo || !elementos4d) return;
    void cargar4D(elementos4d);
    return () => {
      // Leaving the simulation: the model goes back to its colours (the activity paints itself again).
      seq.current++;
      ubic4d.current = new Map();
      aplicado4d.current = new Map();
      setUbicados4d(0);
      void ws.current?.viewer.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, elementos4d]);
  useEffect(() => {
    void pintar4D();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulacion4d?.estados, simulacion4d?.pendiente]);

  async function cargar4D(lista: { ifcGuid: string; modelId: string }[]) {
    const v = ws.current?.viewer;
    if (!v) return;
    const id = ++seq.current;
    const vigente = () => id === seq.current;
    setError("");
    setGrupos(new Map());
    ubic4d.current = new Map();
    aplicado4d.current = new Map();
    setUbicados4d(0);
    try {
      await v.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => undefined);
      if (iconos.current.length) await v.removeIcon(iconos.current).catch(() => undefined);
      iconos.current = [];
      if (!lista.length) {
        setEstado("Simulación 4D: ningún elemento del modelo pertenece todavía a una actividad con fechas.");
        return;
      }
      setEstado("Cargando los modelos del proyecto...");
      await conLimite(v.toggleModel(modelosDe(lista), true, false), 180_000, "El visor no cargó los modelos en 3 minutos.");
      setAbiertos((a) => new Set([...a, ...modelosDe(lista)]));
      await ocultarBarras();
      if (!vigente()) return;
      const ub = await mapa.current.ubicar(v, lista, (t) => vigente() && setEstado(t));
      if (!vigente()) return;
      const m = new Map<string, { viewerModelId: string; runtimeId: number }>();
      for (const e of lista) {
        const u = ub.ubicacion.get(e.ifcGuid);
        if (u) m.set(e.ifcGuid, { viewerModelId: u.viewerModelId, runtimeId: u.runtimeId });
      }
      // The rest of the models in light grey, for context; then each element by its state.
      await v.setObjectState(undefined, ESTILO_4D.sinProgramar).catch(() => undefined);
      if (!vigente()) return;
      ubic4d.current = m;
      setUbicados4d(m.size);
      await pintar4D();
      if (m.size) await v.setCamera(selector(porModelo4D()), { animationTime: 400 }).catch(() => undefined);
      const faltan = ub.noEncontrados + ub.sinModelo;
      setEstado(
        `Simulación 4D: ${ub.encontrados.toLocaleString("es-CO")} de ${lista.length.toLocaleString("es-CO")} elementos con fechas en el visor.` +
          (faltan ? ` ${faltan.toLocaleString("es-CO")} no están en los modelos de esta versión.` : ""),
      );
    } catch (err) {
      if (!vigente()) return;
      setError(message(err));
      setEstado("");
    }
  }

  function porModelo4D(): Map<string, number[]> {
    const pm = new Map<string, number[]>();
    for (const u of ubic4d.current.values()) {
      const l = pm.get(u.viewerModelId);
      if (l) l.push(u.runtimeId);
      else pm.set(u.viewerModelId, [u.runtimeId]);
    }
    return pm;
  }

  // One repaint at a time; a day that arrives meanwhile is painted right after (the latest wins).
  const pintando4d = useRef(false);
  const otraVez4d = useRef(false);
  async function pintar4D() {
    if (pintando4d.current) {
      otraVez4d.current = true;
      return;
    }
    pintando4d.current = true;
    try {
      do {
        otraVez4d.current = false;
        const v = ws.current?.viewer;
        const sim = sim4dRef.current;
        if (!v || !sim || !ubic4d.current.size) break;
        const cambios = new Map<Visual4D, Map<string, number[]>>();
        for (const [guid, u] of ubic4d.current) {
          const vis = visual4D(sim.estados.get(guid), sim.pendiente);
          if (aplicado4d.current.get(guid) === vis) continue;
          aplicado4d.current.set(guid, vis);
          const pm = cambios.get(vis) ?? new Map<string, number[]>();
          const l = pm.get(u.viewerModelId);
          if (l) l.push(u.runtimeId);
          else pm.set(u.viewerModelId, [u.runtimeId]);
          cambios.set(vis, pm);
        }
        for (const [vis, pm] of cambios) await v.setObjectState(selector(pm), ESTILO_4D[vis]).catch(() => undefined);
      } while (otraVez4d.current);
    } finally {
      pintando4d.current = false;
    }
  }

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
      // The activity's (or the simulation's) elements may be in the new models: find and paint them again.
      if (modo4d && elementos4d && elementos4d.length > ubicados4d) void cargar4D(elementos4d);
      else if (!modo4d && vista && vista.total > todosUbicados.size) void mostrar();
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
    const pm = modo4d ? porModelo4D() : todosUbicados;
    if (pm.size) await ws.current?.viewer.setCamera(selector(pm), { animationTime: 400 }).catch(() => undefined);
  }

  if (!api.tokenTrimble) return <div className={m.inspNota}>El visor 3D solo se abre dentro de Trimble Connect.</div>;

  const hay = modo4d ? ubicados4d > 0 : todosUbicados.size > 0;
  return (
    <div className={m.visorCaja}>
      {simulacion4d && simulacion4d.elementos.length > 0 && (
        <div className={m.visorResumen} data-resumen>
          <b>Simulación 4D del proyecto</b> · {simulacion4d.elementos.length.toLocaleString("es-CO")} elementos IFC con fechas en la programación
        </div>
      )}
      {vista && !modo4d && (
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
        <button type="button" className={m.visorBtn} disabled={!listo || !hay} onClick={() => void encuadrar()} title={modo4d ? "Acercar la vista a los elementos de la simulación" : "Acercar la vista a los elementos de la actividad"}>
          ⛶ Encuadrar
        </button>
        <button type="button" className={aislado ? m.visorBtnActivo : m.visorBtn} aria-pressed={aislado} disabled={!listo || !hay || modo4d} onClick={() => setAislado((x) => !x)} title={aislado ? "Volver a mostrar todo el modelo" : "Ocultar todo lo que no es de la actividad"}>
          ◧ Aislar
        </button>
        <button type="button" className={rayosX ? m.visorBtnActivo : m.visorBtn} aria-pressed={rayosX} disabled={!listo || !hay || modo4d} onClick={() => setRayosX((x) => !x)} title={rayosX ? "Volver a los colores del modelo" : "El resto del modelo en gris transparente, para ver la actividad a través"}>
          ◌ Rayos X
        </button>
        {ligar && tarea && !modo4d && (
          <>
            <button
              type="button"
              className={m.visorBtn}
              disabled={!listo || ocupado || !!ligar.bloqueado}
              onClick={() => {
                // Nothing picked yet: from now on the viewer's picks are for this activity.
                if (!seleccionados) setLigando(true);
                else void ligarSeleccion();
              }}
              title={
                ligar.bloqueado ??
                (seleccionados
                  ? "Ligar a la actividad los elementos seleccionados en el visor (por su IFCGUID)"
                  : "Elegir en el visor los elementos de la actividad: mientras tanto el Gantt no salta a otras actividades")
              }
            >
              ＋ Ligar{seleccionados > 0 ? ` (${seleccionados.toLocaleString("es-CO")})` : ""}
            </button>
            <button
              type="button"
              className={m.visorBtn}
              disabled={!listo || ocupado || !!ligar.bloqueado || !(propios ?? []).length}
              onClick={() => void prepararQuitar()}
              title={ligar.bloqueado ?? "Quitar de la actividad los elementos seleccionados que se ligaron a mano"}
            >
              − Quitar
            </button>
          </>
        )}
      </div>
      {estado && <div className={m.visorEstado}>{estado}</div>}
      {nota && <div className={m.visorNota}>{nota}</div>}
      {ligar && ligando && !modo4d && (
        <div className={m.visorNota} role="status">
          Ligando a <b>{nombre}</b>: seleccione en el visor sus elementos (clic; Ctrl + clic para varios) y pulse «＋ Ligar». Mientras tanto, lo que seleccione no cambia la actividad del Gantt.{" "}
          <button type="button" className={m.visorBtn} onClick={() => setLigando(false)} title="Volver a que un clic en el modelo busque su actividad en el Gantt">
            Terminar
          </button>
        </div>
      )}
      {avisoLigar && (
        <div className={m.visorNota} role="status">
          {avisoLigar}
        </div>
      )}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {simulacion4d && simulacion4d.elementos.length > 0 && (
        <ul className={m.visorLeyenda} aria-label="Colores de la simulación 4D">
          <li title="Lo que la línea de tiempo ya pasó: con los colores del modelo">
            <i style={{ background: MUESTRA_4D.hecho, border: "1px solid #8a94a6" }} />
            Construido
          </li>
          <li title="La línea de tiempo está sobre la barra de su actividad">
            <i style={{ background: MUESTRA_4D.curso }} />
            En ejecución
          </li>
          <li title="Todavía no le llega la línea de tiempo">
            <i style={{ background: MUESTRA_4D.pendiente }} />
            Por construir ({simulacion4d.pendiente === "oculto" ? "oculto" : "transparente"})
          </li>
          <li title="Elementos sin actividad con fechas en la programación">
            <i style={{ background: MUESTRA_4D.sinProgramar }} />
            Sin actividad
          </li>
        </ul>
      )}
      {!modo4d && vista && vista.total > 0 && colorUnico && (
        <ul className={m.visorLeyenda} aria-label="Colores del modelo">
          <li title="Todos los elementos de las partidas del paquete, en su ubicación">
            <i className={m.col_paquete} />
            Elementos del paquete: <b>{vista.total.toLocaleString("es-CO")}</b>
          </li>
        </ul>
      )}
      {!modo4d && vista && vista.total > 0 && !colorUnico && (
        <ul className={m.visorLeyenda} aria-label="Colores del modelo">
          {ORDEN.map((c) => (
            <li key={c} title={COLOR_ACTIVIDAD[c].ayuda}>
              <i className={m[`col_${c}`]} />
              {COLOR_ACTIVIDAD[c].texto}: <b>{vista.grupos[c].length.toLocaleString("es-CO")}</b>
            </li>
          ))}
        </ul>
      )}
      {!modo4d && vista && vista.puntos.length > 0 && (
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
      {!modo4d && datos360?.aviso && <div className={m.visorNota}>{datos360.aviso}</div>}
      {confirmarQuitar && (
        <ConfirmDialog title="Quitar elementos de la actividad" confirmLabel="Quitar" danger onConfirm={() => void quitar(confirmarQuitar)} onClose={() => setConfirmarQuitar(null)}>
          ¿Quitar {confirmarQuitar.quitar.length.toLocaleString("es-CO")} elemento(s) de <b>{nombre}</b>? Dejan de contar en su avance, su semáforo y la simulación 4D.
          {confirmarQuitar.dePartida > 0 && ` ${confirmarQuitar.dePartida} llegan por sus partidas y se quedan.`}
          {confirmarQuitar.ajenos > 0 && ` ${confirmarQuitar.ajenos} no son de la actividad y no se tocan.`}
        </ConfirmDialog>
      )}
      {elegir && api.carpeta && <ElegirModelos api={{ carpeta: api.carpeta }} cargados={abiertos} onElegir={(l) => void abrirModelos(l)} onClose={() => setElegir(false)} />}
    </div>
  );
}
