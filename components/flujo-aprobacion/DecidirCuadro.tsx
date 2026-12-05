"use client";

import { useRef, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { FlujoApi } from "../../lib/flujo-aprobacion/client";
import { copiarUnoPorUno, textoCopias, type Copia, type PausaChoque, type RespuestaChoque } from "../../lib/flujo-aprobacion/copias";
import { nombreDeRuta } from "../../lib/flujo-aprobacion/flujos";
import type { ArchivoInfo } from "../../lib/flujo-aprobacion/types";
import { baseInput, message, Notice } from "../presupuesto/ui";
import { linkBtn } from "../compras/estilos";
import { ElegirCarpetaFlotante } from "./ElegirArchivos";
import { claseBoton, Modal } from "./ui";
import s from "./ui/ui.module.css";

export type ResultadoDecision = { kind: "info" | "warning" | "error"; texto: string; detalle?: string[] };
type Carpeta = { id: string; ruta: string };

/**
 * The notice of a newer version in Trimble (the flow keeps its own, 10-11-2026):
 * which one, who uploaded it and when, and a link to open it and compare.
 */
export function AvisoVersionNueva({ a }: { a: ArchivoInfo }) {
  const v = a.versionNueva!;
  return (
    <div style={{ marginTop: 4, fontSize: 12, lineHeight: 1.4, color: "#7a4b00", background: "#fff7e6", border: "1px solid #f3d9a4", borderRadius: 4, padding: "4px 8px", maxWidth: 360 }}>
      <strong>Hay una versión más nueva en Trimble:</strong> versión {v.revision ?? "?"}
      {v.nombre && v.nombre !== a.nombre ? ` («${v.nombre}»)` : ""}, subida por {v.subidoPor || "—"}
      {v.subido ? ` el ${fechaHora(v.subido)}` : ""}. Este flujo revisa la versión {a.revision ?? "?"}.{" "}
      {a.enlaceNueva && (
        <a href={a.enlaceNueva} target="_blank" rel="noopener noreferrer" style={{ ...linkBtn, fontSize: 12 }} title="Abrir en Trimble la versión más nueva, para comparar">
          Ver la versión {v.revision ?? "nueva"}
        </a>
      )}
    </div>
  );
}

/**
 * One floating box to approve or reject one file or several (redesign phase 5,
 * 04-12-2026): the switch Aprobar / Rechazar, the files with their fixed
 * version, what to do with the approved versions on the last step (leave them,
 * or copy them to a folder: the last one used is proposed), one comment or
 * reason, and the progress while copying. If the folder already has a file
 * with that name that didn't come from the flow, the copying pauses and asks
 * «Crear nueva versión» or «Omitir» (owner's rule 2: nothing is overwritten
 * unseen). One file is decided with `decidir` (the server copies it), several
 * with `decidirVarios` and then one copy per file.
 */
export default function DecidirCuadro({
  api,
  projectId,
  flujoId,
  archivos,
  yo,
  carpetaPrevia,
  onCerrar,
  onListo,
  onAbierto,
}: {
  api: FlujoApi;
  projectId: string;
  flujoId: string;
  archivos: ArchivoInfo[];
  yo: string;
  /** The folder last used in this flow, proposed. */
  carpetaPrevia: Carpeta | null;
  onCerrar: () => void;
  onListo: (r: ResultadoDecision) => void;
  /** A file was opened from the box (to note it in the history). */
  onAbierto: (a: ArchivoInfo) => void;
}) {
  const n = archivos.length;
  const uno = n === 1 ? archivos[0] : null;
  const [decision, setDecision] = useState<"aprobar" | "rechazar">("aprobar");
  const [comentario, setComentario] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [copiando, setCopiando] = useState<{ n: number; de: number; nombre: string } | null>(null);
  const [error, setError] = useState("");
  const enUltimo = archivos.filter((a) => a.pasoActual === a.pasos.length - 1);
  const eligeCarpeta = enUltimo.some((a) => !a.destino);
  // One file proposes the folder of its previous approved version; otherwise the last one used in the flow.
  const anterior = uno?.traslado?.carpetaId ? { id: uno.traslado.carpetaId, ruta: uno.traslado.carpetaRuta } : null;
  const propuesta = anterior ?? carpetaPrevia;
  const [modo, setModo] = useState<"dejar" | "carpeta">(propuesta ? "carpeta" : "dejar");
  const [carpeta, setCarpeta] = useState<Carpeta | null>(propuesta);
  const [explorando, setExplorando] = useState(false);
  const aprobar = decision === "aprobar";
  const conCarpeta = aprobar && eligeCarpeta && modo === "carpeta";
  const faltaCarpeta = conCarpeta && !carpeta;
  const conNueva = archivos.filter((a) => a.versionNueva).length;
  const pasos = [...new Set(archivos.map((a) => a.pasoNombre).filter(Boolean))];

  // The pause on a file already in the folder: the question on screen and who waits for its answer.
  const [choque, setChoque] = useState<{ nombre: string; mensaje: string; quedan: number } | null>(null);
  const [igual, setIgual] = useState(false);
  const esperando = useRef<((r: RespuestaChoque) => void) | null>(null);
  const recordada = useRef<RespuestaChoque | null>(null);

  const pausa: PausaChoque = {
    preguntar: (c: Copia, mensaje: string, quedan: number) =>
      recordada.current
        ? Promise.resolve(recordada.current)
        : new Promise<RespuestaChoque>((resolver) => {
            esperando.current = resolver;
            setIgual(false);
            setChoque({ nombre: c.nombre, mensaje, quedan });
          }),
    reemplazar: (c: Copia, siVersion: string | null) => api.traslado("reemplazar", c.archivoId, siVersion),
  };

  function responder(r: RespuestaChoque) {
    if (igual && choque && choque.quedan > 0) recordada.current = r;
    setChoque(null);
    esperando.current?.(r);
    esperando.current = null;
  }

  async function copiar(lista: Copia[], primero?: (c: Copia) => Promise<{ traslado: ArchivoInfo["traslado"]; mensaje: string }>) {
    const r = await copiarUnoPorUno(lista, primero ?? ((c) => api.traslado("trasladar", c.archivoId, null, c.carpetaId)), (i, de, nombre) => setCopiando({ n: i, de, nombre }), pausa);
    setCopiando(null);
    return r;
  }

  async function decidirUno(a: ArchivoInfo) {
    const res = await api.decidir(decision, a.id, a.versionId, comentario, conCarpeta ? carpeta?.id : null);
    const t = res.traslado;
    if (t?.estado !== "diferencia") {
      onListo({ kind: "info", texto: [res.mensaje, res.aviso].filter(Boolean).join(" ") });
      return;
    }
    // Approved, and its folder already has a file with that name: ask before anything is overwritten.
    const r = await copiar([{ archivoId: a.id, nombre: a.nombre, carpetaId: t.carpetaId }], async () => ({ traslado: t, mensaje: t.diferenciaTexto || t.mensaje }));
    const base = `«${a.nombre}» queda aprobado (versión ${a.revision ?? "?"}).`;
    const copia = r.hechas ? `La versión aprobada quedó en «${t.carpetaRuta}» como versión nueva del archivo que ya estaba (el anterior sigue en el historial de versiones de Trimble).` : "";
    onListo({ kind: r.problemas.length ? "warning" : "info", texto: [base, copia, res.aviso].filter(Boolean).join(" "), detalle: r.problemas });
  }

  async function decidirVarios() {
    const r = await api.decidirVarios(
      decision,
      flujoId,
      archivos.map((a) => ({ archivoId: a.id, versionId: a.versionId })),
      comentario,
      conCarpeta ? carpeta?.id : null
    );
    const copias = await copiar(r.copiar);
    const fallidos = r.resultados.filter((x) => !x.ok).map((x) => `${x.nombre}: ${x.texto}`);
    const ojos = r.resultados.filter((x) => x.ok && x.texto.includes("Ojo:")).map((x) => `${x.nombre}: ${x.texto}`);
    onListo({
      kind: fallidos.length || copias.problemas.length || copias.detenido ? "warning" : "info",
      texto: [r.mensaje, ...r.avisos, textoCopias(copias)].filter(Boolean).join(" "),
      detalle: [...fallidos, ...copias.problemas, ...ojos],
    });
  }

  async function confirmar() {
    if (!aprobar && comentario.trim().length < 3) {
      setError("Escribe el motivo del rechazo: el modelador lo necesita para corregir.");
      return;
    }
    if (faltaCarpeta) {
      setError(`Elige la carpeta donde poner ${n === 1 ? "la versión aprobada" : "las versiones aprobadas"}, o marca «Dejar en la ubicación actual».`);
      return;
    }
    setOcupado(true);
    setError("");
    recordada.current = null;
    try {
      if (uno) await decidirUno(uno);
      else await decidirVarios();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
      setCopiando(null);
      setChoque(null);
    }
  }

  const textoBoton = ocupado
    ? copiando
      ? "Copiando…"
      : aprobar
        ? "Aprobando…"
        : "Rechazando…"
    : aprobar
      ? conCarpeta && carpeta
        ? `Aprobar${n > 1 ? ` ${n}` : ""} y copiar`
        : uno
          ? `Aprobar «${uno.pasoNombre}»`
          : `Aprobar ${n}`
      : `Rechazar${n > 1 ? ` ${n}` : ""}`;

  return (
    <Modal
      titulo={uno ? `Decidir «${uno.nombre}»` : `Decidir ${n} archivos`}
      onCerrar={() => !ocupado && onCerrar()}
      ancho={620}
      pie={
        <>
          <button type="button" className={claseBoton("secundario")} onClick={onCerrar} disabled={ocupado}>
            Cancelar
          </button>
          <button type="button" className={claseBoton(aprobar ? "aprobar" : "peligro")} onClick={() => void confirmar()} disabled={ocupado} style={{ opacity: faltaCarpeta ? 0.6 : 1 }} title={faltaCarpeta ? "Elige la carpeta primero" : undefined}>
            {aprobar && !ocupado ? "✓ " : !aprobar && !ocupado ? "✕ " : ""}
            {textoBoton}
          </button>
        </>
      }
    >
      <div style={{ display: "grid", gap: 12 }}>
        <div className={s.segmento} role="group" aria-label="Decisión">
          <button type="button" aria-pressed={aprobar} className={aprobar ? s.segAprobar : undefined} onClick={() => setDecision("aprobar")} disabled={ocupado}>
            ✓ Aprobar{n > 1 ? ` (${n})` : ""}
          </button>
          <button type="button" aria-pressed={!aprobar} className={!aprobar ? s.segRechazar : undefined} onClick={() => setDecision("rechazar")} disabled={ocupado}>
            ✕ Rechazar{n > 1 ? ` (${n})` : ""}
          </button>
        </div>

        {uno ? (
          <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>
            Decides sobre la <strong>versión {uno.revision ?? "?"}</strong> en el paso <strong>«{uno.pasoNombre}»</strong>.{" "}
            <a href={uno.enlace} target="_blank" rel="noopener noreferrer" style={linkBtn} onClick={() => onAbierto(uno)}>
              Ábrela en Trimble
            </a>{" "}
            antes de decidir.
            {uno.pasoActual === uno.pasos.length - 1
              ? uno.destino
                ? " Es el último paso: al aprobar queda aprobado y se copia a la carpeta destino."
                : " Es el último paso: al aprobar queda aprobado."
              : ` Al aprobar pasa a «${uno.pasos[uno.pasoActual + 1]?.nombre}».`}
            {uno.subidoPorId === yo && " Tú subiste esta versión: como responsable del paso puedes decidirla, y la firma queda anotada como «su propia versión»."}
            {uno.versionNueva && (
              <>
                <AvisoVersionNueva a={uno} />
                <div style={{ marginTop: 4 }}>
                  Tu decisión es sobre la versión {uno.revision ?? "?"}; la versión {uno.versionNueva.revision ?? "nueva"} no entra a este flujo. Si la que vale es la nueva, rechaza esta diciendo el motivo.
                </div>
              </>
            )}
          </div>
        ) : (
          <>
            <ul className={s.listaDecidir} aria-label="Archivos">
              {archivos.map((a) => (
                <li key={a.id}>
                  <span aria-hidden="true">📄</span>
                  <a href={a.enlace} target="_blank" rel="noopener noreferrer" style={{ ...linkBtn, fontSize: 13 }} onClick={() => onAbierto(a)} title="Abrir en Trimble la versión en revisión">
                    {a.nombre}
                  </a>
                  <span className={s.version} title="La versión de este flujo: es la que se decide">
                    {a.pasoNombre ? `${a.pasoNombre} · ` : ""}v{a.revision ?? "?"} (fija)
                  </span>
                </li>
              ))}
            </ul>
            {(pasos.length > 1 || conNueva > 0) && (
              <div style={{ fontSize: 13, color: "var(--color-text-muted)" }}>
                {pasos.length > 1 && `Están en pasos distintos: ${pasos.map((p) => `«${p}»`).join(", ")}. `}
                {conNueva > 0 && `${conNueva === 1 ? "1 tiene" : `${conNueva} tienen`} una versión más nueva en Trimble: esa no entra a este flujo.`}
              </div>
            )}
          </>
        )}

        {aprobar && eligeCarpeta && (
          <div className={s.cajaDestino}>
            <div style={{ fontWeight: 600 }}>
              {n === 1 ? "Último paso: ¿qué hacer con la versión aprobada?" : enUltimo.length === n ? "Último paso: ¿qué hacer con las versiones aprobadas?" : `${enUltimo.length} de ellos están en el último paso: ¿qué hacer con sus versiones aprobadas?`}
            </div>
            <label style={{ cursor: "pointer" }}>
              <input type="radio" name="destino-decision" checked={modo === "dejar"} onChange={() => setModo("dejar")} disabled={ocupado} /> Dejar en la ubicación actual
            </label>
            <label style={{ cursor: "pointer" }}>
              <input
                type="radio"
                name="destino-decision"
                checked={modo === "carpeta"}
                disabled={ocupado}
                onChange={() => {
                  setModo("carpeta");
                  if (!carpeta) setExplorando(true);
                }}
              />{" "}
              Copiar {n === 1 ? "la aprobada" : "los aprobados"} a una carpeta
            </label>
            {modo === "carpeta" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginLeft: 24, background: "#fff", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "7px 10px" }}>
                <span aria-hidden="true">📁</span>
                {carpeta ? (
                  <strong title={carpeta.ruta} style={{ overflowWrap: "anywhere" }}>
                    {carpeta.ruta}
                  </strong>
                ) : (
                  <span style={{ color: "var(--color-text-muted)" }}>sin elegir</span>
                )}
                {carpeta && propuesta && carpeta.id === propuesta.id && <span style={{ color: "var(--color-text-muted)", fontSize: 12.5 }}>· {anterior ? "donde quedó la aprobada anterior" : "última usada"}</span>}
                <button type="button" className={claseBoton("enlace", true)} style={{ marginLeft: "auto" }} onClick={() => setExplorando(true)} disabled={ocupado}>
                  {carpeta ? "Cambiar carpeta" : "Elegir carpeta"}
                </button>
              </div>
            )}
          </div>
        )}
        {explorando && (
          <ElegirCarpetaFlotante
            api={api}
            projectId={projectId}
            inicial={carpeta?.id ?? null}
            onElegir={(c) => {
              setCarpeta(c);
              setModo("carpeta");
              setExplorando(false);
              setError("");
            }}
            onCancelar={() => {
              setExplorando(false);
              if (!carpeta) setModo("dejar");
            }}
          />
        )}

        <label>
          <span style={{ display: "block", fontSize: 13, fontWeight: 600, color: "var(--color-text)", marginBottom: 4 }}>
            {aprobar ? `Comentario${n > 1 ? " para todos" : ""} (opcional)` : `Motivo del rechazo${n > 1 ? " para todos" : ""} (obligatorio)`}
          </span>
          <textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            maxLength={1000}
            rows={3}
            disabled={ocupado}
            style={{ ...baseInput, width: "100%", fontSize: 14, resize: "vertical", boxSizing: "border-box" }}
            placeholder={aprobar ? "Por ejemplo: revisados, cumplen con la NSR-10" : "Por ejemplo: faltan los ejes en la planta del piso 3"}
          />
        </label>

        {copiando && (
          <div style={{ display: "grid", gap: 4, fontSize: 13 }} role="status">
            <span>
              Copiando {copiando.n} de {copiando.de}: «{copiando.nombre}»…
            </span>
            <div className={s.progreso}>
              <span style={{ width: `${Math.round(((copiando.n - 1) / copiando.de) * 100)}%` }} />
            </div>
          </div>
        )}
        {choque && (
          <div className={s.choque} role="alert">
            <strong>⚠ Pausado: ya hay un archivo con ese nombre</strong>
            <span>
              «{choque.nombre}» existe en la carpeta y no llegó por este flujo. No se sobrescribe sin tu permiso. {choque.mensaje}
            </span>
            <span style={{ color: "var(--color-text-muted)" }}>«Crear nueva versión» pone la aprobada encima; la otra sigue en el historial de versiones de Trimble.</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button type="button" className={claseBoton("primario", true)} onClick={() => responder("nueva-version")}>
                Crear nueva versión
              </button>
              <button type="button" className={claseBoton("secundario", true)} onClick={() => responder("omitir")}>
                Omitir
              </button>
              {choque.quedan > 0 && (
                <label style={{ fontSize: 12.5, cursor: "pointer" }}>
                  <input type="checkbox" checked={igual} onChange={(e) => setIgual(e.target.checked)} /> Hacer lo mismo con los siguientes que choquen
                </label>
              )}
            </div>
          </div>
        )}
        {error && <Notice kind="error">{error}</Notice>}
        {carpeta && conCarpeta && !ocupado && <div style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>Se copia con el mismo nombre a «{nombreDeRuta(carpeta.ruta)}»; {n === 1 ? "el archivo sigue" : "los archivos siguen"} también donde {n === 1 ? "está" : "están"}.</div>}
        <div style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>Se avisa por correo a quien siga, o a quien subió el archivo si lo rechazas.</div>
      </div>
    </Modal>
  );
}
