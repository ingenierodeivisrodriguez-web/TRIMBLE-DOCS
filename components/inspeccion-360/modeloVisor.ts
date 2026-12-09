// Reading the models loaded in the 3D viewer for the elements of a 360° point: boxes, classes,
// names and IFC GUIDs of the elements around the tripod (read once per model version and kept for
// the session), the elements selected in the viewer, and painting / selecting a point's elements.
// It only reads the models: nothing is written in them (owner's rule 1).

import type { ModelSpec, ObjectProperties, ViewerAPI } from "trimble-connect-workspace-api";
import { listModelObjects, readObjectGuids, type ViewerLike } from "../../lib/graficos/viewerReader";
import { type Caja, cajaDeVisor, claseNormal, claveRef, distanciaACaja, type ElementoModelo, enEntorno, RADIO_M } from "../../lib/inspeccion-360/elementos";
import type { RefElemento, Vec3 } from "../../lib/inspeccion-360/types";
import { enFranja, type FranjaPiso, type Limites, type Plano, planoDelPiso } from "../../lib/inspeccion-360/mapa";
import { MapaGuids, selector } from "../../lib/presupuesto/viewerMap";
import { type DatoElemento, tipoDelObjeto } from "../../lib/inspeccion-360/datosModelo";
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

  /**
   * Shows only a floor in the 3D viewer (owner's request of 02-12-2026): the elements of every loaded
   * model that start within the floor's band are isolated, a section box is put around them (in
   * millimetres, its position taken as its centre, as for the top view) and the camera fits them.
   * Nothing is written in the models.
   */
  async aislarPiso(viewer: ViewerAPI, franja: FranjaPiso, avisar: (texto: string) => void): Promise<number> {
    const specs = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
    if (!specs.length) throw new Error("No hay modelos cargados en el visor: cargue el modelo para aislar el piso.");
    const porModelo = new Map<string, number[]>();
    let caja: Caja | null = null;
    for (const spec of specs) {
      const m = await this.modelo(viewer, spec, avisar);
      const ids: number[] = [];
      for (const [id, c] of m.cajas) {
        if (!enFranja(c, franja)) continue;
        ids.push(id);
        caja = caja
          ? { min: [Math.min(caja.min[0], c.min[0]), Math.min(caja.min[1], c.min[1]), Math.min(caja.min[2], c.min[2])], max: [Math.max(caja.max[0], c.max[0]), Math.max(caja.max[1], c.max[1]), Math.max(caja.max[2], c.max[2])] }
          : { min: [...c.min] as Vec3, max: [...c.max] as Vec3 };
      }
      if (ids.length) porModelo.set(m.viewerModelId, ids);
    }
    const total = [...porModelo.values()].reduce((n, l) => n + l.length, 0);
    if (!total || !caja) return 0;
    avisar("Aislando el piso…");
    await viewer.isolateEntities([...porModelo].map(([modelId, entityIds]) => ({ modelId, entityIds })));
    await viewer.removeSectionBox().catch(() => {});
    const z0 = franja.z0 - 0.3;
    const z1 = franja.z1 - 0.05;
    await viewer
      .addSectionBox({
        positionX: ((caja.min[0] + caja.max[0]) / 2) * 1000,
        positionY: ((caja.min[1] + caja.max[1]) / 2) * 1000,
        positionZ: ((z0 + z1) / 2) * 1000,
        sizeX: (caja.max[0] - caja.min[0] + 0.6) * 1000,
        sizeY: (caja.max[1] - caja.min[1] + 0.6) * 1000,
        sizeZ: (z1 - z0) * 1000,
        rotationX: 0,
        rotationY: 0,
        rotationZ: 0,
        rotationW: 1,
      } as Parameters<ViewerAPI["addSectionBox"]>[0])
      .catch(() => {});
    await viewer.setCamera(selector(porModelo), { animationTime: 600 }).catch(() => {});
    return total;
  }

  /** The boxes of every loaded model within `radio` metres (box centre) of a spot (read once per version). */
  async cajasCerca(viewer: ViewerAPI, centro: Vec3, radio: number, avisar: (texto: string) => void): Promise<Caja[]> {
    const specs = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
    const salida: Caja[] = [];
    for (const spec of specs) {
      for (const c of (await this.modelo(viewer, spec, avisar)).cajas.values()) {
        const dx = (c.min[0] + c.max[0]) / 2 - centro[0];
        const dy = (c.min[1] + c.max[1]) / 2 - centro[1];
        const dz = (c.min[2] + c.max[2]) / 2 - centro[2];
        if (dx * dx + dy * dy + dz * dz <= radio * radio) salida.push(c);
      }
    }
    return salida;
  }

  /** Shows the whole model again: no section box, every object visible. */
  async mostrarTodo(viewer: ViewerAPI): Promise<void> {
    await viewer.removeSectionBox().catch(() => {});
    await viewer.setObjectState(undefined, { visible: "reset" }).catch(() => {});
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

/** What «Leer datos del modelo» got from the viewer (curva S, fase 2). */
export interface LecturaDatos {
  datos: DatoElemento[];
  /** Linked elements of loaded models that were not found in them (or the viewer gave nothing for). */
  noEncontrados: number;
  /** Linked elements whose model is not loaded, by the model's file id. */
  sinCargar: Map<string, number>;
}

/**
 * Reads from the loaded models, in batches, what the viewer says of some linked elements: IFC class,
 * name, type (IFC ObjectType or a type property) and box. Only reads: nothing is written in the models.
 */
export async function leerDatosDeElementos(viewer: ViewerAPI, lector: LectorModelo, refs: RefElemento[], avisar: (texto: string) => void): Promise<LecturaDatos> {
  const specs = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
  const specDe = (id: string) => specs.find((m) => esDe(m, id));
  const sinCargar = new Map<string, number>();
  const cargadas = refs.filter((r) => {
    if (specDe(r.modelId)) return true;
    sinCargar.set(r.modelId, (sinCargar.get(r.modelId) ?? 0) + 1);
    return false;
  });
  if (!cargadas.length) return { datos: [], noEncontrados: 0, sinCargar };
  const u = await lector.mapa.ubicar(viewer, cargadas.map((r) => ({ ifcGuid: r.guid, modelId: r.modelId })), avisar);
  // By viewer model: runtime id -> the linked element.
  const porModelo = new Map<string, Map<number, RefElemento>>();
  for (const r of cargadas) {
    const x = u.ubicacion.get(r.guid);
    if (!x) continue;
    const m = porModelo.get(x.viewerModelId) ?? new Map<number, RefElemento>();
    m.set(x.runtimeId, r);
    porModelo.set(x.viewerModelId, m);
  }
  const total = [...porModelo.values()].reduce((n, m) => n + m.size, 0);
  const datos: DatoElemento[] = [];
  let hechos = 0;
  for (const [viewerModelId, porId] of porModelo) {
    const ids = [...porId.keys()];
    const props = await porLotes(
      ids,
      LOTE_PROPIEDADES,
      (lote) => viewer.getObjectProperties(viewerModelId, lote) as Promise<ObjectProperties[]>,
      (n) => avisar(`Leyendo los datos de los elementos: ${pct(hechos + n, total)}`),
    );
    const cajas = await porLotes(ids, LOTE_CAJAS, (lote) => viewer.getObjectBoundingBoxes(viewerModelId, lote));
    const cajaDe = new Map(cajas.map((b) => [b.id, cajaDeVisor(b?.boundingBox)]));
    for (const p of props) {
      const r = porId.get(p.id);
      if (!r) continue;
      porId.delete(p.id);
      datos.push({
        modelId: r.modelId,
        guid: r.guid,
        modelo: specDe(r.modelId)?.name ?? "",
        clase: claseNormal(p.class),
        nombre: (p.product?.name ?? "").trim(),
        tipo: tipoDelObjeto(p.product?.objectType, p.properties as { properties?: { name?: string; value?: unknown }[] }[] | undefined),
        caja: cajaDe.get(p.id) ?? null,
      });
    }
    hechos += ids.length;
  }
  return { datos, noEncontrados: cargadas.length - datos.length, sinCargar };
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

const esDe = (m: ModelSpec, id: string) => m.id === id || m.versionId === id;

/**
 * Loads in the viewer the models (file ids) that are not loaded and waits until their elements can be
 * read. A file in a folder the viewer's file tree has not opened yet is not in getModels(): it is loaded
 * by its id anyway (or by its version, when known). Returns the ids that could not be loaded.
 */
export async function cargarModelos(
  viewer: ViewerAPI,
  ids: string[],
  versiones: ReadonlyMap<string, string>,
  avisar: (texto: string) => void,
  opciones: { esperaMs?: number; intentos?: number } = {},
): Promise<string[]> {
  const espera = opciones.esperaMs ?? 1500;
  const intentos = opciones.intentos ?? 40;
  const cargados = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
  const faltan = [...new Set(ids)].filter((id) => !cargados.some((m) => esDe(m, id)));
  if (!faltan.length) return [];
  const enArbol = ((await viewer.getModels().catch(() => [])) ?? []) as ModelSpec[];
  const fallidos: string[] = [];
  for (const id of faltan) {
    const spec = enArbol.find((m) => esDe(m, id));
    avisar(`Cargando ${spec?.name ?? "el modelo del piso"}…`);
    const version = versiones.get(id);
    // First by its id; if it does not show up, as a model version (the one a point of the floor knows, or the latest).
    const formas = [() => viewer.toggleModel(spec?.id ?? id, true, false), () => viewer.toggleModelVersion(version ? { id, versionId: version } : { id }, true, false)];
    let listo = false;
    for (let f = 0; f < formas.length && !listo; f++) {
      try {
        await formas[f]();
      } catch {
        continue;
      }
      // The last way waits the whole time; the first one, a while.
      const vueltas = f === formas.length - 1 ? intentos : Math.min(intentos, 8);
      for (let i = 0; i < vueltas && !listo; i++) {
        const ahora = ((await viewer.getModels("loaded").catch(() => [])) ?? []) as ModelSpec[];
        const cargado = ahora.find((m) => esDe(m, id));
        if (cargado) listo = (await listModelObjects(viewer as unknown as ViewerLike, cargado)).runtimeIds.length > 0;
        if (!listo && espera > 0) await new Promise((r) => setTimeout(r, espera));
      }
    }
    if (!listo) fallidos.push(id);
  }
  return fallidos;
}

/**
 * «Resaltar en el modelo 3D» asked from the project's page (curva S, fase 3): loads the models that
 * are missing, then selects the elements and flies the camera to them. Answers what happened.
 */
export async function resaltarElementos(
  viewer: ViewerAPI,
  lector: LectorModelo,
  refs: RefElemento[],
  avisar: (texto: string) => void,
): Promise<{ encontrados: number; faltan: number; sinCargar: number }> {
  const ids = [...new Set(refs.map((r) => r.modelId))];
  const fallidos = new Set(await cargarModelos(viewer, ids, new Map(), avisar));
  avisar(`Buscando ${refs.length.toLocaleString("es-CO")} elementos en el modelo…`);
  const u = await ubicarElementos(viewer, lector, refs.filter((r) => !fallidos.has(r.modelId)), avisar);
  if (u.encontrados > 0) {
    await viewer.setSelection(u.selector, "set");
    await viewer.setCamera(u.selector).catch(() => {});
  }
  return { encontrados: u.encontrados, faltan: u.faltan, sinCargar: refs.filter((r) => fallidos.has(r.modelId)).length };
}
