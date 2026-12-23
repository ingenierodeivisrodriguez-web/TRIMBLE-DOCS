"use client";

import { CSSProperties, useEffect, useMemo, useState } from "react";
import type { Programacion } from "../../lib/presupuesto/types";
import {
  agregarArbolAEdt,
  arbolPropuesto,
  campoSugerido,
  camposDeUbicacion,
  conDecisiones,
  faltaDecidir,
  faltantes,
  ubicarElementos,
  type CampoUbicacion,
  type Decision,
  type Dimension,
  type FuenteUbicacion,
  type NodoArbol,
} from "../../lib/presupuesto/ubicacionBim";
import { contenidoDelLugar, vaciarLugar } from "../../lib/presupuesto/reemplazarEdt";
import { todayIso } from "../../lib/propiedades/values";
import { EVENTO_ELEMENTOS_ACTIVIDAD, EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD, type ElementosPendientes } from "./useProgramacion";
import { acceptButton, baseInput, C, linkButton, Notice } from "./ui";
import type { ModeloLeido } from "./VisorBim";

const NOMBRE: Record<Dimension, string> = { etapa: "etapa", torre: "torre", nivel: "nivel" };

/**
 * "Analizar el modelo: ubicación y EDT": the person says where the etapa and
 * torre come from (a property of the model or a name), decides where the
 * elements without torre or level go, sees the proposed tree and adds it to
 * the EDT (nodes, activities and their elements by IFCGUID; no partidas yet).
 * When the place already holds groups or packages, the person chooses to
 * replace them (groups out, packages annulled or, if only in the AI draft,
 * removed) or to add the tree under them.
 */
