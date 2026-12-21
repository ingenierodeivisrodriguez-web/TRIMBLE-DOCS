"use client";

import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { diasEntre, fechaCorta, sumarDias } from "../../lib/presupuesto/calendario";
import type { Programado } from "../../lib/presupuesto/programacion";
import { estadosEn, fechasDeElementos, type Actividad4D } from "../../lib/presupuesto/simulacion4d";
import { cantidadesDelModelo, type CantidadPartida } from "../../lib/presupuesto/cantidadesBim";
import { fmt } from "../../lib/presupuesto/format";
import { CONTEO, FORMULA, type FormulaMedicion, type Medicion } from "../../lib/presupuesto/types";
import VentanaFormula from "./VentanaFormula";
import AnalisisModelo from "./AnalisisModelo";
import PartidasActividades from "./PartidasActividades";
import FichaActividadBim from "./FichaActividadBim";
import VersionModelo from "./VersionModelo";
import { actividadesQueSeReemplazan } from "../../lib/presupuesto/fichaActividad";
import { EVENTO_RESUMEN } from "./usePresupuesto";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { dividirPorUbicacion } from "../../lib/presupuesto/edtProgramacion";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { MAX_GRUPOS_BIM_IA, MAX_PARTIDAS_BIM_IA, type PropuestaPartidaBim } from "../../lib/presupuesto/ia/partidasBim";
import type { EstadoCupo } from "../../lib/presupuesto/ia/tipos";
import { gruposSinPartida, repartoPorNiveles, SIN_NIVEL_BIM } from "../../lib/presupuesto/modeloBim";
import { MAX_ELEMENTS_PER_REQUEST, type Actividad, type NodoEdt, type Programacion, type RedondeoDuracion } from "../../lib/presupuesto/types";
import { conReintento } from "./AsistenteIAFases";
import { acceptButton, baseInput, C, message, Notice } from "./ui";
import { conAsociados, type ModeloLeido, type Simulacion4D } from "./VisorBim";
import m from "./modus.module.css";
import AsociarFamilias from "./AsociarFamilias";

export interface PartidaDelPresupuesto {
  id: string;
  numero: string;
  descripcion: string;
  unidad: string;
  /** "manual": its typed quantity counts even if it measures model elements. */
  modo?: "manual" | "3d";
  /** Its quantity in the budget now. */
  metrado?: number;
}

/**
 * Phase 2 of the BIM sequence, under the viewer: (1) the AI proposes the
 * partida of each type of element that has none and a person confirms which
 * get linked; (2) the scope's partidas are split into one activity per level
 * of the model (each partida's % on a level from its elements' quantities,
 * never from the AI), each after itself on the level below. The sequence
 * proposal then receives the levels bottom to top.
 */
