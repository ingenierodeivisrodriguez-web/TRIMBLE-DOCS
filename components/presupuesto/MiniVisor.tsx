"use client";

import { useEffect, useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { CameraMode } from "trimble-connect-workspace-api";
import { buildDataset, type ModelDataset, type ObjectRecord, type RawObject } from "../../lib/graficos/modelData";
import { readSelection } from "../../lib/propiedades/selection";
import { medir } from "../../lib/presupuesto/actividadElementos";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { columnasMemoria, memoriaDe } from "../../lib/presupuesto/memoria";
import { modelosDe, planDesvincular, planVincular, type PlanDesvincular } from "../../lib/presupuesto/miniVisor";
import type { ElementoVinculado } from "../../lib/presupuesto/types";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { conLimite, UI_OCULTA, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import m from "./modus.module.css";
import { ConfirmDialog } from "./SimpleDialogs";
import { message } from "./ui";

/** Trimble blue for the partida's elements. */
const AZUL = { r: 0, g: 99, b: 163, a: 255 };

type Sel = { modelId: string; objectRuntimeIds?: number[] }[];

/** For the browser test page only: a stand-in for Trimble's viewer (the real one only opens inside Trimble Connect). */
export const visorDePrueba: { conectar: null | ((alEvento: (evento: string) => void) => Promise<WorkspaceAPI.WorkspaceAPI>) } = { conectar: null };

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
  canEdit,
  onCambio,
}: {
  api: Pick<PresupuestoApi, "tokenTrimble" | "elementosDe" | "guardarElementos" | "getResumen" | "getEstado">;
  projectId: string;
  itemId: string;
  /** "4.1 SUMINISTRO DE CONCRETO", for messages. */
  nombre: string;
  canEdit: boolean;
  /** The partida's elements changed: the table's quantities are read again. */
  onCambio: () => void;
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
  const [seleccionados, setSeleccionados] = useState(0);
  const [confirmar, setConfirmar] = useState<PlanDesvincular | null>(null);
  const aisladoRef = useRef(aislado);
  aisladoRef.current = aislado;

  async function ocultarBarras() {
    for (const name of UI_OCULTA) await conLimite(ws.current!.ui.setUI({ name, state: "hidden" }), 10_000, "sin respuesta").catch(() => undefined);
  }

  async function contarSeleccion() {
    const sel = ((await ws.current?.viewer.getSelection().catch(() => [])) ?? []) as Sel;
    setSeleccionados(sel.reduce((s, g) => s + (g.objectRuntimeIds?.length ?? 0), 0));
  }

  /** When the embedded page loads: connect, hand over the session, open the project, hide Trimble's bars. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current || !api.tokenTrimble) return;
    conectando.current = true;
    try {
      ws.current = await (visorDePrueba.conectar ?? ((cb: (evento: string) => void) => WorkspaceAPI.connect(el, cb, 30000)))(
        (evento: string) => {
          if (/session\.?invalid/i.test(evento)) void api.tokenTrimble?.(true).then((t) => (t ? ws.current?.embed.setTokens({ accessToken: t }) : undefined));
          if (evento === "viewer.onSelectionChanged") void contarSeleccion();
        }
      );
      const token = await api.tokenTrimble();
      if (!token) throw new Error("No hay una sesión de Trimble disponible: recargue Trimble Connect (F5).");
      if (!(await conLimite(ws.current.embed.setTokens({ accessToken: token }), 45_000, "El visor no respondió al entregarle la sesión."))) throw new Error("El visor no aceptó la sesión.");
      if (!(await conLimite(ws.current.embed.init3DViewer({ projectId }), 45_000, "El visor no respondió al abrir el proyecto."))) throw new Error("El visor no abrió el proyecto.");
      await ocultarBarras();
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
      await pintar(ub.porModelo, true);
      const faltan = ub.noEncontrados + ub.sinModelo;
      setEstado(
        `${ub.encontrados.toLocaleString("es-CO")} de ${vinc.length.toLocaleString("es-CO")} elementos en azul.` +
          (faltan ? ` ${faltan.toLocaleString("es-CO")} no están en los modelos de esta versión.` : "")
      );
    } catch (err) {
      if (!vigente()) return;
      setError(message(err));
      setEstado("");
    }
  }

  /** Blue for the partida's elements; with «Aislar», the rest hidden. */
  async function pintar(porModelo: Map<string, number[]>, encuadrar: boolean) {
    const v = ws.current?.viewer;
    if (!v || !porModelo.size) return;
    const s = selector(porModelo);
    if (aisladoRef.current) {
      await v.setObjectState(undefined, { visible: false }).catch(() => undefined);
      await v.setObjectState(s, { visible: true }).catch(() => undefined);
    }
    await v.setObjectState(s, { color: AZUL }).catch(() => undefined);
    if (encuadrar) await v.setCamera(s, { animationTime: 400 }).catch(() => undefined);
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

  /** The viewer's selection, each element with its IFCGUID (and its properties when they're needed to measure). */
  async function leerSeleccion(conPropiedades: boolean) {
    const v = ws.current!.viewer;
    const sel = ((await v.getSelection().catch(() => [])) ?? []) as Sel;
    if (!sel.some((g) => g.objectRuntimeIds?.length)) return null;
    return readSelection(v, sel, (hechos, total) => setEstado(`Leyendo la selección: ${hechos} de ${total}...`), { keepProperties: conPropiedades });
  }

  async function vincular() {
    if (!ws.current) return;
    setOcupado(true);
    setNota("");
    setError("");
    try {
      const r = await leerSeleccion(true);
      if (!r) return setNota("Seleccione primero en el visor los elementos que quiere vincular a la partida.");
      const plan = planVincular(
        r.elements.map((e) => e.resolution.guid),
        vinculados
      );
      const partes: string[] = [];
      if (plan.anadir.length) {
        // Each new element measured as the partida measures (its field or formula), with its memoria columns.
        const [resumen, estadoApp] = await Promise.all([api.getResumen(), api.getEstado()]);
        const medicion = resumen.mediciones.find((x) => x.itemId === itemId) ?? null;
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
        for (const [fileId, x] of porModelo) {
          const ds = buildDataset(fileId, x.nombre, x.raws);
          ds.records.forEach((rec, i) => {
            registros.set(x.guids[i], rec);
            datasetDe.set(x.guids[i], ds);
          });
        }
        const upsert = plan.anadir.map((g) => {
          const ds = datasetDe.get(g);
          return {
            ifcGuid: g,
            modelId: modeloDe.get(g)!,
            cantidad: medicion ? medir(registros.get(g), medicion.campo, medicion.formula) : null,
            memoria: ds ? memoriaDe(ds, registros.get(g), cols) : null,
          };
        });
        await api.guardarElementos(itemId, upsert, []);
        partes.push(`Se vincularon ${upsert.length} elemento(s) a ${nombre}.`);
      }
      if (plan.yaEstaban) partes.push(`${plan.yaEstaban} ya estaban vinculados y se dejaron como estaban.`);
      if (plan.sinGuid) partes.push(`${plan.sinGuid} no tienen IFCGUID y no se pueden vincular.`);
      setNota(partes.join(" "));
      if (plan.anadir.length) {
        onCambio();
        await mostrarPartida();
      } else setEstado("");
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
      await api.guardarElementos(itemId, [], plan.quitar);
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
  return (
    <div className={m.visorCaja}>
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
        {canEdit && (
          <>
            <span className={m.sep} />
            <button type="button" className={m.visorBtn} disabled={!listo || ocupado} onClick={() => void vincular()} title="Vincular a la partida los elementos seleccionados en el visor">
              ＋ Vincular
            </button>
            <button type="button" className={m.visorBtn} disabled={!listo || ocupado || !vinculados.length} onClick={() => void prepararDesvincular()} title="Quitar de la partida los elementos seleccionados en el visor">
              − Desvincular
            </button>
          </>
        )}
      </div>
      {listo && seleccionados > 0 && <div className={m.visorEstado}>{seleccionados.toLocaleString("es-CO")} elemento(s) seleccionados en el visor.</div>}
      {estado && <div className={m.visorEstado}>{estado}</div>}
      {nota && <div className={m.visorNota}>{nota}</div>}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {confirmar && (
        <ConfirmDialog title="Quitar elementos de la partida" confirmLabel="Quitar" danger onConfirm={() => void desvincular(confirmar)} onClose={() => setConfirmar(null)}>
          ¿Quitar {confirmar.quitar.length} elemento(s) de <b>{nombre}</b>? Si el metrado sale del modelo, bajará.
          {confirmar.conAvance > 0 && ` ${confirmar.conAvance} elemento(s) seleccionados ya están ejecutados y se conservan.`}
          {confirmar.ajenos > 0 && ` ${confirmar.ajenos} no son de esta partida y no se tocan.`}
        </ConfirmDialog>
      )}
    </div>
  );
}
