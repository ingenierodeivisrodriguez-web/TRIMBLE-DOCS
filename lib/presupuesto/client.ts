import { createRequester, TokenSource } from "../propiedades/client";
import type { RegistroHistorial } from "./historial";
import type {
  ActividadProgramaIA,
  BorradorProgramaIA,
  BorradorApuIA,
  BorradorEstructuraIA,
  BorradorIA,
  BorradorInsumoIA,
  CapituloIA,
  CupoGlobalIA,
  CupoIA,
  EstadoCupo,
  EstadoIAResponse,
  GenerarApuResponse,
  GenerarEdtResponse,
  GenerarInsumosResponse,
  InsumoCatalogoIA,
  MensajeChatIA,
  PartidaApuIA,
  PartidaCatalogoIA,
  PartidaEdtIA,
  PartidaInsumosIA,
  PeticionEstructura,
  RespuestaChatIA,
  RespuestaChatProgIA,
  ResumenesIA,
} from "./ia/tipos";
import type { GrupoBimIA, PartidaBimIA, PropuestaPartidaBim } from "./ia/partidasBim";
import type { FamiliaBimIA, PropuestaFamiliaBim } from "./ia/familiasBim";
import type { PartidaListaIA, PropuestaFaltantes, TipoActividadIA } from "./ia/partidasFaltantes";
import type { EmparejamientoRend, PartidaRendIA } from "./ia/rendimientos";
import type { FilaRef, FilaRefGuardada } from "./rendimientosRef";
import type { RevisionModelo } from "./versionModelo";
import type { CarpetaInfo } from "../publicar/types";
import type { ProjectContacts, Responsable } from "../propiedades/types";
import type { ElementoEjecucion } from "./store";
import {
  AvanceResponse,
  ControlAvance,
  EjecucionItem,
  LineaBase,
  LineaBaseDatos,
  LineaBaseResumen,
  MarcaEjecucion,
  AtributoPropiedad,
  CampoModelo,
  CamposModelo,
  CatalogoResponse,
  ElementoRef,
  VistaPendiente,
  ColumnaMemoria,
  DocumentoResponse,
  ElementoActividad,
  ElementoVinculado,
  EstadoResponse,
  InsumoData,
  MAX_ELEMENTS_PER_REQUEST,
  MAX_IMPORT_ROWS,
  Memoria,
  Medicion,
  ModeloBim,
  OmniclassEntry,
  PartidaData,
  PresupuestoDoc,
  Programacion,
  ProgramacionResponse,
  ResumenElementos,
} from "./types";

