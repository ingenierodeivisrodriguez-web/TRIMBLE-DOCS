"use client";

import { useEffect, useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { CameraMode } from "trimble-connect-workspace-api";
import { buildDataset, type ModelDataset, type ObjectRecord, type RawObject } from "../../lib/graficos/modelData";
import { readSelection } from "../../lib/propiedades/selection";
import { medir } from "../../lib/presupuesto/actividadElementos";
import { camposMedibles, etiquetaCampo, sugerirCampo, type CampoMedible } from "../../lib/presupuesto/medicion";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { columnasMemoria, memoriaDe } from "../../lib/presupuesto/memoria";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { cambiosDeDatos, datosPorGuardar, estadosDeElementos, modelosDe, planDesvincular, planMedir, planVincular, revisarPartida, sinCantidad, type PlanDesvincular, type RevisionPartida } from "../../lib/presupuesto/miniVisor";
import { fmt } from "../../lib/presupuesto/format";
import { fichaDeElemento, type FichaElemento } from "../../lib/presupuesto/propiedadesElemento";
import { estadoVersiones, type RevisionModelo } from "../../lib/presupuesto/versionModelo";
import { CONTEO, FORMULA, type ColumnaMemoria, type ElementoVinculado, type Medicion, type Memoria } from "../../lib/presupuesto/types";
import { MapaGuids, selector, type Ubicados } from "../../lib/presupuesto/viewerMap";
import { conLimite, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import { abrirVisorIncrustado, ocultarBarras as ocultarBarrasDe } from "./visorConexion";
import m from "./modus.module.css";
import { ConfirmDialog } from "./SimpleDialogs";
import { baseInput, message } from "./ui";

/** Trimble blue for the partida's elements. */
const AZUL = { r: 0, g: 99, b: 163, a: 255 };
/** «Resaltar en modelo»: the picked elements in orange... */
const NARANJA = { r: 234, g: 118, b: 0, a: 255 };
/** ...and the rest of the model in «Rayos X», grey and see-through (the same grey as Programación's panel). */
const GRIS = { r: 150, g: 156, b: 166, a: 38 };

type Sel = { modelId: string; objectRuntimeIds?: number[] }[];

/** Above this many elements the quantity isn't re-measured on every click (it would be slow). */
const MAX_COMPARAR = 3000;

/** "Which property measures this partida?", asked before measuring elements. */
interface Pregunta {
  titulo: string;
  texto: string;
  opciones: { key: string; label: string }[];
  elegido: string;
  /** Runs with the chosen key ("" = only link, no quantity). */
  continuar: (campo: string) => Promise<void>;
}

// The browser test pages replace the viewer through this (it lives with the shared connection).
export { visorDePrueba } from "./visorConexion";

/**
 * Trimble's 3D viewer inside the budget's side panel (redesign, phase 3): it
 * loads the models of the chosen partida, paints its elements blue and frames
 * them, and links or unlinks what is selected in it.
 */
export default function MiniVisor({
  api,
  projectId,
  itemId,
  nombre,
  unidad,
  manual,
  canEdit,
  onCambio,
  canal,
}: {
  api: Pick<PresupuestoApi, "tokenTrimble" | "elementosDe" | "guardarElementos" | "guardarMedicion" | "getResumen" | "getEstado" | "revisionModelos">;
  projectId: string;
  itemId: string;
  /** "4.1 SUMINISTRO DE CONCRETO", for messages. */
  nombre: string;
  /** The partida's unit, to suggest how its elements are measured (M3 -> volume…). */
  unidad: string;
  /** The partida's quantity is typed (its elements don't set it until it is switched to the model's). */
  manual: boolean;
  canEdit: boolean;
  /** The partida's elements changed: the table's quantities are read again. */
  onCambio: () => void;
  /** Two-way selection with the memoria de cantidades open in the table. */
  canal?: CanalVisor;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const ws = useRef<WorkspaceAPI.WorkspaceAPI | null>(null);
  const conectando = useRef(false);
  const mapa = useRef(new MapaGuids());
  const seq = useRef(0);
  const [listo, setListo] = useState(false);
  const [estado, setEstado] = useState("Abriendo el visor de Trimble...");
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [vinculados, setVinculados] = useState<ElementoVinculado[]>([]);
  const [ubicados, setUbicados] = useState<Map<string, number[]>>(new Map());
  const [aislado, setAislado] = useState(false);
  const [resaltado, setResaltado] = useState(false);
  const [seleccionados, setSeleccionados] = useState(0);
  const [confirmar, setConfirmar] = useState<PlanDesvincular | null>(null);
  const [pregunta, setPregunta] = useState<Pregunta | null>(null);
  const [revision, setRevision] = useState<(RevisionPartida & { unidad: string }) | null>(null);
  const [quitarFaltan, setQuitarFaltan] = useState(false);
  // Linked elements whose memoria lacks data the loaded model has (level, IFC class, material...).
  const [datosFaltan, setDatosFaltan] = useState<ReturnType<typeof datosPorGuardar>>([]);
  const [motivo, setMotivo] = useState("");
  const revisiones = useRef(new Map<string, RevisionModelo[]>());
  // Where each of the partida's elements is in the viewer, both ways (for the memoria's selection).
  const ubicacionRef = useRef<Ubicados["ubicacion"]>(new Map());
  const guidDe = useRef(new Map<string, string>());
  const itemIdRef = useRef(itemId);
  itemIdRef.current = itemId;
  const aisladoRef = useRef(aislado);
  aisladoRef.current = aislado;
  const resaltadoRef = useRef(resaltado);
  resaltadoRef.current = resaltado;
  // The viewer's events run an early render's functions: what they repaint is read from refs.
  const ubicadosRef = useRef(ubicados);
  ubicadosRef.current = ubicados;

  async function ocultarBarras() {
    await ocultarBarrasDe(ws.current!);
  }

  async function contarSeleccion() {
    const sel = ((await ws.current?.viewer.getSelection().catch(() => [])) ?? []) as Sel;
    setSeleccionados(sel.reduce((s, g) => s + (g.objectRuntimeIds?.length ?? 0), 0));
    if (resaltadoRef.current) void pintar(ubicadosRef.current, false);
    canal?.avisarSeleccion();
    if (!canal || !guidDe.current.size) return;
    const guids: string[] = [];
    for (const g of sel) for (const rt of g.objectRuntimeIds ?? []) {
      const guid = guidDe.current.get(`${g.modelId}|${rt}`);
      if (guid) guids.push(guid);
    }
    canal.desdeVisor(itemIdRef.current, guids);
  }

  /** Selects these elements of the partida in the viewer and frames them (asked by the memoria). */
  async function seleccionarGuids(guids: string[]) {
    const v = ws.current?.viewer;
    if (!v) return;
    const porModelo = new Map<string, number[]>();
    for (const g of guids) {
      const u = ubicacionRef.current.get(g);
      if (!u) continue;
      porModelo.set(u.viewerModelId, [...(porModelo.get(u.viewerModelId) ?? []), u.runtimeId]);
    }
    const s = selector(porModelo);
    await v.setSelection(s, "set").catch(() => undefined);
    if (porModelo.size) await v.setCamera(s, { animationTime: 400 }).catch(() => undefined);
  }

  /** The properties of the first element picked in the viewer (read-only: nothing is written to Trimble). */
  async function propiedadesSeleccion(): Promise<FichaElemento | null> {
    const v = ws.current?.viewer;
    if (!v) return null;
    const sel = ((await v.getSelection()) ?? []) as Sel;
    const g = sel.find((x) => x.objectRuntimeIds?.length);
    if (!g) return null;
    const rt = g.objectRuntimeIds![0];
    const r = await readSelection(v, [{ modelId: g.modelId, objectRuntimeIds: [rt] }], undefined, { keepProperties: true });
    const e = r.elements[0];
    if (!e?.properties) throw new Error("El visor no entregó las propiedades del elemento.");
    return fichaDeElemento(e.properties, e.modelName, e.resolution.guid ?? guidDe.current.get(`${g.modelId}|${rt}`) ?? null);
  }

  useEffect(() => () => canal?.registrar(null), [canal]);

  /** When the embedded page loads: connect, hand over the session, open the project, hide Trimble's bars. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current || !api.tokenTrimble) return;
    conectando.current = true;
    try {
      ws.current = await abrirVisorIncrustado(el, projectId, api.tokenTrimble, (evento) => {
        if (evento === "viewer.onSelectionChanged") void contarSeleccion();
      });
      setListo(true);
    } catch (err) {
      setError(message(err));
      setEstado("");
    } finally {
      conectando.current = false;
    }
  }

  /** Loads the partida's models, paints its elements blue and frames them. */
  async function mostrarPartida() {
    const v = ws.current?.viewer;
    if (!v) return;
    const id = ++seq.current;
    const vigente = () => id === seq.current;
    setError("");
    setUbicados(new Map());
    setRevision(null);
    setDatosFaltan([]);
    canal?.registrar(null);
    ubicacionRef.current = new Map();
    guidDe.current = new Map();
    try {
      setEstado("Buscando los elementos de la partida...");
      const vinc = await api.elementosDe({ itemIds: [itemId] });
      if (!vigente()) return;
      setVinculados(vinc);
      await v.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => undefined);
      if (!vinc.length) {
        setEstado(canEdit ? "La partida no tiene elementos del modelo. Seleccione elementos en el visor y pulse «Vincular»." : "La partida no tiene elementos del modelo.");
        return;
      }
      setEstado("Cargando los modelos...");
      await conLimite(v.toggleModel(modelosDe(vinc), true, false), 180_000, "El visor no cargó los modelos en 3 minutos.");
      await ocultarBarras();
      if (!vigente()) return;
      const ub = await mapa.current.ubicar(v, vinc, (t) => vigente() && setEstado(t));
      if (!vigente()) return;
      setUbicados(ub.porModelo);
      ubicacionRef.current = ub.ubicacion;
      guidDe.current = new Map([...ub.ubicacion].map(([g, u]) => [`${u.viewerModelId}|${u.runtimeId}`, g]));
      await pintar(ub.porModelo, true);
      canal?.registrar({ itemId, seleccionar: seleccionarGuids, propiedades: propiedadesSeleccion });
      const faltan = ub.noEncontrados + ub.sinModelo;
      setEstado(
        `${ub.encontrados.toLocaleString("es-CO")} de ${vinc.length.toLocaleString("es-CO")} elementos en azul.` +
          (faltan ? ` ${faltan.toLocaleString("es-CO")} no están en los modelos de esta versión.` : "")
      );
      await revisar(vinc, ub, vigente);
    } catch (err) {
      if (!vigente()) return;
      setError(message(err));
      setEstado("");
    }
  }

  /**
   * Blue for the partida's elements; with «Aislar», the rest hidden; with «Resaltar en
   * modelo», the rest grey and see-through and the elements picked in the viewer orange.
   * Only refs and the viewer here: the viewer's selection event calls it too.
   */
  async function pintar(porModelo: Map<string, number[]>, encuadrar: boolean) {
    const v = ws.current?.viewer;
    if (!v || !porModelo.size) return;
    const s = selector(porModelo);
    if (aisladoRef.current) {
      await v.setObjectState(undefined, { visible: false }).catch(() => undefined);
      await v.setObjectState(s, { visible: true }).catch(() => undefined);
    }
    if (resaltadoRef.current) await v.setObjectState(undefined, { color: GRIS }).catch(() => undefined);
    await v.setObjectState(s, { color: AZUL }).catch(() => undefined);
    if (resaltadoRef.current) {
      // Shown even when «Aislar» hides what isn't the partida's.
      const elegidos = await elegidosEnVisor();
      if (elegidos.size) await v.setObjectState(selector(elegidos), { color: NARANJA, visible: true }).catch(() => undefined);
    }
    if (encuadrar) await v.setCamera(s, { animationTime: 400 }).catch(() => undefined);
  }

  /** The elements picked in the viewer, by model. */
  async function elegidosEnVisor(): Promise<Map<string, number[]>> {
    const sel = ((await ws.current?.viewer.getSelection().catch(() => [])) ?? []) as Sel;
    const out = new Map<string, number[]>();
    for (const g of sel) if (g.objectRuntimeIds?.length) out.set(g.modelId, [...(out.get(g.modelId) ?? []), ...g.objectRuntimeIds]);
    return out;
  }

  useEffect(() => {
    setNota("");
    if (listo) void mostrarPartida();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, itemId]);

  async function orbitar() {
    await ws.current?.viewer.setCameraMode("rotate" as CameraMode).catch(() => undefined);
    setNota("Arrastre con el mouse sobre el modelo para girarlo; la rueda acerca y aleja.");
  }

  async function encuadrar() {
    if (ubicados.size) await ws.current?.viewer.setCamera(selector(ubicados), { animationTime: 400 }).catch(() => undefined);
  }

  async function alternarAislar() {
    const v = ws.current?.viewer;
    if (!v) return;
    const nuevo = !aislado;
    setAislado(nuevo);
    aisladoRef.current = nuevo;
    if (nuevo) await pintar(ubicados, false);
    else await v.setObjectState(undefined, { visible: "reset" }).catch(() => undefined);
  }

  /** «Resaltar en modelo»: the picked element orange and framed, the rest of the model in «Rayos X». */
  async function alternarResaltar() {
    const v = ws.current?.viewer;
    if (!v) return;
    const nuevo = !resaltado;
    setResaltado(nuevo);
    resaltadoRef.current = nuevo;
    if (!nuevo) {
      await v.setObjectState(undefined, { color: "reset" }).catch(() => undefined);
      return pintar(ubicados, false);
    }
    await pintar(ubicados, false);
    const elegidos = await elegidosEnVisor();
    if (elegidos.size) await v.setCamera(selector(elegidos), { animationTime: 400 }).catch(() => undefined);
    else setNota("Elija un elemento en la memoria de cantidades o en el visor: se verá en naranja, con el resto del modelo en gris transparente.");
  }

  /** The viewer's selection, each element with its IFCGUID (and its properties when they're needed to measure). */
  async function leerSeleccion(conPropiedades: boolean) {
    const v = ws.current!.viewer;
    const sel = ((await v.getSelection().catch(() => [])) ?? []) as Sel;
    if (!sel.some((g) => g.objectRuntimeIds?.length)) return null;
    return readSelection(v, sel, (hechos, total) => setEstado(`Leyendo la selección: ${hechos} de ${total}...`), { keepProperties: conPropiedades });
  }

  /** The partida's way of measuring, as saved (null when it has none). */
  async function medicionActual(): Promise<Medicion | null> {
    const resumen = await api.getResumen();
    return resumen.mediciones.find((x) => x.itemId === itemId) ?? null;
  }

  /** The choices to measure with: count, the elements' numeric properties and, if the partida uses one, its formula. */
  function opcionesDe(campos: CampoMedible[], actual: Medicion | null, conSoloAsociar: boolean) {
    const out: { key: string; label: string }[] = [];
    if (conSoloAsociar) out.push({ key: "", label: "Solo vincular (metrado escrito a mano)" });
    out.push({ key: CONTEO, label: "Conteo de elementos" });
    if (actual?.campo === FORMULA && actual.formula) out.push({ key: FORMULA, label: actual.campoLabel });
    for (const c of campos) out.push({ key: c.key, label: etiquetaCampo(c.key, campos) });
    return out;
  }

  async function guardarMedicion(campo: string, campos: CampoMedible[], actual: Medicion | null) {
    if (actual && actual.campo === campo) return;
    const unidadCampo = campo === CONTEO ? "und" : campos.find((c) => c.key === campo)?.unit ?? unidad;
    await api.guardarMedicion({ itemId, campo, campoLabel: etiquetaCampo(campo, campos, actual?.campoLabel), unidad: unidadCampo, formula: campo === FORMULA ? actual?.formula ?? null : null });
  }

  /** "suman 1.25 m³", for the notes. */
  function suman(total: number, campo: string, campos: CampoMedible[]) {
    const u = campo === CONTEO ? "und" : campos.find((c) => c.key === campo)?.unit ?? unidad;
    return `suman ${total.toLocaleString("es-CO", { maximumFractionDigits: 4 })} ${u}`.trim();
  }

  function avisoManual() {
    return manual ? " La partida tiene el metrado escrito a mano: pulse «Usar el metrado del modelo», aquí abajo, para que salga de sus elementos." : "";
  }

  async function vincular() {
    if (!ws.current) return;
    setOcupado(true);
    setNota("");
    setError("");
    try {
      const r = await leerSeleccion(true);
      setEstado("");
      if (!r) return setNota("Seleccione primero en el visor los elementos que quiere vincular a la partida.");
      const plan = planVincular(
        r.elements.map((e) => e.resolution.guid),
        vinculados
      );
      const otros: string[] = [];
      if (plan.yaEstaban) otros.push(`${plan.yaEstaban} ya estaban vinculados y se dejaron como estaban.`);
      if (plan.sinGuid) otros.push(`${plan.sinGuid} no tienen IFCGUID y no se pueden vincular.`);
      if (!plan.anadir.length) return setNota(otros.join(" ") || "No hay elementos nuevos que vincular.");
      const [actual, estadoApp] = await Promise.all([medicionActual(), api.getEstado()]);
      const cols = columnasMemoria(estadoApp.config.memoriaColumnas);
      const quiero = new Set(plan.anadir);
      const porModelo = new Map<string, { nombre: string; raws: RawObject[]; guids: string[] }>();
      const modeloDe = new Map<string, string>();
      for (const e of r.elements) {
        const g = e.resolution.guid;
        if (!g || !quiero.has(g) || modeloDe.has(g)) continue;
        modeloDe.set(g, e.fileId);
        const x = porModelo.get(e.fileId) ?? { nombre: e.modelName, raws: [], guids: [] };
        if (e.properties) {
          x.raws.push(e.properties);
          x.guids.push(g);
        }
        porModelo.set(e.fileId, x);
      }
      const registros = new Map<string, ObjectRecord>();
      const datasetDe = new Map<string, ModelDataset>();
      const datasets: ModelDataset[] = [];
      for (const [fileId, x] of porModelo) {
        const ds = buildDataset(fileId, x.nombre, x.raws);
        datasets.push(ds);
        ds.records.forEach((rec, i) => {
          registros.set(x.guids[i], rec);
          datasetDe.set(x.guids[i], ds);
        });
      }
      const campos = camposMedibles(datasets);

      // Links the new elements, each measured with the chosen property ("" = no quantity).
      const guardar = async (campo: string) => {
        const formula = campo === FORMULA ? actual?.formula ?? null : null;
        const upsert = plan.anadir.map((g) => {
          const ds = datasetDe.get(g);
          return {
            ifcGuid: g,
            modelId: modeloDe.get(g)!,
            cantidad: campo ? medir(registros.get(g), campo, formula) : null,
            memoria: ds ? memoriaDe(ds, registros.get(g), cols) : null,
          };
        });
        await api.guardarElementos(itemId, upsert, []);
        if (campo) await guardarMedicion(campo, campos, actual);
        const partes = [`Se vincularon ${upsert.length} elemento(s) a ${nombre}`];
        if (campo) {
          const sin = upsert.filter((u) => u.cantidad === null).length;
          partes[0] += `, medidos con «${etiquetaCampo(campo, campos, actual?.campoLabel)}»: ${suman(upsert.reduce((t, u) => t + (u.cantidad ?? 0), 0), campo, campos)}.`;
          if (sin) partes.push(`${sin} no tienen ese dato: cuentan 0.`);
        } else partes[0] += " sin cantidad: el metrado se sigue escribiendo a mano.";
        setNota(partes.concat(otros).join(" ") + (campo ? avisoManual() : ""));
        onCambio();
        await mostrarPartida();
      };

      if (actual?.campo) return await guardar(actual.campo);
      // The partida doesn't say how it is measured yet: ask, suggesting by its unit.
      const sugerido = sugerirCampo(unidad, campos) ?? "";
      setPregunta({
        titulo: "¿Con qué se mide esta partida?",
        texto: `${nombre} (${unidad || "sin unidad"}) todavía no dice con qué propiedad del modelo se mide. Elíjala para que los ${plan.anadir.length} elemento(s) entren con su cantidad y el metrado salga de ellos.`,
        opciones: opcionesDe(campos, actual, true),
        elegido: sugerido,
        continuar: guardar,
      });
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  /** Measures again every linked element that is in the loaded models, with the property chosen. */
  /** The properties of the located elements, as records by IFCGUID (to measure them). */
  async function leerRegistros(porUbicar: Map<string, number[]>, onProgress: (hechos: number, total: number) => void) {
    const v = ws.current!.viewer;
    const sel = [...porUbicar].map(([modelId, objectRuntimeIds]) => ({ modelId, objectRuntimeIds }));
    const r = await readSelection(v, sel, onProgress, { keepProperties: true });
    const porModelo = new Map<string, { nombre: string; raws: RawObject[]; guids: string[] }>();
    for (const e of r.elements) {
      const g = e.resolution.guid;
      if (!g || !e.properties) continue;
      const x = porModelo.get(e.fileId) ?? { nombre: e.modelName, raws: [], guids: [] };
      x.raws.push(e.properties);
      x.guids.push(g);
      porModelo.set(e.fileId, x);
    }
    const registros = new Map<string, ObjectRecord>();
    const datasetDe = new Map<string, ModelDataset>();
    const datasets: ModelDataset[] = [];
    for (const [fileId, x] of porModelo) {
      const ds = buildDataset(fileId, x.nombre, x.raws);
      datasets.push(ds);
      ds.records.forEach((rec, i) => {
        registros.set(x.guids[i], rec);
        datasetDe.set(x.guids[i], ds);
      });
    }
    return { registros, datasets, datasetDe };
  }

  /** The memoria's model data as the loaded version gives it, by IFCGUID. */
  async function memoriasActuales(registros: Map<string, ObjectRecord>, datasetDe: Map<string, ModelDataset>) {
    const cols = columnasMemoria((await api.getEstado()).config.memoriaColumnas);
    const out = new Map<string, Memoria | null>();
    for (const [g, rec] of registros) {
      const ds = datasetDe.get(g);
      if (ds) out.set(g, memoriaDe(ds, rec, cols));
    }
    return { cols, out };
  }

  /**
   * The partida against the model version just loaded: a newer version than the
   * one reviewed, linked elements that are gone, a quantity that changes. Only
   * shown (advisory): nothing is saved until a person acts.
   */
  async function revisar(vinc: ElementoVinculado[], ub: Ubicados, vigente: () => boolean) {
    const v = ws.current?.viewer;
    if (!v) return;
    try {
      const specs = ((await v.getModels("loaded").catch(() => [])) ?? []) as { id: string; name?: string; versionId?: string }[];
      const ids = modelosDe(vinc);
      const modelos = ids.flatMap((id) => {
        const s = specs.find((x) => x.id === id || x.versionId === id);
        return s ? [{ fileId: id, versionId: s.versionId ?? "", nombre: s.name || id }] : [];
      });
      const cargados = new Set(modelos.map((x) => x.fileId));
      let nuevas: string[] = [];
      if (api.revisionModelos && modelos.length) {
        const clave = ids.join(",");
        let revs = revisiones.current.get(clave);
        if (!revs) {
          revs = (await api.revisionModelos(ids).catch(() => null))?.revisiones;
          if (revs) revisiones.current.set(clave, revs);
        }
        if (revs) nuevas = estadoVersiones(modelos, revs).filter((e) => e.cambio === "nueva").map((e) => e.nombre);
      }
      const med = await medicionActual();
      let medidos: Map<string, number | null> | null = null;
      let datos: ReturnType<typeof cambiosDeDatos> = [];
      let memorias: Map<string, Memoria | null> | null = null;
      let columnas: ColumnaMemoria[] = [];
      if (ub.encontrados > 0 && ub.encontrados <= MAX_COMPARAR) {
        const { registros, datasetDe } = await leerRegistros(ub.porModelo, () => undefined);
        const { cols, out } = await memoriasActuales(registros, datasetDe);
        memorias = out;
        columnas = cols;
        datos = cambiosDeDatos(vinc, out, cols);
        if (vigente()) setDatosFaltan(canEdit ? datosPorGuardar(vinc, out, cols) : []);
        if (med?.campo && (med.campo !== FORMULA || med.formula)) {
          medidos = new Map();
          for (const [g, rec] of registros) medidos.set(g, medir(rec, med.campo, med.campo === FORMULA ? med.formula ?? null : null));
        }
      }
      if (!vigente()) return;
      const encontrados = new Set(ub.ubicacion.keys());
      const r = revisarPartida(vinc, cargados, encontrados, medidos, nuevas, datos);
      const unidadMed = med?.campo === CONTEO ? "und" : med?.unidad || unidad;
      setRevision({ ...r, unidad: unidadMed });
      canal?.publicarEstados(
        itemId,
        estadosDeElementos(vinc, cargados, encontrados, medidos, memorias, columnas, med?.campo ? { etiqueta: med.campoLabel, unidad: unidadMed } : null)
      );
    } catch {
      // The check is only a warning: the viewer keeps working without it.
    }
  }

  /** Removes the linked elements that the loaded version no longer has (never the built ones). */
  async function quitarFaltantes(guids: string[]) {
    setQuitarFaltan(false);
    setOcupado(true);
    setNota("");
    try {
      await api.guardarElementos(itemId, [], guids, motivo.trim() || "Ya no están en la versión cargada del modelo.");
      setMotivo("");
      setNota(`Se quitaron ${guids.length} elemento(s) que ya no están en el modelo. Quedó en el Historial.` + avisoManual());
      onCambio();
      await mostrarPartida();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  /** Saves the model data missing in the memoria (the quantity of each element stays as it is). */
  async function guardarDatos() {
    const lote = datosFaltan;
    if (!lote.length) return;
    setOcupado(true);
    setNota("");
    setError("");
    try {
      await api.guardarElementos(itemId, lote, [], "Datos de la memoria leídos del modelo.");
      setNota(`Se guardaron los datos del modelo de ${lote.length.toLocaleString("es-CO")} elemento(s): ya se pueden agrupar en el desglose del metrado.`);
      onCambio();
      await mostrarPartida();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  async function prepararMedir() {
    const v = ws.current?.viewer;
    if (!v || !ubicados.size) return;
    setOcupado(true);
    setNota("");
    setError("");
    try {
      const { registros, datasets, datasetDe } = await leerRegistros(ubicados, (hechos, total) => setEstado(`Leyendo los elementos de la partida: ${hechos} de ${total}...`));
      setEstado("");
      const memorias = (await memoriasActuales(registros, datasetDe)).out;
      const campos = camposMedibles(datasets);
      const actual = await medicionActual();
      const elegido = actual?.campo && (actual.campo !== FORMULA || actual.formula) ? actual.campo : sugerirCampo(unidad, campos) ?? CONTEO;
      setPregunta({
        titulo: "Medir los elementos de la partida",
        texto: `Se medirán de nuevo los ${registros.size} elemento(s) de ${nombre} que están en los modelos cargados, con la propiedad que elija. Los que estén en otros modelos conservan su cantidad.`,
        opciones: opcionesDe(campos, actual, false),
        elegido,
        continuar: async (campo) => {
          const formula = campo === FORMULA ? actual?.formula ?? null : null;
          const medidos = new Map<string, number | null>();
          for (const [g, rec] of registros) medidos.set(g, medir(rec, campo, formula));
          const plan = planMedir(vinculados, medidos, memorias);
          if (plan.upsert.length) await api.guardarElementos(itemId, plan.upsert, []);
          await guardarMedicion(campo, campos, actual);
          const partes = [`Se midieron ${plan.upsert.length} elemento(s) con «${etiquetaCampo(campo, campos, actual?.campoLabel)}»: ${suman(plan.suma, campo, campos)}.`];
          if (plan.sinDato) partes.push(`${plan.sinDato} no tienen ese dato: cuentan 0.`);
          if (plan.noEncontrados) partes.push(`${plan.noEncontrados} no están en los modelos cargados y conservan su cantidad.`);
          setNota(partes.join(" ") + avisoManual());
          onCambio();
          await mostrarPartida();
        },
      });
    } catch (err) {
      setError(message(err));
      setEstado("");
    } finally {
      setOcupado(false);
    }
  }

  async function responder(p: Pregunta) {
    setPregunta(null);
    setOcupado(true);
    setError("");
    try {
      await p.continuar(p.elegido);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  async function prepararDesvincular() {
    if (!ws.current) return;
    setOcupado(true);
    setNota("");
    setError("");
    try {
      const r = await leerSeleccion(false);
      setEstado("");
      if (!r) return setNota("Seleccione primero en el visor los elementos que quiere quitar de la partida.");
      const plan = planDesvincular(
        r.elements.map((e) => e.resolution.guid),
        vinculados
      );
      if (!plan.quitar.length) {
        const partes = ["Ningún elemento seleccionado se puede quitar de esta partida."];
        if (plan.conAvance) partes.push(`${plan.conAvance} ya están marcados como ejecutados y se conservan para no perder el avance.`);
        if (plan.ajenos) partes.push(`${plan.ajenos} no son de esta partida.`);
        return setNota(partes.join(" "));
      }
      setConfirmar(plan);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  async function desvincular(plan: PlanDesvincular) {
    setConfirmar(null);
    setOcupado(true);
    try {
      await api.guardarElementos(itemId, [], plan.quitar, motivo.trim() || undefined);
      setMotivo("");
      setNota(`Se quitaron ${plan.quitar.length} elemento(s) de ${nombre}.`);
      onCambio();
      await mostrarPartida();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  if (!api.tokenTrimble) {
    return <div className={m.inspNota}>El visor 3D solo se abre dentro de Trimble Connect.</div>;
  }

  const hayElementos = ubicados.size > 0;
  const faltanCantidades = sinCantidad(vinculados);
  return (
    <div className={m.visorCaja}>
      {revision && (revision.cambia || revision.versionesNuevas.length > 0) && (
        <div className={revision.cambia ? m.visorAlerta : m.visorAlertaOk} role={revision.cambia ? "alert" : "status"}>
          {revision.cambia ? (
            <>
              <b>
                ⚠ Alerta:{" "}
                {revision.versionesNuevas.length
                  ? `hay una versión más reciente de ${revision.versionesNuevas.join(", ")} que la revisada y los elementos de esta partida cambiaron.`
                  : "los elementos de esta partida cambiaron en el modelo y no coinciden con lo guardado."}{" "}
                Revise que la partida y su metrado sigan correspondiendo.
              </b>
              <ul className={m.visorAlertaLista}>
                {revision.faltan.length + revision.faltanConAvance > 0 && (
                  <li>
                    {(revision.faltan.length + revision.faltanConAvance).toLocaleString("es-CO")} elemento(s) vinculados ya no están en esta versión: pudieron cambiar de tipo
                    (por ejemplo, muros convertidos en columnas) y tener otro IFCGUID.
                    {revision.faltanConAvance > 0 && ` De ellos, ${revision.faltanConAvance === 1 ? "1 ya está ejecutado y se conserva" : `${revision.faltanConAvance} ya están ejecutados y se conservan`}.`}
                  </li>
                )}
                {revision.datos.map((d) => (
                  <li key={`${d.columna}|${d.antes}|${d.ahora}`}>
                    {d.elementos.toLocaleString("es-CO")} elemento(s) cambiaron {d.columna}: <b>{d.antes}</b> → <b>{d.ahora}</b> (mismo IFCGUID).
                  </li>
                ))}
                {revision.difiere && revision.actual !== null && (
                  <li>
                    Cantidad guardada <b>{fmt(revision.guardada)} {revision.unidad}</b> → en esta versión <b>{fmt(revision.actual)} {revision.unidad}</b>.
                  </li>
                )}
                {canEdit && <li>Si el trabajo ahora está en elementos nuevos (por ejemplo, las columnas), selecciónelos en el visor y pulse «＋ Vincular».</li>}
              </ul>
              {canEdit && (
                <div className={m.visorAlertaBtns}>
                  {revision.faltan.length > 0 && (
                    <button type="button" className={m.visorBtn} disabled={ocupado} onClick={() => setQuitarFaltan(true)}>
                      {revision.faltan.length === 1 ? "Quitar el que ya no está" : `Quitar los ${revision.faltan.length.toLocaleString("es-CO")} que ya no están`}
                    </button>
                  )}
                  {(revision.difiere || revision.datos.length > 0) && (
                    <button type="button" className={m.visorBtnActivo} disabled={ocupado || !hayElementos} onClick={() => void prepararMedir()}>
                      ⚖ Actualizar cantidades y datos
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              Versión nueva de {revision.versionesNuevas.join(", ")}: los elementos y la cantidad de esta partida no cambian.
              {revision.faltanConAvance > 0 && ` ${revision.faltanConAvance} elemento(s) ejecutados ya no están en el modelo y se conservan con su cantidad.`}
            </>
          )}
        </div>
      )}
      <iframe ref={marco} src={URL_VISOR_INCRUSTADO} onLoad={() => void conectar()} title="Visor 3D de la partida" className={m.visorMarco} allow="fullscreen" />
      <div className={m.visorHerr} role="toolbar" aria-label="Herramientas del visor">
        <button type="button" className={m.visorBtn} disabled={!listo} onClick={() => void orbitar()} title="Girar el modelo arrastrando con el mouse">
          ⟳ Orbitar
        </button>
        <button type="button" className={m.visorBtn} disabled={!listo || !hayElementos} onClick={() => void encuadrar()} title="Acercar la vista a los elementos de la partida">
          ⛶ Encuadrar
        </button>
        <button
          type="button"
          className={aislado ? m.visorBtnActivo : m.visorBtn}
          aria-pressed={aislado}
          disabled={!listo || !hayElementos}
          onClick={() => void alternarAislar()}
          title={aislado ? "Volver a mostrar todo el modelo" : "Ocultar todo lo que no es de la partida"}
        >
          ◧ Aislar
        </button>
        <button
          type="button"
          className={resaltado ? m.visorBtnActivo : m.visorBtn}
          aria-pressed={resaltado}
          disabled={!listo || !hayElementos}
          onClick={() => void alternarResaltar()}
          title={resaltado ? "Volver a los colores del modelo" : "El elemento elegido en naranja y el resto del modelo en gris transparente (Rayos X), para encontrarlo"}
        >
          ◎ Resaltar en modelo
        </button>
        {canEdit && (
          <>
            <span className={m.sep} />
            <button type="button" className={m.visorBtn} disabled={!listo || ocupado} onClick={() => void vincular()} title="Vincular a la partida los elementos seleccionados en el visor">
              ＋ Vincular
            </button>
            <button type="button" className={m.visorBtn} disabled={!listo || ocupado || !vinculados.length} onClick={() => void prepararDesvincular()} title="Quitar de la partida los elementos seleccionados en el visor">
              − Desvincular
            </button>
            <button
              type="button"
              className={faltanCantidades ? m.visorBtnActivo : m.visorBtn}
              disabled={!listo || ocupado || !hayElementos}
              onClick={() => void prepararMedir()}
              title="Medir los elementos vinculados con una propiedad del modelo (volumen, área, longitud…) para que el metrado salga de ellos"
            >
              ⚖ Medir con…
            </button>
          </>
        )}
      </div>
      {canEdit && listo && faltanCantidades > 0 && (
        <div className={m.visorNota}>
          {faltanCantidades === vinculados.length ? "Los" : `${faltanCantidades} de los`} {vinculados.length} elementos vinculados no tienen cantidad, por eso no suman al metrado. Pulse «⚖ Medir con…» y elija la propiedad (por ejemplo, volumen para M3).
        </div>
      )}
      {canEdit && listo && datosFaltan.length > 0 && (
        <div className={m.visorNota}>
          {datosFaltan.length === vinculados.length ? "Los" : `${datosFaltan.length.toLocaleString("es-CO")} de los`} {vinculados.length.toLocaleString("es-CO")} elementos
          vinculados no tienen guardados datos que el modelo sí trae (nivel, clase IFC, material…), y sin ellos no se agrupan en el desglose del metrado.{" "}
          <button type="button" className={m.visorBtn} disabled={ocupado} onClick={() => void guardarDatos()}>
            ⇣ Guardar los datos del modelo
          </button>
        </div>
      )}
      {listo && seleccionados > 0 && <div className={m.visorEstado}>{seleccionados.toLocaleString("es-CO")} elemento(s) seleccionados en el visor.</div>}
      {estado && <div className={m.visorEstado}>{estado}</div>}
      {nota && <div className={m.visorNota}>{nota}</div>}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {pregunta && (
        <ConfirmDialog title={pregunta.titulo} confirmLabel={pregunta.elegido ? "Medir y guardar" : "Vincular sin cantidad"} onConfirm={() => void responder(pregunta)} onClose={() => setPregunta(null)}>
          <p style={{ margin: "0 0 8px" }}>{pregunta.texto}</p>
          <label style={{ display: "grid", gap: 4 }}>
            Medir con
            <select value={pregunta.elegido} onChange={(e) => setPregunta({ ...pregunta, elegido: e.target.value })} aria-label="Propiedad del modelo con la que se mide" style={baseInput}>
              {pregunta.opciones.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </ConfirmDialog>
      )}
      {quitarFaltan && revision && (
        <ConfirmDialog title="Quitar elementos que ya no están" confirmLabel="Quitar" danger onConfirm={() => void quitarFaltantes(revision.faltan)} onClose={() => setQuitarFaltan(false)}>
          ¿Quitar de <b>{nombre}</b> los {revision.faltan.length} elemento(s) que ya no están en la versión cargada del modelo? Si el metrado sale del modelo, bajará.
          {revision.faltanConAvance > 0 && ` Los ejecutados (${revision.faltanConAvance}) se conservan.`}
          <label className={m.visorMotivo}>
            Motivo (queda en el Historial)
            <input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: los muros pasaron a columnas en la versión nueva" />
          </label>
        </ConfirmDialog>
      )}
      {confirmar && (
        <ConfirmDialog title="Quitar elementos de la partida" confirmLabel="Quitar" danger onConfirm={() => void desvincular(confirmar)} onClose={() => setConfirmar(null)}>
          ¿Quitar {confirmar.quitar.length} elemento(s) de <b>{nombre}</b>? Si el metrado sale del modelo, bajará.
          {confirmar.conAvance > 0 && ` ${confirmar.conAvance} elemento(s) seleccionados ya están ejecutados y se conservan.`}
          {confirmar.ajenos > 0 && ` ${confirmar.ajenos} no son de esta partida y no se tocan.`}
          <label className={m.visorMotivo}>
            Motivo (opcional, queda en el Historial)
            <input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
          </label>
        </ConfirmDialog>
      )}
    </div>
  );
}
