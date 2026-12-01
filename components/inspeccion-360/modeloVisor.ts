// Reading the models loaded in the 3D viewer for the elements of a 360° point: boxes, classes,
// names and IFC GUIDs of the elements around the tripod (read once per model version and kept for
// the session), the elements selected in the viewer, and painting / selecting a point's elements.
// It only reads the models: nothing is written in them (owner's rule 1).

import type { ModelSpec, ObjectProperties, ViewerAPI } from "trimble-connect-workspace-api";
import { listModelObjects, readObjectGuids, type ViewerLike } from "../../lib/graficos/viewerReader";
import { type Caja, cajaDeVisor, claseNormal, claveRef, distanciaACaja, type ElementoModelo, enEntorno, RADIO_M } from "../../lib/inspeccion-360/elementos";
import type { RefElemento, Vec3 } from "../../lib/inspeccion-360/types";
import { type Limites, type Plano, planoDelPiso } from "../../lib/inspeccion-360/mapa";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { type PropertySetLike, resolveIfcGuid } from "../../lib/propiedades/ifcGuid";
import { type PropiedadesViewer, readSelection } from "../../lib/propiedades/selection";

/** An element read from the viewer, with what the point needs to store it. */
export interface ElementoLeido extends ElementoModelo {
  /** The model's file id (stable across versions): what is stored. */
  fileId: string;
  /** The id the viewer answers with for this model (file id or version id). */
  viewerModelId: string;
  runtimeId: number;
  modelo: string;
  guid: string | null;
  nombre: string;
}

export type SeleccionVisor = { modelId: string; objectRuntimeIds?: number[] }[];

interface Datos {
  clase: string;
  nombre: string;
  guid: string | null;
}

interface ModeloLeido {
  viewerModelId: string;
  cajas: Map<number, Caja>;
  datos: Map<number, Datos>;
}

const LOTE_CAJAS = 1000;
const LOTE_PROPIEDADES = 250;

/** Runs `fn` on `ids` in batches; a failing batch is halved until the failing objects are left out. */
async function porLotes<T>(ids: number[], tam: number, fn: (lote: number[]) => Promise<T[]>, alAvanzar?: (hechos: number) => void): Promise<T[]> {
  const salida: T[] = [];
  async function uno(lote: number[]): Promise<void> {
    try {
      salida.push(...((await fn(lote)) ?? []));
    } catch {
      if (lote.length <= 8) return;
      const mitad = Math.ceil(lote.length / 2);
      await uno(lote.slice(0, mitad));
      await uno(lote.slice(mitad));
    }
  }
  for (let i = 0; i < ids.length; i += tam) {
    await uno(ids.slice(i, i + tam));
    alAvanzar?.(Math.min(i + tam, ids.length));
  }
  return salida;
}

const pct = (a: number, b: number) => `${Math.round((a / Math.max(b, 1)) * 100)} %`;

/**
 * Keeps what was read from each loaded model (its version), so a second point of the same floor
 * does not read the model again. One per panel.
 */
export class LectorModelo {
  private modelos = new Map<string, ModeloLeido>();
  /** Where each stored GUID is in the loaded models (learnt while reading). */
  readonly mapa = new MapaGuids();

  /** The elements around the tripod (radius plus a margin, for the walls that hide others). */
  async alrededor(viewer: ViewerAPI, ojo: Vec3, pisoZ: number, avisar: (texto: string) => void, radio = RADIO_M): Promise<ElementoLeido[]> {
    const specs = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
    if (!specs.length) throw new Error("No hay modelos cargados en el visor: cargue el modelo del piso para asociar elementos.");
    const salida: ElementoLeido[] = [];
    for (const spec of specs) {
      const m = await this.modelo(viewer, spec, avisar);
      const cerca = [...m.cajas].filter(([, c]) => enEntorno(c, ojo, pisoZ, radio + 2)).map(([id]) => id);
      await this.leerDatos(viewer, spec, m, cerca, avisar);
      for (const id of cerca) {
        const d = m.datos.get(id);
        if (!d) continue;
        salida.push({ clave: `${m.viewerModelId}:${id}`, clase: d.clase, caja: m.cajas.get(id)!, fileId: spec.id, viewerModelId: m.viewerModelId, runtimeId: id, modelo: spec.name ?? spec.id, guid: d.guid, nombre: d.nombre });
        if (d.guid) this.mapa.recordar(spec.id, m.viewerModelId, d.guid, id);
      }
    }
    return salida;
  }

