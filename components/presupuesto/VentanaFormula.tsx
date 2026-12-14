"use client";

import { useMemo, useState } from "react";
import type { ObjectRecord } from "../../lib/graficos/modelData";
import { cantidadConFormula, revisarFormulaMedicion, siguienteLetra } from "../../lib/presupuesto/actividadElementos";
import { fmt } from "../../lib/presupuesto/format";
import type { CampoMedible } from "../../lib/presupuesto/medicion";
import { MAX_VARIABLES_FORMULA, type FormulaMedicion } from "../../lib/presupuesto/types";
import { acceptButton, baseInput, C, Modal } from "./ui";

interface Dato {
  letra: string;
  campo: string;
}

const MUESTRA = 8;

/**
 * Floating window to measure a partida with a formula of each element's data
 * (e.g. formwork of a column: total area − 2 × section area). The person picks
 * the data (each gets a letter), writes the formula and sees each element's
 * result and the total before using it. Nothing is saved here.
 */
export default function VentanaFormula({
  titulo,
  unidad,
  campos,
  elementos,
  inicial,
  anterior,
  onUsar,
  onClose,
}: {
  titulo: string;
  unidad: string;
  /** The numeric data the elements have. */
  campos: CampoMedible[];
  /** The partida's elements read from the model (record undefined: not read). */
  elementos: { nombre: string; record: ObjectRecord | undefined }[];
  inicial?: FormulaMedicion | null;
  /** The partida's quantity now, to compare. */
  anterior?: number | null;
  onUsar: (f: FormulaMedicion) => void;
  onClose: () => void;
}) {
  const [datos, setDatos] = useState<Dato[]>(() => Object.entries(inicial?.variables ?? {}).map(([letra, campo]) => ({ letra, campo })));
  const [expresion, setExpresion] = useState(inicial?.expresion ?? "");

  const ejemplo = (campo: string) => {
    for (const e of elementos) {
      const v = e.record?.values[campo];
      if (typeof v === "number") return v;
    }
    return null;
  };

  const revision = useMemo((): { f: FormulaMedicion | null; error: string } => {
    if (!expresion.trim()) return { f: null, error: "" };
    try {
      return { f: revisarFormulaMedicion({ expresion, variables: Object.fromEntries(datos.map((d) => [d.letra, d.campo])) }), error: "" };
    } catch (err) {
      return { f: null, error: err instanceof Error ? err.message : String(err) };
    }
  }, [expresion, datos]);

  const resultados = useMemo(() => (revision.f ? elementos.map((e) => ({ nombre: e.nombre, valor: cantidadConFormula(e.record, revision.f!) })) : []), [revision.f, elementos]);
  const total = resultados.reduce((s, r) => s + (r.valor ?? 0), 0);
  const faltan = resultados.filter((r) => r.valor === null).length;

  /** A datum clicked: it gets a letter if it has none, and its letter goes into the formula. */
  function usarDato(campo: string) {
    let d = datos.find((x) => x.campo === campo);
    if (!d) {
      if (datos.length >= MAX_VARIABLES_FORMULA) return;
      const letra = siguienteLetra(datos.map((x) => x.letra));
      if (!letra) return;
      d = { letra, campo };
      setDatos((x) => [...x, d!]);
    }
    const letra = d.letra;
    setExpresion((x) => (x.trim() ? `${x.trimEnd()} ${letra}` : letra));
  }

  const etiqueta = (campo: string) => {
    const c = campos.find((x) => x.key === campo);
    return c ? `${c.label}${c.unit ? ` (${c.unit})` : ""}` : campo.split(" · ").pop() ?? campo;
  };

  return (
    <Modal
      title={`Cantidad de ${titulo}${unidad ? ` (${unidad})` : ""} con una fórmula`}
      onClose={onClose}
      width={640}
      footer={
        <div style={{ display: "flex", gap: 10, alignItems: "center", width: "100%" }}>
          {revision.f && (
            <span>
              Total <strong>{fmt(total, 2)}</strong>
              {anterior !== undefined && anterior !== null ? <span style={{ color: "var(--tc-gray-500)" }}> · antes {fmt(anterior, 2)}</span> : null}
            </span>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" style={{ ...baseInput, cursor: "pointer" }} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" style={{ ...acceptButton, padding: "6px 14px", opacity: revision.f ? 1 : 0.5 }} disabled={!revision.f} onClick={() => revision.f && onUsar(revision.f)}>
            Usar fórmula
          </button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13 }}>
        <span style={{ color: "var(--tc-gray-500)" }}>
          Para los {elementos.length} elemento(s) de la partida: la misma fórmula se usa en cada uno. Toca un dato para usarlo; cada dato recibe una letra.
        </span>
        {!campos.length ? (
          <span style={{ color: "#8a5a00" }}>No hay datos numéricos de estos elementos: selecciónalos o lee el modelo primero.</span>
        ) : (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {campos.map((c) => {
              const d = datos.find((x) => x.campo === c.key);
              const v = ejemplo(c.key);
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => usarDato(c.key)}
                  title={`${c.key} · lo tienen ${c.count} elemento(s)`}
                  style={{ border: `1px solid ${d ? "var(--tc-blue-500)" : C.border}`, background: d ? "#e8f1fb" : "#fff", borderRadius: 4, padding: "3px 8px", cursor: "pointer", fontSize: 12.5 }}
                >
                  {d ? <strong>{d.letra} = </strong> : null}
                  {etiqueta(c.key)}
                  {v !== null ? <span style={{ color: "var(--tc-gray-500)" }}> · {fmt(v, 2)}</span> : null}
                </button>
              );
            })}
          </div>
        )}
        {datos.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ color: "var(--tc-gray-500)" }}>Datos:</span>
            {datos.map((d) => (
              <span key={d.letra} style={{ background: "#f4f5f7", borderRadius: 4, padding: "2px 6px" }}>
                {d.letra} = {etiqueta(d.campo)}{" "}
                <button type="button" aria-label={`Quitar el dato ${d.letra}`} onClick={() => setDatos((x) => x.filter((y) => y.letra !== d.letra))} style={{ border: "none", background: "none", cursor: "pointer", color: "#8a1c14" }}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          Fórmula
          <input aria-label="Fórmula" value={expresion} onChange={(e) => setExpresion(e.target.value)} placeholder="A - B * 2" style={{ ...baseInput, flex: 1, fontFamily: "monospace" }} />
        </label>
        <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>Se puede usar + − * / y paréntesis. Ejemplo: 2 * (D + E) * C para el perímetro por la altura.</span>
        {revision.error && <span style={{ color: "#8a1c14" }}>{revision.error}</span>}
        {revision.f && (
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <tbody>
              {resultados.slice(0, MUESTRA).map((r, i) => (
                <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
                  <td style={{ padding: "4px 6px" }}>{r.nombre}</td>
                  <td style={{ padding: "4px 6px", textAlign: "right", color: r.valor === null ? "#8a5a00" : undefined }}>{r.valor === null ? "falta un dato" : `${fmt(r.valor, 2)} ${unidad}`}</td>
                </tr>
              ))}
              {resultados.length > MUESTRA && (
                <tr>
                  <td colSpan={2} style={{ padding: "4px 6px", color: "var(--tc-gray-500)" }}>
                    y {resultados.length - MUESTRA} elemento(s) más
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        {revision.f && faltan > 0 && <span style={{ color: "#8a5a00" }}>{faltan} elemento(s) no tienen alguno de los datos: quedan sin cantidad (no cuentan).</span>}
      </div>
    </Modal>
  );
}
