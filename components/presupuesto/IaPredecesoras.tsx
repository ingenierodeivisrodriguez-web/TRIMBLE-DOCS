"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fechaCorta } from "../../lib/presupuesto/calendario";
import { fmt } from "../../lib/presupuesto/format";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import {
  MAX_ACTIVIDADES_SECUENCIA_IA,
  MAX_INSTRUCCION_IA,
  textoEnlace,
  type ActividadSecuenciaIA,
  type SugerenciaSecuencia,
  type VistaPrevia,
} from "../../lib/presupuesto/ia/secuencia";
import type { FilaGantt, Programado } from "../../lib/presupuesto/programacion";
import { contextoProgramacion, desgloseDuracion, filasPropuestaPartidas, type FilaDuracion, leeAhora, type EntradaContextoProg, type EstadoModeloCtx, type FilaPropuestaPartida, type PartidaPresupuestoCtx } from "../../lib/presupuesto/ia/chatProgramacion";
import type { Actividad, RedondeoDuracion } from "../../lib/presupuesto/types";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import { estructuraModelo, filtrarElementos, textoEstructura, type AccionVisor, type FiltroVisor } from "../../lib/presupuesto/ia/filtroVisor";
import { selectorDe, type ElementoBim } from "../../lib/presupuesto/modeloBim";
import { leerElementosModelo } from "./leerModelo";
import ElegirModelos, { type ModeloElegido } from "./ElegirModelos";

const VIOLETA = { r: 124, g: 58, b: 237, a: 255 };
import { MAX_PREGUNTA_CHAT, type IntencionChatProg, type MensajeChatIA } from "../../lib/presupuesto/ia/tipos";
import m from "./modus.module.css";
import { message } from "./ui";

export type EstadoPropuesta = "pendiente" | "aceptada" | "descartada";

/** One turn of the chat (kept only on screen: it goes away when the page reloads). */
export type MensajeChat =
  | { rol: "usuario"; texto: string }
  | { rol: "asistente"; texto: string; intencion: IntencionChatProg; pregunta: string; costo: number; tarjeta?: TarjetaPartidas; duracion?: TarjetaDuracion; visor?: TarjetaVisor; nota?: string; normas?: string[]; revision?: { propuestas: number } };

/** «Partidas para la actividad»: what the AI named, with each % editable before linking. */
export interface TarjetaPartidas {
  actividadId: string;
  actividad: string;
  filas: FilaPropuestaPartida[];
  fuera: string[];
  marcadas: Record<string, boolean>;
  /** What the person typed (by partida); empty = the proposal. */
  pcts: Record<string, string>;
  estado: "pendiente" | "aplicada" | "descartada";
  error: string;
}

const ETIQUETA_INTENCION: Record<IntencionChatProg, string> = {
  partidas: "Partidas para la actividad",
  duracion: "Duración y cuadrillas",
  visor: "Visor 3D",
  secuencia: "Secuencia y ruta crítica",
  edt: "Organizar la EDT",
  ingenieria: "Ingeniería",
};
/** A suggestion of the assistant and what the person did with it (kept by the schedule screen: the Gantt draws the pending ones). */
export interface ItemPropuesta {
  s: SugerenciaSecuencia;
  estado: EstadoPropuesta;
  error: string;
  /** Set when the chat made it: its card shows it (not the proposals list), found by this key. */
  clave?: string;
}

/** «Visor 3D»: what the order found in the loaded models (read-only: nothing is written to them). */
export interface TarjetaVisor {
  filtro: FiltroVisor | null;
  /** No models in the panel's viewer: offer to open some. */
  sinModelos?: boolean;
  elementos: ElementoBim[];
  nivelesUsados: string[];
  sinCoincidencia: string[];
  /** Classes and types of what was found, with counts. */
  resumen: string;
  /** What is shown now. */
  modo: AccionVisor | "restablecido";
  error: string;
}

/** «Duración y cuadrillas»: the crews the AI recommends and what the schedule's arithmetic gives. */
export interface TarjetaDuracion {
  clave: string;
  actividad: string;
  cuadrillas: number;
  hoyCuadrillas: number;
  filas: (FilaDuracion & { cuadrilla: string })[];
  total: number | null;
  totalHoy: number | null;
  /** The duration was typed by hand: it must be erased to be calculated. */
  aMano: boolean;
}

/** «Propuesta 3 · Traslape técnico»: what kind of change a suggestion is. */
export function tipoPropuesta(s: SugerenciaSecuencia): string {
  if (s.accion === "cuadrillas") return "Cuadrillas";
  if (s.accion === "aviso") return "Aviso";
  if (s.accion === "quitar") return "Quitar enlace";
  if (s.desfase < 0) return "Traslape técnico";
  return s.hoy ? "Cambiar enlace" : "Agregar enlace";
}

const dias = (n: number) => `${fmt(n, Number.isInteger(n) ? 0 : 1)} d`;

/**
 * The schedule's AI assistant (opened only with «Asistente IA» at the top): it reviews the sequence and
 * proposes links (overlaps too), crews and warnings; each card shows today struck through and what it
 * would be. «Aplicar en Gantt» changes the schedule on screen only (then «Guardar»); nothing reaches the
 * Gantt by itself. The person may ask in words what to review.
 */
