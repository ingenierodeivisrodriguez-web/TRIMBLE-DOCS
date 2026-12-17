"use client";

import { useEffect, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fecha, fmt } from "../../lib/presupuesto/format";
import type { RegistroHistorial } from "../../lib/presupuesto/historial";
import { pendienteDe, reemplaza } from "../../lib/presupuesto/ia/especificacionPanel";
import type { BorradorIA, EstadoIAResponse, PartidaEdtIA } from "../../lib/presupuesto/ia/tipos";
import type { MetradoModelo } from "../../lib/presupuesto/calc";
import type { Edt } from "../../lib/presupuesto/types";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import PanelPropiedades from "./PanelPropiedades";
import m from "./modus.module.css";
import { message } from "./ui";

/** "Modelo BIM" tab: where the quantity comes from and the way to the 3D viewer. */
export function PestanaBim({
  elementos,
  metradoModelo,
  metrado,
  unidad,
  mideCon,
  delModelo,
  manual,
  onUsarModelo,
  onVer3D,
  onMemoria,
  canal,
}: {
  elementos: number;
  metradoModelo: MetradoModelo | null;
  /** The property the partida is measured with ("Volumen (m³)"), or null when it has none. */
  mideCon?: string | null;
  /** What its elements add up to in the model, even while the quantity is typed. */
  delModelo?: MetradoModelo | null;
  /** The quantity is typed by hand. */
  manual?: boolean;
  /** Switches the partida to the model's quantity (editors only). */
  onUsarModelo?: () => void;
  metrado: number | null;
  unidad: string;
  /** Opens Trimble Connect's viewer with the elements selected (only inside Trimble Connect). */
  onVer3D?: () => void;
  /** Opens the partida's memoria de cantidades under its row in the table. */
  onMemoria?: () => void;
  /** The panel's viewer, for the «Propiedades» card. */
  canal?: CanalVisor;
}) {
  const [verPropiedades, setVerPropiedades] = useState(false);
  return (
    <>
      <div className={m.inspBloque}>
        <h4>Metrado</h4>
        {metradoModelo ? (
          <p>
            Sale del modelo: <b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>, suma de {metradoModelo.elementos} elemento
            {metradoModelo.elementos === 1 ? "" : "s"} ({metradoModelo.campoLabel}).
          </p>
        ) : elementos > 0 && manual && delModelo ? (
          <>
            <p>
              Se escribe a mano (<b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>). Sus {delModelo.elementos} elemento{delModelo.elementos === 1 ? "" : "s"} del modelo suman{" "}
              <b className={m.num}>{fmt(delModelo.valor)}</b> ({delModelo.campoLabel}).
            </p>
            {onUsarModelo && (
              <button type="button" className={m.btn} onClick={onUsarModelo}>
                Usar el metrado del modelo
              </button>
            )}
          </>
        ) : elementos > 0 && !mideCon ? (
          <p>
            Se escribe a mano (<b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>). Sus {elementos} elemento{elementos === 1 ? "" : "s"} del modelo están vinculado
            {elementos === 1 ? "" : "s"} pero <b>sin cantidad</b>: la partida todavía no dice con qué se mide. Pulse «⚖ Medir con…» en el visor de arriba y elija la propiedad (por
            ejemplo, volumen para M3); el metrado saldrá de ellos.
          </p>
        ) : elementos > 0 ? (
          <p>
            Se escribe a mano (<b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>). Sus {elementos} elemento{elementos === 1 ? "" : "s"} se miden con «{mideCon}» pero
            todavía no tienen cantidad: pulse «⚖ Medir con…» en el visor de arriba para leerla del modelo.
          </p>
        ) : (
          <p>No tiene elementos del modelo vinculados. Selecciónelos en el visor de arriba y pulse «Vincular».</p>
        )}
      </div>
      {(elementos > 0 || canal) && (
        <div className={m.inspBotones}>
          {elementos > 0 && onMemoria && (
            <button type="button" className={m.btn} onClick={onMemoria} title="Cada elemento con su cantidad, debajo de la partida en la tabla">
              Memoria de cantidades
            </button>
          )}
          {elementos > 0 && onVer3D && (
            <button type="button" className={m.btn} onClick={onVer3D} title="Abre el visor completo de Trimble Connect con estos elementos seleccionados">
              Abrir en el visor de Trimble
            </button>
          )}
          {canal && (
            <button
              type="button"
              className={verPropiedades ? m.btnActivo : m.btn}
              aria-pressed={verPropiedades}
              onClick={() => setVerPropiedades((v) => !v)}
              title="Todas las propiedades del elemento elegido en la memoria o en el visor (solo lectura)"
            >
              ☰ Propiedades
            </button>
          )}
        </div>
      )}
      {canal && verPropiedades && <PanelPropiedades canal={canal} />}
    </>
  );
}

