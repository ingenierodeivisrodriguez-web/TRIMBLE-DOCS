"use client";

import { CSSProperties, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { ModelSpec } from "trimble-connect-workspace-api";
import { Auditado, auditar, EntradaAuditoria, ObjetoAuditado, RevisionParametro } from "../../lib/loin/auditoria";
import { clasificar, ModeloLeido, ResultadoClasificacion } from "../../lib/loin/clasificacion";
import type { LoinApi } from "../../lib/loin/client";
import { exportarAuditoriaExcel, exportarAuditoriaPdf, imagenesParaPdf } from "../../lib/loin/exportarAuditoria";
import { leerModelo, selectorDe, VisorLoin } from "../../lib/loin/lecturaVisor";
import { etapasOrdenadas, fechaCorta, indiceCeldas } from "../../lib/loin/matriz";
import { exigidosHasta } from "../../lib/loin/ndi";
import type { Auditoria, ElementosResponse, EstadoResponse, Excepcion, MatrizResponse, Parametro, Solicitud, VisorResponse } from "../../lib/loin/types";
import { LEYENDA, objetosPorColor, objetoSeleccionado, SeleccionVisor, textoCorreccion, textoExigencia, textoFalla } from "../../lib/loin/vistaAuditoria";
import { fecha } from "../../lib/presupuesto/format";
import { conLimite, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import type { Responsable } from "../../lib/propiedades/types";
import { isoToDisplay } from "../../lib/propiedades/values";
import { C, message, Notice } from "../presupuesto/ui";
import { abrirVisorIncrustado, ocultarBarras } from "../presupuesto/visorConexion";
import { JustificarExcepcionDialog, SolicitarCorreccionDialog } from "./DialogosAuditoria";
import { ayuda, botonPrincipal, botonSecundario, linkBtn, select } from "./estilos";
import { Icono } from "./iconos";
import LeyendaAuditoria from "./LeyendaAuditoria";
import PanelObjeto, { Marca } from "./PanelObjeto";
import { useAngosto } from "./useAngosto";

/** What the audit reads from the server; fetched again on every "Auditar". */
export interface DatosAuditorias {
  auditorias: Auditoria[];
  excepciones: Excepcion[];
  solicitudes: Solicitud[];
  matriz: MatrizResponse;
  elems: ElementosResponse;
  visor: VisorResponse;
}

type Nota = { kind: "info" | "warning" | "error"; text: string };
/** The audit on screen: what was read and with what, to calculate it again when a failure is accepted. */
interface Base {
  modelos: ModeloLeido[];
  clasificacion: ResultadoClasificacion;
  entrada: Omit<EntradaAuditoria, "excepciones">;
}

const n = (x: number) => x.toLocaleString("es");
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plural = (x: number, uno: string, varios: string) => `${n(x)} ${x === 1 ? uno : varios}`;
const TRES_MINUTOS = 180_000;

/**
 * "Visor 3D de Auditoría": Trimble's viewer with the models painted by audit
 * state, their legend, and the panel of the audit and the selected object
 * (what fails, asking for its correction, justifying an exception). It only
 * reads the models: nothing is written in them.
 */
export default function AuditoriaVisor({
  api,
  projectId,
  proyecto,
  estado,
  parametros,
  datos,
  visible,
  subnavegacion,
  onRecargar,
  onDatos,
  onGuardada,
}: {
  api: LoinApi;
  projectId: string;
  proyecto: string;
  estado: EstadoResponse;
  parametros: Parametro[];
  datos: DatosAuditorias;
  visible: boolean;
  /** The tab's sections, at the left of what to audit. */
  subnavegacion: ReactNode;
  /** Reads everything again and returns it. */
  onRecargar: () => Promise<DatosAuditorias>;
  onDatos: (cambio: Partial<Pick<DatosAuditorias, "excepciones" | "solicitudes">>) => void;
  onGuardada: (a: Auditoria) => void;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const ws = useRef<WorkspaceAPI.WorkspaceAPI | null>(null);
  const conectando = useRef(false);
  const cancelar = useRef(false);
  const leidos = useRef(new Map<string, { versionId: string | null; modelo: ModeloLeido }>());
  const [intento, setIntento] = useState(0);
  const [listo, setListo] = useState(false);
  const [errorVisor, setErrorVisor] = useState("");
  const [etapaId, setEtapaId] = useState("");
  /** null: all of them. */
  const [discSel, setDiscSel] = useState<Set<string> | null>(null);
  const [modSel, setModSel] = useState<Set<string> | null>(null);
  const [paso, setPaso] = useState<{ texto: string; hechos: number; total: number; cancelable: boolean } | null>(null);
  const [base, setBase] = useState<Base | null>(null);
  const [auditado, setAuditado] = useState<Auditado | null>(null);
  const [guardada, setGuardada] = useState("");
  const [busy, setBusy] = useState("");
  const [nota, setNota] = useState<Nota | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionVisor>([]);
  const [leyenda, setLeyenda] = useState(true);
  const [mostrar, setMostrar] = useState(true);
  const [dialogo, setDialogo] = useState<{ tipo: "corregir" | "justificar"; objeto: ObjetoAuditado; modelo: string; r: RevisionParametro } | null>(null);
  const ultima = useRef<{ responsable: Responsable; fecha: string } | null>(null);
  const angosto = useAngosto(1000);

  const etapas = useMemo(() => etapasOrdenadas(datos.matriz.etapas), [datos.matriz]);
  // The first stage that asks for information, until one is chosen.
  const etapaElegida = etapas.find((e) => e.id === etapaId) ?? etapas.find((e) => datos.matriz.celdas.some((c) => c.etapaId === e.id && c.ndi !== null)) ?? etapas[0] ?? null;
  const catalogo = useMemo(() => new Map(parametros.map((p) => [p.id, p])), [parametros]);
  const alcance = useMemo(() => alcanceDe(datos, discSel, modSel), [datos, discSel, modSel]);
  const colores = useMemo(() => (auditado ? objetosPorColor(auditado) : null), [auditado]);
  const seleccionado = useMemo(() => (base ? objetoSeleccionado(seleccion, base.modelos) : null), [seleccion, base]);
  const ocupado = !!paso || !!busy;

  /** When the embedded page loads: connects, hands over the session and opens the project. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current) return;
    conectando.current = true;
    try {
      ws.current = await abrirVisorIncrustado(el, projectId, api.tokenTrimble, (evento) => {
        if (evento === "viewer.onSelectionChanged") void leerSeleccion();
      });
      setListo(true);
    } catch (err) {
      setErrorVisor(message(err));
    }
    conectando.current = false;
  }

  async function leerSeleccion() {
    const s = await ws.current?.viewer.getSelection().catch(() => []);
    setSeleccion((s ?? []) as SeleccionVisor);
  }

  /** What is on screen no longer answers to what was chosen above. */
  function limpiar() {
    if (!auditado) return;
    setAuditado(null);
    setBase(null);
    setGuardada("");
    void ws.current?.viewer.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => {});
  }

  /** Opens the chosen models (and closes the ones that aren't). */
  async function abrirModelos(v: WorkspaceAPI.WorkspaceAPI["viewer"], ids: string[]): Promise<ModelSpec[]> {
    const cargados = async () => (await v.getModels("loaded").catch(() => [])) ?? [];
    const antes = await cargados();
    const sobran = antes.filter((m) => !ids.includes(m.id)).map((m) => m.id);
    const faltan = ids.filter((id) => !antes.some((m) => m.id === id));
    if (sobran.length) {
      await conLimite(v.toggleModel(sobran, false), 60_000, "sin respuesta").catch(() => {});
    }
    // An object's number in the viewer may change every time its model opens: read it again.
    for (const id of [...sobran, ...faltan]) leidos.current.delete(id);
    if (faltan.length) {
      const abrir = (lista: string[]) => conLimite(v.toggleModel(lista, true, true), TRES_MINUTOS, "El visor no abrió los modelos en 3 minutos.");
      try {
        await abrir(faltan);
      } catch (err) {
        if (faltan.length === 1) throw err;
        // One that can't open (deleted, no access) must not stop the others.
        for (const id of faltan) await abrir([id]).catch(() => {});
      }
      await ocultarBarras(ws.current!);
    }
    return (await cargados()).filter((m) => ids.includes(m.id));
  }

  /** Every object of the models (each one is read once while it stays open); null when cancelled. */
  async function leerModelos(v: WorkspaceAPI.WorkspaceAPI["viewer"], specs: ModelSpec[]): Promise<ModeloLeido[] | null> {
    const out: ModeloLeido[] = [];
    for (const [i, spec] of specs.entries()) {
      const versionId = spec.versionId ?? null;
      const ya = leidos.current.get(spec.id);
      if (ya && ya.versionId === versionId) {
        out.push(ya.modelo);
        continue;
      }
      const texto = `Leyendo ${spec.name ?? spec.id}${specs.length > 1 ? ` (${i + 1} de ${specs.length})` : ""}`;
      let modelo: ModeloLeido | null = null;
      // A model just opened may still answer that it has no objects.
      for (let vez = 0; vez < 6; vez++) {
        if (vez) await espera(1500);
        setPaso({ texto, hechos: 0, total: 0, cancelable: true });
        modelo = await leerModelo(v as unknown as VisorLoin, spec, (hechos, total) => setPaso({ texto, hechos, total, cancelable: true }), () => cancelar.current);
        if (!modelo || cancelar.current) return null;
        if (modelo.objetos.length) break;
      }
      if (modelo!.objetos.length) leidos.current.set(spec.id, { versionId, modelo: modelo! });
      out.push(modelo!);
    }
    return out;
  }

  async function pintar(a: Auditado) {
    const v = ws.current?.viewer;
    if (!v) return;
    await v.setObjectState(undefined, { color: "reset", visible: "reset" }).catch(() => {});
    const grupos = objetosPorColor(a);
    for (const l of LEYENDA) {
      const { cantidad, porModelo } = grupos[l.id];
      if (cantidad) await v.setObjectState(selectorDe(porModelo), l.id === "sin_requisito" ? { color: l.color, visible: mostrar } : { color: l.color });
    }
  }

  async function auditarAhora() {
    const v = ws.current?.viewer;
    if (!v) return;
    cancelar.current = false;
    setNota(null);
    setPaso({ texto: "Leyendo los requisitos…", hechos: 0, total: 0, cancelable: false });
    try {
      const d = await onRecargar();
      const etapa = d.matriz.etapas.find((e) => e.id === etapaElegida?.id && e.activo);
      const { modelos, disciplinas } = alcanceDe(d, discSel, modSel);
      const elegidos = modelos.filter((m) => m.elegido).map((m) => m.fileId);
      if (!etapa) return setNota({ kind: "warning", text: "Elige la etapa que se audita." });
      if (elegidos.length === 0) return setNota({ kind: "warning", text: "Elige al menos un modelo y una de sus disciplinas." });
      setPaso({ texto: elegidos.length === 1 ? "Abriendo el modelo…" : `Abriendo ${elegidos.length} modelos…`, hechos: 0, total: 0, cancelable: false });
      const specs = await abrirModelos(v, elegidos);
      const noAbiertos = modelos.filter((m) => m.elegido && !specs.some((s) => s.id === m.fileId)).map((m) => m.nombre);
      if (specs.length === 0) return setNota({ kind: "error", text: `El visor no abrió ${noAbiertos.join(", ")}. Puede que ya no esté en el proyecto o que no tengas permiso para verlo.` });
      const modelosLeidos = await leerModelos(v, specs);
      if (!modelosLeidos) return setNota({ kind: "info", text: "Lectura cancelada: la auditoría no se hizo." });
      setPaso({ texto: "Revisando y pintando…", hechos: 0, total: 0, cancelable: false });
      const clasificacion = clasificar(modelosLeidos, new Map(d.visor.modelos.map((m) => [m.fileId, m.disciplinaIds])), d.elems.disciplinas, d.elems.elementos, new Map(d.visor.asociaciones.map((a) => [a.ifcGuid, a.elementoId])));
      const nueva: Base = {
        modelos: modelosLeidos,
        clasificacion,
        entrada: {
          proyecto,
          etapa,
          modelos: modelosLeidos,
          versiones: new Map(specs.map((m) => [m.id, m.versionId ?? null])),
          clasificacion,
          disciplinas: d.elems.disciplinas,
          elementos: d.elems.elementos,
          catalogo,
          celdas: indiceCeldas(d.matriz.celdas),
          valoresBasura: estado.config.valoresBasura,
          umbralAmarillo: estado.config.umbralAmarillo,
          disciplinaIds: discSel && new Set(disciplinas.filter((x) => x.elegida).map((x) => x.id)),
        },
      };
      const a = auditar({ ...nueva.entrada, excepciones: vigentes(d.excepciones, etapa.id) });
      setBase(nueva);
      setAuditado(a);
      setGuardada("");
      await pintar(a);
      const vacios = modelosLeidos.filter((m) => m.objetos.length === 0).map((m) => m.nombre);
      const avisos = [
        noAbiertos.length ? `No se abrió ${noAbiertos.join(", ")}: puede que ya no esté en el proyecto o que no tengas permiso para verlo.` : "",
        vacios.length ? `El visor no entregó objetos de ${vacios.join(", ")}.` : "",
        a.detalle.size === 0 ? "Ningún objeto de estos modelos tiene información exigida en esta etapa: revisa la Matriz LOIN y las reglas de los elementos." : "",
      ].filter(Boolean);
      if (avisos.length) setNota({ kind: "warning", text: avisos.join(" ") });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setPaso(null);
    }
  }

  async function alternarNoRequeridos(ver: boolean) {
    setMostrar(ver);
    const porModelo = colores?.sin_requisito.porModelo;
    if (porModelo?.size) await ws.current?.viewer.setObjectState(selectorDe(porModelo), { visible: ver }).catch((err) => setNota({ kind: "error", text: message(err) }));
  }

  async function guardar() {
    if (!auditado) return;
    setNota(null);
    setBusy("Guardando la auditoría…");
    try {
      const a = await api.guardarAuditoria(auditado.informe, "", (hechas, total) => setBusy(`Guardando la auditoría: ${hechas} de ${total} partes…`));
      setGuardada(a.creada);
      onGuardada(a);
    } catch (err) {
      setNota({ kind: "error", text: `No se terminó de guardar: ${message(err)} Puedes volver a intentarlo.` });
    } finally {
      setBusy("");
    }
  }

  async function exportar(tipo: "excel" | "pdf") {
    if (!auditado) return;
    setNota(null);
    setBusy(tipo === "excel" ? "Preparando el Excel…" : "Preparando el PDF…");
    try {
      if (tipo === "excel") await exportarAuditoriaExcel(auditado.informe);
      else {
        const urls = new Map<string, string>();
        for (const e of auditado.informe.elementos) {
          const img = datos.elems.imagenes.find((i) => i.elementoId === e.id && i.url);
          if (img) urls.set(e.id, img.url);
        }
        await exportarAuditoriaPdf(auditado.informe, await imagenesParaPdf(urls));
      }
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    } finally {
      setBusy("");
    }
  }

  /** Accepts the failure; the audit is calculated again and the object takes its new color. */
  async function justificar(o: ObjetoAuditado, r: RevisionParametro, justificacion: string) {
    if (!base) return;
    const etapa = base.entrada.etapa.id;
    await api.crearExcepciones([{ id: crypto.randomUUID(), etapaId: etapa, ifcGuid: o.ifcGuid!, parametroId: r.parametroId, elementoId: o.elementoId, justificacion }]);
    const excepciones = await api.getExcepciones();
    onDatos({ excepciones });
    const a = auditar({ ...base.entrada, excepciones: vigentes(excepciones, etapa) });
    setAuditado(a);
    setGuardada("");
    setDialogo(null);
    for (const x of a.detalle.values()) {
      if (x.ifcGuid !== o.ifcGuid) continue;
      const color = LEYENDA.find((l) => l.id === x.estado)!.color;
      await ws.current?.viewer.setObjectState(selectorDe(new Map([[x.viewerModelId, [x.runtimeId]]])), { color }).catch(() => {});
    }
  }

  async function solicitar(o: ObjetoAuditado, modelo: string, r: RevisionParametro, s: { responsable: Responsable; fecha: string; texto: string }) {
    if (!base) return;
    const nueva = await api.crearSolicitud({
      id: crypto.randomUUID(),
      etapaId: base.entrada.etapa.id,
      ifcGuid: o.ifcGuid!,
      parametroId: r.parametroId,
      elementoId: o.elementoId,
      objeto: o.nombre,
      modelo,
      responsable: s.responsable,
      fechaLimite: s.fecha,
      texto: s.texto,
    });
    ultima.current = { responsable: s.responsable, fecha: isoToDisplay(s.fecha) };
    onDatos({ solicitudes: [nueva, ...datos.solicitudes] });
    setDialogo(null);
  }

  async function retirar(s: Solicitud) {
    setNota(null);
    try {
      const r = await api.retirarSolicitud(s.id);
      onDatos({ solicitudes: datos.solicitudes.map((x) => (x.id === r.id ? r : x)) });
    } catch (err) {
      setNota({ kind: "error", text: message(err) });
    }
  }

  // A viewer that never answered: open it again in a new frame.
  function reintentarVisor() {
    ws.current = null;
    conectando.current = false;
    setErrorVisor("");
    setIntento((x) => x + 1);
  }

  // The viewer measures itself when shown again (it was opened, or resized, while hidden).
  useEffect(() => {
    if (visible) window.dispatchEvent(new Event("resize"));
  }, [visible]);

  const total = auditado?.informe.total;
  const falla = dialogo && {
    parametro: `${dialogo.r.codigo} · ${dialogo.r.nombre}`,
    motivo: textoFalla(dialogo.r),
    objeto: dialogo.objeto.nombre,
    modelo: dialogo.modelo,
  };
  const sinModelos = alcance.modelos.length === 0;

  return (
    <div style={{ display: visible ? "flex" : "none", flexDirection: "column", gap: 12, flex: "1 1 0px", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {subnavegacion}
        <span style={{ flex: 1 }} />
        <select
          value={etapaElegida?.id ?? ""}
          onChange={(e) => {
            setEtapaId(e.target.value);
            limpiar();
          }}
          disabled={ocupado || etapas.length === 0}
          style={{ ...select, height: 34, maxWidth: 260 }}
          aria-label="Etapa que se audita"
        >
          {etapas.length === 0 && <option value="">Sin etapas</option>}
          {etapas.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
              {e.fecha ? ` (${fechaCorta(e.fecha)})` : ""}
            </option>
          ))}
        </select>
        <Alcance
          alcance={alcance}
          disabled={ocupado || sinModelos}
          onDisciplinas={(s) => {
            setDiscSel(s);
            limpiar();
          }}
          onModelos={(s) => {
            setModSel(s);
            limpiar();
          }}
        />
        <button
          type="button"
          style={{ ...(auditado ? botonSecundario : botonPrincipal), height: 34, opacity: !listo || ocupado || !etapaElegida || sinModelos ? 0.5 : 1 }}
          disabled={!listo || ocupado || !etapaElegida || sinModelos}
          onClick={auditarAhora}
          title="Abre los modelos, revisa cada objeto contra lo que pide la etapa y lo pinta por su estado"
        >
          {auditado ? "Auditar de nuevo" : "Auditar"}
        </button>
      </div>
      {nota && <Notice kind={nota.kind}>{nota.text}</Notice>}
      {etapas.length === 0 && <Notice kind="info">Todavía no hay etapas: créalas en la pestaña Matriz LOIN.</Notice>}
      {sinModelos && <Notice kind="info">Ningún modelo tiene disciplina. Asígnasela en el visor 3D de Trimble Connect: panel Requisitos BIM → Modelos.</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: angosto ? "minmax(0, 1fr)" : "minmax(0, 1fr) 436px", gap: 12, flex: "1 1 0px", minHeight: angosto ? undefined : 520 }}>
        <div style={{ position: "relative", border: "1px solid #d7dee6", borderRadius: 6, overflow: "hidden", background: "linear-gradient(#f3f6fa, #dfe6ee)", height: angosto ? "62vh" : undefined, minHeight: 380 }}>
          <iframe key={intento} ref={marco} src={URL_VISOR_INCRUSTADO} onLoad={() => void conectar()} title="Visor 3D de Auditoría" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }} allow="fullscreen" />
          {(!listo || paso) && (
            <div style={velo}>
              <div style={avisoCentral} role="status">
                {errorVisor ? (
                  <>
                    <strong style={{ display: "block", marginBottom: 4 }}>No se abrió el visor</strong>
                    {errorVisor}{" "}
                    <button type="button" style={linkBtn} onClick={reintentarVisor}>
                      Reintentar
                    </button>
                  </>
                ) : (
                  <>
                    {paso?.texto ?? "Abriendo el visor de Trimble…"}
                    {!!paso?.total && (
                      <>
                        <span style={barra}>
                          <span style={{ display: "block", height: "100%", borderRadius: 3, background: C.header, width: `${(paso.hechos / paso.total) * 100}%` }} />
                        </span>
                        <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>
                          {n(paso.hechos)} de {n(paso.total)} objetos
                        </span>
                      </>
                    )}
                    {paso?.cancelable && (
                      <button type="button" style={{ ...linkBtn, display: "block", margin: "6px auto 0" }} onClick={() => (cancelar.current = true)}>
                        Cancelar
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
          {colores && !paso && (
            <LeyendaAuditoria
              cantidades={{ cumple: colores.cumple.cantidad, parcial: colores.parcial.cantidad, no_cumple: colores.no_cumple.cantidad, sin_requisito: colores.sin_requisito.cantidad, sin_clasificar: colores.sin_clasificar.cantidad }}
              abierta={leyenda}
              onAbrir={setLeyenda}
              mostrar={mostrar}
              onMostrar={(v) => void alternarNoRequeridos(v)}
              onElegir={(id) => {
                const v = ws.current?.viewer;
                v?.setSelection(selectorDe(colores[id].porModelo), "set").then(leerSeleccion, (err) => setNota({ kind: "error", text: message(err) }));
              }}
            />
          )}
        </div>

        <aside style={{ border: "1px solid #d7dee6", borderRadius: 6, background: "#fff", minHeight: 0, overflow: "auto", fontVariantNumeric: "tabular-nums" }} aria-label="Auditoría LOIN">
          <div style={{ padding: "11px 14px 12px", borderBottom: `1px solid ${C.grid}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#252d37", flex: 1 }}>Auditoría LOIN</h2>
              {auditado && (
                <span style={guardada ? { ...chipEstado, background: "#e2f3e4", color: "#14601b" } : chipEstado} title={guardada ? "Está en el Historial" : "Auditada pero sin guardar: si sales de la extensión, se pierde"}>
                  <span style={{ width: 7, height: 7, borderRadius: "50%", background: guardada ? "#0ca30c" : "#d69200" }} aria-hidden />
                  {guardada ? `Guardada ${fecha(guardada).slice(0, 10)}` : "En progreso"}
                </span>
              )}
            </div>
            {auditado && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                {estado.canEdit && (
                  <button type="button" style={{ ...botonPrincipal, opacity: ocupado || guardada ? 0.5 : 1 }} disabled={ocupado || !!guardada} onClick={guardar} title="Guarda el resultado con la fecha, tu nombre, la versión de cada modelo y la configuración usada">
                    Guardar auditoría
                  </button>
                )}
                <span style={{ flex: 1 }} />
                <button type="button" style={botonSecundario} disabled={ocupado} onClick={() => exportar("excel")}>
                  Exportar Excel
                </button>
                <button type="button" style={botonSecundario} disabled={ocupado} onClick={() => exportar("pdf")} aria-label="Exportar PDF">
                  PDF
                </button>
              </div>
            )}
            {busy && <p style={ayuda}>{busy}</p>}
          </div>

          {!auditado && (
            <p style={{ margin: 0, padding: 14, fontSize: 13.5, lineHeight: 1.5, color: "var(--tc-gray-700)" }}>
              Elige la etapa y pulsa <strong>Auditar</strong>: se abren los modelos que tienen disciplina, se revisa cada objeto contra lo que pide la Matriz LOIN y el modelo queda pintado por su estado.
            </p>
          )}

          {auditado && total && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 198px", gap: 8, padding: "12px 14px", borderBottom: `1px solid ${C.grid}` }}>
                <div style={{ ...kpi, gridRow: "span 3", height: "auto", gap: 9, padding: 8, whiteSpace: "normal" }}>
                  <Aro pct={total.pct} />
                  <span style={{ lineHeight: 1.25 }}>
                    <strong style={{ fontWeight: 600, color: "#252d37" }}>Cumplimiento LOIN</strong>
                    <span style={{ display: "block", marginTop: 4, fontSize: 12, color: "var(--tc-gray-500)", lineHeight: 1.35 }}>
                      {n(total.cumplidos)} de {n(total.exigidos)} obligatorios
                    </span>
                  </span>
                </div>
                <Kpi marca="mal" cuenta={total.noCumple} nombre="No cumple" unidad="objetos" />
                <Kpi marca="advertencia" cuenta={total.parcial} nombre="Advertencias" unidad="objetos" />
                <Kpi marca="excepcion" cuenta={auditado.informe.aceptados} nombre="Excepciones" titulo="Incumplimientos aceptados con justificación en los objetos auditados" />
              </div>
              {base && (
                <PanelObjeto
                  seleccionado={seleccionado}
                  auditado={auditado}
                  clasificacion={base.clasificacion}
                  etapa={base.entrada.etapa}
                  celdas={base.entrada.celdas}
                  elems={datos.elems}
                  catalogo={base.entrada.catalogo}
                  excepciones={datos.excepciones}
                  solicitudes={datos.solicitudes}
                  puede={estado.canEdit}
                  onSolicitar={(r) => abrirDialogo("corregir", r)}
                  onJustificar={(r) => abrirDialogo("justificar", r)}
                  onRetirar={retirar}
                />
              )}
            </>
          )}
        </aside>
      </div>

      {dialogo?.tipo === "corregir" && falla && (
        <SolicitarCorreccionDialog
          api={api}
          falla={falla}
          borrador={borrador(dialogo.objeto, dialogo.r)}
          inicial={ultima.current}
          onSolicitar={(s) => solicitar(dialogo.objeto, dialogo.modelo, dialogo.r, s)}
          onClose={() => setDialogo(null)}
        />
      )}
      {dialogo?.tipo === "justificar" && falla && base && (
        <JustificarExcepcionDialog falla={falla} etapa={base.entrada.etapa.nombre} onAceptar={(t) => justificar(dialogo.objeto, dialogo.r, t)} onClose={() => setDialogo(null)} />
      )}
    </div>
  );

  function abrirDialogo(tipo: "corregir" | "justificar", r: RevisionParametro) {
    const o = seleccionado && auditado?.detalle.get(seleccionado.clave);
    if (o) setDialogo({ tipo, objeto: o, modelo: seleccionado.modelo.nombre, r });
  }

  function borrador(o: ObjetoAuditado, r: RevisionParametro): string {
    const el = base?.entrada.elementos.find((e) => e.id === o.elementoId);
    const x = el && base ? exigidosHasta(el.parametros, base.entrada.catalogo, r.ndi).find((y) => y.parametro.id === r.parametroId) : undefined;
    return textoCorreccion(r, el?.nombre ?? o.nombre, x ? textoExigencia(x.parametro, x.regla) : `NDI-${r.ndi}`);
  }
}

const vigentes = (l: Excepcion[], etapaId: string) => new Set(l.filter((x) => x.activa && x.etapaId === etapaId).map((x) => `${x.ifcGuid}|${x.parametroId}`));

interface AlcanceAuditoria {
  disciplinas: { id: string; codigo: string; nombre: string; color: string; elegida: boolean }[];
  /** The models with a discipline; `elegido` only if one of its disciplines is chosen too. */
  modelos: { fileId: string; nombre: string; elegido: boolean; disponible: boolean }[];
}

/** The models with a discipline and their disciplines, and which are chosen (null: all). */
function alcanceDe(d: DatosAuditorias, discSel: Set<string> | null, modSel: Set<string> | null): AlcanceAuditoria {
  const activas = d.elems.disciplinas.filter((x) => x.activo).sort((a, b) => a.orden - b.orden);
  const ids = new Set(activas.map((x) => x.id));
  const conDisciplina = d.visor.modelos.map((m) => ({ ...m, disciplinaIds: m.disciplinaIds.filter((x) => ids.has(x)) })).filter((m) => m.disciplinaIds.length > 0);
  const disciplinas = activas
    .filter((x) => conDisciplina.some((m) => m.disciplinaIds.includes(x.id)))
    .map((x) => ({ id: x.id, codigo: x.codigo, nombre: x.nombre, color: x.color, elegida: !discSel || discSel.has(x.id) }));
  const elegidas = new Set(disciplinas.filter((x) => x.elegida).map((x) => x.id));
  const modelos = conDisciplina
    .map((m) => {
      const disponible = m.disciplinaIds.some((x) => elegidas.has(x));
      return { fileId: m.fileId, nombre: m.nombre || m.fileId, disponible, elegido: disponible && (!modSel || modSel.has(m.fileId)) };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return { disciplinas, modelos };
}

/** "4 modelos · 5 disciplinas": which ones are audited. */
function Alcance({ alcance, disabled, onDisciplinas, onModelos }: { alcance: AlcanceAuditoria; disabled: boolean; onDisciplinas: (s: Set<string> | null) => void; onModelos: (s: Set<string> | null) => void }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => !caja.current?.contains(e.target as Node) && setAbierto(false);
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    // A click on the viewer (another page inside) only takes the focus away.
    const alVisor = () => setAbierto(false);
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    window.addEventListener("blur", alVisor);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("blur", alVisor);
    };
  }, [abierto]);
  const { disciplinas, modelos } = alcance;
  const alternar = (todos: string[], elegidos: string[], id: string) => {
    const s = new Set(elegidos);
    if (!s.delete(id)) s.add(id);
    return todos.every((x) => s.has(x)) ? null : s;
  };
  const elegidos = modelos.filter((m) => m.elegido);
  const elegidas = disciplinas.filter((d) => d.elegida);
  return (
    <div ref={caja} style={{ position: "relative" }}>
      <button type="button" style={{ ...botonSecundario, height: 34, padding: "0 10px", display: "inline-flex", alignItems: "center", gap: 8 }} disabled={disabled} onClick={() => setAbierto((x) => !x)} aria-expanded={abierto} title="Qué modelos y disciplinas se auditan">
        {plural(elegidos.length, "modelo", "modelos")} · {plural(elegidas.length, "disciplina", "disciplinas")}
        <Icono nombre="abajo" size={14} />
      </button>
      {abierto && (
        <div style={desplegable}>
          <strong style={tituloLista}>Disciplinas</strong>
          {disciplinas.map((d) => (
            <label key={d.id} style={opcion}>
              <input type="checkbox" checked={d.elegida} onChange={() => onDisciplinas(alternar(disciplinas.map((x) => x.id), elegidas.map((x) => x.id), d.id))} />
              <span style={{ width: 10, height: 10, borderRadius: 2, background: d.color, flexShrink: 0 }} aria-hidden />
              {d.codigo} · {d.nombre}
            </label>
          ))}
          <strong style={{ ...tituloLista, marginTop: 8 }}>Modelos</strong>
          {modelos.map((m) => (
            <label key={m.fileId} style={{ ...opcion, opacity: m.disponible ? 1 : 0.5 }} title={m.disponible ? undefined : "Sus disciplinas no están marcadas"}>
              <input type="checkbox" checked={m.elegido} disabled={!m.disponible} onChange={() => onModelos(alternar(modelos.filter((x) => x.disponible).map((x) => x.fileId), elegidos.map((x) => x.fileId), m.fileId))} />
              <span style={{ overflowWrap: "anywhere" }}>{m.nombre}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** The compliance ring: one arc, the number inside. */
function Aro({ pct }: { pct: number }) {
  const R = 26;
  const largo = 2 * Math.PI * R;
  return (
    <svg width={74} height={74} viewBox="0 0 62 62" style={{ flexShrink: 0 }} role="img" aria-label={`Cumplimiento ${pct.toLocaleString("es")} %`}>
      <circle cx="31" cy="31" r={R} fill="none" stroke="#e1e7f2" strokeWidth="7" />
      {pct > 0 && <circle cx="31" cy="31" r={R} fill="none" stroke={C.header} strokeWidth="7" strokeLinecap={pct < 97 ? "round" : "butt"} strokeDasharray={`${(largo * pct) / 100} ${largo}`} transform="rotate(-90 31 31)" />}
      <text x="31" y="35.5" textAnchor="middle" fontSize={pct % 1 ? 12 : 14} fontWeight="600" fill="#252d37">
        {pct.toLocaleString("es")} %
      </text>
    </svg>
  );
}

function Kpi({ marca, cuenta, nombre, unidad, titulo }: { marca: "mal" | "advertencia" | "excepcion"; cuenta: number; nombre: string; unidad?: string; titulo?: string }) {
  return (
    <div style={kpi} title={titulo}>
      <Marca tipo={marca} />
      <strong style={{ fontSize: 16, fontWeight: 600, color: "#252d37", minWidth: 20, textAlign: "right" }}>{n(cuenta)}</strong>
      {nombre}
      {unidad && <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--tc-gray-500)", minWidth: 0, overflow: "hidden" }}>{unidad}</span>}
    </div>
  );
}

const kpi: CSSProperties = { border: "1px solid #dfe4ea", borderRadius: 5, padding: "0 8px", minWidth: 0, height: 34, display: "flex", alignItems: "center", gap: 7, whiteSpace: "nowrap", fontSize: 13 };
const chipEstado: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 6, height: 22, padding: "0 9px", borderRadius: 11, fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", background: "#fdf0cf", color: "#6b4700" };
const velo: CSSProperties = { position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(232,238,245,.72)", padding: 16 };
const avisoCentral: CSSProperties = { background: "#fff", borderRadius: 6, boxShadow: "0 2px 10px rgba(25,35,50,.2)", padding: "14px 18px", fontSize: 13.5, textAlign: "center", maxWidth: 380, overflowWrap: "anywhere" };
const barra: CSSProperties = { display: "block", width: 240, maxWidth: "100%", height: 6, borderRadius: 3, background: "#e1e7f2", overflow: "hidden", margin: "8px auto 4px" };
const desplegable: CSSProperties = { position: "absolute", right: 0, top: 38, zIndex: 20, width: 320, maxWidth: "88vw", maxHeight: 420, overflow: "auto", background: "#fff", border: "1px solid #d7dee6", borderRadius: 6, boxShadow: "0 6px 20px rgba(20,30,45,.2)", padding: "10px 12px" };
const tituloLista: CSSProperties = { display: "block", fontSize: 12.5, color: "var(--tc-gray-500)", fontWeight: 600, marginBottom: 2 };
const opcion: CSSProperties = { display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 13.5, cursor: "pointer" };