export default function AnalisisModelo({
  leido,
  alcance,
  nombreAlcance,
  setProg,
  onSeleccionar,
  puedeEditar = true,
  prog,
  existentes,
}: {
  leido: ModeloLeido;
  alcance: string | null;
  nombreAlcance: string;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  onSeleccionar: (guids: string[]) => void;
  puedeEditar?: boolean;
  /** The schedule as the assistant edits it (to see what the place already holds). */
  prog?: Programacion;
  /** The packages outside the AI draft: replaced, they are annulled; the draft's own are removed. */
  existentes?: Set<string>;
}) {
  const guids = useMemo(() => leido.elementos.map((e) => e.guid).filter((g): g is string => !!g), [leido]);
  const campos = useMemo(() => camposDeUbicacion(leido.datasets, leido.registros, guids), [leido, guids]);
  const [etapa, setEtapa] = useState<FuenteUbicacion>(() => fuenteInicial(campos, "etapa"));
  const [torre, setTorre] = useState<FuenteUbicacion>(() => fuenteInicial(campos, "torre"));
  const [decisiones, setDecisiones] = useState<Partial<Record<Dimension, Decision>>>({});
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  /** Already added with these settings (a second click would repeat the nodes). */
  const [creado, setCreado] = useState(false);
  useEffect(() => setCreado(false), [etapa, torre, decisiones, leido]);
  // What the place already holds: «Reemplazar» is marked when it only has empty groups,
  // «Agregar» when it has packages (to replace them the person picks it and confirms).
  const lugar = useMemo(() => (prog ? contenidoDelLugar(prog, alcance, existentes) : null), [prog, alcance, existentes]);
  const hayAlgo = !!lugar && (lugar.grupos.length > 0 || lugar.paquetes.length > 0);
  const [modo, setModo] = useState<"reemplazar" | "agregar">(() => (lugar && lugar.paquetes.length ? "agregar" : "reemplazar"));
  useEffect(() => {
    setModo(lugar && lugar.paquetes.length ? "agregar" : "reemplazar");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alcance]);
  const reemplaza = hayAlgo && modo === "reemplazar";
  const [confirmar, setConfirmar] = useState(false);
  useEffect(() => setConfirmar(false), [modo, alcance, creado]);
  const donde = alcance ? `dentro de ${nombreAlcance}` : "en la raíz";

  const ubicados = useMemo(() => ubicarElementos(leido.elementos, leido.nivelDe, leido.registros, { etapa, torre }), [leido, etapa, torre]);
  const falta = faltantes(ubicados);
  const pendientes = faltaDecidir(ubicados, decisiones);
  const { ubicados: finales, excluidos } = useMemo(() => conDecisiones(ubicados, decisiones), [ubicados, decisiones]);
  const arbol = useMemo(() => arbolPropuesto(finales, leido.niveles), [finales, leido.niveles]);
  const sinGuid = leido.elementos.length - ubicados.length;
  const esperan = ubicados.filter((u) => pendientes.some((d) => u[d] === null)).length;

  /** The values already in use for a dimension (to place the missing ones there). */
  const valoresDe = (d: Dimension) => [...new Set(ubicados.map((u) => u[d]).filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

  function crear() {
    // With packages in the place, replacing them asks first (they are listed).
    if (reemplaza && lugar && lugar.paquetes.length && !confirmar) {
      setConfirmar(true);
      return;
    }
    let vaciado: Exclude<ReturnType<typeof vaciarLugar>, { error: string }> | null = null;
    let r: ReturnType<typeof agregarArbolAEdt> | null = null;
    if (prog) {
      // Worked out from the schedule on screen, then put in whole (the draft only changes here).
      let base = prog;
      if (reemplaza) {
        const v = vaciarLugar(prog, alcance, existentes, todayIso());
        if ("error" in v) {
          setNota({ kind: "error", texto: v.error });
          return;
        }
        vaciado = v;
        base = v.prog;
      }
      const hecho = agregarArbolAEdt(base, arbol, alcance);
      r = hecho;
      setProg(() => hecho.prog);
    } else {
      setProg((x) => {
        r = agregarArbolAEdt(x, arbol, alcance);
        return r.prog;
      });
    }
    if (!r) return;
    setCreado(true);
    setConfirmar(false);
    const res = r as ReturnType<typeof agregarArbolAEdt>;
    const v = vaciado as Exclude<ReturnType<typeof vaciarLugar>, { error: string }> | null;
    if (v?.quitados.length) window.dispatchEvent(new CustomEvent(EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD, { detail: v.quitados }));
    const detalle: ElementosPendientes = Object.fromEntries(res.elementosPorActividad);
    window.dispatchEvent(new CustomEvent(EVENTO_ELEMENTOS_ACTIVIDAD, { detail: detalle }));
    const ligados = [...res.elementosPorActividad.values()].reduce((s, l) => s + l.length, 0);
    const antes = v
      ? [
          v.gruposQuitados ? `se quitaron ${v.gruposQuitados} grupo(s)` : "",
          v.anulados.length ? `${v.anulados.length} paquete(s) pasaron a anulados` : "",
          v.quitados.length ? `se quitaron ${v.quitados.length} paquete(s) que solo estaban en el borrador` : "",
        ].filter(Boolean)
      : [];
    setNota({
      kind: "info",
      texto: `${antes.length ? `Reemplazo ${donde}: ${antes.join(", ")}. ` : ""}Se agregaron ${res.nodos} nodo(s) y ${res.actividades} actividad(es) ${alcance ? `dentro de ${nombreAlcance}` : "a la EDT"}. Nada cambia en la programación hasta «Autorizar cambios»; al guardar se ligan sus ${ligados.toLocaleString("es-CO")} elemento(s) del modelo. Las partidas de cada actividad se asignan en el paso 2.`,
    });
  }

  return (
    <div>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>1. Analizar el modelo: ubicación y EDT</div>
      <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5, marginBottom: 6 }}>
        El nivel sale del modelo ({leido.origen === "propiedades" ? "de sus propiedades" : "agrupado por altura"}) y el sistema de la clase de cada elemento. La etapa y la torre salen de una propiedad o las escribes tú.
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <ElegirFuente titulo="Etapa" valor={etapa} campos={campos} onChange={setEtapa} />
        <ElegirFuente titulo="Torre" valor={torre} campos={campos} onChange={setTorre} />
      </div>

      {(["etapa", "torre", "nivel"] as Dimension[])
        .filter((d) => falta[d] > 0)
        .map((d) => {
          const dec = decisiones[d];
          const sin = ubicados.filter((u) => u[d] === null).map((u) => u.elemento.guid!);
          return (
            <Notice key={d} kind={pendientes.includes(d) ? "warning" : "info"} style={{ marginTop: 8 }}>
              <div>
                <strong>
                  {falta[d].toLocaleString("es-CO")} elemento(s) sin {NOMBRE[d]}.
                </strong>{" "}
                Decide dónde van antes de crear la EDT.{" "}
                <button type="button" style={enlace} onClick={() => onSeleccionar(sin)}>
                  Verlos en el modelo
                </button>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 4 }}>
                <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <input
                    type="radio"
                    name={`decision-${d}`}
                    aria-label={`Poner los elementos sin ${NOMBRE[d]} en ${d === "nivel" ? "un" : "una"} ${NOMBRE[d]}`}
                    checked={dec?.tipo === "asignar"}
                    onChange={() => setDecisiones((x) => ({ ...x, [d]: { tipo: "asignar", valor: valoresDe(d)[0] ?? "" } }))}
                  />
                  Ponerlos en
                </label>
                <input
                  list={`valores-${d}`}
                  aria-label={`${NOMBRE[d]} para los elementos sin ${NOMBRE[d]}`}
                  value={dec?.tipo === "asignar" ? dec.valor : ""}
                  placeholder={`Escribe o elige ${d === "etapa" ? "la" : d === "torre" ? "la" : "el"} ${NOMBRE[d]}`}
                  onChange={(e) => setDecisiones((x) => ({ ...x, [d]: { tipo: "asignar", valor: e.target.value } }))}
                  style={{ ...baseInput, width: 180 }}
                />
                <datalist id={`valores-${d}`}>
                  {valoresDe(d).map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
                <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
                  <input type="radio" name={`decision-${d}`} aria-label={`Dejar fuera de la EDT los elementos sin ${NOMBRE[d]}`} checked={dec?.tipo === "excluir"} onChange={() => setDecisiones((x) => ({ ...x, [d]: { tipo: "excluir" } }))} />
                  Dejarlos fuera de la EDT
                </label>
              </div>
            </Notice>
          );
        })}

      <div style={{ marginTop: 8, fontSize: 12.5, color: "var(--tc-gray-500)" }}>
        Árbol propuesto: {finales.length.toLocaleString("es-CO")} elemento(s)
        {esperan ? ` · ${esperan.toLocaleString("es-CO")} esperan tu decisión` : ""}
        {excluidos - esperan > 0 ? ` · ${(excluidos - esperan).toLocaleString("es-CO")} fuera por decisión` : ""}
        {sinGuid ? ` · ${sinGuid.toLocaleString("es-CO")} sin IFCGUID (no se pueden ligar)` : ""}
      </div>
      <div style={{ maxHeight: 260, overflow: "auto", border: `1px solid ${C.border}`, borderRadius: 4, padding: "4px 6px", marginTop: 4, fontSize: 13 }}>
        {arbol.length === 0 ? (
          <span style={{ color: "var(--tc-gray-500)" }}>Sin elementos para la EDT.</span>
        ) : (
          arbol.map((n) => <Rama key={n.clave} n={n} prof={0} abiertos={abiertos} setAbiertos={setAbiertos} onSeleccionar={onSeleccionar} />)
        )}
      </div>
      {hayAlgo && lugar && puedeEditar && (
        <fieldset style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: "6px 10px", marginTop: 8, fontSize: 13 }} aria-label="Qué hacer con lo que ya tiene la EDT">
          <legend style={{ fontSize: 12.5, padding: "0 4px" }}>
            La EDT ya tiene algo {donde}: {resumenLugar(lugar)}
          </legend>
          <label style={{ display: "flex", gap: 6, alignItems: "baseline", cursor: "pointer" }}>
            <input type="radio" name="modo-edt-modelo" checked={modo === "reemplazar"} onChange={() => setModo("reemplazar")} />
            <span>
              <b>{alcance ? `Reemplazar lo que tiene ${nombreAlcance}` : "Reemplazar la EDT actual"}</b>
              <span style={{ color: "var(--tc-gray-500)" }}>
                {" "}
                — sus grupos se quitan{lugar.aAnular.length ? " y sus paquetes pasan a anulados (quedan con su historial en «Más» › paquetes anulados)" : ""}
                {lugar.delBorrador.length ? "; los paquetes creados en este borrador se quitan" : ""}.
              </span>
            </span>
          </label>
          <label style={{ display: "flex", gap: 6, alignItems: "baseline", cursor: "pointer", marginTop: 2 }}>
            <input type="radio" name="modo-edt-modelo" checked={modo === "agregar"} onChange={() => setModo("agregar")} />
            <span>
              <b>{alcance ? `Agregar dentro de ${nombreAlcance}` : "Agregar a la EDT actual"}</b>
              <span style={{ color: "var(--tc-gray-500)" }}> — lo que ya tiene no cambia; el árbol del modelo va debajo.</span>
            </span>
          </label>
        </fieldset>
      )}
      {confirmar && lugar && (
        <Notice kind="warning" style={{ marginTop: 6 }}>
          <div>
            <strong>¿Reemplazar {alcance ? `lo que tiene ${nombreAlcance}` : "la EDT actual"}?</strong>{" "}
            {lugar.aAnular.length > 0 && (
              <>
                Pasarán a anulados {lugar.aAnular.length} paquete(s)
                {lugar.aAnular.some((a) => a.asignaciones.length) ? ` (${lugar.aAnular.filter((a) => a.asignaciones.length).length} con partidas: su % queda libre)` : ""}: {listaCorta(lugar.aAnular.map((a) => a.nombre))}.{" "}
              </>
            )}
            {lugar.delBorrador.length > 0 && <>Se quitarán {lugar.delBorrador.length} paquete(s) creados en este borrador: {listaCorta(lugar.delBorrador.map((a) => a.nombre))}. </>}
            Nada cambia en la programación hasta «Autorizar cambios», y «Descartar» lo deshace.
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
            <button type="button" style={{ ...acceptButton, padding: "4px 12px" }} onClick={crear}>
              Sí, reemplazar
            </button>
            <button type="button" style={linkButton} onClick={() => setConfirmar(false)}>
              Cancelar
            </button>
          </div>
        </Notice>
      )}
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
        <button
          type="button"
          style={{ ...acceptButton, padding: "6px 12px", opacity: pendientes.length || !arbol.length || !puedeEditar || creado || confirmar ? 0.5 : 1 }}
          disabled={pendientes.length > 0 || !arbol.length || !puedeEditar || creado || confirmar}
          title={
            creado
              ? "Ya se creó. Cambia la etapa, la torre o una decisión para volver a crearla."
              : pendientes.length
                ? `Falta decidir dónde van los elementos sin ${pendientes.map((d) => NOMBRE[d]).join(" ni ")}.`
                : reemplaza
                  ? "Quita lo que hay en ese lugar y pone estos nodos y actividades (en el borrador IA)"
                  : "Agrega estos nodos y actividades a la EDT (lo que ya tiene no cambia)"
          }
          onClick={crear}
        >
          {reemplaza ? "Reemplazar con la EDT del modelo" : "Crear la EDT desde el modelo"}
        </button>
        <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
          {alcance ? `Dentro de ${nombreAlcance}.` : "En la raíz de la EDT."} {reemplaza ? "Reemplaza lo que hay ahí." : "Lo que ya tiene la EDT no cambia."}
        </span>
      </div>
      {nota && (
        <Notice kind={nota.kind} style={{ marginTop: 6 }}>
          {nota.texto}
        </Notice>
      )}
    </div>
  );
}

