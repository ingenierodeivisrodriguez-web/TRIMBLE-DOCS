"use client";

import { useEffect, useMemo, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { PublicarApi } from "../../lib/publicar/client";
import { ACCION, archivosPorDecidir, csvActividad, filtrarActividad, GrupoActividad, otroProyecto, persona, versiones } from "../../lib/publicar/formato";
import { hoyEnColombia } from "../../lib/publicar/periodo";
import type { AccionActividad, EntradaActividad, PublicacionInfo } from "../../lib/publicar/types";
import { isoToDisplay, parseDisplayDate } from "../../lib/propiedades/values";
import { message } from "../presupuesto/ui";
import DateField from "../propiedades/DateField";
import { Boton, Buscador, Icono, NombreIcono, Nota, Pastilla, Segmentos, Tarjeta } from "./ui/piezas";
import s from "./ui/publicar.module.css";

const ICONO: Partial<Record<AccionActividad, NombreIcono>> = { actualizar: "visto", reemplazar: "visto", recopiar: "visto", error: "error" };
/** The server sends at most this many rows. */
const LIMITE = 1000;

function descargar(nombre: string, contenido: string) {
  const url = URL.createObjectURL(new Blob([contenido], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The "Actividad" tab: what was published and copied, who and when; read only. */
export default function ActividadTab({ api, projectId, projectName, publicaciones, recarga }: { api: PublicarApi; projectId: string; projectName: string; publicaciones: PublicacionInfo[]; recarga: number }) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [grupo, setGrupo] = useState<GrupoActividad>("todos");
  const [accion, setAccion] = useState<AccionActividad | "">("");
  const [proyecto, setProyecto] = useState("");
  const [texto, setTexto] = useState("");
  const [entradas, setEntradas] = useState<EntradaActividad[] | null>(null);
  const [error, setError] = useState("");

  // Only complete dates are asked for; while one is being typed the list stays.
  const desdeIso = desde ? parseDisplayDate(desde) : "";
  const hastaIso = hasta ? parseDisplayDate(hasta) : "";
  const alReves = !!desdeIso && !!hastaIso && desdeIso > hastaIso;
  const listas = desdeIso !== null && hastaIso !== null && !alReves;

  useEffect(() => {
    if (!listas) return;
    let vigente = true;
    setError("");
    api
      .actividad(desdeIso || undefined, hastaIso || undefined)
      .then((r) => vigente && setEntradas(r.entradas))
      .catch((err) => vigente && setError(message(err)));
    return () => {
      vigente = false;
    };
  }, [api, desdeIso, hastaIso, listas, recarga]);

  const esperan = useMemo(() => archivosPorDecidir(publicaciones), [publicaciones]);
  const proyectos = useMemo(() => {
    const m = new Map<string, string>();
    for (const e of entradas ?? []) {
      const o = otroProyecto(e, projectId);
      if (!m.has(o.id) || m.get(o.id) === o.id) m.set(o.id, o.nombre);
    }
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [entradas, projectId]);
  const carpetas = useMemo(() => new Set(publicaciones.filter((p) => p.tipo === "carpeta").map((p) => p.id)), [publicaciones]);
  const vistas = useMemo(() => filtrarActividad(entradas ?? [], { aqui: projectId, grupo, accion, proyecto, texto, esperan }), [entradas, projectId, grupo, accion, proyecto, texto, esperan]);
  const sinRegistro = grupo === "por-decidir" && !accion && !proyecto && !texto ? esperan.size - vistas.length : 0;

  return (
    <Tarjeta
      titulo="Actividad"
      detalle="Registro histórico de solo lectura. No se edita ni se borra."
      derecha={
        <>
          <Segmentos
            etiqueta="Qué actividad ver"
            opciones={[
              { id: "todos", texto: "Todos" },
              { id: "enviados", texto: "Enviados" },
              { id: "recibidos", texto: "Recibidos" },
              { id: "por-decidir", texto: `Por decidir (${esperan.size})` },
            ]}
            valor={grupo}
            onCambio={setGrupo}
          />
          <Boton
            disabled={!vistas.length}
            title="Descarga lo que se ve con los filtros"
            onClick={() => descargar(`Actividad - ${projectName.replace(/[\\/:*?"<>|]/g, "-") || "proyecto"} - ${isoToDisplay(hoyEnColombia(new Date()))}.csv`, csvActividad(vistas))}
          >
            <Icono nombre="bajar" tamano={17} color="var(--azul)" /> Exportar CSV
          </Boton>
        </>
      }
    >
      <div className={s.filtros}>
        <div>
          <label className={s.etiqueta} htmlFor="act-desde">
            Desde
          </label>
          <DateField id="act-desde" text={desde} placeholder="DD-MM-AAAA" invalid={desdeIso === null || alReves} onText={setDesde} icono={<Icono nombre="calendario" tamano={17} />} />
        </div>
        <div>
          <label className={s.etiqueta} htmlFor="act-hasta">
            Hasta
          </label>
          <DateField id="act-hasta" text={hasta} placeholder="DD-MM-AAAA" invalid={hastaIso === null || alReves} onText={setHasta} icono={<Icono nombre="calendario" tamano={17} />} />
        </div>
        <div>
          <label className={s.etiqueta} htmlFor="act-accion">
            Qué pasó:
          </label>
          <select id="act-accion" className={s.campo} value={accion} onChange={(e) => setAccion(e.target.value as AccionActividad | "")}>
            <option value="">Todos</option>
            {(Object.keys(ACCION) as AccionActividad[]).map((k) => (
              <option key={k} value={k}>
                {ACCION[k].texto}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={s.etiqueta} htmlFor="act-proyecto">
            Proyecto:
          </label>
          <select id="act-proyecto" className={s.campo} value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
            <option value="">Todos</option>
            {proyectos.map(([id, nombre]) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
        </div>
        <Buscador etiqueta="Buscar por documento, usuario o nota" placeholder="Buscar por documento, usuario o nota..." value={texto} onChange={(e) => setTexto(e.target.value)} />
      </div>
      {alReves && <Nota tipo="aviso">La fecha «Desde» es posterior a «Hasta».</Nota>}
      {error && <Nota tipo="error">{error}</Nota>}
      {entradas === null ? (
        !error && <p className={s.tenue}>Cargando…</p>
      ) : (
        <>
          <div className={s["marco-tabla"]}>
            <table className={s.tabla}>
              <thead>
                <tr>
                  {["Fecha", "Usuario", "Qué pasó", "Documento", "Versión", "Proyectos", "Notas"].map((t) => (
                    <th key={t} scope="col">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {vistas.map((e) => {
                  const u = persona(e.usuario);
                  const a = ACCION[e.accion] ?? { texto: e.accion, tono: "gris" as const };
                  return (
                    <tr key={e.id}>
                      <td className={s.fijo}>{fechaHora(e.creado)}</td>
                      <td className={s.colUsuario}>
                        {u.nombre}
                        {u.correo && (
                          <div>
                            ({u.correo.split("@")[0]}
                            <wbr />
                            {u.correo.includes("@") ? `@${u.correo.split("@")[1]}` : ""})
                          </div>
                        )}
                      </td>
                      <td>
                        <Pastilla tono={a.tono} icono={ICONO[e.accion]}>
                          {a.texto}
                        </Pastilla>
                      </td>
                      <td className={s.colDocumento}>{e.nombre}</td>
                      <td className={s.fijo} title="Versión en el origen → versión en el destino">
                        {versiones(e.versionOrigen, e.versionDestino) || (e.publicacionId && carpetas.has(e.publicacionId) ? "[Carpeta]" : "")}
                      </td>
                      <td className={s.colProyectos}>
                        {e.origenNombre || e.origenProyecto} →<br />
                        {e.destinoNombre || e.destinoProyecto}
                      </td>
                      <td className={s.colNotas}>{e.nota}</td>
                    </tr>
                  );
                })}
                {!vistas.length && (
                  <tr>
                    <td colSpan={7} className={s.tenue}>
                      {grupo === "por-decidir" && !esperan.size ? "No hay archivos por decidir." : "No hay actividad con esos filtros."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {sinRegistro > 0 && <p className={s["tarjeta-pie"]}>{sinRegistro === 1 ? "Hay 1 archivo por decidir" : `Hay ${sinRegistro} archivos por decidir`} con registro anterior a lo que se muestra: ábrelo con el botón «Resolver» de arriba.</p>}
          <p className={s["tarjeta-pie"]}>
            {entradas.length >= LIMITE ? "Mostrando las 1.000 actividades más recientes · Filtrar por fechas para ver anteriores." : vistas.length === 1 ? "Mostrando 1 actividad." : `Mostrando ${vistas.length} actividades.`}
          </p>
        </>
      )}
    </Tarjeta>
  );
}
