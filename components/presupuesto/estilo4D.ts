// How the 4D simulation paints the model, the same in the assistant's viewer and in
// Programación's side panel.
import type { Visual4D } from "../../lib/presupuesto/simulacion4d";

/** «En ejecución»: Trimble blue (violet already marks the AI's changes). */
export const AZUL_4D = "#0063A3";

export const ESTILO_4D: Record<Visual4D, { visible?: boolean; color?: string | { r: number; g: number; b: number; a: number } }> = {
  hecho: { visible: true, color: "reset" },
  curso: { visible: true, color: AZUL_4D },
  oculto: { visible: false },
  fantasma: { visible: true, color: { r: 150, g: 160, b: 175, a: 45 } },
  sinProgramar: { visible: true, color: { r: 190, g: 190, b: 190, a: 70 } },
};

/** The legend's swatches (CSS colours). */
export const MUESTRA_4D = {
  hecho: "#d8dde6",
  curso: AZUL_4D,
  pendiente: "rgba(150,160,175,0.3)",
  sinProgramar: "rgba(190,190,190,0.45)",
};
