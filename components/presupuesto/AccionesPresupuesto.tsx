"use client";

import { createContext, useContext } from "react";
import type { PartidaCatalogo } from "../../lib/presupuesto/types";

/** A chapter where new partidas can go: a title of a subpresupuesto, or the subpresupuesto's end. */
export interface CapituloDestino {
  spId: string;
  /** null: at the end of the subpresupuesto. */
  tituloId: string | null;
  nombre: string;
}

/** A partida to create in the budget: copied from the catalog, or new (without its analysis). */
export type PartidaNueva = { catalogoId: string } | { descripcion: string; unidad: string };

/**
 * A partida the budget got for a request: created now, or the same one the chapter already had
 * (same unit, and the same catalog partida or the same code and description), which is reused.
 */
export interface PartidaCreada {
  id: string;
  existente: boolean;
}

/**
 * What the schedule screens may do to the budget: create partidas in a chapter
 * (the budget is saved at once, so the model elements can be linked to them).
 */
export interface AccionesPresupuesto {
  capitulos: CapituloDestino[];
  catalogo: PartidaCatalogo[];
  /**
   * Answers each partida's row, in order: a partida the chapter already has is reused, never
   * repeated. Fails if it has to create one and the budget has other unsaved changes.
   */
  crearPartidas: (destino: CapituloDestino, partidas: PartidaNueva[]) => Promise<PartidaCreada[]>;
  /** The row of the chapter a partida would go into instead of a new one, with its item number and name. */
  yaEnCapitulo: (destino: CapituloDestino, partida: PartidaNueva) => { id: string; numero: string; descripcion: string } | null;
}

export const AccionesPresupuestoContext = createContext<AccionesPresupuesto | null>(null);

export function useAccionesPresupuesto(): AccionesPresupuesto | null {
  return useContext(AccionesPresupuestoContext);
}
