"use client";

import { useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import {
  MAX_ACTIVIDADES_SECUENCIA_IA,
  textoEnlace,
  type ActividadSecuenciaIA,
  type SugerenciaSecuencia,
} from "../../lib/presupuesto/ia/secuencia";
import type { FilaGantt, Programado } from "../../lib/presupuesto/programacion";
import m from "./modus.module.css";
import { message } from "./ui";

type Estado = "pendiente" | "aceptada" | "descartada";

/**
 * «IA Predecesoras» (Programación redesign, phase 7): the assistant reviews the sequence and proposes
 * links to add or remove and warnings; each one is accepted or discarded here. Accepting changes the
 * schedule on screen only (then «Guardar»); nothing reaches the Gantt by itself.
 */
export default function IaPredecesoras({
  api,
  projectId,
  res,
  canEdit,
  seleccion,
  onElegir,
  onAplicar,
  onEdt,
}: {
  api: Pick<PresupuestoApi, "revisarSecuenciaIA">;
  projectId: string;
  res: Programado;
  canEdit: boolean;
  /** The row chosen in the table or the Gantt (its group limits the review when asked). */
  seleccion: FilaGantt | undefined;
  onElegir: (id: string) => void;
  /** Applies an accepted suggestion to the schedule on screen; returns why it can't, or null. */
  onAplicar: (s: SugerenciaSecuencia) => string | null;
  /** Opens the EDT assistant (work packages and the whole sequence from scratch). */
  onEdt: () => void;
}) {
  const [contexto, setContexto] = useState(() => {
    try {
      return localStorage.getItem(`presupuesto.ia.contexto.${projectId}`) ?? "";
    } catch {
      return "";
    }
  });
  const [alcance, setAlcance] = useState<"todo" | "grupo">("todo");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [lista, setLista] = useState<
    { s: SugerenciaSecuencia; estado: Estado; error: string }[]
  >([]);

  const nombre = (id: string | null) => {
    const f = id ? res.porId.get(id) : undefined;
    return f ? `${f.numero} ${f.descripcion}` : "(actividad que ya no está)";
  };
  // The group of the chosen row: itself when it is a group, its parent when it is an activity.
  const grupo = useMemo(() => {
    if (!seleccion) return null;
    const id =
      seleccion.tipo === "partida"
        ? seleccion.ancestros[seleccion.ancestros.length - 1]
        : seleccion.id;
    const f = id ? res.porId.get(id) : undefined;
    return f
      ? { id: f.id, nombre: `${f.numero} ${f.descripcion}`.trim() }
      : null;
  }, [seleccion, res]);
  const actividades = useMemo((): ActividadSecuenciaIA[] => {
    const filas = res.filas.filter(
      (f) =>
        f.tipo === "partida" &&
        !f.vacia &&
        (alcance === "todo" || !grupo || f.ancestros.includes(grupo.id)),
    );
    return filas.map((f) => ({
      id: f.id,
      nombre: `${f.numero} ${f.descripcion}`.trim(),
      unidad: f.unidad,
      duracion: f.duracion,
      ruta: f.ancestros
        .map((a) => res.porId.get(a)?.descripcion ?? "")
        .filter(Boolean)
        .join(" > "),
      critica: f.critica,
      predecesoras: f.predecesoras,
    }));
  }, [res, alcance, grupo]);

  async function revisar() {
    if (!api.revisarSecuenciaIA) return;
    setCargando(true);
    setError("");
    setNota("");
    try {
      try {
        localStorage.setItem(`presupuesto.ia.contexto.${projectId}`, contexto);
      } catch {}
      const r = await api.revisarSecuenciaIA({ contexto, actividades });
      setLista(
        r.sugerencias.map((s) => ({ s, estado: "pendiente", error: "" })),
      );
      setNota(
        r.sugerencias.length
          ? `Revisión lista por ${fmtCop(r.costoCop)}: ${r.sugerencias.length} sugerencia(s). Acepte o descarte cada una; lo aceptado queda en la programación al pulsar Guardar.`
          : `Revisión lista por ${fmtCop(r.costoCop)}: la IA no encontró nada que cambiar en la secuencia de estas ${actividades.length} actividades.`,
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setCargando(false);
    }
  }

  function decidir(i: number, aceptar: boolean) {
    const item = lista[i];
    if (!item) return;
    let err = "";
    if (aceptar && item.s.accion !== "aviso") err = onAplicar(item.s) ?? "";
    // Reversing a link is a pair: the loop goes away once the reversed one is removed.
    const quitarPendiente = lista.some((x) => x.estado === "pendiente" && x.s.accion === "quitar" && x.s.actividad === item.s.predecesora && x.s.predecesora === item.s.actividad);
    if (err && /ciclo/.test(err) && quitarPendiente) err += " Acepte primero la sugerencia de quitar el enlace al revés.";
    setLista((l) =>
      l.map((x, k) =>
        k === i
          ? {
              ...x,
              estado: err ? "pendiente" : aceptar ? "aceptada" : "descartada",
              error: err,
            }
          : x,
      ),
    );
  }

  const pendientes = lista.filter((x) => x.estado === "pendiente").length;
  const sinPermiso = !canEdit || !api.revisarSecuenciaIA;

  return (
    <div className={m.iaPred}>
      <p className={m.inspNota}>
        La IA revisa la secuencia constructiva que ya tiene la programación:
        propone enlaces que faltan, enlaces al revés para quitar y avisos. Usted
        acepta o descarta cada uno; nada cambia el Gantt sin su aceptación.
      </p>
      {sinPermiso ? (
        <div className={m.inspNota}>
          Solo quien puede editar la programación pide la revisión.
        </div>
      ) : (
        <>
          <label className={m.iaCampoForm}>
            Descripción del proyecto (opcional)
            <textarea
              className={m.iaTexto}
              value={contexto}
              maxLength={2000}
              rows={2}
              onChange={(e) => setContexto(e.target.value)}
              placeholder="Ej.: edificio de 5 pisos en mampostería estructural, Bogotá"
            />
          </label>
          <div className={m.iaFila}>
            <select
              value={alcance}
              onChange={(e) => setAlcance(e.target.value as "todo" | "grupo")}
              aria-label="Qué actividades revisar"
            >
              <option value="todo">Toda la programación</option>
              {grupo && (
                <option value="grupo">Solo el grupo {grupo.nombre}</option>
              )}
            </select>
            <span className={m.capturaCodigo}>
              {actividades.length} actividades
            </span>
          </div>
          {actividades.length > MAX_ACTIVIDADES_SECUENCIA_IA && (
            <div className={m.error} role="alert">
              Son más de {MAX_ACTIVIDADES_SECUENCIA_IA} actividades: elija una
              actividad o un grupo en la tabla y revise «Solo el grupo».
            </div>
          )}
          <div className={m.iaFila}>
            <button
              type="button"
              className={m.ia}
              onClick={() => void revisar()}
              disabled={
                cargando ||
                actividades.length < 2 ||
                actividades.length > MAX_ACTIVIDADES_SECUENCIA_IA
              }
            >
              {cargando
                ? "Revisando la secuencia..."
                : lista.length
                  ? "✦ Revisar otra vez"
                  : "✦ Revisar la secuencia"}
            </button>
            <button
              type="button"
              className={m.btn}
              onClick={onEdt}
              title="El asistente propone los paquetes de trabajo y la secuencia de una EDT desde cero"
            >
              Paquetes y secuencia desde cero…
            </button>
          </div>
        </>
      )}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {nota && <div className={m.visorNota}>{nota}</div>}
      {lista.length > 0 && (
        <ul className={m.iaSugerencias} aria-label="Sugerencias de la IA">
          {lista.map(({ s, estado, error: err }, i) => {
            const propia =
              !!seleccion &&
              (s.actividad === seleccion.id || s.predecesora === seleccion.id);
            return (
              <li
                key={i}
                data-accion={s.accion}
                data-estado={estado}
                data-propia={propia || undefined}
              >
                <div className={m.iaSugCab}>
                  <b>
                    {s.accion === "agregar"
                      ? s.hoy
                        ? "✎ Cambiar enlace"
                        : "➕ Agregar enlace"
                      : s.accion === "quitar"
                        ? "➖ Quitar enlace"
                        : "⚠ Aviso"}
                  </b>
                  {estado !== "pendiente" && (
                    <span className={m.iaSugEstado}>
                      {estado === "aceptada"
                        ? s.accion === "aviso"
                          ? "✓ Visto"
                          : "✓ Aplicada"
                        : "✕ Descartada"}
                    </span>
                  )}
                </div>
                <div>
                  <button
                    type="button"
                    className={m.enlaceTexto}
                    onClick={() => onElegir(s.actividad)}
                    title="Elegir esta actividad en la tabla"
                  >
                    {nombre(s.actividad)}
                  </button>
                  {s.predecesora && (
                    <>
                      {s.accion === "quitar"
                        ? " deja de esperar a "
                        : " después de "}
                      <button
                        type="button"
                        className={m.enlaceTexto}
                        onClick={() => onElegir(s.predecesora!)}
                        title="Elegir esta actividad en la tabla"
                      >
                        {nombre(s.predecesora)}
                      </button>{" "}
                      <span className={m.capturaCodigo}>
                        ({textoEnlace(s)})
                      </span>
                    </>
                  )}
                </div>
                {s.hoy && (
                  <div className={m.iaActual}>
                    Hoy: {textoEnlace(s.hoy)} → propuesta: {textoEnlace(s)}
                  </div>
                )}
                <div className={m.iaMotivo}>{s.motivo}</div>
                {err && (
                  <div className={m.error} role="alert">
                    {err}
                  </div>
                )}
                {estado === "pendiente" && canEdit && (
                  <div className={m.iaFila}>
                    <button
                      type="button"
                      className={m.primario}
                      onClick={() => decidir(i, true)}
                    >
                      {s.accion === "aviso" ? "✓ Entendido" : "✓ Aceptar"}
                    </button>
                    {s.accion !== "aviso" && (
                      <button
                        type="button"
                        className={m.btn}
                        onClick={() => decidir(i, false)}
                      >
                        ✕ Descartar
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {lista.length > 0 && pendientes === 0 && (
        <div className={m.inspNota}>
          Ya decidió todas las sugerencias. Pulse Guardar para dejar los cambios
          en la programación.
        </div>
      )}
    </div>
  );
}
