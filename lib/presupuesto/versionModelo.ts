// Phase 8: a model's new version. The budget remembers which version of each
// model a person last reviewed; when the viewer loads another one, it shows
// what the change does to the links (elements that are gone, quantities and
// activity shares that would change). Nothing is recalculated on its own: a
// person removes the dead links, updates the quantities and re-splits.
import { partesDeActividades, type EnlacePartida } from "./partidasActividad";
import { cambiosDeDatos, type CambioDato } from "./miniVisor";
import type { Actividad, ColumnaMemoria, ElementoActividad, ElementoVinculado, Memoria } from "./types";

export interface RevisionModelo {
  modelId: string;
  versionId: string;
  /** ISO time it was marked as reviewed. */
  revisadoAt: string;
  revisadoPor: string | null;
}

export interface ModeloConVersion {
  fileId: string;
  versionId: string;
  nombre: string;
}

export type CambioVersion = "primera" | "igual" | "nueva" | "desconocida";

export interface EstadoVersion extends ModeloConVersion {
  revisada: RevisionModelo | null;
  cambio: CambioVersion;
}

/** The last reviewed version of each model. */
export function ultimasRevisiones(revisiones: RevisionModelo[]): Map<string, RevisionModelo> {
  const out = new Map<string, RevisionModelo>();
  for (const r of revisiones) {
    const antes = out.get(r.modelId);
    if (!antes || r.revisadoAt > antes.revisadoAt) out.set(r.modelId, r);
  }
  return out;
}

/** For each model read, whether its version is the one reviewed last. */
export function estadoVersiones(modelos: ModeloConVersion[], revisiones: RevisionModelo[]): EstadoVersion[] {
  const ultimas = ultimasRevisiones(revisiones);
  return modelos.map((m) => {
    const revisada = ultimas.get(m.fileId) ?? null;
    const cambio: CambioVersion = !m.versionId ? "desconocida" : !revisada ? "primera" : revisada.versionId === m.versionId ? "igual" : "nueva";
    return { ...m, revisada, cambio };
  });
}

export interface VinculoPartida {
  itemId: string;
  ifcGuid: string;
  modelId: string;
  cantidad: number | null;
  /** The day it was marked as built (null: not yet). */
  ejecutado?: string | null;
}

export interface FaltantesPartida {
  itemId: string;
  /** Links that can be removed. */
  guids: string[];
  /** Links with progress marked: kept, the person decides outside this review. */
  conAvance: string[];
}

export interface FaltantesActividad {
  actividadId: string;
  guids: string[];
}

export interface Faltantes {
  partidas: FaltantesPartida[];
  actividades: FaltantesActividad[];
  /** Different elements that are gone. */
  elementos: number;
}

/**
 * The links (to partidas and to activities) of the models read whose element
 * is not in them anymore. `presentes`: every IFCGUID read from those models.
 */
export function faltantesEnModelo(modelos: Set<string>, presentes: Set<string>, partidas: VinculoPartida[], actividades: ElementoActividad[]): Faltantes {
  const falta = (e: { modelId: string; ifcGuid: string }) => modelos.has(e.modelId) && !presentes.has(e.ifcGuid);
  const porPartida = new Map<string, FaltantesPartida>();
  const elementos = new Set<string>();
  for (const v of partidas) {
    if (!falta(v)) continue;
    elementos.add(v.ifcGuid);
    const f = porPartida.get(v.itemId) ?? { itemId: v.itemId, guids: [], conAvance: [] };
    (v.ejecutado ? f.conAvance : f.guids).push(v.ifcGuid);
    porPartida.set(v.itemId, f);
  }
  const porActividad = new Map<string, FaltantesActividad>();
  for (const v of actividades) {
    if (!falta(v)) continue;
    elementos.add(v.ifcGuid);
    const f = porActividad.get(v.actividadId) ?? { actividadId: v.actividadId, guids: [] };
    f.guids.push(v.ifcGuid);
    porActividad.set(v.actividadId, f);
  }
  return { partidas: [...porPartida.values()], actividades: [...porActividad.values()], elementos: elementos.size };
}

export interface CambioReparto {
  actividadId: string;
  partida: string;
  antes: number;
  despues: number;
}

