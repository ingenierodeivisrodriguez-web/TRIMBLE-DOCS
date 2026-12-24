"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmt } from "../../lib/presupuesto/format";
import { camposMedibles, etiquetaCampo, sugerirCampo } from "../../lib/presupuesto/medicion";
import { medir } from "../../lib/presupuesto/actividadElementos";
import { aplicarPartes, cambioDe, claveParte, partesDeActividades, tiposDeActividad, type EnlacePartida, type ParteActividad } from "../../lib/presupuesto/partidasActividad";
import { CONTEO, type Actividad, type ElementoActividad, type Medicion, type NodoEdt, type Programacion } from "../../lib/presupuesto/types";
import { unirVinculos } from "../../lib/presupuesto/avance";
import ElementosDeActividades, { type LoteElementos } from "./ElementosDeActividades";
import { EVENTO_ELEMENTOS_ACTIVIDAD, type ElementosPendientes } from "./useProgramacion";
import { useAccionesPresupuesto, type PartidaNueva } from "./AccionesPresupuesto";
import { mismaPartida, type DatosPartida } from "../../lib/presupuesto/unirPartidas";
import type { PartidaDelPresupuesto } from "./SecuenciaBim";
import { EVENTO_RESUMEN } from "./usePresupuesto";
import { acceptButton, baseInput, C, message, Notice } from "./ui";
import { conAsociados, type ModeloLeido } from "./VisorBim";
import { conReintento } from "./AsistenteIAFases";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { candidatos } from "../../lib/presupuesto/ia/insumos";
import { MAX_PARTIDAS_FALTANTES_IA, MAX_TIPOS_FALTANTES_IA, type PartidaFaltante } from "../../lib/presupuesto/ia/partidasFaltantes";
import { MAX_CATALOGO_IA, type EstadoCupo } from "../../lib/presupuesto/ia/tipos";

/** A partida chosen for a kind of activity, before it is applied. */
type Eleccion = { fuente: "presupuesto"; id: string } | { fuente: "catalogo"; id: string } | { fuente: "nueva"; descripcion: string; unidad: string };

/** The key a chosen partida has until it exists in the budget. */
const claveEleccion = (tipo: string, i: number, e: Eleccion) => (e.fuente === "presupuesto" ? e.id : `nueva:${tipo}:${i}`);

/**
 * "Partidas de las actividades": the activities with model elements, grouped
 * by kind (Columnas, Vigas...). Each kind gets its partidas once (from the
 * budget, the catalog, or new in a chapter); their elements are linked to them
 * and each partida is split among the kind's activities by the quantity of its
 * elements in each. A typed % that would change is shown and only changed if
 * the person ticks it.
 */