export default function IaPredecesoras({
  api,
  projectId,
  res,
  canEdit,
  seleccion,
  lista,
  setLista,
  previas,
  avanceDe,
  onElegir,
  onAplicar,
  onEdt,
  extra,
  pantalla,
  refrescarModelo,
  partidasPresupuesto,
  actividadesEdt,
  onVincularPartidas,
  redondeo,
  visor,
  onRestablecerVisor,
}: {
  api: Pick<PresupuestoApi, "revisarSecuenciaIA" | "chatProgramacionIA" | "elementosDe" | "carpeta">;
  projectId: string;
  res: Programado;
  canEdit: boolean;
  /** The row chosen in the table or the Gantt (its group limits the review when asked). */
  seleccion: FilaGantt | undefined;
  lista: ItemPropuesta[];
  setLista: (f: (l: ItemPropuesta[]) => ItemPropuesta[]) => void;
  /** Each pending suggestion's dates today and once applied (by its index in `lista`), or why it can't be applied. */
  previas: Map<number, VistaPrevia | { error: string } | null>;
  /** % done of an activity (a started one keeps its start). */
  avanceDe: (id: string) => number | null;
  onElegir: (id: string) => void;
  /** Applies an accepted suggestion to the schedule on screen; returns why it can't, or null. */
  onAplicar: (s: SugerenciaSecuencia) => string | null;
  /** Opens the EDT assistant (work packages and the whole sequence from scratch). */
  /** Opens the assistant's «Proponer paquetes y secuencia» (with the model steps when `modelo`). */
  onEdt: (modelo?: boolean) => void;
  /** More cards under the suggestions (the model's elements to link, phase 4). */
  extra?: ReactNode;
  /** What is on screen for the chat (no prices). */
  pantalla: EntradaContextoProg | null;
  /** Reads again which models the panel's viewer has loaded (right before asking). */
  refrescarModelo?: () => Promise<EstadoModeloCtx>;
  /** The budget's partidas (number, description, unit), to find the ones the AI names. */
  partidasPresupuesto: readonly PartidaPresupuestoCtx[];
  /** The schedule's own activities (null when it follows the budget: no packages to link to). */
  actividadesEdt: readonly Actividad[] | null;
  /** Puts the chosen partidas in the activity on screen; returns why it can't, or null. */
  onVincularPartidas?: (actividadId: string, elegidas: { partida: string; pct: number }[]) => string | null;
  /** How the schedule rounds estimated durations (the card shows the same). */
  redondeo: RedondeoDuracion;
  /** The panel's 3D viewer (null while closed). */
  visor: ViewerAPI | null;
  /** Puts the activity's own colours back in the panel's viewer. */
  onRestablecerVisor: () => void;
}) {
  // What was read of the loaded models (levels, classes, types), by the set of models loaded.
  const estructura = useRef<{ clave: string; elementos: ElementoBim[]; nivelDe: Map<ElementoBim, string>; niveles: string[]; texto: string } | null>(null);
  const [leyendo, setLeyendo] = useState("");
  const [elegirModelos, setElegirModelos] = useState(false);
  async function leerEstructura() {
    if (!visor) return null;
    const specs = ((await visor.getModels("loaded").catch(() => [])) ?? []) as { id: string; name?: string }[];
    if (!specs.length) return null;
    const clave = specs
      .map((x) => x.id)
      .sort()
      .join(",");
    if (estructura.current?.clave === clave) return estructura.current;
    const nombres = new Map(specs.map((x) => [x.id, x.name || x.id]));
    try {
      const l = await leerElementosModelo(visor, new Set(specs.map((x) => x.id)), (id) => nombres.get(id) ?? id, api, setLeyendo);
      estructura.current = { clave, elementos: l.elementos, nivelDe: l.nivelDe, niveles: l.niveles, texto: textoEstructura(estructuraModelo(l.elementos, l.nivelDe, l.niveles)) };
      return estructura.current;
    } finally {
      setLeyendo("");
    }
  }
  async function mostrarEnVisor(elementos: ElementoBim[], modo: AccionVisor | "restablecido") {
    if (!visor) throw new Error("El visor del panel está cerrado.");
    await visor.setObjectState(undefined, { color: "reset", visible: "reset" });
    if (modo === "restablecido" || !elementos.length) {
      await visor.setSelection({ modelObjectIds: [] }, "set").catch(() => undefined);
      return;
    }
    const sel = selectorDe(elementos);
    if (modo === "aislar") {
      await visor.setObjectState(undefined, { visible: false });
      await visor.setObjectState(sel, { visible: true });
    }
    await visor.setObjectState(sel, { color: VIOLETA });
    if (modo === "seleccionar") await visor.setSelection(sel, "set").catch(() => undefined);
    await visor.setCamera(sel, { animationTime: 400 }).catch(() => undefined);
  }
  const [chat, setChat] = useState<MensajeChat[]>([]);
  const [pensando, setPensando] = useState(false);
  const [errorChat, setErrorChat] = useState("");
  const campoRef = useRef<HTMLInputElement>(null);
  const finRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    finRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [chat.length, pensando]);
  const [contexto, setContexto] = useState(() => {
    try {
      return localStorage.getItem(`presupuesto.ia.contexto.${projectId}`) ?? "";
    } catch {
      return "";
    }
  });
  const [alcance, setAlcance] = useState<"todo" | "grupo">("todo");
  const [instruccion, setInstruccion] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");

  const nombre = (id: string | null) => {
    const f = id ? res.porId.get(id) : undefined;
    return f ? `${f.numero} ${f.descripcion}` : "(actividad que ya no está)";
  };
  // The group of the chosen row: itself when it is a group, its parent when it is an activity.
  const grupo = useMemo(() => {
    if (!seleccion) return null;
    const id = seleccion.tipo === "partida" ? seleccion.ancestros[seleccion.ancestros.length - 1] : seleccion.id;
    const f = id ? res.porId.get(id) : undefined;
    return f ? { id: f.id, nombre: `${f.numero} ${f.descripcion}`.trim() } : null;
  }, [seleccion, res]);
  const actividades = useMemo((): ActividadSecuenciaIA[] => {
    const filas = res.filas.filter((f) => f.tipo === "partida" && !f.vacia && (alcance === "todo" || !grupo || f.ancestros.includes(grupo.id)));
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
      cuadrillas: f.cuadrillas,
      estimada: f.estimada && f.estimacion !== null,
      avance: avanceDe(f.id),
    }));
  }, [res, alcance, grupo, avanceDe]);

  async function revisar(conInstruccion: boolean, texto?: string): Promise<{ propuestas: number; costo: number; enFechas: number } | null> {
    if (!api.revisarSecuenciaIA) return null;
    setCargando(true);
    setError("");
    setNota("");
    try {
      try {
        localStorage.setItem(`presupuesto.ia.contexto.${projectId}`, contexto);
      } catch {}
      const pedido = conInstruccion ? (texto ?? instruccion).trim().slice(0, MAX_INSTRUCCION_IA) : "";
      const r = await api.revisarSecuenciaIA({ contexto, actividades, ...(pedido ? { instruccion: pedido } : {}) });
      setLista((l) => [...l.filter((x) => x.clave), ...r.sugerencias.map((s): ItemPropuesta => ({ s, estado: "pendiente", error: "" }))]);
      if (pedido && texto === undefined) setInstruccion("");
      setNota(
        r.sugerencias.length
          ? `Revisión lista por ${fmtCop(r.costoCop)}: ${r.sugerencias.length} propuesta(s). Aplique o descarte cada una; lo aplicado queda en la programación al pulsar Guardar.`
          : `Revisión lista por ${fmtCop(r.costoCop)}: la IA no encontró nada que cambiar en estas ${actividades.length} actividades.`,
      );
      const enFechas = r.sugerencias.filter((x) => x.accion !== "aviso").length;
      return { propuestas: r.sugerencias.length, costo: r.costoCop, enFechas };
    } catch (err) {
      setError(message(err));
      return null;
    } finally {
      setCargando(false);
    }
  }

  /** The sequence review asked from the chat: the request and where its proposals went stay in the conversation. */
  async function revisarDesdeChat(texto: string, conBurbuja: boolean) {
    if (conBurbuja) setChat((c) => [...c, { rol: "usuario", texto }]);
    const r = await revisar(true, texto);
    if (!r) return;
    const resumen = r.propuestas
      ? `Revisé la secuencia: ${r.propuestas} propuesta(s) en la lista de arriba.${r.enFechas ? ` Las que mueven fechas se ven en el Gantt como barra violeta punteada antes de aplicarlas.` : ""} Aplique o descarte cada una; nada queda guardado hasta pulsar Guardar.`
      : "Revisé la secuencia y no encontré nada que cambiar.";
    setChat((c) => [...c, { rol: "asistente", texto: resumen, intencion: "secuencia", pregunta: texto, costo: r.costo, revision: { propuestas: r.propuestas } }]);
  }

  async function preguntar(texto: string) {
    const pregunta = texto.trim().slice(0, MAX_PREGUNTA_CHAT);
    if (!pregunta || !pantalla || !api.chatProgramacionIA || pensando) return;
    setErrorChat("");
    setPensando(true);
    const historial: MensajeChatIA[] = chat.map((x) => ({ rol: x.rol, texto: x.texto }));
    // The activity chosen when asking: the card links to it even if the selection changes.
    const elegida = seleccion && pantalla.actividad ? { id: seleccion.id, nombre: `${pantalla.actividad.numero} ${pantalla.actividad.nombre}` } : null;
    const filaAlPreguntar = seleccion;
    const partidasAlPreguntar = pantalla.actividad?.partidas ?? [];
    const jornada = pantalla.calendario.jornada || 8;
    setChat((c) => [...c, { rol: "usuario", texto: pregunta }]);
    setInstruccion("");
    try {
      const modelo = refrescarModelo ? await refrescarModelo().catch(() => pantalla.modelo) : pantalla.modelo;
      const cache = estructura.current;
      const r = await api.chatProgramacionIA({ pregunta, contexto: contextoProgramacion({ ...pantalla, modelo, ...(cache && modelo.estado === "cargados" ? { estructura: cache.texto } : {}) }), historial });
      let tarjeta: TarjetaPartidas | undefined;
      let nota: string | undefined;
      if (r.intencion === "partidas" && r.partidas?.length) {
        if (!elegida) nota = "Elija una actividad en la tabla y vuelva a preguntar para vincular partidas.";
        else if (!actividadesEdt || !actividadesEdt.some((a) => a.id === elegida.id))
          nota = "Para vincular partidas desde aquí, la programación necesita su EDT propia (botón «Crear la EDT de la programación…» sobre la tabla): ahora cada partida es su propia actividad.";
        else {
          const { filas, fuera } = filasPropuestaPartidas(r.partidas, partidasPresupuesto, actividadesEdt, elegida.id);
          tarjeta = { actividadId: elegida.id, actividad: elegida.nombre, filas, fuera, marcadas: Object.fromEntries(filas.map((f) => [f.partida, true])), pcts: {}, estado: "pendiente", error: "" };
        }
      }
      let duracion: TarjetaDuracion | undefined;
      if (r.intencion === "duracion" && r.cuadrillas) {
        const fila = filaAlPreguntar;
        if (!elegida || !fila) nota = "Elija una actividad en la tabla y vuelva a preguntar para calcular su duración.";
        else if (!fila.asignaciones.some((a) => a.cantidad > 0 && a.item.rendimiento > 0))
          nota = "La actividad no tiene partidas con metrado y rendimiento: vincule sus partidas (o complete su análisis) para calcular la duración.";
        else if (r.cuadrillas === fila.cuadrillas) nota = `La actividad ya trabaja con ${r.cuadrillas} cuadrilla(s): no cambia nada.`;
        else {
          const prop = desgloseDuracion(fila.asignaciones, r.cuadrillas, jornada, redondeo);
          const clave = `chat-${Date.now()}`;
          duracion = {
            clave,
            actividad: elegida.nombre,
            cuadrillas: r.cuadrillas,
            hoyCuadrillas: fila.cuadrillas,
            filas: prop.filas.map((x, k) => ({ ...x, cuadrilla: partidasAlPreguntar[k]?.cuadrilla ?? "" })),
            total: prop.total,
            totalHoy: fila.duracion,
            aMano: !fila.estimada,
          };
          const s: SugerenciaSecuencia = { accion: "cuadrillas", actividad: elegida.id, predecesora: null, tipo: "FC", desfase: 0, hoy: null, motivo: `Chat: ${pregunta}`.slice(0, 500), cuadrillas: r.cuadrillas, hoyCuadrillas: fila.cuadrillas };
          setLista((l) => [...l, { s, estado: "pendiente", error: "", clave }]);
        }
      }
      let tarjetaVisor: TarjetaVisor | undefined;
      if (r.intencion === "visor") {
        if (modelo.estado === "cerrado" || !visor) nota = "El visor del panel está cerrado: elija una actividad en la tabla para abrirlo y vuelva a pedirlo.";
        else if (modelo.estado === "sin-modelos") tarjetaVisor = { filtro: r.visor, sinModelos: true, elementos: [], nivelesUsados: [], sinCoincidencia: [], resumen: "", modo: "restablecido", error: "" };
        else if (!r.visor) nota = "No quedó claro qué elementos buscar: diga el piso, la clase (columnas, muros, losas…) o el tipo.";
        else {
          const e = await leerEstructura();
          if (!e) nota = "No se pudieron leer los elementos de los modelos cargados.";
          else {
            const f = filtrarElementos(e.elementos, e.nivelDe, e.niveles, r.visor);
            const contar = (xs: string[]) => {
              const m = new Map<string, number>();
              for (const x of xs) if (x) m.set(x, (m.get(x) ?? 0) + 1);
              return [...m].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} (${n})`).join(" · ");
            };
            tarjetaVisor = {
              filtro: r.visor,
              elementos: f.elementos,
              nivelesUsados: f.nivelesUsados,
              sinCoincidencia: f.sinCoincidencia,
              resumen: [contar(f.elementos.map((x) => x.clase)), contar(f.elementos.map((x) => x.nombre.trim()))].filter(Boolean).join("\n"),
              modo: r.visor.accion,
              error: "",
            };
            if (f.elementos.length) await mostrarEnVisor(f.elementos, r.visor.accion).catch((err) => (tarjetaVisor!.error = message(err)));
          }
        }
      }
      setChat((c) => [...c, { rol: "asistente", texto: r.respuesta, intencion: r.intencion, pregunta, costo: r.costoCop, ...(r.normas?.length ? { normas: r.normas } : {}), ...(tarjeta ? { tarjeta } : {}), ...(duracion ? { duracion } : {}), ...(tarjetaVisor ? { visor: tarjetaVisor } : {}), ...(nota ? { nota } : {}) }]);
    } catch (err) {
      setErrorChat(message(err));
      setChat((c) => c.slice(0, -1));
      setInstruccion(pregunta);
    } finally {
      setPensando(false);
    }
  }

  function cambiarTarjeta(i: number, f: (t: TarjetaPartidas) => TarjetaPartidas) {
    setChat((c) => c.map((x, k) => (k === i && x.rol === "asistente" && x.tarjeta ? { ...x, tarjeta: f(x.tarjeta) } : x)));
  }
  const pctDe = (t: TarjetaPartidas, f: FilaPropuestaPartida) => {
    const v = t.pcts[f.partida];
    return v === undefined || v.trim() === "" ? f.pct : Number(v.replace(",", "."));
  };
  function vincular(i: number) {
    const x = chat[i];
    if (!x || x.rol !== "asistente" || !x.tarjeta || !onVincularPartidas) return;
    const t = x.tarjeta;
    const elegidas = t.filas.filter((f) => t.marcadas[f.partida]).map((f) => ({ partida: f.partida, pct: pctDe(t, f) }));
    const malo = elegidas.find((e, k) => !Number.isFinite(e.pct) || e.pct <= 0 || e.pct > t.filas.filter((f) => t.marcadas[f.partida])[k].maximo + 0.005);
    if (malo) {
      const fila = t.filas.find((f) => f.partida === malo.partida)!;
      cambiarTarjeta(i, (tt) => ({ ...tt, error: `partida ${fila.numero}: el % debe ser mayor que 0 y como máximo ${fmt(fila.maximo, 2)} % (lo libre).` }));
      return;
    }
    const err = onVincularPartidas(t.actividadId, elegidas);
    cambiarTarjeta(i, (tt) => ({ ...tt, error: err ?? "", estado: err ? "pendiente" : "aplicada" }));
  }

  function decidir(i: number, aceptar: boolean) {
    const item = lista[i];
    if (!item) return;
    let err = "";
    if (aceptar && item.s.accion !== "aviso") err = onAplicar(item.s) ?? "";
    // Reversing a link is a pair: the loop goes away once the reversed one is removed.
    const quitarPendiente = lista.some((x) => x.estado === "pendiente" && x.s.accion === "quitar" && x.s.actividad === item.s.predecesora && x.s.predecesora === item.s.actividad);
    if (err && /ciclo/.test(err) && quitarPendiente) err += " Aplique primero la propuesta de quitar el enlace al revés.";
    setLista((l) => l.map((x, k) => (k === i ? { ...x, estado: err ? "pendiente" : aceptar ? "aceptada" : "descartada", error: err } : x)));
  }

  const pendientes = lista.filter((x) => x.estado === "pendiente").length;
  const sinPermiso = !canEdit || !api.revisarSecuenciaIA;
  const puedeChat = canEdit && !!api.chatProgramacionIA;
  const muchas = actividades.length > MAX_ACTIVIDADES_SECUENCIA_IA;
  const puedePedir = !sinPermiso && !cargando && actividades.length >= 2 && !muchas;

  return (
    <div className={m.iaPred}>
      {!lista.length && !cargando && !chat.length && (
        <p className={m.inspNota}>
          Pregunte por la actividad elegida (partidas, duración, cuadrillas, el modelo 3D o cualquier duda de obra): el asistente lee lo que hay en pantalla,
          sin precios, y solo responde. «Revisar la secuencia» propone enlaces, traslapes, cuadrillas y avisos que se aplican en el Gantt; nada cambia sin
          «Aplicar» y luego «Guardar».
        </p>
      )}
      {sinPermiso ? (
        <div className={m.inspNota}>Solo quien puede editar la programación pide la revisión y aplica las propuestas.</div>
      ) : (
        <details className={m.iaOpciones}>
          <summary>
            {actividades.length} actividades{alcance === "grupo" && grupo ? ` de ${grupo.nombre}` : ""} · opciones
          </summary>
          <label className={m.iaCampoForm}>
            Descripción del proyecto (opcional)
            <textarea className={m.iaTexto} value={contexto} maxLength={2000} rows={2} onChange={(e) => setContexto(e.target.value)} placeholder="Ej.: edificio de 5 pisos en mampostería estructural, Bogotá" />
          </label>
          <div className={m.iaFila}>
            <select value={alcance} onChange={(e) => setAlcance(e.target.value as "todo" | "grupo")} aria-label="Qué actividades revisar">
              <option value="todo">Toda la programación</option>
              {grupo && <option value="grupo">Solo el grupo {grupo.nombre}</option>}
            </select>
          </div>
        </details>
      )}
      {canEdit && (
        <div className={m.iaEdt}>
          <b>Organizar la EDT</b>
          <span>La IA propone en qué grupo va cada paquete (torre, piso, zona) y su secuencia; usted marca lo que acepta.</span>
          <div className={m.iaFila}>
            <button type="button" className={m.ia} onClick={() => onEdt()} title="Abre la propuesta de paquetes y secuencia para toda la programación o para el grupo elegido en la tabla">
              ✦ Proponer paquetes y secuencia…
            </button>
            <button type="button" className={m.btn} onClick={() => onEdt(true)} title="La misma propuesta con los pasos del modelo BIM: analizar ubicación, partidas de los paquetes, elementos sin partida, cantidades, simulación 4D y versión del modelo">
              🏗️ Con el modelo BIM…
            </button>
          </div>
        </div>
      )}
      {muchas && !sinPermiso && (
        <div className={m.error} role="alert">
          Son más de {MAX_ACTIVIDADES_SECUENCIA_IA} actividades: elija una actividad o un grupo en la tabla y, en opciones, «Solo el grupo».
        </div>
      )}
      {!sinPermiso && !lista.length && !cargando && (
        <button type="button" className={m.ia} onClick={() => void revisar(false)} disabled={!puedePedir}>
          ✦ Revisar la secuencia
        </button>
      )}
      {error && (
        <div className={m.error} role="alert">
          {error}
        </div>
      )}
      {nota && !cargando && <div className={m.visorNota}>{nota}</div>}
      {cargando && (
        <div className={m.iaEsperando} aria-busy="true" aria-label="La IA está revisando la secuencia">
          <div />
          <div />
          <span>La IA está revisando la secuencia…</span>
        </div>
      )}
      {lista.some((x) => !x.clave) && !cargando && (
        <ul className={m.iaSugerencias} aria-label="Propuestas de la IA">
          {lista.map(({ s, estado, error: err, clave }, i) => {
            if (clave) return null;
            const numero = lista.slice(0, i + 1).filter((x) => !x.clave).length;
            const propia = !!seleccion && (s.actividad === seleccion.id || s.predecesora === seleccion.id);
            const previa = estado === "pendiente" ? previas.get(i) : undefined;
            const vp = previa && "antes" in previa ? previa : null;
            const bloqueo = previa && "error" in previa ? previa.error : "";
            const av = avanceDe(s.actividad);
            return (
              <li key={i} data-accion={s.accion} data-estado={estado} data-propia={propia || undefined}>
                <div className={m.iaSugCab}>
                  <b className={m.iaChip}>
                    ✦ Propuesta {numero} · {tipoPropuesta(s)}
                  </b>
                  {estado !== "pendiente" && (
                    <span className={m.iaSugEstado}>{estado === "aceptada" ? (s.accion === "aviso" ? "✓ Visto" : "Aplicada ✓") : "✕ Descartada"}</span>
                  )}
                </div>
                <div>
                  <button type="button" className={m.enlaceTexto} onClick={() => onElegir(s.actividad)} title="Elegir esta actividad en la tabla">
                    {nombre(s.actividad)}
                  </button>
                  {av !== null && av > 0 && <span className={m.capturaCodigo}> · avance {fmt(av, 1)} %</span>}
                  {s.predecesora && (
                    <>
                      {s.accion === "quitar" ? " deja de esperar a " : " después de "}
                      <button type="button" className={m.enlaceTexto} onClick={() => onElegir(s.predecesora!)} title="Elegir esta actividad en la tabla">
                        {nombre(s.predecesora)}
                      </button>
                    </>
                  )}
                </div>
                {(s.accion !== "aviso" || vp) && (
                  <div className={m.iaCambios}>
                    {s.accion === "cuadrillas" ? (
                      <>
                        <span>Cuadrillas</span>
                        <span>
                          <s>{s.hoyCuadrillas ?? 1}</s> → <b>{s.cuadrillas}</b>
                        </span>
                      </>
                    ) : s.accion !== "aviso" ? (
                      <>
                        <span>Enlace</span>
                        <span>
                          {s.accion === "quitar" ? (
                            <s>{textoEnlace(s)}</s>
                          ) : s.hoy ? (
                            <>
                              <s>{textoEnlace(s.hoy)}</s> → <b>{textoEnlace(s)}</b>
                            </>
                          ) : (
                            <b>{textoEnlace(s)}</b>
                          )}
                        </span>
                      </>
                    ) : null}
                    {vp && vp.antes.duracion !== vp.despues.duracion && (
                      <>
                        <span>Duración</span>
                        <span>
                          <s>{dias(vp.antes.duracion)}</s> → <b>{dias(vp.despues.duracion)}</b>
                        </span>
                      </>
                    )}
                    {vp && (
                      <>
                        <span>Inicio · fin</span>
                        {vp.antes.inicio === vp.despues.inicio && vp.antes.fin === vp.despues.fin ? (
                          <span>
                            {fechaCorta(vp.antes.inicio)} · {fechaCorta(vp.antes.fin)} (no cambian)
                          </span>
                        ) : (
                          <span>
                            <s>
                              {fechaCorta(vp.antes.inicio)} · {fechaCorta(vp.antes.fin)}
                            </s>{" "}
                            → <b>{fechaCorta(vp.despues.inicio)} · {fechaCorta(vp.despues.fin)}</b>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                )}
                <div className={m.iaMotivo}>{s.motivo}</div>
                {(err || bloqueo) && (
                  <div className={m.error} role="alert">
                    {err || bloqueo}
                  </div>
                )}
                {estado === "pendiente" && canEdit && (
                  <div className={m.iaFila}>
                    <button type="button" className={m.iaAplicar} onClick={() => decidir(i, true)} disabled={!!bloqueo}>
                      {s.accion === "aviso" ? "✓ Entendido" : "✓ Aplicar en Gantt"}
                    </button>
                    {s.accion !== "aviso" && (
                      <button type="button" className={m.btn} onClick={() => decidir(i, false)}>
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
      {extra}
      {lista.length > 0 && pendientes === 0 && !cargando && (
        <div className={m.inspNota}>Ya decidió todas las propuestas. Pulse Guardar para dejar los cambios en la programación.</div>
      )}
      {chat.length > 0 && (
        <ul className={m.chatProg} aria-label="Conversación con el asistente">
          {chat.map((x, i) =>
            x.rol === "usuario" ? (
              <li key={i} className={m.chatPregunta}>
                {x.texto}
              </li>
            ) : (
              <li key={i} className={m.chatRespuesta} data-intencion={x.intencion}>
                <b className={m.iaChip}>✦ {ETIQUETA_INTENCION[x.intencion]}</b>
                <div className={m.chatTexto}>{x.texto}</div>
                {x.nota && <div className={m.inspNota}>{x.nota}</div>}
                {x.normas && x.normas.length > 0 && (
                  <div className={m.chatNormas}>
                    <span>Normas citadas:</span>
                    {x.normas.map((n) => (
                      <b key={n}>{n}</b>
                    ))}
                    <em>Recomendación de la IA: verifique el numeral en la norma vigente y con el diseñador o la interventoría.</em>
                  </div>
                )}
                {x.visor && (() => {
                  const t = x.visor;
                  const cambiar = async (modo: AccionVisor | "restablecido") => {
                    try {
                      await mostrarEnVisor(t.elementos, modo);
                      if (modo === "restablecido") onRestablecerVisor();
                      setChat((c) => c.map((y, k) => (k === i && y.rol === "asistente" && y.visor ? { ...y, visor: { ...y.visor, modo, error: "" } } : y)));
                    } catch (err) {
                      setChat((c) => c.map((y, k) => (k === i && y.rol === "asistente" && y.visor ? { ...y, visor: { ...y.visor, error: message(err) } } : y)));
                    }
                  };
                  if (t.sinModelos)
                    return (
                      <div className={m.chatTarjeta}>
                        <div className={m.inspNota}>El visor del panel no tiene modelos cargados. Ábralos y vuelva a pedirlo.</div>
                        {api.carpeta && (
                          <div className={m.iaFila}>
                            <button type="button" className={m.btn} onClick={() => setElegirModelos(true)}>
                              📁 Modelos…
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  return (
                    <div className={m.chatTarjeta}>
                      <div className={m.chatTarjetaCab}>
                        <b>{t.elementos.length.toLocaleString("es-CO")} elemento(s)</b> · solo lectura
                        {t.modo !== "restablecido" && t.elementos.length > 0 && <span className={m.iaSugEstado}>{t.modo === "aislar" ? "Aislados" : t.modo === "seleccionar" ? "Seleccionados" : "Iluminados"} en violeta</span>}
                      </div>
                      {t.filtro && (
                        <div className={m.iaCambios}>
                          {t.filtro.niveles.length > 0 && (
                            <>
                              <span>Nivel</span>
                              <span>{t.nivelesUsados.length ? t.nivelesUsados.join(", ") : t.filtro.niveles.join(", ")}</span>
                            </>
                          )}
                          {t.filtro.clases.length > 0 && (
                            <>
                              <span>Clase IFC</span>
                              <span>{t.filtro.clases.join(", ")}</span>
                            </>
                          )}
                          {t.filtro.tipos.length > 0 && (
                            <>
                              <span>Tipo</span>
                              <span>{t.filtro.tipos.join(", ")}</span>
                            </>
                          )}
                        </div>
                      )}
                      {t.resumen && <div className={m.chatCosto} style={{ whiteSpace: "pre-line" }}>{t.resumen}</div>}
                      {t.sinCoincidencia.length > 0 && (
                        <div className={m.inspNota}>
                          No hay en los modelos cargados: {t.sinCoincidencia.join(", ")}.
                          {estructura.current && <> Niveles del modelo: {estructura.current.niveles.join(", ") || "—"}.</>}
                        </div>
                      )}
                      {t.error && (
                        <div className={m.error} role="alert">
                          {t.error}
                        </div>
                      )}
                      {t.elementos.length > 0 && (
                        <div className={m.iaFila}>
                          {t.modo !== "aislar" ? (
                            <button type="button" className={m.btn} onClick={() => void cambiar("aislar")} title="Oculta el resto del modelo">
                              Aislar
                            </button>
                          ) : (
                            <button type="button" className={m.btn} onClick={() => void cambiar("iluminar")} title="Vuelve a mostrar el resto del modelo">
                              Mostrar todo
                            </button>
                          )}
                          <button type="button" className={m.btn} onClick={() => void cambiar("restablecido")} title="Quita el violeta y vuelve a los colores de la actividad">
                            ↺ Restablecer vista 3D
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {x.duracion && (() => {
                  const d = x.duracion;
                  const k = lista.findIndex((y) => y.clave === d.clave);
                  const item = k >= 0 ? lista[k] : null;
                  const estado = item?.estado ?? "descartada";
                  const previa = estado === "pendiente" ? previas.get(k) : undefined;
                  const vp = previa && "antes" in previa ? previa : null;
                  const bloqueo = previa && "error" in previa ? previa.error : "";
                  return (
                    <div className={m.chatTarjeta}>
                      <div className={m.chatTarjetaCab}>
                        Para <b>{d.actividad}</b>
                        {estado !== "pendiente" && <span className={m.iaSugEstado}>{estado === "aceptada" ? "Aplicada ✓" : "✕ Descartada"}</span>}
                      </div>
                      <table className={m.chatTabla}>
                        <thead>
                          <tr>
                            <th>Partida · metrado</th>
                            <th className={m.der}>Rend./cuadr.</th>
                            <th className={m.der}>Días</th>
                          </tr>
                        </thead>
                        <tbody>
                          {d.filas.map((f) => (
                            <tr key={f.partida}>
                              <td>
                                {f.descripcion} · {fmt(f.metrado, 2)} {f.unidad}
                                {f.cuadrilla && <div className={m.capturaCodigo}>Cuadrilla: {f.cuadrilla}</div>}
                              </td>
                              <td className={m.der}>{f.rendimiento > 0 ? `${fmt(f.rendimiento, 2)} ${f.unidad}/d` : "—"}</td>
                              <td className={m.der}>{f.dias === null ? "—" : fmt(f.dias, 1)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className={m.iaCambios}>
                        <span>Cuadrillas</span>
                        <span>
                          <s>{d.hoyCuadrillas}</s> → <b>{d.cuadrillas}</b>
                        </span>
                        <span>Duración</span>
                        <span>
                          <s>{d.totalHoy === null ? "—" : `${fmt(d.totalHoy, 1)} d${d.aMano ? " (a mano)" : ""}`}</s> → <b>{d.total === null ? "—" : `${fmt(d.total, 1)} d`}</b> hábiles
                        </span>
                        {vp && (
                          <>
                            <span>Inicio · fin</span>
                            <span>
                              <s>
                                {fechaCorta(vp.antes.inicio)} · {fechaCorta(vp.antes.fin)}
                              </s>{" "}
                              → <b>{fechaCorta(vp.despues.inicio)} · {fechaCorta(vp.despues.fin)}</b>
                            </span>
                          </>
                        )}
                      </div>
                      <span className={m.chatCosto}>Rendimiento del análisis de cada partida, una después de otra, con el calendario de la programación. La IA solo propone el número de cuadrillas; la barra violeta del Gantt es la vista previa.</span>
                      {(item?.error || bloqueo) && (
                        <div className={m.error} role="alert">
                          {item?.error || bloqueo}
                        </div>
                      )}
                      {estado === "pendiente" && canEdit && k >= 0 && (
                        <div className={m.iaFila}>
                          <button type="button" className={m.iaAplicar} disabled={!!bloqueo} onClick={() => decidir(k, true)} title="Cambia las cuadrillas de la actividad en pantalla; la duración se recalcula. Queda guardado al pulsar Guardar">
                            ✓ Aplicar duración al Gantt
                          </button>
                          <button type="button" className={m.btn} onClick={() => decidir(k, false)}>
                            ✕ Descartar
                          </button>
                        </div>
                      )}
                      {estado === "aceptada" && <div className={m.inspNota}>Pulse Guardar para dejarlo en la programación.</div>}
                    </div>
                  );
                })()}
                {x.tarjeta && (() => {
                  const t = x.tarjeta;
                  const abierta = t.estado === "pendiente" && canEdit;
                  const marcadas = t.filas.filter((f) => t.marcadas[f.partida]);
                  return (
                    <div className={m.chatTarjeta}>
                      <div className={m.chatTarjetaCab}>
                        Para <b>{t.actividad}</b>
                        {t.estado !== "pendiente" && <span className={m.iaSugEstado}>{t.estado === "aplicada" ? "Vinculadas ✓" : "✕ Descartada"}</span>}
                      </div>
                      {t.filas.length > 0 ? (
                        <table className={m.chatTabla}>
                          <thead>
                            <tr>
                              <th />
                              <th>Partida</th>
                              <th className={m.der}>Libre</th>
                              <th className={m.der}>Propone</th>
                            </tr>
                          </thead>
                          <tbody>
                            {t.filas.map((f) => (
                              <tr key={f.partida}>
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={!!t.marcadas[f.partida]}
                                    disabled={!abierta}
                                    onChange={(e) => cambiarTarjeta(i, (tt) => ({ ...tt, error: "", marcadas: { ...tt.marcadas, [f.partida]: e.target.checked } }))}
                                    aria-label={`Vincular la partida ${f.numero}`}
                                  />
                                </td>
                                <td>
                                  {f.numero} {f.descripcion} <span className={m.capturaCodigo}>{f.unidad}</span>
                                  {f.actual > 0 && <span className={m.capturaCodigo}> · hoy {fmt(f.actual, 2)} %</span>}
                                </td>
                                <td className={m.der}>{fmt(f.maximo, 2)} %</td>
                                <td className={m.der}>
                                  <input
                                    className={m.chatPct}
                                    inputMode="decimal"
                                    value={t.pcts[f.partida] ?? fmt(f.pct, 2)}
                                    disabled={!abierta || !t.marcadas[f.partida]}
                                    onChange={(e) => cambiarTarjeta(i, (tt) => ({ ...tt, error: "", pcts: { ...tt.pcts, [f.partida]: e.target.value } }))}
                                    aria-label={`% de la partida ${f.numero} para la actividad`}
                                  />
                                  %
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <div className={m.inspNota}>Ninguna de las partidas nombradas se puede vincular a esta actividad.</div>
                      )}
                      {t.fuera.length > 0 && (
                        <ul className={m.chatFuera}>
                          {t.fuera.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      )}
                      {t.error && (
                        <div className={m.error} role="alert">
                          {t.error}
                        </div>
                      )}
                      {abierta && t.filas.length > 0 && (
                        <div className={m.iaFila}>
                          <button type="button" className={m.iaAplicar} disabled={!marcadas.length || !onVincularPartidas} onClick={() => vincular(i)} title="Agrega las partidas marcadas a la actividad en pantalla, con la regla del 100 %; quedan guardadas al pulsar Guardar">
                            ✓ Vincular partidas ({marcadas.length})
                          </button>
                          <button type="button" className={m.btn} onClick={() => cambiarTarjeta(i, (tt) => ({ ...tt, estado: "descartada", error: "" }))}>
                            ✕ Descartar
                          </button>
                        </div>
                      )}
                      {t.estado === "aplicada" && <div className={m.inspNota}>Quedaron en la actividad, con su historial. Pulse Guardar para dejarlas en la programación.</div>}
                    </div>
                  );
                })()}
                {x.intencion === "edt" && canEdit && (
                  <div className={m.iaFila}>
                    <button type="button" className={m.iaAplicar} onClick={() => onEdt()} title="Abre la propuesta de paquetes y secuencia, paquete por paquete, para marcar lo que acepta">
                      ✦ Abrir la propuesta de paquetes y secuencia
                    </button>
                  </div>
                )}
                {x.intencion === "secuencia" && !x.revision && !sinPermiso && (
                  <div className={m.iaFila}>
                    <button type="button" className={m.iaAplicar} disabled={!puedePedir} onClick={() => void revisarDesdeChat(x.pregunta, false)} title="Pide la revisión de la secuencia con propuestas que se aplican en el Gantt">
                      ✦ Revisar la secuencia con esta petición
                    </button>
                  </div>
                )}
                <span className={m.chatCosto}>{x.revision ? "Revisión de la secuencia" : "Solo lee la programación"} · {fmtCop(x.costo)}</span>
              </li>
            ),
          )}
        </ul>
      )}
      {pensando && (
        <div className={m.iaEsperando} aria-busy="true" aria-label="El asistente está respondiendo">
          <div />
          <span>{leyendo ? `Modelo 3D: ${leyendo}` : "El asistente está leyendo la programación…"}</span>
        </div>
      )}
      {!pensando && leyendo && <div className={m.chatCosto}>Modelo 3D: {leyendo}</div>}
      {elegirModelos && api.carpeta && visor && (
        <ElegirModelos
          api={{ carpeta: api.carpeta }}
          cargados={new Set()}
          onElegir={(l: ModeloElegido[]) => {
            setElegirModelos(false);
            if (l.length) void visor.toggleModel(l.map((x) => x.id), true, true).catch(() => undefined);
          }}
          onClose={() => setElegirModelos(false)}
        />
      )}
      {errorChat && (
        <div className={m.error} role="alert">
          {errorChat}
        </div>
      )}
      <div ref={finRef} />
      {pantalla && (() => {
        const l = leeAhora(pantalla);
        return (
          <div className={m.leeAhora} aria-label="Lo que lee el asistente">
            <div>
              Lee ahora: <b>{l.actividad}</b>
            </div>
            <div>{l.modelo}</div>
          </div>
        );
      })()}
      {puedeChat && (
        <>
          <div className={m.chipsIa} aria-label="Preguntas rápidas">
            <button type="button" disabled={pensando || !pantalla?.actividad} onClick={() => void preguntar(`¿Qué partidas del presupuesto y cuántas cuadrillas corresponden a ${pantalla?.actividad ? `${pantalla.actividad.numero} ${pantalla.actividad.nombre}` : "la actividad elegida"}?`)} title={pantalla?.actividad ? "Pregunta qué partidas con % libre van en esta actividad y cuántas cuadrillas" : "Elija una actividad en la tabla"}>
              Sugerir partidas y cuadrillas
            </button>
            <button type="button" disabled={pensando || !pantalla?.actividad} onClick={() => void preguntar(`Calcula la duración y las cuadrillas de ${pantalla?.actividad ? `${pantalla.actividad.numero} ${pantalla.actividad.nombre}` : "la actividad elegida"} con el metrado del modelo 3D.`)} title={pantalla?.actividad ? "Duración en días hábiles con el metrado, el rendimiento del análisis y el calendario" : "Elija una actividad en la tabla"}>
              Calcular duración según 3D
            </button>
            <button
              type="button"
              disabled={pensando}
              onClick={() => {
                setInstruccion("Ilumina ");
                campoRef.current?.focus();
                // Read the model's levels, classes and types meanwhile, so the AI gets their real names.
                if (visor && !leyendo) void leerEstructura().catch(() => undefined);
              }}
              title="Escriba qué elementos: piso, clase y tipo, p. ej. «ilumina las columnas del piso 2»"
            >
              Iluminar elementos en 3D
            </button>
            <button type="button" disabled={!puedePedir} hidden={sinPermiso} onClick={() => void revisarDesdeChat("Revisa la ruta crítica, los atrasos y las dependencias.", true)} title="Revisión de la secuencia con propuestas que se aplican en el Gantt">
              Revisar ruta crítica
            </button>
          </div>
          <form
            className={m.iaPedir}
            onSubmit={(e) => {
              e.preventDefault();
              void preguntar(instruccion);
            }}
          >
            <input
              ref={campoRef}
              value={instruccion}
              maxLength={MAX_PREGUNTA_CHAT}
              onChange={(e) => setInstruccion(e.target.value)}
              placeholder="Escriba, p. ej. «¿qué partidas van en esta actividad?»"
              aria-label="Pregunta para el asistente"
              disabled={pensando}
            />
            <button type="submit" className={m.iaEnviar} disabled={pensando || !instruccion.trim() || !pantalla} title="Preguntar al asistente" aria-label="Enviar">
              ➤
            </button>
          </form>
        </>
      )}
    </div>
  );
}