/**
 * How the share of each activity in its partidas would change with the new
 * version: before, with the stored quantities and every link; after, without
 * the removable links that are gone and with the model's new quantities (`nuevas`, by
 * partida and IFCGUID). Only changes over 0.01 % are returned.
 */
export function cambiosDeReparto(
  actividades: Pick<Actividad, "id" | "asignaciones">[],
  elementosActividad: ElementoActividad[],
  vinculos: VinculoPartida[],
  faltan: Faltantes,
  nuevas: Map<string, number | null>,
  porConteo: (itemId: string) => boolean = () => false
): CambioReparto[] {
  const k = (itemId: string, guid: string) => `${itemId}|${guid}`;
  // Links with progress are kept (they are not offered for removal), so they still count.
  const idos = new Set(faltan.partidas.flatMap((f) => f.guids.map((g) => k(f.itemId, g))));
  const idosAct = new Set(faltan.actividades.flatMap((f) => f.guids.map((g) => `${f.actividadId}|${g}`)));
  const antes: EnlacePartida[] = vinculos.map((v) => ({ itemId: v.itemId, ifcGuid: v.ifcGuid, cantidad: v.cantidad }));
  const despues: EnlacePartida[] = vinculos
    .filter((v) => !idos.has(k(v.itemId, v.ifcGuid)))
    .map((v) => ({ itemId: v.itemId, ifcGuid: v.ifcGuid, cantidad: nuevas.has(k(v.itemId, v.ifcGuid)) ? nuevas.get(k(v.itemId, v.ifcGuid))! : v.cantidad }));
  const actDespues = elementosActividad.filter((e) => !idosAct.has(`${e.actividadId}|${e.ifcGuid}`));
  const pa = new Map(partesDeActividades(actividades, elementosActividad, antes, porConteo).map((p) => [`${p.actividadId}|${p.partida}`, p.pct]));
  const pd = new Map(partesDeActividades(actividades, actDespues, despues, porConteo).map((p) => [`${p.actividadId}|${p.partida}`, p.pct]));
  const out: CambioReparto[] = [];
  for (const clave of new Set([...pa.keys(), ...pd.keys()])) {
    const a = pa.get(clave) ?? 0;
    const d = pd.get(clave) ?? 0;
    if (Math.abs(a - d) <= 0.01) continue;
    const [actividadId, partida] = clave.split("|");
    out.push({ actividadId, partida, antes: a, despues: d });
  }
  return out.sort((x, y) => x.actividadId.localeCompare(y.actividadId) || x.partida.localeCompare(y.partida));
}

/** The short form of a version id shown to people. */
export const versionCorta = (v: string) => (v ? (v.length > 10 ? `…${v.slice(-8)}` : v) : "sin dato");

export interface DatosPartida {
  itemId: string;
  cambios: CambioDato[];
  /** The elements whose saved data reads differently now (to see them in the viewer). */
  guids: string[];
}

/**
 * Partidas whose linked elements keep their IFCGUID but changed data in the
 * new version (a wall exported now as a column): the memoria's model columns
 * saved at linking against what the loaded version says. Same rule as the
 * budget panel's warning, so both say the same.
 */
export function cambiosDeDatosPorPartida(
  elementos: Pick<ElementoVinculado, "itemId" | "ifcGuid" | "memoria">[],
  ahora: Map<string, Memoria | null>,
  columnas: Pick<ColumnaMemoria, "id" | "label" | "fuente">[]
): DatosPartida[] {
  const porPartida = new Map<string, Pick<ElementoVinculado, "itemId" | "ifcGuid" | "memoria">[]>();
  for (const e of elementos) porPartida.set(e.itemId, [...(porPartida.get(e.itemId) ?? []), e]);
  const out: DatosPartida[] = [];
  for (const [itemId, vinc] of porPartida) {
    const cambios = cambiosDeDatos(vinc, ahora, columnas);
    if (!cambios.length) continue;
    const guids = vinc.filter((v) => cambiosDeDatos([v], ahora, columnas).length > 0).map((v) => v.ifcGuid);
    out.push({ itemId, cambios, guids });
  }
  return out;
}
