// The schedule assistant's model candidates (phase 4): for an activity without model elements,
// which elements of the model it most likely builds. The place comes from the other activities of
// its group (same floor or zone): the levels where their elements are. Elements there with no
// partida yet are grouped by type for the AI, which says which partida of the activity builds each
// group; a person confirms before anything is linked. Never prices.
import type { PropuestaPartidaBim } from "./ia/partidasBim";
import { medidaDeUnidad, sugerirCampo, type CampoMedible } from "./medicion";
import { gruposSinPartida, type ElementoBim, type GrupoSinPartida } from "./modeloBim";
import { CONTEO, FORMULA, type FormulaMedicion, type Medicion } from "./types";

/** The levels where the other activities of the group have their elements (bottom to top, as the model orders them). */
export function nivelesDeReferencia(elementos: ElementoBim[], nivelDe: Map<ElementoBim, string>, niveles: string[], guidsHermanos: Set<string>): string[] {
  const usados = new Set<string>();
  for (const e of elementos) if (e.guid && guidsHermanos.has(e.guid)) usados.add(nivelDe.get(e) ?? "");
  return niveles.filter((n) => usados.has(n));
}

/** The elements on those levels that no partida has yet, by type (largest group first). */
export function candidatos(elementos: ElementoBim[], nivelDe: Map<ElementoBim, string>, niveles: string[], partidasDe: Map<string, string[]>, enNiveles: string[]): GrupoSinPartida[] {
  const dentro = new Set(enNiveles);
  return gruposSinPartida(
    elementos.filter((e) => dentro.has(nivelDe.get(e) ?? "")),
    niveles,
    nivelDe,
    partidasDe,
  );
}

export interface PlanVinculo {
  /** Elements to link, by partida of the activity. */
  porPartida: Map<string, { guid: string; modelId: string }[]>;
  total: number;
  /** Groups the AI left without a partida of the activity. */
  sinPartida: number;
  /** Why each partida gets its elements (the AI's reasons), for the card. */
  motivos: Map<string, string[]>;
}

/** What the AI's answer would link: only to partidas of the activity, each element once. */
export function planDeVinculo(propuestas: PropuestaPartidaBim[], grupos: GrupoSinPartida[], partidasActividad: Set<string>): PlanVinculo {
  const porPartida = new Map<string, { guid: string; modelId: string }[]>();
  const motivos = new Map<string, string[]>();
  const vistos = new Set<string>();
  let sinPartida = 0;
  let total = 0;
  for (const p of propuestas) {
    const g = grupos[p.grupo];
    if (!g) continue;
    if (!p.partida || !partidasActividad.has(p.partida)) {
      sinPartida++;
      continue;
    }
    const lista = porPartida.get(p.partida) ?? [];
    for (const m of g.miembros) {
      if (vistos.has(m.guid)) continue;
      vistos.add(m.guid);
      lista.push(m);
      total++;
    }
    if (lista.length) porPartida.set(p.partida, lista);
    if (p.motivo) motivos.set(p.partida, [...(motivos.get(p.partida) ?? []), p.motivo]);
  }
  return { porPartida, total, sinPartida, motivos };
}

/**
 * How a partida's elements are measured when linked: the way it already has, else the property that
 * fits its unit (count for units by piece). `nuevo`: the partida had none (it is saved with them).
 * null: nothing fits; they are linked without a quantity (the metrado stays written by hand).
 */
export function campoParaPartida(medicion: Medicion | null | undefined, unidad: string, campos: CampoMedible[]): { campo: string; formula: FormulaMedicion | null; nuevo: boolean } | null {
  if (medicion?.campo && (medicion.campo !== FORMULA || medicion.formula)) return { campo: medicion.campo, formula: medicion.campo === FORMULA ? medicion.formula ?? null : null, nuevo: false };
  const s = sugerirCampo(unidad, campos);
  if (s) return { campo: s, formula: null, nuevo: true };
  return medidaDeUnidad(unidad) === "conteo" ? { campo: CONTEO, formula: null, nuevo: true } : null;
}

/** «12 tubos (IfcPipeSegment), 4 accesorios…» is too much for a card: the 3 largest kinds and «N más». */
export function resumenGrupos(grupos: GrupoSinPartida[], max = 3): string {
  const partes = grupos.slice(0, max).map((g) => `${g.elementos.toLocaleString("es-CO")} ${g.clase.replace(/^Ifc/i, "")}`);
  const resto = grupos.slice(max).reduce((t, g) => t + g.elementos, 0);
  return partes.join(", ") + (resto ? ` y ${resto.toLocaleString("es-CO")} más` : "");
}
