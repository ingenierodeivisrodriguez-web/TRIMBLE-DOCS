"use client";

import { useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmt } from "../../lib/presupuesto/format";
import { todayIso } from "../../lib/propiedades/values";
import { enLista, firmaAnalisis, planUnion, unirEnProgramacion, type GrupoRepetido, type InfoCopia, type PlanUnion, type UnionDocumento } from "../../lib/presupuesto/unirPartidas";
import type { ElementoVinculado, ItemPartida, MarcaEjecucion, Medicion } from "../../lib/presupuesto/types";
import m from "./modus.module.css";
import { message, Modal, Notice } from "./ui";

/** What a row of the budget shows: its number, the quantity it uses and its unit cost. */
export interface DatosFila {
  numero: string;
  metrado: number;
  /** The quantity comes from its model elements. */
  delModelo: boolean;
  /** Set to «metrado escrito» by a person. */
  manual: boolean;
  /** What its manual metrado lines add to its elements. */
  lineas?: number;
  cu: number | null;
}

/** What the dialog reads before planning: the copies' elements and who else uses them. */
interface Leido {
  elementos: Map<string, ElementoVinculado[]>;
  enUso: Map<string, string[]>;
  /** Copies in the baseline in force (its earned value won't match until a new one is saved). */
  enLineaBase: Set<string>;
  lineaBase: string;
}

const clave = (g: GrupoRepetido) => g.partidas[0].id;
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es-CO")} ${n === 1 ? uno : varios}`;

/**
 * «Unir partidas repetidas»: the partidas that are more than once in the same chapter, group by
 * group, with what joining them does (one row with every element and the summed quantity, the
 * activities' % moved to it). Nothing is joined until the person confirms; a group that measures
 * differently, or a copy another extension uses, is shown and left as it is.
 */
