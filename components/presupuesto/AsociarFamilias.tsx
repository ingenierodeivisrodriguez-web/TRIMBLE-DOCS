"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { cantidadesDelModelo, type AsociadoBim } from "../../lib/presupuesto/cantidadesBim";
import { cuantiaDe, esKg, familiasDelModelo, formulaCuantia, medirFamilia, type FamiliaModelo } from "../../lib/presupuesto/familiasBim";
import { fmt } from "../../lib/presupuesto/format";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { MAX_FAMILIAS_BIM_IA } from "../../lib/presupuesto/ia/familiasBim";
import { MAX_PARTIDAS_BIM_IA } from "../../lib/presupuesto/ia/partidasBim";
import type { EstadoCupo } from "../../lib/presupuesto/ia/tipos";
import { sugerirCampo } from "../../lib/presupuesto/medicion";
import { CONTEO, FORMULA, MAX_ELEMENTS_PER_REQUEST, type Medicion, type Memoria } from "../../lib/presupuesto/types";
import { conReintento } from "./AsistenteIAFases";
import m from "./modus.module.css";
import type { PartidaDelPresupuesto } from "./SecuenciaBim";
import { message, Notice, NumInput } from "./ui";
import { EVENTO_RESUMEN } from "./usePresupuesto";
import { conAsociados, type ModeloLeido } from "./VisorBim";

/** A partida proposed for a family, not linked yet. */
interface Propuesta {
  itemId: string;
  motivo: string;
  /** kg/m³ for steel; null otherwise (or not given yet). */
  cuantia: number | null;
  ia: boolean;
}

type Nuevo = AsociadoBim & { modelId?: string; memoria?: Memoria | null };

/**
 * The assistant's step 2: the model's elements by family, each one opened as
 * an accordion with the partidas it has and the ones proposed (by the AI or by
 * the person). Nothing is linked until «✓ Aceptar»; then its elements are saved
 * on that partida by IFCGUID, measured from the model.
 */
