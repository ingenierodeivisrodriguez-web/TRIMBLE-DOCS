// The "Especificación IA" tab of the budget's side panel (redesign, phase 4):
// which AI draft to show for the chosen partida and what accepting it changes.
import type { BorradorIA } from "./tipos";

/** The partida's newest draft still waiting for a decision, if any. */
export function pendienteDe(borradores: BorradorIA[], itemId: string): BorradorIA | null {
  let mejor: BorradorIA | null = null;
  for (const b of borradores) {
    if (b.itemId !== itemId || b.estado !== "pendiente") continue;
    if (!mejor || b.creado > mejor.creado) mejor = b;
  }
  return mejor;
}

/** Which of the partida's texts accepting would replace (a text it already had that is different). */
export function reemplaza(actual: { descripcion?: string; criterios?: string } | undefined, final: { descripcion: string; criterios: string }) {
  const d = actual?.descripcion?.trim() ?? "";
  const c = actual?.criterios?.trim() ?? "";
  return { descripcion: !!d && d !== final.descripcion.trim(), criterios: !!c && c !== final.criterios.trim() };
}
