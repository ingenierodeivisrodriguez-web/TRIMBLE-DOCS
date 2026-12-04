// Floors of the project (owner's request of 03-12-2026): their order by level and renaming a floor
// (its points change code; the old code stays in their history). Pure rules with tests.

import { armarCodigo, errorSegmento, leerCodigo, normalizarSegmento } from "./codigos";

/**
 * Where a floor goes when sorted by level: basements first (S0, PS1, SS2… the deeper, the earlier),
 * then the floors by number (P1, P04, P5…), then roofs (CUB, TERR, AZ…); others in between.
 */
export function ordenNivel(piso: string): number {
  const p = normalizarSegmento(piso);
  const sotano = /^(?:SS|PS|ST|SOT|SO|S)(\d+)$/.exec(p);
  if (sotano) return -Number(sotano[1]) - 0.5;
  const nivel = /^(?:PISO|NIV|PI|N|P|L)?(\d+)$/.exec(p);
  if (nivel) return Number(nivel[1]);
  if (/^(CUB|CUBIERTA|TERR|TERRAZA|AZ|AZOTEA|AT|ATICO|PH)/.test(p)) return 100000;
  return 50000;
}

/** Floors by level (then by name). */
export function compararPisos(a: string, b: string): number {
  return ordenNivel(a) - ordenNivel(b) || a.localeCompare(b, "es", { numeric: true });
}

/** A point as renaming needs it. */
interface PuntoCodigo {
  id: string;
  version: number;
  codigo: string;
  torre: string;
  piso: string;
}

/** What renaming a floor does to each of its points (or why it cannot be done). */
export type PlanRenombrar = { cambios: { id: string; version: number; codigo: string; anterior: string }[]; torre: string; piso: string } | { error: string };

/**
 * Renaming floor `origen` as `destino`: every point of that floor (inactive ones too: codes are never
 * reused) gets the new tower and floor in its code. Not done when a new code is already taken.
 */
export function planRenombrarPiso(puntos: readonly PuntoCodigo[], origen: { torre: string; piso: string }, destino: { torre: string; piso: string }): PlanRenombrar {
  const torre = normalizarSegmento(destino.torre);
  const piso = normalizarSegmento(destino.piso);
  const e = errorSegmento("torre", torre) || errorSegmento("piso", piso);
  if (e) return { error: e };
  if (torre === origen.torre && piso === origen.piso) return { error: "El piso ya se llama así." };
  const delPiso = puntos.filter((p) => p.torre === origen.torre && p.piso === origen.piso);
  const usados = new Set(puntos.filter((p) => !delPiso.includes(p)).map((p) => p.codigo));
  const cambios: { id: string; version: number; codigo: string; anterior: string }[] = [];
  const repetidos: string[] = [];
  for (const p of delPiso) {
    const partes = leerCodigo(p.codigo);
    if (!partes) return { error: `El código ${p.codigo} no se puede leer.` };
    const codigo = armarCodigo({ ...partes, torre, piso });
    if (usados.has(codigo)) repetidos.push(codigo);
    usados.add(codigo);
    cambios.push({ id: p.id, version: p.version, codigo, anterior: p.codigo });
  }
  if (repetidos.length) return { error: `Ya existe${repetidos.length > 1 ? "n" : ""} ${repetidos.join(", ")}: cambie primero ${repetidos.length > 1 ? "esos puntos" : "ese punto"} o elija otro nombre.` };
  return { cambios, torre, piso };
}
