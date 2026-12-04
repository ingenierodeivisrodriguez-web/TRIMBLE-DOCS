"use client";

import { ReactNode, useEffect, useState } from "react";
import { pestanasPanel, type PestanaPanel } from "../../lib/flujo-aprobacion/vistas";
import { fechaHora } from "../../lib/compras/formato";
import type { FlujoApi } from "../../lib/flujo-aprobacion/client";
import { codigoFlujo, describirCierre, diaVisible, nombreCreador, nombreResponsable, puedeCambiar } from "../../lib/flujo-aprobacion/flujos";
import type { FilaFlujo } from "../../lib/flujo-aprobacion/lista";
import type { ArchivoInfo, EstadoFlujos } from "../../lib/flujo-aprobacion/types";
import { claseBoton, Pasos, Pestanas } from "./ui";
import { message, Notice } from "../presupuesto/ui";
import Archivos from "./Archivos";
import Comentarios from "./Comentarios";
import { descargarTrazabilidad } from "./descargas";
import Historial from "./Historial";
import { ayudaEstado, EtiquetaEstado } from "./ListaFlujos";
import MenuPuntos from "./MenuPuntos";
import Permisos from "./Permisos";

const icono = { border: "none", background: "transparent", borderRadius: 4, width: 32, height: 32, cursor: "pointer", fontSize: 17, color: "var(--tc-gray-700)" } as const;

const TEXTO_PESTANA: Record<PestanaPanel, string> = { archivos: "Archivos", historial: "Historial", permisos: "Permisos", comentarios: "Comentarios" };

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>{etiqueta}</div>
      <div style={{ fontSize: 14, color: "var(--tc-gray-700)" }}>{children}</div>
    </div>
  );
}

/**
 * A flow's details on the right of the single screen, like Trimble's own side
 * panels. On top, always visible: its state, its steps as circles (the
 * responsible on hover), due date and description. Below, tabs (redesign
 * phase 4, 04-12-2026): Archivos (decide there), Historial, Permisos (only
 * for whoever can change the flow) and Comentarios. "⬇" saves its
 * traceability as PDF; the bin deactivates it (it is never deleted). On a
 * narrow screen (`volver`) it takes the whole width and «← Volver» closes it.
 */
