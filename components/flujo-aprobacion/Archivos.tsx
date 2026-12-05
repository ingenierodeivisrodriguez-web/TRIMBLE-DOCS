"use client";

import { useMemo, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { FlujoApi } from "../../lib/flujo-aprobacion/client";
import { copiarUnoPorUno, esperaCarpeta, textoCopias } from "../../lib/flujo-aprobacion/copias";
import { nombreDeRuta } from "../../lib/flujo-aprobacion/flujos";
import { ESPERANDO, textoEstado } from "../../lib/flujo-aprobacion/registro";
import { tonoArchivo } from "../../lib/flujo-aprobacion/tonos";
import { puedeTrasladar, textoTraslado, ultimaCarpeta } from "../../lib/flujo-aprobacion/traslado";
import type { ArchivoInfo, EstadoArchivo } from "../../lib/flujo-aprobacion/types";
import { baseInput, C, message, Notice } from "../presupuesto/ui";
import { linkBtn, select, td, texto, th } from "../compras/estilos";
import { Chip, claseBoton } from "./ui";
import DecidirCuadro, { AvisoVersionNueva } from "./DecidirCuadro";
import { ElegirCarpetaFlotante } from "./ElegirArchivos";

export type ModoArchivos = "por-revisar" | "mios" | "todos";

/** The file states, in the order the state filter offers them (their colors come from lib/flujo-aprobacion/tonos). */
const ESTADOS_ARCHIVO: EstadoArchivo[] = ["pendiente", "nueva-version", "aprobado", "rechazado", "retirado"];
const porRuta = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

type Datos = { yo: string; esAdmin: boolean; archivos: ArchivoInfo[] };
type Resultado = { kind: "info" | "warning" | "error"; texto: string; detalle?: string[] };
/** What a selection is for: deciding several files (phase 1) or putting several approved versions in one folder (phase 2). */
type Tanda = "decidir" | "carpeta";

/** Whether the caller can approve or reject this file now: it is their turn, or they administer the project and didn't upload it (the server checks it again). */
/** «Decidir» only for the step's responsible (11-11-2026); an administrator only on a step without responsible. */
const puedeDecidir = (a: ArchivoInfo, d: Datos) => ESPERANDO.includes(a.estado) && (a.meToca || (d.esAdmin && !a.responsables.length && a.subidoPorId !== d.yo));

/**
 * The registered files: what waits for the caller ("Por revisar", where they
 * approve or reject), what the caller uploaded ("Mis archivos"), or all of
 * them with filters. Each one opens in Trimble at the version under review and
 * shows its signatures and history.
 */
export type VistaArchivos = "me-toca" | "todos" | "mios";

/**
 * The files of one flow, inside its side panel: what waits for the caller
 * («Me toca»: decide there), all of them, or what the caller uploaded. Each
 * one opens in Trimble at the version under review and shows its signatures,
 * where its copy to the destination stands, and its history.
 */
export default function Archivos({ api, projectId, flujoId, datos, error, onCambio }: { api: FlujoApi; projectId: string; flujoId: string; datos: Datos | null; error: string; onCambio: () => void }) {
  const delFlujo = useMemo(() => (datos?.archivos ?? []).filter((a) => a.flujoId === flujoId), [datos, flujoId]);
  const meTocan = delFlujo.filter((a) => ESPERANDO.includes(a.estado) && a.meToca).length;
  const mios = delFlujo.filter((a) => a.subidoPorId === datos?.yo).length;
  const [vista, setVista] = useState<VistaArchivos>(meTocan ? "me-toca" : "todos");
  const [estado, setEstado] = useState("");
  const [buscar, setBuscar] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);
  // The files in the decision box (one, or the ones checked): a snapshot, so a reload doesn't change them under the person.
  const [decidiendo, setDecidiendo] = useState<ArchivoInfo[] | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  // Files chosen to decide together (phase 1) or to put in one folder (phase 2), never mixed (26-11-2026).
  const [seleccion, setSeleccion] = useState<{ tanda: Tanda; ids: Set<string> } | null>(null);
  // The files a bar is working on: kept while it decides or copies, even if the list reloads and they no longer qualify.
  const [enTrabajo, setEnTrabajo] = useState<Set<string> | null>(null);

  const filas = useMemo(() => {
    if (!datos) return [];
    const q = buscar.trim().toLowerCase();
    return delFlujo
      .filter((a) => (vista === "me-toca" ? ESPERANDO.includes(a.estado) && a.meToca : vista === "mios" ? a.subidoPorId === datos.yo : true))
      .filter((a) => (!estado || a.estado === estado) && (!q || a.ruta.toLowerCase().includes(q)))
      .sort((a, b) => porRuta.compare(a.ruta, b.ruta));
  }, [datos, delFlujo, vista, estado, buscar]);

  // Columns shown only when some row needs them (a cleaner table, 11-11-2026).
  const trasladableDe = (a: ArchivoInfo) => !!datos && puedeTrasladar(a, { id: datos.yo, esAdmin: datos.esAdmin }) === null;
  const conEspera = filas.some((a) => !!a.pasoNombre || a.estado === "rechazado");
  const conAcciones = !!datos && filas.some((a) => puedeDecidir(a, datos) || (trasladableDe(a) && esperaCarpeta(a)));
  // A box per file the caller can decide, or per approved version they can put in a folder, when there are two or more of that kind on screen.
  const decidibles = datos ? filas.filter((a) => puedeDecidir(a, datos)) : [];
  const copiables = datos ? filas.filter((a) => trasladableDe(a) && esperaCarpeta(a)) : [];
  const deTanda = (t: Tanda) => (t === "decidir" ? decidibles : copiables);
  const conTanda = (t: Tanda) => deTanda(t).length > 1;
  const conCasillas = conTanda("decidir") || conTanda("carpeta");
  const marcados = enTrabajo ? delFlujo.filter((a) => enTrabajo.has(a.id)) : seleccion ? deTanda(seleccion.tanda).filter((a) => seleccion.ids.has(a.id)) : [];
  const tanda: Tanda | null = seleccion && marcados.length ? seleccion.tanda : null;
  // The header box: the kind being chosen, else the files to decide.
  const tandaCabecera: Tanda = tanda ?? (conTanda("decidir") ? "decidir" : "carpeta");
  const todos = marcados.length > 0 && marcados.length === deTanda(tandaCabecera).length;
  const marcarTodos = (t: Tanda) => setSeleccion({ tanda: t, ids: new Set(deTanda(t).map((a) => a.id)) });
  const quitar = () => setSeleccion(null);
  const alternar = (t: Tanda, id: string) =>
    setSeleccion((s) => {
      const ids = new Set(s?.tanda === t ? s.ids : []);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      return { tanda: t, ids };
    });
  /** A row's box (null: none): what it selects for, and why it is off while the other kind is chosen. */
  const casillaDe = (a: ArchivoInfo) => {
    const d = conTanda("decidir") && decidibles.includes(a);
    const c = conTanda("carpeta") && copiables.includes(a);
    const t: Tanda | null = d && c ? (tanda === "carpeta" ? "carpeta" : "decidir") : d ? "decidir" : c ? "carpeta" : null;
    if (!t) return null;
    const otra = !!tanda && tanda !== t;
    return {
      marcado: !otra && seleccion?.tanda === t && seleccion.ids.has(a.id),
      onCambio: () => alternar(t, a.id),
      para: t === "decidir" ? "para decidir" : "para poner en una carpeta",
      apagada: !otra ? "" : t === "decidir" ? "Quita primero la selección de aprobados: no se mezclan con los archivos por decidir." : "Quita primero la selección de archivos por decidir: no se mezclan con los aprobados.",
    };
  };
  const trabajando = (ids: string[] | null) => setEnTrabajo(ids ? new Set(ids) : null);
  const listo = (r: Resultado) => {
    setResultado(r);
    setEnTrabajo(null);
    setSeleccion(null);
    setAbierto(null);
    onCambio();
  };
  const columnas = 2 + (conCasillas ? 1 : 0) + (conEspera ? 1 : 0) + (conAcciones ? 1 : 0);

  const chip = (v: VistaArchivos, texto: string, n: number) => (
    <button
      key={v}
      type="button"
      onClick={() => setVista(v)}
      style={{
        border: `1px solid ${vista === v ? "var(--tc-blue-600)" : C.border}`,
        background: vista === v ? "#e8f0fb" : "#fff",
        color: vista === v ? "var(--tc-blue-800)" : "var(--tc-gray-700)",
        borderRadius: 14,
        padding: "3px 11px",
        fontSize: 13,
        cursor: "pointer",
        fontFamily: "inherit",
        fontWeight: v === "me-toca" && n > 0 ? 600 : 400,
      }}
    >
      {texto} ({n})
    </button>
  );

  return (
    <div>
      {error && <Notice kind="error">{error}</Notice>}
      {resultado && (
        <Notice kind={resultado.kind} style={{ marginBottom: 8 }}>
          {resultado.texto}
          {!!resultado.detalle?.length && (
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {resultado.detalle.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        {chip("me-toca", "Me toca", meTocan)}
        {chip("todos", "Todos", delFlujo.length)}
        {chip("mios", "Subidos por mí", mios)}
        <select value={estado} onChange={(e) => setEstado(e.target.value)} style={{ ...select, fontSize: 13 }} aria-label="Estado">
          <option value="">Todos los estados</option>
          {ESTADOS_ARCHIVO.map((e) => (
            <option key={e} value={e}>
              {textoEstado({ estado: e, revisionAprobada: null })}
            </option>
          ))}
        </select>
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar archivo" style={{ ...baseInput, width: 140, fontSize: 13 }} />
      </div>
      {!datos && !error && <p style={{ ...texto, margin: 0 }}>Cargando…</p>}
      {datos && filas.length === 0 && (
        <p style={{ ...texto, margin: 0, fontSize: 13.5 }}>
          {vista === "me-toca" ? "No tienes archivos esperando tu revisión en este flujo." : vista === "mios" ? "No hay archivos de este flujo cuya última versión hayas subido tú." : "No hay archivos registrados con estos filtros."}
        </p>
      )}
      {datos && tanda === "decidir" && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10, padding: "8px 12px", border: "1px solid #b9cbe6", borderRadius: 4, background: "#f6f8fb", fontSize: 13.5 }}>
          <strong>
            {marcados.length} {marcados.length === 1 ? "archivo seleccionado" : "archivos seleccionados"}
          </strong>
          <button type="button" className={claseBoton("primario", true)} onClick={() => setDecidiendo(marcados)}>
            Decidir {marcados.length}…
          </button>
          <button type="button" style={{ ...linkBtn, fontSize: 13 }} onClick={quitar}>
            Quitar la selección
          </button>
        </div>
      )}
      {datos && decidiendo && (
        <DecidirCuadro
          api={api}
          projectId={projectId}
          flujoId={flujoId}
          archivos={decidiendo}
          yo={datos.yo}
          carpetaPrevia={ultimaCarpeta(delFlujo)}
          onCerrar={() => setDecidiendo(null)}
          onListo={(r) => {
            setDecidiendo(null);
            listo(r);
          }}
          onAbierto={(a) =>
            void api
              .abierto(a.id)
              .then((r) => r.anotado && onCambio())
              .catch(() => undefined)
          }
        />
      )}
      {datos && tanda === "carpeta" && <PonerVarios api={api} projectId={projectId} archivos={marcados} carpetaPrevia={ultimaCarpeta(delFlujo)} onQuitar={quitar} onTrabajando={trabajando} onListo={listo} />}
      {datos && conCasillas && !tanda && (
        <p style={{ fontSize: 12.5, color: "var(--tc-gray-500)", margin: "0 0 6px" }}>
          {conTanda("decidir") && conTanda("carpeta") ? (
            <>
              Marca las casillas para decidir varios archivos a la vez, o para poner varios aprobados en una carpeta. Seleccionar:{" "}
              <button type="button" style={{ ...linkBtn, fontSize: 12.5 }} onClick={() => marcarTodos("decidir")}>
                los {decidibles.length} que te tocan
              </button>
              {" · "}
              <button type="button" style={{ ...linkBtn, fontSize: 12.5 }} onClick={() => marcarTodos("carpeta")}>
                los {copiables.length} aprobados por poner en una carpeta
              </button>
            </>
          ) : conTanda("decidir") ? (
            "Marca las casillas para aprobar o rechazar varios archivos a la vez."
          ) : (
            "Marca las casillas para poner varios aprobados en una carpeta: la carpeta se elige una sola vez para todos."
          )}
        </p>
      )}
      {datos && filas.length > 0 && (
        <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 4 }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                {conCasillas && (
                  <th style={{ ...th, width: 30, textAlign: "center" }}>
                    <input
                      type="checkbox"
                      checked={todos}
                      ref={(el) => {
                        if (el) el.indeterminate = marcados.length > 0 && !todos;
                      }}
                      onChange={() => (todos ? quitar() : marcarTodos(tandaCabecera))}
                      aria-label={tandaCabecera === "decidir" ? "Seleccionar todos los que te tocan" : "Seleccionar todos los aprobados por poner en una carpeta"}
                      title={todos ? "Quitar la selección" : tandaCabecera === "decidir" ? `Seleccionar los ${decidibles.length} que te tocan` : `Seleccionar los ${copiables.length} aprobados por poner en una carpeta`}
                    />
                  </th>
                )}
                <th style={th}>Archivo</th>
                <th style={th}>Estado</th>
                {conEspera && <th style={th}>Espera</th>}
                {conAcciones && <th style={th} />}
              </tr>
            </thead>
            <tbody>
              {filas.map((a) => (
                <FilaArchivo
                  key={a.id}
                  api={api}
                  projectId={projectId}
                  a={a}
                  puede={puedeDecidir(a, datos)}
                  columnaCasillas={conCasillas}
                  casilla={casillaDe(a)}
                  abierto={abierto === a.id}
                  conEspera={conEspera}
                  conAcciones={conAcciones}
                  columnas={columnas}
                  onDecidir={() => setDecidiendo([a])}
                  onCarpeta={() => setAbierto(abierto === a.id ? null : a.id)}
                  trasladable={trasladableDe(a)}
                  onAbierto={() =>
                    // «Abrió el archivo» in the history (11-11-2026): never in the way of opening it.
                    void api
                      .abierto(a.id)
                      .then((r) => r.anotado && onCambio())
                      .catch(() => undefined)
                  }
                  onTraslado={(texto, err) => {
                    setResultado({ kind: err ? "error" : "info", texto });
                    if (!err) setAbierto(null);
                    onCambio();
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function FilaArchivo({
  api,
  projectId,
  a,
  puede,
  columnaCasillas,
  casilla,
  abierto,
  conEspera,
  conAcciones,
  columnas,
  onDecidir,
  onCarpeta,
  trasladable,
  onTraslado,
  onAbierto,
}: {
  api: FlujoApi;
  projectId: string;
  a: ArchivoInfo;
  puede: boolean;
  /** The selection column is shown (two or more files to decide, or approved versions to put in a folder). */
  columnaCasillas: boolean;
  /** This row's box (null: none). `apagada`: why it is off (the other kind is being chosen). */
  casilla: { marcado: boolean; onCambio: () => void; para: string; apagada: string } | null;
  /** «Poner en una carpeta…» is open below the row. */
  abierto: boolean;
  conEspera: boolean;
  conAcciones: boolean;
  /** How many columns the table shows (for the rows that open below). */
  columnas: number;
  onDecidir: () => void;
  onCarpeta: () => void;
  trasladable: boolean;
  onTraslado: (texto: string, error: boolean) => void;
  /** The file was opened from the extension (to note it in the history). */
  onAbierto: () => void;
}) {
  // The folder: the path without its last part (the name there may be a newer version's).
  const carpeta = a.ruta.lastIndexOf(" / ") > 0 ? a.ruta.slice(0, a.ruta.lastIndexOf(" / ")) : "";
  const rechazo = a.estado === "rechazado" ? [...a.firmas].reverse().find((f) => f.decision === "rechazado") : undefined;
  // The details stay one hover away: folder and upload on the name; signatures and the copy on the state.
  const ayudaArchivo = [carpeta, `Subió ${a.subidoPor || "—"}${a.subido ? `, ${fechaHora(a.subido)}` : ""}`, "Clic: abrir en Trimble la versión en revisión"].filter(Boolean).join("\n");
  const firmas = a.firmas.map((f) => `${f.decision === "aprobado" ? "✓" : "✗"} ${f.paso}: ${f.quien}${f.comoAdmin ? " (admin.)" : ""}${f.propia ? " (su propia versión)" : ""}, ${fechaHora(f.fecha).slice(0, 10)}${f.comentario ? ` — ${f.comentario}` : ""}`);
  const ayudaEstado = [...firmas, a.traslado?.estado === "hecho" ? `➜ ${textoTraslado(a.traslado, fechaHora)}` : ""].filter(Boolean).join("\n");
  const trasladoVisible = !!a.traslado && a.traslado.estado !== "hecho";
  return (
    <>
      <tr style={{ background: casilla?.marcado ? "#eef4fb" : a.estado === "nueva-version" ? "#fffaf2" : undefined }}>
        {columnaCasillas && (
          <td style={{ ...td, textAlign: "center", width: 30 }}>
            {casilla && (
              <input
                type="checkbox"
                checked={casilla.marcado}
                disabled={!!casilla.apagada}
                title={casilla.apagada || undefined}
                onChange={casilla.onCambio}
                aria-label={`Seleccionar «${a.nombre}» ${casilla.para}`}
              />
            )}
          </td>
        )}
        <td style={td}>
          <a href={a.enlace} target="_blank" rel="noopener noreferrer" style={{ ...linkBtn, fontWeight: 600 }} title={ayudaArchivo} onClick={onAbierto}>
            {a.nombre}
          </a>
        </td>
        <td style={td}>
          <Chip tono={tonoArchivo(a.estado)} title={ayudaEstado || undefined}>
            {textoEstado(a)}
          </Chip>
          <div style={{ fontSize: 12, color: "var(--tc-gray-500)", marginTop: 2 }}>Versión {a.revision ?? "?"}</div>
          {a.versionNueva && a.estado !== "retirado" && <AvisoVersionNueva a={a} />}
          {/* A copy that needs attention stays visible (it has its buttons); a finished one is in the tooltip. */}
          {trasladoVisible && <EstadoTraslado api={api} a={a} trasladable={trasladable} onTraslado={onTraslado} />}
        </td>
        {conEspera && (
          <td style={td}>
            {a.pasoNombre ? (
              <span title={a.pasos.length > 1 ? `Paso ${a.pasoActual + 2} de ${a.pasos.length + 1}` : undefined}>
                <strong>{a.pasoNombre}</strong>
                <div style={{ fontSize: 12.5, color: "var(--tc-gray-700)" }}>{a.responsables.length ? a.responsables.join(", ") : "Sin asignar: solo administradores"}</div>
              </span>
            ) : rechazo ? (
              <span title="La versión corregida no entra sola a este flujo: aparece como aviso en el archivo.">
                <strong>Corregir</strong>
                <div style={{ fontSize: 12.5, color: "#a1261b" }}>Motivo: {rechazo.comentario}</div>
              </span>
            ) : null}
          </td>
        )}
        {conAcciones && (
          <td style={{ ...td, whiteSpace: "nowrap" }}>
            {puede && (
              <button type="button" className={claseBoton("primario", true)} style={{ display: "flex", marginBottom: 4 }} onClick={onDecidir}>
                Decidir
              </button>
            )}
            {trasladable && esperaCarpeta(a) && (
              <button type="button" style={{ ...linkBtn, display: "block", marginBottom: 4 }} onClick={onCarpeta} title="Copiar la versión aprobada a una carpeta donde tengas permiso">
                {abierto ? "Cerrar" : a.traslado?.versionId === a.versionAprobadaId ? "Poner en otra carpeta…" : "Poner en una carpeta…"}
              </button>
            )}
          </td>
        )}
      </tr>
      {abierto && (
        <tr>
          <td style={{ ...td, background: "#f6f8fb" }} colSpan={columnas}>
            <PonerEnCarpeta api={api} projectId={projectId} a={a} onTraslado={onTraslado} />
          </td>
        </tr>
      )}
    </>
  );
}

const COLOR_TRASLADO: Record<NonNullable<ArchivoInfo["traslado"]>["estado"], string> = {
  hecho: "#1e6b2c",
  "en-curso": "#8a5a00",
  pendiente: "#8a5a00",
  diferencia: "#a1261b",
  error: "#a1261b",
};

/**
 * Where the approved version stands in its folder, and what the approver or an
 * administrator can do: copy again after an error, or replace a file with that
 * name that didn't come from the flow (after seeing it).
 */
function EstadoTraslado({ api, a, trasladable, onTraslado }: { api: FlujoApi; a: ArchivoInfo; trasladable: boolean; onTraslado: (texto: string, error: boolean) => void }) {
  const [ocupado, setOcupado] = useState(false);
  const t = a.traslado!;
  async function pedir(paso: "trasladar" | "reemplazar") {
    setOcupado(true);
    try {
      const r = await api.traslado(paso, a.id, paso === "reemplazar" ? t.diferenciaVersionId : null);
      onTraslado(r.mensaje, r.traslado?.estado === "error");
    } catch (err) {
      onTraslado(message(err), true);
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div style={{ marginTop: 4, fontSize: 12, color: COLOR_TRASLADO[t.estado] }} title={t.mensaje || undefined}>
      {t.estado === "hecho" ? "➜ " : t.estado === "en-curso" ? "⏳ " : "⚠ "}
      {textoTraslado(t, fechaHora)}
      {(t.estado === "error" || t.estado === "pendiente") && t.mensaje && <div style={{ color: "var(--tc-gray-700)" }}>{t.mensaje}</div>}
      {t.estado === "diferencia" && <div style={{ color: "var(--tc-gray-700)" }}>{t.diferenciaTexto}</div>}
      {trasladable && (t.estado === "error" || t.estado === "pendiente") && (
        <button type="button" disabled={ocupado} onClick={() => pedir("trasladar")} style={{ ...linkBtn, fontSize: 12, display: "block", marginTop: 2 }}>
          {ocupado ? "Copiando…" : "Copiar otra vez"}
        </button>
      )}
      {trasladable && t.estado === "diferencia" && (
        <button type="button" disabled={ocupado} onClick={() => pedir("reemplazar")} style={{ ...linkBtn, fontSize: 12, display: "block", marginTop: 2 }} title="La versión aprobada queda encima como versión nueva; la otra sigue en el historial de versiones de Trimble">
          {ocupado ? "Copiando…" : "Reemplazar ahí (queda como versión nueva)"}
        </button>
      )}
    </div>
  );
}

/**
 * The chosen folder in one line, and «Elegir carpeta» / «Cambiar carpeta» to
 * open the floating explorer (redesign phase 6: the same explorer everywhere).
 */
function LineaCarpeta({
  api,
  projectId,
  carpeta,
  nota,
  deshabilitado,
  onElegir,
}: {
  api: FlujoApi;
  projectId: string;
  carpeta: { id: string; ruta: string } | null;
  nota?: string;
  deshabilitado?: boolean;
  onElegir: (c: { id: string; ruta: string }) => void;
}) {
  const [explorando, setExplorando] = useState(false);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, padding: "7px 10px", fontSize: 13.5 }}>
      <span aria-hidden="true">📁</span>
      {carpeta ? (
        <strong title={carpeta.ruta} style={{ overflowWrap: "anywhere" }}>
          {carpeta.ruta}
        </strong>
      ) : (
        <span style={{ color: "var(--tc-gray-500)" }}>sin elegir</span>
      )}
      {carpeta && nota && <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>· {nota}</span>}
      <button type="button" className={claseBoton("enlace", true)} style={{ marginLeft: "auto" }} onClick={() => setExplorando(true)} disabled={deshabilitado}>
        {carpeta ? "Cambiar carpeta" : "Elegir carpeta"}
      </button>
      {explorando && (
        <ElegirCarpetaFlotante
          api={api}
          projectId={projectId}
          inicial={carpeta?.id ?? null}
          titulo="Poner en una carpeta"
          boton="Usar esta carpeta"
          onElegir={(c) => {
            onElegir(c);
            setExplorando(false);
          }}
          onCancelar={() => setExplorando(false)}
        />
      )}
    </div>
  );
}

/** «Poner en una carpeta…»: the approved version (not yet in a folder, or whose copy failed) goes to the folder chosen. */
function PonerEnCarpeta({ api, projectId, a, onTraslado }: { api: FlujoApi; projectId: string; a: ArchivoInfo; onTraslado: (texto: string, error: boolean) => void }) {
  const [carpeta, setCarpeta] = useState<{ id: string; ruta: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  async function poner() {
    if (!carpeta) return;
    setOcupado(true);
    setError("");
    try {
      const r = await api.traslado("trasladar", a.id, null, carpeta.id);
      onTraslado(r.mensaje, r.traslado?.estado === "error");
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div style={{ display: "grid", gap: 8, maxWidth: 760 }}>
      <div style={{ fontSize: 13.5 }}>
        ¿Dónde poner la <strong>versión {a.revisionAprobada ?? "?"} aprobada</strong> de «{a.nombre}»? Se copia con el mismo nombre; el archivo sigue también donde está.
      </div>
      <LineaCarpeta api={api} projectId={projectId} carpeta={carpeta} deshabilitado={ocupado} onElegir={setCarpeta} />
      <div style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>Solo sirven carpetas donde Trimble te deja subir archivos, y no la carpeta donde está el archivo. Si ahí ya hay un archivo con ese nombre que no llegó por el flujo, se pregunta antes de reemplazarlo.</div>
      {error && <Notice kind="error">{error}</Notice>}
      <div>
        <button type="button" disabled={!carpeta || ocupado} onClick={() => void poner()} className={claseBoton("primario", true)}>
          {ocupado ? "Copiando…" : carpeta ? `Poner en «${nombreDeRuta(carpeta.ruta)}»` : "Elige la carpeta"}
        </button>
      </div>
    </div>
  );
}

/**
 * Several approved versions put in one folder chosen once (26-11-2026, phase
 * 2). The last folder used in this flow is proposed; the ones already in that
 * folder are left out (the copy would come back to review); the rest are
 * copied one after the other with the progress on screen, and the server
 * checks each one as when it goes alone.
 */
function PonerVarios({
  api,
  projectId,
  archivos,
  carpetaPrevia,
  onQuitar,
  onTrabajando,
  onListo,
}: {
  api: FlujoApi;
  projectId: string;
  archivos: ArchivoInfo[];
  /** The folder last used in this flow, proposed. */
  carpetaPrevia: { id: string; ruta: string } | null;
  onQuitar: () => void;
  /** The files being copied (null: done), so the bar stays while the list reloads. */
  onTrabajando: (ids: string[] | null) => void;
  onListo: (r: Resultado) => void;
}) {
  const [carpeta, setCarpeta] = useState(carpetaPrevia);
  const [copiando, setCopiando] = useState<{ n: number; de: number; nombre: string } | null>(null);
  const [error, setError] = useState("");
  const n = archivos.length;
  const enEsa = carpeta ? archivos.filter((a) => a.carpetaId === carpeta.id) : [];
  const van = archivos.filter((a) => !enEsa.includes(a));
  const ocupado = !!copiando;

  async function poner() {
    if (!carpeta || !van.length) return;
    setError("");
    onTrabajando(archivos.map((a) => a.id));
    try {
      const r = await copiarUnoPorUno(
        van.map((a) => ({ archivoId: a.id, nombre: a.nombre, carpetaId: carpeta.id })),
        (c) => api.traslado("trasladar", c.archivoId, null, c.carpetaId),
        (i, de, nombre) => setCopiando({ n: i, de, nombre })
      );
      if (r.detenido && !r.hechas) {
        // Refused for all of them (read-only folder, session ended): choose again here.
        setError(r.detenido);
        onTrabajando(null);
        return;
      }
      const detalle = [...enEsa.map((a) => `${a.nombre}: ya está en «${carpeta.ruta}», no se copió.`), ...r.problemas];
      onListo({ kind: detalle.length || r.detenido ? "warning" : "info", texto: textoCopias(r, carpeta.ruta), detalle });
    } catch (err) {
      setError(message(err));
      onTrabajando(null);
    } finally {
      setCopiando(null);
    }
  }

  return (
    <div style={{ display: "grid", gap: 8, marginBottom: 10, padding: "10px 12px", border: "1px solid #b9cbe6", borderRadius: 4, background: "#f6f8fb" }}>
      <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", fontSize: 13.5 }}>
        <strong>
          {n} {n === 1 ? "aprobado seleccionado" : "aprobados seleccionados"}
        </strong>
        <span>para poner en una carpeta</span>
        <button type="button" style={{ ...linkBtn, fontSize: 13 }} onClick={onQuitar} disabled={ocupado}>
          Quitar la selección
        </button>
      </div>
      <div style={{ fontSize: 13, color: "var(--tc-gray-700)" }}>Se copia la versión aprobada de cada uno, con el mismo nombre; los archivos siguen también donde están. La carpeta se elige una sola vez para todos.</div>
      <LineaCarpeta
        api={api}
        projectId={projectId}
        carpeta={carpeta}
        nota={carpetaPrevia && carpeta?.id === carpetaPrevia.id ? "última usada" : undefined}
        deshabilitado={ocupado}
        onElegir={(c) => {
          setCarpeta(c);
          setError("");
        }}
      />
      {carpeta && enEsa.length > 0 && (
        <Notice kind="warning">
          {enEsa.length === n ? (n === 1 ? "Ese archivo ya está" : "Todos ya están") : `${enEsa.length} de ellos ya ${enEsa.length === 1 ? "está" : "están"}`} en «{carpeta.ruta}»: la copia sería una versión nueva del mismo archivo y volvería a revisión, así que{" "}
          {enEsa.length === 1 ? "ese no se copia" : "esos no se copian"}.{enEsa.length === n ? " Elige otra carpeta." : ""}
        </Notice>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {copiando && (
        <Notice kind="info">
          Copiando {copiando.n} de {copiando.de}: «{copiando.nombre}»…
        </Notice>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" disabled={!carpeta || !van.length || ocupado} onClick={() => void poner()} className={claseBoton("primario", true)}>
          {ocupado ? "Copiando…" : !carpeta ? "Elige la carpeta" : `Poner ${van.length} en «${nombreDeRuta(carpeta.ruta)}»`}
        </button>
        <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>Si ahí ya hay un archivo con ese nombre que no llegó por el flujo, ese queda en espera con su botón para reemplazarlo.</span>
      </div>
    </div>
  );
}
