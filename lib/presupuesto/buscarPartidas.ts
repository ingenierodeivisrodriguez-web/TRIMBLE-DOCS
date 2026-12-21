// The step 2 search box: the partidas a person can add to a family of model
// elements, from the budget first, then from the master catalog, and the
// option to create a new one with the typed text.
import { plegar } from "./format";

export interface PartidaBuscable {
  id: string;
  descripcion: string;
  unidad: string;
  /** Budget number or catalog code. */
  numero?: string;
}

export interface OpcionesBuscador<P, C> {
  presupuesto: P[];
  catalogo: C[];
  /** The typed text, offered as a new partida (null when nothing is typed). */
  crear: string | null;
}

const palabras = (t: string) => plegar(t).split(/[^a-z0-9]+/).filter(Boolean);

/** Every typed word appears in its number or description (accents and case ignored). */
export function coincide(p: PartidaBuscable, texto: string): boolean {
  const q = palabras(texto);
  if (!q.length) return true;
  const en = plegar(`${p.numero ?? ""} ${p.descripcion}`);
  return q.every((w) => en.includes(w));
}

/**
 * What the search box offers. Without text: the whole budget and the catalog
 * partidas closest to the family's name (the words they share). With text: the
 * ones that contain every word, and the text itself as a new partida. Those in
 * `excluir` (already linked or proposed) are left out.
 */
export function opcionesBuscador<P extends PartidaBuscable, C extends PartidaBuscable>(
  texto: string,
  presupuesto: P[],
  catalogo: C[],
  excluir: { presupuesto: Set<string>; catalogo: Set<string> },
  familia: string,
  max = 40
): OpcionesBuscador<P, C> {
  const t = texto.trim();
  const pres = presupuesto.filter((p) => !excluir.presupuesto.has(p.id) && coincide(p, t)).slice(0, max);
  const libres = catalogo.filter((c) => !excluir.catalogo.has(c.id));
  let cat: C[];
  if (t) cat = libres.filter((c) => coincide(c, t)).slice(0, max);
  else {
    const deFamilia = palabras(familia).filter((w) => w.length > 3);
    // "zapata" and "zapatas" are the same word: compare by their start.
    const comparte = (w: string) => w.length > 3 && deFamilia.some((f) => w.startsWith(f) || f.startsWith(w));
    cat = libres
      .map((c, i) => ({ c, i, n: palabras(c.descripcion).filter(comparte).length }))
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .slice(0, max)
      .map((x) => x.c);
  }
  return { presupuesto: pres, catalogo: cat, crear: t ? t.slice(0, 300) : null };
}

/** The notice above step 2's table, by which lists have partidas ("" when the budget has some). */
export function avisoFuentes(enPresupuesto: number, enCatalogo: number): string {
  if (enPresupuesto) return "";
  if (enCatalogo) return "Sin partidas en Presupuesto. Buscando en el Listado Maestro (Catálogos y Ajustes).";
  return "Sin coincidencias en Presupuesto ni Catálogo. La IA propondrá actividades nuevas según el elemento.";
}