export default function UnirPartidas({
  api,
  grupos,
  filaDe,
  nombreSp,
  mediciones,
  bloqueo,
  onUnir,
  onProgramacionGuardada,
  onHecho,
  onClose,
}: {
  api: PresupuestoApi;
  grupos: GrupoRepetido[];
  filaDe: (itemId: string) => DatosFila;
  /** The subpresupuesto's name when the budget has several (null: only one). */
  nombreSp: (spId: string) => string | null;
  mediciones: Medicion[];
  /** Why it can't be done now (unsaved changes); "" when it can. */
  bloqueo: string;
  /** Leaves one row per group in the budget and saves it with this reason; false if it couldn't save. */
  onUnir: (uniones: UnionDocumento[], motivo: string) => Promise<boolean>;
  onProgramacionGuardada: () => void;
  /** Everything was joined: closes with this summary for the budget's notices. */
  onHecho: (resumen: string) => void;
  onClose: () => void;
}) {
  const ids = useMemo(() => grupos.flatMap((g) => g.partidas.map((p) => p.id)), [grupos]);
  const idsClave = ids.join(",");
  const [leido, setLeido] = useState<Leido | null>(null);
  const [errorLectura, setErrorLectura] = useState("");
  const [fuera, setFuera] = useState<Record<string, Set<string>>>({});
  const [analisis, setAnalisis] = useState<Record<string, string>>({});
  const [omitidos, setOmitidos] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    setLeido(null);
    setErrorLectura("");
    // Nothing left to join (the dialog is closing after the join): nothing to read.
    if (!ids.length) return;
    (async () => {
      try {
        const [els, usos, avance] = await Promise.all([api.elementosDe({ itemIds: ids }), api.usosDePartidas(ids), api.getAvance()]);
        const elementos = new Map<string, ElementoVinculado[]>();
        for (const e of els) elementos.set(e.itemId, [...(elementos.get(e.itemId) ?? []), e]);
        const enUso = new Map<string, string[]>();
        const anotar = (id: string, texto: string) => enUso.set(id, [...(enUso.get(id) ?? []), texto]);
        for (const [id, u] of Object.entries(usos)) {
          if (u.compras) anotar(id, `${plural(u.compras, "línea", "líneas")} de requisición en Compras`);
          if (u.obra) anotar(id, `${plural(u.obra, "medición", "mediciones")} en Control de Obra`);
        }
        const cortes = avance.avance?.cortes ?? [];
        for (const id of ids) {
          const n = cortes.filter((c) => c.partidas[id]).length;
          if (n) anotar(id, `avance registrado en ${plural(n, "corte", "cortes")}`);
        }
        const tareas = new Set((avance.lineaBase?.datos.tareas ?? []).map((t) => t.id));
        if (vivo) setLeido({ elementos, enUso, enLineaBase: new Set(ids.filter((id) => tareas.has(id))), lineaBase: avance.lineasBase.find((l) => l.vigente)?.nombre ?? "" });
      } catch (err) {
        if (vivo) setErrorLectura(message(err));
      }
    })();
    return () => {
      vivo = false;
    };
    // The copies are read again only when the groups change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, idsClave]);

  const medicionDe = useMemo(() => new Map(mediciones.map((x) => [x.itemId, x])), [mediciones]);
  const nombre = (id: string) => {
    const n = filaDe(id).numero;
    return n ? `ítem ${n}` : "una fila";
  };

  const planes = useMemo(() => {
    const out = new Map<string, PlanUnion>();
    if (!leido) return out;
    for (const g of grupos) {
      const info = new Map<string, InfoCopia>(
        g.partidas.map((p) => {
          const f = filaDe(p.id);
          const med = medicionDe.get(p.id);
          return [p.id, { metrado: f.metrado, delModelo: f.delModelo, manual: f.manual, lineas: f.lineas, medicion: med ? { campo: med.campo, campoLabel: med.campoLabel, formula: med.formula ?? null } : null, elementos: leido.elementos.get(p.id) ?? [], enUso: leido.enUso.get(p.id) ?? [] }];
        })
      );
      out.set(clave(g), planUnion(g, info, { dejarFuera: fuera[clave(g)], analisisDe: analisis[clave(g)] ?? null }, nombre));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupos, leido, fuera, analisis, medicionDe, filaDe]);

  const listos = grupos.filter((g) => {
    const p = planes.get(clave(g));
    return p && !p.bloqueo && p.quitar.length && !omitidos.has(clave(g));
  });
  const filasQuitadas = listos.reduce((s, g) => s + planes.get(clave(g))!.quitar.length, 0);

  function alternarCopia(g: GrupoRepetido, id: string) {
    setFuera((x) => {
      const s = new Set(x[clave(g)] ?? []);
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return { ...x, [clave(g)]: s };
    });
  }

  /**
   * In this order, so a retry after a failure only finishes what is left: the elements (and their
   * measure and build day) to the row that stays, then the schedule, then the budget without the
   * copies (saving it is what removes the copies' own links).
   */
  async function unir() {
    if (!listos.length || bloqueo) return;
    setOcupado(true);
    setNota(null);
    let movidos = 0;
    let programacionGuardada = false;
    try {
      const elegidos = listos.map((g) => ({ g, plan: planes.get(clave(g))! }));
      for (const { g, plan } of elegidos) {
        const motivo = `Unión de partidas repetidas: llegan los elementos de ${plan.quitar.length === 1 ? "otra fila" : `${plan.quitar.length} otras filas`} de «${g.partidas[0].descripcion}»`;
        if (plan.copiarMedicion) {
          const med = medicionDe.get(plan.copiarMedicion);
          if (med?.campo) await api.guardarMedicion({ itemId: plan.conservar, campo: med.campo, campoLabel: med.campoLabel, unidad: med.unidad, formula: med.formula ?? null });
        }
        if (plan.elementosAMover.length) {
          await api.guardarElementos(
            plan.conservar,
            plan.elementosAMover.map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId, cantidad: e.cantidad, memoria: e.memoria })),
            [],
            motivo
          );
          const porDia = new Map<string, MarcaEjecucion[]>();
          for (const e of plan.elementosAMover) if (e.ejecutado) porDia.set(e.ejecutado, [...(porDia.get(e.ejecutado) ?? []), { itemId: plan.conservar, ifcGuid: e.ifcGuid }]);
          for (const [dia, marcas] of porDia) await api.marcarEjecutados(marcas, dia);
          movidos += plan.elementosAMover.length;
        }
      }
      const p = await api.getProgramacion();
      let actividades = 0;
      if (p.programacion) {
        const r = unirEnProgramacion(
          p.programacion,
          elegidos.map(({ g, plan }) => ({ conservar: plan.conservar, quitar: plan.quitar, pesos: plan.pesos, nombre: g.partidas[0].descripcion })),
          todayIso()
        );
        if (r.prog !== p.programacion) {
          await api.guardarProgramacion(r.prog, p.version);
          programacionGuardada = true;
          onProgramacionGuardada();
        }
        actividades = r.actividades;
      }
      const nombres = enLista(elegidos.map(({ g, plan }) => `«${g.partidas[0].descripcion}» (${plural(plan.quitar.length + 1, "fila", "filas")})`));
      const largo = `Unión de partidas repetidas: ${nombres} ${elegidos.length === 1 ? "quedó en una sola fila" : "quedaron en una sola fila cada una"}`;
      // The server keeps 300 characters of the reason.
      const motivo = largo.length > 300 ? `${largo.slice(0, 299)}…` : largo;
      const ok = await onUnir(
        elegidos.map(({ plan }) => ({ conservar: plan.conservar, quitar: plan.quitar, analisisDe: plan.analisisDe, metradoEscrito: plan.metradoEscrito })),
        motivo
      );
      if (!ok) {
        setNota({
          kind: "error",
          texto: `Los elementos${programacionGuardada ? " y la programación" : ""} ya pasaron a la fila que queda, pero no se pudo guardar el presupuesto sin las copias (otra persona lo guardó o se perdió la conexión). Resuelva el aviso del presupuesto y pulse otra vez «Unir partidas repetidas»: termina lo que falta sin repetir nada.`,
        });
        return;
      }
      onHecho(
        `Partidas repetidas unidas: ${plural(filasQuitadas, "fila salió", "filas salieron")} del presupuesto y ${plural(elegidos.length, "partida quedó", "partidas quedaron")} en una sola fila cada una${movidos ? `; ${plural(movidos, "elemento del modelo pasó", "elementos del modelo pasaron")} a la fila que queda` : ""}${actividades ? `; ${plural(actividades, "paquete de la programación cambió", "paquetes de la programación cambiaron")} su % (queda en su historial)` : ""}. Quedó en el historial de cada partida.`
      );
    } catch (err) {
      setNota({
        kind: "error",
        texto: `${message(err)}${movidos || programacionGuardada ? ` Ya alcanzó a pasar parte de la unión (${[movidos && plural(movidos, "elemento", "elementos"), programacionGuardada && "la programación"].filter(Boolean).join(" y ")}): pulse otra vez «Unir partidas repetidas» para terminar sin repetir nada.` : ""}`,
      });
    } finally {
      setOcupado(false);
    }
  }

  const footer = (
    <>
      <span className={m.unirResumen}>
        {listos.length ? `${plural(listos.length, "partida", "partidas")} por unir · ${plural(filasQuitadas, "fila sale", "filas salen")} del presupuesto` : "Nada por unir"}
      </span>
      <button type="button" className={m.btn} onClick={onClose} disabled={ocupado}>
        Cancelar
      </button>
      <button type="button" className={m.primario} onClick={() => void unir()} disabled={ocupado || !!bloqueo || !listos.length || !leido}>
        {ocupado ? "Uniendo..." : listos.length ? `Unir ${plural(listos.length, "partida", "partidas")}` : "Unir"}
      </button>
    </>
  );

  return (
    <Modal title="Unir partidas repetidas" onClose={() => !ocupado && onClose()} width={860} footer={footer}>
      <div className={m.unirCuerpo}>
        <p className={m.unirIntro}>
          Estas partidas están más de una vez en el mismo capítulo: misma unidad y la misma partida del catálogo (o el mismo código y descripción). Al unirlas queda una sola fila con
          todos sus elementos del modelo y el metrado sumado; el % que cada paquete de la programación tenía de una copia pasa a ser su parte de esa fila. En capítulos distintos (PISO 1,
          PISO 2) siguen separadas. Las líneas base no cambian. Nada se une hasta que usted pulse «Unir».
        </p>
        {bloqueo && <Notice kind="warning">{bloqueo}</Notice>}
        {errorLectura && <Notice kind="error">No se pudo revisar las copias: {errorLectura}</Notice>}
        {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
        {!grupos.length && <p className={m.unirIntro}>Ya no hay partidas repetidas en un mismo capítulo.</p>}
        {!leido && !errorLectura && grupos.length > 0 && <p className={m.unirIntro}>Revisando los elementos del modelo, Compras, Control de Obra y el avance de cada copia...</p>}
        {leido &&
          grupos.map((g) => {
            const k = clave(g);
            const plan = planes.get(k)!;
            const p0 = g.partidas[0];
            const omitido = omitidos.has(k);
            const activo = !plan.bloqueo && plan.quitar.length > 0;
            const enBase = plan.quitar.filter((id) => leido.enLineaBase.has(id));
            return (
              <section key={k} className={m.unirGrupo} data-estado={plan.bloqueo ? "bloqueado" : omitido || !plan.quitar.length ? "omitido" : "listo"} aria-label={p0.descripcion}>
                <header className={m.unirCab}>
                  <label>
                    <input
                      type="checkbox"
                      checked={activo && !omitido}
                      disabled={!activo || ocupado}
                      onChange={() =>
                        setOmitidos((x) => {
                          const s = new Set(x);
                          if (s.has(k)) s.delete(k);
                          else s.add(k);
                          return s;
                        })
                      }
                      aria-label={`Unir ${p0.descripcion}`}
                    />
                    <b>{p0.descripcion}</b>
                  </label>
                  <span className={m.unirGris}>
                    {p0.unidad} · {plural(g.partidas.length, "fila", "filas")} {nombreSp(g.spId) ? `en «${nombreSp(g.spId)}${g.capitulo ? ` › ${g.capitulo}` : ""}»` : g.capitulo ? `en «${g.capitulo}»` : "sin capítulo"}
                  </span>
                </header>
                <table className={m.unirTabla}>
                  <thead>
                    <tr>
                      <th />
                      <th>Ítem</th>
                      <th className={m.unirDer}>Elementos</th>
                      <th className={m.unirDer}>Metrado</th>
                      <th className={m.unirDer}>C.U.</th>
                      <th>Qué pasa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.partidas.map((p) => {
                      const f = filaDe(p.id);
                      const fueraDe = plan.fuera.find((x) => x.id === p.id);
                      const queda = p.id === plan.conservar;
                      const dejadaPorUsted = !!fuera[k]?.has(p.id);
                      return (
                        <tr key={p.id} data-queda={queda ? "si" : "no"} data-fuera={fueraDe ? "si" : "no"}>
                          <td>
                            <input
                              type="checkbox"
                              checked={!fueraDe}
                              disabled={ocupado || (!!fueraDe && !dejadaPorUsted) || (queda && (leido.enUso.get(p.id)?.length ?? 0) > 0)}
                              onChange={() => alternarCopia(g, p.id)}
                              aria-label={`Incluir ${nombre(p.id)}`}
                              title={queda ? "La fila que queda" : "Desmárquela para dejar esta fila separada"}
                            />
                          </td>
                          <td className={m.num}>{f.numero}</td>
                          <td className={`${m.unirDer} ${m.num}`}>{(leido.elementos.get(p.id)?.length ?? 0).toLocaleString("es-CO")}</td>
                          <td className={`${m.unirDer} ${m.num}`}>
                            {fmt(f.metrado)} {f.delModelo ? <span className={m.unirGris}>(modelo)</span> : f.manual ? <span className={m.unirGris}>(escrito)</span> : null}
                          </td>
                          <td className={`${m.unirDer} ${m.num}`}>{f.cu === null ? "—" : fmt(f.cu)}</td>
                          <td>{fueraDe ? <span className={m.unirGris}>{fueraDe.motivo}</span> : queda ? <b>Queda{leido.enUso.get(p.id)?.length ? ` (${leido.enUso.get(p.id)!.join("; ")})` : ""}</b> : "Se une a la que queda"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {plan.variantes.length > 0 && !plan.bloqueo && (
                  <fieldset className={m.unirAnalisis} disabled={ocupado}>
                    <legend>Las copias tienen análisis de precios distinto. ¿Cuál queda en la fila?</legend>
                    {plan.variantes.map((id) => {
                      const p = g.partidas.find((x) => x.id === id) as ItemPartida;
                      const f = filaDe(id);
                      const iguales = g.partidas.filter((x) => !plan.fuera.some((y) => y.id === x.id) && x.id !== id && firmaAnalisis(x) === firmaAnalisis(p)).map((x) => nombre(x.id));
                      return (
                        <label key={id}>
                          <input type="radio" name={`analisis-${k}`} checked={plan.analisisDe === id} onChange={() => setAnalisis((x) => ({ ...x, [k]: id }))} />
                          El de {nombre(id)}
                          {iguales.length ? ` (igual al de ${iguales.join(", ")})` : ""}: rendimiento {fmt(p.rendimiento)} {p.unidad}/día · jornada {fmt(p.jornada)} h · {plural(p.componentes.length, "línea", "líneas")}
                          {f.cu !== null ? ` · C.U. ${fmt(f.cu)}` : ""}
                        </label>
                      );
                    })}
                  </fieldset>
                )}
                {plan.bloqueo ? (
                  <Notice kind="warning">No se puede unir: {plan.bloqueo}</Notice>
                ) : plan.quitar.length ? (
                  <p className={m.unirResultado}>
                    Queda una sola fila ({nombre(plan.conservar)}) con {plural(new Set([...(leido.elementos.get(plan.conservar) ?? []), ...plan.elementosAMover].map((e) => e.ifcGuid)).size, "elemento", "elementos")} y{" "}
                    <b>
                      {fmt(plan.metrado)} {p0.unidad}
                    </b>
                    {plan.delModelo
                      ? " del modelo"
                      : plan.metrado === 0 && plan.elementosAMover.length + (leido.elementos.get(plan.conservar)?.length ?? 0) > 0
                        ? ": sus elementos todavía no se miden; elija cómo medirlos en el panel «Modelo BIM» de esa fila"
                        : plan.metradoEscrito !== null
                          ? " de metrado escrito (la suma de las copias)"
                          : ""}
                    .
                    {plan.distintos > 0 && ` ${plural(plan.distintos, "elemento estaba", "elementos estaban")} en dos copias con cantidad o día de ejecución distintos: queda el de la fila que se conserva.`}
                    {plan.copiarMedicion && ` La fila toma la forma de medir de ${nombre(plan.copiarMedicion)}.`}
                  </p>
                ) : (
                  <p className={m.unirResultado}>Con las filas que dejó separadas no queda nada por unir en este grupo.</p>
                )}
                {enBase.length > 0 && !plan.bloqueo && (
                  <Notice kind="info">
                    {enBase.map(nombre).join(", ")} está{enBase.length === 1 ? "" : "n"} en la línea base vigente{leido.lineaBase ? ` «${leido.lineaBase}»` : ""}: la línea base no cambia, así que el valor ganado de esta partida no cuadrará hasta que guarde una línea base nueva.
                  </Notice>
                )}
              </section>
            );
          })}
      </div>
    </Modal>
  );
}

