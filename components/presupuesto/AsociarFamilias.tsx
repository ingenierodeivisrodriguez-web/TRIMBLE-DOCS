"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { cantidadesDelModelo, type AsociadoBim } from "../../lib/presupuesto/cantidadesBim";
import { avisoFuentes, opcionesBuscador } from "../../lib/presupuesto/buscarPartidas";
import { cuantiaDe, esKg, familiasDelModelo, formulaCuantia, medirFamilia, type FamiliaModelo } from "../../lib/presupuesto/familiasBim";
import { fmt } from "../../lib/presupuesto/format";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { MAX_CATALOGO_FAMILIAS_IA, MAX_FAMILIAS_BIM_IA, type FuentePartidaBim } from "../../lib/presupuesto/ia/familiasBim";
import { candidatos } from "../../lib/presupuesto/ia/insumos";
import { MAX_PARTIDAS_BIM_IA } from "../../lib/presupuesto/ia/partidasBim";
import type { EstadoCupo } from "../../lib/presupuesto/ia/tipos";
import { sugerirCampo } from "../../lib/presupuesto/medicion";
import { CONTEO, FORMULA, MAX_ELEMENTS_PER_REQUEST, type Medicion, type Memoria } from "../../lib/presupuesto/types";
import { useAccionesPresupuesto, type PartidaNueva } from "./AccionesPresupuesto";
import { conReintento } from "./AsistenteIAFases";
import m from "./modus.module.css";
import type { PartidaDelPresupuesto } from "./SecuenciaBim";
import { message, Notice, NumInput, TextCommit } from "./ui";
import { EVENTO_RESUMEN } from "./usePresupuesto";
import { conAsociados, type ModeloLeido } from "./VisorBim";

/** A partida proposed for a family, not linked yet: from the budget, the master catalog, or new. */
interface Propuesta {
  /** Its key in the family: the budget id, "cat:<catalog id>" or "nueva:<n>". */
  clave: string;
  fuente: FuentePartidaBim;
  /** Budget partida id, catalog partida id, or "" for a new one. */
  ref: string;
  descripcion: string;
  unidad: string;
  motivo: string;
  /** kg/m³ for steel; null otherwise (or not given yet). */
  cuantia: number | null;
  ia: boolean;
}

/** The search box open under a family: the typed text, or the new partida being written. */
interface Busqueda {
  clave: string;
  texto: string;
  nueva: { descripcion: string; unidad: string } | null;
}

