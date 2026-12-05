"use client";

import { CSSProperties, useState } from "react";
import type { FlujoApi } from "../../lib/flujo-aprobacion/client";
import { claveHito, nombreDeRuta, revisarDatos } from "../../lib/flujo-aprobacion/flujos";
import { Equipo, EstadoFlujos, Flujo, MAX_ARCHIVOS, MAX_PASOS, MIN_PASOS } from "../../lib/flujo-aprobacion/types";
import { isoToDisplay, parseDisplayDate } from "../../lib/propiedades/values";
import { select } from "../compras/estilos";
import { claseBoton, Modal } from "./ui";
import DateField from "../propiedades/DateField";
import { baseInput, C, message, Notice } from "../presupuesto/ui";
import ElegirArchivos, { ArchivoParaFlujo } from "./ElegirArchivos";

interface ArchivoElegido {
  id: string;
  nombre: string;
  ruta: string;
  /** The version it has (fixed when the flow is saved), when known. */
  revision?: number | null;
}

interface PasoForm {
  id?: string;
  nombre: string;
  /** "persona:id" or "grupo:id", or "". */
  responsable: string;
  /** The name it had, for a responsible no longer in Trimble's team. */
  nombreResponsable?: string;
}

const ROJO = "var(--color-status-rejected-text, #c11c26)";
const etiqueta: CSSProperties = { display: "block", fontSize: 13.5, fontWeight: 600, color: "var(--color-text)", marginBottom: 4 };
const campo: CSSProperties = { ...baseInput, width: "100%", fontSize: 14.5, padding: "8px 10px", boxSizing: "border-box" };
const seccion: CSSProperties = { display: "flex", alignItems: "center", gap: 10, margin: "18px 0 8px", paddingTop: 14, borderTop: `1px solid ${C.grid}` };
const tituloSeccion: CSSProperties = { margin: 0, fontSize: 15, fontWeight: 600, color: "var(--color-text)" };
const ayuda: CSSProperties = { fontSize: 12.5, color: "var(--color-text-muted)", margin: "4px 0 0" };
const caja: CSSProperties = { listStyle: "none", margin: 0, padding: 0, border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" };
const filaCaja: CSSProperties = { display: "flex", alignItems: "center", gap: 10, padding: "7px 10px", borderBottom: "1px solid var(--color-border)", fontSize: 13.5 };
const icono: CSSProperties = { border: "1px solid var(--color-border)", background: "#fff", borderRadius: "var(--radius-sm)", width: 30, height: 30, cursor: "pointer", fontSize: 14, lineHeight: 1, color: "var(--color-text)", flex: "none", fontFamily: "inherit" };
const numero: CSSProperties = { width: 24, height: 24, borderRadius: "50%", background: "var(--color-primary-light, #e6f0f8)", color: "var(--color-primary)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, fontWeight: 700, flex: "none" };

/**
 * Creating or changing a flow, in a floating box over the darkened screen
 * (like Trimble's own dialogs): title, description, due date, the files that
 * go through it (several at once, from any folder; «N/100» and the version
 * each one fixes) and its numbered steps (↑ ↓ to reorder), each with its
 * responsible from Trimble's team (redesign phase 7, 04-12-2026). No
 * destination folder: the approver will decide. The same checks as the
 * server run before sending. A click outside does nothing; closing (✕, Esc
 * or Cancelar) with changes asks first.
 */
export default function EditorFlujo({
  api,
  projectId,
  flujo,
  equipo,
  versiones,
  onGuardado,
  onCancelar,
}: {
  api: FlujoApi;
  projectId: string;
  flujo: Flujo | null;
  /** Trimble's people and groups (null while loading). */
  equipo: Equipo | null;
  /** The version each registered file is fixed at (Trimble file id → number). */
  versiones?: Map<string, number | null>;
  onGuardado: (e: EstadoFlujos, id: string | null) => void;
  onCancelar: () => void;
}) {
  const [hito, setHito] = useState(flujo?.hito ?? "");
  const [venceTexto, setVenceTexto] = useState(flujo?.vence ? isoToDisplay(flujo.vence) : "");
  const [notas, setNotas] = useState(flujo?.notas ?? "");
  const [archivos, setArchivos] = useState<ArchivoElegido[]>(flujo?.archivos.map((a) => ({ id: a.id, nombre: nombreDeRuta(a.ruta), ruta: a.ruta, revision: versiones?.get(a.id) ?? null })) ?? []);
  const [pasos, setPasos] = useState<PasoForm[]>(
    flujo?.pasos.map((p) => ({ id: p.id, nombre: p.nombre, responsable: p.responsable ? `${p.responsable.tipo}:${p.responsable.id}` : "", nombreResponsable: p.responsable?.nombre })) ?? [
      { nombre: "Revisa", responsable: "" },
      { nombre: "Aprueba", responsable: "" },
    ]
  );
  const [eligiendo, setEligiendo] = useState(false);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);

  const venceIso = venceTexto.trim() ? parseDisplayDate(venceTexto) : null;
  const venceMal = !!venceTexto.trim() && !venceIso;
  const envio = pasos.map((p) => {
    const [tipo, id] = p.responsable.split(":");
    return { ...(p.id ? { id: p.id } : {}), nombre: p.nombre, responsable: id ? { tipo: tipo as "persona" | "grupo", id } : null };
  });
  const datos = { hito, archivos: archivos.map((a) => a.id), pasos: envio, vence: venceIso ?? "", notas };
  const problema = venceMal ? "Escribe la fecha de vencimiento como DD-MM-AAAA o déjala vacía." : revisarDatos(datos);
  const sinTitulo = !hito.trim();

  // What was there on opening, to know whether closing loses something.
  const huella = JSON.stringify({ hito, venceTexto, notas, archivos: archivos.map((a) => a.id), pasos: pasos.map((p) => [p.nombre, p.responsable]) });
  const [inicial] = useState(huella);
  const cambiado = huella !== inicial;

  function pedirCerrar() {
    if (ocupado) return;
    if (cambiado) setConfirmarCierre(true);
    else onCancelar();
  }

  function anadir(nuevos: ArchivoParaFlujo[]) {
    setArchivos((as) => [...as, ...nuevos.filter((n) => !as.some((x) => x.id === n.id))]);
    setEligiendo(false);
  }
  function cambiarPaso(i: number, cambio: Partial<PasoForm>) {
    setPasos((ps) => ps.map((p, j) => (j === i ? { ...p, ...cambio } : p)));
  }
  function moverPaso(i: number, d: -1 | 1) {
    setPasos((ps) => {
      const otro = i + d;
      if (otro < 0 || otro >= ps.length) return ps;
      const nuevo = [...ps];
      [nuevo[i], nuevo[otro]] = [nuevo[otro], nuevo[i]];
      return nuevo;
    });
  }

  async function guardar() {
    if (problema) {
      setError(problema);
      return;
    }
    setOcupado(true);
    setError("");
    try {
      const r = await api.guardarFlujo({ ...datos, ...(flujo ? { id: flujo.id, version: flujo.version } : {}) });
      // The saved flow (new ones: the one with this milestone).
      const guardado = flujo ? flujo.id : (r.flujos.find((f) => f.hitoClave === claveHito(hito))?.id ?? null);
      onGuardado(r, guardado);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  /** The dropdown's options: groups, then people; a responsible no longer in the team stays visible. */
  const opciones = (p: PasoForm) => {
    const enEquipo = !p.responsable || !equipo || equipo.grupos.some((g) => `grupo:${g.id}` === p.responsable) || equipo.personas.some((x) => `persona:${x.id}` === p.responsable);
    return (
      <>
        <option value="">{equipo ? "Responsable…" : "Cargando el equipo…"}</option>
        {!enEquipo && <option value={p.responsable}>{`${p.nombreResponsable ?? "?"} (ya no está en el equipo)`}</option>}
        {!equipo && p.responsable && <option value={p.responsable}>{p.nombreResponsable ?? "…"}</option>}
        {equipo && equipo.grupos.length > 0 && (
          <optgroup label="Grupos">
            {equipo.grupos.map((g) => (
              <option key={g.id} value={`grupo:${g.id}`}>
                {g.nombre}
              </option>
            ))}
          </optgroup>
        )}
        {equipo && (
          <optgroup label="Personas">
            {equipo.personas.map((x) => (
              <option key={x.id} value={`persona:${x.id}`}>
                {x.nombre}
                {x.pendiente ? " (invitación pendiente)" : ""}
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  const nombreVentana = flujo ? `Editar «${flujo.hito}»` : "Crear flujo";

  const enFlujo = new Set((flujo?.archivos ?? []).map((a) => a.id));
  const pie = confirmarCierre ? (
    <>
      <span role="alert" style={{ fontSize: 14, color: "var(--color-text)", marginRight: "auto" }}>
        ¿Cerrar sin guardar? Se pierde lo que escribiste.
      </span>
      <button type="button" className={claseBoton("secundario")} onClick={() => setConfirmarCierre(false)}>
        Seguir editando
      </button>
      <button type="button" className={claseBoton("peligro")} onClick={onCancelar}>
        Cerrar sin guardar
      </button>
    </>
  ) : (
    <>
      {problema && !sinTitulo && <span style={{ fontSize: 13, color: "var(--color-text-muted)", marginRight: "auto", flex: "1 1 220px" }}>{problema}</span>}
      <button type="button" className={claseBoton("secundario")} onClick={pedirCerrar} disabled={ocupado}>
        Cancelar
      </button>
      <button type="button" className={claseBoton("primario")} onClick={() => void guardar()} disabled={ocupado} aria-disabled={!!problema} title={problema ?? "Guardar el flujo y registrar sus archivos"} style={{ opacity: problema ? 0.6 : 1 }}>
        {ocupado ? "Guardando y registrando los archivos…" : "Guardar"}
      </button>
    </>
  );

  return (
    <Modal titulo={nombreVentana} onCerrar={pedirCerrar} ancho={720} pie={pie}>
      <label style={etiqueta} htmlFor="ventana-flujo-hito">
        Título
      </label>
      <input
        id="ventana-flujo-hito"
        data-enfocar=""
        value={hito}
        onChange={(e) => setHito(e.target.value)}
        maxLength={120}
        placeholder="Por ejemplo: Aprobar diseño arquitectónico Torre 1"
        aria-invalid={sinTitulo}
        aria-describedby={sinTitulo ? "ventana-flujo-hito-error" : undefined}
        style={{ ...campo, borderBottom: sinTitulo ? `2px solid ${ROJO}` : campo.border }}
      />
      {sinTitulo && (
        <p id="ventana-flujo-hito-error" style={{ ...ayuda, color: ROJO, fontSize: 13 }}>
          Se requiere este campo.
        </p>
      )}

      <label style={{ ...etiqueta, marginTop: 14 }} htmlFor="ventana-flujo-descripcion">
        Descripción <span style={{ color: "var(--color-text-muted)", fontWeight: 400, fontSize: 12.5 }}>(opcional)</span>
      </label>
      <textarea
        id="ventana-flujo-descripcion"
        value={notas}
        onChange={(e) => setNotas(e.target.value)}
        maxLength={2000}
        rows={3}
        placeholder="Por ejemplo: entrega del diseñador arquitectónico, revisar contra la lista de chequeo del contrato"
        style={{ ...campo, resize: "vertical" }}
      />

      <label style={{ ...etiqueta, marginTop: 14 }} htmlFor="ventana-flujo-vence">
        Fecha de vencimiento <span style={{ color: "var(--color-text-muted)", fontWeight: 400, fontSize: 12.5 }}>(opcional)</span>
      </label>
      <div style={{ width: 210 }}>
        <DateField id="ventana-flujo-vence" text={venceTexto} placeholder="DD-MM-AAAA" invalid={venceMal} onText={setVenceTexto} />
      </div>
      {venceMal && <p style={{ ...ayuda, color: ROJO }}>Escribe la fecha como DD-MM-AAAA, por ejemplo 30-11-2026.</p>}

      <div style={seccion}>
        <h3 style={tituloSeccion}>Archivos</h3>
        <span style={{ fontSize: 13, color: archivos.length >= MAX_ARCHIVOS ? ROJO : "var(--color-text-muted)" }} title={`Un flujo admite hasta ${MAX_ARCHIVOS} archivos`}>
          {archivos.length}/{MAX_ARCHIVOS}
        </span>
        <button
          type="button"
          className={claseBoton("secundario", true)}
          style={{ marginLeft: "auto" }}
          onClick={() => setEligiendo(true)}
          disabled={archivos.length >= MAX_ARCHIVOS}
          title={archivos.length >= MAX_ARCHIVOS ? `Un flujo admite hasta ${MAX_ARCHIVOS} archivos.` : undefined}
        >
          + Agregar archivos
        </button>
      </div>
      {archivos.length === 0 ? (
        <p style={{ ...ayuda, fontSize: 13.5, margin: 0 }}>Ninguno todavía: usa «+ Agregar archivos».</p>
      ) : (
        <ul style={{ ...caja, maxHeight: 210, overflowY: "auto" }} aria-label="Archivos del flujo">
          {archivos.map((a, i) => (
            <li key={a.id} style={{ ...filaCaja, borderBottom: i === archivos.length - 1 ? "none" : filaCaja.borderBottom }}>
              <span aria-hidden="true">📄</span>
              <span title={a.ruta} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>
                {a.nombre}
              </span>
              <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--color-text-muted)", whiteSpace: "nowrap" }} title="La versión que revisa este flujo: si después suben otra, el flujo la avisa pero sigue con esta">
                {a.revision != null ? `v${a.revision} ${enFlujo.has(a.id) ? "(fija)" : "(se fija al guardar)"}` : enFlujo.has(a.id) ? "versión fija" : "se fija al guardar"}
              </span>
              <button type="button" style={{ ...icono, width: 26, height: 26, fontSize: 12 }} onClick={() => setArchivos((as) => as.filter((x) => x.id !== a.id))} aria-label={`Quitar ${a.nombre}`} title="Quitar este archivo del flujo">
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {flujo?.destino && <p style={ayuda}>Este flujo se creó con carpeta destino («{flujo.destino.ruta}»): lo aprobado se sigue copiando ahí.</p>}
      {eligiendo && <ElegirArchivos api={api} projectId={projectId} yaElegidos={archivos.map((a) => a.id)} maximo={MAX_ARCHIVOS - archivos.length} onAnadir={anadir} onCancelar={() => setEligiendo(false)} />}

      <div style={seccion}>
        <h3 style={tituloSeccion}>Pasos</h3>
        <span style={{ fontSize: 13, color: "var(--color-text-muted)" }}>el último aprueba</span>
        <button type="button" className={claseBoton("secundario", true)} style={{ marginLeft: "auto" }} onClick={() => setPasos((ps) => [...ps, { nombre: "", responsable: "" }])} disabled={pasos.length >= MAX_PASOS} title={pasos.length >= MAX_PASOS ? `Hasta ${MAX_PASOS} pasos después de «Realiza».` : undefined}>
          + Adicionar paso
        </button>
      </div>
      <ol style={caja} aria-label="Pasos del flujo">
        <li style={filaCaja} title="Quien sube el archivo y lo corrige si lo rechazan (siempre es el primero).">
          <span style={numero}>1</span>
          <strong>Realiza</strong>
          <span style={{ color: "var(--color-text-muted)", fontSize: 12.5 }}>quien sube cada versión y la corrige si la rechazan</span>
        </li>
        {pasos.map((p, i) => {
          const n = i + 2;
          const nombre = p.nombre.trim() || `paso ${n}`;
          return (
            <li key={p.id ?? `nuevo-${i}`} style={{ ...filaCaja, flexWrap: "wrap", borderBottom: i === pasos.length - 1 ? "none" : filaCaja.borderBottom }}>
              <span style={numero}>{n}</span>
              <input value={p.nombre} onChange={(e) => cambiarPaso(i, { nombre: e.target.value })} maxLength={40} placeholder="Nombre del paso" aria-label={`Nombre del paso ${n}`} style={{ ...baseInput, flex: "1 1 120px", minWidth: 110 }} />
              <select
                value={p.responsable}
                onChange={(e) => cambiarPaso(i, { responsable: e.target.value })}
                aria-label={`Responsable de «${nombre}»`}
                aria-invalid={!p.responsable}
                title={i === pasos.length - 1 ? "El responsable de este paso aprueba el archivo." : undefined}
                style={{ ...select, flex: "2 1 170px", minWidth: 150, borderColor: p.responsable ? undefined : "var(--color-status-warning-text, #b45309)" }}
              >
                {opciones(p)}
              </select>
              <span style={{ display: "inline-flex", gap: 4 }}>
                <button type="button" style={icono} onClick={() => moverPaso(i, -1)} disabled={i === 0} aria-label={`Subir «${nombre}»`} title="Subir">
                  ↑
                </button>
                <button type="button" style={icono} onClick={() => moverPaso(i, 1)} disabled={i === pasos.length - 1} aria-label={`Bajar «${nombre}»`} title="Bajar">
                  ↓
                </button>
                <button type="button" style={{ ...icono, color: ROJO }} onClick={() => setPasos((ps) => ps.filter((_, j) => j !== i))} disabled={pasos.length <= MIN_PASOS} aria-label={`Quitar «${nombre}»`} title={pasos.length <= MIN_PASOS ? "Un flujo necesita al menos un paso después de «Realiza»." : "Quitar este paso"}>
                  ✕
                </button>
              </span>
            </li>
          );
        })}
      </ol>

      {error && (
        <Notice kind="error" style={{ marginTop: 14 }}>
          {error}
        </Notice>
      )}
    </Modal>
  );
}
