"use client";

// «Unidades constructivas» in ⚙ › «Planos de los pisos» (owner's OK of 04-12-2026, fase 2): every tower
// code of the floors with its unit (type, name and order). A code without one shows a suggestion (TR1 →
// Torre 1) to assign with a click. Only editors change them; the rest see them. Nothing is deleted.

import { useEffect, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { UnidadVista } from "../../lib/inspeccion-360/service";
import { type DatosUnidad, MAX_NOMBRE_UNIDAD, MAX_ORDEN_UNIDAD, NOMBRE_TIPO_UNIDAD, sugerenciaUnidad, TIPOS_UNIDAD, type TipoUnidad } from "../../lib/inspeccion-360/unidades";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const campo: React.CSSProperties = { ...baseInput, fontSize: 12, padding: "3px 6px", height: 26 };
const igual = (a: DatosUnidad, b: DatosUnidad) => a.tipo === b.tipo && a.nombre.trim() === b.nombre && a.orden === b.orden;

export default function UnidadesConstructivas({
  api,
  torres,
  unidades,
  error,
  puedeEditar,
  alCambiar,
}: {
  api: I360Api;
  /** The tower codes of the project's floors. */
  torres: string[];
  /** null: they could not be read (bloque 11 not run); `error` says why. */
  unidades: UnidadVista[] | null;
  error: string;
  puedeEditar: boolean;
  /** A unit was saved or removed (the parent reads them again). */
  alCambiar: () => Promise<void> | void;
}) {
  const [borradores, setBorradores] = useState<Map<string, DatosUnidad>>(new Map());
  const [guardando, setGuardando] = useState("");
  const [quitando, setQuitando] = useState("");
  const [fallo, setFallo] = useState<{ torre: string; texto: string } | null>(null);
  // A new list from the server drops the drafts that it already has.
  useEffect(() => setBorradores(new Map()), [unidades]);

  if (unidades === null)
    return (
      <Notice kind="warning" style={{ margin: "6px 0 10px" }}>
        Para agrupar los pisos por unidad constructiva, ejecute el bloque 11 del SQL de Inspección 360° en Supabase.{error ? ` (${error})` : ""}
      </Notice>
    );
  if (!torres.length) return null;
  const deCodigo = (t: string) => unidades.find((u) => u.torre === t) ?? null;
  const codigos = [...new Set([...torres, ...unidades.map((u) => u.torre)])].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));

  async function guardar(torre: string, d: DatosUnidad) {
    setGuardando(torre);
    setFallo(null);
    try {
      await api.guardarUnidad(torre, { ...d, nombre: d.nombre.trim() }, deCodigo(torre)?.version ?? 0);
      await alCambiar();
    } catch (err) {
      setFallo({ torre, texto: message(err) });
    } finally {
      setGuardando("");
    }
  }
  async function quitar(torre: string) {
    const u = deCodigo(torre);
    if (!u) return;
    setGuardando(torre);
    setFallo(null);
    try {
      await api.quitarUnidad(torre, u.version, "Quitada desde la configuración");
      setQuitando("");
      await alCambiar();
    } catch (err) {
      setFallo({ torre, texto: message(err) });
    } finally {
      setGuardando("");
    }
  }

  return (
    <div style={{ margin: "6px 0 12px", padding: 8, border: "1px solid var(--tc-gray-300)", borderRadius: 4, background: "#fafbfc" }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1d2b36" }}>Unidades constructivas</div>
      <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "1px 0 6px" }}>
        Cada código de torre de los pisos pertenece a una unidad (Torre 1, Tramo 1…); la lista de puntos agrupa los pisos por ella.
      </div>
      {codigos.map((t) => {
        const u = deCodigo(t);
        const base: DatosUnidad = u ? { tipo: u.tipo, nombre: u.nombre, orden: u.orden } : sugerenciaUnidad(t);
        const d = borradores.get(t) ?? base;
        const cambiado = !u || !igual(d, base);
        const poner = (cambio: Partial<DatosUnidad>) => setBorradores((m) => new Map(m).set(t, { ...d, ...cambio }));
        return (
          <div key={t} style={{ padding: "4px 0", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, minWidth: 44, color: "#1d2b36" }} title="Código de torre de los pisos">
                {t}
              </span>
              {puedeEditar ? (
                <>
                  <select aria-label={`Tipo de unidad de ${t}`} value={d.tipo} onChange={(e) => poner({ tipo: e.target.value as TipoUnidad })} style={{ ...campo, width: 84 }}>
                    {TIPOS_UNIDAD.map((x) => (
                      <option key={x} value={x}>
                        {NOMBRE_TIPO_UNIDAD[x]}
                      </option>
                    ))}
                  </select>
                  <input aria-label={`Nombre de la unidad de ${t}`} value={d.nombre} maxLength={MAX_NOMBRE_UNIDAD} onChange={(e) => poner({ nombre: e.target.value })} style={{ ...campo, flex: 1, minWidth: 0 }} />
                  <input
                    aria-label={`Orden de la unidad de ${t}`}
                    title="Orden en la lista (menor primero)"
                    type="number"
                    min={0}
                    max={MAX_ORDEN_UNIDAD}
                    step={1}
                    value={d.orden}
                    onChange={(e) => poner({ orden: Math.trunc(Number(e.target.value) || 0) })}
                    style={{ ...campo, width: 48, fontVariantNumeric: "tabular-nums" }}
                  />
                  {cambiado && (
                    <button style={{ ...boton, borderColor: "#0063A3", color: "#0063A3" }} disabled={guardando === t || !d.nombre.trim()} onClick={() => guardar(t, d)}>
                      {guardando === t ? "Guardando…" : u ? "Guardar" : "Asignar"}
                    </button>
                  )}
                  {u && !cambiado && (
                    <button style={{ ...boton, padding: "3px 6px", color: "#b3261e" }} title="Quitar la unidad: el código vuelve a «sin unidad» (queda en el historial)" aria-label={`Quitar la unidad de ${t}`} onClick={() => setQuitando(t)}>
                      ×
                    </button>
                  )}
                </>
              ) : (
                <span style={{ fontSize: 12, flex: 1 }}>{u ? `${u.nombre} · ${NOMBRE_TIPO_UNIDAD[u.tipo]}` : "Sin unidad"}</span>
              )}
              {!u && <span style={{ fontSize: 10.5, color: "#7a4f00", background: "#fdf1d6", border: "1px solid #f0cf8a", borderRadius: 4, padding: "0 5px", whiteSpace: "nowrap" }}>sin unidad</span>}
            </div>
            {quitando === t && u && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, margin: "4px 0 0 49px" }}>
                <span style={{ flex: 1 }}>¿Quitar «{u.nombre}»? Los pisos de {t} quedan en «Sin unidad».</span>
                <button style={{ ...boton, color: "#b3261e", borderColor: "#b3261e" }} disabled={guardando === t} onClick={() => quitar(t)}>
                  Quitar
                </button>
                <button style={boton} onClick={() => setQuitando("")}>
                  Cancelar
                </button>
              </div>
            )}
            {fallo?.torre === t && (
              <div style={{ fontSize: 11.5, color: "#b3261e", margin: "3px 0 0 49px" }} role="alert">
                {fallo.texto}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