export default function PartidasActividades({
  api,
  leido,
  onLeido,
  actividades,
  setProg,
  partidasPresupuesto,
  rutaDe,
  onSeleccionar,
  contexto,
  bloqueoIA,
  onCupo,
  edt = [],
  vinculosPendientes,
  vinculosGuardados = 0,
}: {
  api: PresupuestoApi;
  leido: ModeloLeido;
  onLeido: (m: ModeloLeido) => void;
  actividades: Actividad[];
  /** The EDT (each activity's groups name its level in the model). */
  edt?: NodoEdt[];
  /** Model elements linked to activities and not saved yet. */
  vinculosPendientes?: ElementosPendientes;
  /** Goes up when links were written on the server (they are read again). */
  vinculosGuardados?: number;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  partidasPresupuesto: PartidaDelPresupuesto[];
  /** Where an EDT node is ("Torre A › Piso 1 › Estructura"). */
  rutaDe: (nodoId: string) => string;
  onSeleccionar: (guids: string[]) => void;
  /** The project's description for the assistant. */
  contexto: string;
  /** Why the assistant can't be used now ("" when it can). */
  bloqueoIA: string;
  onCupo: (c: EstadoCupo) => void;
}) {
  const acciones = useAccionesPresupuesto();
  const [paraIA, setParaIA] = useState<Set<string>>(new Set());
  const [propuestasIA, setPropuestasIA] = useState<Record<string, PartidaFaltante[]>>({});
  const [pidiendo, setPidiendo] = useState(false);
  const [elementos, setElementos] = useState<ElementoActividad[] | null>(null);
  const [mediciones, setMediciones] = useState<Medicion[]>([]);
  const [elecciones, setElecciones] = useState<Record<string, Eleccion[]>>({});
  const [destino, setDestino] = useState(0);
  const [aceptadas, setAceptadas] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  const [notaLigar, setNotaLigar] = useState<string>("");

  const ids = useMemo(() => actividades.map((a) => a.id), [actividades]);
  const idsClave = ids.join(",");
  const cargar = useCallback(async () => {
    if (!api.elementosDeActividades) return setElementos([]);
    try {
      const [e, r] = await Promise.all([ids.length ? api.elementosDeActividades({ actividadIds: ids }) : Promise.resolve([]), api.getResumen()]);
      setElementos(e);
      setMediciones(r.mediciones);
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

  const porId = useMemo(() => new Map(partidasPresupuesto.map((p) => [p.id, p])), [partidasPresupuesto]);
  const catalogo = acciones?.catalogo ?? [];
  const catPorId = useMemo(() => new Map(catalogo.map((p) => [p.id, p])), [catalogo]);
  const campos = useMemo(() => camposMedibles(leido.datasets), [leido.datasets]);
  const medicionDe = useMemo(() => new Map(mediciones.map((m) => [m.itemId, m])), [mediciones]);
  const modeloDe = useMemo(() => new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, e.modelId])), [leido.elementos]);
  /** Each activity's elements: saved on the server and linked here but not saved yet. */
  const vinculos = useMemo(() => (elementos ? unirVinculos(elementos, vinculosPendientes ?? {}) : null), [elementos, vinculosPendientes]);
  const tipos = useMemo(() => tiposDeActividad(actividades, vinculos ?? []), [actividades, vinculos]);
  const actividadPorId = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);

  /** How a partida's elements are measured: its saved measure, or the one its unit suggests. */
  const medidaDe = (itemId: string, unidad: string): Pick<Medicion, "campo" | "formula"> => {
    const m = medicionDe.get(itemId);
    return m ? { campo: m.campo, formula: m.formula ?? null } : { campo: sugerirCampo(unidad, campos), formula: null };
  };
  const unidadDe = (tipo: string, i: number, e: Eleccion) =>
    e.fuente === "presupuesto" ? porId.get(e.id)?.unidad ?? "" : e.fuente === "catalogo" ? catPorId.get(e.id)?.unidad ?? "" : e.unidad;
  const nombreDe = (clave: string, tipo?: string) => {
    if (porId.has(clave)) return `${porId.get(clave)!.numero} ${porId.get(clave)!.descripcion}`;
    const [, t, i] = clave.split(":");
    const e = elecciones[t ?? tipo ?? ""]?.[Number(i)];
    if (!e) return clave;
    return e.fuente === "catalogo" ? `${catPorId.get(e.id)?.descripcion ?? "Partida del catálogo"} (nueva)` : e.fuente === "nueva" ? `${e.descripcion} (nueva)` : clave;
  };

  /**
   * The budget row each chosen partida ends in: a budget partida itself; a catalog or new one, the
   * chosen chapter's same partida (applying adds to it), or the first choice of that same partida
   * (they become one row, known by that choice's key until it is created). Never a repeated row.
   */
  const { filas, yaEstaEn } = useMemo(() => {
    const out = new Map<string, string>();
    /** Choices the chapter already has: their row's number and name, for the label. */
    const yaEstaEn = new Map<string, { numero: string; descripcion: string }>();
    const cap = acciones?.capitulos[destino];
    const vistas: { datos: DatosPartida; clave: string }[] = [];
    for (const t of tipos) {
      (elecciones[t.nombre] ?? []).forEach((e, i) => {
        const clave = claveEleccion(t.nombre, i, e);
        if (e.fuente === "presupuesto") return void out.set(clave, clave);
        const pedida: PartidaNueva = e.fuente === "catalogo" ? { catalogoId: e.id } : { descripcion: e.descripcion.trim(), unidad: e.unidad.trim() };
        const ya = cap && acciones ? acciones.yaEnCapitulo(cap, pedida) : null;
        if (ya) {
          yaEstaEn.set(clave, ya);
          return void out.set(clave, ya.id);
        }
        const c = e.fuente === "catalogo" ? catPorId.get(e.id) : undefined;
        const datos: DatosPartida | null = c
          ? { origenId: c.id, codigo: c.codigo, descripcion: c.descripcion, unidad: c.unidad }
          : e.fuente === "nueva"
            ? { codigo: "", descripcion: e.descripcion.trim(), unidad: e.unidad.trim() }
            : null;
        const igual = datos ? vistas.find((v) => mismaPartida(v.datos, datos)) : undefined;
        if (igual) return void out.set(clave, igual.clave);
        if (datos) vistas.push({ datos, clave });
        out.set(clave, clave);
      });
    }
    return { filas: out, yaEstaEn };
  }, [tipos, elecciones, acciones, destino, catPorId]);
  const filaDe = (clave: string) => filas.get(clave) ?? clave;

  /** The links that applying would add: each chosen partida gets the kind's elements it does not have yet. */
  const pendientes = useMemo(() => {
    const yaLigados = new Set(leido.asociados.map((a) => `${a.itemId}|${a.ifcGuid}`));
    const out: (EnlacePartida & { clave: string; tipo: string; modelId: string })[] = [];
    for (const t of tipos) {
      (elecciones[t.nombre] ?? []).forEach((e, i) => {
        const clave = claveEleccion(t.nombre, i, e);
        // A partida the chapter already has is measured as it is measured, and adds up there.
        const fila = filaDe(clave);
        const medida = medidaDe(fila, unidadDe(t.nombre, i, e));
        for (const g of t.guids) {
          if (yaLigados.has(`${fila}|${g}`)) continue;
          const modelId = modeloDe.get(g);
          if (!modelId) continue;
          yaLigados.add(`${fila}|${g}`);
          out.push({ clave, itemId: fila, tipo: t.nombre, ifcGuid: g, modelId, cantidad: medida.campo === CONTEO ? 1 : medir(leido.registros.get(g), medida.campo, medida.formula) });
        }
      });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipos, elecciones, leido, medicionDe, campos, filas]);

  const porConteo = (itemId: string) => medicionDe.get(itemId)?.campo === CONTEO;
  const conElementos = useMemo(() => actividades.filter((a) => tipos.some((t) => t.actividadIds.includes(a.id))), [actividades, tipos]);
  const partes = useMemo(
    () => partesDeActividades(conElementos, vinculos ?? [], [...leido.asociados, ...pendientes], porConteo),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conElementos, vinculos, leido.asociados, pendientes, medicionDe]
  );
  const nuevasPartidas = tipos.flatMap((t) => (elecciones[t.nombre] ?? []).filter((e) => e.fuente !== "presupuesto"));
  /** The rows those choices end in: the chapter's partidas they add to, and the ones to create. */
  const filasElegidas = tipos.flatMap((t) => (elecciones[t.nombre] ?? []).flatMap((e, i) => (e.fuente === "presupuesto" ? [] : [filaDe(claveEleccion(t.nombre, i, e))])));
  const yaEstan = new Set(filasElegidas.filter((f) => porId.has(f))).size;
  const porCrear = new Set(filasElegidas.filter((f) => !porId.has(f))).size;
  const porAplicar = partes.filter((p) => cambioDe(p) === "nueva" || (cambioDe(p) === "cambia" && aceptadas.has(claveParte(p)))).length;

  /** The kinds the person ticked go to the assistant with their elements and partidas (no prices). */
  async function pedirIA() {
    if (!api.proponerPartidasFaltantesIA) return;
    const elegidos = tipos.filter((t) => paraIA.has(t.nombre)).slice(0, MAX_TIPOS_FALTANTES_IA);
    if (!elegidos.length) return;
    const elemento = new Map(leido.elementos.filter((e) => e.guid).map((e) => [e.guid!, e]));
    const enviados = elegidos.map((t) => {
      const ids = new Set<string>();
      for (const g of t.guids) for (const p of leido.partidasDe.get(g) ?? []) ids.add(p);
      for (const id of t.actividadIds) for (const x of actividadPorId.get(id)?.asignaciones ?? []) ids.add(x.partida);
      for (const e of elecciones[t.nombre] ?? []) if (e.fuente === "presupuesto") ids.add(e.id);
      const otras = (elecciones[t.nombre] ?? []).filter((e) => e.fuente !== "presupuesto").map((e, i) => nombreDe(claveEleccion(t.nombre, i, e), t.nombre));
      const clases = [...new Set(t.guids.map((g) => elemento.get(g)?.clase).filter((c): c is string => !!c))].slice(0, 20);
      const ejemplos = [...new Set(t.guids.map((g) => elemento.get(g)?.nombre).filter((n): n is string => !!n))].slice(0, 3);
      const tieneIds = [...ids].filter((id) => porId.has(id));
      return { nombre: t.nombre, clases, elementos: t.guids.length, ejemplos, tieneIds, tiene: [...tieneIds.map((id) => porId.get(id)!.descripcion), ...otras] };
    });
    const presupuesto = partidasPresupuesto.slice(0, MAX_PARTIDAS_FALTANTES_IA).map((p) => ({ id: p.id, descripcion: p.descripcion, unidad: p.unidad }));
    const cat = acciones ? candidatos(catalogo, enviados.map((t) => `${t.nombre} ${t.clases.join(" ")} ${t.ejemplos.join(" ")}`), MAX_CATALOGO_IA).map((p) => ({ id: p.id, descripcion: p.descripcion, unidad: p.unidad })) : [];
    setPidiendo(true);
    setNota(null);
    try {
      const r = await conReintento(() => api.proponerPartidasFaltantesIA!({ contexto, tipos: enviados, presupuesto, catalogo: cat }));
      onCupo(r.cupo);
      const nuevas: Record<string, PartidaFaltante[]> = {};
      for (const p of r.propuestas) if (enviados[p.tipo]) nuevas[enviados[p.tipo].nombre] = p.partidas;
      setPropuestasIA((x) => ({ ...x, ...nuevas }));
      setParaIA(new Set());
      const total = r.propuestas.reduce((s, p) => s + p.partidas.length, 0);
      setNota({ kind: "info", texto: `Propuesta lista por ${fmtCop(r.costoCop)}: ${total} partida(s) para ${enviados.length} tipo(s). Agrega las que estés de acuerdo y luego «Aplicar partidas a las actividades».` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setPidiendo(false);
    }
  }

  async function aplicar() {
    if (!acciones && nuevasPartidas.length) return;
    setOcupado(true);
    setNota(null);
    try {
      // 1. Partidas from the catalog or new: into the chosen chapter (the budget is saved).
      const real = new Map<string, string>();
      const lista: { clave: string; nueva: PartidaNueva }[] = [];
      for (const t of tipos) {
        (elecciones[t.nombre] ?? []).forEach((e, i) => {
          if (e.fuente === "catalogo") lista.push({ clave: claveEleccion(t.nombre, i, e), nueva: { catalogoId: e.id } });
          else if (e.fuente === "nueva") lista.push({ clave: claveEleccion(t.nombre, i, e), nueva: { descripcion: e.descripcion.trim(), unidad: e.unidad.trim() } });
        });
      }
      let creadas = 0;
      let sumadas = 0;
      if (lista.length) {
        const cap = acciones!.capitulos[destino];
        if (!cap) throw new Error("Elige el capítulo donde van las partidas nuevas.");
        // The chapter's same partida is reused (its elements add up there), never repeated.
        const filas = await acciones!.crearPartidas(cap, lista.map((x) => x.nueva));
        lista.forEach((x, i) => real.set(x.clave, filas[i].id));
        creadas = new Set(filas.filter((f) => !f.existente).map((f) => f.id)).size;
        sumadas = new Set(filas.filter((f) => f.existente).map((f) => f.id)).size;
      }
      const idReal = (clave: string) => real.get(clave) ?? clave;

      // 2. Link the elements to their partidas and give each new partida its measure (an element once per partida).
      const porPartida = new Map<string, typeof pendientes>();
      const vistos = new Set<string>();
      for (const p of pendientes) {
        const id = idReal(p.clave);
        if (vistos.has(`${id}|${p.ifcGuid}`)) continue;
        vistos.add(`${id}|${p.ifcGuid}`);
        porPartida.set(id, [...(porPartida.get(id) ?? []), p]);
      }
      const nuevos: { ifcGuid: string; itemId: string; cantidad: number | null; modelId: string }[] = [];
      for (const [itemId, lista2] of porPartida) {
        await api.guardarElementos(itemId, lista2.map((p) => ({ ifcGuid: p.ifcGuid, modelId: p.modelId, cantidad: p.cantidad, memoria: null })), []);
        nuevos.push(...lista2.map((p) => ({ ifcGuid: p.ifcGuid, itemId, cantidad: p.cantidad, modelId: p.modelId })));
        if (!medicionDe.has(itemId)) {
          const t = tipos.find((x) => x.nombre === lista2[0].tipo)!;
          const i = (elecciones[t.nombre] ?? []).findIndex((e, k) => claveEleccion(t.nombre, k, e) === lista2[0].clave);
          const unidad = unidadDe(t.nombre, i, elecciones[t.nombre][i]);
          const campo = sugerirCampo(unidad, campos);
          if (campo) await api.guardarMedicion({ itemId, campo, campoLabel: etiquetaCampo(campo, campos), unidad: campo === CONTEO ? "und" : campos.find((c) => c.key === campo)?.unit ?? unidad });
        }
      }

      // 3. The activities' partidas and shares (changed ones only if ticked).
      const finales = partes.map((p) => ({ ...p, partida: idReal(p.partida) }));
      let r = { nuevas: 0, cambiadas: 0 };
      setProg((x) => {
        const a = aplicarPartes(x, finales, aceptadas);
        r = { nuevas: a.nuevas, cambiadas: a.cambiadas };
        return a.prog;
      });
      if (nuevos.length) onLeido(conAsociados(leido, nuevos));
      window.dispatchEvent(new Event(EVENTO_RESUMEN));
      setElecciones({});
      setAceptadas(new Set());
      await cargar();
      setNota({
        kind: "info",
        texto: `Listo: ${creadas ? `${creadas} partida(s) nueva(s) en el presupuesto (guardado), ` : ""}${sumadas ? `${sumadas} partida(s) que ya estaban en el capítulo recibieron sus elementos sin repetirse, ` : ""}${nuevos.length.toLocaleString("es-CO")} elemento(s) ligados a sus partidas, ${r.nuevas} partida(s) agregadas a actividades y ${r.cambiadas} porcentaje(s) cambiado(s) porque los marcaste. Guarda la programación. ${lista.some((x) => "descripcion" in x.nueva) ? " Las partidas nuevas no tienen análisis de precios: pídelo en el Asistente IA del presupuesto, pestaña «Análisis (APU)» (sus insumos nuevos llegan sin precio), o escríbelo a mano." : ""}`,
      });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  /**
   * ✓ in «Elementos del modelo de cada actividad»: the elements are linked to the activity (kept until
   * the schedule is saved) and the partidas they carry enter it with its share by metrado. A % the
   * activity already has is never changed here: if it would, it shows below to be ticked.
   */
  function ligar(lote: LoteElementos[]) {
    const conAlgo = lote.filter((l) => l.elementos.length);
    if (!conAlgo.length) return;
    const nuevos = conAlgo.flatMap((l) => l.elementos.map((e) => ({ actividadId: l.actividadId, ifcGuid: e.ifcGuid, modelId: e.modelId })));
    const elegidas = new Set(conAlgo.map((l) => l.actividadId));
    const nuevas = partesDeActividades(
      actividades.filter((a) => elegidas.has(a.id)),
      [...(vinculos ?? []), ...nuevos],
      leido.asociados,
      porConteo
    ).filter((p) => cambioDe(p) === "nueva");
    // The schedule first: an AI draft starting here keeps the links it had before (for «Descartar»).
    if (nuevas.length) setProg((x) => aplicarPartes(x, nuevas, new Set()).prog);
    window.dispatchEvent(new CustomEvent(EVENTO_ELEMENTOS_ACTIVIDAD, { detail: Object.fromEntries(conAlgo.map((l) => [l.actividadId, l.elementos])) }));
    const quien = conAlgo.length === 1 ? `«${actividadPorId.get(conAlgo[0].actividadId)?.nombre ?? ""}»` : `${conAlgo.length} actividades`;
    setNotaLigar(
      `${quien}: ${nuevos.length.toLocaleString("es-CO")} elemento(s) ligados${nuevas.length ? ` y ${nuevas.length} partida(s) agregadas con su % por metrado` : ""}. Se guardan con «Guardar» (si el asistente dejó un borrador, después de «Autorizar cambios»). Si el % de una partida que ya tenía cambiaría, aparece abajo para que lo marques.`
    );
  }

  const bloqueElementos = (
    <>
      <ElementosDeActividades actividades={actividades} edt={edt} leido={leido} vinculos={vinculos ?? []} rutaDe={rutaDe} onSeleccionar={onSeleccionar} onLigar={ligar} />
      {notaLigar && (
        <Notice kind="info" style={{ marginBottom: 8 }}>
          {notaLigar}
        </Notice>
      )}
    </>
  );

  if (elementos === null) return <Paso>Buscando los elementos de las actividades...</Paso>;
  if (!tipos.length) {
    return (
      <Paso>
        {bloqueElementos}
        <span style={{ color: "var(--tc-gray-500)" }}>
          Ninguna actividad tiene elementos del modelo todavía: líguelos arriba, o cree la EDT desde el modelo (paso 1).{" "}
          <button type="button" style={enlace} onClick={cargar}>
            Volver a buscar
          </button>
        </span>
      </Paso>
    );
  }

  return (
    <Paso>
      {bloqueElementos}
      <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5, marginBottom: 6 }}>
        Cada tipo de actividad recibe sus partidas una vez; cada partida se reparte entre sus actividades según la cantidad de sus elementos en cada una. Los precios no cambian aquí.{" "}
        <button type="button" style={enlace} onClick={cargar} disabled={ocupado}>
          Volver a buscar
        </button>
      </div>
      {api.proponerPartidasFaltantesIA && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
          <button
            type="button"
            style={{ ...baseInput, cursor: "pointer", opacity: bloqueoIA || pidiendo || !paraIA.size ? 0.5 : 1 }}
            disabled={!!bloqueoIA || pidiendo || !paraIA.size}
            onClick={pedirIA}
            title={bloqueoIA || "Para los tipos marcados con 🤖, la IA propone las partidas que les faltan"}
          >
            {pidiendo ? "La IA está revisando..." : `🤖 La IA propone las partidas que faltan (${paraIA.size} tipo(s) marcados)`}
          </button>
          <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
            Marca con 🤖 los tipos de actividad. Se envían su nombre, la clase IFC, cuántos elementos, 3 nombres de ejemplo y las partidas que ya tienen, más las partidas del presupuesto y del catálogo, sin precios. Tú decides cuáles se agregan.
          </span>
        </div>
      )}
      {tipos.map((t) => {
        const sinPartida = t.guids.filter((g) => !(leido.partidasDe.get(g) ?? []).length);
        const existentes = new Map<string, number>();
        for (const g of t.guids) for (const p of leido.partidasDe.get(g) ?? []) existentes.set(p, (existentes.get(p) ?? 0) + 1);
        const elegidas = elecciones[t.nombre] ?? [];
        const partesTipo = partes.filter((p) => t.actividadIds.includes(p.actividadId));
        return (
          <div key={t.nombre} style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: 8, marginBottom: 8 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <strong>{t.nombre}</strong>
              {api.proponerPartidasFaltantesIA && (
                <label style={{ display: "flex", gap: 3, alignItems: "center", fontSize: 12.5 }} title="Incluir este tipo cuando pidas a la IA las partidas que faltan">
                  <input
                    type="checkbox"
                    aria-label={`Pedir a la IA las partidas que le faltan a ${t.nombre}`}
                    checked={paraIA.has(t.nombre)}
                    onChange={(ev) =>
                      setParaIA((s) => {
                        const x = new Set(s);
                        if (ev.target.checked) x.add(t.nombre);
                        else x.delete(t.nombre);
                        return x;
                      })
                    }
                  />
                  🤖
                </label>
              )}
              <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
                {t.actividadIds.length} actividad(es) · {t.guids.length.toLocaleString("es-CO")} elemento(s)
              </span>
              {sinPartida.length > 0 && (
                <span style={{ color: "#8a5a00", fontSize: 12.5 }}>
                  {sinPartida.length.toLocaleString("es-CO")} sin partida ·{" "}
                  <button type="button" style={enlace} onClick={() => onSeleccionar(sinPartida)}>
                    verlos
                  </button>
                </span>
              )}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
              {[...existentes.entries()].map(([id, n]) => (
                <span key={id} style={chip} title="Ya medida con estos elementos">
                  {nombreDe(id)} · {n} elem.
                </span>
              ))}
              {elegidas.map((e, i) => (
                <span key={i} style={{ ...chip, background: "#e8f1fb", borderColor: "var(--tc-blue-500)" }}>
                  + {yaEstaEn.has(claveEleccion(t.nombre, i, e))
                    ? `${yaEstaEn.get(claveEleccion(t.nombre, i, e))!.numero} ${yaEstaEn.get(claveEleccion(t.nombre, i, e))!.descripcion} (ya en el capítulo: no se repite)`
                    : nombreDe(claveEleccion(t.nombre, i, e), t.nombre)}
                  {e.fuente === "presupuesto" ? "" : ` · ${unidadDe(t.nombre, i, e)}`}{" "}
                  <button type="button" aria-label="Quitar" style={{ ...enlace, color: "#8a1c14" }} onClick={() => setElecciones((x) => ({ ...x, [t.nombre]: elegidas.filter((_, k) => k !== i) }))}>
                    ×
                  </button>
                </span>
              ))}
              {!existentes.size && !elegidas.length && <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>Sin partidas todavía.</span>}
            </div>
            {(propuestasIA[t.nombre]?.length ?? 0) > 0 && (
              <div style={{ background: "#f4f8ff", border: "1px dashed var(--tc-blue-500)", borderRadius: 4, padding: 6, marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 12.5, color: "var(--tc-gray-700)" }}>La IA propone que le faltan:</span>
                {propuestasIA[t.nombre].map((p, i) => {
                  const puede = p.fuente === "presupuesto" || !!acciones;
                  const quitarla = () => setPropuestasIA((x) => ({ ...x, [t.nombre]: x[t.nombre].filter((_, k) => k !== i) }));
                  return (
                    <div key={i} style={{ display: "flex", gap: 6, alignItems: "baseline", flexWrap: "wrap", fontSize: 12.5 }}>
                      <button
                        type="button"
                        disabled={!puede}
                        style={{ ...chip, cursor: puede ? "pointer" : "default", background: "#fff", opacity: puede ? 1 : 0.5 }}
                        title={puede ? "Agregar a las partidas elegidas de este tipo" : "Solo quien edita el presupuesto puede crear partidas"}
                        onClick={() => {
                          const e: Eleccion = p.fuente === "nueva" ? { fuente: "nueva", descripcion: p.descripcion, unidad: p.unidad } : { fuente: p.fuente, id: p.id! };
                          setElecciones((x) => ({ ...x, [t.nombre]: [...(x[t.nombre] ?? []), e] }));
                          quitarla();
                        }}
                      >
                        + Agregar
                      </button>
                      <strong>{p.fuente === "presupuesto" ? nombreDe(p.id!) : p.descripcion}</strong>
                      <span style={{ color: "var(--tc-gray-500)" }}>
                        {p.unidad} · {p.fuente === "presupuesto" ? "del presupuesto" : p.fuente === "catalogo" ? "del catálogo, con su análisis de precios" : "nueva, sin análisis de precios"}
                        {p.motivo ? ` · ${p.motivo}` : ""}
                      </span>
                      <button type="button" aria-label="Descartar la propuesta" style={{ ...enlace, color: "#8a1c14" }} onClick={quitarla}>
                        descartar
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <AgregarPartida
              partidas={partidasPresupuesto}
              catalogo={catalogo}
              puedeCrear={!!acciones}
              onAgregar={(e) => setElecciones((x) => ({ ...x, [t.nombre]: [...(x[t.nombre] ?? []), e] }))}
            />
            {partesTipo.length > 0 && (
              <table style={{ borderCollapse: "collapse", width: "100%", marginTop: 6, fontSize: 12.5 }}>
                <tbody>
                  {partesTipo.map((p) => {
                    const a = actividadPorId.get(p.actividadId);
                    const c = cambioDe(p);
                    return (
                      <tr key={claveParte(p)} style={{ borderTop: `1px solid ${C.border}` }}>
                        <td style={td}>{a ? rutaDe(a.nodo) : ""}</td>
                        <td style={td}>{nombreDe(p.partida, t.nombre)}</td>
                        <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{fmt(p.pct, 2)} %</td>
                        <td style={td}>
                          {c === "nueva" && <span style={{ color: "#1d6b2f" }}>se agrega</span>}
                          {c === "igual" && <span style={{ color: "var(--tc-gray-500)" }}>{p.actual === null ? "" : "sin cambio"}</span>}
                          {c === "sobra" && <span style={{ color: "#8a5a00" }}>tiene {fmt(p.actual ?? 0, 2)} % escrito y ninguno de sus elementos: revísala</span>}
                          {c === "cambia" && (
                            <label style={{ display: "flex", gap: 4, alignItems: "center", color: "#8a5a00" }}>
                              <input
                                type="checkbox"
                                checked={aceptadas.has(claveParte(p))}
                                onChange={(ev) =>
                                  setAceptadas((s) => {
                                    const x = new Set(s);
                                    if (ev.target.checked) x.add(claveParte(p));
                                    else x.delete(claveParte(p));
                                    return x;
                                  })
                                }
                              />
                              cambiar {fmt(p.actual ?? 0, 2)} % → {fmt(p.pct, 2)} %
                            </label>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        );
      })}
      {nuevasPartidas.length > 0 && acciones && (
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, marginBottom: 6 }}>
          Capítulo de destino{porCrear ? ` de las ${porCrear} partida(s) nueva(s)` : " de las partidas elegidas"}
          {yaEstan ? ` (${yaEstan} ya está(n) en ese capítulo: sus elementos se suman a esa fila, sin repetirla)` : ""}
          <select aria-label="Capítulo de destino" value={destino} onChange={(e) => setDestino(Number(e.target.value))} style={{ ...baseInput, maxWidth: 360 }}>
            {acciones.capitulos.map((c, i) => (
              <option key={i} value={i}>
                {c.nombre}
              </option>
            ))}
          </select>
        </label>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={{ ...acceptButton, padding: "6px 12px", opacity: ocupado || (!porAplicar && !pendientes.length) ? 0.5 : 1 }} disabled={ocupado || (!porAplicar && !pendientes.length)} onClick={aplicar}>
          {ocupado ? "Aplicando..." : "Aplicar partidas a las actividades"}
        </button>
        <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
          {pendientes.length ? `${pendientes.length.toLocaleString("es-CO")} elemento(s) por ligar · ` : ""}
          {porAplicar} reparto(s) por aplicar
          {porCrear ? ` · ${porCrear} partida(s) nueva(s): se guarda el presupuesto` : ""}
        </span>
      </div>
      {nota && (
        <Notice kind={nota.kind} style={{ marginTop: 6 }}>
          {nota.texto}
        </Notice>
      )}
    </Paso>
  );
}

function Paso({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>2. Elementos y partidas de las actividades</div>
      {children}
    </div>
  );
}

function AgregarPartida({
  partidas,
  catalogo,
  puedeCrear,
  onAgregar,
}: {
  partidas: PartidaDelPresupuesto[];
  catalogo: { id: string; codigo: string; descripcion: string; unidad: string }[];
  puedeCrear: boolean;
  onAgregar: (e: Eleccion) => void;
}) {
  const [fuente, setFuente] = useState<Eleccion["fuente"]>("presupuesto");
  const [id, setId] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [unidad, setUnidad] = useState("");
  const listo = fuente === "nueva" ? !!descripcion.trim() && !!unidad.trim() : !!id;
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
      <select aria-label="De dónde sale la partida" value={fuente} onChange={(e) => (setFuente(e.target.value as Eleccion["fuente"]), setId(""))} style={baseInput}>
        <option value="presupuesto">Del presupuesto</option>
        {puedeCrear && <option value="catalogo">Del catálogo</option>}
        {puedeCrear && <option value="nueva">Nueva</option>}
      </select>
      {fuente === "presupuesto" && (
        <select aria-label="Partida del presupuesto" value={id} onChange={(e) => setId(e.target.value)} style={{ ...baseInput, maxWidth: 340 }}>
          <option value="">Elige la partida…</option>
          {partidas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.numero} {p.descripcion} ({p.unidad})
            </option>
          ))}
        </select>
      )}
      {fuente === "catalogo" && (
        <select aria-label="Partida del catálogo" value={id} onChange={(e) => setId(e.target.value)} style={{ ...baseInput, maxWidth: 340 }}>
          <option value="">Elige la partida del catálogo…</option>
          {catalogo.map((p) => (
            <option key={p.id} value={p.id}>
              {p.codigo ? `${p.codigo} ` : ""}
              {p.descripcion} ({p.unidad})
            </option>
          ))}
        </select>
      )}
      {fuente === "nueva" && (
        <>
          <input aria-label="Descripción de la partida nueva" placeholder="Descripción" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} style={{ ...baseInput, width: 240 }} />
          <input aria-label="Unidad de la partida nueva" placeholder="Unidad (M3, M2, ML, UND…)" value={unidad} onChange={(e) => setUnidad(e.target.value)} style={{ ...baseInput, width: 150 }} />
        </>
      )}
      <button
        type="button"
        disabled={!listo}
        style={{ ...baseInput, cursor: listo ? "pointer" : "default", opacity: listo ? 1 : 0.5 }}
        onClick={() => {
          onAgregar(fuente === "nueva" ? { fuente, descripcion, unidad } : { fuente, id });
          setId("");
          setDescripcion("");
          setUnidad("");
        }}
      >
        + Agregar partida
      </button>
    </div>
  );
}

const td: CSSProperties = { padding: "3px 6px", verticalAlign: "top" };
const chip: CSSProperties = { border: `1px solid ${C.border}`, borderRadius: 4, padding: "2px 6px", fontSize: 12.5, background: "#f7f8fa" };
const enlace: CSSProperties = { border: "none", background: "none", color: "var(--tc-blue-500)", cursor: "pointer", padding: 0, fontSize: "inherit" };
