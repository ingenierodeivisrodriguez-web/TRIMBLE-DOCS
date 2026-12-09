"use client";

// Small pieces shared by the Curva S's parts (Fase 3): number formats in pesos or in a unit, the
// three-state checkbox of «Qué medir», a segmented control that can disable an option, the progress
// bar with the planned mark and the trend sparkline.

import { useEffect, useRef } from "react";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";

export const num1 = (x: number) => x.toLocaleString("es-CO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const pctTexto = (x: number) => `${num1(x)} %`;
export const spiTexto = (x: number | null) => (x === null ? "—" : x.toFixed(2).replace(".", ","));
/** A quantity: one decimal below a thousand, none above. */
export const cantidadTexto = (x: number) => x.toLocaleString("es-CO", { maximumFractionDigits: Math.abs(x) >= 1000 ? 0 : 1 });

/** Pesos in millions for narrow places ("$ 1.820 M", "$ 950 mil"). */
export function copCorto(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e6) return `$ ${(v / 1e6).toLocaleString("es-CO", { maximumFractionDigits: a >= 1e8 ? 0 : 1 })} M`;
  if (a >= 1e3) return `$ ${(v / 1e3).toLocaleString("es-CO", { maximumFractionDigits: 0 })} mil`;
  return fmtCop(v);
}

/** How the values of the curve read: in pesos, or in the unit measured. */
export interface Formato {
  /** The unit when measuring in quantity; null: pesos. */
  unidad: string | null;
  completo: (v: number) => string;
  corto: (v: number) => string;
}

export function formato(unidad: string | null): Formato {
  if (!unidad) return { unidad: null, completo: fmtCop, corto: copCorto };
  const f = (v: number) => `${cantidadTexto(v)} ${unidad}`;
  return { unidad, completo: f, corto: f };
}

/** A checkbox that can show «some marked». */
export function Casilla({ estado, onChange, titulo }: { estado: "todo" | "nada" | "parte"; onChange: (marcar: boolean) => void; titulo?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = estado === "parte";
  }, [estado]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={estado === "todo"}
      title={titulo}
      onClick={(e) => e.stopPropagation()}
      onChange={() => onChange(estado !== "todo")}
      style={{ margin: 0, cursor: "pointer", flex: "0 0 auto" }}
    />
  );
}

/** Buttons side by side, one pressed; an option can be off with the reason in its tooltip. */
export function Segmentos<T extends string>({ value, opciones, onChange, label }: { value: T; opciones: [T, string, string?][]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} style={{ display: "inline-flex", border: "1px solid var(--tc-gray-300)", borderRadius: 4, overflow: "hidden" }}>
      {opciones.map(([v, t, apagado]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          disabled={Boolean(apagado)}
          title={apagado}
          onClick={() => onChange(v)}
          style={{
            border: "none",
            padding: "5px 11px",
            cursor: apagado ? "not-allowed" : "pointer",
            fontFamily: "inherit",
            fontSize: 13,
            background: value === v ? "var(--tc-blue-600)" : "#fff",
            color: value === v ? "#fff" : apagado ? "var(--tc-gray-400, #bdc1c6)" : "var(--tc-gray-700)",
          }}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** What was done (bar) against what was planned (mark), as % of 100. */
export function BarraAvance({ hecho, planeado, color, ancho = 110 }: { hecho: number; planeado: number; color: string; ancho?: number }) {
  const a = (x: number) => `${Math.min(Math.max(x, 0), 100)}%`;
  return (
    <span style={{ position: "relative", display: "inline-block", width: ancho, height: 9, background: "#eef1f5", borderRadius: 2, verticalAlign: "middle" }}>
      <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: a(hecho), background: color, borderRadius: 2 }} />
      <span style={{ position: "absolute", left: a(planeado), top: -3, bottom: -3, width: 2, marginLeft: -1, background: "#202124" }} title={`Planeado ${pctTexto(planeado)}`} />
    </span>
  );
}

/** A small line of the last values (the % executed of a floor over the last periods). */
export function Tendencia({ valores, color }: { valores: number[]; color: string }) {
  if (valores.length < 2) return <span style={{ color: "var(--tc-gray-500)" }}>—</span>;
  const w = 64;
  const h = 16;
  const max = Math.max(...valores, 1);
  const min = Math.min(...valores, 0);
  const y = (v: number) => h - 1 - ((v - min) / (max - min || 1)) * (h - 2);
  const d = valores.map((v, i) => `${i ? "L" : "M"}${((i / (valores.length - 1)) * (w - 2) + 1).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg width={w} height={h} aria-hidden="true" style={{ verticalAlign: "middle" }}>
      <path d={d} fill="none" stroke={color} strokeWidth={1.6} />
    </svg>
  );
}

/** The state of a group by its SPI, as in the cuadro: also «Por iniciar» when nothing was due nor done. */
export function estadoGrupo(i: { spi: number | null; pv: number; ev: number; terminada: boolean }): { texto: string; color: string; fondo: string; barra: string } {
  if (i.terminada) return { texto: "Terminado", color: "#1e6b2e", fondo: "#cdebd3", barra: "#1b5e20" };
  if (i.pv <= 0.005 && i.ev <= 0.005) return { texto: "Por iniciar", color: "#5f6368", fondo: "#f1f3f4", barra: "#bdc1c6" };
  if (i.spi === null) return { texto: "Adelantado", color: "#0b57d0", fondo: "#e8f0fe", barra: "#1e88e5" };
  if (i.spi < 0.995) return { texto: "Atrasado", color: "#8a1c14", fondo: "#fdecea", barra: "#d32f2f" };
  if (i.spi > 1.005) return { texto: "Adelantado", color: "#0b57d0", fondo: "#e8f0fe", barra: "#1e88e5" };
  return { texto: "Al día", color: "#1e6b2e", fondo: "#e3f4e6", barra: "#43a047" };
}

export function Chip({ texto, color, fondo }: { texto: string; color: string; fondo: string }) {
  return <span style={{ display: "inline-block", fontSize: 11, fontWeight: 600, color, background: fondo, borderRadius: 10, padding: "1px 7px", whiteSpace: "nowrap" }}>{texto}</span>;
}
