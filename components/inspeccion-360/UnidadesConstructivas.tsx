"use client";

// «Unidades constructivas» in ⚙ › «Planos de los pisos» (owner's correction of 07-12-2026, bloque 12): the
// project's phases, stages, stretches or sectors, above the towers (unit › tower › floor). Two parts: the
// units (type, name, order) and the towers of the floors (each code's name and the unit it belongs to).
// Only editors change them; the rest see them. Nothing is deleted.

import { useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { TorreVista, UnidadesYTorres, UnidadVista } from "../../lib/inspeccion-360/service";
import {
  type DatosTorre,
  type DatosUnidad,
  MAX_NOMBRE_TORRE,
  MAX_NOMBRE_UNIDAD,
  MAX_ORDEN_UNIDAD,
  NOMBRE_TIPO_UNIDAD,
  sugerenciaTorre,
  sugerenciaUnidad,
  TIPOS_UNIDAD,
  type TipoUnidad,
  unidadDeTorre,
} from "../../lib/inspeccion-360/unidades";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const botonAzul: React.CSSProperties = { ...boton, border: "1px solid #0063A3", color: "#0063A3" };
const campo: React.CSSProperties = { ...baseInput, fontSize: 12, padding: "3px 6px", height: 26 };
const subtitulo: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#3b4b57", margin: "8px 0 1px" };
const ayuda: React.CSSProperties = { fontSize: 11.5, color: "var(--tc-gray-500)", margin: "1px 0 4px" };
const chipSinUnidad: React.CSSProperties = { fontSize: 10.5, color: "#7a4f00", background: "#fdf1d6", border: "1px solid #f0cf8a", borderRadius: 4, padding: "0 5px", whiteSpace: "nowrap" };
const igualUnidad = (a: DatosUnidad, b: DatosUnidad) => a.tipo === b.tipo && a.nombre.trim() === b.nombre && a.orden === b.orden;
const igualTorre = (a: DatosTorre, b: DatosTorre) => a.nombre.trim() === b.nombre && a.unidad === b.unidad;
const porCodigo = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/** Type, name and order of a unit (the same fields to create and to change one). */
function CamposUnidad({ d, poner, etiqueta }: { d: DatosUnidad; poner: (c: Partial<DatosUnidad>) => void; etiqueta: string }) {
  return (
    <>
      <select aria-label={`Tipo de ${etiqueta}`} value={d.tipo} onChange={(e) => poner({ tipo: e.target.value as TipoUnidad })} style={{ ...campo, width: 80 }}>
        {TIPOS_UNIDAD.map((x) => (
          <option key={x} value={x}>
            {NOMBRE_TIPO_UNIDAD[x]}
          </option>
        ))}
      </select>
      <input aria-label={`Nombre de ${etiqueta}`} value={d.nombre} maxLength={MAX_NOMBRE_UNIDAD} onChange={(e) => poner({ nombre: e.target.value })} style={{ ...campo, flex: 1, minWidth: 0 }} />
      <input
        aria-label={`Orden de ${etiqueta}`}
        title="Orden en las listas (menor primero)"
        type="number"
        min={0}
        max={MAX_ORDEN_UNIDAD}
        step={1}
        value={d.orden}
        onChange={(e) => poner({ orden: Math.trunc(Number(e.target.value) || 0) })}
        style={{ ...campo, width: 48, fontVariantNumeric: "tabular-nums" }}
      />
    </>
  );
}

export default function UnidadesConstructivas({
  api,
  torres,
  datos,
  error,
  puedeEditar,
  alCambiar,
}: {
  api: I360Api;
  /** The tower codes of the project's floors. */
  torres: string[];
  /** null: they could not be read (bloque 12 not run); `error` says why. */
  datos: UnidadesYTorres | null;
  error: string;
  puedeEditar: boolean;
  /** A unit or tower was saved or a unit removed (the parent reads them again). */
  alCambiar: () => Promise<void> | void;
}) {
  const [borradores, setBorradores] = useState<Map<string, DatosUnidad>>(new Map());
  const [borradoresTorre, setBorradoresTorre] = useState<Map<string, DatosTorre>>(new Map());
  const [nueva, setNueva] = useState<DatosUnidad | null>(null);
  const [guardando, setGuardando] = useState("");
  const [quitando, setQuitando] = useState("");
  const [fallo, setFallo] = useState<{ donde: string; texto: string } | null>(null);

  if (datos === null)
    return (
      <Notice kind="warning" style={{ margin: "6px 0 10px" }}>
        Para agrupar las torres por unidad constructiva (etapa, fase, tramo), ejecute el bloque 12 del SQL de Inspección 360° en Supabase.{error ? ` (${error})` : ""}
      </Notice>
    );
  if (!torres.length) return null;
  const { unidades } = datos;
  const torreDe = (t: string): TorreVista | null => datos.torres.find((x) => x.torre === t) ?? null;
  const torresDeUnidad = (clave: string) => torres.filter((t) => unidadDeTorre(torreDe(t), unidades) === clave).sort(porCodigo);
  const codigos = [...new Set(torres)].sort(porCodigo);

  // Only the row just saved drops its draft: the other rows keep what the person changed and has not saved yet.
  const sinBorrador = <K,>(m: Map<K, unknown>, k: K) => {
    const n = new Map(m);
    n.delete(k);
    return n as never;
  };
  async function trabajar(donde: string, accion: () => Promise<unknown>, hecho?: () => void) {
    setGuardando(donde);
    setFallo(null);
    try {
      await accion();
      hecho?.();
      await alCambiar();
      return true;
    } catch (err) {
      setFallo({ donde, texto: message(err) });
      return false;
    } finally {
      setGuardando("");
    }
  }
  const crear = async (d: DatosUnidad) => {
    if (await trabajar("nueva", () => api.guardarUnidad(null, { ...d, nombre: d.nombre.trim() }, 0))) setNueva(null);
  };
  const guardarUnidad = (u: UnidadVista, d: DatosUnidad) =>
    trabajar(u.clave, () => api.guardarUnidad(u.clave, { ...d, nombre: d.nombre.trim() }, u.version), () => setBorradores((m) => sinBorrador(m, u.clave)));
  const quitarUnidad = async (u: UnidadVista) => {
    const hecho = () => {
      setBorradores((m) => sinBorrador(m, u.clave));
      setQuitando("");
    };
    await trabajar(u.clave, () => api.quitarUnidad(u.clave, u.version, "Quitada desde la configuración"), hecho);
  };
  const guardarTorre = (t: string, d: DatosTorre) =>
    trabajar(`t:${t}`, () => api.guardarTorre(t, { ...d, nombre: d.nombre.trim() }, torreDe(t)?.version ?? 0), () => setBorradoresTorre((m) => sinBorrador(m, t)));
  const mensaje = (donde: string, margen = 0) =>
    fallo?.donde === donde && (
      <div style={{ fontSize: 11.5, color: "#b3261e", margin: `3px 0 0 ${margen}px` }} role="alert">
        {fallo.texto}
      </div>
    );

  return (
    <div style={{ margin: "6px 0 12px", padding: 8, border: "1px solid var(--tc-gray-300)", borderRadius: 4, background: "#fafbfc" }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1d2b36" }}>Unidades constructivas</div>
      <div style={ayuda}>
        Las fases, etapas, tramos o sectores del proyecto. Cada unidad agrupa una o varias torres, y las listas van <b>Unidad › Torre › Piso</b>.
      </div>

      {/* ------------------------------------------------ the units */}
      {unidades.length === 0 && !nueva && <div style={{ fontSize: 12, color: "var(--tc-gray-500)", padding: "2px 0 4px" }}>Todavía no hay unidades constructivas.</div>}
      {unidades.map((u) => {
        const base: DatosUnidad = { tipo: u.tipo, nombre: u.nombre, orden: u.orden };
        const d = borradores.get(u.clave) ?? base;
        const cambiado = !igualUnidad(d, base);
        const suyas = torresDeUnidad(u.clave);
        const nombres = suyas.map((t) => (torreDe(t)?.nombre ? `${torreDe(t)!.nombre} (${t})` : t)).join(", ");
        return (
          <div key={u.clave} style={{ padding: "4px 0", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {puedeEditar ? (
                <>
                  <CamposUnidad d={d} poner={(c) => setBorradores((m) => new Map(m).set(u.clave, { ...d, ...c }))} etiqueta={`la unidad ${u.nombre}`} />
                  {cambiado ? (
                    <button style={botonAzul} disabled={guardando === u.clave || !d.nombre.trim()} onClick={() => guardarUnidad(u, d)}>
                      {guardando === u.clave ? "Guardando…" : "Guardar"}
                    </button>
                  ) : (
                    <button style={{ ...boton, padding: "3px 6px", color: "#b3261e" }} title="Quitar la unidad: sus torres quedan sin unidad (queda en el historial)" aria-label={`Quitar la unidad ${u.nombre}`} onClick={() => setQuitando(u.clave)}>
                      ×
                    </button>
                  )}
                </>
              ) : (
                <span style={{ fontSize: 12, flex: 1 }}>
                  <b>{u.nombre}</b> · {NOMBRE_TIPO_UNIDAD[u.tipo]}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "2px 0 0 2px" }}>
              {suyas.length ? (
                <>
                  🏢 {suyas.length} torre{suyas.length === 1 ? "" : "s"}: {nombres}
                </>
              ) : (
                "Sin torres todavía: escójala en la torre, abajo."
              )}
            </div>
            {quitando === u.clave && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, margin: "4px 0 0" }}>
                <span style={{ flex: 1 }}>
                  ¿Quitar «{u.nombre}»?{suyas.length ? ` ${suyas.length === 1 ? "Su torre queda" : "Sus torres quedan"} sin unidad.` : ""}
                </span>
                <button style={{ ...boton, color: "#b3261e", border: "1px solid #b3261e" }} disabled={guardando === u.clave} onClick={() => quitarUnidad(u)}>
                  Quitar
                </button>
                <button style={boton} onClick={() => setQuitando("")}>
                  Cancelar
                </button>
              </div>
            )}
            {mensaje(u.clave)}
          </div>
        );
      })}
      {puedeEditar &&
        (nueva ? (
          <div style={{ padding: "5px 0 4px", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <CamposUnidad d={nueva} poner={(c) => setNueva({ ...nueva, ...c })} etiqueta="la nueva unidad" />
              <button style={botonAzul} disabled={guardando === "nueva" || !nueva.nombre.trim()} onClick={() => crear(nueva)}>
                {guardando === "nueva" ? "Creando…" : "Crear"}
              </button>
              <button style={boton} onClick={() => setNueva(null)}>
                Cancelar
              </button>
            </div>
            {mensaje("nueva")}
          </div>
        ) : (
          <button style={{ ...boton, marginTop: 4 }} onClick={() => setNueva(sugerenciaUnidad(unidades))}>
            + Nueva unidad
          </button>
        ))}

      {/* ------------------------------------------------ the towers */}
      <div style={subtitulo}>Torres de los pisos</div>
      <div style={ayuda}>Cada código de torre con su nombre y la unidad constructiva a la que pertenece.</div>
      {codigos.map((t) => {
        const actual = torreDe(t);
        const base: DatosTorre = { nombre: actual?.nombre ?? sugerenciaTorre(t), unidad: unidadDeTorre(actual, unidades) };
        const d = borradoresTorre.get(t) ?? base;
        const cambiado = !actual || !igualTorre(d, base);
        const poner = (c: Partial<DatosTorre>) => setBorradoresTorre((m) => new Map(m).set(t, { ...d, ...c }));
        const unidad = unidades.find((u) => u.clave === base.unidad);
        return (
          <div key={t} style={{ padding: "4px 0", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, minWidth: 44, color: "#1d2b36" }} title="Código de torre de los pisos">
                {t}
              </span>
              {puedeEditar ? (
                <>
                  <input aria-label={`Nombre de la torre ${t}`} value={d.nombre} maxLength={MAX_NOMBRE_TORRE} onChange={(e) => poner({ nombre: e.target.value })} style={{ ...campo, flex: "1 1 100px", minWidth: 90 }} />
                  <select aria-label={`Unidad constructiva de la torre ${t}`} value={d.unidad ?? ""} onChange={(e) => poner({ unidad: e.target.value || null })} style={{ ...campo, flex: "1 1 110px", minWidth: 100, width: "auto" }}>
                    <option value="">Sin unidad</option>
                    {unidades.map((u) => (
                      <option key={u.clave} value={u.clave}>
                        {u.nombre}
                      </option>
                    ))}
                  </select>
                  {cambiado && (
                    <button style={botonAzul} disabled={guardando === `t:${t}` || !d.nombre.trim()} onClick={() => guardarTorre(t, d)}>
                      {guardando === `t:${t}` ? "Guardando…" : "Guardar"}
                    </button>
                  )}
                </>
              ) : (
                <span style={{ fontSize: 12, flex: 1 }}>
                  {actual?.nombre ?? t}
                  {unidad ? ` · ${unidad.nombre}` : ""}
                </span>
              )}
              {!puedeEditar && !base.unidad && <span style={chipSinUnidad}>sin unidad</span>}
            </div>
            {mensaje(`t:${t}`, 49)}
          </div>
        );
      })}
    </div>
  );
}