const CONFIANZA: Record<string, string> = { alta: "Confianza alta", media: "Confianza media: revise lo que supuso", baja: "Confianza baja: revísela con cuidado" };

/**
 * "Especificación IA" tab: the partida's work description and acceptance
 * criteria (EDT dictionary) and the AI's proposal for them. Nothing the AI
 * writes reaches the partida until a person accepts it.
 */
export function PestanaEspecificacion({
  api,
  projectId,
  partida,
  canEdit,
  onAplicar,
  onEditar,
  onAsistente,
}: {
  api: Pick<PresupuestoApi, "getEstadoIA" | "borradoresIA" | "generarEdtIA" | "decidirBorradoresIA">;
  projectId: string;
  /** The partida as it is sent to the AI (numbering, chapter and current texts). */
  partida: PartidaEdtIA & { edt?: Edt };
  canEdit: boolean;
  /** Puts the accepted texts in the partida (the budget still has to be saved). */
  onAplicar: (texto: { descripcion: string; criterios: string }) => void;
  onEditar?: () => void;
  onAsistente: () => void;
}) {
  const [estadoIA, setEstadoIA] = useState<EstadoIAResponse | null>(null);
  const [borrador, setBorrador] = useState<BorradorIA | null>(null);
  const [cargando, setCargando] = useState(true);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState({ descripcion: "", criterios: "" });
  const [ocupado, setOcupado] = useState("");
  const [nota, setNota] = useState<{ kind: "info" | "error"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setNota(null);
    setEditando(false);
    Promise.all([api.getEstadoIA().catch(() => null), api.borradoresIA().catch(() => [] as BorradorIA[])]).then(([e, lista]) => {
      if (!vivo) return;
      setEstadoIA(e);
      mostrar(pendienteDe(lista, partida.id));
      setCargando(false);
    });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, partida.id]);

  function mostrar(b: BorradorIA | null) {
    setBorrador(b);
    setEditando(false);
    if (b) setTexto({ descripcion: b.propuesta.descripcion, criterios: b.propuesta.criterios });
  }

  async function proponer() {
    setOcupado("La IA está redactando la especificación...");
    setNota(null);
    try {
      let contexto = "";
      try {
        contexto = localStorage.getItem(`presupuesto.ia.contexto.${projectId}`) ?? "";
      } catch {}
      const r = await api.generarEdtIA(contexto, [{ id: partida.id, item: partida.item, descripcion: partida.descripcion, unidad: partida.unidad, capitulo: partida.capitulo, omniclass: partida.omniclass, actual: partida.actual }]);
      const b = pendienteDe(r.borradores, partida.id);
      if (!b) return setNota({ kind: "error", texto: "La IA no devolvió una propuesta para esta partida. Inténtelo de nuevo." });
      mostrar(b);
      setNota({ kind: "info", texto: `Propuesta lista (costó COP ${fmt(r.costoCop)}). Revísela: nada se guarda sin su aprobación.` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado("");
    }
  }

  async function decidir(estado: "aceptado" | "rechazado") {
    if (!borrador) return;
    const final = { descripcion: texto.descripcion.trim(), criterios: texto.criterios.trim() };
    if (estado === "aceptado" && (!final.descripcion || !final.criterios)) return setNota({ kind: "error", texto: "La descripción y los criterios no pueden quedar vacíos." });
    setOcupado(estado === "aceptado" ? "Aplicando..." : "Descartando...");
    setNota(null);
    try {
      // The decision is recorded first: if it fails, nothing changes in the partida.
      await api.decidirBorradoresIA([{ id: borrador.id, estado, ...(estado === "aceptado" ? { final } : {}) }]);
      if (estado === "aceptado") onAplicar(final);
      mostrar(null);
      setNota({ kind: "info", texto: estado === "aceptado" ? "Especificación puesta en la partida. Guarde el presupuesto para conservarla." : "Propuesta descartada." });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado("");
    }
  }

  const edt = partida.edt;
  const vacio = !edt || (!edt.descripcion && !edt.criterios && !edt.responsable);
  const puedeIA = canEdit && !!estadoIA?.disponible && !!estadoIA?.puedeUsar;
  const cambia = borrador ? reemplaza(edt, texto) : { descripcion: false, criterios: false };

  return (
    <>
      {nota && (
        <div className={nota.kind === "error" ? m.error : m.visorNota} role={nota.kind === "error" ? "alert" : "status"} style={{ marginBottom: 10 }}>
          {nota.texto}
        </div>
      )}
      {borrador && (
        <section className={m.iaTarjeta} aria-label="Propuesta de la IA">
          <div className={m.iaCab}>
            <b>✦ Propuesta de la IA</b>
            <span className={m.iaConfianza} data-nivel={borrador.propuesta.confianza}>
              {CONFIANZA[borrador.propuesta.confianza]}
            </span>
          </div>
          {(["descripcion", "criterios"] as const).map((k) => (
            <div key={k} className={m.iaCampo}>
              <h4>{k === "descripcion" ? "Descripción del trabajo" : "Criterios de aceptación"}</h4>
              {editando ? (
                <textarea
                  className={m.iaTexto}
                  value={texto[k]}
                  rows={k === "descripcion" ? 3 : 4}
                  aria-label={k === "descripcion" ? "Descripción del trabajo propuesta" : "Criterios de aceptación propuestos"}
                  onChange={(e) => setTexto((t) => ({ ...t, [k]: e.target.value }))}
                />
              ) : (
                <p>{texto[k]}</p>
              )}
              {cambia[k] && (
                <p className={m.iaAntes}>
                  <b>Hoy dice:</b> {edt?.[k]}
                </p>
              )}
            </div>
          ))}
          {canEdit ? (
            <div className={m.inspBotones}>
              <button type="button" className={m.primario} disabled={!!ocupado} onClick={() => void decidir("aceptado")}>
                ✓ Aceptar y aplicar
              </button>
              <button type="button" className={m.btn} disabled={!!ocupado} onClick={() => void decidir("rechazado")}>
                ✕ Descartar
              </button>
              <button type="button" className={editando ? m.visorBtnActivo : m.btn} aria-pressed={editando} disabled={!!ocupado} onClick={() => setEditando((x) => !x)}>
                ✎ {editando ? "Terminar de editar" : "Editar criterios"}
              </button>
            </div>
          ) : (
            <p className={m.iaAntes}>Solo quien puede editar el presupuesto acepta o descarta las propuestas.</p>
          )}
        </section>
      )}
      {ocupado && <div className={m.visorEstado} style={{ marginBottom: 8 }}>{ocupado}</div>}

      {vacio ? (
        <div className={m.inspNota}>Esta partida todavía no tiene descripción del trabajo ni criterios de aceptación.</div>
      ) : (
        <>
          {borrador && <h4 className={m.iaActual}>Lo que tiene la partida hoy</h4>}
          {edt!.descripcion && (
            <div className={m.inspBloque}>
              <h4>Descripción del trabajo</h4>
              <p>{edt!.descripcion}</p>
            </div>
          )}
          {edt!.criterios && (
            <div className={m.inspBloque}>
              <h4>Criterios de aceptación</h4>
              <p>{edt!.criterios}</p>
            </div>
          )}
          {edt!.responsable && (
            <div className={m.inspBloque}>
              <h4>Responsable</h4>
              <p>{edt!.responsable}</p>
            </div>
          )}
        </>
      )}
      <div className={m.inspBotones}>
        {puedeIA && !borrador && (
          <button type="button" className={m.ia} disabled={!!ocupado || cargando} onClick={() => void proponer()} title="La IA redacta la descripción y los criterios según la NSR-10 y las NTC; usted decide si los acepta">
            ✦ {vacio ? "Proponer especificación" : "Proponer una versión mejorada"}
          </button>
        )}
        {onEditar && (
          <button type="button" className={m.btn} onClick={onEditar}>
            {canEdit ? "✎ Editar a mano" : "Ver la partida"}
          </button>
        )}
        <button type="button" className={m.enlace} onClick={onAsistente}>
          Más funciones del asistente
        </button>
      </div>
      {!cargando && canEdit && estadoIA && !puedeIA && (
        <p className={m.iaAntes} style={{ marginTop: 8 }}>
          {estadoIA.disponible ? "Su usuario no tiene habilitado el asistente IA." : "El asistente IA no está configurado en el servidor."}
        </p>
      )}
    </>
  );
}

const ACCIONES: Record<RegistroHistorial["accion"], string> = {
  creo: "Creó la partida",
  modifico: "Modificó",
  elimino: "Eliminó la partida",
  vinculo: "Vinculó elementos",
  desvinculo: "Desvinculó elementos",
  precio: "Cambió un precio",
};

/** A partida's change history (append-only): who changed what and when, newest first. */
export function PestanaHistorial({
  api,
  itemId,
  recarga,
  sinGuardar,
}: {
  api: Pick<PresupuestoApi, "historialPartida">;
  itemId: string;
  /** Changes after each save, so the list is read again. */
  recarga: number;
  /** The budget has unsaved changes: they aren't in the history yet. */
  sinGuardar: boolean;
}) {
  const [estado, setEstado] = useState<{ itemId: string; registros: RegistroHistorial[] } | { itemId: string; error: string } | null>(null);
  useEffect(() => {
    if (!api.historialPartida) return;
    let vivo = true;
    api
      .historialPartida(itemId)
      .then((registros) => vivo && setEstado({ itemId, registros }))
      .catch((err) => vivo && setEstado({ itemId, error: message(err) }));
    return () => {
      vivo = false;
    };
  }, [api, itemId, recarga]);

  const actual = estado?.itemId === itemId ? estado : null;
  return (
    <div className={m.histLista}>
      {sinGuardar && <p className={m.inspNota}>Los cambios sin guardar aparecen aquí cuando se guarda el presupuesto.</p>}
      {!actual ? (
        <p className={m.inspNota}>Cargando el historial…</p>
      ) : "error" in actual ? (
        <p className={m.error}>No se pudo leer el historial: {actual.error}</p>
      ) : actual.registros.length === 0 ? (
        <p className={m.inspNota}>Esta partida no tiene cambios registrados desde que existe el historial. Cada guardado que cambie su análisis, su metrado, su especificación, sus elementos del modelo o los precios de sus insumos quedará aquí.</p>
      ) : (
        <ol className={m.histItems}>
          {actual.registros.map((r) => (
            <li key={r.id} className={m.histItem} data-accion={r.accion}>
              <div className={m.histCab}>
                <strong>{ACCIONES[r.accion]}</strong>
                <span className={m.histFecha}>{fecha(r.creadoAt)}</span>
              </div>
              <div className={m.histQuien}>{r.creadoPor ?? "—"}{r.accion === "precio" ? ` · ${r.descripcion}` : ""}</div>
              <ul className={m.histDetalle}>
                {r.detalle.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
              {r.motivo && <div className={m.histMotivo}>Motivo: {r.motivo}</div>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
