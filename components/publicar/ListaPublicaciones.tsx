"use client";

import { useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { PublicarApi } from "../../lib/publicar/client";
import { contenido, dia, ESTADO_ARCHIVO, estadoDe, FilaArchivo, FiltroLista, FILTROS_LISTA, listar, NOMBRE_PROPOSITO, persona, rutaCorta, textoConteo, versiones } from "../../lib/publicar/formato";
import { textoFrecuencia } from "../../lib/publicar/periodo";
import type { ArchivoSeguido, PublicacionInfo } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import { copiarSeguido } from "./copiar";
import { Boton, Buscador, Icono, NombreIcono, Nota, Pastilla, Segmentos, Tarjeta } from "./ui/piezas";
import s from "./ui/publicar.module.css";

const ICONO: Partial<Record<string, NombreIcono>> = { "al-dia": "listo", "por-decidir": "error", error: "error", falta: "error" };

/** The purpose as the blue pill beside a name. */
const Para = ({ p }: { p: PublicacionInfo }) => (p.proposito ? <Pastilla tono="azul">{NOMBRE_PROPOSITO[p.proposito]}</Pastilla> : null);

/**
 * What this project publishes (or, on the other side, receives). "Todos",
 * "Al día" and "Pausado" list publications, which open to show their files;
 * the other filters list the files themselves, with what a person can do
 * about each one.
 */
export default function ListaPublicaciones({
  api,
  projectId,
  publicaciones,
  yo,
  esAdmin,
  onCambio,
  onRevisar,
  onResolver,
}: {
  api: PublicarApi;
  projectId: string;
  publicaciones: PublicacionInfo[];
  yo: string;
  esAdmin: boolean;
  onCambio: () => void;
  /** Reviews everything again (a resumed publication may have versions waiting). */
  onRevisar: () => void;
  onResolver: (archivos: string[]) => void;
}) {
  const [lado, setLado] = useState<"enviado" | "recibido">("enviado");
  const [filtro, setFiltro] = useState<FiltroLista>("todos");
  const [buscado, setBuscado] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [hecho, setHecho] = useState("");

  const recibidas = publicaciones.filter((p) => p.destinoProyecto === projectId);
  const enviadas = publicaciones.filter((p) => p.origenProyecto === projectId);
  // A project that only receives opens on what it receives.
  const recibe = recibidas.length > 0 && (lado === "recibido" || !enviadas.length);
  const suyas = recibe ? recibidas : enviadas;
  const { publicaciones: filas, archivos } = listar(suyas, filtro, buscado);
  const otro = (p: PublicacionInfo) => (recibe ? p.origenNombre : p.destinoNombre);

  async function cambiar(p: PublicacionInfo, accion: "detener" | "reanudar") {
    if (accion === "detener" && !window.confirm(`¿Dejar de actualizar “${p.nombre}” en ${p.destinoNombre}? Lo ya copiado queda en el destino.`)) return;
    setOcupado(p.id);
    setError("");
    setHecho("");
    try {
      await api.cambiarEstado(p.id, accion);
      onCambio();
      if (accion === "reanudar") {
        setHecho(`“${p.nombre}” se reanudó. Se está revisando si tiene algo por copiar.`);
        onRevisar();
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(null);
    }
  }

  async function volverACopiar({ publicacion: p, archivo: a }: FilaArchivo) {
    if (!window.confirm(`“${a.nombre}” ya no está en ${p.destinoNombre}. ¿Volver a copiarlo desde ${p.origenNombre}?`)) return;
    setOcupado(a.id);
    setError("");
    setHecho("");
    try {
      const r = await copiarSeguido(api, a.id, "recopiar");
      if (r.ok) {
        setHecho(`${a.nombre}: ${r.mensaje}`);
        onRevisar();
      } else setError(`${a.nombre}: ${r.mensaje}`);
      onCambio();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(null);
    }
  }

  /** What can be done about one file. */
  function accion(p: PublicacionInfo, a: ArchivoSeguido) {
    if (p.estado !== "activa") return null;
    if (a.estado === "diferencia")
      return (
        <Boton pequeno tipo="primario" onClick={() => onResolver([a.id])} aria-label={`Resolver ${a.nombre}`}>
          Resolver
        </Boton>
      );
    if (a.estado === "falta")
      return (
        <Boton pequeno disabled={!!ocupado} onClick={() => volverACopiar({ publicacion: p, archivo: a })} aria-label={`Volver a copiar ${a.nombre}`}>
          {ocupado === a.id ? "Copiando…" : "Volver a copiar"}
        </Boton>
      );
    return null;
  }

  function boton(p: PublicacionInfo) {
    if (p.estado === "retirada") return <span />;
    const puede = p.publicadoPorId === yo || esAdmin;
    const detener = p.estado === "activa";
    return (
      <Boton disabled={!puede || !!ocupado} title={puede ? (detener ? "Lo ya copiado queda en el destino" : undefined) : "Solo quien lo publicó o un administrador del proyecto"} onClick={() => cambiar(p, detener ? "detener" : "reanudar")}>
        {detener ? "Dejar de actualizar" : estadoDe(p).id === "una-vez" ? "Mantener al día" : "Reanudar"}
      </Boton>
    );
  }

  return (
    <Tarjeta
      titulo={recibe ? "Recibido en este proyecto" : "Publicado desde este proyecto"}
      derecha={
        <div className={s.linea} style={{ justifyContent: "flex-end" }}>
          {recibidas.length > 0 && enviadas.length > 0 && (
            <Segmentos
              etiqueta="Lo que se envía o lo que se recibe"
              opciones={[
                { id: "enviado", texto: "Enviado" },
                { id: "recibido", texto: "Recibido" },
              ]}
              valor={recibe ? "recibido" : "enviado"}
              onCambio={setLado}
              redondo
            />
          )}
          <Buscador etiqueta="Buscar en las publicaciones" placeholder="Buscar documento o proyecto..." value={buscado} onChange={(e) => setBuscado(e.target.value)} />
          <div className={s.chips} role="group" aria-label="Filtrar por estado">
            {FILTROS_LISTA.map((f) => {
              const n = f.id === "todos" || f.id === "al-dia" || f.id === "pausado" ? 0 : (listar(suyas, f.id, "").archivos?.length ?? 0);
              return (
                <button key={f.id} type="button" className={`${s.chip} ${f.id === "por-decidir" || f.id === "error" || f.id === "falta" ? s["chip-ambar"] : ""}`} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>
                  {f.texto}
                  {n > 0 ? ` (${n})` : ""}
                </button>
              );
            })}
          </div>
        </div>
      }
      sinRelleno
    >
      {(error || hecho) && (
        <div style={{ padding: "14px 22px 0" }}>
          <Nota tipo={error ? "error" : "info"}>{error || hecho}</Nota>
        </div>
      )}
      <ul className={s.filas}>
        {filas.map((p) => {
          const e = estadoDe(p);
          const abierto = abierta === p.id;
          const lugar = recibe ? p.ruta : p.destinoCarpetaRuta || p.carpetaDestinoRuta || p.destinoNombre;
          return (
            <li key={p.id}>
              <div className={s.fila}>
                <span>
                  <Pastilla tono={e.tono} icono={ICONO[e.id]}>
                    {e.texto}
                  </Pastilla>
                </span>
                <span title={recibe ? "De dónde viene" : "Dónde llega"}>{lugar}</span>
                <button type="button" className={s.desplegar} aria-expanded={abierto} title={abierto ? "Ocultar los archivos" : "Ver los archivos"} onClick={() => setAbierta(abierto ? null : p.id)}>
                  <Icono nombre={abierto ? "abajo" : "derecha"} tamano={14} grosor={2.4} />
                  {contenido(p)}
                </button>
                <span title={`Publicado el ${fechaHora(p.publicado)}`}>{dia(p.publicado)}</span>
                {boton(p)}
              </div>
              {abierto && <Detalle p={p} accion={accion} />}
            </li>
          );
        })}
        {archivos?.map(({ publicacion: p, archivo: a }) => (
          <li key={a.id} className={`${s.fila} ${s["fila-de-archivo"]}`}>
            <span>
              <Pastilla tono={ESTADO_ARCHIVO[a.estado].tono}>{ESTADO_ARCHIVO[a.estado].texto}</Pastilla>
            </span>
            <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
              <strong style={{ marginRight: 10 }}>{a.nombre}</strong>
              <Para p={p} />
              <div className={s.lugar}>{otro(p)}</div>
              <div className={s.lugar}>
                {rutaCorta(p.destinoCarpetaRuta || p.carpetaDestinoRuta)}
                {a.subcarpeta ? `/${a.subcarpeta}` : ""}
              </div>
              {a.mensaje && a.estado !== "diferencia" && <div className={s.lugar}>{a.mensaje}</div>}
            </div>
            <span>{dia(a.actualizado)}</span>
            {accion(p, a) ?? <span />}
          </li>
        ))}
      </ul>
      {!(archivos ?? filas).length && (
        <p className={s.vacio}>{!suyas.length ? "Todavía no se ha publicado nada desde este proyecto." : buscado.trim() ? "Nada coincide con lo que buscas." : filtro === "por-decidir" ? "No hay archivos por decidir." : "No hay nada con ese estado."}</p>
      )}
    </Tarjeta>
  );
}

/** Who published it, how it is updated, and its files. */
function Detalle({ p, accion }: { p: PublicacionInfo; accion: (p: PublicacionInfo, a: ArchivoSeguido) => React.ReactNode }) {
  const como = p.estado !== "activa" ? "" : p.modo === "una-vez" ? "Se copia una sola vez" : `Se actualiza ${textoFrecuencia(p.frecuencia, p.proximaRevision)}`;
  return (
    <div className={s.detalle}>
      <p className={s.lugar}>
        En {p.origenNombre}: {p.ruta}
        <br />
        En {p.destinoNombre}: {p.destinoCarpetaRuta || p.carpetaDestinoRuta || "sin carpeta todavía"}
        <br />
        {[`Publicado por ${persona(p.publicadoPor).nombre || "sin dato"} el ${fechaHora(p.publicado)}`, como, p.revisado ? `revisado el ${fechaHora(p.revisado)}` : ""].filter(Boolean).join(" · ")}
        {p.nota ? (
          <>
            <br />
            Nota: {p.nota}
          </>
        ) : null}
      </p>
      <div className={s.linea}>
        <Para p={p} />
        <span>{textoConteo(p.archivos) || "Todavía no se ha copiado ningún archivo."}</span>
      </div>
      {p.archivos.length > 0 && (
        <ul className={s.archivos}>
          {p.archivos.map((a) => (
            <li key={a.id}>
              <span className={s.nombre}>
                {a.subcarpeta ? <span className={s.tenue}>{a.subcarpeta}/</span> : null}
                {a.nombre}
                {a.mensaje && a.estado !== "al-dia" && (
                  <span className={s.lugar} style={{ display: "block" }}>
                    {a.mensaje}
                  </span>
                )}
              </span>
              <span className={s.tenue} title="Versión en el origen → versión en el destino">
                {versiones(a.origenRevision, a.destinoRevision)}
              </span>
              <Pastilla tono={ESTADO_ARCHIVO[a.estado].tono}>{ESTADO_ARCHIVO[a.estado].texto}</Pastilla>
              {accion(p, a)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
