import type { ElementoPropio } from "./avance";
import { planVincular } from "./miniVisor";
import { cambioDe, partesDeActividades, type CambioParte, type EnlacePartida } from "./partidasActividad";
import type { Actividad } from "./types";

// «＋ Ligar» and «− Quitar» in the viewer of Programación's side panel (22-12-2026): the elements
// picked in the viewer go to the chosen activity by IFCGUID, like «＋ Vincular» in the budget.

export interface PlanLigar {
  /** Picked elements not in the activity yet: these get linked. */
  anadir: ElementoPropio[];
  /** Picked elements the activity already has (linked or from its partidas): left as they are. */
  yaEstaban: number;
  /** Picked objects without an IFCGUID: they can't be linked. */
  sinGuid: number;
}

/** What linking the viewer's selection does: only what the activity doesn't have yet, once each. */
export function planLigar(seleccion: { guid: string | null; modelId: string }[], deLaActividad: Iterable<string>): PlanLigar {
  const tiene = [...deLaActividad].map((ifcGuid) => ({ ifcGuid }));
  const plan = planVincular(
    seleccion.map((s) => s.guid),
    tiene,
  );
  const modelo = new Map<string, string>();
  for (const s of seleccion) if (s.guid && !modelo.has(s.guid)) modelo.set(s.guid, s.modelId);
  return { anadir: plan.anadir.map((ifcGuid) => ({ ifcGuid, modelId: modelo.get(ifcGuid)! })), yaEstaban: plan.yaEstaban, sinGuid: plan.sinGuid };
}

export interface PlanQuitar {
  /** Picked elements linked to the activity by hand (saved or not yet): these get taken off. */
  quitar: string[];
  /** Picked elements that are the activity's through one of its partidas: they stay (taken off in the budget). */
  dePartida: number;
  /** Picked elements that aren't the activity's at all. */
  ajenos: number;
}

/** What «− Quitar» does with the selection: only what was linked to the activity by hand comes off. */
export function planQuitar(seleccion: string[], propios: Iterable<string>, deLaActividad: Iterable<string>): PlanQuitar {
  const mios = new Set(propios);
  const suyos = new Set(deLaActividad);
  const quitar: string[] = [];
  let dePartida = 0;
  let ajenos = 0;
  for (const g of new Set(seleccion)) {
    if (mios.has(g)) quitar.push(g);
    else if (suyos.has(g)) dePartida++;
    else ajenos++;
  }
  return { quitar, dePartida, ajenos };
}

export interface PartidaPropuesta {
  partida: string;
  /** % of the partida its elements linked to the activity make up (by quantity, or by count). */
  pct: number;
  /** What the activity has now (null: not assigned). */
  actual: number | null;
  cambio: Extract<CambioParte, "nueva" | "cambia">;
  /** How many of the partida's elements are linked to the activity, and how many it has in all. */
  ligados: number;
  total: number;
}

/**
 * The partidas that measure the elements linked to the activity, with the % those elements make up:
 * the ones it doesn't have («nueva») and the ones whose typed % differs («cambia»). Nothing is
 * applied here: the person ticks each one (aplicarPartes does it).
 */
export function partidasDeLoLigado(
  actividad: Pick<Actividad, "id" | "asignaciones">,
  propios: readonly ElementoPropio[],
  enlaces: readonly EnlacePartida[],
  porConteo: (itemId: string) => boolean = () => false,
): PartidaPropuesta[] {
  const mios = new Set(propios.map((e) => e.ifcGuid));
  const partes = partesDeActividades(
    [actividad],
    propios.map((e) => ({ actividadId: actividad.id, ifcGuid: e.ifcGuid, modelId: e.modelId })),
    [...enlaces],
    porConteo,
  );
  const out: PartidaPropuesta[] = [];
  for (const p of partes) {
    const cambio = cambioDe(p);
    if (cambio !== "nueva" && cambio !== "cambia") continue;
    const suyos = new Set(enlaces.filter((e) => e.itemId === p.partida).map((e) => e.ifcGuid));
    out.push({ partida: p.partida, pct: p.pct, actual: p.actual, cambio, ligados: [...suyos].filter((g) => mios.has(g)).length, total: suyos.size });
  }
  // The new ones first, each group by how much of the partida the activity takes.
  return out.sort((a, b) => (a.cambio === b.cambio ? b.pct - a.pct : a.cambio === "nueva" ? -1 : 1));
}
