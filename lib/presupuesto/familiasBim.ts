// The assistant's step 2 (21-12-2026): the model's elements grouped by family
// (same type: "Columna 40 x 40 cm"), each with the partidas it already has and
// the ones proposed. One element may carry several partidas (formwork, steel,
// concrete). Steel in kg is measured as the element's volume × a ratio (kg/m³)
// that a person confirms; it is stored as the partida's measuring formula.
import type { ModelDataset, ObjectRecord } from "../graficos/modelData";
import { cantidadesDelModelo, type AsociadoBim, type CantidadPartida } from "./cantidadesBim";
import { sugerirCampo } from "./medicion";
import { SIN_NIVEL_BIM, type ElementoBim } from "./modeloBim";
import { FORMULA, type FormulaMedicion, type Medicion } from "./types";

export interface FamiliaModelo {
  /** clase|name: stable while the model doesn't change. */
  clave: string;
  /** The readable name ("Columna 40 x 40 cm"). */
  nombre: string;
  clase: string;
  miembros: { guid: string; modelId: string }[];
  /** Levels its elements are on, bottom to top. */
  niveles: string[];
  /** The partidas its elements have, with how many of its elements each one has. */
  partidas: { itemId: string; vinculados: number }[];
}

const CLASES: [RegExp, string][] = [
  [/^ifccolumn/i, "Columna"],
  [/^ifcbeam/i, "Viga"],
  [/^ifcslab/i, "Placa"],
  [/^ifcwall/i, "Muro"],
  [/^ifcfooting/i, "Zapata"],
  [/^ifcpile/i, "Pilote"],
  [/^ifcstair/i, "Escalera"],
  [/^ifcramp/i, "Rampa"],
  [/^ifcroof/i, "Cubierta"],
  [/^ifcrailing/i, "Baranda"],
  [/^ifcdoor/i, "Puerta"],
  [/^ifcwindow/i, "Ventana"],
  [/^ifccovering/i, "Acabado"],
  [/^ifccurtainwall/i, "Fachada"],
  [/^ifcplate/i, "Lámina"],
  [/^ifcmember/i, "Elemento estructural"],
  [/^ifcreinforcing/i, "Refuerzo"],
];

/** The IFC class in words ("IFCCOLUMN" → "Columna"); unknown classes keep their name. */
export function claseLegible(clase: string): string {
  const c = clase.trim();
  return CLASES.find(([re]) => re.test(c))?.[1] ?? (c.replace(/^ifc/i, "") || "Elemento");
}

/**
 * The family's readable name from the element's name ("Columna:40 x 40 cm:123456"
 * → "Columna 40 x 40 cm"): Revit's trailing id goes away; without a name, the class in words.
 */
export function nombreFamilia(clase: string, nombre: string): string {
  const partes = nombre
    .split(":")
    .map((p) => p.trim())
    .filter(Boolean);
  while (partes.length && /^\d+$/.test(partes[partes.length - 1])) partes.pop();
  // "Columna:Columna 40 x 40" repeats the family in the type: keep the type alone.
  if (partes.length === 2 && partes[1].toLowerCase().startsWith(partes[0].toLowerCase())) partes.shift();
  const limpio = partes.join(" ").replace(/\s+/g, " ").trim();
  return limpio || claseLegible(clase);
}

/** The model's elements with an IFCGUID grouped by family, largest first. */
export function familiasDelModelo(elementos: ElementoBim[], niveles: string[], nivelDe: Map<ElementoBim, string>, asociados: Pick<AsociadoBim, "ifcGuid" | "itemId">[]): FamiliaModelo[] {
  const orden = new Map(niveles.map((n, i) => [n, i]));
  const partidasDe = new Map<string, Set<string>>();
  for (const a of asociados) partidasDe.set(a.ifcGuid, (partidasDe.get(a.ifcGuid) ?? new Set()).add(a.itemId));
  const grupos = new Map<string, { nombre: string; clase: string; miembros: { guid: string; modelId: string }[]; niveles: Set<string>; cuenta: Map<string, number> }>();
  const vistos = new Set<string>();
  for (const e of elementos) {
    if (!e.guid || vistos.has(e.guid)) continue;
    vistos.add(e.guid);
    const nombre = nombreFamilia(e.clase, e.nombre);
    const clave = `${e.clase}|${nombre}`;
    const g = grupos.get(clave) ?? { nombre, clase: e.clase, miembros: [], niveles: new Set<string>(), cuenta: new Map<string, number>() };
    g.miembros.push({ guid: e.guid, modelId: e.modelId });
    g.niveles.add(nivelDe.get(e) ?? SIN_NIVEL_BIM);
    for (const p of partidasDe.get(e.guid) ?? []) g.cuenta.set(p, (g.cuenta.get(p) ?? 0) + 1);
    grupos.set(clave, g);
  }
  return [...grupos]
    .map(([clave, g]) => ({
      clave,
      nombre: g.nombre,
      clase: g.clase,
      miembros: g.miembros,
      niveles: [...g.niveles].sort((a, b) => (orden.get(a) ?? 999) - (orden.get(b) ?? 999)),
      partidas: [...g.cuenta].map(([itemId, vinculados]) => ({ itemId, vinculados })),
    }))
    .sort((a, b) => b.miembros.length - a.miembros.length || a.nombre.localeCompare(b.nombre));
}

/** The measuring formula "volume × ratio" for a partida in kg. */
export function formulaCuantia(campoVolumen: string, cuantia: number): FormulaMedicion {
  return { expresion: `V * ${cuantia}`, variables: { V: campoVolumen } };
}

/** The ratio of a formula made by `formulaCuantia` (null: another kind of formula). */
export function cuantiaDe(f: FormulaMedicion | null | undefined): number | null {
  if (!f) return null;
  const m = /^\s*V\s*\*\s*(\d+(?:\.\d+)?)\s*$/.exec(f.expresion);
  return m && Object.keys(f.variables).length === 1 && f.variables.V ? Number(m[1]) : null;
}

export const esKg = (unidad: string) => /^\s*(kg|kilo)/i.test(unidad);

/**
 * What a family's elements give for a partida: the measure the partida already
 * has, or (none yet) the one its unit suggests; for kg with a ratio, volume ×
 * ratio when the partida has no measure yet.
 * Null when nothing measures them.
 */
export function medirFamilia(
  miembros: { guid: string; modelId: string }[],
  partida: { id: string; unidad: string },
  asociados: AsociadoBim[],
  registros: Map<string, ObjectRecord>,
  datasets: ModelDataset[],
  mediciones: Medicion[],
  cuantia: number | null = null
): CantidadPartida | null {
  const propios = new Map(asociados.filter((a) => a.itemId === partida.id).map((a) => [a.ifcGuid, a]));
  const lista: AsociadoBim[] = miembros.map((m) => propios.get(m.guid) ?? { ifcGuid: m.guid, itemId: partida.id, cantidad: null, modelId: m.modelId });
  const base = cantidadesDelModelo(lista, registros, datasets, [partida], mediciones)[0];
  if (!base) return null;
  const guardada = mediciones.find((x) => x.itemId === partida.id);
  // A partida already measured keeps its measure (its other elements were measured that way).
  const conCuantia = esKg(partida.unidad) && cuantia !== null && cuantia > 0 && !guardada?.campo;
  if (!conCuantia) return base;
  const vol = sugerirCampo("m3", base.campos);
  if (!vol) return base;
  return cantidadesDelModelo(lista, registros, datasets, [partida], mediciones, { [partida.id]: FORMULA }, { [partida.id]: formulaCuantia(vol, cuantia) })[0] ?? base;
}
