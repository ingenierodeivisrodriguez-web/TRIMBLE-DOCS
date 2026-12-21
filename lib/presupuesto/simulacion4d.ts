// The 4D simulation of the BIM sequence: each model element takes the dates of
// the schedule activity that builds it (its partida, on its level when the
// partida is split by level), and on a given day it is built, being built or
// still to come. Pure logic: the viewer only paints what this says.
import { asignacionesDe, cumpleUbicacion } from "./avance";
import { plegar } from "./format";
import { SIN_NIVEL_BIM, type ElementoBim } from "./modeloBim";
import type { ElementoVinculado, TareaBase } from "./types";

export type Estado4D = "hecho" | "curso" | "pendiente";

/** An activity of the schedule as the simulation sees it. */
export interface Actividad4D {
  id: string;
  /** Partidas it does. */
  partidas: string[];
  /** Names of its work packages, outermost first (a level's name among them when split by level). */
  paquetes: string[];
  inicio: string;
  fin: string;
}

const clave = (t: string) => plegar(t).replace(/\s+/g, " ").trim().toUpperCase();

/** "modelId|runtimeId": an element's key in the simulation. */
export const claveElemento = (e: Pick<ElementoBim, "modelId" | "id">) => `${e.modelId}|${e.id}`;

/**
 * The dates of each element: for each of its partidas, the activity of that
 * partida in a package named like its level, or every activity of the partida
 * when none is (from the first start to the last finish). Elements of no
 * scheduled activity are left out.
 */
export function fechasDeElementos(
  elementos: ElementoBim[],
  nivelDe: Map<ElementoBim, string>,
  partidasDe: Map<string, string[]>,
  actividades: Actividad4D[]
): Map<string, { inicio: string; fin: string; actividades: string[] }> {
  const porPartida = new Map<string, Actividad4D[]>();
  for (const a of actividades) for (const p of a.partidas) porPartida.set(p, [...(porPartida.get(p) ?? []), a]);
  const out = new Map<string, { inicio: string; fin: string; actividades: string[] }>();
  for (const e of elementos) {
    const nivel = nivelDe.get(e) ?? SIN_NIVEL_BIM;
    const elegidas: Actividad4D[] = [];
    for (const p of (e.guid && partidasDe.get(e.guid)) || []) {
      const todas = porPartida.get(p) ?? [];
      const delNivel = nivel === SIN_NIVEL_BIM ? [] : todas.filter((a) => a.paquetes.some((x) => clave(x) === clave(nivel)));
      elegidas.push(...(delNivel.length ? delNivel : todas));
    }
    if (!elegidas.length) continue;
    out.set(claveElemento(e), {
      inicio: elegidas.reduce((m, a) => (a.inicio < m ? a.inicio : m), elegidas[0].inicio),
      fin: elegidas.reduce((m, a) => (a.fin > m ? a.fin : m), elegidas[0].fin),
      actividades: [...new Set(elegidas.map((a) => a.id))],
    });
  }
  return out;
}

/** On a day (YYYY-MM-DD): before its start, to come; from start to finish (both included), being built; after, built. */
export function estadoEn(fecha: string, r: { inicio: string; fin: string }): Estado4D {
  return fecha < r.inicio ? "pendiente" : fecha > r.fin ? "hecho" : "curso";
}

/** Every element's state on a day, and how many in each. */
export function estadosEn(fecha: string, fechas: Map<string, { inicio: string; fin: string }>): { estados: Map<string, Estado4D>; cuenta: Record<Estado4D, number> } {
  const estados = new Map<string, Estado4D>();
  const cuenta: Record<Estado4D, number> = { hecho: 0, curso: 0, pendiente: 0 };
  for (const [k, r] of fechas) {
    const s = estadoEn(fecha, r);
    estados.set(k, s);
    cuenta[s]++;
  }
  return { estados, cuenta };
}

/** A schedule row as the simulation reads it (a Gantt row). */
export interface FilaActividad4D {
  id: string;
  tipo: string;
  descripcion: string;
  asignaciones: { partida: string }[];
  ancestros: string[];
  inicio: string;
  fin: string;
}

/**
 * The schedule's activities as the simulation sees them: each activity row with
 * its partidas (itself when it has none: the budget's own outline) and the names
 * of its packages, outermost first.
 */
export function actividadesDe4D(filas: FilaActividad4D[], nombrePaquete: (id: string) => string | undefined): (Actividad4D & { nombre: string })[] {
  return filas
    .filter((f) => f.tipo === "partida")
    .map((f) => ({
      id: f.id,
      nombre: f.descripcion,
      partidas: f.asignaciones.length ? f.asignaciones.map((a) => a.partida) : [f.id],
      paquetes: f.ancestros.map((id) => nombrePaquete(id) ?? "").filter(Boolean),
      inicio: f.inicio,
      fin: f.fin,
    }));
}

/** The activities being built on a day that have model elements (the ones the viewer shows moving). */
export function actividadesEnCurso<T extends { id: string; inicio: string; fin: string }>(fecha: string, actividades: T[], fechas: Map<string, { actividades: string[] }>): T[] {
  if (!fecha) return [];
  const usadas = new Set([...fechas.values()].flatMap((r) => r.actividades));
  return actividades.filter((a) => usadas.has(a.id) && a.inicio <= fecha && fecha <= a.fin);
}

/**
 * Programación's 4D (the official schedule): each element linked to a partida,
 * by IFCGUID, takes the dates of the activities that do that partida in its
 * place (the same rule as the activity's 3D view), from the first start to the
 * last finish. Elements of no dated activity are left out.
 */
export function fechasDeVinculados(
  tareas: Pick<TareaBase, "id" | "tipo" | "costo" | "asignaciones" | "ubicacion" | "inicio" | "fin">[],
  elementos: Pick<ElementoVinculado, "itemId" | "ifcGuid" | "memoria">[]
): Map<string, { inicio: string; fin: string; actividades: string[] }> {
  const porPartida = new Map<string, typeof tareas>();
  for (const t of tareas) {
    if (!t.inicio || !t.fin) continue;
    for (const a of asignacionesDe(t as TareaBase)) porPartida.set(a.partida, [...(porPartida.get(a.partida) ?? []), t]);
  }
  const out = new Map<string, { inicio: string; fin: string; actividades: string[] }>();
  for (const e of elementos) {
    for (const t of porPartida.get(e.itemId) ?? []) {
      if (!cumpleUbicacion(e.memoria, t.ubicacion)) continue;
      const r = out.get(e.ifcGuid);
      if (!r) out.set(e.ifcGuid, { inicio: t.inicio, fin: t.fin, actividades: [t.id] });
      else {
        if (t.inicio < r.inicio) r.inicio = t.inicio;
        if (t.fin > r.fin) r.fin = t.fin;
        if (!r.actividades.includes(t.id)) r.actividades.push(t.id);
      }
    }
  }
  return out;
}

/** How an element looks in the viewer on the day: its state, what is still to come hidden or see-through, or grey without an activity. */
export type Visual4D = "hecho" | "curso" | "oculto" | "fantasma" | "sinProgramar";
export function visual4D(estado: Estado4D | undefined, pendiente: "oculto" | "transparente"): Visual4D {
  return !estado ? "sinProgramar" : estado === "pendiente" ? (pendiente === "oculto" ? "oculto" : "fantasma") : estado;
}
