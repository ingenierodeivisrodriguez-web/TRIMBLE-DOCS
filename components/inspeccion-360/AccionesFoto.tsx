"use client";

// Actions pinned on a 360° photo (Fase 1, owner's OK of 03-12-2026): the «📍 Nueva acción» button at
// the bottom right of the photo, a small pin that follows the pointer until a click on the photo
// places it, a floating form (title, description, type, due date, addressee, trade, priority, state)
// and the pins of the point's actions on the photo (fainter when marked on another date). It works
// through a «fuente»: the panel calls the server; the full screen tab asks the panel.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  COLOR_PRIORIDAD,
  type DatosAccion,
  ESTADOS_ACCION,
  estaVencida,
  NOMBRE_ESTADO_ACCION,
  NOMBRE_OFICIO,
  NOMBRE_PRIORIDAD,
  NOMBRE_TIPO,
  OFICIOS,
  PRIORIDADES,
  TIPOS_ACCION,
  type CambiosAccion,
  type NuevaAccion,
} from "../../lib/inspeccion-360/acciones";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import type { AccionVista } from "../../lib/inspeccion-360/service";
import { acceptButton, baseInput, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";
import { htmlPin, type MarcaAccion } from "./Visor360";

/** Where the actions come from and go to. */
export interface FuenteAcciones {
  listar(): Promise<AccionVista[]>;
  crear(datos: NuevaAccion): Promise<AccionVista>;
  editar(id: string, cambios: CambiosAccion): Promise<AccionVista>;
  anular(id: string, version: number, motivo: string): Promise<AccionVista>;
  /** The pin moved to another spot of the photo (the floor map's spot follows). */
  mover(id: string, version: number, p: { yaw: number; pitch: number }): Promise<AccionVista>;
  miembros(): Promise<{ id: string; nombre: string }[]>;
}

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const dma = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");

const VACIA: DatosAccion = { titulo: "", descripcion: "", tipo: "observacion", vence: null, destinatarioId: null, destinatarioNombre: "", oficio: "otro", prioridad: "media", estado: "abierta" };

/** The pin's colour: by priority, grey once closed. */
const colorDe = (a: AccionVista) => (a.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[a.prioridad]);

/**
 * The actions of the photo open: what Visor360 needs (pins, the click that places a new one, the
 * pin under the pointer, the button and the form drawn over it).
 */
export function useAccionesFoto({
  fuente,
  capturaId,
  puedeCrear,
  version = 0,
  abrirAccion,
}: {
  fuente: FuenteAcciones | null;
  capturaId: string | null;
  puedeCrear: boolean;
  version?: number | string;
  /** An action to open as soon as it is in the list (arriving from the list of actions). */
  abrirAccion?: string | null;
}) {
  const [lista, setLista] = useState<AccionVista[]>([]);
  const [ubicando, setUbicando] = useState(false);
  // An action whose pin is being moved: the next click on the photo is its new spot.
  const [moviendo, setMoviendo] = useState<AccionVista | null>(null);
  const [abierta, setAbierta] = useState<{ nueva: { yaw: number; pitch: number; capturaId?: string } } | { id: string } | null>(null);
  const [error, setError] = useState("");

  const recargar = useCallback(async () => {
    if (!fuente) return;
    try {
      setLista(await fuente.listar());
      setError("");
    } catch (err) {
      setError(message(err));
    }
  }, [fuente]);
  useEffect(() => {
    recargar();
  }, [recargar, version]);

  // Arriving from the list of actions: its form opens once the photo's actions are read.
  const [abiertaDesdeLista, setAbiertaDesdeLista] = useState<string | null>(null);
  useEffect(() => {
    if (!abrirAccion || abiertaDesdeLista === abrirAccion || !lista.some((a) => a.id === abrirAccion)) return;
    setAbiertaDesdeLista(abrirAccion);
    setAbierta({ id: abrirAccion });
  }, [abrirAccion, abiertaDesdeLista, lista]);

  // Esc cancels placing or moving a pin.
  useEffect(() => {
    if (!ubicando && !moviendo) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setUbicando(false);
      setMoviendo(null);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [ubicando, moviendo]);

  const hoy = hoyBogota();
  /** The pins as seen on a photo (fainter when marked on another date). */
  const marcasPara = useCallback(
    (foto: string | null): MarcaAccion[] =>
      lista
        .filter((a) => !a.anulada)
        .map((a) => ({
          id: a.id,
          yaw: a.yaw,
          pitch: a.pitch,
          color: colorDe(a),
          tenue: a.capturaId !== foto,
          detalle: `${a.titulo} · ${NOMBRE_ESTADO_ACCION[a.estado]}${a.vence ? ` · vence ${dma(a.vence)}${estaVencida(a, hoy) ? " (vencida)" : ""}` : ""}${a.capturaId !== foto ? " · marcada en otra fecha" : ""}`,
        })),
    [lista, hoy],
  );
  const marcas = useMemo(() => marcasPara(capturaId), [marcasPara, capturaId]);
  // The spot of the new action stays pinned while its form is open.
  const nuevaAbierta = abierta && "nueva" in abierta ? abierta.nueva : null;
  const marcasConNueva = useMemo<MarcaAccion[]>(
    () => (nuevaAbierta ? [...marcas, { id: "__nueva", yaw: nuevaAbierta.yaw, pitch: nuevaAbierta.pitch, color: "#E65100", tenue: false, detalle: "Nueva acción (sin guardar)" }] : marcas),
    [marcas, nuevaAbierta],
  );
  const conNueva = useCallback(
    (l: MarcaAccion[]) => (nuevaAbierta ? [...l, { id: "__nueva", yaw: nuevaAbierta.yaw, pitch: nuevaAbierta.pitch, color: "#E65100", tenue: false, detalle: "Nueva acción (sin guardar)" }] : l),
    [nuevaAbierta],
  );

  const actual = abierta && "id" in abierta ? lista.find((a) => a.id === abierta.id) ?? null : null;

  const capa = (
    <>
      {moviendo && (
        <button
          type="button"
          onClick={() => setMoviendo(null)}
          title="Cancelar (Esc)"
          style={{ position: "absolute", right: 10, bottom: 90, zIndex: 41, padding: "5px 10px", borderRadius: 18, border: "2px solid #fff", background: "#E65100", color: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer", boxShadow: "0 2px 8px rgba(0,0,0,.45)", fontFamily: "inherit" }}
        >
          ✥ Clic en el nuevo sitio de «{moviendo.titulo.slice(0, 40)}» · Esc cancela
        </button>
      )}
      {puedeCrear && fuente && capturaId && (
        <button
          type="button"
          onClick={() => {
            setAbierta(null);
            setUbicando((u) => !u);
          }}
          title={ubicando ? "Cancelar (Esc)" : "Marcar una acción en un sitio de la foto"}
          style={{
            position: "absolute",
            right: 10,
            bottom: 52,
            zIndex: 40,
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "5px 10px 5px 6px",
            borderRadius: 18,
            border: "2px solid #fff",
            background: ubicando ? "#E65100" : "rgba(38,50,56,.85)",
            color: "#fff",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 2px 8px rgba(0,0,0,.45)",
            fontFamily: "inherit",
          }}
        >
          <span aria-hidden dangerouslySetInnerHTML={{ __html: htmlPin(ubicando ? "#fff" : "#E65100").replace('width="30" height="40"', 'width="16" height="21"') }} />
          {ubicando ? "Clic en la foto · Esc cancela" : "Nueva acción"}
        </button>
      )}
      {error && !abierta && (
        <div style={{ position: "absolute", left: 10, bottom: 52, zIndex: 40, background: "rgba(179,38,30,.92)", color: "#fff", fontSize: 12, padding: "4px 8px", borderRadius: 4, maxWidth: "60%" }}>{error}</div>
      )}
      {abierta && fuente && (
        <FormAccion
          key={"id" in abierta ? abierta.id : `n${abierta.nueva.yaw}`}
          fuente={fuente}
          accion={actual}
          nueva={"nueva" in abierta ? abierta.nueva : null}
          capturaId={"nueva" in abierta ? (abierta.nueva.capturaId ?? capturaId) : capturaId}
          alCerrar={() => setAbierta(null)}
          alGuardar={(a) => {
            setLista((l) => (l.some((x) => x.id === a.id) ? l.map((x) => (x.id === a.id ? a : x)) : [...l, a]));
            setAbierta(null);
          }}
          alConflicto={recargar}
          alMover={(a) => {
            setAbierta(null);
            setUbicando(false);
            setError("");
            setMoviendo(a);
          }}
        />
      )}
    </>
  );

  return {
    marcas: marcasConNueva,
    /** The pins on a given photo (the comparison draws both of its photos). */
    marcasEn: (foto: string | null) => conNueva(marcasPara(foto)),
    pinCursor: ubicando || !!moviendo,
    /** The click on the photo that places the new action, or the new spot of the one being moved. */
    alClicFoto: moviendo
      ? (p: { yaw: number; pitch: number }) => {
          const a = moviendo;
          setMoviendo(null);
          if (!fuente) return;
          fuente.mover(a.id, a.version, p).then(
            (nueva) => setLista((l) => l.map((x) => (x.id === nueva.id ? nueva : x))),
            (err) => {
              setError(message(err));
              if ((err as { code?: string }).code === "version-conflict") recargar();
            },
          );
        }
      : ubicando
      ? (p: { yaw: number; pitch: number }, foto?: string) => {
          setUbicando(false);
          setAbierta({ nueva: { yaw: p.yaw, pitch: p.pitch, capturaId: foto } });
        }
      : undefined,
    /** Starts placing a new action: the next click on the photo is its spot (the «Acciones» tab's button). */
    ubicar: () => {
      setAbierta(null);
      setMoviendo(null);
      setUbicando(true);
    },
    alElegirAccion: (id: string) => {
      if (id === "__nueva" || moviendo) return;
      setUbicando(false);
      setAbierta({ id });
    },
    capa,
    lista,
    recargar,
  };
}

function FormAccion({
  fuente,
  accion,
  nueva,
  capturaId,
  alCerrar,
  alGuardar,
  alConflicto,
  alMover,
}: {
  fuente: FuenteAcciones;
  alMover?: (a: AccionVista) => void;
  accion: AccionVista | null;
  nueva: { yaw: number; pitch: number } | null;
  capturaId: string | null;
  alCerrar: () => void;
  alGuardar: (a: AccionVista) => void;
  alConflicto: () => void;
}) {
  const [d, setD] = useState<DatosAccion>(() => (accion ? { titulo: accion.titulo, descripcion: accion.descripcion, tipo: accion.tipo, vence: accion.vence, destinatarioId: accion.destinatarioId, destinatarioNombre: accion.destinatarioNombre, oficio: accion.oficio, prioridad: accion.prioridad, estado: accion.estado } : VACIA));
  const [miembros, setMiembros] = useState<{ id: string; nombre: string }[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const permiso = accion ? accion.permiso : "todo";
  const todo = permiso === "todo";
  const soloEstado = permiso === "estado";

  useEffect(() => {
    if (!todo) return;
    fuente.miembros().then(setMiembros, () => setMiembros([]));
  }, [fuente, todo]);

  const cambia = <K extends keyof DatosAccion>(k: K, v: DatosAccion[K]) => setD((x) => ({ ...x, [k]: v }));

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      if (accion) alGuardar(await fuente.editar(accion.id, soloEstado ? { version: accion.version, estado: d.estado } : { ...d, version: accion.version }));
      else if (nueva && capturaId) alGuardar(await fuente.crear({ ...d, capturaId, yaw: nueva.yaw, pitch: nueva.pitch }));
    } catch (err) {
      setError(message(err));
      if ((err as { code?: string }).code === "version-conflict") alConflicto();
    } finally {
      setGuardando(false);
    }
  }

  async function anular() {
    if (!accion) return;
    setGuardando(true);
    setError("");
    try {
      alGuardar(await fuente.anular(accion.id, accion.version, motivo));
    } catch (err) {
      setError(message(err));
    } finally {
      setGuardando(false);
    }
  }

  const fila: React.CSSProperties = { display: "flex", gap: 6, marginTop: 6 };
  const et = { ...labelStyle, fontSize: 11.5, marginBottom: 2 };
  const entrada: React.CSSProperties = { ...baseInput, width: "100%", fontSize: 12.5 };
  const sel = <T extends string>(k: keyof DatosAccion, lista: readonly T[], nombres: Record<T, string>, deshabilitado: boolean) => (
    <select value={String(d[k] ?? "")} onChange={(e) => cambia(k, e.target.value as never)} disabled={deshabilitado || guardando} style={entrada}>
      {lista.map((v) => <option key={v} value={v}>{nombres[v]}</option>)}
    </select>
  );

  return (
    <div
      role="dialog"
      aria-label={accion ? "Acción" : "Nueva acción"}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ position: "fixed", right: 12, top: 12, width: 330, maxWidth: "calc(100vw - 24px)", maxHeight: "calc(100vh - 24px)", overflow: "auto", zIndex: 1200, background: "#fff", borderRadius: 8, boxShadow: "0 6px 24px rgba(0,0,0,.45)", padding: 12, fontSize: 13, fontFamily: "system-ui, sans-serif", color: "#263238" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <span aria-hidden dangerouslySetInnerHTML={{ __html: htmlPin(accion ? colorDe({ ...accion, ...d } as AccionVista) : COLOR_PRIORIDAD[d.prioridad]).replace('width="30" height="40"', 'width="18" height="24"') }} />
        <b style={{ flex: 1, fontSize: 14 }}>{accion ? (accion.anulada ? "Acción anulada" : "Acción") : "Nueva acción"}</b>
        <button style={{ ...linkButton, fontSize: 16, padding: "0 6px" }} onClick={alCerrar} title="Cerrar" aria-label="Cerrar">×</button>
      </div>
      {accion && (
        <p style={{ fontSize: 11, color: "#5f6368", margin: "4px 0 0" }}>
          Creada por {accion.creadoPorNombre || accion.creadoPor} el {fmtFechaHora(accion.creado)}
          {accion.version > 1 ? ` · último cambio de ${accion.actualizadoPorNombre || "—"} el ${fmtFechaHora(accion.actualizado)}` : ""}
          {accion.capturaId !== capturaId ? " · marcada en otra fecha del punto" : ""}
        </p>
      )}
      {accion?.anulada && <Notice kind="warning" style={{ marginTop: 6 }}>Anulada: {accion.motivo}</Notice>}
      {soloEstado && <Notice kind="info" style={{ marginTop: 6 }}>Usted es el destinatario: puede cambiar el estado.</Notice>}

      <div style={{ marginTop: 6 }}>
        <label style={et}>Título</label>
        <input value={d.titulo} onChange={(e) => cambia("titulo", e.target.value)} disabled={!todo || guardando} maxLength={200} placeholder="Fisura en el muro bajo la ventana" style={entrada} autoFocus={!accion} />
      </div>
      <div style={{ marginTop: 6 }}>
        <label style={et}>Descripción</label>
        <textarea value={d.descripcion} onChange={(e) => cambia("descripcion", e.target.value)} disabled={!todo || guardando} maxLength={2000} rows={3} style={{ ...entrada, resize: "vertical", fontFamily: "inherit" }} />
      </div>
      <div style={fila}>
        <div style={{ flex: 1 }}>
          <label style={et}>Tipo</label>
          {sel("tipo", TIPOS_ACCION, NOMBRE_TIPO, !todo)}
        </div>
        <div style={{ flex: 1 }}>
          <label style={et}>Fecha de vencimiento</label>
          <input type="date" value={d.vence ?? ""} onChange={(e) => cambia("vence", e.target.value || null)} disabled={!todo || guardando} style={entrada} />
          {d.vence && <div style={{ fontSize: 10.5, color: "#5f6368" }}>{dma(d.vence)}</div>}
        </div>
      </div>
      <div style={{ marginTop: 6 }}>
        <label style={et}>Destinatario</label>
        {todo ? (
          <select
            value={d.destinatarioId ?? ""}
            onChange={(e) => {
              const m = miembros?.find((x) => x.id === e.target.value);
              setD((x) => ({ ...x, destinatarioId: m ? m.id : null, destinatarioNombre: m ? m.nombre : "" }));
            }}
            disabled={guardando}
            style={entrada}
          >
            <option value="">— Sin destinatario —</option>
            {d.destinatarioId && !miembros?.some((m) => m.id === d.destinatarioId) && <option value={d.destinatarioId}>{d.destinatarioNombre || d.destinatarioId}</option>}
            {(miembros ?? []).map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        ) : (
          <input value={d.destinatarioNombre || "—"} disabled style={entrada} />
        )}
        {todo && miembros === null && <div style={{ fontSize: 10.5, color: "#5f6368" }}>Cargando el equipo del proyecto…</div>}
      </div>
      <div style={fila}>
        <div style={{ flex: 1 }}>
          <label style={et}>Oficio</label>
          {sel("oficio", OFICIOS, NOMBRE_OFICIO, !todo)}
        </div>
        <div style={{ flex: 1 }}>
          <label style={et}>Prioridad</label>
          {sel("prioridad", PRIORIDADES, NOMBRE_PRIORIDAD, !todo)}
        </div>
      </div>
      <div style={{ marginTop: 6 }}>
        <label style={et}>Estado</label>
        {sel("estado", ESTADOS_ACCION, NOMBRE_ESTADO_ACCION, !(todo || soloEstado))}
      </div>
      {accion?.vence && estaVencida({ ...accion, ...d }, hoyBogota()) && <Notice kind="warning" style={{ marginTop: 6 }}>Vencida desde el {fmtFecha(`${accion.vence}T12:00:00-05:00`)}.</Notice>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}

      {anulando ? (
        <div style={{ marginTop: 8 }}>
          <label style={et}>Motivo para anular (la acción queda en el historial)</label>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Marcada en el sitio equivocado" style={entrada} />
          <div style={{ display: "flex", gap: 6, marginTop: 6, justifyContent: "flex-end" }}>
            <button style={boton} onClick={() => setAnulando(false)} disabled={guardando}>Volver</button>
            <button style={{ ...boton, borderColor: "#b3261e", color: "#b3261e" }} onClick={anular} disabled={guardando || motivo.trim().length < 3}>Anular acción</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 6, marginTop: 10, alignItems: "center" }}>
          {accion && todo && (
            <button style={{ ...boton, borderColor: "#b3261e", color: "#b3261e" }} onClick={() => setAnulando(true)} disabled={guardando}>Anular…</button>
          )}
          {accion && todo && alMover && (
            <button style={boton} onClick={() => alMover(accion)} disabled={guardando} title="Mover el pin a otro sitio de la foto (el mapa y el visor 3D lo siguen)">
              ✥ Mover pin
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button style={boton} onClick={alCerrar} disabled={guardando}>{todo || soloEstado ? "Cancelar" : "Cerrar"}</button>
          {(todo || soloEstado) && (
            <button
              style={{ ...acceptButton, padding: "6px 14px", fontSize: 13, ...(guardando || !d.titulo.trim() ? { opacity: 0.5, cursor: "not-allowed" } : {}) }}
              onClick={guardar}
              disabled={guardando || !d.titulo.trim()}
            >
              {guardando ? "Guardando…" : "Guardar"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
