"use client";

import { CSSProperties, useMemo, useState } from "react";
import { fmt } from "../../lib/presupuesto/format";
import { AIU_INICIAL, compararPies, pieAiu, redondearPie, REDONDEOS, type OpcionesAiu, type Redondeo } from "../../lib/presupuesto/piePlantillas";
import type { FilaPie, Subpresupuesto } from "../../lib/presupuesto/types";
import { C, Modal, NumInput } from "./ui";

type Modo = "aiu" | "redondear";

/**
 * Footer templates: the AIU of Colombian contracts (VAT on the profit) or
 * rounding the current footer. Shows the new values and how much the total
 * changes; nothing changes until the person applies it.
 */
export default function PlantillaPie({
  subpresupuestos,
  spId,
  cdPorSp,
  fgg,
  onAplicar,
  onClose,
}: {
  subpresupuestos: Subpresupuesto[];
  spId: string;
  /** Direct cost of each subbudget, to show the change in every total. */
  cdPorSp: Map<string, number>;
  fgg: number;
  /** New footer by subbudget id. */
  onAplicar: (pies: Map<string, FilaPie[]>) => void;
  onClose: () => void;
}) {
  const [modo, setModo] = useState<Modo>("aiu");
  const [o, setO] = useState<OpcionesAiu>(AIU_INICIAL);
  const [redondeo, setRedondeo] = useState<Redondeo>(0);
  const [todos, setTodos] = useState(false);
  const sp = subpresupuestos.find((s) => s.id === spId)!;

  // The footer each affected subbudget would get.
  const propuesta = useMemo(() => {
    const out = new Map<string, FilaPie[]>();
    for (const s of todos ? subpresupuestos : [sp]) out.set(s.id, modo === "aiu" ? pieAiu(o) : redondearPie(s.pie, redondeo));
    return out;
  }, [todos, subpresupuestos, sp, modo, o, redondeo]);

  const comparaciones = useMemo(
    () =>
      [...propuesta].map(([id, pie]) => {
        const s = subpresupuestos.find((x) => x.id === id)!;
        return { sp: s, ...compararPies(s.pie, pie, { cd: cdPorSp.get(id) ?? 0, fgg }) };
      }),
    [propuesta, subpresupuestos, cdPorSp, fgg]
  );
  const actual = comparaciones.find((c) => c.sp.id === spId)!;
  const antes = comparaciones.reduce((t, c) => t + c.antes, 0);
  const despues = comparaciones.reduce((t, c) => t + c.despues, 0);
  const diferencia = Math.round((despues - antes) * 100) / 100;
  const errores = comparaciones.flatMap((c) => c.errores.map((e) => `${c.sp.nombre} · ${e}`));
  const set = (patch: Partial<OpcionesAiu>) => setO((x) => ({ ...x, ...patch }));

  return (
    <Modal
      title="Plantillas del pie"
      onClose={onClose}
      width={760}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" style={btn} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            style={{ ...btn, background: "#0063a3", borderColor: "#0063a3", color: "#fff", fontWeight: 600 }}
            disabled={errores.length > 0}
            onClick={() => onAplicar(propuesta)}
          >
            {todos ? `Aplicar a los ${subpresupuestos.length} subpresupuestos` : "Aplicar a este subpresupuesto"}
          </button>
        </div>
      }
    >
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, fontSize: 13.5 }}>
        <div role="radiogroup" aria-label="Plantilla" style={{ display: "flex", gap: 18 }}>
          <label>
            <input type="radio" checked={modo === "aiu"} onChange={() => setModo("aiu")} /> AIU (Colombia): administración, imprevistos, utilidad e IVA sobre la utilidad
          </label>
          <label>
            <input type="radio" checked={modo === "redondear"} onChange={() => setModo("redondear")} /> Solo redondear el pie actual
          </label>
        </div>

        {modo === "aiu" ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
            <Campo texto="Administración %">
              {o.adminDesdeGastos ? (
                <span style={{ color: "var(--tc-gray-500)" }}>Gastos generales ({(fgg * 100).toFixed(2)}%)</span>
              ) : (
                <NumInput value={o.administracion} onCommit={(v) => v !== null && v >= 0 && set({ administracion: v })} ariaLabel="Administración %" style={num} />
              )}
            </Campo>
            <Campo texto="Imprevistos %">
              <NumInput value={o.imprevistos} onCommit={(v) => v !== null && v >= 0 && set({ imprevistos: v })} ariaLabel="Imprevistos %" style={num} />
            </Campo>
            <Campo texto="Utilidad %">
              <NumInput value={o.utilidad} onCommit={(v) => v !== null && v >= 0 && set({ utilidad: v })} ariaLabel="Utilidad %" style={num} />
            </Campo>
            <Campo texto="IVA sobre la utilidad %">
              <NumInput value={o.iva} onCommit={(v) => v !== null && v >= 0 && set({ iva: v })} ariaLabel="IVA %" style={num} />
            </Campo>
            <label style={{ gridColumn: "1 / -1" }}>
              <input type="checkbox" checked={o.adminDesdeGastos} onChange={(e) => set({ adminDesdeGastos: e.target.checked })} /> La administración sale de la hoja de gastos generales
              (costo directo × FGG) en lugar de un porcentaje
            </label>
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <Campo texto="Redondear cada valor del pie">
            <select
              value={modo === "aiu" ? o.redondeo : redondeo}
              onChange={(e) => (modo === "aiu" ? set({ redondeo: Number(e.target.value) as Redondeo }) : setRedondeo(Number(e.target.value) as Redondeo))}
              aria-label="Redondeo"
              style={{ ...num, width: 220, textAlign: "left" }}
            >
              {REDONDEOS.map((r) => (
                <option key={r.valor} value={r.valor}>
                  {r.texto}
                </option>
              ))}
            </select>
          </Campo>
          {subpresupuestos.length > 1 && (
            <label>
              <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Aplicar a todos los subpresupuestos ({subpresupuestos.length})
            </label>
          )}
        </div>

        <table style={{ borderCollapse: "collapse", width: "100%", fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr style={{ background: "#f3f4f6" }}>
              <th style={th}>Variable</th>
              <th style={th}>Descripción</th>
              <th style={th}>Fórmula</th>
              <th style={{ ...th, textAlign: "right" }}>Valor ({sp.nombre})</th>
            </tr>
          </thead>
          <tbody>
            {actual.filas.map(({ fila, valor, error }) => (
              <tr key={fila.variable} style={{ fontWeight: fila.resaltar ? 700 : 400 }}>
                <td style={td}>{fila.variable}</td>
                <td style={td}>{fila.descripcion}</td>
                <td style={{ ...td, fontFamily: "Consolas, monospace", fontSize: 12 }}>{fila.formula}</td>
                <td style={{ ...td, textAlign: "right", color: error ? "#8a1c14" : undefined }}>{error ?? (valor !== null ? fmt(valor) : "")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div
          role="status"
          style={{ padding: "8px 12px", borderRadius: 4, border: `1px solid ${diferencia === 0 ? C.border : "#f0c98a"}`, background: diferencia === 0 ? "#f6f7f9" : "#fff8ec" }}
        >
          {errores.length ? (
            <span style={{ color: "#8a1c14" }}>Hay fórmulas con error: {errores.join(" · ")}</span>
          ) : (
            <>
              {todos ? "Total de los subpresupuestos" : `Total de ${sp.nombre}`}: hoy <b>COP {fmt(antes)}</b> → con este pie <b>COP {fmt(despues)}</b>{" "}
              {diferencia === 0 ? "(no cambia)." : `(${diferencia > 0 ? "+" : "−"}${fmt(Math.abs(diferencia))}).`}
              <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5, marginTop: 2 }}>
                El pie actual {todos ? "de cada subpresupuesto " : ""}se reemplaza solo al aplicar; después hay que guardar el presupuesto. Los demás presupuestos no cambian.
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Campo({ texto, children }: { texto: string; children: React.ReactNode }) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12.5, color: "var(--tc-gray-500)" }}>
      {texto}
      <span style={{ color: "inherit" }}>{children}</span>
    </label>
  );
}

const btn: CSSProperties = { padding: "6px 14px", border: `1px solid ${C.border}`, borderRadius: 4, background: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 13.5 };
const num: CSSProperties = { width: "100%", padding: "4px 6px", border: `1px solid ${C.border}`, borderRadius: 4, textAlign: "right" };
const th: CSSProperties = { padding: "6px 8px", textAlign: "left", fontWeight: 600, fontSize: 12.5, borderBottom: `1px solid ${C.border}` };
const td: CSSProperties = { padding: "5px 8px", borderBottom: `1px solid ${C.grid}` };
