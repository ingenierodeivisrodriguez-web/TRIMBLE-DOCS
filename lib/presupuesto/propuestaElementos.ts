// Linking activities to model elements, phase 2 (22-12-2026): step 2 of the
// assistant proposes, for each activity, the model elements its name and its
// group's level point to («columnas» under «PISO 1» → the columns on Piso 1).
// The name is matched against the element's family, its IFC class in words and
// the activity the model analysis would give it; singular and plural match.
// A person confirms each proposal: nothing is linked silently.
import { claseLegible, nombreFamilia } from "./familiasBim";
import { plegar } from "./format";
import { SIN_NIVEL_BIM } from "./modeloBim";
import { sistemaDe } from "./ubicacionBim";

/** Words that don't say what is built. */
const VACIAS = new Set(["de", "del", "la", "las", "el", "los", "en", "y", "para", "con", "por", "al", "sin", "tipo", "und"]);

/** The words that name something (3 letters or more, no numbers), without accents. */
export function palabrasDe(texto: string): string[] {
  return plegar(texto)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !VACIAS.has(w) && !/^\d+$/.test(w));
}

/** The same word in singular or plural («columna» = «columnas», «pared» = «paredes»). */
export function mismaPalabra(a: string, b: string): boolean {
  return a === b || a + "s" === b || b + "s" === a || a + "es" === b || b + "es" === a;
}

/** A level's name to compare: no accents, single spaces, no leading zeros («PISO 01» = «Piso 1»). */
export const claveNivel = (t: string) =>
  plegar(t)
    .replace(/\s+/g, " ")
    .replace(/\b0+(\d)/g, "$1")
    .trim();

export interface ActividadAProponer {
  id: string;
  nombre: string;
  /** The names of its EDT groups, outermost first, and the places they filter («ESTRUCTURA», «PISO 1»). */
  grupos: string[];
}

export interface ElementoAProponer {
  guid: string;
  modelId: string;
  clase: string;
  nombre: string;
  /** Its level in the model (SIN_NIVEL_BIM when it has none). */
  nivel: string;
}

export interface PropuestaElementos {
  actividadId: string;
  /** The model's level its group names (null: none does, so every level counts). */
  nivel: string | null;
  /** The elements it would get, by family, those already linked to it left out. */
  familias: { nombre: string; elementos: { ifcGuid: string; modelId: string }[] }[];
  /** Elements of its name (and level) already linked to it. */
  ligados: number;
}

/**
 * For each activity, the model elements whose family, class or model activity
 * carries every word of its name (the words of its groups' names left out, so
 * «Columnas piso 1» under «PISO 1» still means columns) on the level its
 * innermost group names. `ligados`: the elements each activity already has.
 */
export function proponerElementos(
  actividades: ActividadAProponer[],
  elementos: ElementoAProponer[],
  ligados: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): PropuestaElementos[] {
  const vistos = new Set<string>();
  const datos: { e: ElementoAProponer; familia: string; palabras: string[]; nivel: string }[] = [];
  const niveles = new Map<string, string>();
  for (const e of elementos) {
    if (!e.guid || vistos.has(e.guid)) continue;
    vistos.add(e.guid);
    const familia = nombreFamilia(e.clase, e.nombre);
    const palabras = [...new Set([...palabrasDe(sistemaDe(e.clase, e.nombre).actividad), ...palabrasDe(familia), ...palabrasDe(claseLegible(e.clase))])];
    const nivel = e.nivel === SIN_NIVEL_BIM ? "" : claveNivel(e.nivel);
    if (nivel && !niveles.has(nivel)) niveles.set(nivel, e.nivel);
    datos.push({ e, familia, palabras, nivel });
  }
  return actividades.map((a) => {
    const deGrupos = new Set(a.grupos.flatMap(palabrasDe));
    const todas = palabrasDe(a.nombre);
    const propias = todas.filter((w) => ![...deGrupos].some((g) => mismaPalabra(w, g)));
    const buscar = propias.length ? propias : todas;
    const claveDeNivel = [...a.grupos].reverse().map(claveNivel).find((g) => niveles.has(g)) ?? null;
    const suyos = ligados.get(a.id) ?? new Set<string>();
    const familias = new Map<string, { ifcGuid: string; modelId: string }[]>();
    let yaLigados = 0;
    if (buscar.length) {
      for (const d of datos) {
        if (claveDeNivel !== null && d.nivel !== claveDeNivel) continue;
        if (!buscar.every((w) => d.palabras.some((p) => mismaPalabra(w, p)))) continue;
        if (suyos.has(d.e.guid)) {
          yaLigados++;
          continue;
        }
        familias.set(d.familia, [...(familias.get(d.familia) ?? []), { ifcGuid: d.e.guid, modelId: d.e.modelId }]);
      }
    }
    return {
      actividadId: a.id,
      nivel: claveDeNivel === null ? null : niveles.get(claveDeNivel)!,
      familias: [...familias].map(([nombre, l]) => ({ nombre, elementos: l })).sort((x, y) => y.elementos.length - x.elementos.length || x.nombre.localeCompare(y.nombre)),
      ligados: yaLigados,
    };
  });
}