/** «2 grupos (CONTRUCCION, SDSSD), sin paquetes activos» */
function resumenLugar(l: ReturnType<typeof contenidoDelLugar>): string {
  const grupos = l.grupos.length ? `${l.grupos.length} grupo(s)${l.primeros.length ? ` (${listaCorta(l.primeros.map((n) => n.nombre))})` : ""}` : "";
  const paquetes = l.paquetes.length ? `${l.paquetes.length} paquete(s) activo(s)` : "sin paquetes activos";
  return grupos ? `${grupos}, ${paquetes}.` : `${paquetes}.`;
}

/** The first names and how many more. */
function listaCorta(nombres: string[], max = 6): string {
  return nombres.length > max ? `${nombres.slice(0, max).join(", ")} y ${nombres.length - max} más` : nombres.join(", ");
}

function fuenteInicial(campos: CampoUbicacion[], d: "etapa" | "torre"): FuenteUbicacion {
  const k = campoSugerido(campos, d);
  return k ? { tipo: "propiedad", campo: k } : { tipo: "ninguna" };
}

function ElegirFuente({ titulo, valor, campos, onChange }: { titulo: string; valor: FuenteUbicacion; campos: CampoUbicacion[]; onChange: (f: FuenteUbicacion) => void }) {
  const sel = valor.tipo === "propiedad" ? `p:${valor.campo}` : valor.tipo;
  const campo = valor.tipo === "propiedad" ? campos.find((c) => c.key === valor.campo) : undefined;
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12.5, minWidth: 240 }}>
      {titulo}
      <select
        aria-label={titulo}
        value={sel}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "ninguna" ? { tipo: "ninguna" } : v === "fija" ? { tipo: "fija", valor: "" } : { tipo: "propiedad", campo: v.slice(2) });
        }}
        style={baseInput}
      >
        <option value="ninguna">Sin {titulo.toLowerCase()} (no se usa)</option>
        <option value="fija">Escribir un nombre para todo el modelo…</option>
        {campos.map((c) => (
          <option key={c.key} value={`p:${c.key}`}>
            Propiedad: {c.label} ({c.valores.length} valor{c.valores.length === 1 ? "" : "es"})
          </option>
        ))}
      </select>
      {valor.tipo === "fija" && (
        <input aria-label={`Nombre de la ${titulo.toLowerCase()}`} value={valor.valor} placeholder={`p. ej. ${titulo} 1`} onChange={(e) => onChange({ tipo: "fija", valor: e.target.value })} style={baseInput} />
      )}
      {campo && <span style={{ color: "var(--tc-gray-500)" }}>{campo.valores.slice(0, 6).join(", ") + (campo.valores.length > 6 ? "…" : "")}</span>}
    </label>
  );
}

