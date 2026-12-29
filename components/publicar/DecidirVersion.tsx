"use client";

import { useCallback, useEffect, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import { ApiError } from "../../lib/propiedades/client";
import type { PublicarApi } from "../../lib/publicar/client";
import type { Comparacion, VersionComparada } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import { copiarSeguido } from "./copiar";
import { Boton, Caja, Nota, Pastilla } from "./ui/piezas";
import s from "./ui/publicar.module.css";

const SIN_PERMISO = "No tienes permiso de edición en esta carpeta del destino para resolver este archivo.";
const SOLO_CONSERVAR = "No perteneces al proyecto origen: puedes conservar la versión del destino. Para reemplazarla, debe abrir la extensión alguien que esté en los dos proyectos.";

function Lado({ titulo, proyecto, version, detalle, verbo, ajeno, children, origen }: { titulo: string; proyecto: string; version: VersionComparada | null; detalle?: string; verbo: string; /** The person doesn't belong to that project. */ ajeno: boolean; children: React.ReactNode; origen?: boolean }) {
  return (
    <div className={`${s.lado} ${origen ? s["lado-origen"] : ""}`}>
      <h3>{titulo}</h3>
      <span className={s.tenue}>({proyecto})</span>
      {version ? (
        <>
          <strong>
            Versión v{version.revision ?? "?"}
            {detalle ? ` (${detalle})` : ""}
          </strong>
          {version.modificado ? <span className={s.tenue}>{fechaHora(version.modificado)}</span> : null}
          {version.modificadoPor ? (
            <span className={s.tenue}>
              {verbo} por {version.modificadoPor}
            </span>
          ) : null}
          {children}
        </>
      ) : (
        <span style={{ marginTop: 8 }}>{ajeno ? "No perteneces a este proyecto: no puedes ver su versión." : "No se encontró el archivo."}</span>
      )}
    </div>
  );
}

/**
 * "Decidir qué versión conservar": the files that differ in the destination,
 * one after another, with both versions side by side as Trimble has them
 * now. If the destination changes again before confirming, the comparison is
 * refreshed and the person confirms once more.
 */
export default function DecidirVersion({ api, archivos, onCerrar, onCambio }: { api: PublicarApi; archivos: string[]; onCerrar: () => void; onCambio: () => void }) {
  // The files to go through are those of when it opened: deciding one doesn't move the others.
  const [cola] = useState(archivos);
  const [indice, setIndice] = useState(0);
  const [c, setC] = useState<Comparacion | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [hecho, setHecho] = useState("");
  const [trabajando, setTrabajando] = useState<"conservar" | "reemplazar" | null>(null);
  const archivoId = cola[indice];

  const cargar = useCallback(async () => {
    setC(null);
    setError("");
    try {
      setC(await api.comparar(archivoId));
    } catch (err) {
      setError(message(err));
    }
  }, [api, archivoId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function siguiente(mensaje: string) {
    onCambio();
    if (indice + 1 >= cola.length) return onCerrar();
    setHecho(mensaje);
    setAviso("");
    setIndice(indice + 1);
  }

  async function decidir(que: "conservar" | "reemplazar") {
    const siVersion = c?.destino?.versionId;
    if (!c || !siVersion || trabajando) return;
    setTrabajando(que);
    setError("");
    setAviso("");
    try {
      const r = que === "conservar" ? await api.pasoArchivo("conservar", archivoId, { siVersion, origenVisto: c.origen?.versionId ?? undefined }) : await copiarSeguido(api, archivoId, { siVersion });
      if (r.ok) siguiente(r.mensaje);
      else setError(r.mensaje);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // It changed again: show it as it is now, ready to confirm.
        setAviso(err.message);
        if (err.datos) setC(err.datos as Comparacion);
        else await cargar();
        onCambio();
      } else setError(message(err));
    } finally {
      setTrabajando(null);
    }
  }

  const porDecidir = c?.estado === "diferencia" && !!c.destino;
  const puede = porDecidir && c.puedeDecidir && !trabajando;
  const aqui = c?.esteProyecto === "destino";
  // Only one of the two projects can be somebody else's: the one that isn't open.
  const sinOrigen = !!c && !c.puedeCopiar && aqui;
  const sinDestino = !!c && !c.puedeCopiar && !aqui;
  const varios = cola.length > 1 ? ` · ${indice + 1} de ${cola.length}` : "";

  return (
    <Caja
      titulo="Decidir qué versión conservar"
      detalle={c ? `Archivo: ${c.nombre}${varios}` : `Leyendo las dos versiones…${varios}`}
      onCerrar={onCerrar}
      pie={
        <>
          <div className={s["caja-botones"]}>
            {cola.length > 1 && indice + 1 < cola.length && (
              <Boton disabled={!!trabajando} onClick={() => { setHecho(""); setAviso(""); setIndice(indice + 1); }}>
                Decidir después
              </Boton>
            )}
            <Boton tipo="contorno" disabled={!puede} title={c && !c.puedeDecidir ? SIN_PERMISO : undefined} onClick={() => decidir("conservar")}>
              {trabajando === "conservar" ? "Guardando…" : "Conservar versión del destino"}
            </Boton>
            <Boton tipo="primario" disabled={!puede || !c.puedeCopiar} title={c && !c.puedeDecidir ? SIN_PERMISO : c && !c.puedeCopiar ? SOLO_CONSERVAR : undefined} onClick={() => decidir("reemplazar")}>
              {trabajando === "reemplazar" ? "Reemplazando…" : "Reemplazar con versión del origen"}
            </Boton>
          </div>
          <span className={`${s.tenue} ${s.menor}`}>Solo habilitado para quienes tienen permiso en esta carpeta.</span>
        </>
      }
    >
      {hecho && <Nota>{hecho}</Nota>}
      {aviso && <Nota tipo="aviso">{aviso}</Nota>}
      {error && <Nota tipo="error">{error}</Nota>}
      {c && !c.puedeDecidir && <Nota tipo="aviso">{SIN_PERMISO}</Nota>}
      {porDecidir && c.puedeDecidir && !c.puedeCopiar && <Nota tipo="aviso">{SOLO_CONSERVAR}</Nota>}
      {c ? (
        <>
          <div className={s.lados}>
            <Lado titulo="En el proyecto origen" proyecto={c.origenNombre} version={c.origen} verbo="Subido" ajeno={sinOrigen} origen>
              <Pastilla tono="verde">Archivo más reciente en origen</Pastilla>
            </Lado>
            <Lado titulo={aqui ? "En este proyecto" : "En el proyecto destino"} proyecto={c.destinoNombre} version={c.destino} detalle={c.copiadoAntes ? (aqui ? "modificado aquí" : "modificado allá") : "ya estaba ahí"} verbo="Modificado" ajeno={sinDestino}>
              <Pastilla tono="gris">Versión actual en destino</Pastilla>
            </Lado>
          </div>
          <div className={`${s.tenue} ${s.menor}`}>Carpeta del destino: {c.destinoRuta}</div>
          {c.estado === "diferencia" ? (
            c.destino || sinDestino ? <Nota>Mientras esté por decidir, no se copiarán versiones nuevas.</Nota> : <Nota tipo="aviso">El archivo ya no está en el destino. Pulsa «Revisar ahora» para actualizar su estado.</Nota>
          ) : (
            <Nota>Este archivo ya no espera una decisión.</Nota>
          )}
        </>
      ) : (
        !error && <p className={s.tenue}>Leyendo las dos versiones en Trimble Connect…</p>
      )}
    </Caja>
  );
}
