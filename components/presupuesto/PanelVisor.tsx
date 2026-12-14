"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDataset, ModelDataset, ObjectRecord, RawObject } from "../../lib/graficos/modelData";
import { readSelection, SelectedElement } from "../../lib/propiedades/selection";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { coincide, fmt } from "../../lib/presupuesto/format";
import { columnasMemoria, memoriaDe, memoriaParaGuardar } from "../../lib/presupuesto/memoria";
import { CampoMedible, camposMedibles, etiquetaCampo, sugerirCampo } from "../../lib/presupuesto/medicion";
import { numerar } from "../../lib/presupuesto/tree";
import { CONTEO, ElementoVinculado, EstadoResponse, FORMULA, FormulaMedicion, ItemPartida, Medicion, Memoria, PresupuestoDoc, ResumenElementos } from "../../lib/presupuesto/types";
import { etiquetaFormula, medir } from "../../lib/presupuesto/actividadElementos";
import VentanaFormula from "./VentanaFormula";
import { leerDataset, MapaGuids, prepararModelos, selector, soltarModelos, Visor } from "../../lib/presupuesto/viewerMap";
import type { ViewerEventListener } from "../trimble/ExtensionShell";
import ColumnasMemoria from "./ColumnasMemoria";
import PanelAvance from "./PanelAvance";
import { ConfirmDialog } from "./SimpleDialogs";
import { baseInput, C, message, Modal, Notice } from "./ui";

type ViewerSelection = { modelId: string; objectRuntimeIds?: number[] }[];

function selectionFrom(data: unknown): ViewerSelection {
  if (Array.isArray(data)) return data as ViewerSelection;
  const inner = (data as { data?: unknown } | null)?.data;
  return Array.isArray(inner) ? (inner as ViewerSelection) : [];
}

interface Leida {
  elementos: SelectedElement[];
  /** Properties of the selected elements, per model, to measure them. */
  datasets: ModelDataset[];
  records: Map<string, ObjectRecord>; // guid -> record
  /** The dataset each element was read in, by guid (its memoria is read with the columns in force when it is linked). */
  datasetDe: Map<string, ModelDataset>;
  sinGuid: number;
  omitidos: number;
}

/**
 * "Presupuesto" in the 3D viewer: choose a partida of the saved budget and
 * add or remove the selected elements; the partida can take its quantity
 * from them (a property such as the volume, or their count).
 */
