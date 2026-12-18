"use client";

import { useEffect, useRef, useState } from "react";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { ModelDataset } from "../../lib/graficos/modelData";
import { medir } from "../../lib/presupuesto/actividadElementos";
import { asignacionesDe } from "../../lib/presupuesto/avance";
import { campoParaPartida, candidatos, nivelesDeReferencia, planDeVinculo, resumenGrupos, type PlanVinculo } from "../../lib/presupuesto/candidatosBim";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { MAX_GRUPOS_BIM_IA, type PartidaBimIA } from "../../lib/presupuesto/ia/partidasBim";
import { camposMedibles, etiquetaCampo } from "../../lib/presupuesto/medicion";
import { columnasMemoria, memoriaDe } from "../../lib/presupuesto/memoria";
import { modelosDe } from "../../lib/presupuesto/miniVisor";
import { MAX_ELEMENTS_PER_REQUEST, type FormulaMedicion, type TareaBase } from "../../lib/presupuesto/types";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { vistaActividad } from "../../lib/presupuesto/visorActividad";
import { conLimite } from "../../lib/presupuesto/visorIncrustado";
import { leerElementosModelo, type ElementosLeidos } from "./leerModelo";
import m from "./modus.module.css";
import { message } from "./ui";

/** The candidates' colour in the viewer: the assistant's violet. */
const VIOLETA = { r: 124, g: 58, b: 237, a: 255 };

type Medida = { campo: string; formula: FormulaMedicion | null; nuevo: boolean; etiqueta: string } | null;
interface Propuesta {
  plan: PlanVinculo;
  niveles: string[];
  resumen: string;
  medidas: Map<string, Medida>;
  leido: ElementosLeidos;
  costoCop: number;
}

/**
 * The assistant's card for an activity without model elements (phase 4): it reads the models used by
 * the other activities of its group, takes the elements on their levels that no partida has yet, and
 * the AI says which partida of this activity builds each type (no prices). They are painted violet in
 * the panel's viewer; «Vincular N IFC» links each to its partida by IFCGUID, measured the partida's way
 * (the same as «Vincular» in the Presupuesto, recorded in its history). Elements of other partidas
 * are never touched.
 */
