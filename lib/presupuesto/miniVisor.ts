// Rules of the 3D viewer inside the budget's side panel (redesign, phase 3):
// what linking or unlinking the viewer's selection does to one partida.
import type { ElementoVinculado } from "./types";

export interface PlanVincular {
  /** Selected elements not linked to the partida yet: these get linked. */
  anadir: string[];
  /** Selected elements the partida already had: left as they are (their quantity is not re-read). */
  yaEstaban: number;
  /** Selected objects without an IFCGUID: they can't be linked. */
  sinGuid: number;
}

/** Linking the selection never re-measures what the partida already has (that would overwrite its quantity silently). */
export function planVincular(seleccion: (string | null)[], vinculados: Pick<ElementoVinculado, "ifcGuid">[]): PlanVincular {
  const tiene = new Set(vinculados.map((v) => v.ifcGuid));
  const anadir = new Set<string>();
  let yaEstaban = 0;
  let sinGuid = 0;
  const vistos = new Set<string>();
  for (const g of seleccion) {
    if (!g) {
      sinGuid++;
      continue;
    }
    if (vistos.has(g)) continue;
    vistos.add(g);
    if (tiene.has(g)) yaEstaban++;
    else anadir.add(g);
  }
  return { anadir: [...anadir], yaEstaban, sinGuid };
}

export interface PlanDesvincular {
  /** Selected elements of the partida without progress: these get unlinked (after asking). */
  quitar: string[];
  /** Selected elements of the partida marked as built: kept, so the progress isn't lost. */
  conAvance: number;
  /** Selected elements that aren't linked to this partida. */
  ajenos: number;
}

/** Only the partida's own elements are unlinked, and never the ones already built. */
export function planDesvincular(seleccion: (string | null)[], vinculados: Pick<ElementoVinculado, "ifcGuid" | "ejecutado">[]): PlanDesvincular {
  const de = new Map(vinculados.map((v) => [v.ifcGuid, v]));
  const quitar: string[] = [];
  let conAvance = 0;
  let ajenos = 0;
  for (const g of new Set(seleccion)) {
    const v = g ? de.get(g) : undefined;
    if (!v) ajenos++;
    else if (v.ejecutado) conAvance++;
    else quitar.push(v.ifcGuid);
  }
  return { quitar, conAvance, ajenos };
}

/** The models to load in the viewer for these elements, most used first. */
export function modelosDe(elementos: Pick<ElementoVinculado, "modelId">[]): string[] {
  const cuenta = new Map<string, number>();
  for (const e of elementos) if (e.modelId) cuenta.set(e.modelId, (cuenta.get(e.modelId) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
