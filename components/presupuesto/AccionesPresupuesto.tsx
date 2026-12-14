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
 * What the schedule screens may do to the budget: create partidas in a chapter
 * (the budget is saved at once, so the model elements can be linked to them).
 */
export interface AccionesPresupuesto {
  capitulos: CapituloDestino[];
  catalogo: PartidaCatalogo[];
  /** Answers the new partidas' ids, in order. Fails if the budget has other unsaved changes. */
  crearPartidas: (destino: CapituloDestino, partidas: PartidaNueva[]) => Promise<string[]>;
}

export const AccionesPresupuestoContext = createContext<AccionesPresupuesto | null>(null);

export function useAccionesPresupuesto(): AccionesPresupuesto | null {
  return useContext(AccionesPresupuestoContext);
}