export default function PanelFlujo({
  api,
  projectId,
  projectName,
  fila,
  datos,
  archivos,
  errorArchivos,
  recarga,
  pedirDesactivar,
  pedirReactivar = false,
  onCambio,
  onCambioArchivos,
  onEditar,
  onCerrar,
  volver = false,
}: {
  api: FlujoApi;
  projectId: string;
  projectName: string;
  fila: FilaFlujo;
  datos: EstadoFlujos;
  archivos: { yo: string; esAdmin: boolean; archivos: ArchivoInfo[] } | null;
  errorArchivos: string;
  recarga: number;
  /** The list's "Desactivar…" asked for the confirmation. */
  pedirDesactivar: boolean;
  /** The list's "Reactivar el flujo…" asked for the confirmation. */
  pedirReactivar?: boolean;
  onCambio: (e: EstadoFlujos) => void;
  onCambioArchivos: () => void;
  onEditar: () => void;
  onCerrar: () => void;
  /** Narrow screen: the panel covers the list and closes with «← Volver». */
  volver?: boolean;
}) {
  const f = fila.flujo;
  const [pestana, setPestana] = useState<PestanaPanel>("archivos");
  const [desactivar, setDesactivar] = useState(pedirDesactivar);
  const [reactivar, setReactivar] = useState(pedirReactivar);
  const [reactivando, setReactivando] = useState(false);
  const [aviso, setAviso] = useState<{ kind: "info" | "error"; texto: string } | null>(null);
  const [generando, setGenerando] = useState(false);
  // Whoever created the flow, or a project administrator.
  const puede = puedeCambiar(f, { id: datos.yo, esAdmin: datos.esAdmin });
  // Closed by its last decision (all files approved): nobody edits, activates or deactivates it (19-11-2026).
  const editable = puede && !fila.cierre;

  useEffect(() => setDesactivar(pedirDesactivar && !fila.cierre), [pedirDesactivar, f.id, fila.cierre]);
  useEffect(() => setReactivar(pedirReactivar), [pedirReactivar, f.id]);
  // The files whose newer version would enter, for the confirmation.
  const entran = (archivos?.archivos ?? []).filter((a) => a.flujoId === f.id && a.estado !== "retirado" && !!a.versionNueva);
  const puedeReactivar = puede && fila.conVersionNueva > 0;

  async function reactivarFlujo() {
    setReactivando(true);
    setAviso(null);
    try {
      const e = await api.reactivar(f.id, f.version);
      onCambio(e);
      onCambioArchivos();
      setReactivar(false);
      setAviso({ kind: "info", texto: e.mensaje ?? "Se reactivó el flujo." });
    } catch (err) {
      setAviso({ kind: "error", texto: message(err) });
    } finally {
      setReactivando(false);
    }
  }
  useEffect(() => setAviso(null), [f.id]);

  const pestanas = pestanasPanel(puede);
  const abierta = pestanas.includes(pestana) ? pestana : "archivos";
  const sinResponsable = f.pasos.filter((p) => !p.responsable);

  async function cambiarEstado(activo: boolean) {
    setAviso(null);
    try {
      onCambio(await api.cambiarEstado(f.id, f.version, activo));
      setDesactivar(false);
    } catch (err) {
      setAviso({ kind: "error", texto: message(err) });
    }
  }

  async function pdf() {
    setGenerando(true);
    try {
      await descargarTrazabilidad(api, { flujoId: f.id }, projectName, f.hito);
    } catch (err) {
      setAviso({ kind: "error", texto: `No se pudo generar el PDF: ${message(err)}` });
    } finally {
      setGenerando(false);
    }
  }


  return (
    <div style={{ background: "#fff", minHeight: "100%" }}>
      {volver && (
        <div style={{ padding: "10px 12px 0" }}>
          <button type="button" className={claseBoton("enlace")} onClick={onCerrar}>
            ← Volver
          </button>
        </div>
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, padding: volver ? "6px 16px 8px" : "16px 16px 8px" }}>
        <div>
          {f.codigo ? <div style={{ fontSize: 12, color: "var(--tc-gray-500)", letterSpacing: 0.3, marginBottom: 2 }}>{codigoFlujo(f.codigo)}</div> : null}
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 500, color: "var(--tc-gray-700)", lineHeight: 1.3 }}>{f.hito}</h2>
        </div>
        {!volver && (
          <button type="button" onClick={onCerrar} style={{ ...icono, fontSize: 20 }} title="Cerrar los detalles" aria-label="Cerrar los detalles">
            ✕
          </button>
        )}
      </div>
      <div style={{ display: "flex", gap: 4, alignItems: "center", padding: "0 10px 8px" }}>
        <button type="button" onClick={() => void pdf()} disabled={generando} style={icono} title="Descargar la trazabilidad de este flujo en PDF" aria-label="Descargar PDF">
          {generando ? (
            "…"
          ) : (
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 3v9m0 0-3.5-3.5M10 12l3.5-3.5M4 15.5h12" stroke="#4b5563" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </button>
        {editable && f.activo && (
          <button type="button" onClick={() => setDesactivar(true)} style={icono} title="Desactivar el flujo (no se borra)" aria-label="Desactivar">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 6h10l-.8 10.2a1 1 0 0 1-1 .8H6.8a1 1 0 0 1-1-.8zM3.5 6h13M8 6V4h4v2" stroke="#4b5563" strokeWidth="1.7" fill="#6b7280" fillOpacity=".25" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <MenuPuntos
          abre="derecha"
          opciones={[
            { texto: "Editar", onClick: onEditar, oculto: !editable },
            { texto: "Reactivar el flujo…", onClick: () => setReactivar(true), oculto: !puedeReactivar },
            { texto: "Activar", onClick: () => void cambiarEstado(true), oculto: !editable || f.activo },
            { texto: "Desactivar…", onClick: () => setDesactivar(true), oculto: !editable || !f.activo, peligro: true },
          ]}
        />
      </div>
      {desactivar && editable && (
        <Notice kind="warning" style={{ margin: "0 16px 10px" }}>
          Al desactivar «{f.hito}» deja de buscar versiones nuevas de sus archivos. No se borra: su configuración, sus archivos y su historial se conservan y se puede volver a activar.
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <button type="button" className={claseBoton("peligro", true)} onClick={() => void cambiarEstado(false)}>
              Desactivar
            </button>
            <button type="button" className={claseBoton("secundario", true)} onClick={() => setDesactivar(false)}>
              No
            </button>
          </div>
        </Notice>
      )}
      {aviso && (
        <Notice kind={aviso.kind} style={{ margin: "0 16px 10px" }}>
          {aviso.texto}
        </Notice>
      )}

      <section style={{ padding: "0 16px 12px" }} aria-label="Resumen del flujo">
        <div style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <EtiquetaEstado estado={fila.estado} ayuda={ayudaEstado(fila)} desactivado={!f.activo} />
          <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>{fila.detalleEstado}</span>
          {fila.cierre && (
            <span
              title={`Flujo cerrado desde la última decisión (${describirCierre(fila.cierre)}): todos sus archivos quedaron aprobados. Ya no se puede editar, activar ni desactivar. Se puede comentar, sacar el PDF y reactivarlo cuando haya una versión nueva.`}
              style={{ fontSize: 12, color: "var(--tc-gray-500)", border: "1px solid #d9dde3", borderRadius: 3, padding: "1px 7px", cursor: "help" }}
            >
              Cerrado
            </span>
          )}
        </div>
        {fila.conVersionNueva > 0 && (
          <div style={{ margin: "0 0 10px", fontSize: 13, color: "#7a4b00", background: "#fff7e6", border: "1px solid #f3d9a4", borderRadius: 4, padding: "7px 10px" }}>
            {fila.conVersionNueva === 1 ? "1 archivo tiene" : `${fila.conVersionNueva} archivos tienen`} una <strong>versión más nueva en Trimble</strong>. Este flujo sigue con la versión que se le dio: el aviso está en cada archivo, abajo.
            {puedeReactivar && !reactivar && (
              <div style={{ marginTop: 6 }}>
                <button type="button" className={claseBoton("primario", true)} onClick={() => setReactivar(true)} title="Las versiones nuevas entran a este flujo y se revisan desde el primer paso">
                  Reactivar el flujo…
                </button>
              </div>
            )}
            {puedeReactivar && reactivar && (
              <div style={{ marginTop: 8, color: "var(--tc-gray-700)" }}>
                <strong>¿Reactivar «{f.hito}»?</strong> Entran a este flujo y se revisan desde el primer paso:
                <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
                  {entran.map((a) => (
                    <li key={a.id}>
                      «{a.versionNueva?.nombre || a.nombre}»: entra la versión {a.versionNueva?.revision ?? "nueva"}
                      {a.estado === "aprobado" ? ` (la versión ${a.revision ?? "?"} quedó aprobada)` : a.estado === "rechazado" ? ` (la versión ${a.revision ?? "?"} quedó rechazada)` : ` (la versión ${a.revision ?? "?"} todavía no se decidió: ya no se decidirá)`}
                    </li>
                  ))}
                </ul>
                El responsable del primer paso recibe el correo de aviso{!f.activo ? " y el flujo queda activo" : ""}. No se borra nada: lo decidido antes queda en el historial y en el PDF. Los pasos y los responsables siguen iguales.
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button type="button" className={claseBoton("primario", true)} disabled={reactivando} onClick={() => void reactivarFlujo()}>
                    {reactivando ? "Reactivando…" : "Reactivar"}
                  </button>
                  <button type="button" className={claseBoton("secundario", true)} disabled={reactivando} onClick={() => setReactivar(false)}>
                    No
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {fila.avance.length > 0 && (
          <div style={{ margin: "0 0 10px", overflowX: "auto" }}>
            <Pasos pasos={fila.avance.map((p) => ({ nombre: p.nombre, estado: p.estado, ayuda: `${p.nombre}: ${p.responsable || "sin responsable"}` }))} />
          </div>
        )}
        {sinResponsable.length > 0 && (
          <div style={{ margin: "0 0 10px", fontSize: 13, color: "var(--color-danger, #a1261b)" }}>
            {sinResponsable.map((p) => `«${p.nombre}»`).join(", ")} sin responsable{editable ? " (edita el flujo para elegirlo)" : " (lo decide un administrador)"}.
          </div>
        )}
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
        <Dato etiqueta="Fecha de vencimiento">{f.vence ? <span style={{ color: fila.vencido ? "#c0392b" : undefined }}>{diaVisible(f.vence)}{fila.vencido ? " (vencido, con archivos esperando decisión)" : ""}</span> : "Sin fecha"}</Dato>
        <Dato etiqueta="Archivos">
          {f.archivos.length} {f.archivos.length === 1 ? "elegido" : "elegidos"} · {fila.pendientes} esperando decisión{fila.porRevisar ? ` (${fila.porRevisar} te tocan)` : ""}
        </Dato>
        </div>
        {f.notas && (
          <Dato etiqueta="Descripción">
            <div style={{ whiteSpace: "pre-wrap", background: "#eef4fb", borderLeft: "4px solid #2f4f8f", borderRadius: 4, padding: "8px 12px", marginTop: 3, color: "#1c2f52", fontWeight: 500, lineHeight: 1.45 }}>{f.notas}</div>
          </Dato>
        )}
        <details style={{ fontSize: 13.5 }}>
          <summary style={{ cursor: "pointer", color: "var(--color-primary, #0063a3)", margin: "4px 0 8px" }}>Más datos del flujo</summary>
          <Dato etiqueta="Realiza">
            <span title="Quien creó el flujo. Si rechazan un archivo, el correo de corrección le llega a quien subió esa versión.">{nombreCreador(f.creadoPor) || "quien sube cada versión (y la corrige si la rechazan)"}</span>
          </Dato>
          <Dato etiqueta="Pasos y responsables">
            {f.pasos.map((p) => (
              <div key={p.id}>
                <strong>{p.nombre}:</strong> {p.responsable ? nombreResponsable(p.responsable) : "sin responsable"}
              </div>
            ))}
          </Dato>
          {f.destino && <Dato etiqueta="Carpeta destino (flujo anterior)">{f.destino.ruta}</Dato>}
          <Dato etiqueta="Creado/a">{`${fechaHora(f.creado).slice(0, 10)} por ${f.creadoPor ?? "—"}`}</Dato>
          <Dato etiqueta="Modificado">{`${fechaHora(f.actualizado).slice(0, 10)} por ${f.actualizadoPor ?? "—"}`}</Dato>
          {f.revisado && <Dato etiqueta="Última revisión de los archivos">{`${fechaHora(f.revisado)} por ${f.revisadoPor ?? "—"}`}</Dato>}
        </details>
      </section>

      <div style={{ padding: "0 16px", position: "sticky", top: 0, background: "#fff", zIndex: 1 }}>
        <Pestanas
          etiqueta="Secciones del flujo"
          activa={abierta}
          onCambiar={setPestana}
          pestanas={pestanas.map((p) =>
            p === "archivos"
              ? {
                  clave: p,
                  texto: TEXTO_PESTANA[p],
                  cuenta: fila.porRevisar || fila.archivos,
                  fuerte: fila.porRevisar > 0,
                  ayuda: fila.porRevisar ? `${fila.porRevisar} de ${fila.archivos} te tocan` : `${fila.archivos} ${fila.archivos === 1 ? "archivo" : "archivos"}`,
                }
              : p === "permisos"
                ? { clave: p, texto: TEXTO_PESTANA[p], ayuda: "Los permisos de Trimble de las carpetas de los archivos (solo lectura)" }
                : { clave: p, texto: TEXTO_PESTANA[p] },
          )}
        />
      </div>
      <div style={{ padding: "12px 16px 20px" }}>
        {/* Archivos stays mounted: its selection and open decision survive a look at another tab. */}
        <div role="tabpanel" hidden={abierta !== "archivos"}>
          <Archivos key={f.id} api={api} projectId={projectId} flujoId={f.id} datos={archivos} error={errorArchivos} onCambio={onCambioArchivos} />
        </div>
        {abierta === "historial" && (
          <div role="tabpanel">
            <Historial api={api} flujoId={f.id} recarga={recarga} />
          </div>
        )}
        {abierta === "permisos" && (
          <div role="tabpanel">
            <Permisos api={api} flujoId={f.id} />
          </div>
        )}
        {abierta === "comentarios" && (
          <div role="tabpanel">
            <Comentarios api={api} flujoId={f.id} />
          </div>
        )}
      </div>
    </div>
  );
}
