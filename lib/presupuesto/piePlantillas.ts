// Footer templates (redesign, phase 8): AIU as used in Colombia, with VAT on
// the profit only, and rounding. A template never changes a budget by itself:
// the screen shows how much the total would change and the person applies it.
import { calcularPie } from "./calc";
import { totalSubpresupuesto } from "./tablaVista";
import type { FilaPie } from "./types";

/** Decimals the footer values are rounded to: 2 (cents), 0 (whole pesos), -3 (thousands). */
export type Redondeo = 2 | 0 | -2 | -3;

export const REDONDEOS: { valor: Redondeo; texto: string }[] = [
  { valor: 2, texto: "Con centavos (2 decimales)" },
  { valor: 0, texto: "Pesos enteros" },
  { valor: -2, texto: "A la centena" },
  { valor: -3, texto: "Al mil" },
];

export interface OpcionesAiu {
  /** Percentages (10 = 10 %). */
  administracion: number;
  /** Administration is the general expenses sheet (CD × FGG) instead of a percentage. */
  adminDesdeGastos: boolean;
  imprevistos: number;
  utilidad: number;
  /** VAT charged on the profit only (Colombia, contracts with AIU). */
  iva: number;
  redondeo: Redondeo;
}

export const AIU_INICIAL: OpcionesAiu = { administracion: 10, adminDesdeGastos: false, imprevistos: 5, utilidad: 5, iva: 19, redondeo: 2 };

const pct = (n: number) => `${Number(n.toFixed(4))}%`;

/** Wraps a formula in REDONDEAR unless it keeps the usual 2 decimals. */
function conRedondeo(formula: string, r: Redondeo): string {
  return r === 2 ? formula : `REDONDEAR(${formula}; ${r})`;
}

/** The AIU footer: A, I and U over the direct cost, subtotal, VAT on the profit and total. */
export function pieAiu(o: OpcionesAiu): FilaPie[] {
  const fila = (variable: string, descripcion: string, formula: string, resaltar = false): FilaPie => ({
    variable,
    descripcion,
    formula: conRedondeo(formula, o.redondeo),
    iu: "",
    resaltar,
  });
  return [
    o.adminDesdeGastos
      ? fila("ADM", "ADMINISTRACIÓN (GASTOS GENERALES)", "CD * FGG")
      : fila("ADM", `ADMINISTRACIÓN ${pct(o.administracion)}`, `CD * ${pct(o.administracion)}`),
    fila("IMP", `IMPREVISTOS ${pct(o.imprevistos)}`, `CD * ${pct(o.imprevistos)}`),
    fila("UTI", `UTILIDAD ${pct(o.utilidad)}`, `CD * ${pct(o.utilidad)}`),
    fila("ST", "SUB TOTAL", "CD + ADM + IMP + UTI", true),
    fila("IVA", `IVA ${pct(o.iva)} SOBRE LA UTILIDAD`, `UTI * ${pct(o.iva)}`),
    fila("TOTAL", "TOTAL PRESUPUESTO", "ST + IVA", true),
  ];
}

const ENVUELTA = /^REDONDEAR\(([\s\S]*);\s*-?\d+\s*\)$/i;

/** The same footer with every value rounded to `r` (a rounding already there is replaced). */
export function redondearPie(pie: FilaPie[], r: Redondeo): FilaPie[] {
  return pie.map((f) => {
    const sinRedondeo = ENVUELTA.exec(f.formula.trim())?.[1]?.trim() ?? f.formula.trim();
    return { ...f, formula: conRedondeo(sinRedondeo, r) };
  });
}

/** Total with the current footer and with the proposed one, to show the difference before applying. */
export function compararPies(actual: FilaPie[], propuesto: FilaPie[], base: { cd: number; fgg: number }) {
  const antes = calcularPie(actual, base);
  const despues = calcularPie(propuesto, base);
  const a = totalSubpresupuesto(base.cd, antes).valor;
  const d = totalSubpresupuesto(base.cd, despues).valor;
  const errores = despues.filter((x) => x.error).map((x) => `${x.fila.variable}: ${x.error}`);
  return { antes: a, despues: d, diferencia: Math.round((d - a) * 100) / 100, filas: despues, errores };
}
