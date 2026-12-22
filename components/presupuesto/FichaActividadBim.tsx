"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmt } from "../../lib/presupuesto/format";
import { cambiarElementos, fichaActividad } from "../../lib/presupuesto/fichaActividad";
import { aplicarPartes, cambioDe, claveParte, partesDeActividades } from "../../lib/presupuesto/partidasActividad";
import type { Programado } from "../../lib/presupuesto/programacion";
import { CONTEO, type Actividad, type ElementoActividad, type NodoEdt, type Programacion, type RedondeoDuracion } from "../../lib/presupuesto/types";
import { unirVinculos } from "../../lib/presupuesto/avance";
import type { PartidaDelPresupuesto } from "./SecuenciaBim";
import type { ElementosPendientes } from "./useProgramacion";
import { baseInput, C, message, Notice } from "./ui";
import type { ModeloLeido } from "./VisorBim";

/**
 * "Ficha de la actividad": an activity's model elements (seen, added or
 * removed with the viewer's selection), each partida's part from those
 * elements next to the % it has, and the days each partida takes: the slowest
 * one sets the duration. Nothing changes unless the person presses a button.
 */
export default function FichaActividadBim({
  api,
  leido,
  actividades,
  edt,
  setProg,
  res,
  jornada,
  redondeo,
  partidasPresupuesto,
  rutaDe,
  onSeleccionar,
  seleccionVisor,
  inicial,
  vinculosPendientes,
  vinculosGuardados = 0,
}: {
  api: PresupuestoApi;
  leido: ModeloLeido;
  actividades: Actividad[];
  edt: NodoEdt[];
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  res: Programado;
  jornada: number;
  redondeo: RedondeoDuracion;
  partidasPresupuesto: PartidaDelPresupuesto[];
  rutaDe: (nodoId: string) => string;
  onSeleccionar: (guids: string[]) => void;
  seleccionVisor: string[];
  /** The activity to open with (from the EDT's activity detail). */
  inicial?: string | null;
  /** Model elements linked to activities and not saved yet (shown and counted; they are written with «Guardar»). */
  vinculosPendientes?: ElementosPendientes;
  /** Goes up when links were written on the server (they are read again). */
  vinculosGuardados?: number;
}) {
  const [elegida, setElegida] = useState<string>(inicial ?? "");
  /** The links saved on the server. */
  const [guardados, setElementos] = useState<ElementoActividad[] | null>(null);
  const elementos = useMemo(() => (guardados ? unirVinculos(guardados, vinculosPendientes ?? {}) : null), [guardados, vinculosPendientes]);
  const [conteo, setConteo] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);

  const ids = useMemo(() => actividades.map((a) => a.id), [actividades]);
  const idsClave = ids.join(",");
  const cargar = useCallback(async () => {
    if (!api.elementosDeActividades) return setElementos([]);
    try {
      const [e, r] = await Promise.all([ids.length ? api.elementosDeActividades({ actividadIds: ids }) : Promise.resolve([]), api.getResumen()]);
      setElementos(e);
      setConteo(new Set(r.mediciones.filter((m) => m.campo === CONTEO).map((m) => m.itemId)));
    } catch (err) {
      setElementos([]);
      setNota({ kind: "error", texto: message(err) });
    }
    // Reload only when the set of activities changes, or links were saved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, idsClave, vinculosGuardados]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const porId = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);
  const partidaDe = useMemo(() => new Map(partidasPresupuesto.map((p) => [p.id, p])), [partidasPresupuesto]);
  const cuantos = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of elementos ?? []) m.set(e.actividadId, (m.get(e.actividadId) ?? 0) + 1);
    return m;
  }, [elementos]);
  const conElementos = useMemo(() => actividades.filter((a) => cuantos.has(a.id)), [actividades, cuantos]);
  const partes = useMemo(
    () => partesDeActividades(conElementos, elementos ?? [], leido.asociados, (id) => conteo.has(id)),
    [conElementos, elementos, leido.asociados, conteo]
  );
  const modeloDe = useMemo(() => new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, e.modelId])), [leido.elementos]);

  // The activities the viewer's selection belongs to (to open one by tapping the model).
  const deLaSeleccion = useMemo(() => {
    const sel = new Set(seleccionVisor);
    return [...new Set((elementos ?? []).filter((e) => sel.has(e.ifcGuid)).map((e) => e.actividadId))].filter((id) => porId.has(id));
  }, [seleccionVisor, elementos, porId]);

  const actividad = porId.get(elegida);
  const fila = actividad ? res.porId.get(actividad.id) : undefined;
  const propios = useMemo(() => (elementos ?? []).filter((e) => e.actividadId === elegida).map((e) => e.ifcGuid), [elementos, elegida]);
  const ficha = useMemo(
    () =>
      fila
        ? fichaActividad(
            fila.asignaciones,
            partes.filter((p) => p.actividadId === elegida),
            propios.length > 0,
            fila.cuadrillas,
            jornada,
            redondeo
          )
        : null,
    [fila, partes, elegida, propios.length, jornada, redondeo]
  );
  const diccionario = useMemo(() => {
    // The nearest package up the EDT with a dictionary.
    let id: string | null = actividad?.nodo ?? null;
    const nodo = new Map(edt.map((n) => [n.id, n]));
    for (let i = 0; id && i < 50; i++) {
      const n = nodo.get(id);
      if (!n) break;
      if (n.diccionario && (n.diccionario.descripcion || n.diccionario.criterios)) return { nombre: n.nombre, ...n.diccionario };
      id = n.padre;
    }
    return null;
  }, [actividad, edt]);

  const nombrePartida = (id: string) => {
    const p = partidaDe.get(id);
    return p ? `${p.numero} ${p.descripcion}` : id;
  };
  const cambio = cambiarElementos(propios, seleccionVisor, []);
  // Only saved links are taken off here (one linked and not saved yet goes with «Descartar» of the AI draft).
  const guardadosPropios = useMemo(() => (guardados ?? []).filter((e) => e.actividadId === elegida).map((e) => e.ifcGuid), [guardados, elegida]);
  const aQuitar = cambiarElementos(guardadosPropios, [], seleccionVisor).quitados;

  async function guardarElementos(anadir: string[], quitar: string[]) {
    if (!actividad || !api.guardarElementosActividad) return;
    const sinModelo = anadir.filter((g) => !modeloDe.has(g));
    const upsert = anadir.filter((g) => modeloDe.has(g)).map((g) => ({ ifcGuid: g, modelId: modeloDe.get(g)! }));
    setOcupado(true);
    setNota(null);
    try {
      await api.guardarElementosActividad(actividad.id, upsert, quitar);
      await cargar();
      setNota({
        kind: "info",
        texto: `${upsert.length ? `${upsert.length} elemento(s) añadidos` : ""}${upsert.length && quitar.length ? " y " : ""}${quitar.length ? `${quitar.length} quitado(s)` : ""}. Las partes de abajo ya los cuentan; los % no cambian hasta que pulses «Repartir».${sinModelo.length ? ` ${sinModelo.length} sin IFCGUID en los modelos leídos no se añadieron.` : ""}`,
      });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  /** Applies a partida's split by elements in every activity that has its elements. */
  function repartir(partida: string) {
    const lista = partes.filter((p) => p.partida === partida && (cambioDe(p) === "nueva" || cambioDe(p) === "cambia"));
    if (!lista.length) return;
    setProg((x) => aplicarPartes(x, lista, new Set(lista.map(claveParte))).prog);
    setNota({ kind: "info", texto: `«${nombrePartida(partida)}» repartida por sus elementos en ${lista.length} actividad(es). Revisa el Gantt y guarda la programación.` });
  }

  function usarDuracion(dias: number) {
    if (!actividad) return;
    setProg((x) => ({ ...x, actividades: (x.actividades ?? []).map((a) => (a.id === actividad.id ? { ...a, duracion: dias } : a)) }));
    setNota({ kind: "info", texto: `La actividad queda con ${fmt(dias, 2)} día(s), escrita a mano. Guarda la programación.` });
  }

  const actividadesDe = (partida: string) => partes.filter((p) => p.partida === partida && (cambioDe(p) === "nueva" || cambioDe(p) === "cambia")).length;

  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>3. Ficha de la actividad</div>
      {!actividades.length ? (
        <span style={{ color: "var(--tc-gray-500)" }}>La programación todavía no tiene actividades.</span>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ color: "var(--tc-gray-500)" }}>
            Elige una actividad (o selecciona elementos en el visor): ves sus elementos, la parte de cada partida que sale de ellos y cuántos días toma cada una. Las partidas
            se hacen a la vez con sus cuadrillas, así que la más lenta manda la duración. Nada cambia hasta que pulses un botón.
          </span>
          <select value={elegida} onChange={(e) => setElegida(e.target.value)} style={{ ...baseInput, width: "100%" }} aria-label="Actividad de la ficha">
            <option value="">Elige una actividad…</option>
            {actividades.map((a) => (
              <option key={a.id} value={a.id}>
                {rutaDe(a.nodo)} › {a.nombre}
                {cuantos.get(a.id) ? ` (${cuantos.get(a.id)} elementos)` : ""}
              </option>
            ))}
          </select>
          {deLaSeleccion.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <span style={{ color: "var(--tc-gray-500)" }}>Lo seleccionado en el visor está en:</span>
              {deLaSeleccion.slice(0, 12).map((id) => (
                <button key={id} type="button" style={{ ...chip, ...(id === elegida ? { background: "#e6f0fb", borderColor: C.header } : {}) }} onClick={() => setElegida(id)}>
                  {porId.get(id)!.nombre} · {rutaDe(porId.get(id)!.nodo)}
                </button>
              ))}
            </div>
          )}

          {actividad && fila && ficha && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 6, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <strong>{actividad.nombre}</strong>
                <span style={{ color: "var(--tc-gray-500)" }}>{rutaDe(actividad.nodo)}</span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <span>{elementos === null ? "Cargando sus elementos…" : `${propios.length} elemento(s) del modelo`}</span>
                <button type="button" style={chip} disabled={!propios.length} onClick={() => onSeleccionar(propios)}>
                  Ver en el visor
                </button>
                <button
                  type="button"
                  style={chip}
                  disabled={ocupado || !cambio.anadidos.length}
                  title="Añade a la actividad los elementos seleccionados en el visor que aún no tiene"
                  onClick={() => guardarElementos(cambio.anadidos, [])}
                >
                  Añadir lo seleccionado ({cambio.anadidos.length})
                </button>
                <button
                  type="button"
                  style={chip}
                  disabled={ocupado || !aQuitar.length}
                  title="Quita de la actividad los elementos seleccionados en el visor"
                  onClick={() => guardarElementos([], aQuitar)}
                >
                  Quitar lo seleccionado ({aQuitar.length})
                </button>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
                <span>
                  <strong>Duración:</strong> {fmt(fila.duracion, 2)} día(s) {fila.estimada ? "(estimada: suma de sus partidas una tras otra)" : "(escrita a mano)"}
                </span>
                <span>
                  <strong>Costo:</strong> {fmt(fila.parcial)}
                </span>
                <span>
                  <strong>Cuadrillas:</strong> {fila.cuadrillas}
                </span>
                {(actividad.predecesoras?.length ?? 0) > 0 && (
                  <span>
                    <strong>Predecesoras:</strong> {actividad.predecesoras!.map((d) => `${porId.get(d.id)?.nombre ?? "?"} (${d.tipo}${d.desfase ? ` ${d.desfase > 0 ? "+" : ""}${d.desfase} d` : ""})`).join(", ")}
                  </span>
                )}
              </div>
              {ficha.manda ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <span>
                    Manda la partida <strong>{nombrePartida(ficha.manda.partida)}</strong>: {fmt(ficha.manda.dias, 2)} día(s) a la vez con las demás.
                  </span>
                  {Math.abs(ficha.manda.dias - fila.duracion) > 0.001 && (
                    <button type="button" style={chip} onClick={() => usarDuracion(ficha.manda!.dias)} title="Escribe esta duración en la actividad (luego la cambias en el Gantt si quieres)">
                      Usar {fmt(ficha.manda.dias, 2)} día(s)
                    </button>
                  )}
                </div>
              ) : (
                <span style={{ color: "var(--tc-gray-500)" }}>Ninguna partida tiene cantidad y rendimiento: la duración no se puede estimar.</span>
              )}

              {ficha.renglones.length === 0 ? (
                <span style={{ color: "var(--tc-gray-500)" }}>No tiene partidas: es una actividad sin costo.</span>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr>
                      <th style={th}>Partida</th>
                      <th style={{ ...th, width: 46 }}>Und.</th>
                      <th style={{ ...th, width: 86 }}>Cantidad</th>
                      <th style={{ ...th, width: 70 }}>% ahora</th>
                      <th style={{ ...th, width: 96 }} title="Cantidad de sus elementos en esta actividad ÷ la de todos los elementos de la partida">
                        % por elementos
                      </th>
                      <th style={{ ...th, width: 80 }}>Rendimiento</th>
                      <th style={{ ...th, width: 52 }}>Días</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ficha.renglones.map((r) => (
                      <tr key={r.partida} style={ficha.manda?.partida === r.partida ? { background: "#fff7e0" } : undefined}>
                        <td style={td}>
                          {nombrePartida(r.partida)}
                          {r.cambio === "cambia" && (
                            <div>
                              <button type="button" style={{ ...chip, marginTop: 3 }} onClick={() => repartir(r.partida)} title="Pone el % que dan los elementos en todas las actividades que tienen elementos de esta partida">
                                Repartir esta partida por sus elementos ({actividadesDe(r.partida)} actividad(es))
                              </button>
                            </div>
                          )}
                          {r.cambio === "sobra" && <div style={{ color: "#b06000" }}>Ninguno de sus elementos es de esta partida: revisa si le corresponde.</div>}
                        </td>
                        <td style={{ ...td, textAlign: "center" }}>{r.unidad}</td>
                        <td style={tdNum}>{fmt(r.cantidad, 2)}</td>
                        <td style={tdNum}>{fmt(r.pct, 2)}</td>
                        <td style={{ ...tdNum, color: r.cambio === "cambia" ? "#b06000" : undefined }}>{r.parte === null ? "a mano" : fmt(r.parte, 2)}</td>
                        <td style={tdNum}>{r.rendimiento > 0 ? fmt(r.rendimiento, 2) : "—"}</td>
                        <td style={tdNum}>{r.dias === null ? "—" : fmt(r.dias, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {ficha.faltan.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span>Sus elementos también son de estas partidas, que la actividad no tiene:</span>
                  {ficha.faltan.map((p) => (
                    <div key={p.partida} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <span>
                        {nombrePartida(p.partida)} · {fmt(p.pct, 2)} %
                      </span>
                      <button type="button" style={chip} onClick={() => repartir(p.partida)} title="La agrega con su % a esta actividad y a las demás que tienen sus elementos">
                        Agregar y repartir ({actividadesDe(p.partida)} actividad(es))
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>
                % por elementos = cantidad de sus elementos en esta actividad ÷ la de todos los elementos de la partida (por número de elementos si se mide por conteo o aún no
                tiene cantidades). Sin elementos, el % se escribe a mano como siempre. Los días: cantidad ÷ (rendimiento × cuadrillas).
              </span>
              {diccionario && (
                <div style={{ background: "var(--tc-gray-50, #f7f8fa)", borderRadius: 4, padding: 8 }}>
                  <strong>Diccionario ({diccionario.nombre}):</strong> {diccionario.descripcion}
                  {diccionario.criterios && (
                    <div>
                      <strong>Aceptación:</strong> {diccionario.criterios}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
    </div>
  );
}

const chip: CSSProperties = { border: `1px solid ${C.border}`, background: "#fff", borderRadius: 4, padding: "3px 8px", fontSize: 12.5, cursor: "pointer" };
const th: CSSProperties = { textAlign: "left", borderBottom: `1px solid ${C.border}`, padding: "4px 6px", fontWeight: 600 };
const td: CSSProperties = { borderBottom: `1px solid ${C.border}`, padding: "4px 6px", verticalAlign: "top" };
const tdNum: CSSProperties = { ...td, textAlign: "right", whiteSpace: "nowrap" };
