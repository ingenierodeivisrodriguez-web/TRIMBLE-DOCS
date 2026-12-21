// The assistant's step 3 (21-12-2026): a small Gantt of the activities in
// scope as they would end up with the proposal, its links and total duration.
import { diasEntre, sumarDias } from "./calendario";
import type { FilaGantt } from "./programacion";
import type { TipoDependencia } from "./types";

export interface BarraMini {
  id: string;
  numero: string;
  nombre: string;
  inicio: string;
  fin: string;
  /** Calendar days from the first start. */
  desde: number;
  /** Calendar days it spans (at least 1). */
  dias: number;
  critica: boolean;
  /** Changed by the proposal (drawn in violet). */
  cambio: boolean;
  /** Its predecessors among these bars. */
  predecesoras: { id: string; tipo: TipoDependencia }[];
}

export interface MiniGantt {
  inicio: string;
  fin: string;
  /** Working days from the first start to the last finish. */
  habiles: number;
  /** Calendar days shown. */
  dias: number;
  barras: BarraMini[];
}

/** The bars of these activities (their dates already worked out), first start first. Null when none has dates. */
export function miniGantt(filas: FilaGantt[], horasDel: (fecha: string) => number, cambiados: Set<string>): MiniGantt | null {
  const con = filas.filter((f) => f.tipo === "partida" && f.inicio && f.fin);
  if (!con.length) return null;
  const inicio = con.reduce((a, f) => (f.inicio < a ? f.inicio : a), con[0].inicio);
  const fin = con.reduce((a, f) => (f.fin > a ? f.fin : a), con[0].fin);
  const ids = new Set(con.map((f) => f.id));
  let habiles = 0;
  for (let d = inicio; d <= fin; d = sumarDias(d, 1)) if (horasDel(d) > 0) habiles++;
  const barras = con
    .map((f) => ({
      id: f.id,
      numero: f.numero,
      nombre: f.descripcion,
      inicio: f.inicio,
      fin: f.fin,
      desde: diasEntre(inicio, f.inicio),
      dias: Math.max(1, diasEntre(f.inicio, f.fin) + 1),
      critica: f.critica,
      cambio: cambiados.has(f.id),
      predecesoras: f.predecesoras.filter((p) => ids.has(p.id)).map((p) => ({ id: p.id, tipo: p.tipo })),
    }))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.numero.localeCompare(b.numero, undefined, { numeric: true }));
  return { inicio, fin, habiles, dias: diasEntre(inicio, fin) + 1, barras };
}
