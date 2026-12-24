// Rules of the 3D viewer inside the budget's side panel (redesign, phase 3):
// what linking or unlinking the viewer's selection does to one partida.
import type { ColumnaMemoria, ElementoVinculado, Memoria } from "./types";

export interface PlanVincular {
  /** Selected elements not linked to the partida yet: these get linked. */
  anadir: string[];
  /** Selected elements the partida already had: left as they are (their quantity is not re-read). */
  yaEstaban: number;
  /** Selected objects without an IFCGUID: they can't be linked. */
  sinGuid: number;
}

/** Linking the selection never re-measures what the partida already has (that would overwrite its quantity silently). */
export function planVincular(seleccion: (string | null)[], vinculados: Pick<ElementoVinculado, "ifcGuid">[]): PlanVincular {
  const tiene = new Set(vinculados.map((v) => v.ifcGuid));
  const anadir = new Set<string>();
  let yaEstaban = 0;
  let sinGuid = 0;
  const vistos = new Set<string>();
  for (const g of seleccion) {
    if (!g) {
      sinGuid++;
      continue;
    }
    if (vistos.has(g)) continue;
    vistos.add(g);
    if (tiene.has(g)) yaEstaban++;
    else anadir.add(g);
  }
  return { anadir: [...anadir], yaEstaban, sinGuid };
}

export interface PlanDesvincular {
  /** Selected elements of the partida without progress: these get unlinked (after asking). */
  quitar: string[];
  /** Selected elements of the partida marked as built: kept, so the progress isn't lost. */
  conAvance: number;
  /** Selected elements that aren't linked to this partida. */
  ajenos: number;
}

/** Only the partida's own elements are unlinked, and never the ones already built. */
export function planDesvincular(seleccion: (string | null)[], vinculados: Pick<ElementoVinculado, "ifcGuid" | "ejecutado">[]): PlanDesvincular {
  const de = new Map(vinculados.map((v) => [v.ifcGuid, v]));
  const quitar: string[] = [];
  let conAvance = 0;
  let ajenos = 0;
  for (const g of new Set(seleccion)) {
    const v = g ? de.get(g) : undefined;
    if (!v) ajenos++;
    else if (v.ejecutado) conAvance++;
    else quitar.push(v.ifcGuid);
  }
  return { quitar, conAvance, ajenos };
}

