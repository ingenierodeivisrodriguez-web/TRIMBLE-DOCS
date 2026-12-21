"use client";

import { ReactNode, useEffect, useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmt } from "../../lib/presupuesto/format";
import { claveElemento, type Estado4D } from "../../lib/presupuesto/simulacion4d";
import type { ModelDataset, ObjectRecord } from "../../lib/graficos/modelData";
import type { AsociadoBim } from "../../lib/presupuesto/cantidadesBim";
import { ElementoBim, elementosDeFila, FilaResumenBim, filasDeElementos, resumenParaIA, selectorDe, SIN_NIVEL_BIM } from "../../lib/presupuesto/modeloBim";
import type { ModeloBim } from "../../lib/presupuesto/types";
import { conLimite, modeloMasUsado, UI_OCULTA, unirModelos, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import { baseInput, C, message, Notice } from "./ui";
import ElegirModelos from "./ElegirModelos";
import m from "./modus.module.css";
import { leerElementosModelo } from "./leerModelo";

/** Fixed categorical order (the colour follows the level or the partida, never its position on screen). */
const COLORES = ["#2f6fd6", "#e8833a", "#3a9d5d", "#c94f4f", "#8b5fbf", "#c9a227", "#3aa6b9", "#d6649f"];
const GRIS = "#c9cdd3";

export interface ModeloLeido {
  elementos: ElementoBim[];
  niveles: string[];
  nivelDe: Map<ElementoBim, string>;
  origen: "propiedades" | "altura";
  filas: FilaResumenBim[];
  /** Partidas of each element (by IFCGUID). */
  partidasDe: Map<string, string[]>;
  /** The budget's links of these elements (partida, IFCGUID, quantity, and what is kept when re-saved). */
  asociados: AsociadoBim[];
  /** Each element's properties by IFCGUID, and the models' fields (to measure partidas). */
  registros: Map<string, ObjectRecord>;
  datasets: ModelDataset[];
  /** The models read, with the version the viewer loaded (phase 8). */
  versiones?: { fileId: string; versionId: string; nombre: string }[];
}

/** The same reading with more elements linked (once a person confirms the partidas the AI proposed). */
export function conAsociados(m: ModeloLeido, nuevos: AsociadoBim[]): ModeloLeido {
  // A link that is saved again (new quantity) replaces the old one.
  const k = (a: AsociadoBim) => `${a.itemId}|${a.ifcGuid}`;
  const reemplazos = new Set(nuevos.map(k));
  const asociados = [...m.asociados.filter((a) => !reemplazos.has(k(a))), ...nuevos];
  const partidasDe = new Map<string, string[]>();
  for (const a of asociados) partidasDe.set(a.ifcGuid, [...new Set([...(partidasDe.get(a.ifcGuid) ?? []), a.itemId])]);
  return { ...m, asociados, partidasDe, filas: resumenParaIA(m.elementos, m.niveles, m.nivelDe, asociados) };
}

/**
 * Phase 1 of the BIM sequence: Trimble's own viewer embedded without its
 * toolbar and panels, the models with elements linked to the budget (Revit or
 * IFC) loaded from a list, and what the app reads from them: each element's
 * type, IFCGUID, level (from its properties, or by height) and partidas. The
 * table "Lo que la IA va a recibir" is what phase 2 sends (never prices).
 */
export default function VisorBim({
  api,
  projectId,
  partidaIds,
  nombrePartida,
  onLeido,
  leidoExterno,
  seleccionExterna,
  onSeleccion,
  simulacion4d,
  debajo,
  derecha,
  verTabla = true,
  violeta,
  bajoVisor,
}: {
  api: Pick<PresupuestoApi, "tokenTrimble" | "modelosBim" | "elementosDe" | "carpeta">;
  projectId: string;
  /** The partidas of the activities in scope. */
  partidaIds: string[];
  nombrePartida: (id: string) => string;
  onLeido?: (m: ModeloLeido | null) => void;
  /** A newer reading from outside (after linking elements): the table and colours follow it. */
  leidoExterno?: ModeloLeido | null;
  /** Elements to select in the viewer from outside (a click on an AI proposal); a new object each time. */
  seleccionExterna?: { guids: string[] } | null;
  /** The IFCGUIDs selected in the viewer (by a click there or from a table). */
  onSeleccion?: (guids: string[]) => void;
  /** 4D simulation (phase 3): each element's state on the chosen day; null: off. */
  simulacion4d?: Simulacion4D | null;
  /** Shown right under the viewer's buttons, before the table (the BIM steps and the 4D simulation). */
  debajo?: ReactNode;
  /** Two columns (the assistant's steps): the viewer stays on the left and this goes on the right, with its own scroll. */
  derecha?: ReactNode;
  /** Shows the table of types of element under the right column (two columns only). */
  verTabla?: boolean;
  /** Elements lit in violet (step 2: the family chosen), with what to call them; null: none. */
  violeta?: { guids: string[]; etiqueta: string } | null;
  /** Two columns: shown right under the viewer (step 3's 4D player). */
  bajoVisor?: ReactNode;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const ws = useRef<WorkspaceAPI.WorkspaceAPI | null>(null);
  const conectando = useRef(false);
  const leidoRef = useRef<ModeloLeido | null>(null);
  const [estado, setEstado] = useState("Abriendo el visor de Trimble...");
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const [modelos, setModelos] = useState<ModeloBim[]>([]);
  // The project's models as the viewer lists them (whichever answer arrives last merges both).
  const delVisorRef = useRef<{ id: string; name?: string; versionId?: string }[]>([]);
  const conAsociadosRef = useRef<ModeloBim[]>([]);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [buscar, setBuscar] = useState(false);
  // Models picked from the folders: they stay in the list when the project's list arrives later.
  const buscadosRef = useRef<{ id: string; name: string }[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [leido, setLeido] = useState<ModeloLeido | null>(null);
  const [colorPor, setColorPor] = useState<"nivel" | "partida" | null>(null);
  const [tocado, setTocado] = useState("");
  /** The level shown alone in the viewer (null: everything). */
  const [aislado, setAislado] = useState<string | null>(null);
  const [nivelElegido, setNivelElegido] = useState("");
  /** Rows of the table lit by the viewer's selection (or clicked). */
  const [filasSel, setFilasSel] = useState<number[]>([]);
  /** The row clicked: when the viewer reports the selection it made, only that row stays lit. */
  const filaClic = useRef<number | null>(null);
  leidoRef.current = leido;
  const colorPorRef = useRef(colorPor);
  colorPorRef.current = colorPor;

  // 4D: only the elements whose look changes are repainted, one request at a time (the latest day wins).
  const aplicado = useRef(new Map<string, Visual4D>());
  const siguiente = useRef<Simulacion4D | null | undefined>(undefined);
  const pintando = useRef(false);
  useEffect(() => {
    siguiente.current = simulacion4d ?? null;
    void pintar4D();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simulacion4d]);

  async function pintar4D() {
    if (pintando.current) return;
    pintando.current = true;
    try {
      while (siguiente.current !== undefined) {
        const s = siguiente.current;
        siguiente.current = undefined;
        const v = ws.current?.viewer;
        const m = leidoRef.current;
        if (!v || !m) continue;
        if (!s) {
          if (!aplicado.current.size) continue;
          aplicado.current = new Map();
          await v.setObjectState(undefined, { visible: "reset", color: "reset" }).catch(() => undefined);
          if (colorPorRef.current) await colorear(colorPorRef.current, m);
          continue;
        }
        const cambios = new Map<Visual4D, ElementoBim[]>();
        for (const e of m.elementos) {
          const k = claveElemento(e);
          const st = s.estados.get(k);
          const vis: Visual4D = !st ? "sinProgramar" : st === "pendiente" ? (s.pendiente === "oculto" ? "oculto" : "fantasma") : st;
          if (aplicado.current.get(k) === vis) continue;
          aplicado.current.set(k, vis);
          cambios.set(vis, [...(cambios.get(vis) ?? []), e]);
        }
        for (const [vis, lista] of cambios) await v.setObjectState(selectorDe(lista), ESTILO_4D[vis]).catch(() => undefined);
      }
    } finally {
      pintando.current = false;
    }
  }

  useEffect(() => {
    const m = leidoRef.current;
    if (!seleccionExterna || !m) return;
    const quiero = new Set(seleccionExterna.guids);
    filaClic.current = null;
    void seleccionar(m.elementos.filter((e) => e.guid && quiero.has(e.guid)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seleccionExterna]);

  useEffect(() => {
    if (leidoExterno && leidoExterno !== leidoRef.current) setLeido(leidoExterno);
  }, [leidoExterno]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [ms, asociados] = await Promise.all([
        api.modelosBim?.().catch(() => [] as ModeloBim[]) ?? [],
        partidaIds.length ? api.elementosDe({ itemIds: partidaIds.slice(0, 200) }).catch(() => []) : [],
      ]);
      if (!vivo) return;
      conAsociadosRef.current = ms;
      setModelos(unirModelos(ms, [...delVisorRef.current, ...buscadosRef.current]));
      const sugerido = modeloMasUsado(asociados) ?? ms[0]?.fileId;
      if (sugerido) setElegidos(new Set([sugerido]));
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api]);

  async function ocultarBarras() {
    for (const name of UI_OCULTA) await conLimite(ws.current!.ui.setUI({ name, state: "hidden" }), 10_000, "sin respuesta").catch(() => undefined);
  }

  /** When the embedded page loads: connect, hand over the session, open the project and hide Trimble's toolbar and panels. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current || !api.tokenTrimble) return;
    conectando.current = true;
    try {
      ws.current = await WorkspaceAPI.connect(
        el,
        (evento: string) => {
          if (/session\.?invalid/i.test(evento)) void api.tokenTrimble?.(true).then((t) => (t ? ws.current?.embed.setTokens({ accessToken: t }) : undefined));
          if (evento === "viewer.onSelectionChanged") void alSeleccionar();
        },
        30000
      );
      const token = await api.tokenTrimble();
      if (!token) throw new Error("No hay una sesión de Trimble disponible: recarga Trimble Connect (F5).");
      if (!(await conLimite(ws.current.embed.setTokens({ accessToken: token }), 45_000, "El visor no respondió al entregarle la sesión."))) throw new Error("El visor no aceptó la sesión.");
      if (!(await conLimite(ws.current.embed.init3DViewer({ projectId }), 45_000, "El visor no respondió al abrir el proyecto."))) throw new Error("El visor no abrió el proyecto.");
      await ocultarBarras();
      // Every model of the project, not only the ones with elements linked to partidas.
      const v = ws.current.viewer;
      const [cargados, sinCargar] = await Promise.all([
        conLimite(v.getModels("loaded"), 20_000, "sin respuesta").catch(() => []),
        conLimite(v.getModels("unloaded"), 20_000, "sin respuesta").catch(() => []),
      ]);
      const delVisor = [...(cargados ?? []), ...(sinCargar ?? [])] as { id: string; name?: string; versionId?: string }[];
      delVisorRef.current = delVisor;
      if (delVisor.length) setModelos(unirModelos(conAsociadosRef.current, [...delVisor, ...buscadosRef.current]));
      setListo(true);
      setEstado("Elige los modelos y pulsa «Cargar y leer».");
    } catch (err) {
      setError(message(err));
      setEstado("");
    } finally {
      conectando.current = false;
    }
  }

  /** Loads the chosen models, reads every element and crosses them with the partidas. */
  async function cargarYLeer() {
    const v = ws.current?.viewer;
    if (!v || !elegidos.size) return;
    setOcupado(true);
    setError("");
    setTocado("");
    try {
      setEstado("Cargando los modelos en el visor...");
      await conLimite(v.toggleModel([...elegidos], true, true), 180_000, "El visor no cargó los modelos en 3 minutos.");
      await ocultarBarras();
      const { elementos: fisicos, niveles, nivelDe, origen, asociados, partidasDe, registros, datasets } = await leerElementosModelo(
        v,
        elegidos,
        (id) => modelos.find((x) => x.fileId === id)?.nombre ?? id,
        api,
        setEstado,
      );
      const versiones = [...elegidos].map((fileId) => {
        const x = modelos.find((y) => y.fileId === fileId);
        return { fileId, versionId: x?.versionId ?? "", nombre: x?.nombre ?? fileId };
      });
      const m: ModeloLeido = { elementos: fisicos, niveles, nivelDe, origen, filas: resumenParaIA(fisicos, niveles, nivelDe, asociados), partidasDe, asociados, registros, datasets, versiones };
      setLeido(m);
      onLeido?.(m);
      await colorear("nivel", m);
      setEstado(`${fisicos.length.toLocaleString("es-CO")} elementos en ${niveles.filter((n) => n !== SIN_NIVEL_BIM).length} niveles (${origen === "propiedades" ? "de las propiedades del modelo" : "agrupados por altura"}).`);
    } catch (err) {
      setError(message(err));
      setEstado("");
    } finally {
      setOcupado(false);
    }
  }

  /** Paints the model by level or by partida (grey: no partida), or gives it back its colours. */
  async function colorear(por: "nivel" | "partida" | null, m = leido) {
    const v = ws.current?.viewer;
    if (!v || !m) return;
    await v.setObjectState(undefined, { color: "reset" }).catch(() => undefined);
    setColorPor(por);
    if (!por) return;
    const grupos = new Map<string, ElementoBim[]>();
    const clave = (e: ElementoBim) => (por === "nivel" ? m.nivelDe.get(e) ?? SIN_NIVEL_BIM : (e.guid && m.partidasDe.get(e.guid)?.[0]) || "");
    for (const e of m.elementos) grupos.set(clave(e), [...(grupos.get(clave(e)) ?? []), e]);
    const orden = por === "nivel" ? m.niveles : [...grupos.keys()].filter(Boolean).sort();
    for (const [k, lista] of grupos) {
      const i = orden.indexOf(k);
      const color = !k || k === SIN_NIVEL_BIM ? GRIS : COLORES[i % COLORES.length];
      const porModelo = new Map<string, number[]>();
      for (const e of lista) porModelo.set(e.modelId, [...(porModelo.get(e.modelId) ?? []), e.id]);
      await v.setObjectState({ modelObjectIds: [...porModelo].map(([modelId, objectRuntimeIds]) => ({ modelId, objectRuntimeIds })) }, { color }).catch(() => undefined);
    }
  }

  // Step 2's family in violet: painted over the current colours, selected and framed.
  const violetaAntes = useRef<ElementoBim[]>([]);
  useEffect(() => {
    void (async () => {
      const v = ws.current?.viewer;
      const md = leidoRef.current;
      if (!v || !md) return;
      if (violetaAntes.current.length) {
        await v.setObjectState(selectorDe(violetaAntes.current), { color: "reset" }).catch(() => undefined);
        if (colorPorRef.current) await colorear(colorPorRef.current, md);
      }
      const set = new Set(violeta?.guids ?? []);
      const lista = md.elementos.filter((e) => e.guid && set.has(e.guid));
      violetaAntes.current = lista;
      if (!lista.length) return;
      const selector = selectorDe(lista);
      await v.setObjectState(selector, { color: VIOLETA }).catch(() => undefined);
      await v.setCamera(selector, { animationTime: 400 }).catch(() => undefined);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [violeta]);

  /** Shows only one level's elements (null: everything again). Nothing is written in the model. */
  async function aislar(nivel: string | null) {
    const v = ws.current?.viewer;
    const md = leidoRef.current;
    if (!v || !md) return;
    await v.setObjectState(undefined, { visible: !nivel }).catch(() => undefined);
    if (nivel) {
      const lista = md.elementos.filter((e) => md.nivelDe.get(e) === nivel);
      if (lista.length) {
        const selector = selectorDe(lista);
        await v.setObjectState(selector, { visible: true }).catch(() => undefined);
        await v.setCamera(selector, { animationTime: 400 }).catch(() => undefined);
      }
    }
    setAislado(nivel);
  }

  /** Selects these elements in the viewer and frames them. */
  async function seleccionar(lista: ElementoBim[]) {
    const v = ws.current?.viewer;
    if (!v) return;
    if (!lista.length) {
      await v.setSelection({ modelObjectIds: [] }, "set").catch(() => undefined);
      return;
    }
    const selector = selectorDe(lista);
    await v.setSelection(selector, "set").catch(() => undefined);
    await v.setCamera(selector, { animationTime: 400 }).catch(() => undefined);
  }

  /** A click on a row of the table: its elements get selected in the viewer. */
  function clicFila(i: number) {
    const m = leidoRef.current;
    if (!m) return;
    if (filaClic.current === i && filasSel.length === 1 && filasSel[0] === i) {
      filaClic.current = null;
      setFilasSel([]);
      void seleccionar([]);
      return;
    }
    filaClic.current = i;
    setFilasSel([i]);
    void seleccionar(elementosDeFila(m.elementos, m.filas[i], m.nivelDe, m.partidasDe));
  }

  /** The viewer's selection changed: what it is, and which rows of the table it is in. */
  async function alSeleccionar() {
    const m = leidoRef.current;
    const sel = ((await ws.current?.viewer.getSelection().catch(() => [])) ?? []) as { modelId: string; objectRuntimeIds?: number[] }[];
    if (!m) return;
    const ids = new Set(sel.flatMap((s) => (s.objectRuntimeIds ?? []).map((id) => `${s.modelId}|${id}`)));
    const elegidos = m.elementos.filter((e) => ids.has(`${e.modelId}|${e.id}`));
    onSeleccion?.(elegidos.map((e) => e.guid).filter((g): g is string => !!g));
    if (filaClic.current !== null) {
      // The selection a row click made: keep just that row.
      filaClic.current = null;
    } else {
      setFilasSel(filasDeElementos(m.filas, elegidos, m.nivelDe, m.partidasDe));
    }
    if (elegidos.length !== 1) return setTocado(elegidos.length ? `${elegidos.length} elementos seleccionados` : "");
    const e = elegidos[0];
    const partidas = (e.guid && m.partidasDe.get(e.guid)) || [];
    setTocado(`${e.clase || "Elemento"} · ${e.nombre || "(sin nombre)"} · ${m.nivelDe.get(e)} · ${partidas.length ? partidas.map(nombrePartida).join("; ") : "sin partida asociada"}`);
  }

  const leyenda = leido && colorPor ? (colorPor === "nivel" ? leido.niveles : [...new Set(leido.filas.map((f) => f.partida).filter((p): p is string => !!p))].sort()) : [];

  const modelosBarra = (
    <div className={derecha !== undefined ? m.asisModelos : undefined} style={derecha !== undefined ? undefined : { display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
      <strong>Modelos:</strong>
      {modelos.length === 0 && <span style={{ color: "var(--tc-gray-500)" }}>{listo ? (api.carpeta ? "Ninguno en la lista: búsquelos en las carpetas del proyecto con «📁 Buscar modelos…»." : "El proyecto no tiene modelos que el visor pueda abrir.") : "Buscando los modelos del proyecto..."}</span>}
      {modelos.map((m) => (
        <label key={m.fileId} style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input
            type="checkbox"
            disabled={ocupado}
            checked={elegidos.has(m.fileId)}
            onChange={(e) =>
              setElegidos((s) => {
                const x = new Set(s);
                if (e.target.checked) x.add(m.fileId);
                else x.delete(m.fileId);
                return x;
              })
            }
          />
          {m.nombre} <span style={{ color: "var(--tc-gray-500)" }}>{m.elementos ? `(${m.elementos} asociados)` : "(sin asociar)"}</span>
        </label>
      ))}
      {api.carpeta && (
        <button type="button" style={boton} disabled={!listo || ocupado} onClick={() => setBuscar(true)} title="Recorrer las carpetas del proyecto y elegir los modelos BIM (IFC, Revit, Tekla, etc.) que se cargan en este visor">
          📁 Buscar modelos…
        </button>
      )}
      <button type="button" style={boton} disabled={!listo || ocupado || !elegidos.size} onClick={() => void cargarYLeer()}>
        {ocupado ? "Leyendo..." : "Cargar y leer"}
      </button>
      {listo && (
        <button type="button" style={boton} onClick={() => void ocultarBarras()} title="Si Trimble volvió a mostrar sus barras o paneles">
          Ocultar barras
        </button>
      )}
    </div>
  );
  const ventanaModelos = (
    <>
      {buscar && api.carpeta && (
        <ElegirModelos
          api={{ carpeta: api.carpeta }}
          cargados={elegidos}
          onElegir={(lista) => {
            setBuscar(false);
            if (!lista.length) return;
            // The chosen files join the list, checked, ready for «Cargar y leer».
            const nuevos = lista.map((x) => ({ id: x.id, name: x.nombre }));
            buscadosRef.current = [...buscadosRef.current, ...nuevos];
            setModelos((ms) => unirModelos(ms, nuevos));
            setElegidos((e) => new Set([...e, ...lista.map((x) => x.id)]));
            setEstado(`${lista.length === 1 ? lista[0].nombre : `${lista.length} modelos`} en la lista: pulse «Cargar y leer».`);
          }}
          onClose={() => setBuscar(false)}
        />
      )}
    </>
  );

  if (derecha !== undefined) {
    const etiqueta = tocado
      ? tocado
      : violeta?.guids.length
        ? violeta.etiqueta
      : simulacion4d
        ? "Simulación 4D"
        : colorPor === "nivel"
          ? "Colores por nivel"
          : colorPor === "partida"
            ? "Colores por partida (gris: sin partida)"
            : "Selección: lo que elija en la tabla o en una propuesta de la IA";
    const niveles = leido ? leido.niveles.filter((n) => n !== SIN_NIVEL_BIM) : [];
    const nivel = nivelElegido && niveles.includes(nivelElegido) ? nivelElegido : niveles[0] ?? "";
    return (
      <div className={m.asisCuerpo}>
        <div className={m.asisIzq}>
          {modelosBarra}
          {error && <Notice kind="error">{error}</Notice>}
          {estado && <span className={m.asisAviso}>{estado}</span>}
          {ventanaModelos}
          <div className={m.asisSeg} role="group" aria-label="Qué iluminar en el modelo">
            <button type="button" aria-pressed={colorPor === "nivel"} disabled={!leido || !!simulacion4d} onClick={() => void colorear("nivel")}>
              Por nivel
            </button>
            <button type="button" aria-pressed={colorPor === "partida"} disabled={!leido || !!simulacion4d} onClick={() => void colorear("partida")}>
              Por partida
            </button>
            <button type="button" aria-pressed={!!leido && colorPor === null} disabled={!leido || !!simulacion4d} onClick={() => void colorear(null)} title="Sin colores: se ve iluminado lo que elija en las tablas o en las propuestas de la IA">
              Selección IA
            </button>
          </div>
          <iframe ref={marco} src={URL_VISOR_INCRUSTADO} onLoad={() => void conectar()} title="Visor 3D" className={m.asisVisor} allow="fullscreen" />
          <div className={m.asisEtiqueta} title={etiqueta}>
            Iluminado: <b>{etiqueta}</b>
          </div>
          {bajoVisor}
          {leido && (
            <div className={m.asisFila}>
              {niveles.length > 0 && !aislado && (
                <select value={nivel} onChange={(e) => setNivelElegido(e.target.value)} style={baseInput} aria-label="Nivel a aislar">
                  {niveles.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              )}
              {niveles.length > 0 && (
                <button type="button" style={boton} onClick={() => void aislar(aislado ? null : nivel)} title={aislado ? "Volver a ver todo el modelo" : "Ver solo los elementos de este nivel"}>
                  {aislado ? `Ver todo (aislado: ${aislado})` : `Aislar ${nivel}`}
                </button>
              )}
            </div>
          )}
          {leido && (
            <>
            {simulacion4d ? (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                <strong>Simulación 4D:</strong>
                <Muestra color="#d8dde6" borde texto="Construido (sus colores)" />
                <Muestra color={NARANJA} texto="En ejecución" />
                <Muestra color="rgba(150,160,175,0.3)" texto={simulacion4d.pendiente === "oculto" ? "Por construir (oculto)" : "Por construir (transparente)"} />
                <Muestra color="rgba(190,190,190,0.45)" texto="Sin actividad en la programación" />
              </div>
            ) : (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" style={{ ...boton, ...(colorPor === "nivel" ? activo : {}) }} onClick={() => void colorear("nivel")}>
                Colorear por nivel
              </button>
              <button type="button" style={{ ...boton, ...(colorPor === "partida" ? activo : {}) }} onClick={() => void colorear("partida")} title="Gris: sin partida asociada">
                Colorear por partida
              </button>
              <button type="button" style={boton} onClick={() => void colorear(null)}>
                Quitar colores
              </button>
            </div>
            )}
            {!simulacion4d && leyenda.length > 0 && (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                {leyenda.map((k, i) => (
                  <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, background: k === SIN_NIVEL_BIM ? GRIS : COLORES[i % COLORES.length] }} />
                    {colorPor === "nivel" ? k : nombrePartida(k)}
                  </span>
                ))}
                {colorPor === "partida" && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 10, height: 10, background: GRIS }} /> Sin partida
                  </span>
                )}
              </div>
            )}
            </>
          )}
        </div>
        <div className={m.asisDer}>
          {derecha}
          {leido && verTabla && <TablaResumen leido={leido} nombrePartida={nombrePartida} marcadas={filasSel} onClic={clicFila} />}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, border: `1px solid ${C.border}`, padding: 10, background: "#fff" }}>
      {modelosBarra}
      {error && <Notice kind="error">{error}</Notice>}
      {estado && <span style={{ fontSize: 13, color: "var(--tc-gray-700)" }}>{estado}</span>}
      {ventanaModelos}
      <iframe ref={marco} src={URL_VISOR_INCRUSTADO} onLoad={() => void conectar()} title="Visor 3D" style={{ width: "100%", height: 460, border: `1px solid ${C.border}`, background: "#eef1f5" }} allow="fullscreen" />
      {tocado && <div style={{ fontSize: 12.5 }}>👆 {tocado}</div>}
      {leido && (
        <>
          {simulacion4d ? (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
              <strong>Simulación 4D:</strong>
              <Muestra color="#d8dde6" borde texto="Construido (sus colores)" />
              <Muestra color={NARANJA} texto="En ejecución" />
              <Muestra color="rgba(150,160,175,0.3)" texto={simulacion4d.pendiente === "oculto" ? "Por construir (oculto)" : "Por construir (transparente)"} />
              <Muestra color="rgba(190,190,190,0.45)" texto="Sin actividad en la programación" />
            </div>
          ) : (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" style={{ ...boton, ...(colorPor === "nivel" ? activo : {}) }} onClick={() => void colorear("nivel")}>
              Colorear por nivel
            </button>
            <button type="button" style={{ ...boton, ...(colorPor === "partida" ? activo : {}) }} onClick={() => void colorear("partida")} title="Gris: sin partida asociada">
              Colorear por partida
            </button>
            <button type="button" style={boton} onClick={() => void colorear(null)}>
              Quitar colores
            </button>
          </div>
          )}
          {!simulacion4d && leyenda.length > 0 && (
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
              {leyenda.map((k, i) => (
                <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 10, height: 10, background: k === SIN_NIVEL_BIM ? GRIS : COLORES[i % COLORES.length] }} />
                  {colorPor === "nivel" ? k : nombrePartida(k)}
                </span>
              ))}
              {colorPor === "partida" && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 10, height: 10, background: GRIS }} /> Sin partida
                </span>
              )}
            </div>
          )}
          {debajo}
          <TablaResumen leido={leido} nombrePartida={nombrePartida} marcadas={filasSel} onClic={clicFila} />
        </>
      )}
    </div>
  );
}