/** What the «Sale de» column says for each origin. */
const ORIGEN: Record<FuentePartidaBim, string> = { presupuesto: "Presupuesto", catalogo: "Catálogo", nueva: "Propuesta IA" };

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
  const [agregar, setAgregar] = useState<Busqueda | null>(null);
  const acciones = useAccionesPresupuesto();
  const catalogo = useMemo(() => acciones?.catalogo ?? [], [acciones]);
  const capitulos = acciones?.capitulos ?? [];
  // New partidas go at the end of the first subpresupuesto unless the person picks a chapter.
  const [destino, setDestino] = useState(() => Math.max(0, (acciones?.capitulos ?? []).findIndex((c) => c.tituloId === null)));
  const contador = useRef(0);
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
  const catPorId = useMemo(() => new Map(catalogo.map((c) => [c.id, c])), [catalogo]);
  const nombre = (id: string) => (porId.get(id) ? `${porId.get(id)!.numero} ${porId.get(id)!.descripcion}` : id);
  /** A proposal's number, description and unit, from where it comes. */
  const datosDe = (x: Propuesta) => {
    if (x.fuente === "presupuesto") {
      const p = porId.get(x.ref);
      return { numero: p?.numero ?? "", descripcion: p?.descripcion ?? x.descripcion, unidad: p?.unidad ?? x.unidad };
    }
    if (x.fuente === "catalogo") {
      const c = catPorId.get(x.ref);
      return { numero: c?.codigo ?? "", descripcion: c?.descripcion ?? x.descripcion, unidad: c?.unidad ?? x.unidad };
    }
    return { numero: "", descripcion: x.descripcion, unidad: x.unidad };
  };
  /** Steel in kg with no measure yet: it needs its ratio before accepting. */
  /** What to ask the budget for a catalog or new proposal (null: it is already a budget partida). */
  const pedidaDe = (x: Propuesta): PartidaNueva | null => {
    if (x.fuente === "presupuesto") return null;
    const d = datosDe(x);
    return x.fuente === "catalogo" ? { catalogoId: x.ref } : { descripcion: d.descripcion.trim(), unidad: d.unidad.trim() };
  };
  /** The row of the chosen chapter that already is this catalog or new partida: accepting adds the elements to it. */
  const yaEnPresupuesto = (x: Propuesta) => {
    const pedida = pedidaDe(x);
    const cap = capitulos[destino];
    return pedida && cap && acciones ? acciones.yaEnCapitulo(cap, pedida) : null;
  };
  /** The budget row a proposal ends in (itself, or the one of the chapter it adds to). */
  const filaDe = (x: Propuesta) => (x.fuente === "presupuesto" ? x.ref : yaEnPresupuesto(x)?.id ?? null);
  const pideCuantia = (x: Propuesta) => {
    const fila = filaDe(x);
    return esKg(datosDe(x).unidad) && !(fila && medicionDe.get(fila)?.campo);
  };
  const aviso = avisoFuentes(partidasPresupuesto.length, catalogo.length);
  const hayPorCrear = Object.values(propuestas).some((l) => l.some((x) => x.fuente !== "presupuesto"));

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

  function quitarPropuesta(familia: string, clave: string) {
    setPropuestas((p) => ({ ...p, [familia]: (p[familia] ?? []).filter((x) => x.clave !== clave) }));
  }

  function cambiarPropuesta(familia: string, clave: string, cambio: Partial<Propuesta>) {
    setPropuestas((p) => ({ ...p, [familia]: (p[familia] ?? []).map((x) => (x.clave === clave ? { ...x, ...cambio } : x)) }));
  }

  /** Adds a proposal to a family (replacing one with the same key); steel without a measure opens its ratio. */
  function agregarPropuesta(familia: string, x: Propuesta) {
    setPropuestas((p) => ({ ...p, [familia]: [...(p[familia] ?? []).filter((y) => y.clave !== x.clave), x] }));
    if (pideCuantia(x) && !x.cuantia) setEditando({ clave: familia, itemId: x.clave });
  }

  /** The proposal for what the AI or the person chose, keyed by where it comes from. */
  function propuestaDe(fuente: FuentePartidaBim, ref: string, descripcion: string, unidad: string, motivo: string, cuantia: number | null, ia: boolean): Propuesta {
    const clave = fuente === "presupuesto" ? ref : fuente === "catalogo" ? `cat:${ref}` : `nueva:${++contador.current}`;
    return { clave, fuente, ref, descripcion, unidad, motivo, cuantia, ia };
  }

  async function pedirIA() {
    if (!api.proponerFamiliasBimIA) return;
    setOcupado(true);
    setNota(null);
    try {
      const enviadas = familias.slice(0, MAX_FAMILIAS_BIM_IA);
      // The catalog only when the budget can receive its partidas; the closest to the families' names.
      const cat = acciones
        ? candidatos(
            catalogo.filter((c) => c.descripcion.trim()),
            enviadas.map((f) => `${f.nombre} ${f.clase}`),
            MAX_CATALOGO_FAMILIAS_IA
          ).map((c) => ({ id: c.id, descripcion: c.descripcion.slice(0, 300), unidad: c.unidad.slice(0, 40) }))
        : [];
      const r = await conReintento(() =>
        api.proponerFamiliasBimIA!({
          familias: enviadas.map((f) => ({ clase: f.clase, familia: f.nombre, elementos: f.miembros.length, niveles: f.niveles, vinculadas: f.partidas.map((x) => x.itemId) })),
          partidas: partidasPresupuesto.slice(0, MAX_PARTIDAS_BIM_IA).map((p) => ({ id: p.id, numero: p.numero, descripcion: p.descripcion, unidad: p.unidad })),
          catalogo: cat,
        })
      );
      const nuevas: Record<string, Propuesta[]> = { ...propuestas };
      for (const x of r.propuestas) {
        const f = enviadas[x.familia];
        if (!f || (x.fuente !== "nueva" && !x.partida)) continue;
        const p = propuestaDe(x.fuente, x.partida ?? "", x.descripcion, x.unidad, x.motivo, x.cuantia, true);
        const igual = (y: Propuesta) => y.clave === p.clave || (p.fuente === "nueva" && y.fuente === "nueva" && y.descripcion.toLowerCase() === p.descripcion.toLowerCase());
        nuevas[f.clave] = [...(nuevas[f.clave] ?? []).filter((y) => !igual(y)), p];
      }
      setPropuestas(nuevas);
      setAbiertas((s) => new Set([...s, ...r.propuestas.map((x) => enviadas[x.familia]?.clave).filter((x): x is string => !!x)]));
      onCupo(r.cupo);
      const cuenta = (fu: FuentePartidaBim) => r.propuestas.filter((x) => x.fuente === fu).length;
      const partes = [
        cuenta("presupuesto") && `${cuenta("presupuesto")} del presupuesto`,
        cuenta("catalogo") && `${cuenta("catalogo")} del catálogo`,
        cuenta("nueva") && `${cuenta("nueva")} nueva(s) sugerida(s) por la IA`,
      ].filter(Boolean);
      setNota({
        kind: "info",
        texto: `Propuesta lista por ${fmtCop(r.costoCop)}: ${r.propuestas.length} partida(s)${partes.length ? ` (${partes.join(", ")})` : ""} para ${new Set(r.propuestas.map((x) => x.familia)).size} familia(s). Revise cada una y pulse «✓ Aceptar» en las que sirvan.${cuenta("presupuesto") === r.propuestas.length ? "" : " Las del catálogo y las nuevas entran al presupuesto al aceptarlas."}`,
      });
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

  /**
   * Links a family's elements (the ones still missing) to a partida. One from the catalog or new is
   * first created in the chosen chapter of the budget (it is saved), then its elements are linked;
   * if the chapter already has that partida, the elements add up in that row (it is never repeated).
   */
  async function aceptar(f: FamiliaModelo, x: Propuesta) {
    if (!mediciones) return;
    const d = datosDe(x);
    const cuantia = x.cuantia;
    const yaEsta = yaEnPresupuesto(x);
    const guardada = medicionDe.get(filaDe(x) ?? "");
    if (x.fuente === "presupuesto" && !porId.has(x.ref)) return;
    if (esKg(d.unidad) && !guardada?.campo && !(cuantia && cuantia > 0)) {
      setEditando({ clave: f.clave, itemId: x.clave });
      setNota({ kind: "warning", texto: `Escriba la cuantía (kg de acero por m³) de «${d.descripcion}» con ✎ antes de aceptar.` });
      return;
    }
    const cap = capitulos[destino];
    if (x.fuente !== "presupuesto") {
      if (!acciones) return setNota({ kind: "warning", texto: "Las partidas del catálogo y las nuevas solo se pueden crear con permiso de edición del presupuesto." });
      if (!cap) return setNota({ kind: "warning", texto: "El presupuesto no tiene un subpresupuesto donde crear la partida. Créelo en la pestaña Presupuesto." });
      if (!d.descripcion.trim() || !d.unidad.trim()) {
        setEditando({ clave: f.clave, itemId: x.clave });
        return setNota({ kind: "warning", texto: "Escriba la descripción y la unidad de la partida nueva con ✎ antes de aceptar." });
      }
    }
    setOcupado(true);
    setNota(null);
    let hechos: Nuevo[] = [];
    let itemId = x.ref;
    let creada = false;
    let sumada = false;
    try {
      if (x.fuente !== "presupuesto") {
        const [r] = await acciones!.crearPartidas(cap!, [pedidaDe(x)!]);
        const id = r.id;
        itemId = id;
        creada = !r.existente;
        sumada = r.existente;
        // From now on it is a budget partida: a retry links it, it is never created twice.
        setPropuestas((pr) => ({ ...pr, [f.clave]: (pr[f.clave] ?? []).map((y) => (y.clave === x.clave ? { ...y, clave: id, fuente: "presupuesto" as const, ref: id } : y)) }));
      }
      const p = { id: itemId, unidad: d.unidad };
      const ya = new Set(leido.asociados.filter((a) => a.itemId === itemId).map((a) => a.ifcGuid));
      const faltan = new Set(f.miembros.map((x) => x.guid).filter((g) => !ya.has(g)));
      const fila = medirFamilia(f.miembros, p, leido.asociados, leido.registros, leido.datasets, mediciones, cuantia);
      if (fila && fila.campo) {
        // A partida already measured keeps how it is measured (its other elements were measured that way).
        hechos = await guardar(itemId, fila, faltan, !medicionDe.get(itemId)?.campo);
      } else {
        // Nothing measures them: linked without quantity (they count by number until measured).
        const sinMedir = { ...(fila ?? { campos: [], unidad: p.unidad, campoLabel: "", formula: null }), campo: null, valores: f.miembros.map((x) => ({ ifcGuid: x.guid, modelId: x.modelId, cantidad: null, memoria: null })) } as unknown as ReturnType<typeof cantidadesDelModelo>[number];
        hechos = await guardar(itemId, sinMedir, faltan, false);
      }
      quitarPropuesta(f.clave, x.fuente !== "presupuesto" ? itemId : x.clave);
      setEditando(null);
      const creadaTexto = sumada
        ? `«${d.descripcion}» ya estaba en el presupuesto${yaEsta?.numero ? ` (ítem ${yaEsta.numero})` : ""}: no se repitió la partida, los elementos se sumaron a esa fila. `
        : !creada
          ? ""
          : `«${d.descripcion}» quedó en el presupuesto, en ${cap!.nombre}${x.fuente === "catalogo" ? ", con su análisis del catálogo" : ", sin análisis de precios: pídalo en el Asistente IA del presupuesto («Análisis (APU)») o escríbalo a mano"}. `;
      setNota({
        kind: "info",
        texto: `${creadaTexto}${hechos.length} elemento(s) de ${f.nombre} quedaron en «${d.descripcion}»${fila?.campo ? ` (${fila.campoLabel})` : ", sin medir: no tienen un dato que sirva para su unidad"}.`,
      });
    } catch (err) {
      const pasos = [creada && "la partida ya quedó en el presupuesto", hechos.length && `alcanzaron a guardarse ${hechos.length} elemento(s)`].filter(Boolean);
      setNota({ kind: "error", texto: `${message(err)}${pasos.length ? ` (${pasos.join("; ")})` : ""}` });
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

  /** The «Sale de» cell: where the partida comes from, and under it how it is measured (and the row it adds to). */
  const saleDe = (fuente: FuentePartidaBim, ia: boolean, medida: string, titulo: string, ya: string | null = null) => (
    <td className={m.famFuente} title={titulo}>
      <span className={m.famOrigen} data-fuente={fuente}>
        {fuente === "nueva" && !ia ? "Nueva" : ORIGEN[fuente]}
      </span>
      <span className={m.famMedida}>{medida}</span>
      {ya && <span className={m.famYa}>{ya}</span>}
    </td>
  );

  return (
    <section className={m.famCaja} aria-label="Partidas de cada familia del modelo">
      <div className={m.famCab}>
        <h3>¿Qué partidas lleva cada elemento del modelo?</h3>
        <p>
          Un elemento puede llevar varias partidas (formaleta, acero, concreto). Se buscan primero en el Presupuesto, luego en el Listado Maestro de Catálogos y Ajustes y, si no están
          en ninguno, la IA sugiere una nueva. La IA propone; usted acepta cada una. Al aceptar, los elementos quedan en esa partida medidos desde el modelo; el acero en kg se mide
          como volumen × cuantía. Las duraciones se guardan con «Guardar» en la programación.
        </p>
        <div className={m.famResumen}>
          <span className={m.num}>
            {familias.length} familias · {elementos} elementos
          </span>
          <span className={m.famVerde}>{vinculadas} vinculadas</span>
          <span className={m.famVioleta}>{pendientes} por revisar</span>
          <span className={m.famNaranja}>{sinPartida} sin partida</span>
          {api.proponerFamiliasBimIA && (
            <button type="button" className={m.famIA} disabled={ocupado || !!bloqueoIA || !mediciones} onClick={() => void pedirIA()} title={bloqueoIA || "La IA propone las partidas que le faltan a cada familia: del presupuesto, del catálogo o nuevas; no da precios ni cantidades"}>
              {ocupado ? "Trabajando..." : "✦ Proponer partidas con IA"}
            </button>
          )}
        </div>
      </div>
      {aviso && <Notice kind="info">{aviso}</Notice>}
      {hayPorCrear &&
        (!acciones ? (
          <Notice kind="warning">Las partidas del catálogo y las nuevas solo se pueden crear con permiso de edición del presupuesto.</Notice>
        ) : !capitulos.length ? (
          <Notice kind="warning">El presupuesto no tiene un subpresupuesto donde crear partidas. Créelo en la pestaña Presupuesto.</Notice>
        ) : (
          <label className={m.famDestino}>
            Las partidas del catálogo y las nuevas, al aceptarlas, van en:
            <select value={Math.min(destino, capitulos.length - 1)} onChange={(e) => setDestino(Number(e.target.value))} className={m.famSelect}>
              {capitulos.map((c, i) => (
                <option key={`${c.spId}-${c.tituloId ?? "fin"}`} value={i}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </label>
        ))}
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
            const buscando = agregar?.clave === f.clave ? agregar : null;
            const opciones = buscando
              ? opcionesBuscador(
                  buscando.texto,
                  partidasPresupuesto,
                  catalogo.map((c) => ({ id: c.id, numero: c.codigo, descripcion: c.descripcion, unidad: c.unidad })),
                  {
                    presupuesto: new Set([...f.partidas.map((y) => y.itemId), ...props.filter((y) => y.fuente === "presupuesto").map((y) => y.ref)]),
                    catalogo: new Set(props.filter((y) => y.fuente === "catalogo").map((y) => y.ref)),
                  },
                  f.nombre
                )
              : null;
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
                        {saleDe("presupuesto", false, cuantia !== null ? `Vol. × ${fmt(cuantia)} kg/m³` : med?.campoLabel || "Sin medir", med?.campoLabel ?? "Sin medir desde el modelo")}
                        <td className={m.famDer}>
                          {editar && cuantia !== null ? (
                            <span className={m.famEdit}>
                              <NumInput value={cuantia} decimals={2} ariaLabel="Cuantía en kg por m³" autoFocus onCommit={(v) => v && v > 0 && v <= 1000 && v !== cuantia && void nuevaCuantia(itemId, v)} onLeave={() => setEditando(null)} />
                              kg/m³
                            </span>
                          ) : (
                            <>
                              {vinculados < n ? (
                                <button type="button" className={m.famAceptar} disabled={ocupado || !mediciones} onClick={() => void aceptar(f, propuestaDe("presupuesto", itemId, p?.descripcion ?? "", p?.unidad ?? "", "", null, false))} title={`${vinculados} de ${n} elementos de la familia están en esta partida; vincula los que faltan`}>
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
                    const d = datosDe(x);
                    const ya = yaEnPresupuesto(x);
                    const fila = mediciones && d.unidad ? medirFamilia(f.miembros, { id: filaDe(x) ?? x.clave, unidad: d.unidad }, leido.asociados, leido.registros, leido.datasets, mediciones, x.cuantia) : null;
                    const editar = editando?.clave === f.clave && editando.itemId === x.clave;
                    const kg = pideCuantia(x);
                    const nueva = x.fuente === "nueva";
                    const medida = kg ? (x.cuantia ? `Vol. × ${fmt(x.cuantia)} kg/m³` : "Falta la cuantía") : fila?.campo ? fila.campoLabel : "Sin dato que la mida";
                    return (
                      <tr key={`p-${x.clave}`} className={m.famSub} data-propuesta="si" data-fuente={x.fuente}>
                        <td />
                        <td title={x.motivo || d.descripcion}>
                          {editar && nueva ? (
                            <TextCommit value={x.descripcion} ariaLabel="Descripción de la partida nueva" autoFocus maxLength={300} onCommit={(v) => v.trim() && cambiarPropuesta(f.clave, x.clave, { descripcion: v.trim() })} />
                          ) : (
                            <>
                              <span className={m.famCod}>{d.numero}</span> {d.descripcion}{" "}
                              {nueva ? <span className={x.ia ? m.famBadgeNueva : m.famBadgeGris}>{x.ia ? "Sugerida por IA (nueva)" : "Nueva"}</span> : x.ia && <span className={m.famTagIA}>✦ IA</span>}
                            </>
                          )}
                        </td>
                        <td>{editar && nueva ? <TextCommit value={x.unidad} ariaLabel="Unidad de la partida nueva" placeholder="Und" maxLength={20} onCommit={(v) => v.trim() && cambiarPropuesta(f.clave, x.clave, { unidad: v.trim().toUpperCase() })} /> : d.unidad}</td>
                        <td className={`${m.famDer} ${m.num}`}>{fila?.total !== null && fila?.total !== undefined ? fmt(fila.total, 4) : "—"}</td>
                        {saleDe(
                          x.fuente,
                          x.ia,
                          medida,
                          ya ? `Ya está en el presupuesto${ya.numero ? ` como ítem ${ya.numero}` : ""}, en el capítulo elegido: al aceptar, los elementos se suman a esa fila` : x.motivo ? `${ORIGEN[x.fuente]}: ${x.motivo}` : fila?.campoLabel || "",
                          ya ? (ya.numero ? `Ya está: ítem ${ya.numero}` : "Ya está en el presupuesto") : null
                        )}
                        <td className={m.famDer}>
                          {editar && (kg || nueva) ? (
                            <span className={m.famEdit}>
                              {kg && (
                                <>
                                  <NumInput value={x.cuantia} decimals={2} ariaLabel="Cuantía en kg por m³" autoFocus={!nueva} allowEmpty onCommit={(v) => cambiarPropuesta(f.clave, x.clave, { cuantia: v && v > 0 && v <= 1000 ? v : null })} onLeave={nueva ? undefined : () => setEditando(null)} />
                                  kg/m³
                                </>
                              )}
                              {nueva && (
                                <button type="button" className={m.famAceptar} onClick={() => setEditando(null)}>
                                  Listo
                                </button>
                              )}
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                className={m.famAceptar}
                                disabled={ocupado || !mediciones}
                                onClick={() => void aceptar(f, x)}
                                title={
                                  x.fuente === "presupuesto"
                                    ? "Vincula los elementos a esta partida"
                                    : ya
                                      ? `La partida ya está en el capítulo elegido${ya.numero ? ` (ítem ${ya.numero})` : ""}: los elementos se suman a esa fila, sin repetirla`
                                      : "Crea la partida en el presupuesto (en el capítulo elegido arriba) y vincula los elementos"
                                }
                              >
                                ✓ Aceptar
                              </button>
                              <button
                                type="button"
                                className={m.famIcono}
                                disabled={ocupado || !(kg || nueva)}
                                onClick={() => setEditando({ clave: f.clave, itemId: x.clave })}
                                title={nueva ? "Cambiar la descripción, la unidad o la cuantía" : kg ? "Escribir la cuantía (kg de acero por m³)" : "Para cambiar la partida, descarte esta y agregue otra"}
                                aria-label="Editar"
                              >
                                ✎
                              </button>
                              <button type="button" className={m.famIcono} disabled={ocupado} onClick={() => quitarPropuesta(f.clave, x.clave)} title="Descartar esta propuesta" aria-label="Descartar">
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
                      {buscando && opciones ? (
                        <div className={m.famBuscador}>
                          {buscando.nueva ? (
                            <span className={m.famEdit}>
                              <input
                                value={buscando.nueva.descripcion}
                                onChange={(e) => setAgregar({ ...buscando, nueva: { ...buscando.nueva!, descripcion: e.target.value } })}
                                aria-label="Descripción de la partida nueva"
                                className={m.famBuscar}
                                maxLength={300}
                                autoFocus
                              />
                              <input
                                value={buscando.nueva.unidad}
                                onChange={(e) => setAgregar({ ...buscando, nueva: { ...buscando.nueva!, unidad: e.target.value } })}
                                aria-label="Unidad de la partida nueva"
                                placeholder="Und (M3, M2, ML, KG…)"
                                className={m.famUnidad}
                                maxLength={20}
                              />
                              <button
                                type="button"
                                className={m.famAceptar}
                                disabled={!buscando.nueva.descripcion.trim() || !buscando.nueva.unidad.trim()}
                                onClick={() => {
                                  agregarPropuesta(f.clave, propuestaDe("nueva", "", buscando.nueva!.descripcion.trim(), buscando.nueva!.unidad.trim().toUpperCase(), "Creada a mano", null, false));
                                  setAgregar(null);
                                }}
                              >
                                Agregar
                              </button>
                              <button type="button" className={m.famIcono} onClick={() => setAgregar({ ...buscando, nueva: null })} aria-label="Volver a buscar" title="Volver a buscar">
                                ←
                              </button>
                            </span>
                          ) : (
                            <>
                              <span className={m.famEdit}>
                                <input
                                  type="search"
                                  value={buscando.texto}
                                  onChange={(e) => setAgregar({ ...buscando, texto: e.target.value })}
                                  onKeyDown={(e) => e.key === "Escape" && setAgregar(null)}
                                  placeholder="Buscar en presupuesto o catálogo..."
                                  aria-label="Buscar partida en presupuesto o catálogo"
                                  className={m.famBuscar}
                                  autoFocus
                                />
                                <button type="button" className={m.famIcono} onClick={() => setAgregar(null)} aria-label="Cancelar">
                                  ✕
                                </button>
                              </span>
                              <div className={m.famOpciones} role="listbox" aria-label="Partidas que se pueden agregar">
                                {opciones.presupuesto.length > 0 && (
                                  <>
                                    <div className={m.famOpGrupo}>En Presupuesto</div>
                                    {opciones.presupuesto.map((p) => (
                                      <button
                                        key={p.id}
                                        type="button"
                                        role="option"
                                        aria-selected={false}
                                        className={m.famOp}
                                        onClick={() => {
                                          agregarPropuesta(f.clave, propuestaDe("presupuesto", p.id, p.descripcion, p.unidad, "Agregada a mano", null, false));
                                          setAgregar(null);
                                        }}
                                      >
                                        <span className={m.famCod}>{p.numero}</span> {p.descripcion} <span className={m.famGris}>({p.unidad})</span>
                                      </button>
                                    ))}
                                  </>
                                )}
                                {opciones.catalogo.length > 0 && (
                                  <>
                                    <div className={m.famOpGrupo}>En Catálogo Maestro</div>
                                    {opciones.catalogo.map((c) => (
                                      <button
                                        key={c.id}
                                        type="button"
                                        role="option"
                                        aria-selected={false}
                                        className={m.famOp}
                                        onClick={() => {
                                          agregarPropuesta(f.clave, propuestaDe("catalogo", c.id, c.descripcion, c.unidad, "Agregada a mano desde el catálogo", null, false));
                                          setAgregar(null);
                                        }}
                                      >
                                        <span className={m.famCod}>{c.numero}</span> {c.descripcion} <span className={m.famGris}>({c.unidad})</span>
                                      </button>
                                    ))}
                                  </>
                                )}
                                {buscando.texto.trim() && !opciones.presupuesto.length && !opciones.catalogo.length && (
                                  <div className={m.famOpVacio}>Sin coincidencias en Presupuesto ni Catálogo.</div>
                                )}
                                <div className={m.famOpGrupo}>Crear actividad sugerida</div>
                                {opciones.crear ? (
                                  <button type="button" role="option" aria-selected={false} className={m.famOp} onClick={() => setAgregar({ ...buscando, nueva: { descripcion: opciones.crear!, unidad: "" } })}>
                                    + Crear partida nueva «{opciones.crear}»
                                  </button>
                                ) : (
                                  <div className={m.famOpVacio}>Escriba el nombre de la actividad para crearla como partida nueva, o pida la propuesta a la IA.</div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      ) : (
                        <button type="button" className={m.famEnlace} onClick={() => setAgregar({ clave: f.clave, texto: "", nueva: null })}>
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