const ICONO: Record<string, string> = { etapa: "Etapa", torre: "Torre", nivel: "Nivel", sistema: "Sistema" };

function Rama({ n, prof, abiertos, setAbiertos, onSeleccionar }: { n: NodoArbol; prof: number; abiertos: Set<string>; setAbiertos: (f: (s: Set<string>) => Set<string>) => void; onSeleccionar: (guids: string[]) => void }) {
  const abierto = prof < 2 || abiertos.has(n.clave);
  const alternar = () =>
    setAbiertos((s) => {
      const x = new Set(s);
      if (x.has(n.clave)) x.delete(n.clave);
      else x.add(n.clave);
      return x;
    });
  const tieneHijos = n.hijos.length > 0 || n.actividades.length > 0;
  return (
    <div style={{ marginLeft: prof ? 14 : 0 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "baseline", padding: "1px 0" }}>
        <button type="button" onClick={alternar} disabled={!tieneHijos || prof < 2} aria-label={abierto ? "Cerrar" : "Abrir"} style={{ border: "none", background: "none", width: 14, padding: 0, cursor: "pointer", color: "var(--tc-gray-500)" }}>
          {tieneHijos ? (abierto ? "▾" : "▸") : ""}
        </button>
        <span style={{ fontSize: 11, color: "var(--tc-gray-500)", minWidth: 46 }}>{ICONO[n.tipo]}</span>
        <strong style={{ fontWeight: n.tipo === "sistema" ? 500 : 600 }}>{n.nombre}</strong>
        <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>· {n.elementos.toLocaleString("es-CO")} elem.</span>
      </div>
      {abierto && (
        <>
          {n.hijos.map((h) => (
            <Rama key={h.clave} n={h} prof={prof + 1} abiertos={abiertos} setAbiertos={setAbiertos} onSeleccionar={onSeleccionar} />
          ))}
          {n.actividades.map((a) => (
            <div key={a.nombre} style={{ marginLeft: 34, display: "flex", gap: 6, alignItems: "baseline" }}>
              <span style={{ fontSize: 11, color: "var(--tc-gray-500)", minWidth: 46 }}>Actividad</span>
              <button type="button" style={enlace} title="Seleccionar sus elementos en el modelo" onClick={() => onSeleccionar(a.elementos.map((e) => e.guid!).filter(Boolean))}>
                {a.nombre}
              </button>
              <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>· {a.elementos.length.toLocaleString("es-CO")}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

const enlace: CSSProperties = { border: "none", background: "none", color: "var(--tc-blue-500)", cursor: "pointer", padding: 0, fontSize: "inherit" };
