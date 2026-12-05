"use client";

import { CSSProperties, ReactNode, useEffect, useState } from "react";
import type { FlujoApi } from "../../lib/flujo-aprobacion/client";
import { filtrarPorTipo, tiposPresentes, type TipoArchivo } from "../../lib/flujo-aprobacion/explorador";
import type { CarpetaInfo, ItemCarpeta } from "../../lib/publicar/types";
import { message, Notice } from "../presupuesto/ui";
import { Chip, claseBoton, Modal } from "./ui";

export interface ArchivoParaFlujo {
  id: string;
  nombre: string;
  /** "Proyecto / Planos / Estructura / plano.pdf", as the flow keeps it. */
  ruta: string;
  /** Its latest version number now (the one fixed on saving). */
  revision?: number | null;
}

type Carpeta = { id: string; ruta: string };

const AZUL = "var(--color-primary, #0063a3)";
const fila: CSSProperties = { display: "flex", alignItems: "center", gap: 12, padding: "0 14px", minHeight: 44, borderBottom: "1px solid #eef1f4", fontSize: 14.5, color: "var(--color-text, #1f2937)" };
const recorte: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 };

function IconoCarpeta() {
  return (
    <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M1 3a2 2 0 0 1 2-2h5l2 2h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="#5f6b7a" />
    </svg>
  );
}

function IconoArchivo() {
  return (
    <svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true" style={{ flex: "none" }}>
      <path d="M2 0h8l6 6v12a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill="#3d4652" />
      <path d="M10 0v6h6" fill="#8d97a5" />
    </svg>
  );
}

