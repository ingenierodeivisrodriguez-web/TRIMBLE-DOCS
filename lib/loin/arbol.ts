// The disciplines tree and the structural units: which elements each branch
// has, for the unit chosen, and the LOD an element asks for along the stages.
import { coincide } from "../presupuesto/format";
import { clave } from "./matriz";
import type { CeldaMatriz, Disciplina, Elemento, Etapa, Lod, Subdisciplina } from "./types";

/** What is chosen in the tree: a discipline, one of its parts, or its elements in no part ("sin"). */
export interface Rama {
  disciplinaId: string;
  sub: string | "sin" | null;
}

/** An element without units is modeled in all of them (`unidadId` null: any). */
export function enUnidad(e: Pick<Elemento, "unidades">, unidadId: string | null): boolean {
  return unidadId === null || e.unidades.length === 0 || e.unidades.includes(unidadId);
}

/** The part of its discipline an element shows in: none when that part is out of use (unless those are shown too). */
export function parteDe(e: Elemento, subdisciplinas: Subdisciplina[], conInactivas = false): Subdisciplina | null {
  const s = subdisciplinas.find((x) => x.id === e.subdisciplinaId);
  return s && s.disciplinaId === e.disciplinaId && (s.activo || conInactivas) ? s : null;
}

export function enRama(e: Elemento, rama: Rama, subdisciplinas: Subdisciplina[], conInactivas = false): boolean {
  if (e.disciplinaId !== rama.disciplinaId) return false;
  if (rama.sub === null) return true;
  return (parteDe(e, subdisciplinas, conInactivas)?.id ?? "sin") === rama.sub;
}

export interface ConteoRama {
  total: number;
  /** By subdiscipline id. */
  partes: Map<string, number>;
  /** In no subdiscipline. */
  sin: number;
}

/** How many of these elements each discipline and each of its parts has. */
export function contarRamas(elementos: Elemento[], subdisciplinas: Subdisciplina[], conInactivas = false): Map<string, ConteoRama> {
  const out = new Map<string, ConteoRama>();
  for (const e of elementos) {
    let c = out.get(e.disciplinaId);
    if (!c) out.set(e.disciplinaId, (c = { total: 0, partes: new Map(), sin: 0 }));
    c.total++;
    const parte = parteDe(e, subdisciplinas, conInactivas);
    if (parte) c.partes.set(parte.id, (c.partes.get(parte.id) ?? 0) + 1);
    else c.sin++;
  }
  return out;
}

/** The quick search: every word in the element's code, name or class, or in its discipline or part. */
export function buscarElementos(texto: string, elementos: Elemento[], disciplinas: Disciplina[], subdisciplinas: Subdisciplina[]): Elemento[] {
  const deDisciplina = new Map(disciplinas.map((d) => [d.id, `${d.codigo} ${d.nombre}`]));
  return elementos.filter((e) => {
    const parte = parteDe(e, subdisciplinas, true);
    return coincide(`${deDisciplina.get(e.disciplinaId) ?? ""} ${parte ? `${parte.codigo} ${parte.nombre}` : ""} ${e.codigo} ${e.nombre} ${e.claseIfc}`, texto);
  });
}

export interface RangoLod {
  min: Lod;
  max: Lod;
  /** Each stage that asks for one, in order. */
  etapas: { nombre: string; lod: Lod }[];
}

/** The LOD belongs to each stage: from the lowest to the highest the element is asked for (null: none). */
export function rangoLod(elementoId: string, etapas: Etapa[], celdas: Map<string, CeldaMatriz>): RangoLod | null {
  const pedidos = etapas.flatMap((et) => {
    const lod = celdas.get(clave(elementoId, et.id))?.lod;
    return lod ? [{ nombre: et.nombre, lod }] : [];
  });
  if (!pedidos.length) return null;
  const lods = pedidos.map((p) => p.lod);
  return { min: Math.min(...lods) as Lod, max: Math.max(...lods) as Lod, etapas: pedidos };
}

/** The next code of a discipline's part: "ARQ-03" after "ARQ-02" (its number is the highest used plus one). */
export function siguienteCodigo(base: string, usados: string[]): string {
  const numeros = usados.flatMap((c) => {
    const m = /^(.*?)-?(\d+)$/.exec(c.trim());
    return m && m[1].toLowerCase() === base.toLowerCase() ? [Number(m[2])] : [];
  });
  return `${base.slice(0, 16)}-${String(Math.max(0, ...numeros) + 1).padStart(2, "0")}`;
}
