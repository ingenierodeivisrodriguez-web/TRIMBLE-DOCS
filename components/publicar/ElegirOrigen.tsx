"use client";

import { useEffect, useRef, useState } from "react";
import { formatBytes } from "../../lib/format";
import type { PublicarApi } from "../../lib/publicar/client";
import { contiene, dia } from "../../lib/publicar/formato";
import type { CarpetaInfo, ItemCarpeta } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import { Buscador, Icono, Nota } from "./ui/piezas";
import s from "./ui/publicar.module.css";

/** A file or folder of this project chosen to publish. */
export interface Elegido {
  id: string;
  tipo: "archivo" | "carpeta";
  nombre: string;
  /** "Proyecto / Planos / Estructura". */
  ruta: string;
  revision: number | null;
}

/** The open folder of a project, as the user's own Trimble permissions show it. */
export function useCarpeta(api: Pick<PublicarApi, "carpeta">, proyecto: string) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [info, setInfo] = useState<CarpetaInfo | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError("");
    api
      .carpeta(proyecto, folderId)
      .then((r) => vigente && setInfo(r))
      .catch((err) => vigente && setError(message(err)))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [api, proyecto, folderId]);
  return { info, cargando, error, abrir: setFolderId };
}

/** The way down to the open folder; every step but the last goes back to it. */
export function Ruta({ info, onAbrir }: { info: CarpetaInfo; onAbrir: (id: string) => void }) {
  const { ruta } = info.carpeta;
  return ruta.map((r, i) => (
    <span key={r.id} style={{ display: "inline-flex", alignItems: "center", gap: 9 }}>
      {i > 0 && <Icono nombre="derecha" tamano={13} color="var(--tenue)" />}
      {i < ruta.length - 1 ? (
        <button type="button" className={s["nombre-carpeta"]} style={{ color: "var(--azul)" }} onClick={() => onAbrir(r.id)}>
          {r.nombre}
        </button>
      ) : (
        r.nombre
      )}
    </span>
  ));
}

/**
 * The left half of "Publicar en otro proyecto": the folders of this project,
 * with a box in every file and folder (a folder opens on its name). What was
 * marked in other folders stays chosen.
 */
export default function ElegirOrigen({ api, proyecto, elegidos, onMarcar }: { api: PublicarApi; proyecto: string; elegidos: Elegido[]; onMarcar: (es: Elegido[], marcar: boolean) => void }) {
  const { info, cargando, error, abrir } = useCarpeta(api, proyecto);
  const [buscado, setBuscado] = useState("");
  const todos = useRef<HTMLInputElement>(null);

  const items = info?.items ?? [];
  const vistos = items.filter((it) => contiene(it.nombre, buscado));
  const marcados = new Set(elegidos.map((e) => e.id));
  const cuantos = vistos.filter((it) => marcados.has(it.id)).length;
  const rutaAqui = info ? info.carpeta.ruta.map((r) => r.nombre).join(" / ") : "";
  const elegido = (it: ItemCarpeta): Elegido => ({ id: it.id, tipo: it.tipo, nombre: it.nombre, ruta: rutaAqui, revision: it.revision });

  useEffect(() => {
    if (todos.current) todos.current.indeterminate = cuantos > 0 && cuantos < vistos.length;
  });

  function entrar(id: string) {
    setBuscado("");
    abrir(id);
  }

  return (
    <>
      <Buscador etiqueta="Buscar carpeta o archivo en la carpeta abierta" placeholder="Buscar carpeta o archivo..." value={buscado} onChange={(e) => setBuscado(e.target.value)} />
      {error && <Nota tipo="error">{error}</Nota>}
      <div className={s.explorador} aria-busy={cargando}>
        <div className={s["explorador-ruta"]}>
          <input
            ref={todos}
            type="checkbox"
            className={s.casilla}
            aria-label="Marcar todo lo de esta carpeta"
            title="Marcar todo lo de esta carpeta"
            disabled={!vistos.length || cargando}
            checked={vistos.length > 0 && cuantos === vistos.length}
            onChange={(e) => onMarcar(vistos.map(elegido), e.target.checked)}
          />
          <Icono nombre="abierta" />
          {info ? <Ruta info={info} onAbrir={entrar} /> : "Abriendo…"}
        </div>
        <ul className={s["explorador-lista"]} style={{ opacity: cargando ? 0.55 : 1 }}>
          {vistos.map((it) => {
            const marcado = marcados.has(it.id);
            return (
              <li key={it.id} className={`${s["fila-explorador"]} ${marcado ? s["fila-marcada"] : ""}`}>
                <input type="checkbox" className={s.casilla} id={`origen-${it.id}`} aria-label={`Elegir ${it.nombre}`} checked={marcado} disabled={cargando} onChange={(e) => onMarcar([elegido(it)], e.target.checked)} />
                <Icono nombre={it.tipo} grosor={1.6} />
                {it.tipo === "carpeta" ? (
                  <span className={s.nombre}>
                    <button type="button" className={s["nombre-carpeta"]} title="Abrir la carpeta" disabled={cargando} onClick={() => entrar(it.id)}>
                      {it.nombre}
                    </button>
                  </span>
                ) : (
                  <label className={s.nombre} htmlFor={`origen-${it.id}`}>
                    {it.nombre} {it.revision !== null && <span className={s.tenue}>v{it.revision}</span>}
                  </label>
                )}
                <span className={s.dato}>{[it.tamano === null ? "" : formatBytes(it.tamano), dia(it.modificado)].filter(Boolean).join(" - ")}</span>
              </li>
            );
          })}
          {!vistos.length && !cargando && !error && (
            <li className={s.vacio}>{buscado.trim() && items.length ? "No hay nada con ese nombre en esta carpeta. Abre otra carpeta para buscar en ella." : "Esta carpeta está vacía."}</li>
          )}
        </ul>
      </div>
      <div className={s.tenue} role="status">
        {elegidos.length === 1 ? "1 elemento seleccionado" : `${elegidos.length} elementos seleccionados`}
      </div>
    </>
  );
}
