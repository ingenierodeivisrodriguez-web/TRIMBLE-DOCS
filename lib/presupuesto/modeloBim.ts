// What the budget's own 3D viewer reads from the IFC models (with Realidad
// aumentada's IFC reader): the levels in height order, the element types and
// which elements are linked to partidas. The base of the summary the AI will
// get to propose the sequence (never prices).
import { SIN_NIVEL, type ArchivoLeido } from "../ra/modelo";
import type { PasoPrueba } from "./visorIncrustado";

export interface NivelModelo {
  nivel: string;
  elementos: number;
  /** Lowest point of its elements (metres, height), to order the levels bottom to top. */
  cota: number;
}

/** The levels of the files, bottom to top (elements without a level at the end). */
export function nivelesPorAltura(archivos: ArchivoLeido[]): NivelModelo[] {
  const porNivel = new Map<string, NivelModelo>();
  for (const a of archivos) {
    for (const e of a.elementos) {
      const n = porNivel.get(e.nivel) ?? { nivel: e.nivel, elementos: 0, cota: Infinity };
      n.elementos++;
      for (const p of e.piezas) for (let i = 1; i < p.posiciones.length; i += 3) n.cota = Math.min(n.cota, a.origen[1] + p.posiciones[i]);
      porNivel.set(e.nivel, n);
    }
  }
  return [...porNivel.values()]
    .map((n) => ({ ...n, cota: Number.isFinite(n.cota) ? Math.round(n.cota * 100) / 100 : 0 }))
    .sort((x, y) => Number(x.nivel === SIN_NIVEL) - Number(y.nivel === SIN_NIVEL) || x.cota - y.cota || x.nivel.localeCompare(y.nivel, "es", { numeric: true }));
}

export interface Cruce {
  /** Elements of the model linked to at least one partida. */
  coinciden: number;
  /** Partidas with elements in the model. */
  partidas: number;
  /** The partidas of each linked element (by IFCGUID). */
  porGuid: Map<string, string[]>;
}

/** Which elements of the model are linked to partidas of the budget (by IFCGUID). */
export function cruceConPresupuesto(guids: string[], asociados: { ifcGuid: string; itemId: string }[]): Cruce {
  const enModelo = new Set(guids);
  const porGuid = new Map<string, string[]>();
  for (const a of asociados) {
    if (!enModelo.has(a.ifcGuid)) continue;
    const lista = porGuid.get(a.ifcGuid) ?? [];
    if (!lista.includes(a.itemId)) lista.push(a.itemId);
    porGuid.set(a.ifcGuid, lista);
  }
  return { coinciden: porGuid.size, partidas: new Set([...porGuid.values()].flat()).size, porGuid };
}

const PASOS: [string, string][] = [
  ["modelos", "Listar los modelos del presupuesto"],
  ["descarga", "Descargar el IFC"],
  ["lectura", "Leer el IFC en el navegador"],
  ["niveles", "Niveles del modelo (de abajo hacia arriba)"],
  ["clases", "Tipos de elementos"],
  ["guid", "IFCGUID de los elementos"],
  ["cruce", "Cruce con las partidas del presupuesto"],
  ["color", "Pintar por nivel"],
  ["foto", "Tomar una foto del visor"],
];

export function pasosVisorPropio(): PasoPrueba[] {
  return PASOS.map(([clave, nombre]) => ({ clave, nombre, estado: "pendiente", detalle: "" }));
}