/** What the budget screen and the 3D viewer panel need from the data service. */
export interface PresupuestoApi {
  /** The user's Trimble session, for Trimble's own components embedded in the page (never sent to this app's server). */
  tokenTrimble?(fresh?: boolean): Promise<string>;
  /** The model files with elements linked to the budget (for the 3D viewer of the AI sequence). */
  modelosBim?(): Promise<ModeloBim[]>;
  /** A folder of the project (its root without id), to choose model files to open in the embedded viewer. */
  carpeta?(folderId: string | null): Promise<CarpetaInfo>;
  getEstado(): Promise<EstadoResponse>;
  updateConfig(patch: { baseProjectId?: string | null; editores?: Responsable[]; memoriaColumnas?: ColumnaMemoria[] }): Promise<EstadoResponse>;
  /** Attributes of the Propiedades app, to choose as columns of the memoria de cantidades. */
  getAtributos(): Promise<{ atributos: AtributoPropiedad[]; modelo: CamposModelo | null }>;
  /** Leaves the elements to see in 3D for this user's viewer panel. */
  pedirVista(itemId: string, elementos: ElementoRef[]): Promise<void>;
  /** Asks the viewer panel to update the memoria of every partida; answers the model to open the viewer with. */
  pedirActualizacionMemoria(): Promise<{ modelId: string; modelos: number; elementos: number }>;
  /** The elements this user asked to see in 3D (once), or null. */
  tomarVista(): Promise<VistaPendiente | null>;
  /** Saves the properties of the models loaded in the viewer. */
  guardarCamposModelo(data: { modelos: string[]; campos: CampoModelo[] }): Promise<number>;
  getContacts(): Promise<ProjectContacts>;
  getCatalogo(): Promise<CatalogoResponse>;
  /** Phase 8: the reviewed versions and every link of these models. */
  revisionModelos?(modelIds: string[]): Promise<{ revisiones: RevisionModelo[]; elementos: ElementoVinculado[]; actividades: ElementoActividad[] }>;
  marcarModeloRevisado?(p: { modelId: string; versionId: string; resumen: Record<string, number> }): Promise<void>;
  /** The base project's reference rendimientos (phase 7). */
  getRendimientosRef?(): Promise<{ filas: FilaRefGuardada[]; puedeEditar: boolean; nota: string }>;
  guardarRendimientosRef?(filas: FilaRef[], onProgress?: (hechos: number) => void): Promise<number>;
  activarFuenteRef?(fuente: string, activo: boolean): Promise<void>;
  emparejarRendimientosIA?(p: { partidas: PartidaRendIA[] }): Promise<{ propuestas: EmparejamientoRend[]; costoCop: number; cupo: EstadoCupo }>;
  /** Creates or updates; several requests when there are many (`onProgress` after each). */
  guardarInsumos(rows: (InsumoData & { id: string })[], onProgress?: (done: number) => void): Promise<number>;
  eliminarInsumo(id: string): Promise<void>;
  guardarPartidas(rows: (PartidaData & { id: string })[], onProgress?: (done: number) => void): Promise<number>;
  eliminarPartida(id: string): Promise<void>;
  guardarOmniclass(entradas: OmniclassEntry[]): Promise<number>;
  getDocumento(): Promise<DocumentoResponse>;
  /** Saves the budget; `motivo` goes into the change history. `historial` false: the history couldn't be recorded. */
  guardarDocumento(doc: PresupuestoDoc, version: number, motivo?: string): Promise<{ version: number; historial?: boolean }>;
  /** A partida's change history and its resources' price changes, newest first. */
  historialPartida?(itemId: string): Promise<RegistroHistorial[]>;
  getEstadoIA(): Promise<EstadoIAResponse>;
  guardarCupoIA(patch: { proyecto?: CupoIA; otro?: { proyecto: string; cupo: CupoIA }; global?: CupoGlobalIA }): Promise<EstadoIAResponse>;
  generarEdtIA(contexto: string, partidas: PartidaEdtIA[]): Promise<GenerarEdtResponse>;
  borradoresIA(): Promise<BorradorIA[]>;
  borradoresEstructuraIA(): Promise<BorradorEstructuraIA[]>;
  borradoresInsumosIA(): Promise<BorradorInsumoIA[]>;
  /** Records what was accepted (with what was applied, `final`), edited or rejected. */
  decidirBorradoresIA(decisiones: { id: string; estado: "aceptado" | "rechazado"; final?: unknown }[]): Promise<{ decididos: number; resumen: ResumenesIA }>;
  proponerCapitulosIA(p: PeticionEstructura): Promise<{ capitulos: CapituloIA[]; costoCop: number; cupo: EstadoCupo }>;
  proponerPartidasIA(
    p: PeticionEstructura & { capitulo: CapituloIA; otros: string[]; catalogo: PartidaCatalogoIA[] }
  ): Promise<{ borrador: BorradorEstructuraIA; costoCop: number; cupo: EstadoCupo }>;
  generarInsumosIA(contexto: string, partidas: PartidaInsumosIA[], catalogo: InsumoCatalogoIA[]): Promise<GenerarInsumosResponse>;
  /** The analysis of a batch of partidas; with `evaluar`, nothing is saved (to compare with the catalog). */
  generarApuIA(p: { contexto: string; partidas: PartidaApuIA[]; catalogo: InsumoCatalogoIA[]; evaluar?: boolean }): Promise<GenerarApuResponse>;
  borradoresApuIA(): Promise<BorradorApuIA[]>;
  /** Work packages and sequence of activities of the schedule, saved as a draft. */
  generarProgramaIA(p: { contexto: string; alcance: string | null; actividades: ActividadProgramaIA[]; niveles?: string[] }): Promise<{ borrador: BorradorProgramaIA; faltantes: string[]; costoCop: number; cupo: EstadoCupo }>;
  /** BIM sequence: the partida the assistant proposes for each type of model element without one. */
  proponerPartidasBimIA(p: { grupos: GrupoBimIA[]; partidas: PartidaBimIA[] }): Promise<{ propuestas: PropuestaPartidaBim[]; costoCop: number; cupo: EstadoCupo }>;
  /** The assistant's step 2: the partidas each family of model elements still lacks (several per family). */
  proponerFamiliasBimIA?(p: { familias: FamiliaBimIA[]; partidas: PartidaBimIA[]; catalogo?: PartidaListaIA[] }): Promise<{ propuestas: PropuestaFamiliaBim[]; costoCop: number; cupo: EstadoCupo }>;
  /** Programación's «IA Predecesoras»: the assistant reviews the sequence (nothing is saved). */
  revisarSecuenciaIA?(p: {
    contexto: string;
    /** What the person asks for in words (phase 5 of the assistant). */
    instruccion?: string;
    actividades: import("./ia/secuencia").ActividadSecuenciaIA[];
  }): Promise<{ sugerencias: import("./ia/secuencia").SugerenciaSecuencia[]; descartadas: number; costoCop: number; cupo: EstadoCupo }>;
  proponerPartidasFaltantesIA?(p: {
    contexto: string;
    tipos: (TipoActividadIA & { tieneIds: string[] })[];
    presupuesto: PartidaListaIA[];
    catalogo: PartidaListaIA[];
  }): Promise<{ propuestas: PropuestaFaltantes[]; costoCop: number; cupo: EstadoCupo }>;
  /** A question about the open budget, sent as text. */
  chatIA(p: { pregunta: string; contexto: string; historial: MensajeChatIA[] }): Promise<RespuestaChatIA>;
  /** The schedule assistant's chat: what is on screen goes as text (no prices); it only reads. */
  chatProgramacionIA?(p: { pregunta: string; contexto: string; historial: MensajeChatIA[] }): Promise<RespuestaChatProgIA>;
  getProgramacion(): Promise<ProgramacionResponse>;
  guardarProgramacion(programacion: Programacion, version: number): Promise<{ version: number }>;
  getResumen(): Promise<ResumenElementos>;
  /** Progress reports, baselines and the one in force. */
  getAvance(): Promise<AvanceResponse>;
  guardarAvance(avance: ControlAvance, version: number): Promise<{ version: number }>;
  getLineaBase(id: string): Promise<LineaBase>;
  /** Saves the schedule on screen as the baseline in force. */
  crearLineaBase(nombre: string, datos: LineaBaseDatos): Promise<LineaBaseResumen>;
  usarLineaBase(id: string): Promise<LineaBaseResumen[]>;
  /** By partida: elements built by a date. */
  resumenEjecucion(hasta: string): Promise<EjecucionItem[]>;
  /** Marks elements as built that day (null: not built); several requests when there are many. */
  marcarEjecutados(marcas: MarcaEjecucion[], fecha: string | null): Promise<number>;
  /** Every linked element with the day it was built. */
  elementosEjecucion(): Promise<ElementoEjecucion[]>;
  elementosDe(filter: { itemIds?: string[]; ifcGuids?: string[] }): Promise<ElementoVinculado[]>;
  /** Which partidas Compras (requisition lines) or Control de Obra (measurements) keep by their id; only the used ones appear. */
  usosDePartidas(itemIds: string[]): Promise<Record<string, { compras: number; obra: number }>>;
  /** Each baseline task's % at a date by the states validated in Inspección 360°'s photos. */
  avanceDeFotos(fecha: string, peso: number): Promise<import("../inspeccion-360/seguimiento").AvanceFotosResponse>;
  /** Programación's traffic light at a date (only to look at; never saved). */
  semaforoProgramacion(fecha: string, peso: number): Promise<import("../inspeccion-360/seguimiento").SemaforoProgramacionResponse>;
  /** Programación's 3D panel: the validated states of the elements at the day and the 360° points. */
  estados360?(fecha: string): Promise<import("./visorActividad").Estados360Response>;
  /** Programación's «Capturas 360°»: the ready photos of some 360° points. */
  capturas360?(puntoIds: string[]): Promise<import("./visorActividad").Capturas360Response>;
  /**
   * «Abrir punto en visor 360°»: leaves the point (and the elements it sees) for this person's
   * Inspección 360° panel in the viewer. Goes to Inspección 360°'s own API: Presupuesto's server
   * never writes in its tables.
   */
  pedirPunto360?(vista: { titulo: string; elementos: { modelId: string; guid: string }[] }): Promise<{ elementos: number; modelos: string[] }>;
  guardarElementos(
    itemId: string,
    upsert: { ifcGuid: string; modelId: string; cantidad: number | null; memoria: Memoria | null }[],
    remove: string[],
    /** Why they are removed (kept in the history). */
    motivo?: string
  ): Promise<void>;
  guardarMedicion(medicion: Medicion): Promise<void>;
  /** The model elements of some activities, or the activities of some elements (several requests when there are many). */
  elementosDeActividades?(filter: { actividadIds?: string[]; ifcGuids?: string[] }): Promise<ElementoActividad[]>;
  /** Adds elements to an activity and removes others (by IFCGUID). */
  guardarElementosActividad?(actividadId: string, upsert: { ifcGuid: string; modelId: string }[], remove: string[]): Promise<void>;
}