/** The models to load in the viewer for these elements, most used first. */
export function modelosDe(elementos: Pick<ElementoVinculado, "modelId">[]): string[] {
  const cuenta = new Map<string, number>();
  for (const e of elementos) if (e.modelId) cuenta.set(e.modelId, (cuenta.get(e.modelId) ?? 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export interface PlanMedir {
  /** Linked elements found in the loaded models, each with its new quantity (its memoria kept as it was). */
  upsert: { ifcGuid: string; modelId: string; cantidad: number | null; memoria: ElementoVinculado["memoria"] }[];
  /** Found, but without the chosen property: they count 0. */
  sinDato: number;
  /** Not in the loaded models: they keep the quantity they had. */
  noEncontrados: number;
  /** What the measured ones add up to. */
  suma: number;
}

/** Measuring the partida's linked elements again with the values read from the model. */
export function planMedir(vinculados: ElementoVinculado[], medidos: Map<string, number | null>, memorias?: Map<string, Memoria | null>): PlanMedir {
  const upsert = vinculados
    .filter((v) => medidos.has(v.ifcGuid))
    .map((v) => ({ ifcGuid: v.ifcGuid, modelId: v.modelId, cantidad: medidos.get(v.ifcGuid) ?? null, memoria: memorias?.get(v.ifcGuid) ?? v.memoria }));
  return {
    upsert,
    sinDato: upsert.filter((u) => u.cantidad === null).length,
    noEncontrados: vinculados.length - upsert.length,
    suma: upsert.reduce((s, u) => s + (u.cantidad ?? 0), 0),
  };
}

/** Linked elements that have no quantity (the partida can't take its metrado from them). */
export function sinCantidad(vinculados: Pick<ElementoVinculado, "cantidad">[]): number {
  return vinculados.filter((v) => v.cantidad === null).length;
}

export interface RevisionPartida {
  /** The partida's models whose loaded version isn't the last one reviewed. */
  versionesNuevas: string[];
  /** Linked elements missing from the loaded version, without progress (they can be removed). */
  faltan: string[];
  /** Missing elements already built: they are kept, with their quantity. */
  faltanConAvance: number;
  /** What the stored quantities add up to. */
  guardada: number;
  /** What they add up to in the loaded version (missing ones count 0, built ones keep theirs); null when not measured. */
  actual: number | null;
  /** Model data of the memoria that changed (e.g. Tipo IFCWALL -> IFCCOLUMN with the same IFCGUID). */
  datos: CambioDato[];
  /** The measured quantity differs from the stored one. */
  difiere: boolean;
  /** The elements or the quantity differ from what is stored. */
  cambia: boolean;
}

/**
 * The partida against the model version loaded in the viewer: linked elements
 * that are gone (e.g. walls remodelled as columns get new IFCGUIDs) and the
 * quantity its elements add up to now. Nothing is saved: a person decides.
 */
export function revisarPartida(
  vinculados: Pick<ElementoVinculado, "ifcGuid" | "modelId" | "cantidad" | "ejecutado">[],
  cargados: Set<string>,
  encontrados: Set<string>,
  medidos: Map<string, number | null> | null,
  versionesNuevas: string[],
  datos: CambioDato[] = []
): RevisionPartida {
  const faltan: string[] = [];
  let faltanConAvance = 0;
  let guardada = 0;
  let actual = 0;
  for (const v of vinculados) {
    guardada += v.cantidad ?? 0;
    if (!cargados.has(v.modelId)) {
      actual += v.cantidad ?? 0; // model not loaded: nothing to compare
      continue;
    }
    if (!encontrados.has(v.ifcGuid)) {
      if (v.ejecutado) {
        faltanConAvance++;
        actual += v.cantidad ?? 0; // kept on purpose: not something to fix here
      } else faltan.push(v.ifcGuid);
      continue;
    }
    actual += medidos ? (medidos.get(v.ifcGuid) ?? 0) : (v.cantidad ?? 0);
  }
  const difiere = medidos !== null && Math.abs(actual - guardada) > Math.max(1e-6, Math.abs(guardada) * 1e-4);
  return {
    versionesNuevas,
    faltan,
    faltanConAvance,
    guardada,
    actual: medidos ? actual : null,
    datos,
    difiere,
    cambia: faltan.length > 0 || difiere || datos.length > 0,
  };
}

export interface CambioDato {
  columna: string;
  antes: string;
  ahora: string;
  elementos: number;
}

/**
 * The memoria's model data (Tipo, Level…) saved when the element was linked,
 * against what the loaded version says now. An element can keep its IFCGUID
 * and still change: a wall exported now as a column. Only values that were
 * saved and now read differently count (a column added later is not a change).
 */
export function cambiosDeDatos(
  vinculados: Pick<ElementoVinculado, "ifcGuid" | "memoria">[],
  ahora: Map<string, Memoria | null>,
  columnas: Pick<ColumnaMemoria, "id" | "label" | "fuente">[]
): CambioDato[] {
  const out = new Map<string, CambioDato>();
  for (const v of vinculados) {
    const nueva = ahora.get(v.ifcGuid);
    if (!v.memoria || !nueva) continue;
    for (const c of columnas) {
      if (c.fuente !== "modelo") continue;
      const antes = v.memoria[c.id] ?? "";
      const despues = nueva[c.id] ?? "";
      if (!antes || !despues || antes === despues) continue;
      const k = `${c.id}|${antes}|${despues}`;
      const x = out.get(k) ?? { columna: c.label, antes, ahora: despues, elementos: 0 };
      x.elementos++;
      out.set(k, x);
    }
  }
  return [...out.values()].sort((a, b) => b.elementos - a.elementos);
}

/**
 * The linked elements whose memoria lacks model data that the loaded version has (they were
 * linked before a column existed, or never read): each one with its quantity as stored and
 * its memoria completed, ready to save. Data that changed are not here (see cambiosDeDatos).
 */
export function datosPorGuardar(
  vinculados: Pick<ElementoVinculado, "ifcGuid" | "modelId" | "cantidad" | "memoria">[],
  ahora: Map<string, Memoria | null>,
  columnas: Pick<ColumnaMemoria, "id" | "fuente">[]
): { ifcGuid: string; modelId: string; cantidad: number | null; memoria: Memoria }[] {
  const delModelo = columnas.filter((c) => c.fuente === "modelo");
  const out: { ifcGuid: string; modelId: string; cantidad: number | null; memoria: Memoria }[] = [];
  for (const v of vinculados) {
    const nueva = ahora.get(v.ifcGuid);
    if (!nueva) continue;
    if (!delModelo.some((c) => !v.memoria?.[c.id] && nueva[c.id])) continue;
    const memoria: Memoria = {};
    for (const c of delModelo) memoria[c.id] = v.memoria?.[c.id] || nueva[c.id] || "";
    out.push({ ifcGuid: v.ifcGuid, modelId: v.modelId, cantidad: v.cantidad, memoria });
  }
  return out;
}

export interface EstadoElemento {
  estado: "ok" | "falta" | "modificado";
  /** Why, in site words (for the memoria's tooltip). */
  motivos: string[];
}

/** "Cotas · Área (m²)" -> "Área". */
function nombreMedida(etiqueta: string): string {
  return (etiqueta.split("·").pop() ?? etiqueta).replace(/\s*\(.*\)\s*$/, "").trim() || "La cantidad";
}

const numero = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/**
 * Each linked element against the loaded version, for the memoria's «Estado»
 * column: gone, changed (its quantity or its saved model data) or OK. Elements
 * of models that aren't loaded get no entry (they weren't checked).
 */
export function estadosDeElementos(
  vinculados: Pick<ElementoVinculado, "ifcGuid" | "modelId" | "cantidad" | "ejecutado" | "memoria">[],
  cargados: Set<string>,
  encontrados: Set<string>,
  medidos: Map<string, number | null> | null,
  ahora: Map<string, Memoria | null> | null,
  columnas: Pick<ColumnaMemoria, "id" | "label" | "fuente">[],
  medida: { etiqueta: string; unidad: string } | null
): Map<string, EstadoElemento> {
  const out = new Map<string, EstadoElemento>();
  for (const v of vinculados) {
    if (!cargados.has(v.modelId)) continue;
    if (!encontrados.has(v.ifcGuid)) {
      out.set(v.ifcGuid, {
        estado: "falta",
        motivos: ["Elemento no encontrado en la versión actual del modelo BIM." + (v.ejecutado ? " Está ejecutado: se conserva con su cantidad." : "")],
      });
      continue;
    }
    const motivos: string[] = [];
    if (medidos && medida && medidos.has(v.ifcGuid)) {
      const nuevo = medidos.get(v.ifcGuid) ?? 0;
      const antes = v.cantidad;
      if (antes === null || Math.abs(nuevo - antes) > Math.max(1e-6, Math.abs(antes) * 1e-4)) {
        const u = medida.unidad ? ` ${medida.unidad}` : "";
        motivos.push(
          antes === null
            ? `Sin cantidad guardada: en esta versión mide ${numero(nuevo)}${u}.`
            : `Propiedad modificada: ${nombreMedida(medida.etiqueta)} cambió de ${numero(antes)}${u} a ${numero(nuevo)}${u} respecto a lo guardado.`
        );
      }
    }
    const nueva = ahora?.get(v.ifcGuid);
    if (v.memoria && nueva) {
      for (const c of columnas) {
        if (c.fuente !== "modelo") continue;
        const a = v.memoria[c.id] ?? "";
        const b = nueva[c.id] ?? "";
        if (a && b && a !== b) motivos.push(`${c.label} cambió de ${a} a ${b}.`);
      }
    }
    out.set(v.ifcGuid, { estado: motivos.length ? "modificado" : "ok", motivos });
  }
  return out;
}
