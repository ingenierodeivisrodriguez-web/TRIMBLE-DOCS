// The AI draft on the Gantt (21-12-2026): what the assistant's draft changes
// against the schedule as it is, and new packages that look like an existing one.
import { plegar } from "./format";
import type { FilaGantt } from "./programacion";

export interface MarcaBorrador {
  /** Not in the schedule yet. */
  nuevo: boolean;
  /** A new row whose name looks like this existing one ("1.5 Acabados…"). */
  similar: { numero: string; descripcion: string } | null;
}

const VACIAS = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "a", "por", "para", "con"]);

/** The meaningful words of a name, without accents, numbers or articles. */
export function palabras(nombre: string): Set<string> {
  return new Set(
    plegar(nombre)
      .split(/[^a-z0-9ñ]+/)
      .filter((w) => w.length > 1 && !VACIAS.has(w) && !/^\d+$/.test(w))
  );
}

/** Share of words in common (0 to 1, Jaccard). */
export function parecido(a: string, b: string): number {
  const x = palabras(a);
  const y = palabras(b);
  if (!x.size || !y.size) return 0;
  let comunes = 0;
  for (const w of x) if (y.has(w)) comunes++;
  return comunes / (x.size + y.size - comunes);
}

const firma = (f: FilaGantt) => `${f.descripcion}|${f.inicio}|${f.fin}|${f.ancestros.join(">")}|${f.predecesoras.map((p) => `${p.id}${p.tipo}${p.desfase}`).join(",")}`;

/**
 * The rows the draft adds or changes. A new row is compared by name with the
 * existing ones; 0.6 or more of shared words (or the same name) is a possible duplicate.
 */
export function marcasBorrador(actuales: FilaGantt[], borrador: FilaGantt[], umbral = 0.6): Map<string, MarcaBorrador> {
  const antes = new Map(actuales.map((f) => [f.id, f]));
  const out = new Map<string, MarcaBorrador>();
  for (const f of borrador) {
    if (f.tipo === "sp") continue;
    const previa = antes.get(f.id);
    if (previa) {
      if (firma(previa) !== firma(f)) out.set(f.id, { nuevo: false, similar: null });
      continue;
    }
    let mejor: { numero: string; descripcion: string } | null = null;
    let puntos = 0;
    for (const g of actuales) {
      if (g.tipo === "sp" || g.tipo !== f.tipo) continue;
      const p = plegar(g.descripcion) === plegar(f.descripcion) ? 1 : parecido(g.descripcion, f.descripcion);
      if (p >= umbral && p > puntos) {
        puntos = p;
        mejor = { numero: g.numero, descripcion: g.descripcion };
      }
    }
    out.set(f.id, { nuevo: true, similar: mejor });
  }
  return out;
}
