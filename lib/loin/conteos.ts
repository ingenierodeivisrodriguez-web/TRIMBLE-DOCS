// The numbers beside the tabs: what is in use, as the screens list it.
import { clave, exigeAlgo, indiceCeldas } from "./matriz";
import type { CeldaMatriz, Disciplina, Elemento, Etapa } from "./types";

/**
 * Active disciplines, their active elements, and the cells that require
 * something at an active stage (the matrix's "celdas con exigencia").
 */
export function contarRequisitos(disciplinas: Disciplina[], elementos: Elemento[], etapas: Etapa[], celdas: CeldaMatriz[]): { disciplinas: number; elementos: number; celdas: number } {
  const activas = new Set(disciplinas.filter((d) => d.activo).map((d) => d.id));
  const enUso = elementos.filter((e) => e.activo && activas.has(e.disciplinaId));
  const vigentes = etapas.filter((e) => e.activo);
  const indice = indiceCeldas(celdas);
  return {
    disciplinas: activas.size,
    elementos: enUso.length,
    celdas: enUso.reduce((n, e) => n + vigentes.filter((et) => exigeAlgo(indice.get(clave(e.id, et.id)))).length, 0),
  };
}