export default function SecuenciaBim({
  api,
  leido,
  onLeido,
  partidasPresupuesto,
  partidasAlcance,
  alcance,
  nombreAlcance,
  setProg,
  bloqueo,
  onCupo,
  onSeleccionar,
  seleccionVisor,
  res,
  nombreNodo,
  onSimular,
  actividades,
  rutaDe,
  edt,
  jornada,
  redondeo,
  actividadInicial,
  contexto,
  paso,
  onIluminar,
}: {
  api: PresupuestoApi;
  leido: ModeloLeido;
  onLeido: (m: ModeloLeido) => void;
  partidasPresupuesto: PartidaDelPresupuesto[];
  /** The partidas the activities in scope do, in budget order. */
  partidasAlcance: string[];
  alcance: string | null;
  nombreAlcance: string;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  /** Why the assistant can't be used now ("" when it can). */
  bloqueo: string;
  onCupo: (c: EstadoCupo) => void;
  /** Selects these elements in the viewer. */
  onSeleccionar: (guids: string[]) => void;
  /** IFCGUIDs selected now in the viewer (to light the proposals they are in). */
  seleccionVisor: string[];
  /** The schedule as it is on screen (the simulation follows it). */
  res: Programado;
  /** An EDT node's name (to match activities split by level). */
  nombreNodo: (id: string) => string | undefined;
  onSimular: (s: Simulacion4D | null) => void;
  /** The schedule's activities (their partidas come from their model elements). */
  actividades: Actividad[];
  /** Where an EDT node is, for the activities' rows. */
  rutaDe: (nodoId: string) => string;
  edt: NodoEdt[];
  /** The calendar's working hours a day and how durations are rounded (for the activity sheet). */
  jornada: number;
  redondeo: RedondeoDuracion;
  /** The activity whose sheet opens first. */
  actividadInicial?: string | null;
  /** The project's description for the assistant. */
  contexto: string;
  /** The assistant's step on screen (1 model and EDT, 2 partidas, 3 sequence and 4D); the other blocks stay hidden, with their state. */
  paso?: 1 | 2 | 3;
  /** Lights elements in violet in the viewer (step 2's families). */
  onIluminar?: (x: { guids: string[]; etiqueta: string } | null) => void;
}) {
  const ver = (n: 1 | 2 | 3) => paso === undefined || paso === n;
  const [propuestas, setPropuestas] = useState<PropuestaPartidaBim[] | null>(null);
  const [elegida, setElegida] = useState<Record<number, string>>({});
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  /** The types of element as they were sent (the proposals refer to them by position). */
  const [enviadosAlPedir, setEnviadosAlPedir] = useState<string[]>([]);

  const grupos = gruposSinPartida(leido.elementos, leido.niveles, leido.nivelDe, leido.partidasDe);
  const porId = new Map(partidasPresupuesto.map((p) => [p.id, p]));
  const nombre = (id: string) => (porId.get(id) ? `${porId.get(id)!.numero} ${porId.get(id)!.descripcion}` : id);
  // The partidas the model's elements belong to, in budget order (they may not have activities yet).
  const delModelo = new Set(leido.asociados.map((a) => a.itemId));
  const partidasModelo = partidasPresupuesto.map((p) => p.id).filter((id) => delModelo.has(id));
  const reparto = repartoPorNiveles(leido.elementos, leido.niveles, leido.nivelDe, leido.asociados, partidasModelo);
  const partidasConModelo = partidasModelo.filter((p) => !reparto.sinElementos.includes(p));
  const yaProgramadas = partidasConModelo.filter((p) => partidasAlcance.includes(p)).length;
  const nivelesReales = leido.niveles.filter((n) => n !== SIN_NIVEL_BIM);
  const enVisor = new Set(seleccionVisor);

  async function pedirPartidas() {
    setOcupado(true);
    setNota(null);
    try {
      const enviados = grupos.slice(0, MAX_GRUPOS_BIM_IA);
      const r = await conReintento(() =>
        api.proponerPartidasBimIA({
          grupos: enviados.map((g) => ({ clase: g.clase, elementos: g.elementos, niveles: g.niveles, ejemplos: g.ejemplos })),
          partidas: partidasPresupuesto.slice(0, MAX_PARTIDAS_BIM_IA),
        })
      );
      setPropuestas(r.propuestas);
      setElegida(Object.fromEntries(r.propuestas.filter((p) => p.partida).map((p) => [p.grupo, p.partida!])));
      setMarcados(new Set(r.propuestas.filter((p) => p.partida).map((p) => p.grupo)));
      onCupo(r.cupo);
      setNota({ kind: "info", texto: `Propuesta lista por ${fmtCop(r.costoCop)}: ${r.propuestas.filter((p) => p.partida).length} de ${enviados.length} tipo(s) con partida. Revisa cada una, cámbiala si hace falta y asocia las marcadas.` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  async function asociar() {
    if (!propuestas) return;
    setOcupado(true);
    setNota(null);
    const nuevos: { ifcGuid: string; itemId: string; cantidad: number | null }[] = [];
    try {
      const porPartida = new Map<string, { ifcGuid: string; modelId: string }[]>();
      for (const i of marcados) {
        const g = grupos.find((x) => x.clase === enviadosAlPedir[i]);
        const partida = elegida[i];
        if (!g || !partida) continue;
        porPartida.set(partida, [...(porPartida.get(partida) ?? []), ...g.miembros.map((m) => ({ ifcGuid: m.guid, modelId: m.modelId }))]);
      }
      for (const [partida, lista] of porPartida) {
        for (let k = 0; k < lista.length; k += MAX_ELEMENTS_PER_REQUEST) {
          const lote = lista.slice(k, k + MAX_ELEMENTS_PER_REQUEST);
          await api.guardarElementos(partida, lote.map((e) => ({ ...e, cantidad: null, memoria: null })), []);
          nuevos.push(...lote.map((e) => ({ ifcGuid: e.ifcGuid, itemId: partida, cantidad: null })));
        }
      }
      setPropuestas(null);
      setNota({ kind: "info", texto: `${nuevos.length} elemento(s) asociados a ${porPartida.size} partida(s). Sus cantidades se miden después desde el panel del visor; mientras tanto se reparten por número de elementos.` });
    } catch (err) {
      setNota({ kind: "error", texto: `${message(err)}${nuevos.length ? ` (alcanzaron a asociarse ${nuevos.length} elemento(s))` : ""}` });
    } finally {
      if (nuevos.length) onLeido(conAsociados(leido, nuevos));
      setOcupado(false);
    }
  }

  async function partirPorNiveles() {
    // Activities replaced by the split get new ids: if they have model elements, those would be lost.
    const reemplazadas = actividadesQueSeReemplazan(actividades, partidasConModelo);
    if (reemplazadas.length && api.elementosDeActividades) {
      try {
        const con = new Set((await api.elementosDeActividades({ actividadIds: reemplazadas })).map((e) => e.actividadId));
        if (con.size) {
          const nombres = actividades.filter((a) => con.has(a.id)).map((a) => a.nombre);
          setNota({ kind: "warning", texto: `No se dividió: ${con.size} actividad(es) que se reemplazarían ya tienen elementos del modelo (${nombres.slice(0, 5).join(", ")}${nombres.length > 5 ? "…" : ""}) y los perderían. Sus partes ya salen de sus elementos (paso 3, ficha de la actividad).` });
          return;
        }
      } catch (err) {
        setNota({ kind: "error", texto: message(err) });
        return;
      }
    }
    const descripcion = new Map(partidasPresupuesto.map((p) => [p.id, p.descripcion]));
    const creadas = reparto.ubicaciones.reduce((s, u) => s + Object.keys(u.pcts).length, 0);
    setProg((x) =>
      dividirPorUbicacion(x, {
        partidas: partidasConModelo.map((id) => ({ id, descripcion: descripcion.get(id) ?? id })),
        ubicaciones: reparto.ubicaciones,
        columna: null,
        padre: alcance,
        // Activities without cost (no partida) stay where they are.
        nodoPorUbicacion: true,
        enCadaUbicacion: null,
        entreUbicaciones: { desfase: 0 },
      }).prog
    );
    setNota({
      kind: "info",
      texto: `Listo: ${creadas} actividad(es) por nivel ${alcance ? `dentro de ${nombreAlcance}` : "en un paquete por nivel"}, cada partida después de sí misma en el nivel de abajo. Ahora pulsa «Proponer» para que la IA ordene la secuencia; revisa el Gantt y guarda.`,
    });
  }

  return (
    <div style={paso === undefined ? { border: `1px solid ${C.border}`, borderRadius: 6, padding: 12, display: "flex", flexDirection: "column", gap: 10 } : { display: "flex", flexDirection: "column", gap: 10 }}>
      {paso === undefined && <strong>Con el modelo BIM</strong>}

      <div className={m.asisGrupo} hidden={!ver(1)}>
      <VersionModelo api={api} leido={leido} actividades={actividades} partidasPresupuesto={partidasPresupuesto} rutaDe={rutaDe} onSeleccionar={onSeleccionar} />

      <AnalisisModelo leido={leido} alcance={alcance} nombreAlcance={nombreAlcance} setProg={setProg} onSeleccionar={onSeleccionar} />

      </div>

      <div className={m.asisGrupo} hidden={!ver(2)}>
      {paso !== undefined && (
        <AsociarFamilias api={api} leido={leido} onLeido={onLeido} partidasPresupuesto={partidasPresupuesto} onIluminar={onIluminar ?? (() => undefined)} bloqueoIA={bloqueo} onCupo={onCupo} />
      )}
      <PartidasActividades api={api} leido={leido} onLeido={onLeido} actividades={actividades} setProg={setProg} partidasPresupuesto={partidasPresupuesto} rutaDe={rutaDe} onSeleccionar={onSeleccionar} contexto={contexto} bloqueoIA={bloqueo} onCupo={onCupo} />

      <FichaActividadBim
        api={api}
        leido={leido}
        actividades={actividades}
        edt={edt}
        setProg={setProg}
        res={res}
        jornada={jornada}
        redondeo={redondeo}
        partidasPresupuesto={partidasPresupuesto}
        rutaDe={rutaDe}
        onSeleccionar={onSeleccionar}
        seleccionVisor={seleccionVisor}
        inicial={actividadInicial}
      />

      <div hidden={paso !== undefined}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>4. Elementos sin partida</div>
        {grupos.length === 0 ? (
          <span style={{ color: "var(--tc-gray-500)" }}>Todos los elementos del modelo tienen partida.</span>
        ) : (
          <>
            <span style={{ color: "var(--tc-gray-500)" }}>
              {grupos.reduce((s, g) => s + g.elementos, 0)} elemento(s) de {grupos.length} tipo(s) sin partida. Toca una propuesta para ver sus elementos en el visor. La IA propone la partida de cada tipo entre las del presupuesto; tú
              confirmas cuáles se asocian. Se envían el tipo, los niveles, unos nombres de ejemplo y la lista de partidas (sin precios).
            </span>{" "}
            <button
              type="button"
              style={{ ...botonSec, ...(bloqueo || ocupado || !partidasPresupuesto.length ? apagado : {}) }}
              disabled={!!bloqueo || ocupado || !partidasPresupuesto.length}
              onClick={() => {
                setEnviadosAlPedir(grupos.slice(0, MAX_GRUPOS_BIM_IA).map((g) => g.clase));
                void pedirPartidas();
              }}
            >
              {ocupado && !propuestas ? "Proponiendo..." : "🤖 La IA propone su partida"}
            </button>
          </>
        )}
        {propuestas && (
          <div style={{ marginTop: 8 }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "var(--tc-gray-50, #f4f5f7)" }}>
                  <th style={th} />
                  <th style={th}>Tipo</th>
                  <th style={{ ...th, textAlign: "right" }}>Elementos</th>
                  <th style={th}>Niveles</th>
                  <th style={th}>Partida</th>
                  <th style={th}>Por qué</th>
                </tr>
              </thead>
              <tbody>
                {propuestas.map((p) => {
                  const g = grupos.find((x) => x.clase === enviadosAlPedir[p.grupo]);
                  if (!g) return null;
                  return (
                    <tr
                      key={p.grupo}
                      title="Seleccionar estos elementos en el visor"
                      onClick={(e) => {
                        // The checkbox and the list keep their own clicks.
                        if ((e.target as HTMLElement).closest("input, select, option")) return;
                        onSeleccionar(g.miembros.map((x) => x.guid));
                      }}
                      style={{ borderTop: `1px solid ${C.border}`, cursor: "pointer", background: g.miembros.some((x) => enVisor.has(x.guid)) ? "#fff3b0" : undefined }}
                    >
                      <td style={td}>
                        <input
                          type="checkbox"
                          aria-label={`Asociar ${g.clase}`}
                          checked={marcados.has(p.grupo)}
                          disabled={!elegida[p.grupo]}
                          onChange={(e) =>
                            setMarcados((s) => {
                              const n = new Set(s);
                              if (e.target.checked) n.add(p.grupo);
                              else n.delete(p.grupo);
                              return n;
                            })
                          }
                        />
                      </td>
                      <td style={td} title={g.ejemplos.join(" · ")}>
                        {g.clase}
                        {g.ejemplos[0] && <div style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>{g.ejemplos[0]}</div>}
                      </td>
                      <td style={{ ...td, textAlign: "right" }}>{g.elementos}</td>
                      <td style={td}>{g.niveles.join(", ")}</td>
                      <td style={td}>
                        <select
                          aria-label={`Partida para ${g.clase}`}
                          value={elegida[p.grupo] ?? ""}
                          style={{ ...baseInput, maxWidth: 320 }}
                          onChange={(e) => {
                            const v = e.target.value;
                            setElegida((x) => ({ ...x, [p.grupo]: v }));
                            setMarcados((s) => {
                              const n = new Set(s);
                              if (v) n.add(p.grupo);
                              else n.delete(p.grupo);
                              return n;
                            });
                          }}
                        >
                          <option value="">(ninguna)</option>
                          {partidasPresupuesto.map((x) => (
                            <option key={x.id} value={x.id}>
                              {nombre(x.id)}
                            </option>
                          ))}
                        </select>
                        {elegida[p.grupo] && elegida[p.grupo] !== p.partida && <div style={{ color: "#8a5a00", fontSize: 12 }}>Cambiada por ti</div>}
                      </td>
                      <td style={{ ...td, color: "var(--tc-gray-500)" }}>{p.motivo}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" style={{ ...acceptButton, padding: "6px 14px", fontSize: 14, ...(ocupado || !marcados.size ? apagado : {}) }} disabled={ocupado || !marcados.size} onClick={asociar}>
                {ocupado ? "Asociando..." : `Asociar los marcados (${[...marcados].reduce((s, i) => s + (grupos.find((x) => x.clase === enviadosAlPedir[i])?.elementos ?? 0), 0)} elementos)`}
              </button>
              <button type="button" style={botonSec} disabled={ocupado} onClick={() => setPropuestas(null)}>
                Descartar
              </button>
            </div>
          </div>
        )}
      </div>

      <Cantidades api={api} leido={leido} onLeido={onLeido} partidasPresupuesto={partidasPresupuesto} />
      </div>

      <div hidden={!ver(1)}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>6. Actividades por nivel</div>
        {!partidasConModelo.length ? (
          <span style={{ color: "var(--tc-gray-500)" }}>Ningún elemento del modelo tiene partida todavía (asócialos en el paso 2 o 4, o en el panel del visor).</span>
        ) : (
          <>
            <span style={{ color: "var(--tc-gray-500)" }}>
              {partidasConModelo.length} partida(s) del presupuesto tienen elementos en {reparto.ubicaciones.length} nivel(es) ({reparto.ubicaciones.map((u) => u.valor).join(", ")}). Cada una
              se vuelve una actividad por nivel (por ejemplo «{porId.get(partidasConModelo[0])?.descripcion ?? ""} - {reparto.ubicaciones[0]?.valor}») con el % de sus elementos allí (por su cantidad, o
              por número de elementos si no mide), en un paquete por nivel {alcance ? `dentro de ${nombreAlcance}` : "(elige arriba un alcance, por ejemplo ESTRUCTURA, para crearlos dentro de él)"}.
              {yaProgramadas ? ` ${yaProgramadas} ya estaban en la programación: sus actividades actuales se reemplazan por las de cada nivel.` : ""}
            </span>{" "}
            <button type="button" style={botonSec} onClick={partirPorNiveles}>
              Crear actividades por nivel
            </button>
          </>
        )}
      </div>

      <div className={m.asisGrupo} hidden={!ver(3)}>
      <div style={{ color: "var(--tc-gray-500)" }}>
        7. «Proponer» (arriba) envía también los {nivelesReales.length} nivel(es) del modelo de abajo hacia arriba, para que la secuencia respete el orden de los pisos.
      </div>
      {paso === undefined && <Simulacion leido={leido} res={res} nombreNodo={nombreNodo} onSimular={onSimular} />}
      </div>
      {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
    </div>
  );
}

/**
 * Each partida's quantity from its elements' properties (volume for m³, area
 * for m², length for m, count for und), compared with what the budget has
 * now. The marked ones get that property as their measure and each element its
 * value, so their metrado comes from the model ("3D"). Nothing changes
 * without the person's mark.
 */
function Cantidades({ api, leido, onLeido, partidasPresupuesto }: { api: PresupuestoApi; leido: ModeloLeido; onLeido: (m: ModeloLeido) => void; partidasPresupuesto: PartidaDelPresupuesto[] }) {
  const [mediciones, setMediciones] = useState<Medicion[] | null>(null);
  const [elegidos, setElegidos] = useState<Record<string, string | null>>({});
  const [formulas, setFormulas] = useState<Record<string, FormulaMedicion>>({});
  /** The partida whose formula window is open. */
  const [ventana, setVentana] = useState<string | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string> | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);

  useEffect(() => {
    api.getResumen().then(
      (r) => setMediciones(r.mediciones),
      () => setMediciones([])
    );
  }, [api]);

  const filas = useMemo(
    () => (mediciones ? cantidadesDelModelo(leido.asociados, leido.registros, leido.datasets, partidasPresupuesto, mediciones, elegidos, formulas) : []),
    [leido, partidasPresupuesto, mediciones, elegidos, formulas]
  );
  const porId = new Map(partidasPresupuesto.map((p) => [p.id, p]));
  // By default: the ones whose quantity would change and have a property.
  const marcadasEf = marcadas ?? new Set(filas.filter((f) => f.campo && f.cambian > 0).map((f) => f.itemId));
  const modeloDe = new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, e.modelId]));

  async function actualizar() {
    setOcupado(true);
    setNota(null);
    let hechas = 0;
    const nuevos: { ifcGuid: string; itemId: string; cantidad: number | null; modelId?: string; memoria?: import("../../lib/presupuesto/types").Memoria | null }[] = [];
    try {
      for (const f of filas) {
        if (!marcadasEf.has(f.itemId) || !f.campo) continue;
        const actual = mediciones?.find((m) => m.itemId === f.itemId);
        if (actual?.campo !== f.campo || JSON.stringify(actual?.formula ?? null) !== JSON.stringify(f.formula)) {
          const unidad = f.campo === CONTEO ? "und" : f.campo === FORMULA ? f.unidad : f.campos.find((c) => c.key === f.campo)?.unit ?? "";
          await api.guardarMedicion({ itemId: f.itemId, campo: f.campo, campoLabel: f.campoLabel, unidad, formula: f.formula });
        }
        const upsert = f.valores.map((v) => ({ ifcGuid: v.ifcGuid, modelId: v.modelId ?? modeloDe.get(v.ifcGuid) ?? "", cantidad: v.cantidad, memoria: v.memoria })).filter((v) => v.modelId);
        for (let k = 0; k < upsert.length; k += MAX_ELEMENTS_PER_REQUEST) await api.guardarElementos(f.itemId, upsert.slice(k, k + MAX_ELEMENTS_PER_REQUEST), []);
        nuevos.push(...upsert.map((v) => ({ ...v, itemId: f.itemId })));
        hechas++;
      }
      setNota({ kind: "info", texto: `${hechas} partida(s) quedaron medidas desde el modelo: su metrado es ahora la suma de sus elementos (3D). Revisa las duraciones en el Gantt.` });
      setMarcadas(null);
      setElegidos({});
      setFormulas({});
    } catch (err) {
      setNota({ kind: "error", texto: `${message(err)}${hechas ? ` (alcanzaron a actualizarse ${hechas} partida(s))` : ""}` });
    } finally {
      if (nuevos.length) {
        onLeido(conAsociados(leido, nuevos));
        window.dispatchEvent(new Event(EVENTO_RESUMEN));
        api.getResumen().then((r) => setMediciones(r.mediciones), () => undefined);
      }
      setOcupado(false);
    }
  }

  const marcar = (id: string, si: boolean) =>
    setMarcadas(() => {
      const n = new Set(marcadasEf);
      if (si) n.add(id);
      else n.delete(id);
      return n;
    });

  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>5. Cantidades desde el modelo</div>
      {!mediciones ? (
        <span style={{ color: "var(--tc-gray-500)" }}>Leyendo cómo se miden las partidas...</span>
      ) : !filas.length ? (
        <span style={{ color: "var(--tc-gray-500)" }}>Ninguna partida tiene elementos de este modelo todavía.</span>
      ) : (
        <>
          <span style={{ color: "var(--tc-gray-500)" }}>
            La cantidad de cada partida sale de las propiedades de sus elementos (m³: volumen; m²: área; m: longitud; und: conteo). Compárala con la de ahora, cambia la propiedad si
            hace falta y actualiza las marcadas: su metrado queda medido desde el modelo. La duración de las actividades sale de esa cantidad ÷ rendimiento.
          </span>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13, marginTop: 6 }}>
            <thead>
              <tr style={{ background: "var(--tc-gray-50, #f4f5f7)" }}>
                <th style={th} />
                <th style={th}>Partida</th>
                <th style={th}>Unidad</th>
                <th style={th}>Propiedad del modelo</th>
                <th style={{ ...th, textAlign: "right" }}>Elementos</th>
                <th style={{ ...th, textAlign: "right" }}>Del modelo</th>
                <th style={{ ...th, textAlign: "right" }}>Ahora</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f: CantidadPartida) => {
                const p = porId.get(f.itemId);
                const distinta = f.total !== null && f.actual !== null && Math.abs(f.total - f.actual) > 1e-4;
                return (
                  <tr key={f.itemId} style={{ borderTop: `1px solid ${C.border}` }}>
                    <td style={td}>
                      <input type="checkbox" aria-label={`Actualizar ${p?.descripcion ?? f.itemId}`} disabled={!f.campo} checked={!!f.campo && marcadasEf.has(f.itemId)} onChange={(e) => marcar(f.itemId, e.target.checked)} />
                    </td>
                    <td style={td}>
                      {p ? `${p.numero} ${p.descripcion}` : f.itemId}
                      {p?.modo === "manual" && <div style={{ color: "#8a5a00", fontSize: 12 }}>La partida está en metrado manual: cámbiala a «del modelo» en su análisis para que cuente.</div>}
                    </td>
                    <td style={td}>{f.unidad}</td>
                    <td style={td}>
                      <select
                        aria-label={`Propiedad para ${p?.descripcion ?? f.itemId}`}
                        value={f.campo ?? ""}
                        style={{ ...baseInput, maxWidth: 260 }}
                        onChange={(e) => {
                          // The formula is chosen in its window; the select changes when it is used.
                          if (e.target.value === FORMULA) return setVentana(f.itemId);
                          setElegidos((x) => ({ ...x, [f.itemId]: e.target.value || null }));
                          if (e.target.value) marcar(f.itemId, true);
                        }}
                      >
                        <option value="">(sin propiedad: no se mide)</option>
                        <option value={CONTEO}>Conteo de elementos</option>
                        <option value={FORMULA}>Fórmula con los datos del elemento…</option>
                        {f.campos.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                            {c.unit ? ` (${c.unit})` : ""}
                          </option>
                        ))}
                      </select>
                      {f.origen === "sugerida" && <div style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>Sugerida por la unidad</div>}
                      {f.formula && (
                        <div style={{ fontSize: 12 }}>
                          <span style={{ fontFamily: "monospace" }}>{f.formula.expresion}</span>{" "}
                          <button type="button" onClick={() => setVentana(f.itemId)} style={{ border: "none", background: "none", color: "var(--tc-blue-500)", cursor: "pointer", padding: 0, fontSize: 12 }}>
                            Editar fórmula
                          </button>
                        </div>
                      )}
                      {!f.campo && <div style={{ color: "#8a5a00", fontSize: 12 }}>Ninguna propiedad corresponde a {f.unidad}: mídela a mano o elige una.</div>}
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>
                      {f.elementos}
                      {f.campo && f.campo !== CONTEO && f.conValor < f.elementos && <div style={{ color: "#8a5a00", fontSize: 12 }}>{f.elementos - f.conValor} sin el dato (cuentan 0)</div>}
                    </td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{f.total === null ? "—" : fmt(f.total, 2)}</td>
                    <td style={{ ...td, textAlign: "right", color: distinta ? "#8a1c14" : undefined }}>{f.actual === null ? `manual ${fmt(p?.metrado ?? 0, 2)}` : fmt(f.actual, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ marginTop: 6 }}>
            <button type="button" style={{ ...acceptButton, padding: "6px 14px", fontSize: 14, ...(ocupado || !marcadasEf.size ? apagado : {}) }} disabled={ocupado || !marcadasEf.size} onClick={actualizar}>
              {ocupado ? "Actualizando..." : `Actualizar metrados (${[...marcadasEf].filter((id) => filas.some((f) => f.itemId === id && f.campo)).length})`}
            </button>
          </div>
        </>
      )}
      {ventana &&
        (() => {
          const f = filas.find((x) => x.itemId === ventana);
          const p = porId.get(ventana);
          if (!f) return null;
          const nombreDe = new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, `${e.nombre || e.clase || "Elemento"} · ${leido.nivelDe.get(e) ?? ""}`]));
          return (
            <VentanaFormula
              titulo={p ? `${p.numero} ${p.descripcion}` : ventana}
              unidad={f.unidad}
              campos={f.campos}
              elementos={f.valores.map((v) => ({ nombre: nombreDe.get(v.ifcGuid) ?? v.ifcGuid, record: leido.registros.get(v.ifcGuid) }))}
              inicial={f.formula}
              anterior={f.actual ?? p?.metrado ?? null}
              onClose={() => setVentana(null)}
              onUsar={(formula) => {
                setFormulas((x) => ({ ...x, [ventana]: formula }));
                setElegidos((x) => ({ ...x, [ventana]: FORMULA }));
                marcar(ventana, true);
                setVentana(null);
              }}
            />
          );
        })()}
      {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
    </div>
  );
}