function Flecha() {
  return (
    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true" style={{ flex: "none", marginLeft: "auto" }}>
      <path d="M2 2l6 6-6 6" fill="none" stroke="#3d4652" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The folder open in the explorer. A folder chosen before that is gone opens the root instead. */
function useCarpeta(api: Pick<FlujoApi, "carpeta">, projectId: string, inicial: string | null) {
  const [folderId, setFolderId] = useState<string | null>(inicial);
  const [info, setInfo] = useState<CarpetaInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError("");
    api
      .carpeta(projectId, folderId)
      .then((r) => vigente && setInfo(r))
      .catch((err) => {
        if (!vigente) return;
        if (folderId && folderId === inicial) setFolderId(null);
        else setError(message(err));
      })
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [api, projectId, folderId, inicial]);
  // The project's name stands for its root folder, as in Trimble.
  const migas = info ? info.carpeta.ruta.map((r, i) => ({ id: r.id, nombre: i === 0 ? info.proyecto.nombre || r.nombre : r.nombre })) : [];
  const ruta = info ? info.carpeta.ruta.map((r) => r.nombre).join(" / ") : "";
  return { info, cargando, error, migas, ruta, abrir: setFolderId };
}

/**
 * The one floating explorer of Flujos documentales (redesign phase 6,
 * 04-12-2026), a single column like Trimble's: breadcrumbs, folders that open
 * on click, the files, and an optional filter by type. «Añadir archivos» and
 * «Guardar en carpeta» are this frame with their own rows and footer; being a
 * `Modal`, Escape closes only this box, never the one behind it.
 */
function Explorador({
  titulo,
  ayuda,
  carpeta,
  filtro,
  arriba,
  fila: pintarFila,
  pie,
  onCancelar,
}: {
  titulo: string;
  ayuda: string;
  carpeta: ReturnType<typeof useCarpeta>;
  /** The type filter (only in «Añadir archivos»). */
  filtro?: { tipo: TipoArchivo | ""; onTipo: (t: TipoArchivo | "") => void };
  /** Something next to the breadcrumbs (e.g. «Marcar todos»). */
  arriba?: ReactNode;
  fila: (it: ItemCarpeta) => ReactNode;
  pie: ReactNode;
  onCancelar: () => void;
}) {
  const { info, cargando, error, migas, abrir } = carpeta;
  const presentes = info ? tiposPresentes(info.items) : [];
  const opciones = filtro?.tipo && !presentes.includes(filtro.tipo) ? [...presentes, filtro.tipo] : presentes;
  const items = info ? filtrarPorTipo(info.items, filtro?.tipo ?? "") : [];
  const ocultos = info && filtro?.tipo ? info.items.filter((it) => it.tipo === "archivo").length - items.filter((it) => it.tipo === "archivo").length : 0;

  return (
    <Modal titulo={titulo} onCerrar={onCancelar} ancho={520} alto={640} pie={pie}>
      <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0, gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, color: "var(--color-text-muted)" }}>
          <span style={{ flex: "1 1 180px" }}>{ayuda}</span>
          {filtro && opciones.length > 1 && (
            <select value={filtro.tipo} onChange={(e) => filtro.onTipo(e.target.value as TipoArchivo | "")} aria-label="Tipo de archivo" style={{ font: "inherit", fontSize: 13, padding: "4px 6px", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", background: "#fff" }}>
              <option value="">Todos los tipos</option>
              {opciones.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </div>
        <nav aria-label="Carpetas" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 14.5, minHeight: 24 }}>
          {migas.length > 1 && (
            <button type="button" onClick={() => abrir(migas[migas.length - 2].id)} aria-label="Volver a la carpeta anterior" title="Volver" style={{ border: "none", background: "transparent", cursor: "pointer", padding: "0 6px 0 0", fontSize: 18, lineHeight: 1, color: "var(--color-text-muted)" }}>
              ‹
            </button>
          )}
          {migas.map((m, i) => (
            <span key={m.id} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              {i > 0 && <span style={{ color: "var(--color-text-muted)" }}>/</span>}
              {i < migas.length - 1 ? (
                <button type="button" onClick={() => abrir(m.id)} style={{ border: "none", background: "transparent", color: AZUL, cursor: "pointer", padding: 0, font: "inherit" }}>
                  {m.nombre}
                </button>
              ) : (
                <span aria-current="location">{m.nombre}</span>
              )}
            </span>
          ))}
          {arriba && <span style={{ marginLeft: "auto" }}>{arriba}</span>}
        </nav>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", background: "#fff", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)" }}>
          {error ? (
            <Notice kind="error" style={{ margin: 12 }}>
              {error}
            </Notice>
          ) : cargando && !info ? (
            <div style={{ ...fila, color: "var(--color-text-muted)", borderBottom: "none" }}>Cargando…</div>
          ) : info && info.items.length === 0 ? (
            <div style={{ ...fila, color: "var(--color-text-muted)", borderBottom: "none" }}>Carpeta vacía.</div>
          ) : (
            <div style={{ opacity: cargando ? 0.5 : 1 }}>
              {items.map((it) =>
                it.tipo === "carpeta" ? (
                  <button key={it.id} type="button" onClick={() => abrir(it.id)} title="Abrir la carpeta" style={{ ...fila, width: "100%", border: "none", borderBottom: fila.borderBottom, background: "transparent", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
                    <IconoCarpeta />
                    <span style={recorte}>{it.nombre}</span>
                    <Flecha />
                  </button>
                ) : (
                  <div key={it.id}>{pintarFila(it)}</div>
                )
              )}
              {ocultos > 0 && (
                <div style={{ ...fila, borderBottom: "none", fontSize: 12.5, color: "var(--color-text-muted)" }}>
                  {ocultos} {ocultos === 1 ? "archivo de otro tipo oculto" : "archivos de otros tipos ocultos"} por el filtro.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/**
 * Picking the flow's files: files are checked (several, from different
 * folders: the marks stay while moving between folders), with a filter by
 * type. The files already in the flow show «Ya añadido» and can't be picked
 * again. Nothing changes in the form until «Añadir archivos».
 */
export default function ElegirArchivos({
  api,
  projectId,
  yaElegidos,
  maximo,
  onAnadir,
  onCancelar,
}: {
  api: Pick<FlujoApi, "carpeta">;
  projectId: string;
  /** Ids of the files already in the flow. */
  yaElegidos: string[];
  /** How many more files fit in the flow. */
  maximo: number;
  onAnadir: (archivos: ArchivoParaFlujo[]) => void;
  onCancelar: () => void;
}) {
  const carpeta = useCarpeta(api, projectId, null);
  const [tipo, setTipo] = useState<TipoArchivo | "">("");
  const [marcados, setMarcados] = useState<ArchivoParaFlujo[]>([]);
  const { info, cargando, ruta } = carpeta;

  const archivoDe = (id: string, nombre: string): ArchivoParaFlujo => ({ id, nombre, ruta: `${ruta} / ${nombre}`, revision: info?.items.find((x) => x.id === id)?.revision ?? null });
  const libres = info ? filtrarPorTipo(info.items, tipo).filter((it) => it.tipo === "archivo" && !yaElegidos.includes(it.id)) : [];
  const todosAqui = libres.length > 0 && libres.every((it) => marcados.some((m) => m.id === it.id));
  const pasado = marcados.length > maximo;

  function alternar(id: string, nombre: string) {
    setMarcados((ms) => (ms.some((m) => m.id === id) ? ms.filter((m) => m.id !== id) : [...ms, archivoDe(id, nombre)]));
  }
  function marcarTodos() {
    setMarcados((ms) => (todosAqui ? ms.filter((m) => !libres.some((it) => it.id === m.id)) : [...ms, ...libres.filter((it) => !ms.some((m) => m.id === it.id)).map((it) => archivoDe(it.id, it.nombre))]));
  }

  return (
    <Explorador
      titulo="Añadir archivos"
      ayuda="Puede seleccionar más de un archivo a la vez, también de carpetas distintas."
      carpeta={carpeta}
      filtro={{ tipo, onTipo: setTipo }}
      arriba={
        !cargando && libres.length > 1 ? (
          <button type="button" onClick={marcarTodos} style={{ border: "none", background: "transparent", color: AZUL, cursor: "pointer", padding: 0, fontSize: 13, fontFamily: "inherit" }}>
            {todosAqui ? "Quitar todos" : "Marcar todos"}
          </button>
        ) : null
      }
      onCancelar={onCancelar}
      fila={(it) => {
        const ya = yaElegidos.includes(it.id);
        const marcado = ya || marcados.some((m) => m.id === it.id);
        return (
          <label title={ya ? "Este archivo ya está en el flujo" : undefined} style={{ ...fila, cursor: ya ? "default" : "pointer", color: ya ? "var(--color-text-muted)" : fila.color, background: marcado && !ya ? "var(--color-primary-light, #e6f0f8)" : undefined }}>
            <input type="checkbox" checked={marcado} disabled={ya} onChange={() => alternar(it.id, it.nombre)} aria-label={`Elegir ${it.nombre}`} style={{ width: 18, height: 18, margin: 0, accentColor: AZUL, flex: "none" }} />
            <IconoArchivo />
            <span style={recorte}>{it.nombre}</span>
            <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8, alignItems: "center", flex: "none" }}>
              {ya && <Chip tono="cerrado">Ya añadido</Chip>}
              {it.revision !== null && <span style={{ fontSize: 12.5, color: "var(--color-text-muted)" }}>v{it.revision}</span>}
            </span>
          </label>
        );
      }}
      pie={
        <>
          {marcados.length > 0 && (
            <span style={{ fontSize: 13.5, color: pasado ? "var(--color-status-rejected-text, #b3261e)" : "var(--color-text-muted)", marginRight: "auto" }}>
              {pasado ? `Caben ${maximo} archivos más en este flujo: quita ${marcados.length - maximo}.` : `${marcados.length} ${marcados.length === 1 ? "archivo marcado" : "archivos marcados"}`}
            </span>
          )}
          <button type="button" className={claseBoton("secundario")} onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className={claseBoton("primario")} onClick={() => onAnadir(marcados)} disabled={!marcados.length || pasado}>
            Añadir archivos
          </button>
        </>
      }
    />
  );
}

/**
 * Choosing a folder in the same floating explorer as «Añadir archivos»:
 * folders open on click, files show only for reference, and the main button
 * uses the folder that is open. A read-only folder can't be used. It opens on
 * the folder chosen before, if any.
 */
export function ElegirCarpetaFlotante({
  api,
  projectId,
  inicial,
  titulo = "Guardar en carpeta",
  boton = "Guardar aquí",
  onElegir,
  onCancelar,
}: {
  api: Pick<FlujoApi, "carpeta">;
  projectId: string;
  /** The folder to open first (the one chosen before), or the project's root. */
  inicial: string | null;
  titulo?: string;
  boton?: string;
  onElegir: (c: Carpeta) => void;
  onCancelar: () => void;
}) {
  const carpeta = useCarpeta(api, projectId, inicial);
  const { info, cargando, ruta } = carpeta;
  const soloLectura = info?.carpeta.permiso === "READ";
  const listo = !!info && !cargando && !soloLectura;
  return (
    <Explorador
      titulo={titulo}
      ayuda={`Abre la carpeta y pulsa «${boton}».`}
      carpeta={carpeta}
      onCancelar={onCancelar}
      fila={(it) => (
        <div style={{ ...fila, color: "var(--color-text-muted)" }}>
          <IconoArchivo />
          <span style={recorte}>{it.nombre}</span>
        </div>
      )}
      pie={
        <>
          {soloLectura && <span style={{ fontSize: 13.5, color: "var(--color-status-rejected-text, #b3261e)", marginRight: "auto" }}>Solo tienes lectura aquí: abre otra carpeta.</span>}
          <button type="button" className={claseBoton("secundario")} onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className={claseBoton("primario")} onClick={() => info && onElegir({ id: info.carpeta.id, ruta })} disabled={!listo}>
            {boton}
          </button>
        </>
      }
    />
  );
}