  /** The plan of a floor for the photo viewer's map, from the boxes of every loaded model (read once per version). */
  async planta(viewer: ViewerAPI, pisoZ: number, limites: Limites, avisar: (texto: string) => void): Promise<Plano | null> {
    const specs = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
    if (!specs.length) return null;
    const cajas: Caja[] = [];
    for (const spec of specs) cajas.push(...(await this.modelo(viewer, spec, avisar)).cajas.values());
    return planoDelPiso(cajas, pisoZ, limites);
  }

  /** The boxes of some stored elements in the loaded models, by model + GUID (the missing ones are left out). */
  async cajas(viewer: ViewerAPI, refs: RefElemento[]): Promise<Map<string, Caja>> {
    const u = await this.mapa.ubicar(viewer, refs.map((r) => ({ ifcGuid: r.guid, modelId: r.modelId })));
    const salida = new Map<string, Caja>();
    for (const [modelId, ids] of u.porModelo) {
      const leidas = await porLotes(ids, LOTE_CAJAS, (lote) => viewer.getObjectBoundingBoxes(modelId, lote));
      const porId = new Map(leidas.map((b) => [b.id, cajaDeVisor(b?.boundingBox)]));
      for (const r of refs) {
        const x = u.ubicacion.get(r.guid);
        const c = x && x.viewerModelId === modelId ? porId.get(x.runtimeId) : null;
        if (c) salida.set(claveRef(r), c);
      }
    }
    return salida;
  }

  private async modelo(viewer: ViewerAPI, spec: ModelSpec, avisar: (texto: string) => void): Promise<ModeloLeido> {
    const clave = `${spec.id}|${spec.versionId ?? ""}`;
    const guardado = this.modelos.get(clave);
    if (guardado) return guardado;
    const nombre = spec.name ?? "el modelo";
    avisar(`Buscando los elementos de ${nombre}…`);
    const lista = await listModelObjects(viewer as unknown as ViewerLike, spec);
    const cajas = new Map<number, Caja>();
    const leidas = await porLotes(
      lista.runtimeIds,
      LOTE_CAJAS,
      (lote) => viewer.getObjectBoundingBoxes(lista.queryModelId, lote),
      (hechos) => avisar(`Leyendo la geometría de ${nombre}: ${pct(hechos, lista.runtimeIds.length)}`),
    );
    for (const b of leidas) {
      const c = cajaDeVisor(b?.boundingBox);
      if (c) cajas.set(b.id, c);
    }
    const m: ModeloLeido = { viewerModelId: lista.queryModelId, cajas, datos: new Map() };
    this.modelos.set(clave, m);
    return m;
  }

  private async leerDatos(viewer: ViewerAPI, spec: ModelSpec, m: ModeloLeido, ids: number[], avisar: (texto: string) => void) {
    const faltan = ids.filter((id) => !m.datos.has(id));
    if (!faltan.length) return;
    const nombre = spec.name ?? "el modelo";
    const props = await porLotes(
      faltan,
      LOTE_PROPIEDADES,
      (lote) => viewer.getObjectProperties(m.viewerModelId, lote) as Promise<ObjectProperties[]>,
      (hechos) => avisar(`Leyendo los elementos cercanos de ${nombre}: ${pct(hechos, faltan.length)}`),
    );
    const sinGuid = props.filter((p) => !resolveIfcGuid(null, (p.properties ?? []) as PropertySetLike[]).guid).map((p) => p.id);
    const externos = sinGuid.length ? await readObjectGuids(viewer as unknown as ViewerLike, m.viewerModelId, sinGuid).catch(() => new Map<number, string>()) : new Map<number, string>();
    for (const p of props) {
      const r = resolveIfcGuid(externos.get(p.id) ?? null, (p.properties ?? []) as PropertySetLike[]);
      m.datos.set(p.id, { clase: claseNormal(p.class), nombre: (p.product?.name ?? "").trim(), guid: r.guid });
    }
    // Objects the viewer gave no properties for: kept as unknown so they are not asked again.
    for (const id of faltan) if (!m.datos.has(id)) m.datos.set(id, { clase: "", nombre: "", guid: null });
  }
}