export interface Simulacion4D {
  /** By element key (model|runtime id); elements missing have no scheduled activity. */
  estados: Map<string, Estado4D>;
  /** What is still to be built: hidden, or a transparent ghost. */
  pendiente: "oculto" | "transparente";
}

type Visual4D = "hecho" | "curso" | "oculto" | "fantasma" | "sinProgramar";
const VIOLETA = "#7C3AED";
const NARANJA = "#F28C28";
const ESTILO_4D: Record<Visual4D, { visible?: boolean; color?: string | { r: number; g: number; b: number; a: number } }> = {
  hecho: { visible: true, color: "reset" },
  curso: { visible: true, color: NARANJA },
  oculto: { visible: false },
  fantasma: { visible: true, color: { r: 150, g: 160, b: 175, a: 45 } },
  sinProgramar: { visible: true, color: { r: 190, g: 190, b: 190, a: 70 } },
};

function Muestra({ color, texto, borde }: { color: string; texto: string; borde?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span style={{ width: 10, height: 10, background: color, border: borde ? "1px solid #8a94a6" : undefined }} />
      {texto}
    </span>
  );
}

/** "Lo que la IA va a recibir": per level, bottom to top, the partidas and the elements without one. */
function TablaResumen({ leido, nombrePartida, marcadas, onClic }: { leido: ModeloLeido; nombrePartida: (id: string) => string; marcadas: number[]; onClic: (i: number) => void }) {
  const cuerpo = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    // The first lit row comes into view (when the selection comes from the viewer).
    if (marcadas.length) cuerpo.current?.children[marcadas[0]]?.scrollIntoView({ block: "nearest" });
  }, [marcadas]);
  const sinPartida = leido.filas.filter((f) => !f.partida).reduce((s, f) => s + f.elementos, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <strong style={{ fontSize: 13.5 }}>Lo que la IA va a recibir</strong>
      <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>
        Niveles de abajo hacia arriba ({leido.origen === "propiedades" ? "según las propiedades del modelo" : "agrupados por la altura donde empieza cada elemento"}), las partidas con sus elementos y cantidades en cada
        uno{sinPartida ? `, y ${sinPartida} elemento(s) sin partida por tipo (la IA propondrá su partida y tú la confirmas)` : ""}. Sin precios. Toca un renglón para
        seleccionar sus elementos en el visor; toca un elemento en el visor y se marca su renglón.
      </span>
      <div style={{ maxHeight: 300, overflow: "auto", border: `1px solid ${C.border}` }}>
        <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr style={{ position: "sticky", top: 0, background: "#f3f4f6" }}>
              <th style={th}>Nivel</th>
              <th style={th}>Partida (o tipo de elemento sin partida)</th>
              <th style={{ ...th, width: 90 }}>Elementos</th>
              <th style={{ ...th, width: 110 }}>Cantidad</th>
            </tr>
          </thead>
          <tbody ref={cuerpo}>
            {leido.filas.map((f, i) => (
              <tr
                key={i}
                onClick={() => onClic(i)}
                aria-selected={marcadas.includes(i)}
                title="Seleccionar sus elementos en el visor"
                style={{ color: f.partida ? undefined : "#7a5300", cursor: "pointer", background: marcadas.includes(i) ? "#fff3b0" : undefined }}
              >
                <td style={td}>{f.nivel}</td>
                <td style={td}>{f.partida ? nombrePartida(f.partida) : `${f.clase || "Elemento"} (sin partida)`}</td>
                <td style={{ ...td, textAlign: "right" }}>{f.elementos}</td>
                <td style={{ ...td, textAlign: "right" }}>{f.cantidad === null ? "—" : fmt(f.cantidad, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const boton = { ...baseInput, cursor: "pointer", fontSize: 13 };
const activo = { background: "#e8f0fe", borderColor: "#0b57d0" };
const th = { padding: "5px 6px", textAlign: "left" as const, borderBottom: `1px solid ${C.border}` };
const td = { padding: "4px 6px", borderBottom: `1px solid ${C.grid}` };
