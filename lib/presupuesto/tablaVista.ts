// How the budget table shows things (redesign, phase 1): which cost columns are
// visible, the "Vínculo 3D" chip of a partida and the total shown in the status bar.
import type { FilaPieCalculada } from "./calc";
import { fmt } from "./format";
import type { Rubro } from "./types";

/** Labour and materials always; equipment, subcontracts and sub-partidas behind "Más columnas". */
export function rubrosVisibles(masColumnas: boolean): Rubro[] {
  return masColumnas ? ["MO", "MT", "EQ", "SC", "SP"] : ["MO", "MT"];
}

/** A short quantity for a narrow chip: 0.54, 18.2, 45, 1.3k, 12k. */
export function cantidadCorta(n: number): string {
  const a = Math.abs(n);
  if (a >= 1000) {
    const k = n / 1000;
    return `${Number(k.toFixed(Math.abs(k) >= 10 ? 0 : 1))}k`;
  }
  return String(Number(n.toFixed(2)));
}

export interface ChipVinculo {
  texto: string;
  /** The quantity comes from the model (blue chip). */
  activo: boolean;
  title: string;
}

/**
 * The "Vínculo 3D" chip of a partida, or null when it has no model elements.
 * With the quantity from the model it shows that quantity; otherwise how many elements.
 */
export function chipVinculo(elementos: number, metrado: number | null, delModelo: { campoLabel: string } | null, unidad = ""): ChipVinculo | null {
  if (elementos <= 0) return null;
  const n = `${elementos.toLocaleString("en-US")} elemento${elementos === 1 ? "" : "s"} del modelo`;
  const und = unidad.trim() ? ` ${unidad.trim()}` : "";
  if (delModelo && metrado !== null) {
    return {
      texto: `3D ${fmt(metrado)}${und} (${elementos.toLocaleString("en-US")} elem.)`,
      activo: true,
      title: `Metrado del modelo (${delModelo.campoLabel}): ${fmt(metrado)}${und}, la suma de ${n}. Clic para abrir su memoria de cantidades.`,
    };
  }
  return { texto: `3D · ${elementos.toLocaleString("en-US")} elem.`, activo: false, title: `${n} vinculados; el metrado se escribe a mano. Clic para abrir su memoria de cantidades.` };
}

/** The total of the subpresupuesto: the last footer row that has a value, else the direct cost. */
export function totalSubpresupuesto(cd: number, pie: FilaPieCalculada[]): { etiqueta: string; valor: number } {
  for (let i = pie.length - 1; i >= 0; i--) {
    const v = pie[i].valor;
    if (v !== null && !pie[i].error) return { etiqueta: pie[i].fila.descripcion || "Total", valor: v };
  }
  return { etiqueta: "Costo directo", valor: cd };
}