/** A selected element of the 3D viewer, with its GUID and its distance to the tripod when known. */
export interface Seleccionado extends RefElemento {
  viewerModelId: string;
  runtimeId: number;
  clase: string;
  nombre: string;
  caja: Caja | null;
}

/** The elements selected in the viewer (at most `max`): those with an IFC GUID, and how many have none. */
export async function leerSeleccion(viewer: ViewerAPI, seleccion: SeleccionVisor, max: number): Promise<{ elementos: Seleccionado[]; sinGuid: number; omitidos: number }> {
  const total = seleccion.reduce((n, g) => n + (g.objectRuntimeIds?.length ?? 0), 0);
  let resto = max;
  const recorte = seleccion
    .map((g) => {
      const ids = (g.objectRuntimeIds ?? []).slice(0, Math.max(resto, 0));
      resto -= ids.length;
      return { modelId: g.modelId, objectRuntimeIds: ids };
    })
    .filter((g) => g.objectRuntimeIds.length);
  const leida = await readSelection(viewer as unknown as PropiedadesViewer, recorte, undefined, { keepProperties: true });
  const elementos: Seleccionado[] = [];
  let sinGuid = 0;
  for (const e of leida.elements) {
    if (!e.resolution.guid) {
      sinGuid++;
      continue;
    }
    elementos.push({ modelId: e.fileId, guid: e.resolution.guid, viewerModelId: e.viewerModelId, runtimeId: e.runtimeId, clase: claseNormal((e.properties as { class?: string } | undefined)?.class), nombre: (e.properties as { product?: { name?: string } } | undefined)?.product?.name?.trim() ?? "", caja: null });
  }
  // Their boxes, for the distance to the tripod.
  const porModelo = new Map<string, Seleccionado[]>();
  for (const e of elementos) porModelo.set(e.viewerModelId, [...(porModelo.get(e.viewerModelId) ?? []), e]);
  for (const [modelId, lista] of porModelo) {
    const cajas = await porLotes(lista.map((e) => e.runtimeId), LOTE_CAJAS, (lote) => viewer.getObjectBoundingBoxes(modelId, lote)).catch(() => []);
    const porId = new Map(cajas.map((b) => [b.id, cajaDeVisor(b.boundingBox)]));
    for (const e of lista) e.caja = porId.get(e.runtimeId) ?? null;
  }
  return { elementos, sinGuid, omitidos: Math.max(0, total - max) };
}

/** From the tripod to a selected element, metres (null without its box). */
export function distanciaSeleccionado(ojo: Vec3, e: Seleccionado): number | null {
  return e.caja ? Math.round(distanciaACaja(ojo, e.caja) * 100) / 100 : null;
}

/** Where some stored elements are in the loaded models, ready for setSelection / setObjectState. */
export async function ubicarElementos(viewer: ViewerAPI, lector: LectorModelo, refs: RefElemento[], avisar?: (texto: string) => void) {
  const u = await lector.mapa.ubicar(viewer, refs.map((r) => ({ ifcGuid: r.guid, modelId: r.modelId })), avisar);
  return { selector: selector(u.porModelo), encontrados: u.encontrados, faltan: u.noEncontrados + u.sinModelo };
}
