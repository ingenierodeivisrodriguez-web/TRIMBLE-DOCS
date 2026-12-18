"use client";

// Floating explorer of the project's folders that lists only BIM model files, to choose
// several and open them in the embedded 3D viewer. Read only: nothing is written in Trimble.
import { useEffect, useState } from "react";
import m from "./modus.module.css";
import { Modal, message } from "./ui";
import { esArchivoBim } from "../../lib/presupuesto/archivosBim";
import type { CarpetaInfo } from "../../lib/publicar/types";
import type { PresupuestoApi } from "../../lib/presupuesto/client";

export interface ModeloElegido {
  id: string;
  nombre: string;
}

export default function ElegirModelos({
  api,
  cargados,
  onElegir,
  onClose,
}: {
  api: Required<Pick<PresupuestoApi, "carpeta">>;
  /** Model ids already open in the viewer (shown as loaded). */
  cargados: ReadonlySet<string>;
  onElegir: (modelos: ModeloElegido[]) => void;
  onClose: () => void;
}) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [info, setInfo] = useState<CarpetaInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [elegidos, setElegidos] = useState<Map<string, ModeloElegido>>(new Map());

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setError("");
    api
      .carpeta(folderId)
      .then((r) => vivo && setInfo(r))
      .catch((err) => vivo && setError(message(err)))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [api, folderId]);

  const carpetas = info?.items.filter((i) => i.tipo === "carpeta") ?? [];
  const modelos = info?.items.filter((i) => i.tipo === "archivo" && esArchivoBim(i.nombre)) ?? [];
  const otros = (info?.items.filter((i) => i.tipo === "archivo").length ?? 0) - modelos.length;
  const migas = info ? info.carpeta.ruta.map((r, i) => ({ id: i === 0 ? null : r.id, nombre: i === 0 ? info.proyecto.nombre || r.nombre : r.nombre })) : [];

  function alternar(id: string, nombre: string) {
    setElegidos((prev) => {
      const n = new Map(prev);
      if (n.has(id)) n.delete(id);
      else n.set(id, { id, nombre });
      return n;
    });
  }

  return (
    <Modal
      title="Elegir modelos BIM"
      onClose={onClose}
      width={520}
      height="min(620px, 90vh)"
      footer={
        <div className={m.elegirPie}>
          <span className={m.gris}>{elegidos.size ? `${elegidos.size} modelo(s) elegido(s)` : "Puede elegir varios, de distintas carpetas."}</span>
          <button type="button" className={m.btn} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={m.primario} disabled={!elegidos.size} onClick={() => onElegir([...elegidos.values()])}>
            Abrir en el visor{elegidos.size ? ` (${elegidos.size})` : ""}
          </button>
        </div>
      }
    >
      <nav className={m.elegirMigas} aria-label="Carpeta abierta">
        {migas.map((g, i) => (
          <span key={`${g.id}-${i}`}>
            {i > 0 && <span className={m.gris}> / </span>}
            {i < migas.length - 1 ? (
              <button type="button" className={m.elegirMiga} onClick={() => setFolderId(g.id)}>
                {g.nombre}
              </button>
            ) : (
              <b>{g.nombre}</b>
            )}
          </span>
        ))}
      </nav>
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {cargando && !info ? (
        <div className={m.inspNota}>Leyendo la carpeta…</div>
      ) : (
        <ul className={m.elegirLista} aria-busy={cargando}>
          {carpetas.map((c) => (
            <li key={c.id}>
              <button type="button" className={m.elegirCarpeta} onClick={() => setFolderId(c.id)}>
                <span aria-hidden="true">📁</span>
                <span className={m.elegirNombre}>{c.nombre}</span>
                <span aria-hidden="true">›</span>
              </button>
            </li>
          ))}
          {modelos.map((a) => {
            const ya = cargados.has(a.id);
            return (
              <li key={a.id}>
                <label className={m.elegirArchivo}>
                  <input type="checkbox" checked={ya || elegidos.has(a.id)} disabled={ya} onChange={() => alternar(a.id, a.nombre)} />
                  <span aria-hidden="true">🧊</span>
                  <span className={m.elegirNombre}>{a.nombre}</span>
                  {ya && <span className={m.gris}>abierto</span>}
                </label>
              </li>
            );
          })}
          {!carpetas.length && !modelos.length && !cargando && <li className={m.inspNota}>Esta carpeta no tiene subcarpetas ni modelos BIM.</li>}
          {otros > 0 && <li className={`${m.gris} ${m.elegirNota}`}>{otros} archivo(s) que no son modelos BIM no se muestran (planos, imágenes, documentos).</li>}
        </ul>
      )}
    </Modal>
  );
}