export default function AsociarFamilias({
  api,
  leido,
  onLeido,
  partidasPresupuesto,
  onIluminar,
  bloqueoIA,
  onCupo,
}: {
  api: PresupuestoApi;
  leido: ModeloLeido;
  onLeido: (m: ModeloLeido) => void;
  partidasPresupuesto: PartidaDelPresupuesto[];
  /** Lights these elements in violet in the viewer, with a label. */
  onIluminar: (x: { guids: string[]; etiqueta: string } | null) => void;
  bloqueoIA: string;
  onCupo: (c: EstadoCupo) => void;
}) {
  const [mediciones, setMediciones] = useState<Medicion[] | null>(null);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [propuestas, setPropuestas] = useState<Record<string, Propuesta[]>>({});
  /** The row whose ✎ is open: a proposal (its partida and ratio) or a linked steel partida (its ratio). */
  const [editando, setEditando] = useState<{ clave: string; itemId: string } | null>(null);
  const [agregar, setAgregar] = useState<{ clave: string; itemId: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);

  useEffect(() => {
    api.getResumen().then(
      (r) => setMediciones(r.mediciones),
      () => setMediciones([])
    );
  }, [api]);

  const familias = useMemo(() => familiasDelModelo(leido.elementos, leido.niveles, leido.nivelDe, leido.asociados), [leido]);
  const porId = useMemo(() => new Map(partidasPresupuesto.map((p) => [p.id, p])), [partidasPresupuesto]);
  const medicionDe = new Map((mediciones ?? []).map((x) => [x.itemId, x]));
  const nombre = (id: string) => (porId.get(id) ? `${porId.get(id)!.numero} ${porId.get(id)!.descripcion}` : id);

  const pendientes = Object.values(propuestas).reduce((s, l) => s + l.length, 0);
  const vinculadas = familias.reduce((s, f) => s + f.partidas.length, 0);
  const sinPartida = familias.filter((f) => !f.partidas.length && !propuestas[f.clave]?.length).length;
  const elementos = familias.reduce((s, f) => s + f.miembros.length, 0);

  function alternar(f: FamiliaModelo) {
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(f.clave)) n.delete(f.clave);
      else n.add(f.clave);
      return n;
    });
    iluminar(f);
  }

  function iluminar(f: FamiliaModelo) {
    setElegida(f.clave);
    onIluminar({ guids: f.miembros.map((x) => x.guid), etiqueta: `${f.nombre} · ${f.miembros.length} elemento${f.miembros.length === 1 ? "" : "s"} · ${f.niveles.join(", ")}` });
  }

  function quitarPropuesta(clave: string, itemId: string) {
    setPropuestas((p) => ({ ...p, [clave]: (p[clave] ?? []).filter((x) => x.itemId !== itemId) }));
  }

  function cambiarPropuesta(clave: string, itemId: string, cambio: Partial<Propuesta>) {
    setPropuestas((p) => ({ ...p, [clave]: (p[clave] ?? []).map((x) => (x.itemId === itemId ? { ...x, ...cambio } : x)) }));
  }

  async function pedirIA() {
    if (!api.proponerFamiliasBimIA) return;
    setOcupado(true);
    setNota(null);
    try {
      const enviadas = familias.slice(0, MAX_FAMILIAS_BIM_IA);
      const r = await conReintento(() =>
        api.proponerFamiliasBimIA!({
          familias: enviadas.map((f) => ({ clase: f.clase, familia: f.nombre, elementos: f.miembros.length, niveles: f.niveles, vinculadas: f.partidas.map((x) => x.itemId) })),
          partidas: partidasPresupuesto.slice(0, MAX_PARTIDAS_BIM_IA).map((p) => ({ id: p.id, numero: p.numero, descripcion: p.descripcion, unidad: p.unidad })),
        })
      );
      const nuevas: Record<string, Propuesta[]> = { ...propuestas };
      for (const x of r.propuestas) {
        const f = enviadas[x.familia];
        // Catalog and new partidas get their own rows in the next phase.
        if (!f || x.fuente !== "presupuesto" || !x.partida) continue;
        const lista = (nuevas[f.clave] ?? []).filter((y) => y.itemId !== x.partida);
        nuevas[f.clave] = [...lista, { itemId: x.partida, motivo: x.motivo, cuantia: x.cuantia, ia: true }];
      }
      setPropuestas(nuevas);
      setAbiertas((s) => new Set([...s, ...r.propuestas.map((x) => enviadas[x.familia]?.clave).filter((x): x is string => !!x)]));
      onCupo(r.cupo);
      setNota({ kind: "info", texto: `Propuesta lista por ${fmtCop(r.costoCop)}: ${r.propuestas.length} partida(s) para ${new Set(r.propuestas.map((x) => x.familia)).size} familia(s). Revise cada una y pulse «✓ Aceptar» en las que sirvan.` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  /** Saves the elements (and, when it has none yet, how the partida is measured). */
  async function guardar(itemId: string, fila: ReturnType<typeof cantidadesDelModelo>[number] | null, soloNuevos: Set<string> | null, medicion: boolean): Promise<Nuevo[]> {
    const modeloDe = new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, e.modelId]));
    if (fila && fila.campo && medicion) {
      const unidad = fila.campo === CONTEO ? "und" : fila.campo === FORMULA ? fila.unidad : fila.campos.find((c) => c.key === fila.campo)?.unit ?? "";
      await api.guardarMedicion({ itemId, campo: fila.campo, campoLabel: fila.campoLabel, unidad, formula: fila.formula });
    }
    const valores = (fila?.valores ?? []).filter((v) => !soloNuevos || soloNuevos.has(v.ifcGuid));
    const upsert = valores.map((v) => ({ ifcGuid: v.ifcGuid, modelId: v.modelId ?? modeloDe.get(v.ifcGuid) ?? "", cantidad: v.cantidad, memoria: v.memoria })).filter((v) => v.modelId);
    const hechos: Nuevo[] = [];
    for (let k = 0; k < upsert.length; k += MAX_ELEMENTS_PER_REQUEST) {
      const lote = upsert.slice(k, k + MAX_ELEMENTS_PER_REQUEST);
      await api.guardarElementos(itemId, lote, []);
      hechos.push(...lote.map((v) => ({ ...v, itemId })));
    }
    return hechos;
  }

  function terminar(hechos: Nuevo[]) {
    if (!hechos.length) return;
    onLeido(conAsociados(leido, hechos));
    window.dispatchEvent(new Event(EVENTO_RESUMEN));
    api.getResumen().then((r) => setMediciones(r.mediciones), () => undefined);
  }

  /** Links a family's elements (the ones still missing) to a partida. */
  async function aceptar(f: FamiliaModelo, itemId: string, cuantia: number | null) {
    const p = porId.get(itemId);
    if (!p || !mediciones) return;
    const guardada = medicionDe.get(itemId);
    if (esKg(p.unidad) && !guardada?.campo && !(cuantia && cuantia > 0)) {
      setEditando({ clave: f.clave, itemId });
      setNota({ kind: "warning", texto: `Escriba la cuantía (kg de acero por m³) de ${nombre(itemId)} con ✎ antes de aceptar.` });
      return;
    }
    setOcupado(true);
    setNota(null);
    let hechos: Nuevo[] = [];
    try {
      const ya = new Set(leido.asociados.filter((a) => a.itemId === itemId).map((a) => a.ifcGuid));
      const faltan = new Set(f.miembros.map((x) => x.guid).filter((g) => !ya.has(g)));
      const fila = medirFamilia(f.miembros, p, leido.asociados, leido.registros, leido.datasets, mediciones, cuantia);
      if (fila && fila.campo) {
        hechos = await guardar(itemId, fila, faltan, !guardada?.campo);
      } else {
        // Nothing measures them: linked without quantity (they count by number until measured).
        const sinMedir = { ...(fila ?? { campos: [], unidad: p.unidad, campoLabel: "", formula: null }), campo: null, valores: f.miembros.map((x) => ({ ifcGuid: x.guid, modelId: x.modelId, cantidad: null, memoria: null })) } as unknown as ReturnType<typeof cantidadesDelModelo>[number];
        hechos = await guardar(itemId, sinMedir, faltan, false);
      }
      quitarPropuesta(f.clave, itemId);
      setEditando(null);
      setNota({
        kind: "info",
        texto: `${hechos.length} elemento(s) de ${f.nombre} quedaron en ${nombre(itemId)}${fila?.campo ? ` (${fila.campoLabel})` : ", sin medir: no tienen un dato que sirva para su unidad"}.`,
      });
    } catch (err) {
      setNota({ kind: "error", texto: `${message(err)}${hechos.length ? ` (alcanzaron a guardarse ${hechos.length} elemento(s))` : ""}` });
    } finally {
      terminar(hechos);
      setOcupado(false);
    }
  }

  /** A new ratio for a steel partida already measured by volume × ratio: every element of it is measured again. */
  async function nuevaCuantia(itemId: string, cuantia: number) {
    const p = porId.get(itemId);
    if (!p || !mediciones) return;
    setOcupado(true);
    setNota(null);
    let hechos: Nuevo[] = [];
    try {
      const todos = leido.asociados.filter((a) => a.itemId === itemId);
      const base = cantidadesDelModelo(todos, leido.registros, leido.datasets, [p], mediciones)[0];
      const vol = base ? sugerirCampo("m3", base.campos) : null;
      if (!base || !vol) throw new Error("Los elementos de esta partida no tienen volumen en el modelo.");
      const fila = cantidadesDelModelo(todos, leido.registros, leido.datasets, [p], mediciones, { [itemId]: FORMULA }, { [itemId]: formulaCuantia(vol, cuantia) })[0];
      hechos = await guardar(itemId, fila, null, true);
      setEditando(null);
      setNota({ kind: "info", texto: `${nombre(itemId)}: cuantía ${fmt(cuantia)} kg/m³; ${hechos.length} elemento(s) medidos de nuevo (total ${fmt(fila.total ?? 0, 4)} kg).` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      terminar(hechos);
      setOcupado(false);
    }
  }

  if (!familias.length) return <p className={m.asisAviso}>El modelo leído no tiene elementos con IFCGUID para asociar.</p>;

  return (
    <section className={m.famCaja} aria-label="Partidas de cada familia del modelo">
      <div className={m.famCab}>
        <h3>¿Qué partidas lleva cada elemento del modelo?</h3>
        <p>
          Un elemento puede llevar varias partidas (formaleta, acero, concreto). La IA propone; usted acepta cada una. Al aceptar, los elementos quedan en esa partida medidos desde el
          modelo; el acero en kg se mide como volumen × cuantía. Las duraciones se guardan con «Guardar» en la programación.
        </p>
        <div className={m.famResumen}>
          <span className={m.num}>
            {familias.length} familias · {elementos} elementos
          </span>
          <span className={m.famVerde}>{vinculadas} vinculadas</span>
          <span className={m.famVioleta}>{pendientes} por revisar</span>
          <span className={m.famNaranja}>{sinPartida} sin partida</span>
          {api.proponerFamiliasBimIA && (
            <button type="button" className={m.famIA} disabled={ocupado || !!bloqueoIA || !mediciones} onClick={() => void pedirIA()} title={bloqueoIA || "La IA propone las partidas que le faltan a cada familia; no da precios ni cantidades"}>
              {ocupado ? "Trabajando..." : "✦ Proponer partidas con IA"}
            </button>
          )}
        </div>
      </div>
      {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
      <table className={m.famTabla}>
        <colgroup>
          <col className={m.famColCar} />
          <col />
          <col className={m.famColUnd} />
          <col className={m.famColCant} />
          <col className={m.famColFuente} />
          <col className={m.famColEstado} />
        </colgroup>
        <thead>
          <tr>
            <th />
            <th>Elemento / Familia · Partida</th>
            <th>Und</th>
            <th className={m.famDer}>Metrado</th>
            <th>Sale de</th>
            <th className={m.famDer}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {familias.map((f) => {
            const abierta = abiertas.has(f.clave);
            const props = propuestas[f.clave] ?? [];
            const n = f.miembros.length;
            const enFamilia = new Set(f.miembros.map((x) => x.guid));
            return (
              <Fragment key={f.clave}>
                <tr className={m.famGrupo} data-abierta={abierta ? "si" : "no"} data-elegida={elegida === f.clave ? "si" : "no"} onClick={() => alternar(f)}>
                  <td className={m.famCar}>
                    <button type="button" aria-expanded={abierta} aria-label={`${abierta ? "Cerrar" : "Abrir"} ${f.nombre}`} onClick={(e) => (e.stopPropagation(), alternar(f))}>
                      {abierta ? "▾" : "▸"}
                    </button>
                  </td>
                  <td>
                    <b>{f.nombre}</b>{" "}
                    <span className={`${m.famGris} ${m.num}`}>
                      · {n} elem. · {f.niveles.join(", ")}
                    </span>
                  </td>
                  <td colSpan={3} />
                  <td className={m.famDer}>
                    {f.partidas.length ? (
                      <span className={abierta ? m.famBadgeVioleta : m.famBadgeGris}>
                        {props.length
                          ? `${f.partidas.length} vinculada${f.partidas.length === 1 ? "" : "s"} · ${props.length} por revisar`
                          : `${f.partidas.length} partida${f.partidas.length === 1 ? "" : "s"} vinculada${f.partidas.length === 1 ? "" : "s"}`}
                      </span>
                    ) : props.length ? (
                      <span className={m.famBadgeVioleta}>{props.length} por revisar</span>
                    ) : (
                      <span className={m.famBadgeNaranja}>Sin partida</span>
                    )}
                  </td>
                </tr>
                {abierta &&
                  f.partidas.map(({ itemId, vinculados }) => {
                    const p = porId.get(itemId);
                    const med = medicionDe.get(itemId);
                    const propios = leido.asociados.filter((a) => a.itemId === itemId && enFamilia.has(a.ifcGuid));
                    const medidos = propios.filter((a) => a.cantidad !== null);
                    const total = medidos.reduce((s, a) => s + (a.cantidad ?? 0), 0);
                    const cuantia = cuantiaDe(med?.formula);
                    const editar = editando?.clave === f.clave && editando.itemId === itemId;
                    return (
                      <tr key={itemId} className={m.famSub}>
                        <td />
                        <td title={nombre(itemId)}>
                          <span className={m.famCod}>{p?.numero ?? ""}</span> {p?.descripcion ?? itemId}
                        </td>
                        <td>{p?.unidad ?? ""}</td>
                        <td className={`${m.famDer} ${m.num}`}>{medidos.length ? fmt(total, 4) : "—"}</td>
                        <td className={m.famFuente} title={med?.campoLabel ?? "Sin medir desde el modelo"}>
                          {cuantia !== null ? `Vol. × ${fmt(cuantia)} kg/m³` : med?.campoLabel || "Sin medir"}
                        </td>
                        <td className={m.famDer}>
                          {editar && cuantia !== null ? (
                            <span className={m.famEdit}>
                              <NumInput value={cuantia} decimals={2} ariaLabel="Cuantía en kg por m³" autoFocus onCommit={(v) => v && v > 0 && v <= 1000 && v !== cuantia && void nuevaCuantia(itemId, v)} onLeave={() => setEditando(null)} />
                              kg/m³
                            </span>
                          ) : (
                            <>
                              {vinculados < n ? (
                                <button type="button" className={m.famAceptar} disabled={ocupado || !mediciones} onClick={() => void aceptar(f, itemId, null)} title={`${vinculados} de ${n} elementos de la familia están en esta partida; vincula los que faltan`}>
                                  ✓ Vincular {n - vinculados} más
                                </button>
                              ) : (
                                <span className={m.famOk}>✓ Vinculada</span>
                              )}
                              <button
                                type="button"
                                className={m.famIcono}
                                disabled={ocupado || cuantia === null}
                                onClick={() => setEditando({ clave: f.clave, itemId })}
                                title={cuantia !== null ? "Cambiar la cuantía: se miden de nuevo todos los elementos de la partida" : "Cómo se mide se cambia en «Cantidades» (abajo)"}
                                aria-label="Editar"
                              >
                                ✎
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {abierta &&
                  props.map((x) => {
                    const p = porId.get(x.itemId);
                    const fila = p && mediciones ? medirFamilia(f.miembros, p, leido.asociados, leido.registros, leido.datasets, mediciones, x.cuantia) : null;
                    const editar = editando?.clave === f.clave && editando.itemId === x.itemId;
                    const kg = !!p && esKg(p.unidad) && !medicionDe.get(x.itemId)?.campo;
                    return (
                      <tr key={`p-${x.itemId}`} className={m.famSub} data-propuesta="si">
                        <td />
                        <td title={x.motivo || nombre(x.itemId)}>
                          <span className={m.famCod}>{p?.numero ?? ""}</span> {p?.descripcion ?? x.itemId} {x.ia && <span className={m.famTagIA}>✦ IA</span>}
                        </td>
                        <td>{p?.unidad ?? ""}</td>
                        <td className={`${m.famDer} ${m.num}`}>{fila?.total !== null && fila?.total !== undefined ? fmt(fila.total, 4) : "—"}</td>
                        <td className={m.famFuente} title={fila?.campoLabel || ""}>
                          {kg ? (x.cuantia ? `Vol. × ${fmt(x.cuantia)} kg/m³` : "Falta la cuantía") : fila?.campo ? fila.campoLabel : "Sin dato que la mida"}
                        </td>
                        <td className={m.famDer}>
                          {editar && kg ? (
                            <span className={m.famEdit}>
                              <NumInput value={x.cuantia} decimals={2} ariaLabel="Cuantía en kg por m³" autoFocus allowEmpty onCommit={(v) => cambiarPropuesta(f.clave, x.itemId, { cuantia: v && v > 0 && v <= 1000 ? v : null })} onLeave={() => setEditando(null)} />
                              kg/m³
                            </span>
                          ) : (
                            <>
                              <button type="button" className={m.famAceptar} disabled={ocupado || !mediciones} onClick={() => void aceptar(f, x.itemId, x.cuantia)}>
                                ✓ Aceptar
                              </button>
                              <button type="button" className={m.famIcono} disabled={ocupado || !kg} onClick={() => setEditando({ clave: f.clave, itemId: x.itemId })} title={kg ? "Escribir la cuantía (kg de acero por m³)" : "Para cambiar la partida, descarte esta y agregue otra"} aria-label="Editar">
                                ✎
                              </button>
                              <button type="button" className={m.famIcono} disabled={ocupado} onClick={() => quitarPropuesta(f.clave, x.itemId)} title="Descartar esta propuesta" aria-label="Descartar">
                                ✕
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                {abierta && (
                  <tr className={m.famMas}>
                    <td />
                    <td colSpan={5}>
                      {agregar?.clave === f.clave ? (
                        <span className={m.famEdit}>
                          <select value={agregar.itemId} onChange={(e) => setAgregar({ clave: f.clave, itemId: e.target.value })} aria-label="Partida a agregar" className={m.famSelect}>
                            <option value="">Elija una partida del presupuesto…</option>
                            {partidasPresupuesto
                              .filter((p) => !f.partidas.some((y) => y.itemId === p.id) && !props.some((y) => y.itemId === p.id))
                              .map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.numero} {p.descripcion} ({p.unidad})
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            className={m.famAceptar}
                            disabled={!agregar.itemId}
                            onClick={() => {
                              setPropuestas((pr) => ({ ...pr, [f.clave]: [...(pr[f.clave] ?? []), { itemId: agregar.itemId, motivo: "Agregada a mano", cuantia: null, ia: false }] }));
                              const p = porId.get(agregar.itemId);
                              if (p && esKg(p.unidad) && !medicionDe.get(p.id)?.campo) setEditando({ clave: f.clave, itemId: p.id });
                              setAgregar(null);
                            }}
                          >
                            Agregar
                          </button>
                          <button type="button" className={m.famIcono} onClick={() => setAgregar(null)} aria-label="Cancelar">
                            ✕
                          </button>
                        </span>
                      ) : (
                        <button type="button" className={m.famEnlace} onClick={() => setAgregar({ clave: f.clave, itemId: "" })}>
                          + Agregar otra partida
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