export default function CandidatosBim({
  api,
  visor,
  actividad,
  hermanas,
  partidas,
  canEdit,
  onVinculado,
}: {
  api: Pick<PresupuestoApi, "elementosDe" | "proponerPartidasBimIA" | "guardarElementos" | "guardarMedicion" | "getResumen" | "getEstado">;
  /** The panel's 3D viewer, once open (null while it opens). */
  visor: ViewerAPI | null;
  actividad: TareaBase;
  /** The other activities of its group (same floor or zone): where to look in the model. */
  hermanas: TareaBase[];
  /** The activity's partidas. */
  partidas: PartidaBimIA[];
  canEdit: boolean;
  /** After linking (what was done, in words): the schedule reloads the traffic light and the viewer. */
  onVinculado: (texto: string) => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [hecho, setHecho] = useState<"vinculado" | "descartado" | null>(null);
  const mapa = useRef(new MapaGuids());
  const pintados = useRef<Map<string, number[]> | null>(null);

  // A new activity starts over.
  useEffect(() => {
    setPropuesta(null);
    setHecho(null);
    setError("");
    setNota("");
    setEstado("");
    pintados.current = null;
  }, [actividad.id]);

  async function quitarColor() {
    if (visor && pintados.current) await visor.setObjectState(selector(pintados.current), { color: "reset" }).catch(() => undefined);
    pintados.current = null;
  }

  async function buscar() {
    if (!visor) return;
    setOcupado(true);
    setError("");
    setNota("");
    setHecho(null);
    try {
      // 1. Where the group is built: the elements of the other activities, in their place.
      setEstado("Buscando dónde están las otras actividades del grupo...");
      const idsHermanas = [...new Set(hermanas.flatMap((h) => asignacionesDe(h).map((a) => a.partida)))];
      const elems = idsHermanas.length ? await api.elementosDe({ itemIds: idsHermanas }) : [];
      const guidsHermanos = new Set<string>();
      for (const h of hermanas) {
        const v = vistaActividad(h, elems, [], []);
        for (const lista of Object.values(v.grupos)) for (const e of lista) guidsHermanos.add(e.ifcGuid);
      }
      const usados = elems.filter((e) => guidsHermanos.has(e.ifcGuid));
      if (!usados.length) {
        setEstado("");
        setError("Las otras actividades de su grupo tampoco tienen elementos del modelo, así que no se sabe en qué piso buscar. Vincule los elementos desde el Presupuesto o con «Con el modelo BIM».");
        return;
      }
      // 2. Their models, read whole.
      setEstado("Cargando los modelos del grupo...");
      const modelos = modelosDe(usados);
      await conLimite(visor.toggleModel(modelos, true, false), 180_000, "El visor no cargó los modelos en 3 minutos.");
      const leido = await leerElementosModelo(visor, new Set(modelos), (id) => id, api, setEstado);
      const niveles = nivelesDeReferencia(leido.elementos, leido.nivelDe, leido.niveles, guidsHermanos);
      const grupos = candidatos(leido.elementos, leido.nivelDe, leido.niveles, leido.partidasDe, niveles).slice(0, MAX_GRUPOS_BIM_IA);
      if (!grupos.length) {
        setEstado("");
        setNota(`En ${niveles.join(", ") || "esos niveles"} todos los elementos ya tienen partida: no hay elementos sueltos que proponer.`);
        return;
      }
      // 3. The AI: which partida of the activity builds each type (no prices).
      setEstado(`La IA revisa ${grupos.length} tipo(s) de elementos sin partida en ${niveles.join(", ")}...`);
      const r = await api.proponerPartidasBimIA({
        grupos: grupos.map((g) => ({ clase: g.clase, elementos: g.elementos, niveles: g.niveles, ejemplos: g.ejemplos })),
        partidas,
      });
      const plan = planDeVinculo(r.propuestas, grupos, new Set(partidas.map((p) => p.id)));
      if (!plan.total) {
        setEstado("");
        setNota(`La IA revisó ${grupos.length} tipo(s) de elementos en ${niveles.join(", ")} por ${fmtCop(r.costoCop)} y ninguno es de esta actividad.`);
        return;
      }
      // 4. How each partida measures them (its own way, else the property of its unit).
      const resumen = await api.getResumen();
      const campos = camposMedibles(leido.datasets);
      const medidas = new Map<string, Medida>();
      for (const id of plan.porPartida.keys()) {
        const p = partidas.find((x) => x.id === id);
        const c = campoParaPartida(resumen.mediciones.find((x) => x.itemId === id), p?.unidad ?? "", campos);
        medidas.set(id, c ? { ...c, etiqueta: etiquetaCampo(c.campo, campos, resumen.mediciones.find((x) => x.itemId === id)?.campoLabel) } : null);
      }
      // 5. Painted violet in the panel's viewer.
      setEstado("Pintando los elementos propuestos...");
      const todos = [...plan.porPartida.values()].flat().map((x) => ({ ifcGuid: x.guid, modelId: x.modelId }));
      const ub = await mapa.current.ubicar(visor, todos);
      if (ub.porModelo.size) {
        await visor.setObjectState(selector(ub.porModelo), { color: VIOLETA }).catch(() => undefined);
        await visor.setCamera(selector(ub.porModelo), { animationTime: 400 }).catch(() => undefined);
        pintados.current = ub.porModelo;
      }
      setEstado("");
      setPropuesta({ plan, niveles, resumen: resumenGrupos(grupos.filter((g) => g.miembros.some((x) => todos.some((t) => t.ifcGuid === x.guid)))), medidas, leido, costoCop: r.costoCop });
    } catch (err) {
      setEstado("");
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  async function vincular() {
    if (!propuesta) return;
    setOcupado(true);
    setError("");
    let hechos = 0;
    try {
      const { plan, medidas, leido } = propuesta;
      const datasetDe = new Map<string, ModelDataset>();
      for (const ds of leido.datasets) for (const rec of ds.records) if (rec.ifcGuid) datasetDe.set(rec.ifcGuid, ds);
      const cols = columnasMemoria((await api.getEstado()).config.memoriaColumnas);
      for (const [partida, lista] of plan.porPartida) {
        const med = medidas.get(partida) ?? null;
        for (let k = 0; k < lista.length; k += MAX_ELEMENTS_PER_REQUEST) {
          const lote = lista.slice(k, k + MAX_ELEMENTS_PER_REQUEST).map((x) => {
            const rec = leido.registros.get(x.guid);
            const ds = datasetDe.get(x.guid);
            return { ifcGuid: x.guid, modelId: x.modelId, cantidad: med ? medir(rec, med.campo, med.formula) : null, memoria: ds ? memoriaDe(ds, rec, cols) : null };
          });
          setEstado(`Vinculando ${(hechos + lote.length).toLocaleString("es-CO")} de ${plan.total.toLocaleString("es-CO")} elementos...`);
          await api.guardarElementos(partida, lote, []);
          hechos += lote.length;
        }
        // A partida without a way of measuring gets the one shown on the card.
        if (med?.nuevo) await api.guardarMedicion({ itemId: partida, campo: med.campo, campoLabel: med.etiqueta, unidad: partidas.find((p) => p.id === partida)?.unidad ?? "", formula: null });
      }
      await quitarColor();
      setPropuesta(null);
      setHecho("vinculado");
      setEstado("");
      const texto = `Se vincularon ${hechos.toLocaleString("es-CO")} elemento(s) del modelo a ${plan.porPartida.size} partida(s) de ${actividad.numero}. Quedan en el historial del Presupuesto.`;
      setNota(texto);
      onVinculado(texto);
    } catch (err) {
      setEstado("");
      setError(`${message(err)}${hechos ? ` (alcanzaron a vincularse ${hechos.toLocaleString("es-CO")} elemento(s))` : ""}`);
      if (hechos) onVinculado(`Se alcanzaron a vincular ${hechos.toLocaleString("es-CO")} elemento(s) del modelo a ${actividad.numero}.`);
    } finally {
      setOcupado(false);
    }
  }

  async function descartar() {
    await quitarColor();
    setPropuesta(null);
    setHecho("descartado");
  }

  const nombre = (id: string) => {
    const p = partidas.find((x) => x.id === id);
    return p ? `${p.numero} ${p.descripcion}` : id;
  };

  return (
    <div className={m.iaSugerencias}>
      <div data-accion="vincular" data-estado={hecho === "vinculado" ? "aceptada" : hecho === "descartado" ? "descartada" : "pendiente"} className={m.iaTarjetaBim}>
        <div className={m.iaSugCab}>
          <b className={m.iaChip}>✦ Enlace BIM · {actividad.numero} sin vínculo 3D</b>
          {hecho && <span className={m.iaSugEstado}>{hecho === "vinculado" ? "Vinculados ✓" : "✕ Descartada"}</span>}
        </div>
        {!propuesta && !hecho && (
          <div className={m.iaMotivo}>
            La actividad no tiene elementos del modelo. El asistente busca, en los pisos de las otras actividades del grupo, los elementos que no tienen partida y propone cuáles son de esta
            actividad.
          </div>
        )}
        {propuesta && (
          <>
            <div>
              <b>{propuesta.plan.total.toLocaleString("es-CO")} elementos</b> sin partida en {propuesta.niveles.join(", ")} ({propuesta.resumen}), en morado en el visor.
            </div>
            <div className={m.iaCambios}>
              {[...propuesta.plan.porPartida].map(([id, lista]) => {
                const med = propuesta.medidas.get(id);
                return (
                  <span key={id} className={m.iaFilaPartida}>
                    <b>{nombre(id)}</b>: {lista.length.toLocaleString("es-CO")} elemento(s) ·{" "}
                    {med ? (med.nuevo ? `se medirán con «${med.etiqueta}» (la partida todavía no decía cómo)` : `se miden con «${med.etiqueta}»`) : "sin cantidad (el metrado sigue escrito a mano)"}
                  </span>
                );
              })}
            </div>
            <div className={m.iaMotivo}>
              {[...propuesta.plan.motivos.values()].flat().join(" ")}
              {propuesta.plan.sinPartida > 0 && ` ${propuesta.plan.sinPartida} tipo(s) quedaron por fuera: no son de esta actividad.`} Revisión por {fmtCop(propuesta.costoCop)}.
            </div>
          </>
        )}
        {estado && <div className={m.visorEstado}>{estado}</div>}
        {nota && <div className={m.visorNota}>{nota}</div>}
        {error && (
          <div className={m.error} role="alert">
            {error}
          </div>
        )}
        {canEdit && !hecho && (
          <div className={m.iaFila}>
            {propuesta ? (
              <>
                <button type="button" className={m.iaAplicar} onClick={() => void vincular()} disabled={ocupado}>
                  ✓ Vincular {propuesta.plan.total.toLocaleString("es-CO")} IFC
                </button>
                <button type="button" className={m.btn} onClick={() => void descartar()} disabled={ocupado}>
                  ✕ Descartar
                </button>
              </>
            ) : (
              <button type="button" className={m.ia} onClick={() => void buscar()} disabled={ocupado || !visor} title={visor ? undefined : "Espere a que abra el visor del panel"}>
                ✦ Buscar sus elementos en el modelo
              </button>
            )}
          </div>
        )}
        {!canEdit && !hecho && <div className={m.inspNota}>Solo quien puede editar vincula elementos del modelo.</div>}
      </div>
    </div>
  );
}
