"use client";

// The «Paquete EDT» pieces of the schedule screen: the budget impact card under the Gantt,
// the package summary in the side panel, and the package editor (percent split of partidas
// under the 100 % rule, a reason for every partida taken out, saved at once with its version).
import { useEffect, useMemo, useRef, useState } from "react";
import m from "./modus.module.css";
import { FechaCampo } from "./ProgramacionDialogs";
import { NumInput } from "./ui";
import { coincide, fmt } from "../../lib/presupuesto/format";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { elementosDePartidaEnActividad } from "../../lib/presupuesto/avance";
import { fechaCorta } from "../../lib/presupuesto/calendario";
import { disponible, historialDe, partidasQuitadas, repartoActividad, type FilaReparto, type PartidaReparto } from "../../lib/presupuesto/paquete";
import type { Actividad, ActividadAnulada, ElementoVinculado, EventoPaquete, FiltroUbicacion } from "../../lib/presupuesto/types";
import { Modal } from "./ui";

export type PartidaPaquete = PartidaReparto & { id: string; capitulo: string };

/** The model elements of some partidas, fetched once each (for the IFC counts). */
export function useElementosPartidas(api: Pick<PresupuestoApi, "elementosDe">, ids: readonly string[]): Map<string, ElementoVinculado[]> | null {
  const cache = useRef(new Map<string, ElementoVinculado[]>());
  const [version, setVersion] = useState(0);
  const clave = [...new Set(ids)].sort().join(",");
  useEffect(() => {
    const faltan = clave ? clave.split(",").filter((id) => !cache.current.has(id)) : [];
    if (!faltan.length) return;
    let vivo = true;
    api
      .elementosDe({ itemIds: faltan })
      .then((els) => {
        if (!vivo) return;
        for (const id of faltan) cache.current.set(id, []);
        for (const e of els) cache.current.get(e.itemId)?.push(e);
        setVersion((v) => v + 1);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [api, clave]);
  return useMemo(() => (version >= 0 && cache.current.size ? new Map(cache.current) : null), [version]);
}

/** IFC elements of a partida that are the activity's: in its place, or linked to it (`mios`); null: not read yet. */
export function ifcDe(els: Map<string, ElementoVinculado[]> | null, partida: string, ubicacion: FiltroUbicacion[] | undefined, mios: ReadonlySet<string> = new Set()): number | null {
  const l = els?.get(partida);
  if (!l) return null;
  return new Set(elementosDePartidaEnActividad(l, mios, ubicacion).map((e) => e.ifcGuid)).size;
}

const pctTxt = (n: number) => `${fmt(n, 2)} %`;

/** «Impacto en el presupuesto»: each partida's part in the package (live while editing). */
export function TablaImpacto({
  numero,
  filas,
  total,
  antes,
  quitadas,
  ifc,
}: {
  numero: string;
  filas: FilaReparto[];
  total: number;
  /** While editing: the saved % of each partida and the saved total. */
  antes?: { pct: Map<string, number>; total: number };
  quitadas?: { partida: string; pct: number; info: PartidaReparto | null }[];
  ifc: (partida: string) => number | null;
}) {
  const totalIfc = filas.reduce((s, f) => s + (ifc(f.partida) ?? 0), 0);
  return (
    <section className={m.impacto} aria-label={`Impacto en el presupuesto del paquete ${numero}`}>
      <div className={m.impactoCab}>
        <h3>Impacto en el presupuesto · paquete {numero}</h3>
        <span className={m.impactoSub}>{antes ? "Se recalcula mientras edita" : "Partidas repartidas por porcentaje bajo la regla del 100 %"}</span>
        <span className={`${m.impactoTotal} ${m.num}`}>
          {antes && Math.abs(antes.total - total) > 0.005 && <s>{fmt(antes.total)}</s>} <b>{fmt(total)}</b> COP
        </span>
      </div>
      {filas.length === 0 && !quitadas?.length ? (
        <div className={m.inspNota}>Este paquete no tiene partidas del presupuesto: es una actividad sin costo (un hito, un curado, un trámite).</div>
      ) : (
        <div className={m.impactoScroll}>
          <table className={`${m.impactoTabla} ${m.num}`}>
            <colgroup>
              <col className={m.cItem} />
              <col />
              <col className={m.cUnd} />
              <col className={m.cNum} />
              <col className={antes ? m.cPctAncho : m.cNum} />
              <col className={m.cNum} />
              <col className={m.cMonto} />
              <col className={m.cSaldo} />
              <col className={m.cIfc} />
            </colgroup>
            <thead>
              <tr>
                <th>Ítem</th>
                <th>Partida del presupuesto</th>
                <th>Und.</th>
                <th className={m.der}>Cant. total</th>
                <th className={m.der}>% paquete</th>
                <th className={m.der}>Cant. paq.</th>
                <th className={m.der}>Monto (COP)</th>
                <th className={m.der} title="Lo que queda libre de la partida para otros paquetes">
                  Saldo
                </th>
                <th className={m.der}>IFC</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const previo = antes?.pct.get(f.partida);
                const cambia = antes !== undefined && previo !== f.pct;
                const n = ifc(f.partida);
                return (
                  <tr key={f.partida} className={cambia ? m.impactoPend : undefined}>
                    <td>{f.info?.numero ?? "—"}</td>
                    <td title={f.otras.length ? `También en: ${f.otras.map((o) => `${o.nombre} ${pctTxt(o.pct)}`).join(" · ")}` : undefined}>
                      {f.info ? f.info.descripcion : <span className={m.error}>Ya no está en el presupuesto</span>}
                      {cambia && <span className={m.tagAmbar}>{previo === undefined ? "Nueva · sin aplicar" : "Sin aplicar"}</span>}
                    </td>
                    <td>{f.info?.unidad}</td>
                    <td className={m.der}>{fmt(f.info?.metrado ?? 0)}</td>
                    <td className={m.der}>
                      {cambia && previo !== undefined && <s>{fmt(previo, 2)}</s>} {cambia && previo !== undefined && "→ "}
                      <b>{pctTxt(f.pct)}</b>
                    </td>
                    <td className={m.der}>{fmt(f.cantidad)}</td>
                    <td className={m.der}>{fmt(f.monto)}</td>
                    <td className={`${m.der} ${f.saldo < -1e-6 ? m.error : Math.abs(f.saldo) < 1e-6 ? m.gris : ""}`}>{pctTxt(f.saldo)}</td>
                    <td className={m.der}>{n === null ? "…" : n ? <span className={m.chipIfc}>3D {n}</span> : <span className={m.gris}>—</span>}</td>
                  </tr>
                );
              })}
              {quitadas?.map((q) => (
                <tr key={q.partida} className={m.impactoQuitada}>
                  <td>{q.info?.numero ?? "—"}</td>
                  <td>
                    <s>{q.info?.descripcion ?? "Partida"}</s>
                    <span className={m.tagRojo}>Se quita · con motivo</span>
                  </td>
                  <td>{q.info?.unidad}</td>
                  <td className={m.der}>{fmt(q.info?.metrado ?? 0)}</td>
                  <td className={m.der}>
                    <s>{fmt(q.pct, 2)}</s> → 0 %
                  </td>
                  <td className={m.der}>—</td>
                  <td className={m.der}>—</td>
                  <td className={m.der}>—</td>
                  <td className={`${m.der} ${m.gris}`}>sale</td>
                </tr>
              ))}
              <tr className={m.impactoTotalFila}>
                <td />
                <td>Total asignado al paquete {numero}</td>
                <td />
                <td />
                <td />
                <td />
                <td className={m.der}>{fmt(total)}</td>
                <td />
                <td className={m.der}>{totalIfc || ""}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const COLORES_REPARTO = ["#0063a3", "#3d8ccc", "#7fb2d9", "#b7d6ec", "#004f82", "#5c9ccb"];

/** The package in the side panel: amount, 360° progress weighed by amount, dates and its split. */
export function ResumenPaquete({
  filas,
  total,
  avance360,
  duracion,
  inicio,
  fin,
  predecesoras,
  canEdit,
  onEditar,
  onAnular,
  bloqueoAnular,
}: {
  filas: FilaReparto[];
  total: number;
  /** % validated in the 360° photos (null: not measured). */
  avance360: number | null | undefined;
  duracion: number;
  inicio: string;
  fin: string;
  predecesoras: string;
  canEdit: boolean;
  onEditar: () => void;
  /** Annuls the package with this reason; returns an error text or null. */
  onAnular?: (motivo: string) => Promise<string | null>;
  /** Why it can't be annulled (it has validated progress), if so. */
  bloqueoAnular?: string;
}) {
  const conMonto = filas.filter((f) => f.monto > 0);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function anular() {
    if (!onAnular || !motivo.trim()) return;
    setEnviando(true);
    const e = await onAnular(motivo.trim());
    setEnviando(false);
    if (e) setError(e);
    else {
      setAnulando(false);
      setMotivo("");
      setError("");
    }
  }
  return (
    <div className={m.paqResumen}>
      <div className={`${m.paqDatos} ${m.num}`}>
        <div>
          <small>Presupuesto asignado</small>
          <b className={m.azul}>$ {fmt(total)}</b>
        </div>
        <div title="Lo validado en las fotos 360° de sus elementos; cada partida pesa por su monto en el paquete">
          <small>Avance 360° (por monto)</small>
          <b>{avance360 === null || avance360 === undefined ? "sin medir" : pctTxt(avance360)}</b>
        </div>
        <div>
          <small>Duración · días hábiles</small>
          <b>{fmt(duracion, Number.isInteger(duracion) ? 0 : 2)} d</b> · {fechaCorta(inicio)} → {fechaCorta(fin)}
        </div>
        <div>
          <small>Predecesoras</small>
          <b>{predecesoras || "ninguna"}</b>
        </div>
      </div>
      {conMonto.length > 0 && total > 0 && (
        <div className={m.paqReparto}>
          <span>
            <b>{filas.length} partida{filas.length === 1 ? "" : "s"}</b> repartida{filas.length === 1 ? "" : "s"} · los elementos IFC se heredan de ellas
          </span>
          <div className={m.paqBarra} aria-hidden="true">
            {conMonto.map((f, i) => (
              <i key={f.partida} style={{ width: `${(f.monto / total) * 100}%`, background: COLORES_REPARTO[i % COLORES_REPARTO.length] }} />
            ))}
          </div>
          <span className={m.gris}>{conMonto.map((f) => `${f.info?.numero} ${f.info?.descripcion} ${fmt((f.monto / total) * 100, 1)} %`).join(" · ")}</span>
        </div>
      )}
      {canEdit && !anulando && (
        <div className={m.paqAcciones}>
          <button type="button" className={m.primario} onClick={onEditar}>
            ✎ Editar paquete
          </button>
          {onAnular && (
            <button
              type="button"
              className={m.btn}
              disabled={!!bloqueoAnular}
              onClick={() => setAnulando(true)}
              title={bloqueoAnular ?? "Saca el paquete de la programación y libera sus porcentajes. No se borra: queda en «Anulados» con el motivo y se puede reactivar."}
            >
              Anular paquete…
            </button>
          )}
        </div>
      )}
      {canEdit && anulando && (
        <div className={m.paqAnular} role="group" aria-label="Anular el paquete">
          <b>Anular el paquete</b>
          <span className={m.gris}>Sale del Gantt y libera el % de sus partidas. No se borra: queda en «Anulados» con el motivo y se puede reactivar.</span>
          <textarea
            className={m.paqInputError}
            rows={2}
            maxLength={300}
            value={motivo}
            autoFocus
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Motivo de la anulación (obligatorio)"
            aria-label="Motivo de la anulación"
          />
          {error && <span className={m.paqError}>{error}</span>}
          <div className={m.paqAcciones}>
            <button type="button" className={m.peligro} disabled={!motivo.trim() || enviando} onClick={() => void anular()}>
              {enviando ? "Guardando…" : "Anular y guardar"}
            </button>
            <button type="button" className={m.btn} disabled={enviando} onClick={() => { setAnulando(false); setError(""); }}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const ACCION_TXT: Record<EventoPaquete["accion"], string> = {
  agrego: "Agregó",
  cambio: "Cambió",
  quito: "Quitó",
  datos: "Cambió datos",
  anulo: "Anuló el paquete",
  reactivo: "Reactivó el paquete",
};

/** A package's history, newest first: who changed what, when and why. */
export function HistorialPaquete({ actividad, partidas }: { actividad: Pick<Actividad, "historial" | "retiros">; partidas: ReadonlyMap<string, PartidaReparto> }) {
  const eventos = historialDe(actividad).slice().reverse();
  if (!eventos.length) return <div className={m.inspNota}>Este paquete todavía no tiene cambios anotados. Desde ahora queda aquí cada partida que se agregue, cambie o quite, con quién y cuándo.</div>;
  return (
    <ol className={m.paqHistorial} aria-label="Historial del paquete">
      {eventos.map((e, i) => {
        const p = e.partida ? partidas.get(e.partida) : undefined;
        const nombre = e.partida ? (p ? `${p.numero} ${p.descripcion}` : "una partida que ya no está en el presupuesto") : "";
        const pct =
          e.accion === "cambio" ? ` de ${pctTxt(e.antes ?? 0)} a ${pctTxt(e.despues ?? 0)}` : e.accion === "agrego" ? ` con ${pctTxt(e.despues ?? 0)}` : e.accion === "quito" ? ` (tenía ${pctTxt(e.antes ?? 0)})` : "";
        return (
          <li key={i} className={e.accion === "anulo" || e.accion === "quito" ? m.paqHistRojo : undefined}>
            <span className={`${m.gris} ${m.num}`}>
              {fechaCorta(e.fecha)} · {e.por || "—"}
            </span>
            <span>
              <b>{ACCION_TXT[e.accion]}</b> {nombre}
              {pct}
              {e.texto ? `: ${e.texto}` : ""}
            </span>
            {e.motivo && <span className={m.gris}>Motivo: {e.motivo}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** The annulled packages, with their reason, and «Reactivar» for whoever edits. */
export function AnuladosDialog({
  anuladas,
  partidas,
  canEdit,
  onReactivar,
  onClose,
}: {
  anuladas: readonly ActividadAnulada[];
  partidas: ReadonlyMap<string, PartidaReparto>;
  canEdit: boolean;
  /** Returns an error text or null. */
  onReactivar: (id: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const [error, setError] = useState<{ id: string; texto: string } | null>(null);
  const [enviando, setEnviando] = useState("");
  async function reactivar(id: string) {
    setEnviando(id);
    const e = await onReactivar(id);
    setEnviando("");
    setError(e ? { id, texto: e } : null);
  }
  return (
    <Modal title={`Paquetes anulados (${anuladas.length})`} onClose={onClose} width={640}>
      {!anuladas.length ? (
        <div className={m.inspNota}>No hay paquetes anulados.</div>
      ) : (
        <ul className={m.paqAnulados}>
          {anuladas.map((a) => (
            <li key={a.id}>
              <div>
                <b>{a.nombre}</b>
                <span className={`${m.gris} ${m.num}`}>
                  {" "}
                  · anulado el {fechaCorta(a.anulacion.fecha)} por {a.anulacion.por || "—"}
                </span>
              </div>
              <span>Motivo: {a.anulacion.motivo}</span>
              <span className={m.gris}>
                {a.asignaciones.map((x) => `${partidas.get(x.partida)?.numero ?? "?"} ${pctTxt(x.pct)}`).join(" · ") || "sin partidas"}
              </span>
              {error?.id === a.id && <span className={m.paqError}>{error.texto}</span>}
              {canEdit && (
                <div>
                  <button type="button" className={m.btn} disabled={!!enviando} onClick={() => void reactivar(a.id)}>
                    {enviando === a.id ? "Guardando…" : "↺ Reactivar"}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

export interface BorradorPaquete {
  actividad: Actividad;
  /** Reason for each partida taken out (by partida id). */
  motivos: Record<string, string>;
  /** The predecessors as typed (row numbers, like the Gantt column). */
  predecesoras: string;
}

/** The package editor (380 px panel): dates, predecessors and the percent split of partidas. */
export function EditorPaquete({
  original,
  borrador,
  setBorrador,
  actividades,
  partidas,
  ifc,
  fin,
  estimacion,
  errorPredecesoras,
  error,
  guardando,
  pendientesAntes,
  vistaPrevia,
  onAplicar,
  onCancelar,
}: {
  original: Actividad;
  borrador: BorradorPaquete;
  setBorrador: (c: (b: BorradorPaquete) => BorradorPaquete) => void;
  actividades: readonly Actividad[];
  partidas: ReadonlyMap<string, PartidaPaquete>;
  ifc: (partida: string) => number | null;
  /** End date with the draft (null: can't be computed). */
  fin: string | null;
  /** Duration estimated from metrado and rendimiento (when none is typed). */
  estimacion: number | null;
  errorPredecesoras: string;
  error: string;
  guardando: boolean;
  /** Other unsaved changes of the schedule that will be saved along. */
  pendientesAntes: boolean;
  vistaPrevia: React.ReactNode;
  onAplicar: () => void;
  onCancelar: () => void;
}) {
  const [buscar, setBuscar] = useState("");
  const a = borrador.actividad;
  const setA = (c: (x: Actividad) => Actividad) => setBorrador((b) => ({ ...b, actividad: c(b.actividad) }));
  const reparto = useMemo(() => repartoActividad(a, actividades, partidas), [a, actividades, partidas]);
  const quitadas = partidasQuitadas(original, a);
  const excede = reparto.filas.some((f) => f.saldo < -1e-6);
  const opciones = buscar.trim()
    ? [...partidas.values()]
        .filter((p) => !a.asignaciones.some((x) => x.partida === p.id) && coincide(`${p.numero} ${p.descripcion} ${p.capitulo}`, buscar))
        .slice(0, 8)
    : [];
  const marcar = (id: string) => {
    const libre = disponible(actividades, id, a.id);
    const antes = original.asignaciones.find((x) => x.partida === id)?.pct;
    setA((x) => ({ ...x, asignaciones: [...x.asignaciones, { partida: id, pct: antes ?? (libre > 0 ? libre : 0) }] }));
    setBorrador((b) => {
      const { [id]: _fuera, ...motivos } = b.motivos;
      return { ...b, motivos };
    });
  };
  const desmarcar = (id: string) => setA((x) => ({ ...x, asignaciones: x.asignaciones.filter((y) => y.partida !== id) }));
  const setPct = (id: string, pct: number) => setA((x) => ({ ...x, asignaciones: x.asignaciones.map((y) => (y.partida === id ? { ...y, pct: Math.round(Math.min(Math.max(pct, 0), 100) * 10000) / 10000 } : y)) }));
  const faltaMotivo = quitadas.some((q) => !(borrador.motivos[q.partida] ?? "").trim());
  const sinPct = a.asignaciones.some((x) => !(x.pct > 0));
  return (
    <>
      <div className={m.paqCampos}>
        <label className={m.paqCampoAncho}>
          <span>Nombre del paquete</span>
          <input className={m.paqInput} value={a.nombre} maxLength={300} onChange={(e) => setA((x) => ({ ...x, nombre: e.target.value }))} />
        </label>
        <label>
          <span>Duración (días hábiles)</span>
          <NumInput
            value={a.duracion ?? null}
            allowEmpty
            decimals={2}
            ariaLabel="Duración en días hábiles"
            onCommit={(v) =>
              setA((x) => {
                const { duracion: _d, ...resto } = x;
                return v === null || !(v > 0) ? resto : { ...resto, duracion: Math.min(v, 3650) };
              })
            }
            style={{ width: "100%" }}
          />
          {a.duracion === undefined && estimacion !== null && <small className={m.gris}>Estimada: {fmt(estimacion, 2)} d</small>}
        </label>
        <label title="No comenzar antes de esta fecha (vacía: empieza cuando lo permitan sus predecesoras)">
          <span>Inicio (no antes de)</span>
          <FechaCampo
            id={`paq-inicio-${a.id}`}
            value={a.inicio ?? null}
            allowEmpty
            width={112}
            placeholder="(libre)"
            onChange={(f) =>
              setA((x) => {
                const { inicio: _i, ...resto } = x;
                return f ? { ...resto, inicio: f } : resto;
              })
            }
          />
        </label>
        <label title="Calculado con el calendario del proyecto: salta domingos y festivos">
          <span>Fin · salta festivos</span>
          <span className={`${m.paqInput} ${m.paqCalc} ${m.num}`}>{fin ? fechaCorta(fin) : "—"}</span>
        </label>
        <label className={m.paqCampoAncho} title="Números de fila del Gantt, con tipo y desfase: por ejemplo «12» (fin-comienzo), «12CC+4», «12FF-2; 15»">
          <span>Predecesoras (fila, tipo y desfase)</span>
          <input
            className={`${m.paqInput} ${errorPredecesoras ? m.paqInputError : ""}`}
            value={borrador.predecesoras}
            placeholder="p. ej. 12CC+4; 15"
            onChange={(e) => setBorrador((b) => ({ ...b, predecesoras: e.target.value }))}
          />
          {errorPredecesoras && <small className={m.error}>{errorPredecesoras}</small>}
        </label>
      </div>

      <div className={m.paqSec}>
        <h4>Partidas</h4>
        <input type="search" className={m.paqBuscar} value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Agregar partida…" aria-label="Buscar partida para agregar al paquete" />
      </div>
      {opciones.length > 0 && (
        <div className={m.paqOpciones}>
          {opciones.map((p) => {
            const libre = disponible(actividades, p.id, a.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  marcar(p.id);
                  setBuscar("");
                }}
              >
                <b>{p.numero}</b> {p.descripcion} · {p.unidad} <span className={libre > 0 ? m.verde : m.gris}>{libre > 0 ? `libre ${pctTxt(libre)}` : "sin saldo"}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className={m.paqLista}>
        {reparto.filas.map((f) => {
          const n = ifc(f.partida);
          return (
            <div key={f.partida} className={`${m.paqPartida} ${f.saldo < -1e-6 ? m.paqExcede : ""}`}>
              <input type="checkbox" checked onChange={() => desmarcar(f.partida)} aria-label={`Quitar ${f.info?.descripcion ?? "la partida"} del paquete`} />
              <span className={m.paqNom} title={f.info ? `${f.info.numero} ${f.info.descripcion} · ${f.info.unidad}` : undefined}>
                <span className={m.gris}>{f.info?.numero ?? "—"}</span> {f.info ? `${f.info.descripcion} · ${f.info.unidad}` : "Ya no está en el presupuesto"}
              </span>
              <span className={m.paqPct}>
                <NumInput value={f.pct} decimals={2} ariaLabel={`% de ${f.info?.descripcion ?? "la partida"} en el paquete`} onCommit={(v) => v !== null && setPct(f.partida, v)} style={{ width: "100%", textAlign: "right" }} />
                <small>%</small>
              </span>
              <span className={`${m.paqDisp} ${m.num}`}>
                Disp: {pctTxt(Math.max(f.saldo, 0))} · $ {fmt(f.monto)} · {n === null ? "…" : n} IFC
                {f.saldo < -1e-6 && <b className={m.error}> · pasa de 100 % por {fmt(-f.saldo, 2)} %</b>}
              </span>
            </div>
          );
        })}
        {quitadas.map((q) => {
          const info = partidas.get(q.partida);
          return (
            <div key={q.partida} className={`${m.paqPartida} ${m.paqQuitada}`}>
              <input type="checkbox" checked={false} onChange={() => marcar(q.partida)} aria-label={`Volver a poner ${info?.descripcion ?? "la partida"} en el paquete`} />
              <span className={m.paqNom}>
                <span className={m.gris}>{info?.numero ?? "—"}</span> <s>{info ? `${info.descripcion} · ${info.unidad}` : "Partida"}</s>
              </span>
              <span className={m.paqPct}>
                <b>0</b>
                <small>%</small>
              </span>
              <span className={`${m.paqDisp} ${m.num}`}>
                Tenía {pctTxt(q.pct)} · se libera $ {fmt(info ? (info.parcial * q.pct) / 100 : 0)}
              </span>
              <label className={m.paqMotivo}>
                <input
                  className={m.paqInputError}
                  value={borrador.motivos[q.partida] ?? ""}
                  maxLength={300}
                  placeholder="p. ej. Se pasa al paquete 1.6"
                  onChange={(e) => setBorrador((b) => ({ ...b, motivos: { ...b.motivos, [q.partida]: e.target.value } }))}
                  aria-label={`Motivo para quitar ${info?.descripcion ?? "la partida"}`}
                />
                <span>Motivo para quitarla · obligatorio, queda en el historial</span>
              </label>
            </div>
          );
        })}
        {reparto.filas.length === 0 && quitadas.length === 0 && <div className={m.inspNota}>Sin partidas: agregue las que hace este paquete con «Agregar partida…».</div>}
      </div>

      {vistaPrevia}

      <div className={`${m.paqRegla} ${excede ? m.paqReglaMal : ""} ${m.num}`}>
        <span className={m.paqReglaIcono}>{excede ? "!" : "✓"}</span>
        <span>{excede ? "Regla del 100 %: alguna partida pasa de 100 %" : "Regla del 100 % cumplida"}</span>
        <span className={m.paqReglaTotal}>
          Asignado <b>$ {fmt(reparto.total)}</b>
        </span>
      </div>
      {error && <div className={m.error}>{error}</div>}
      <div className={m.paqPie}>
        <button type="button" className={m.primario} onClick={onAplicar} disabled={guardando || excede || faltaMotivo || sinPct || !a.nombre.trim() || Boolean(errorPredecesoras)}>
          {guardando ? "Guardando…" : "✓ Aplicar y sincronizar"}
        </button>
        <button type="button" className={m.btn} onClick={onCancelar} disabled={guardando}>
          Cancelar
        </button>
        <span className={m.paqNota} title="Si otra persona guardó la programación mientras tanto, se avisa y no se sobrescribe">
          {pendientesAntes ? "Guarda también los cambios pendientes de la programación" : `Guarda al aplicar`}
        </span>
      </div>
    </>
  );
}