export function presupuestoApi(projectId: string, auth: TokenSource): PresupuestoApi {
  const request = createRequester("/api/presupuesto", projectId, auth);
  // Inspección 360°'s own API, only for «Abrir punto en visor 360°» (its viewer handoff).
  const i360 = createRequester("/api/inspeccion-360", projectId, auth);
  const send = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

  async function inBatches<T>(rows: T[], size: number, save: (batch: T[]) => Promise<number>, onProgress?: (done: number) => void) {
    let saved = 0;
    for (let i = 0; i < rows.length; i += size) {
      saved += await save(rows.slice(i, i + size));
      onProgress?.(Math.min(i + size, rows.length));
    }
    return saved;
  }

  return {
    modelosBim: () => request<{ modelos: ModeloBim[] }>("/modelos-bim").then((r) => r.modelos),
    carpeta: (folderId) => request<CarpetaInfo>(`/carpeta${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ""}`),
    async tokenTrimble(fresh) {
      const nuevo = fresh && auth.refresh ? await auth.refresh().catch(() => "") : "";
      return nuevo || auth.get();
    },
    getEstado: () => request("/estado"),
    updateConfig: (patch) => request("/config", send("PUT", patch)),
    getContacts: () => request("/contactos"),
    getAtributos: () => request("/atributos"),
    async pedirVista(itemId, elementos) {
      await request("/vista", send("PUT", { itemId, elementos }));
    },
    pedirActualizacionMemoria: () => request("/memoria", send("POST", {})),
    tomarVista: () => request<{ vista: VistaPendiente | null }>("/vista").then((r) => r.vista),
    guardarCamposModelo: (data) => request<{ guardadas: number }>("/campos-modelo", send("PUT", data)).then((r) => r.guardadas),
    getCatalogo: () => request("/catalogo"),
    getRendimientosRef: () => request("/rendimientos"),
    revisionModelos: (modelIds) => request("/modelos/revision", send("POST", { modelIds })),
    async marcarModeloRevisado(p) {
      await request("/modelos/revisado", send("POST", p));
    },
    guardarRendimientosRef: (filas, onProgress) =>
      inBatches(filas, MAX_IMPORT_ROWS, (lote) => request<{ guardados: number }>("/rendimientos", send("POST", { filas: lote })).then((r) => r.guardados), onProgress),
    async activarFuenteRef(fuente, activo) {
      await request("/rendimientos/fuente", send("POST", { fuente, activo }));
    },
    emparejarRendimientosIA: (p) => request("/ia/rendimientos", send("POST", p)),
    guardarInsumos: (rows, onProgress) =>
      inBatches(
        rows,
        MAX_IMPORT_ROWS,
        (insumos) => request<{ guardados: number }>("/catalogo/insumos", send("POST", { insumos })).then((r) => r.guardados),
        onProgress
      ),
    async eliminarInsumo(id) {
      await request(`/catalogo/insumos/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    guardarPartidas: (rows, onProgress) =>
      inBatches(
        rows,
        400,
        (partidas) => request<{ guardados: number }>("/catalogo/partidas", send("POST", { partidas })).then((r) => r.guardados),
        onProgress
      ),
    async eliminarPartida(id) {
      await request(`/catalogo/partidas/${encodeURIComponent(id)}`, { method: "DELETE" });
    },
    guardarOmniclass: (entradas) =>
      inBatches(entradas, 5000, (batch) =>
        request<{ guardados: number }>("/catalogo/omniclass", send("POST", { entradas: batch })).then((r) => r.guardados)
      ),
    getDocumento: () => request("/documento"),
    guardarDocumento: (doc, version, motivo) => request("/documento", send("PUT", { doc, version, ...(motivo ? { motivo } : {}) })),
    historialPartida: (itemId) => request<{ registros: RegistroHistorial[] }>(`/historial?itemId=${encodeURIComponent(itemId)}`).then((r) => r.registros),
    getEstadoIA: () => request("/ia"),
    guardarCupoIA: (patch) => request("/ia/cupo", send("PUT", patch)),
    generarEdtIA: (contexto, partidas) => request("/ia/edt", send("POST", { contexto, partidas })),
    borradoresIA: () => request<{ borradores: BorradorIA[] }>("/ia/borradores?tarea=edt").then((r) => r.borradores),
    borradoresEstructuraIA: () => request<{ borradores: BorradorEstructuraIA[] }>("/ia/borradores?tarea=estructura").then((r) => r.borradores),
    borradoresInsumosIA: () => request<{ borradores: BorradorInsumoIA[] }>("/ia/borradores?tarea=insumos").then((r) => r.borradores),
    proponerCapitulosIA: (p) => request("/ia/estructura/capitulos", send("POST", p)),
    proponerPartidasIA: (p) => request("/ia/estructura/partidas", send("POST", p)),
    generarInsumosIA: (contexto, partidas, catalogo) => request("/ia/insumos", send("POST", { contexto, partidas, catalogo })),
    generarApuIA: (p) => request("/ia/apu", send("POST", p)),
    borradoresApuIA: () => request<{ borradores: BorradorApuIA[] }>("/ia/borradores?tarea=apu").then((r) => r.borradores),
    generarProgramaIA: (p) => request("/ia/programa", send("POST", p)),
    proponerPartidasBimIA: (p) => request("/ia/programa/partidas-bim", send("POST", p)),
    proponerFamiliasBimIA: (p) => request("/ia/programa/familias-bim", send("POST", p)),
    revisarSecuenciaIA: (p) => request("/ia/programa/secuencia", send("POST", p)),
    proponerPartidasFaltantesIA: (p) => request("/ia/programa/partidas-faltantes", send("POST", p)),
    chatIA: (p) => request("/ia/chat", send("POST", p)),
    chatProgramacionIA: (p) => request("/ia/programa/chat", send("POST", p)),
    decidirBorradoresIA: (decisiones) => request("/ia/borradores", send("PUT", { decisiones })),
    getProgramacion: () => request("/programacion"),
    guardarProgramacion: (programacion, version) => request("/programacion", send("PUT", { programacion, version })),
    getResumen: () => request("/elementos/resumen"),
    getAvance: () => request("/avance"),
    guardarAvance: (avance, version) => request("/avance", send("PUT", { avance, version })),
    getLineaBase: (id) => request<{ lineaBase: LineaBase }>(`/avance/lineas-base?id=${encodeURIComponent(id)}`).then((r) => r.lineaBase),
    crearLineaBase: (nombre, datos) => request<{ lineaBase: LineaBaseResumen }>("/avance/lineas-base", send("POST", { nombre, datos })).then((r) => r.lineaBase),
    usarLineaBase: (id) => request<{ lineasBase: LineaBaseResumen[] }>("/avance/lineas-base", send("PUT", { id })).then((r) => r.lineasBase),
    avanceDeFotos: (fecha, peso) => request(`/avance/fotos?fecha=${encodeURIComponent(fecha)}&peso=${peso}`),
    semaforoProgramacion: (fecha, peso) => request(`/avance/semaforo?fecha=${encodeURIComponent(fecha)}&peso=${peso}`),
    estados360: (fecha) => request(`/avance/estados360?fecha=${encodeURIComponent(fecha)}`),
    capturas360: (puntoIds) => request(`/avance/capturas360?puntos=${puntoIds.map(encodeURIComponent).join(",")}`),
    pedirPunto360: (vista) => i360(`/vistas`, { method: "POST", body: JSON.stringify(vista) }),
    resumenEjecucion: (hasta) => request<{ items: EjecucionItem[] }>(`/elementos/ejecucion?hasta=${encodeURIComponent(hasta)}`).then((r) => r.items),
    marcarEjecutados: (marcas, fecha) =>
      inBatches(marcas, MAX_ELEMENTS_PER_REQUEST, (lote) => request<{ marcados: number }>("/elementos/ejecucion", send("PUT", { marcas: lote, fecha })).then((r) => r.marcados)),
    elementosEjecucion: () => request<{ elementos: ElementoEjecucion[] }>("/elementos/avance").then((r) => r.elementos),
    async elementosDe(filter) {
      const out: ElementoVinculado[] = [];
      const ask = async (body: { itemIds?: string[]; ifcGuids?: string[] }) =>
        out.push(...(await request<{ elementos: ElementoVinculado[] }>("/elementos/consulta", send("POST", body))).elementos);
      const items = filter.itemIds ?? [];
      const guids = filter.ifcGuids ?? [];
      for (let i = 0; i < items.length; i += MAX_ELEMENTS_PER_REQUEST) await ask({ itemIds: items.slice(i, i + MAX_ELEMENTS_PER_REQUEST) });
      for (let i = 0; i < guids.length; i += MAX_ELEMENTS_PER_REQUEST) await ask({ ifcGuids: guids.slice(i, i + MAX_ELEMENTS_PER_REQUEST) });
      return out;
    },
    async usosDePartidas(itemIds) {
      const out: Record<string, { compras: number; obra: number }> = {};
      for (let i = 0; i < itemIds.length; i += MAX_ELEMENTS_PER_REQUEST) {
        const r = await request<{ usos: Record<string, { compras: number; obra: number }> }>("/partidas/usos", send("POST", { itemIds: itemIds.slice(i, i + MAX_ELEMENTS_PER_REQUEST) }));
        Object.assign(out, r.usos);
      }
      return out;
    },
    async guardarElementos(itemId, upsert, remove, motivo) {
      const n = MAX_ELEMENTS_PER_REQUEST;
      for (let i = 0; i < Math.max(upsert.length, remove.length); i += n) {
        await request("/elementos", send("PUT", { itemId, upsert: upsert.slice(i, i + n), remove: remove.slice(i, i + n), motivo }));
      }
    },
    async guardarMedicion(medicion) {
      await request("/mediciones", send("PUT", medicion));
    },
    async elementosDeActividades(filter) {
      const out: ElementoActividad[] = [];
      const ask = async (body: { actividadIds?: string[]; ifcGuids?: string[] }) =>
        out.push(...(await request<{ elementos: ElementoActividad[] }>("/actividades/elementos/consulta", send("POST", body))).elementos);
      const ids = filter.actividadIds ?? [];
      const guids = filter.ifcGuids ?? [];
      for (let i = 0; i < ids.length; i += MAX_ELEMENTS_PER_REQUEST) await ask({ actividadIds: ids.slice(i, i + MAX_ELEMENTS_PER_REQUEST) });
      for (let i = 0; i < guids.length; i += MAX_ELEMENTS_PER_REQUEST) await ask({ ifcGuids: guids.slice(i, i + MAX_ELEMENTS_PER_REQUEST) });
      return out;
    },
    async guardarElementosActividad(actividadId, upsert, remove) {
      const n = MAX_ELEMENTS_PER_REQUEST;
      for (let i = 0; i < Math.max(upsert.length, remove.length); i += n) {
        await request("/actividades/elementos", send("PUT", { actividadId, upsert: upsert.slice(i, i + n), remove: remove.slice(i, i + n) }));
      }
    },
  };
}