export default function PanelVisor({ api, viewer, subscribe }: { api: PresupuestoApi; viewer: Visor; subscribe: (l: ViewerEventListener) => () => void }) {
  const [estado, setEstado] = useState<EstadoResponse | null>(null);
  const [doc, setDoc] = useState<PresupuestoDoc | null>(null);
  const [resumen, setResumen] = useState<ResumenElementos | null>(null);
  const [loadError, setLoadError] = useState("");
  const [spId, setSpId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [itemId, setItemId] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<ViewerSelection>([]);
  const [leida, setLeida] = useState<Leida | null>(null);
  const [leyendo, setLeyendo] = useState("");
  const [deSeleccion, setDeSeleccion] = useState<Map<string, number>>(new Map());
  /** The selected elements as linked to partidas (with the day each was built). */
  const [vinculados, setVinculados] = useState<ElementoVinculado[]>([]);
  const guidsSeleccion = useRef<string[]>([]);
  const [campoElegido, setCampoElegido] = useState<string | null | undefined>(undefined);
  /** A formula written in the window, not saved yet (undefined: the stored one). */
  const [formulaElegida, setFormulaElegida] = useState<FormulaMedicion | null | undefined>(undefined);
  const [verFormula, setVerFormula] = useState(false);
  const [busy, setBusy] = useState("");
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; text: string } | null>(null);
  const [remedir, setRemedir] = useState<{ campo: string | null; formula?: FormulaMedicion | null } | null>(null);
  const [verColumnas, setVerColumnas] = useState(false);
  const [errorColumnas, setErrorColumnas] = useState("");
  const mapa = useRef(new MapaGuids());
  // The columns of the memoria de cantidades (read when elements are linked).
  const columnas = columnasMemoria(estado?.config.memoriaColumnas);
  const seq = useRef(0);
  const refrescarRef = useRef<(itemIds: string[]) => Promise<void>>(async () => {});

  /** The columns in force now: the settings may have changed (in the project's menu) since this panel opened. */
  async function columnasActuales() {
    try {
      const e = await api.getEstado();
      setEstado(e);
      return columnasMemoria(e.config.memoriaColumnas);
    } catch {
      return columnas;
    }
  }

  const cargar = useCallback(async () => {
    setLoadError("");
    try {
      const [e, d, r] = await Promise.all([api.getEstado(), api.getDocumento(), api.getResumen()]);
      setEstado(e);
      setDoc(d.doc);
      setResumen(r);
    } catch (err) {
      setLoadError(message(err));
    }
  }, [api]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Elements somebody asked to see from the project's menu: select them and fly the camera there.
  useEffect(() => {
    let cancelado = false;
    const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      let vista;
      try {
        vista = await api.tomarVista();
      } catch {
        return;
      }
      if (!vista || cancelado) return;
      if (vista.tarea === "memoria") {
        // Asked from Configuración: read every model that has elements linked and refresh all the partidas.
        setNota({ kind: "info", text: "Actualizando la memoria de todas las partidas..." });
        try {
          const r = await api.getResumen();
          const ids = r.resumen.filter((x) => x.elementos > 0).map((x) => x.itemId);
          if (ids.length === 0) setNota({ kind: "info", text: "Todavía no hay partidas con elementos asociados." });
          else if (!cancelado) await refrescarRef.current(ids);
        } catch (err) {
          setNota({ kind: "error", text: message(err) });
        }
        return;
      }
      if (vista.elementos.length === 0) return;
      setItemId(vista.itemId);
      setNota({ kind: "info", text: `Buscando en el modelo los ${vista.elementos.length.toLocaleString("es")} elemento(s) que pediste ver...` });
      // The model may still be loading after the viewer opened: wait for it, then look the elements up.
      let u: Awaited<ReturnType<MapaGuids["ubicar"]>> | null = null;
      for (let intento = 0; intento < 40 && !cancelado; intento++) {
        u = await new MapaGuids().ubicar(viewer, vista.elementos, () => {}).catch(() => null);
        if (u && u.encontrados > 0 && u.sinModelo === 0) break;
        if (u && u.sinModelo === 0 && intento >= 3) break; // loaded, but these elements aren't in it
        await espera(1500);
      }
      if (cancelado) return;
      if (!u || u.encontrados === 0) {
        setNota({ kind: "warning", text: "No se encontraron esos elementos en los modelos cargados. Abre el modelo al que pertenecen y vuelve a pedir la vista." });
        return;
      }
      try {
        await viewer.setSelection(selector(u.porModelo), "set");
        await viewer.setCamera(selector(u.porModelo));
      } catch (err) {
        setNota({ kind: "error", text: `No se pudo mostrar la selección: ${message(err)}` });
        return;
      }
      const faltan = u.noEncontrados + u.sinModelo;
      setNota({
        kind: faltan ? "warning" : "info",
        text: `${u.encontrados.toLocaleString("es")} elemento(s) seleccionados en el modelo.${faltan ? ` ${faltan.toLocaleString("es")} no están en los modelos cargados.` : ""}`,
      });
    })();
    return () => {
      cancelado = true;
    };
  }, [api, viewer]);

  const recargarResumen = useCallback(async () => setResumen(await api.getResumen()), [api]);
  /** Reads again how the selected elements are linked (after marking them as built). */
  const releerVinculados = useCallback(async () => {
    if (!guidsSeleccion.current.length) return;
    try {
      setVinculados(await api.elementosDe({ ifcGuids: guidsSeleccion.current }));
    } catch {
      // the marks were saved; the counts refresh with the next selection
    }
  }, [api]);

  // ---- the viewer's selection
  useEffect(() => {
    viewer.getSelection().then((s) => setSeleccion(selectionFrom(s)), () => setSeleccion([]));
    return subscribe((event, data) => {
      if (event === "viewer.onSelectionChanged") setSeleccion(selectionFrom(data));
    });
  }, [viewer, subscribe]);

  useEffect(() => {
    const id = ++seq.current;
    const current = () => id === seq.current;
    const total = seleccion.reduce((sum, g) => sum + (g.objectRuntimeIds?.length ?? 0), 0);
    setDeSeleccion(new Map());
    setVinculados([]);
    guidsSeleccion.current = [];
    if (total === 0) {
      setLeida(null);
      setLeyendo("");
      return;
    }
    setLeyendo(`Leyendo ${total.toLocaleString("es")} elemento(s)...`);
    (async () => {
      try {
        const r = await readSelection(viewer, seleccion, (done, all) => current() && setLeyendo(`Leyendo elementos: ${done} de ${all}...`), { keepProperties: true });
        if (!current()) return;
        const porModelo = new Map<string, { nombre: string; raws: RawObject[]; guids: (string | null)[] }>();
        const records = new Map<string, ObjectRecord>();
        const datasetDe = new Map<string, ModelDataset>();
        let sinGuid = 0;
        for (const e of r.elements) {
          const g = e.resolution.guid;
          if (!g) sinGuid++;
          else mapa.current.recordar(e.fileId, e.viewerModelId, g, e.runtimeId);
          const m = porModelo.get(e.fileId) ?? { nombre: e.modelName, raws: [], guids: [] };
          if (e.properties) {
            m.raws.push(e.properties);
            m.guids.push(g);
          }
          porModelo.set(e.fileId, m);
        }
        const datasets: ModelDataset[] = [];
        for (const [fileId, m] of porModelo) {
          const ds = buildDataset(fileId, m.nombre, m.raws);
          ds.records.forEach((rec, i) => {
            const g = m.guids[i];
            if (g) {
              records.set(g, rec);
              datasetDe.set(g, ds);
            }
          });
          datasets.push(ds);
        }
        setLeida({ elementos: r.elements, datasets, records, datasetDe, sinGuid, omitidos: r.skipped });
        setLeyendo("");
        const guids = [...records.keys(), ...r.elements.map((e) => e.resolution.guid).filter((g): g is string => !!g && !records.has(g))];
        if (guids.length) {
          guidsSeleccion.current = [...new Set(guids)];
          const vinculados = await api.elementosDe({ ifcGuids: guidsSeleccion.current });
          if (!current()) return;
          const cuenta = new Map<string, number>();
          for (const v of vinculados) cuenta.set(v.itemId, (cuenta.get(v.itemId) ?? 0) + 1);
          setDeSeleccion(cuenta);
          setVinculados(vinculados);
        }
      } catch (err) {
        if (current()) {
          setLeyendo("");
          setNota({ kind: "error", text: `No se pudo leer la selección: ${message(err)}` });
        }
      }
    })();
  }, [seleccion, viewer, api]);

  // ---- derived
  const sp = doc ? doc.subpresupuestos.find((s) => s.id === spId) ?? doc.subpresupuestos[0] : null;
  const numeros = useMemo(() => (sp ? numerar(sp.items) : []), [sp]);
  const itemsPorId = useMemo(() => {
    const m = new Map<string, { item: ItemPartida; numero: string; sp: string }>();
    for (const s of doc?.subpresupuestos ?? []) {
      const nums = numerar(s.items);
      s.items.forEach((i, k) => i.tipo === "partida" && m.set(i.id, { item: i, numero: nums[k], sp: s.nombre }));
    }
    return m;
  }, [doc]);
  const cuentas = useMemo(() => new Map((resumen?.resumen ?? []).map((r) => [r.itemId, r])), [resumen]);
  const mediciones = useMemo(() => new Map((resumen?.mediciones ?? []).map((m) => [m.itemId, m])), [resumen]);
  const filas = useMemo(() => {
    if (!sp) return [];
    if (!query.trim()) return sp.items.map((item, i) => ({ item, numero: numeros[i] }));
    return sp.items.map((item, i) => ({ item, numero: numeros[i] })).filter((f) => f.item.tipo === "partida" && coincide(`${f.numero} ${f.item.descripcion}`, query));
  }, [sp, numeros, query]);

  const partidasConElementos = useMemo(() => (resumen?.resumen ?? []).filter((r) => r.elementos > 0 && itemsPorId.has(r.itemId)).map((r) => r.itemId), [resumen, itemsPorId]);
  const sel = itemId ? itemsPorId.get(itemId) ?? null : null;
  const medicion: Medicion | null = itemId ? mediciones.get(itemId) ?? null : null;
  const cuenta = itemId ? cuentas.get(itemId) : undefined;
  const campos: CampoMedible[] = useMemo(() => camposMedibles(leida?.datasets ?? []), [leida]);
  const sugerido = sel ? sugerirCampo(sel.item.unidad, campos) : null;
  const campo: string | null = campoElegido !== undefined ? campoElegido : medicion ? medicion.campo : sugerido;
  const formula: FormulaMedicion | null = formulaElegida !== undefined ? formulaElegida : medicion?.formula ?? null;
  const conGuid = leida ? leida.elementos.filter((e) => e.resolution.guid) : [];
  const canEdit = !!estado?.canEdit;

  useEffect(() => {
    setCampoElegido(undefined);
    setFormulaElegida(undefined);
  }, [itemId]);

  function labelDe(c: string | null, f: FormulaMedicion | null = formula): string {
    if (c === FORMULA && f) return etiquetaFormula(f, campos);
    return etiquetaCampo(c, campos, c === medicion?.campo ? medicion?.campoLabel : undefined);
  }

  async function guardarMedicionSiCambia(c: string | null, f: FormulaMedicion | null = formula) {
    if (!sel) return;
    const conFormula = c === FORMULA ? f : null;
    if (medicion && medicion.campo === c && JSON.stringify(medicion.formula ?? null) === JSON.stringify(conFormula)) return;
    const camp = campos.find((x) => x.key === c);
    const unidad = c === CONTEO ? "und" : c === FORMULA ? sel.item.unidad : camp?.unit ?? "";
    await api.guardarMedicion({ itemId: sel.item.id, campo: c, campoLabel: labelDe(c, conFormula), unidad, formula: conFormula });
  }

  async function agregar() {
    if (!sel || !leida) return;
    setBusy("Agregando...");
    setNota(null);
    try {
      const cols = await columnasActuales();
      const upsert = conGuid.map((e) => {
        const g = e.resolution.guid!;
        const ds = leida.datasetDe.get(g);
        return { ifcGuid: g, modelId: e.fileId, cantidad: medir(leida.records.get(g), campo, formula), memoria: ds ? memoriaDe(ds, leida.records.get(g), cols) : null };
      });
      const unicos = [...new Map(upsert.map((u) => [u.ifcGuid, u])).values()];
      await api.guardarElementos(sel.item.id, unicos, []);
      await guardarMedicionSiCambia(campo);
      await recargarResumen();
      const sinValor = campo && campo !== CONTEO ? unicos.filter((u) => u.cantidad === null).length : 0;
      const partes = [`${unicos.length} elemento(s) asociados a ${sel.numero} ${sel.item.descripcion}.`];
      if (sinValor) partes.push(`${sinValor} no tienen "${labelDe(campo)}": cuentan 0.`);
      if (leida.sinGuid) partes.push(`${leida.sinGuid} sin IFCGUID no se pudieron asociar.`);
      setNota({ kind: sinValor || leida.sinGuid ? "warning" : "info", text: partes.join(" ") });
      setDeSeleccion((m) => new Map(m).set(sel.item.id, unicos.length));
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setBusy("");
    }
  }

  async function quitarSeleccion() {
    if (!sel) return;
    setBusy("Quitando...");
    setNota(null);
    try {
      const guids = [...new Set(conGuid.map((e) => e.resolution.guid!))];
      await api.guardarElementos(sel.item.id, [], guids);
      await recargarResumen();
      setDeSeleccion((m) => {
        const n = new Map(m);
        n.delete(sel.item.id);
        return n;
      });
      setNota({ kind: "info", text: `Se quitaron de ${sel.numero} ${sel.item.descripcion} los elementos seleccionados que tenía.` });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setBusy("");
    }
  }

  async function seleccionarEnModelo() {
    if (!sel) return;
    setBusy("Buscando en el modelo...");
    setNota(null);
    try {
      const elementos = await api.elementosDe({ itemIds: [sel.item.id] });
      if (!elementos.length) {
        setNota({ kind: "info", text: "Esta partida no tiene elementos asociados." });
        return;
      }
      const u = await mapa.current.ubicar(viewer, elementos, setBusy);
      if (u.encontrados) {
        await viewer.setSelection(selector(u.porModelo), "set");
        await viewer.setCamera(selector(u.porModelo)).catch(() => {}); // fly to them
      }
      const faltan = [u.noEncontrados && `${u.noEncontrados} no están en los modelos cargados`, u.sinModelo && `${u.sinModelo} son de modelos que no están abiertos`].filter(Boolean);
      setNota({ kind: faltan.length ? "warning" : "info", text: `${u.encontrados} de ${elementos.length} elemento(s) seleccionados en el modelo.${faltan.length ? ` ${faltan.join("; ")}.` : ""}` });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setBusy("");
    }
  }

  /**
   * Reads again, from the model, the data of the memoria de cantidades of the
   * elements of these partidas (after changing the columns, or for elements
   * linked before the columns were chosen).
   */
  async function refrescarMemoria(itemIds: string[]) {
    if (itemIds.length === 0) return;
    setBusy("Leyendo el modelo...");
    setNota(null);
    let cargadosAqui: string[] = [];
    try {
      const cols = await columnasActuales();
      const elementos = await api.elementosDe({ itemIds });
      if (elementos.length === 0) {
        setNota({ kind: "info", text: "Esas partidas no tienen elementos asociados." });
        return;
      }
      const unicos = [...new Map(elementos.map((e) => [e.ifcGuid, { ifcGuid: e.ifcGuid, modelId: e.modelId }])).values()];
      // The models these elements belong to: load the ones that aren't loaded (and unload them when done).
      const prep = await prepararModelos(viewer, unicos.map((e) => e.modelId), { onProgress: setBusy });
      cargadosAqui = prep.cargados;
      // A model loaded again may number its objects differently: don't trust what was learned before.
      const ubicador = cargadosAqui.length ? new MapaGuids() : mapa.current;
      const u = await ubicador.ubicar(viewer, unicos, setBusy);
      const nuevas = new Map<string, Memoria | null>();
      for (const [viewerModelId, ids] of u.porModelo) {
        setBusy(`Leyendo ${ids.length.toLocaleString("es")} elementos del modelo...`);
        const ds = await leerDataset(viewer, viewerModelId, "", ids);
        const porRt = new Map(ds.records.map((r) => [r.runtimeId, r]));
        for (const [guid, where] of u.ubicacion) if (where.viewerModelId === viewerModelId) nuevas.set(guid, memoriaDe(ds, porRt.get(where.runtimeId), cols));
      }
      let guardados = 0;
      for (const itemId of itemIds) {
        const upsert = elementos
          .filter((e) => e.itemId === itemId && nuevas.has(e.ifcGuid))
          .map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId, cantidad: e.cantidad, memoria: memoriaParaGuardar(cols, e.memoria, nuevas.get(e.ifcGuid)) }));
        if (upsert.length) {
          setBusy("Guardando la memoria...");
          await api.guardarElementos(itemId, upsert, []);
          guardados += upsert.length;
        }
      }
      const conDatos = [...nuevas.values()].filter(Boolean).length;
      const faltan = elementos.length - elementos.filter((e) => nuevas.has(e.ifcGuid)).length;
      setNota({
        kind: faltan || conDatos === 0 ? "warning" : "info",
        text:
          `Memoria actualizada en ${guardados.toLocaleString("es")} elemento(s) de ${itemIds.length} partida(s).` +
          (conDatos === 0 && nuevas.size > 0 ? " Ningún elemento tiene datos en las columnas elegidas: revisa que sean propiedades que el modelo sí trae (la lista de ⚙ Columnas las muestra)." : "") +
          (prep.cargados.length ? ` Se cargaron ${prep.cargados.length} modelo(s) para leerlos y se descargaron al terminar.` : "") +
          (prep.noEncontrados.length ? ` ${prep.noEncontrados.length} modelo(s) no están en el proyecto o no terminaron de cargar.` : "") +
          (faltan ? ` ${faltan.toLocaleString("es")} elemento(s) no se encontraron en los modelos y conservan sus datos.` : ""),
      });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      if (cargadosAqui.length) {
        await soltarModelos(viewer, cargadosAqui);
        mapa.current = new MapaGuids();
      }
      setBusy("");
    }
  }
  refrescarRef.current = refrescarMemoria;

  /** Measures again every element of the partida with another property. */
  async function aplicarMedicion(c: string | null, f: FormulaMedicion | null = null) {
    if (!sel) return;
    setRemedir(null);
    setBusy("Midiendo...");
    setNota(null);
    try {
      const cols = await columnasActuales();
      const elementos = await api.elementosDe({ itemIds: [sel.item.id] });
      let medidos = 0;
      let faltan = 0;
      if (elementos.length) {
        if (c === null) {
          // Only linked: the quantities stop counting.
        } else {
          const u = await mapa.current.ubicar(viewer, elementos, setBusy);
          const porGuid = new Map<string, number | null>();
          const memoriaPorGuid = new Map<string, Memoria | null>();
          for (const [viewerModelId, ids] of u.porModelo) {
            const ds = await leerDataset(viewer, viewerModelId, "", ids);
            const porRt = new Map(ds.records.map((r) => [r.runtimeId, r]));
            for (const [guid, where] of u.ubicacion) {
              if (where.viewerModelId !== viewerModelId) continue;
              porGuid.set(guid, medir(porRt.get(where.runtimeId), c, f));
              memoriaPorGuid.set(guid, memoriaDe(ds, porRt.get(where.runtimeId), cols));
            }
          }
          const upsert = elementos.filter((e) => porGuid.has(e.ifcGuid)).map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId, cantidad: porGuid.get(e.ifcGuid) ?? null, memoria: memoriaParaGuardar(cols, e.memoria, memoriaPorGuid.get(e.ifcGuid)) }));
          medidos = upsert.length;
          faltan = elementos.length - upsert.length;
          if (upsert.length) await api.guardarElementos(sel.item.id, upsert, []);
        }
      }
      await guardarMedicionSiCambia(c, f);
      setCampoElegido(undefined);
      setFormulaElegida(undefined);
      await recargarResumen();
      setNota({
        kind: faltan ? "warning" : "info",
        text:
          c === null
            ? "La partida vuelve a usar su metrado manual (sus elementos siguen asociados)."
            : `Medición: ${labelDe(c, f)}. ${medidos} elemento(s) medidos${faltan ? `; ${faltan} no están en los modelos cargados y conservan su cantidad anterior` : ""}.`,
      });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setBusy("");
    }
  }

  // ---------------------------------------------------------------- render

  if (loadError) {
    return (
      <div style={{ padding: 14 }}>
        <Notice kind="error">No se pudo cargar el presupuesto: {loadError}</Notice>
        <button type="button" style={{ ...btn, marginTop: 10 }} onClick={cargar}>
          Reintentar
        </button>
      </div>
    );
  }
  if (!doc || !estado || !sp) return <div style={{ padding: 14, color: "var(--tc-gray-500)" }}>Cargando el presupuesto...</div>;

  const totalSel = seleccion.reduce((sum, g) => sum + (g.objectRuntimeIds?.length ?? 0), 0);
  const metradoModelo = cuenta && medicion?.campo ? (medicion.campo === CONTEO ? cuenta.elementos : cuenta.suma) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", fontSize: 13.5, background: "#fff" }}>
      <div style={{ background: C.header, color: "#fff", padding: "8px 12px", display: "flex", alignItems: "center", gap: 8 }}>
        <strong style={{ fontSize: 15 }}>Presupuesto</strong>
        <span style={{ fontSize: 12, opacity: 0.85, flex: 1 }}>{canEdit ? "asociar elementos" : "solo consulta"}</span>
        <button type="button" onClick={() => setVerColumnas(true)} style={{ ...btnHeader }} title="Columnas de la memoria de cantidades">
          ⚙ Columnas
        </button>
        <button type="button" onClick={cargar} style={{ ...btnHeader }} title="Volver a cargar el presupuesto guardado">
          ↻ Recargar
        </button>
      </div>

      <div style={{ padding: "8px 10px", display: "flex", gap: 6, borderBottom: `1px solid ${C.border}` }}>
        <select value={sp.id} onChange={(e) => setSpId(e.target.value)} style={{ ...baseInput, flex: "0 1 45%" }} aria-label="Subpresupuesto">
          {doc.subpresupuestos.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </select>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar partida" style={{ ...baseInput, flex: 1 }} aria-label="Buscar partida" />
      </div>

      <div style={{ flex: "1 1 40%", minHeight: 120, overflow: "auto" }}>
        {filas.map(({ item, numero }) => {
          if (item.tipo === "titulo") {
            return (
              <div key={item.id} style={{ padding: `5px 10px 3px ${10 + item.nivel * 12}px`, fontWeight: 700, background: "#f6f8fb", borderBottom: `1px solid ${C.grid}`, fontSize: 12.5 }}>
                {numero} {item.descripcion}
              </div>
            );
          }
          const n = cuentas.get(item.id)?.elementos ?? 0;
          const enSel = deSeleccion.get(item.id);
          const active = item.id === itemId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setItemId(item.id)}
              style={{
                display: "flex",
                width: "100%",
                alignItems: "center",
                gap: 6,
                border: "none",
                borderBottom: `1px solid ${C.grid}`,
                background: active ? C.rowSelected : "#fff",
                padding: `6px 10px 6px ${10 + item.nivel * 12}px`,
                textAlign: "left",
                cursor: "pointer",
                fontFamily: "inherit",
                fontSize: 13,
              }}
            >
              <span style={{ color: "var(--tc-gray-500)", minWidth: 34 }}>{numero}</span>
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={item.descripcion}>
                {item.descripcion}
              </span>
              <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>{item.unidad}</span>
              {enSel ? (
                <span style={{ ...badge, background: "#fde7d9", color: "#9a3c0c" }} title="Elementos seleccionados que ya pertenecen a esta partida">
                  ● {enSel}
                </span>
              ) : null}
              {n > 0 && (
                <span style={badge} title="Elementos asociados">
                  {n}
                </span>
              )}
            </button>
          );
        })}
        {filas.length === 0 && (
          <p style={{ padding: 12, color: "var(--tc-gray-500)" }}>
            {query ? "Ninguna partida coincide." : "Este subpresupuesto no tiene partidas guardadas. Créalas en el menú Presupuesto del proyecto y guarda."}
          </p>
        )}
      </div>

      <div style={{ flex: "0 0 auto", borderTop: `2px solid ${C.border}`, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, maxHeight: "58vh", overflow: "auto" }}>
        <div style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>
          {leyendo ||
            (totalSel
              ? `Selección: ${totalSel.toLocaleString("es")} elemento(s)${leida?.sinGuid ? ` · ${leida.sinGuid} sin IFCGUID` : ""}${leida?.omitidos ? ` · ${leida.omitidos} no leídos (máx. 5.000)` : ""}`
              : "Selecciona elementos en el modelo para asociarlos a una partida.")}
        </div>
        {deSeleccion.size > 0 && (
          <div style={{ fontSize: 12.5 }}>
            Partidas de la selección:{" "}
            {[...deSeleccion].map(([id, n]) => {
              const p = itemsPorId.get(id);
              if (!p) return null;
              return (
                <button key={id} type="button" style={chip} onClick={() => setItemId(id)} title={`${p.sp} · ${p.item.descripcion}`}>
                  {p.numero} {p.item.descripcion.slice(0, 28)}
                  {p.item.descripcion.length > 28 ? "…" : ""} ({n})
                </button>
              );
            })}
          </div>
        )}

        {sel ? (
          <>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {sel.numero} {sel.item.descripcion}
              </div>
              <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
                {sel.sp} · {sel.item.unidad || "sin unidad"} · {cuenta?.elementos ?? 0} elemento(s) asociado(s) · metrado{" "}
                {metradoModelo !== null && sel.item.modo !== "manual" ? `del modelo (3D): ${fmt(metradoModelo)}` : `manual: ${fmt(sel.item.metrado)}`}
                {sel.item.modo === "manual" && metradoModelo !== null ? " · la partida está en modo manual" : ""}
              </div>
            </div>
            <label style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>
              Metrado desde el modelo
              <select
                value={campo ?? ""}
                disabled={!canEdit || !!busy}
                onChange={(e) => {
                  const c = e.target.value || null;
                  // The formula is written in its window first.
                  if (c === FORMULA) return setVerFormula(true);
                  if ((cuenta?.elementos ?? 0) > 0 && medicion?.campo !== c) setRemedir({ campo: c });
                  else setCampoElegido(c);
                }}
                style={{ ...baseInput, width: "100%", marginTop: 3 }}
              >
                <option value="">Solo asociar (metrado manual)</option>
                <option value={CONTEO}>Conteo de elementos</option>
                <option value={FORMULA}>{campo === FORMULA && formula ? labelDe(FORMULA) : "Fórmula con los datos del elemento…"}</option>
                {campo && campo !== CONTEO && campo !== FORMULA && !campos.some((x) => x.key === campo) && <option value={campo}>{labelDe(campo)}</option>}
                {campos.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.label}
                    {x.unit ? ` (${x.unit})` : ""}
                    {x.key === sugerido ? " · sugerido" : ""}
                  </option>
                ))}
              </select>
              {!campos.length && <span style={{ fontSize: 11.5 }}>Selecciona elementos para ver sus propiedades numéricas.</span>}
              {campo === FORMULA && (
                <button type="button" disabled={!canEdit || !!busy} onClick={() => setVerFormula(true)} style={{ border: "none", background: "none", color: "var(--tc-blue-500)", cursor: "pointer", padding: 0, fontSize: 12 }}>
                  Editar fórmula
                </button>
              )}
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <button type="button" style={primary} disabled={!canEdit || !!busy || !conGuid.length || !!leyendo} onClick={agregar}>
                ⊕ Agregar selección{conGuid.length ? ` (${conGuid.length})` : ""}
              </button>
              <button type="button" style={btn} disabled={!canEdit || !!busy || !conGuid.length || !!leyendo} onClick={quitarSeleccion}>
                ⊖ Quitar selección
              </button>
              <button type="button" style={{ ...btn, gridColumn: "1 / -1" }} disabled={!!busy || !(cuenta?.elementos)} onClick={seleccionarEnModelo}>
                Seleccionar sus elementos en el modelo
              </button>
              <button type="button" style={{ ...btn, gridColumn: "1 / -1" }} disabled={!canEdit || !!busy || !(cuenta?.elementos)} onClick={() => refrescarMemoria([sel.item.id])} title="Vuelve a leer del modelo los datos de las columnas de la memoria de cantidades">
                Actualizar los datos de la memoria desde el modelo
              </button>
            </div>
          </>
        ) : (
          <p style={{ margin: 0, color: "var(--tc-gray-500)" }}>Elige una partida de la lista.</p>
        )}
        {canEdit && partidasConElementos.length > 0 && (
          <button
            type="button"
            style={btn}
            disabled={!!busy}
            onClick={() => refrescarMemoria(partidasConElementos)}
            title="Lee todos los modelos asociados al presupuesto (carga los que falten y los descarga al terminar) y guarda los datos de las columnas en cada elemento"
          >
            Actualizar la memoria de todas las partidas ({partidasConElementos.length})
          </button>
        )}
        <PanelAvance
          api={api}
          viewer={viewer}
          mapa={mapa}
          vinculados={vinculados}
          partida={sel ? { id: sel.item.id, etiqueta: `${sel.numero} ${sel.item.descripcion.slice(0, 40)}` } : null}
          canEdit={canEdit}
          onMarcado={releerVinculados}
        />
        {busy && <div style={{ fontSize: 12.5, color: "var(--tc-blue-700)" }}>{busy}</div>}
        {nota && <Notice kind={nota.kind}>{nota.text}</Notice>}
        {!canEdit && <Notice kind="info">Solo los administradores y editores del presupuesto asocian elementos; tú puedes consultar.</Notice>}
        <p style={{ margin: 0, fontSize: 11.5, color: "var(--tc-gray-500)" }}>
          Aquí aparece el presupuesto guardado. Las partidas nuevas se ven después de guardarlas en el menú Presupuesto (↻ Recargar).
        </p>
      </div>

      {verColumnas && (
        <Modal title="Columnas de la memoria de cantidades" onClose={() => setVerColumnas(false)} width={760}>
          <div style={{ padding: "12px 16px 16px" }}>
            {errorColumnas && <Notice kind="error" style={{ marginBottom: 10 }}>{errorColumnas}</Notice>}
            <ColumnasMemoria
              columnas={columnas}
              puedeEditar={canEdit}
              api={api}
              visor={viewer}
              onError={setErrorColumnas}
              onSaved={(next) => {
                setEstado(next);
                setNota({ kind: "info", text: "Columnas guardadas. Usa «Actualizar los datos de la memoria desde el modelo» en las partidas que ya tienen elementos." });
                setVerColumnas(false);
              }}
            />
          </div>
        </Modal>
      )}
      {verFormula && sel && (
        <VentanaFormula
          titulo={`${sel.numero} ${sel.item.descripcion}`}
          unidad={sel.item.unidad}
          campos={campos}
          elementos={conGuid.map((e) => ({ nombre: e.name || e.resolution.guid!, record: leida?.records.get(e.resolution.guid!) }))}
          inicial={formula}
          anterior={metradoModelo}
          onClose={() => setVerFormula(false)}
          onUsar={(f) => {
            setVerFormula(false);
            // With elements already linked, all of them are measured again (after confirming).
            if ((cuenta?.elementos ?? 0) > 0) setRemedir({ campo: FORMULA, formula: f });
            else {
              setCampoElegido(FORMULA);
              setFormulaElegida(f);
            }
          }}
        />
      )}
      {remedir && sel && (
        <ConfirmDialog title="Cambiar la medición" onClose={() => setRemedir(null)} onConfirm={() => aplicarMedicion(remedir.campo, remedir.formula ?? null)}>
          {remedir.campo
            ? `Se medirán de nuevo los ${cuenta?.elementos ?? 0} elementos de la partida con "${labelDe(remedir.campo, remedir.formula ?? null)}". Los que estén en modelos no cargados conservan su cantidad.`
            : "La partida usará su metrado manual; sus elementos siguen asociados."}
        </ConfirmDialog>
      )}
    </div>
  );
}

const btn: CSSProperties = {
  border: "1px solid var(--tc-blue-500)",
  background: "#fff",
  color: "var(--tc-blue-700)",
  borderRadius: 5,
  padding: "7px 8px",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "inherit",
};
const primary: CSSProperties = { ...btn, background: "var(--tc-blue-600)", color: "#fff", borderColor: "var(--tc-blue-700)" };
const btnHeader: CSSProperties = { border: "1px solid rgba(255,255,255,0.5)", background: "transparent", color: "#fff", borderRadius: 4, padding: "3px 8px", fontSize: 12, cursor: "pointer", fontFamily: "inherit" };
const badge: CSSProperties = { fontSize: 11, fontWeight: 700, background: "#dbe8fb", color: "var(--tc-blue-800)", borderRadius: 9, padding: "1px 7px" };
const chip: CSSProperties = { border: "1px solid #f0b48f", background: "#fff6f0", borderRadius: 10, padding: "1px 8px", margin: "2px 4px 2px 0", fontSize: 12, cursor: "pointer", fontFamily: "inherit" };
