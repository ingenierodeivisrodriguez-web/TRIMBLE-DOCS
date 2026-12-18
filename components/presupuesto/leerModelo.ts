// Reads every element of the models loaded in an embedded Trimble viewer: its type, IFCGUID,
// level and numeric properties, and which partidas of the budget it already belongs to (by
// IFCGUID). Shared by «Con el modelo BIM» and the schedule assistant's model candidates.
import type { ViewerAPI } from "trimble-connect-workspace-api";
import { buildDataset, type ModelDataset, type ObjectRecord, type RawObject } from "../../lib/graficos/modelData";
import { normalizeGuid, type PropertySetLike, resolveIfcGuid } from "../../lib/propiedades/ifcGuid";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { asignarNiveles, esElementoFisico, nivelDePropiedades, type ElementoBim } from "../../lib/presupuesto/modeloBim";
import type { ElementoVinculado } from "../../lib/presupuesto/types";

const LOTE = 250;

export interface ElementosLeidos {
  /** Physical elements (with geometry), each with its level. */
  elementos: ElementoBim[];
  niveles: string[];
  nivelDe: Map<ElementoBim, string>;
  origen: "propiedades" | "altura";
  /** The budget's links of these elements. */
  asociados: ElementoVinculado[];
  /** Partidas of each element (by IFCGUID). */
  partidasDe: Map<string, string[]>;
  /** Each element's properties by IFCGUID, and the models' fields (to measure partidas). */
  registros: Map<string, ObjectRecord>;
  datasets: ModelDataset[];
}

/** Reads the loaded models `modelIds` (already loaded in the viewer), reporting progress in words. */
export async function leerElementosModelo(
  v: ViewerAPI,
  modelIds: Set<string>,
  nombreDe: (modelId: string) => string,
  api: Pick<PresupuestoApi, "elementosDe">,
  onEstado: (texto: string) => void,
): Promise<ElementosLeidos> {
  onEstado("Leyendo los elementos...");
  const grupos = ((await v.getObjects()) ?? []).filter((g) => modelIds.has(g.modelId));
  const elementos: ElementoBim[] = [];
  const crudos = new Map<string, { raws: RawObject[]; guids: (string | null)[] }>();
  let hechos = 0;
  const total = grupos.reduce((s, g) => s + (g.objects?.length ?? 0), 0);
  for (const g of grupos) {
    const ids = (g.objects ?? []).map((o) => o.id).filter((n): n is number => typeof n === "number");
    for (let i = 0; i < ids.length; i += LOTE) {
      const lote = ids.slice(i, i + LOTE);
      const [props, cajas] = await Promise.all([v.getObjectProperties(g.modelId, lote), v.getObjectBoundingBoxes(g.modelId, lote).catch(() => [])]);
      const zDe = new Map((cajas ?? []).map((c) => [c.id, c.boundingBox?.min?.z]));
      for (const p of props ?? []) {
        const sets = (p.properties ?? []) as PropertySetLike[];
        const guid = resolveIfcGuid(null, sets).guid ?? normalizeGuid((p as { externalId?: unknown }).externalId);
        const z = zDe.get(p.id);
        // Containers (project, building, level...) have no geometry: they are left out.
        if (typeof z !== "number" && !p.class) continue;
        elementos.push({ modelId: g.modelId, id: p.id, guid, clase: p.class ?? "", nombre: p.product?.name ?? "", nivelPropio: nivelDePropiedades(sets), zmin: typeof z === "number" ? z : null });
        const c = crudos.get(g.modelId) ?? { raws: [], guids: [] };
        c.raws.push(p as RawObject);
        c.guids.push(guid);
        crudos.set(g.modelId, c);
      }
      hechos += lote.length;
      onEstado(`Leyendo los elementos... ${hechos.toLocaleString("es-CO")} de ${total.toLocaleString("es-CO")}`);
    }
  }
  const fisicos = elementos.filter((e) => e.zmin !== null && esElementoFisico(e.clase));
  const { niveles, nivelDe, origen } = asignarNiveles(fisicos);
  const guids = new Set(fisicos.map((e) => e.guid).filter((g): g is string => !!g));
  // By IFCGUID in the whole budget.
  onEstado("Buscando las partidas de los elementos...");
  const asociados = guids.size ? await api.elementosDe({ ifcGuids: [...guids] }) : [];
  const partidasDe = new Map<string, string[]>();
  for (const a of asociados) partidasDe.set(a.ifcGuid, [...new Set([...(partidasDe.get(a.ifcGuid) ?? []), a.itemId])]);
  const datasets: ModelDataset[] = [];
  const registros = new Map<string, ObjectRecord>();
  for (const [modelId, c] of crudos) {
    const ds = buildDataset(modelId, nombreDe(modelId), c.raws);
    ds.records.forEach((rec, i) => {
      const g = c.guids[i];
      if (g) {
        rec.ifcGuid = g;
        registros.set(g, rec);
      }
    });
    datasets.push(ds);
  }
  return { elementos: fisicos, niveles, nivelDe, origen, asociados, partidasDe, registros, datasets };
}
