import type { CSSProperties } from "react";
import { acceptButton as aceptar, baseInput, C } from "../presupuesto/ui";

/** Styles of the Requisitos BIM screens, on top of the budget tool's tokens. The main action is blue, like the header. */
export const acceptButton: CSSProperties = { ...aceptar, background: C.header };
export const botonSecundario: CSSProperties = { ...acceptButton, background: "#fff", color: "var(--tc-gray-700)", border: `1px solid ${C.border}`, padding: "7px 14px", fontSize: 14 };
export const botonPrincipal: CSSProperties = { ...acceptButton, padding: "7px 14px", fontSize: 14 };
/** A square button with only an icon (its `aria-label` says what it does). */
export const botonIcono: CSSProperties = {
  width: 28,
  height: 28,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  border: "none",
  borderRadius: 4,
  padding: 0,
  background: "transparent",
  color: "var(--tc-gray-500)",
  cursor: "pointer",
  verticalAlign: "middle",
};
export const botonPeligro: CSSProperties = { ...botonPrincipal, background: C.close };
export const linkBtn: CSSProperties = { border: "none", background: "transparent", color: "var(--tc-blue-700)", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" };
export const th: CSSProperties = {
  textAlign: "left",
  padding: "7px 8px",
  fontWeight: 600,
  fontSize: 12.5,
  color: "var(--tc-gray-500)",
  borderBottom: `1px solid ${C.border}`,
  whiteSpace: "nowrap",
  background: "#fff",
  position: "sticky",
  top: 0,
  zIndex: 1,
};
export const td: CSSProperties = { padding: "6px 8px", fontSize: 13.5, borderBottom: `1px solid ${C.grid}`, verticalAlign: "top" };
export const select: CSSProperties = { ...baseInput, padding: "5px 6px" };
export const campo: CSSProperties = { ...baseInput, width: "100%", padding: "6px 8px", fontSize: 14 };
export const area: CSSProperties = { ...campo, minHeight: 70, resize: "vertical", lineHeight: 1.45 };
export const h3: CSSProperties = { margin: "0 0 6px", fontSize: 15.5, color: "var(--tc-blue-900)" };
export const parrafo: CSSProperties = { margin: "0 0 8px", fontSize: 14, lineHeight: 1.5 };
export const ayuda: CSSProperties = { margin: "4px 0 0", fontSize: 12.5, color: "var(--tc-gray-500)", lineHeight: 1.45 };

export function etiqueta(color: string, fondo: string): CSSProperties {
  return { display: "inline-block", color, background: fondo, borderRadius: 10, padding: "1px 8px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" };
}

// One green that darkens with the level number (1 to 9): the levels add up. A
// number keeps its tone whatever levels the catalog has, and the label always says "NDI-n".
const COLORES_NDI: [string, string][] = [
  ["#1e6b3a", "#e6f4ea"],
  ["#17572f", "#cbe9d4"],
  ["#0f4526", "#a6d9b6"],
  ["#0a3019", "#82c89a"],
  ["#06210f", "#5eb57d"],
  ["#ffffff", "#2b8049"],
  ["#ffffff", "#226b3c"],
  ["#ffffff", "#19552e"],
  ["#ffffff", "#103f21"],
];

export function etiquetaNdi(n: number): CSSProperties {
  const [color, fondo] = COLORES_NDI[n - 1] ?? ["#6b7280", "#eceef1"];
  return etiqueta(color, fondo);
}

/** "TDI-B": one violet for every group (its letter tells them apart). */
export const etiquetaTdi = etiqueta("#4a3aa7", "#e3dffa");
export const sugerida = etiqueta("#7a4d00", "#fdeebf");
export const inactivo = etiqueta("#6b7280", "#eceef1");