/**
 * Phase 3: the 4D simulation. A day slider (and play) over the schedule; each
 * element gets its activity's dates and the viewer shows what is built, what is
 * being built (orange) and what is still to come (hidden or transparent).
 */
/** The 4D player. `compacto`: the assistant's step 3, under the viewer: on from the start, by weeks. */
export function Simulacion({ leido, res, nombreNodo, onSimular, compacto }: { leido: ModeloLeido; res: Programado; nombreNodo: (id: string) => string | undefined; onSimular: (s: Simulacion4D | null) => void; compacto?: boolean }) {
  const [activa, setActiva] = useState(false);
  const [fecha, setFecha] = useState("");
  const [reproduciendo, setReproduciendo] = useState(false);
  const [pendiente, setPendiente] = useState<"oculto" | "transparente">("transparente");
  const reloj = useRef<ReturnType<typeof setInterval> | null>(null);

  const actividades = useMemo<(Actividad4D & { nombre: string })[]>(
    () =>
      res.filas
        .filter((f) => f.tipo === "partida")
        .map((f) => ({
          id: f.id,
          nombre: f.descripcion,
          partidas: f.asignaciones.length ? f.asignaciones.map((a) => a.partida) : [f.id],
          paquetes: f.ancestros.map((id) => nombreNodo(id) ?? res.porId.get(id)?.descripcion ?? "").filter(Boolean),
          inicio: f.inicio,
          fin: f.fin,
        })),
    [res, nombreNodo]
  );
  const fechas = useMemo(() => fechasDeElementos(leido.elementos, leido.nivelDe, leido.partidasDe, actividades), [leido, actividades]);
  const rango = useMemo(() => {
    let ini = "";
    let fin = "";
    for (const r of fechas.values()) {
      if (!ini || r.inicio < ini) ini = r.inicio;
      if (!fin || r.fin > fin) fin = r.fin;
    }
    return ini ? { ini, fin: sumarDias(fin, 1), dias: diasEntre(ini, fin) + 1 } : null;
  }, [fechas]);
  const { estados, cuenta } = useMemo(() => (fecha ? estadosEn(fecha, fechas) : { estados: new Map(), cuenta: { hecho: 0, curso: 0, pendiente: 0 } }), [fecha, fechas]);
  const enCurso = useMemo(() => {
    if (!fecha) return [];
    const usadas = new Set([...fechas.values()].flatMap((r) => r.actividades));
    return actividades.filter((a) => usadas.has(a.id) && a.inicio <= fecha && fecha <= a.fin);
  }, [fecha, fechas, actividades]);

  useEffect(() => {
    onSimular(activa && fecha ? { estados, pendiente } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activa, estados, pendiente]);
  useEffect(() => () => onSimular(null), [onSimular]);

  function parar() {
    if (reloj.current) clearInterval(reloj.current);
    reloj.current = null;
    setReproduciendo(false);
  }
  useEffect(() => parar, []);
  // The compact player starts on, at the first day.
  useEffect(() => {
    if (compacto && rango && !activa) {
      setFecha(rango.ini);
      setActiva(true);
    }
  }, [compacto, rango, activa]);

  function reproducir() {
    if (!rango) return;
    if (reproduciendo) return parar();
    const paso = Math.max(1, Math.ceil(rango.dias / 120));
    setReproduciendo(true);
    setFecha((f) => (!f || f >= rango.fin ? rango.ini : f));
    reloj.current = setInterval(() => {
      setFecha((f) => {
        const n = sumarDias(f || rango.ini, paso);
        if (n >= rango.fin) {
          parar();
          return rango.fin;
        }
        return n;
      });
    }, 300);
  }

  if (compacto) {
    if (!rango) return <div className={m.s4d}>Simulación 4D: ningún elemento del modelo pertenece todavía a una actividad (paso 2 y paquetes del paso 1).</div>;
    const semanas = Math.max(1, Math.ceil(rango.dias / 7));
    const semana = fecha ? Math.min(semanas, Math.floor(diasEntre(rango.ini, fecha) / 7) + 1) : 1;
    return (
      <div className={m.s4d}>
        <div className={m.s4dFila}>
          <button type="button" className={m.s4dPlay} onClick={reproducir} aria-label={reproduciendo ? "Pausar la simulación 4D" : "Reproducir la simulación 4D"}>
            {reproduciendo ? "⏸" : "▶"}
          </button>
          <input
            type="range"
            aria-label="Semana de la simulación 4D"
            min={1}
            max={semanas}
            value={semana}
            onChange={(e) => {
              parar();
              setFecha(sumarDias(rango.ini, (Number(e.target.value) - 1) * 7));
            }}
          />
          <span className={`${m.s4dSemana} ${m.num}`}>
            Semana {semana} de {semanas} · {fecha ? fechaCorta(fecha) : ""}
          </span>
        </div>
        <span className={`${m.s4dCuenta} ${m.num}`}>
          Construidos {cuenta.hecho} · en ejecución {cuenta.curso} · por construir {cuenta.pendiente}
          {enCurso.length ? ` · ahora: ${enCurso.slice(0, 3).map((a) => a.nombre).join(", ")}${enCurso.length > 3 ? "…" : ""}` : ""}
        </span>
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>8. Simulación 4D</div>
      {!rango ? (
        <span style={{ color: "var(--tc-gray-500)" }}>Ningún elemento del modelo pertenece a una actividad de la programación todavía (asocia las partidas y crea las actividades).</span>
      ) : !activa ? (
        <>
          <span style={{ color: "var(--tc-gray-500)" }}>
            {fechas.size} de {leido.elementos.length} elemento(s) tienen fechas en la programación ({fechaCorta(rango.ini)} a {fechaCorta(sumarDias(rango.fin, -1))}). Cada elemento toma las fechas de
            la actividad de su partida en su nivel.
          </span>{" "}
          <button
            type="button"
            style={botonSec}
            onClick={() => {
              setFecha(rango.ini);
              setActiva(true);
            }}
          >
            ▶ Ver la simulación 4D
          </button>
        </>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" style={botonSec} onClick={reproducir}>
              {reproduciendo ? "⏸ Pausar" : "▶ Reproducir"}
            </button>
            <input
              type="range"
              aria-label="Fecha de la simulación"
              min={0}
              max={rango.dias}
              value={fecha ? diasEntre(rango.ini, fecha) : 0}
              onChange={(e) => {
                parar();
                setFecha(sumarDias(rango.ini, Number(e.target.value)));
              }}
              style={{ flex: "1 1 260px" }}
            />
            <strong style={{ minWidth: 90 }}>{fecha ? fechaCorta(fecha) : ""}</strong>
            <label>
              Por construir{" "}
              <select value={pendiente} onChange={(e) => setPendiente(e.target.value as "oculto" | "transparente")} style={baseInput} aria-label="Lo que falta por construir">
                <option value="transparente">transparente</option>
                <option value="oculto">oculto</option>
              </select>
            </label>
            <button
              type="button"
              style={botonSec}
              onClick={() => {
                parar();
                setActiva(false);
              }}
            >
              Salir de la simulación
            </button>
          </div>
          <span>
            Construidos: <strong>{cuenta.hecho}</strong> · En ejecución: <strong style={{ color: "#b35c00" }}>{cuenta.curso}</strong> · Por construir: <strong>{cuenta.pendiente}</strong>
            {fecha >= rango.fin ? " · Obra terminada" : ""}
          </span>
          {enCurso.length > 0 && (
            <span style={{ color: "var(--tc-gray-700)" }}>
              En ejecución: {enCurso.slice(0, 6).map((a) => a.nombre).join(" · ")}
              {enCurso.length > 6 ? ` y ${enCurso.length - 6} más` : ""}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const botonSec: CSSProperties = { border: `1px solid ${C.border}`, background: "#fff", borderRadius: 4, padding: "5px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 13 };
const apagado: CSSProperties = { opacity: 0.45, cursor: "not-allowed" };
const th: CSSProperties = { textAlign: "left", padding: "6px 8px", fontWeight: 600 };
const td: CSSProperties = { padding: "6px 8px", verticalAlign: "top" };
