import { clienteSupabase, eq, faltaTabla } from "../compras/supabase";
import type { Responsable } from "../propiedades/types";
import { StoreError } from "../propiedades/store";
import type {
  Disciplina,
  DisciplinaData,
  Elemento,
  ElementoData,
  GrupoTdi,
  NivelNdi,
  Parametro,
  ParametroData,
  Plantilla,
  PlantillaData,
  Subdisciplina,
  SubdisciplinaData,
  Unidad,
  UnidadData,
  CeldaData,
  CeldaMatriz,
  Etapa,
  EtapaData,
  AsociacionManual,
  CamposModelo,
  ModeloDisciplina,
  Auditoria,
  Excepcion,
  LoteAuditoria,
  ResumenAuditoria,
  Solicitud,
  SolicitudData,
} from "./types";

/**
 * Persistence of "Requisitos BIM (LOIN)". Two implementations with the same
 * rules: Supabase (tables and functions of supabase/loin.sql through its REST
 * API, images in its private Storage bucket, always with the server-only key)
 * and memory (for `next dev` without a database and for tests). Refusals come
 * as a StoreError whose message is the reason: "version-conflict",
 * "duplicate-code" or "disciplina-ajena".
 */
export interface StoredConfig {
  baseProjectId: string;
  baseProjectName: string;
  editores: Responsable[];
  /** null: the initial ones. */
  valoresBasura: string[] | null;
  umbralAmarillo: number | null;
}

export interface ImagenGuardada {
  id: string;
  elementoId: string;
  /** Where the file is in the bucket. */
  ruta: string;
  nombre: string;
  tipo: string;
  ancho: number;
  alto: number;
  bytes: number;
  subida: string;
  subidaPor: string | null;
}

export type ConVersion<T> = T & { id: string; version: number };

/** The image files (Supabase Storage, private bucket). */
export interface Archivos {
  /** False when the server has no Supabase configured (only in memory). */
  disponible: boolean;
  subir(ruta: string, contenido: Uint8Array, tipo: string): Promise<void>;
  /** Signed URLs valid for `segundos`, by path (missing when one couldn't be signed). */
  firmar(rutas: string[], segundos: number): Promise<Map<string, string>>;
  borrar(rutas: string[]): Promise<void>;
  copiar(desde: string, hacia: string): Promise<void>;
}

export interface LoinStore {
  getConfig(projectId: string): Promise<StoredConfig | null>;
  saveConfig(projectId: string, config: StoredConfig, user: string): Promise<void>;
  getGruposTdi(baseId: string): Promise<GrupoTdi[] | null>;
  saveGruposTdi(baseId: string, grupos: GrupoTdi[], user: string): Promise<void>;
  getNivelesNdi(baseId: string): Promise<NivelNdi[] | null>;
  saveNivelesNdi(baseId: string, niveles: NivelNdi[], user: string): Promise<void>;
  /** The projects whose saved settings name this base (a project without settings uses its own catalog). */
  proyectosDeBase(baseId: string): Promise<string[]>;

  listParametros(baseId: string): Promise<Parametro[]>;
  /** All or none: version 0 creates, otherwise only if the row is still at that version. */
  saveParametros(baseId: string, filas: ConVersion<ParametroData>[], user: string): Promise<Parametro[]>;

  listDisciplinas(projectId: string): Promise<Disciplina[]>;
  saveDisciplina(projectId: string, fila: ConVersion<DisciplinaData>, user: string): Promise<Disciplina>;
  /** Empty also while the database hasn't its table yet (an older loin.sql). */
  listSubdisciplinas(projectId: string): Promise<Subdisciplina[]>;
  /** The discipline must be the project's; once created it doesn't move to another one. */
  saveSubdisciplina(projectId: string, fila: ConVersion<SubdisciplinaData>, user: string): Promise<Subdisciplina>;
  listUnidades(projectId: string): Promise<Unidad[]>;
  saveUnidad(projectId: string, fila: ConVersion<UnidadData>, user: string): Promise<Unidad>;
  listElementos(projectId: string): Promise<Elemento[]>;
  /** Its discipline, subdiscipline (of that discipline) and units must be the project's ("disciplina-ajena"). */
  saveElemento(projectId: string, fila: ConVersion<ElementoData>, user: string): Promise<Elemento>;

  listImagenes(projectId: string): Promise<ImagenGuardada[]>;
  addImagen(projectId: string, imagen: Omit<ImagenGuardada, "subida">): Promise<ImagenGuardada>;
  /** Removes the row and answers what it was (null if it isn't the project's). */
  deleteImagen(projectId: string, id: string): Promise<ImagenGuardada | null>;

  listPlantillas(baseId: string): Promise<Plantilla[]>;
  /** Once saved, only the name, description and active flag of a template change. */
  savePlantilla(baseId: string, fila: ConVersion<PlantillaData>, user: string): Promise<Plantilla>;

  listEtapas(projectId: string): Promise<Etapa[]>;
  saveEtapa(projectId: string, fila: ConVersion<EtapaData>, user: string): Promise<Etapa>;
  listMatriz(projectId: string): Promise<CeldaMatriz[]>;
  /** All or none; the element and the stage must be the project's ("disciplina-ajena"). */
  saveMatriz(projectId: string, filas: ConVersion<CeldaData>[], user: string): Promise<CeldaMatriz[]>;

  listModelos(projectId: string): Promise<ModeloDisciplina[]>;
  saveModelo(projectId: string, modelo: { fileId: string; nombre: string; disciplinaIds: string[] }, user: string): Promise<ModeloDisciplina>;
  listAsociaciones(projectId: string): Promise<AsociacionManual[]>;
  /** Links the objects to the element, or unlinks them (null); all or none. Returns how many. */
  asociar(projectId: string, elementoId: string | null, objetos: { ifcGuid: string; fileId: string }[], user: string): Promise<number>;
  getCamposModelo(projectId: string): Promise<CamposModelo | null>;
  saveCamposModelo(projectId: string, data: Pick<CamposModelo, "modelos" | "campos">, user: string): Promise<void>;

  /** Newest first, without their objects. */
  listAuditorias(projectId: string): Promise<Auditoria[]>;
  /** How many complete audits there are, without reading them. */
  contarAuditorias(projectId: string): Promise<number>;
  getAuditoria(projectId: string, id: string): Promise<{ auditoria: Auditoria; lotes: LoteAuditoria[] } | null>;
  /** The header, in state "guardando"; the stage must be the project's. */
  crearAuditoria(projectId: string, a: { id: string; etapaId: string; resumen: ResumenAuditoria; nota: string }, user: string): Promise<Auditoria>;
  /** Slices already saved are left as they are (a retry doesn't duplicate them). */
  agregarResultados(projectId: string, auditoriaId: string, lotes: LoteAuditoria[]): Promise<number>;
  /** Closes it when it has all its slices ("auditoria-incompleta" otherwise); then it never changes. */
  cerrarAuditoria(projectId: string, id: string, partes: number): Promise<Auditoria>;
  listExcepciones(projectId: string): Promise<Excepcion[]>;
  /** Those already in force for the same object, parameter and stage are left; answers how many were created. */
  crearExcepciones(projectId: string, filas: NuevaExcepcion[], user: string): Promise<number>;
  revocarExcepcion(projectId: string, id: string, motivo: string, user: string): Promise<Excepcion>;
  listSolicitudes(projectId: string): Promise<Solicitud[]>;
  /** One in force per object, parameter and stage ("version-conflict" otherwise). */
  crearSolicitud(projectId: string, s: SolicitudData & { id: string }, user: string): Promise<Solicitud>;
  retirarSolicitud(projectId: string, id: string, user: string): Promise<Solicitud>;

  archivos: Archivos;
}

export type NuevaExcepcion = { id: string; etapaId: string; ifcGuid: string; parametroId: string; elementoId: string | null; justificacion: string };

export const BUCKET = "loin-imagenes";

const SETUP_HINT =
  "Faltan las tablas de Requisitos BIM (LOIN) en Supabase: abre Supabase → SQL Editor y ejecuta el archivo supabase/loin.sql del repositorio (se puede repetir sin perder datos).";

const MOTIVOS = ["version-conflict", "duplicate-code", "disciplina-ajena", "auditoria-cerrada", "auditoria-incompleta"] as const;

// ---------------------------------------------------------------- rows

interface ParametroRow {
  id: string;
  codigo: string;
  numero: number | null;
  nombre: string;
  descripcion: string;
  tdi: string;
  ndi: number;
  origen: Parametro["origen"];
  tipo_dato: Parametro["tipoDato"];
  unidad: string;
  valores_permitidos: string[];
  regla: Partial<Parametro["regla"]>;
  alias: Parametro["alias"];
  ids_uri: string;
  activo: boolean;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const reglaDe = (r: Partial<Parametro["regla"]> | null | undefined): Parametro["regla"] => ({
  min: typeof r?.min === "number" ? r.min : null,
  max: typeof r?.max === "number" ? r.max : null,
  patron: typeof r?.patron === "string" ? r.patron : "",
});

const parametroDeFila = (r: ParametroRow): Parametro => ({
  id: r.id,
  codigo: r.codigo,
  numero: r.numero,
  nombre: r.nombre,
  descripcion: r.descripcion,
  tdi: r.tdi,
  ndi: r.ndi as Parametro["ndi"],
  origen: r.origen,
  tipoDato: r.tipo_dato,
  unidad: r.unidad,
  valoresPermitidos: r.valores_permitidos ?? [],
  regla: reglaDe(r.regla),
  alias: r.alias ?? [],
  idsUri: r.ids_uri,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

const filaDeParametro = (p: ConVersion<ParametroData>) => ({
  id: p.id,
  version: p.version,
  codigo: p.codigo,
  numero: p.numero,
  nombre: p.nombre,
  descripcion: p.descripcion,
  tdi: p.tdi,
  ndi: p.ndi,
  origen: p.origen,
  tipo_dato: p.tipoDato,
  unidad: p.unidad,
  valores_permitidos: p.valoresPermitidos,
  regla: p.regla,
  alias: p.alias,
  ids_uri: p.idsUri,
  activo: p.activo,
});

interface DisciplinaRow {
  id: string;
  codigo: string;
  nombre: string;
  color: string;
  orden: number;
  activo: boolean;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const disciplinaDeFila = (r: DisciplinaRow): Disciplina => ({
  id: r.id,
  codigo: r.codigo,
  nombre: r.nombre,
  color: r.color,
  orden: r.orden,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

interface SubdisciplinaRow {
  id: string;
  disciplina_id: string;
  codigo: string;
  nombre: string;
  orden: number;
  activo: boolean;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const subdisciplinaDeFila = (r: SubdisciplinaRow): Subdisciplina => ({
  id: r.id,
  disciplinaId: r.disciplina_id,
  codigo: r.codigo,
  nombre: r.nombre,
  orden: r.orden,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

type UnidadRow = Omit<SubdisciplinaRow, "disciplina_id">;

const unidadDeFila = (r: UnidadRow): Unidad => ({
  id: r.id,
  codigo: r.codigo,
  nombre: r.nombre,
  orden: r.orden,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

interface ElementoRow {
  id: string;
  disciplina_id: string;
  /** Missing while the database has an older loin.sql, like `unidades`. */
  subdisciplina_id?: string | null;
  unidades?: string[];
  codigo: string;
  nombre: string;
  clase_ifc: string;
  tipo_predefinido: string;
  clasificacion_sistema: string;
  clasificacion_codigo: string;
  notas: string;
  parametros: Elemento["parametros"];
  regla?: Elemento["regla"];
  orden: number;
  activo: boolean;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const elementoDeFila = (r: ElementoRow): Elemento => ({
  id: r.id,
  disciplinaId: r.disciplina_id,
  subdisciplinaId: r.subdisciplina_id ?? null,
  unidades: r.unidades ?? [],
  codigo: r.codigo,
  nombre: r.nombre,
  claseIfc: r.clase_ifc,
  tipoPredefinido: r.tipo_predefinido,
  clasificacionSistema: r.clasificacion_sistema,
  clasificacionCodigo: r.clasificacion_codigo,
  notas: r.notas,
  parametros: (r.parametros ?? []).map((p) => ({ parametroId: p.parametroId, obligatorio: p.obligatorio !== false, ndi: p.ndi ?? null, regla: p.regla ? reglaDe(p.regla) : null })),
  regla: r.regla && Array.isArray(r.regla.condiciones) ? { modo: r.regla.modo === "alguna" ? "alguna" : "todas", condiciones: r.regla.condiciones } : null,
  orden: r.orden,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

const filaDeElemento = (e: ConVersion<ElementoData>) => ({
  id: e.id,
  version: e.version,
  disciplina_id: e.disciplinaId,
  subdisciplina_id: e.subdisciplinaId,
  unidades: e.unidades,
  codigo: e.codigo,
  nombre: e.nombre,
  clase_ifc: e.claseIfc,
  tipo_predefinido: e.tipoPredefinido,
  clasificacion_sistema: e.clasificacionSistema,
  clasificacion_codigo: e.clasificacionCodigo,
  notas: e.notas,
  parametros: e.parametros,
  regla: e.regla,
  orden: e.orden,
  activo: e.activo,
});

interface ImagenRow {
  id: string;
  elemento_id: string;
  ruta: string;
  nombre: string;
  tipo: string;
  ancho: number;
  alto: number;
  bytes: number;
  subida: string;
  subida_por: string | null;
}

const imagenDeFila = (r: ImagenRow): ImagenGuardada => ({
  id: r.id,
  elementoId: r.elemento_id,
  ruta: r.ruta,
  nombre: r.nombre,
  tipo: r.tipo,
  ancho: r.ancho,
  alto: r.alto,
  bytes: r.bytes,
  subida: r.subida,
  subidaPor: r.subida_por,
});

interface PlantillaRow {
  id: string;
  nombre: string;
  descripcion: string;
  contenido: Plantilla["contenido"];
  activo: boolean;
  version: number;
  creada: string;
  creada_por: string | null;
  actualizado: string;
}

const plantillaDeFila = (r: PlantillaRow): Plantilla => ({
  id: r.id,
  nombre: r.nombre,
  descripcion: r.descripcion,
  contenido: r.contenido,
  activo: r.activo,
  version: r.version,
  creada: r.creada,
  creadaPor: r.creada_por,
  actualizado: r.actualizado,
});

interface EtapaRow {
  id: string;
  codigo: string;
  nombre: string;
  fecha: string | null;
  orden: number;
  activo: boolean;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const etapaDeFila = (r: EtapaRow): Etapa => ({
  id: r.id,
  codigo: r.codigo,
  nombre: r.nombre,
  fecha: r.fecha ? r.fecha.slice(0, 10) : null,
  orden: r.orden,
  activo: r.activo,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

interface CeldaRow {
  id: string;
  elemento_id: string;
  etapa_id: string;
  lod: number | null;
  ndi: number | null;
  propositos: string[];
  actor: string;
  nota: string;
  version: number;
  actualizado: string;
  actualizado_por: string | null;
}

const celdaDeFila = (r: CeldaRow): CeldaMatriz => ({
  id: r.id,
  elementoId: r.elemento_id,
  etapaId: r.etapa_id,
  lod: r.lod as CeldaMatriz["lod"],
  ndi: r.ndi as CeldaMatriz["ndi"],
  propositos: r.propositos ?? [],
  actor: r.actor,
  nota: r.nota,
  version: r.version,
  actualizado: r.actualizado,
  actualizadoPor: r.actualizado_por,
});

const filaDeCelda = (c: ConVersion<CeldaData>) => ({
  id: c.id,
  version: c.version,
  elemento_id: c.elementoId,
  etapa_id: c.etapaId,
  lod: c.lod,
  ndi: c.ndi,
  propositos: c.propositos,
  actor: c.actor,
  nota: c.nota,
});

interface AuditoriaRow {
  id: string;
  etapa_id: string;
  estado: Auditoria["estado"];
  creada: string;
  creada_por: string | null;
  nota: string;
  resumen: ResumenAuditoria;
}

const auditoriaDeFila = (r: AuditoriaRow): Auditoria => ({ id: r.id, etapaId: r.etapa_id, estado: r.estado, creada: r.creada, creadaPor: r.creada_por, nota: r.nota, resumen: r.resumen });

interface ExcepcionRow {
  id: string;
  etapa_id: string;
  ifc_guid: string;
  parametro_id: string;
  elemento_id: string | null;
  justificacion: string;
  creada: string;
  creada_por: string | null;
  activa: boolean;
  revocada: string | null;
  revocada_por: string | null;
  motivo_revocacion: string;
}

const excepcionDeFila = (r: ExcepcionRow): Excepcion => ({
  id: r.id,
  etapaId: r.etapa_id,
  ifcGuid: r.ifc_guid,
  parametroId: r.parametro_id,
  elementoId: r.elemento_id,
  justificacion: r.justificacion,
  creada: r.creada,
  creadaPor: r.creada_por,
  activa: r.activa,
  revocada: r.revocada,
  revocadaPor: r.revocada_por,
  motivoRevocacion: r.motivo_revocacion,
});

interface SolicitudRow {
  id: string;
  etapa_id: string;
  ifc_guid: string;
  parametro_id: string;
  elemento_id: string | null;
  objeto: string;
  modelo: string;
  responsable: Responsable;
  fecha_limite: string;
  texto: string;
  creada: string;
  creada_por: string | null;
  activa: boolean;
  retirada: string | null;
  retirada_por: string | null;
}

const solicitudDeFila = (r: SolicitudRow): Solicitud => ({
  id: r.id,
  etapaId: r.etapa_id,
  ifcGuid: r.ifc_guid,
  parametroId: r.parametro_id,
  elementoId: r.elemento_id,
  objeto: r.objeto,
  modelo: r.modelo,
  responsable: r.responsable,
  fechaLimite: r.fecha_limite,
  texto: r.texto,
  creada: r.creada,
  creadaPor: r.creada_por,
  activa: r.activa,
  retirada: r.retirada,
  retiradaPor: r.retirada_por,
});

// ---------------------------------------------------------------- Supabase

function claveServidor(): { url: string; headers: Record<string, string> } | null {
  const rawUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!rawUrl || !key) return null;
  const headers: Record<string, string> = { apikey: key };
  // Legacy service_role keys are JWTs; the newer "sb_secret_…" keys only go as `apikey`.
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;
  return { url: rawUrl.replace(/\/+$/, ""), headers };
}

const TIMEOUT_MS = 20_000;
const ruta = (r: string) => r.split("/").map(encodeURIComponent).join("/");

/** The private bucket through the Storage API (the browser never gets the key, only signed URLs). */
function almacenSupabase(): Archivos | null {
  const clave = claveServidor();
  if (!clave) return null;
  const base = `${clave.url}/storage/v1`;
  async function call(path: string, init: RequestInit): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...clave!.headers, ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (res.ok) return res;
    const body = await res.text().catch(() => "");
    if (/bucket not found/i.test(body)) {
      throw new StoreError(`Falta el bucket "${BUCKET}" en Supabase Storage: ejecuta de nuevo supabase/loin.sql en el SQL Editor.`);
    }
    throw new StoreError(`Supabase Storage respondió ${res.status}${body ? `: ${body.slice(0, 200)}` : ""}`);
  }
  const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  return {
    disponible: true,
    async subir(r, contenido, tipo) {
      await call(`/object/${BUCKET}/${ruta(r)}`, { method: "POST", body: contenido as unknown as BodyInit, headers: { "Content-Type": tipo, "x-upsert": "false" } });
    },
    async firmar(rutas, segundos) {
      const out = new Map<string, string>();
      for (let i = 0; i < rutas.length; i += 500) {
        const lote = rutas.slice(i, i + 500);
        const res = await call(`/object/sign/${BUCKET}`, json({ expiresIn: segundos, paths: lote }));
        const firmadas = (await res.json()) as { path?: string; signedURL?: string | null; error?: string | null }[];
        firmadas.forEach((f, j) => {
          if (f.signedURL) out.set(f.path ?? lote[j], `${base}${f.signedURL}`);
        });
      }
      return out;
    },
    async borrar(rutas) {
      if (rutas.length) await call(`/object/${BUCKET}`, { method: "DELETE", body: JSON.stringify({ prefixes: rutas }), headers: { "Content-Type": "application/json" } });
    },
    async copiar(desde, hacia) {
      await call("/object/copy", json({ bucketId: BUCKET, sourceKey: desde, destinationKey: hacia }));
    },
  };
}

function supabaseStore(): LoinStore | null {
  const db = clienteSupabase((_status, body, detail) => {
    const texto = detail.message ?? body;
    const motivo = MOTIVOS.find((m) => texto.includes(m));
    if (motivo) return new StoreError(motivo, motivo === "disciplina-ajena" ? 400 : 409);
    // A missing column (PGRST204 / 42703) means an older loin.sql too.
    if (faltaTabla(body) || /PGRST204|42703/.test(body)) return new StoreError(SETUP_HINT);
    return null;
  });
  const archivos = almacenSupabase();
  if (!db || !archivos) return null;
  const { call, json, all } = db;
  const rpc = <T>(fn: string, body: unknown) => json<T>(`/rpc/${fn}`, { method: "POST", body: JSON.stringify(body) });
  const upsert = (tabla: string, fila: Record<string, unknown>, conflicto: string) =>
    call(`/${tabla}?on_conflict=${conflicto}`, { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(fila) });
  /** The rows of a table a newer loin.sql adds: none while it hasn't been run, so the screens that already worked still do. */
  const siExiste = async <T>(path: string): Promise<T[]> => {
    try {
      return await all<T>(path);
    } catch (err) {
      if (err instanceof StoreError && err.message === SETUP_HINT) return [];
      throw err;
    }
  };

  return {
    async getConfig(projectId) {
      const rows = await json<{ base_project_id: string; base_project_name: string; editores: Responsable[]; valores_basura: string[] | null; umbral_amarillo: number | string | null }[]>(
        `/loin_config?project_id=${eq(projectId)}&select=base_project_id,base_project_name,editores,valores_basura,umbral_amarillo`
      );
      const r = rows[0];
      if (!r) return null;
      return {
        baseProjectId: r.base_project_id,
        baseProjectName: r.base_project_name,
        editores: r.editores ?? [],
        valoresBasura: r.valores_basura,
        umbralAmarillo: r.umbral_amarillo === null ? null : Number(r.umbral_amarillo),
      };
    },
    async saveConfig(projectId, c, user) {
      await upsert(
        "loin_config",
        {
          project_id: projectId,
          base_project_id: c.baseProjectId,
          base_project_name: c.baseProjectName,
          editores: c.editores,
          valores_basura: c.valoresBasura,
          umbral_amarillo: c.umbralAmarillo,
          updated_at: new Date().toISOString(),
          updated_by: user,
        },
        "project_id"
      );
    },
    async getGruposTdi(baseId) {
      const rows = await json<{ tdi_grupos: GrupoTdi[] }[]>(`/loin_catalogos?base_id=${eq(baseId)}&select=tdi_grupos`);
      // The row may exist only for the NDI levels (its groups default to []).
      return rows[0]?.tdi_grupos?.length ? rows[0].tdi_grupos : null;
    },
    async saveGruposTdi(baseId, grupos, user) {
      await upsert("loin_catalogos", { base_id: baseId, tdi_grupos: grupos, updated_at: new Date().toISOString(), updated_by: user }, "base_id");
    },
    async getNivelesNdi(baseId) {
      // select=* so a database still without the column answers the initial levels.
      const rows = await json<{ ndi_niveles?: NivelNdi[] | null }[]>(`/loin_catalogos?base_id=${eq(baseId)}&select=*`);
      return rows[0]?.ndi_niveles?.length ? rows[0].ndi_niveles : null;
    },
    async saveNivelesNdi(baseId, niveles, user) {
      await upsert("loin_catalogos", { base_id: baseId, ndi_niveles: niveles, updated_at: new Date().toISOString(), updated_by: user }, "base_id");
    },
    async proyectosDeBase(baseId) {
      return (await all<{ project_id: string }>(`/loin_config?base_project_id=${eq(baseId)}&select=project_id`)).map((r) => r.project_id);
    },

    async listParametros(baseId) {
      return (await all<ParametroRow>(`/loin_parametros?base_id=${eq(baseId)}&select=*&order=tdi.asc,numero.asc.nullslast,codigo.asc`)).map(parametroDeFila);
    },
    async saveParametros(baseId, filas, user) {
      return (await rpc<ParametroRow[]>("loin_guardar_parametros", { p_base_id: baseId, p_filas: filas.map(filaDeParametro), p_usuario: user })).map(parametroDeFila);
    },

    async listDisciplinas(projectId) {
      return (await all<DisciplinaRow>(`/loin_disciplinas?project_id=${eq(projectId)}&select=*&order=orden.asc,codigo.asc`)).map(disciplinaDeFila);
    },
    async saveDisciplina(projectId, d, user) {
      const fila = { id: d.id, version: d.version, codigo: d.codigo, nombre: d.nombre, color: d.color, orden: d.orden, activo: d.activo };
      return disciplinaDeFila(await rpc<DisciplinaRow>("loin_guardar_disciplina", { p_project_id: projectId, p_fila: fila, p_usuario: user }));
    },
    async listSubdisciplinas(projectId) {
      return (await siExiste<SubdisciplinaRow>(`/loin_subdisciplinas?project_id=${eq(projectId)}&select=*&order=orden.asc,codigo.asc`)).map(subdisciplinaDeFila);
    },
    async saveSubdisciplina(projectId, s, user) {
      const fila = { id: s.id, version: s.version, disciplina_id: s.disciplinaId, codigo: s.codigo, nombre: s.nombre, orden: s.orden, activo: s.activo };
      return subdisciplinaDeFila(await rpc<SubdisciplinaRow>("loin_guardar_subdisciplina", { p_project_id: projectId, p_fila: fila, p_usuario: user }));
    },
    async listUnidades(projectId) {
      return (await siExiste<UnidadRow>(`/loin_unidades?project_id=${eq(projectId)}&select=*&order=orden.asc,codigo.asc`)).map(unidadDeFila);
    },
    async saveUnidad(projectId, u, user) {
      const fila = { id: u.id, version: u.version, codigo: u.codigo, nombre: u.nombre, orden: u.orden, activo: u.activo };
      return unidadDeFila(await rpc<UnidadRow>("loin_guardar_unidad", { p_project_id: projectId, p_fila: fila, p_usuario: user }));
    },
    async listElementos(projectId) {
      return (await all<ElementoRow>(`/loin_elementos?project_id=${eq(projectId)}&select=*&order=orden.asc,codigo.asc`)).map(elementoDeFila);
    },
    async saveElemento(projectId, e, user) {
      return elementoDeFila(await rpc<ElementoRow>("loin_guardar_elemento", { p_project_id: projectId, p_fila: filaDeElemento(e), p_usuario: user }));
    },

    async listImagenes(projectId) {
      return (await all<ImagenRow>(`/loin_imagenes?project_id=${eq(projectId)}&select=*&order=subida.asc`)).map(imagenDeFila);
    },
    async addImagen(projectId, i) {
      const rows = await json<ImagenRow[]>("/loin_imagenes", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          id: i.id, project_id: projectId, elemento_id: i.elementoId, ruta: i.ruta, nombre: i.nombre, tipo: i.tipo, ancho: i.ancho, alto: i.alto, bytes: i.bytes, subida_por: i.subidaPor,
        }),
      });
      return imagenDeFila(rows[0]);
    },
    async deleteImagen(projectId, id) {
      const rows = await json<ImagenRow[]>(`/loin_imagenes?project_id=${eq(projectId)}&id=${eq(id)}`, { method: "DELETE", headers: { Prefer: "return=representation" } });
      return rows[0] ? imagenDeFila(rows[0]) : null;
    },

    async listPlantillas(baseId) {
      return (await all<PlantillaRow>(`/loin_plantillas?base_id=${eq(baseId)}&select=*&order=nombre.asc`)).map(plantillaDeFila);
    },
    async savePlantilla(baseId, p, user) {
      const fila = { id: p.id, version: p.version, nombre: p.nombre, descripcion: p.descripcion, contenido: p.contenido, activo: p.activo };
      return plantillaDeFila(await rpc<PlantillaRow>("loin_guardar_plantilla", { p_base_id: baseId, p_fila: fila, p_usuario: user }));
    },

    async listEtapas(projectId) {
      return (await all<EtapaRow>(`/loin_etapas?project_id=${eq(projectId)}&select=*&order=orden.asc,codigo.asc`)).map(etapaDeFila);
    },
    async saveEtapa(projectId, e, user) {
      const fila = { id: e.id, version: e.version, codigo: e.codigo, nombre: e.nombre, fecha: e.fecha, orden: e.orden, activo: e.activo };
      return etapaDeFila(await rpc<EtapaRow>("loin_guardar_etapa", { p_project_id: projectId, p_fila: fila, p_usuario: user }));
    },
    async listMatriz(projectId) {
      return (await all<CeldaRow>(`/loin_matriz?project_id=${eq(projectId)}&select=*&order=id.asc`)).map(celdaDeFila);
    },
    async saveMatriz(projectId, filas, user) {
      return (await rpc<CeldaRow[]>("loin_guardar_matriz", { p_project_id: projectId, p_filas: filas.map(filaDeCelda), p_usuario: user })).map(celdaDeFila);
    },

    async listModelos(projectId) {
      const rows = await all<{ file_id: string; nombre: string; disciplinas: string[]; updated_at: string; updated_by: string | null }>(
        `/loin_modelos?project_id=${eq(projectId)}&select=file_id,nombre,disciplinas,updated_at,updated_by&order=nombre.asc`
      );
      return rows.map((r) => ({ fileId: r.file_id, nombre: r.nombre, disciplinaIds: r.disciplinas ?? [], actualizado: r.updated_at, actualizadoPor: r.updated_by }));
    },
    async saveModelo(projectId, m, user) {
      const actualizado = new Date().toISOString();
      await upsert("loin_modelos", { project_id: projectId, file_id: m.fileId, nombre: m.nombre, disciplinas: m.disciplinaIds, updated_at: actualizado, updated_by: user }, "project_id,file_id");
      return { ...m, actualizado, actualizadoPor: user };
    },
    async listAsociaciones(projectId) {
      const rows = await all<{ ifc_guid: string; file_id: string; elemento_id: string; creado: string; creado_por: string | null }>(
        `/loin_asociaciones?project_id=${eq(projectId)}&select=ifc_guid,file_id,elemento_id,creado,creado_por&order=ifc_guid.asc`
      );
      return rows.map((r) => ({ ifcGuid: r.ifc_guid, fileId: r.file_id, elementoId: r.elemento_id, creado: r.creado, creadoPor: r.creado_por }));
    },
    asociar: (projectId, elementoId, objetos, user) =>
      rpc<number>("loin_asociar", { p_project_id: projectId, p_elemento_id: elementoId, p_filas: objetos.map((o) => ({ ifc_guid: o.ifcGuid, file_id: o.fileId })), p_usuario: user }),
    async getCamposModelo(projectId) {
      const rows = await json<{ leido: string; leido_por: string | null; modelos: string[]; campos: CamposModelo["campos"] }[]>(
        `/loin_campos_modelo?project_id=${eq(projectId)}&select=leido,leido_por,modelos,campos`
      );
      const r = rows[0];
      return r ? { leido: r.leido, leidoPor: r.leido_por, modelos: r.modelos ?? [], campos: r.campos ?? [] } : null;
    },
    async saveCamposModelo(projectId, data, user) {
      await upsert("loin_campos_modelo", { project_id: projectId, leido: new Date().toISOString(), leido_por: user, modelos: data.modelos, campos: data.campos }, "project_id");
    },

    async listAuditorias(projectId) {
      return (await all<AuditoriaRow>(`/loin_auditorias?project_id=${eq(projectId)}&select=id,etapa_id,estado,creada,creada_por,nota,resumen&order=creada.desc`)).map(auditoriaDeFila);
    },
    async contarAuditorias(projectId) {
      const res = await call(`/loin_auditorias?project_id=${eq(projectId)}&estado=eq.completa&select=id`, { method: "HEAD", headers: { Prefer: "count=exact" } });
      // "0-2/3", or "*/0" when there are none.
      return Number(res.headers.get("content-range")?.split("/")[1]) || 0;
    },
    async getAuditoria(projectId, id) {
      const rows = await json<AuditoriaRow[]>(`/loin_auditorias?project_id=${eq(projectId)}&id=${eq(id)}&select=id,etapa_id,estado,creada,creada_por,nota,resumen`);
      if (!rows[0]) return null;
      const lotes = await all<{ parte: number; elemento_id: string | null; objetos: unknown[] }>(`/loin_auditoria_resultados?auditoria_id=${eq(id)}&select=parte,elemento_id,objetos&order=parte.asc`);
      return { auditoria: auditoriaDeFila(rows[0]), lotes: lotes.map((l) => ({ parte: l.parte, elementoId: l.elemento_id, objetos: l.objetos })) };
    },
    async crearAuditoria(projectId, a, user) {
      return auditoriaDeFila(
        await rpc<AuditoriaRow>("loin_crear_auditoria", { p_project_id: projectId, p_id: a.id, p_etapa_id: a.etapaId, p_resumen: a.resumen, p_nota: a.nota, p_usuario: user })
      );
    },
    agregarResultados: (projectId, auditoriaId, lotes) =>
      rpc<number>("loin_agregar_resultados", {
        p_project_id: projectId,
        p_auditoria_id: auditoriaId,
        p_lotes: lotes.map((l) => ({ parte: l.parte, elemento_id: l.elementoId, objetos: l.objetos })),
      }),
    async cerrarAuditoria(projectId, id, partes) {
      return auditoriaDeFila(await rpc<AuditoriaRow>("loin_cerrar_auditoria", { p_project_id: projectId, p_id: id, p_partes: partes }));
    },
    async listExcepciones(projectId) {
      return (await all<ExcepcionRow>(`/loin_excepciones?project_id=${eq(projectId)}&select=*&order=creada.desc`)).map(excepcionDeFila);
    },
    crearExcepciones: (projectId, filas, user) =>
      rpc<number>("loin_crear_excepciones", {
        p_project_id: projectId,
        p_filas: filas.map((f) => ({ id: f.id, etapa_id: f.etapaId, ifc_guid: f.ifcGuid, parametro_id: f.parametroId, elemento_id: f.elementoId, justificacion: f.justificacion })),
        p_usuario: user,
      }),
    async revocarExcepcion(projectId, id, motivo, user) {
      return excepcionDeFila(await rpc<ExcepcionRow>("loin_revocar_excepcion", { p_project_id: projectId, p_id: id, p_motivo: motivo, p_usuario: user }));
    },
    async listSolicitudes(projectId) {
      return (await siExiste<SolicitudRow>(`/loin_solicitudes?project_id=${eq(projectId)}&select=*&order=creada.desc`)).map(solicitudDeFila);
    },
    async crearSolicitud(projectId, s, user) {
      const fila = {
        id: s.id, etapa_id: s.etapaId, ifc_guid: s.ifcGuid, parametro_id: s.parametroId, elemento_id: s.elementoId, objeto: s.objeto, modelo: s.modelo,
        responsable: s.responsable, fecha_limite: s.fechaLimite, texto: s.texto,
      };
      return solicitudDeFila(await rpc<SolicitudRow>("loin_crear_solicitud", { p_project_id: projectId, p_fila: fila, p_usuario: user }));
    },
    async retirarSolicitud(projectId, id, user) {
      return solicitudDeFila(await rpc<SolicitudRow>("loin_retirar_solicitud", { p_project_id: projectId, p_id: id, p_usuario: user }));
    },

    archivos,
  };
}

// ---------------------------------------------------------------- memory

function base64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  // In the browser (local preview), in slices so a big image doesn't overflow the call stack.
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

/** Images kept in memory; "signed" URLs are data: URLs. */
export function archivosEnMemoria(): Archivos & { contenido: Map<string, { bytes: Uint8Array; tipo: string }> } {
  const contenido = new Map<string, { bytes: Uint8Array; tipo: string }>();
  return {
    disponible: true,
    contenido,
    async subir(r, bytes, tipo) {
      if (contenido.has(r)) throw new StoreError("Ya existe un archivo en esa ruta.", 409);
      contenido.set(r, { bytes: new Uint8Array(bytes), tipo });
    },
    async firmar(rutas) {
      const out = new Map<string, string>();
      for (const r of rutas) {
        const a = contenido.get(r);
        if (a) out.set(r, `data:${a.tipo};base64,${base64(a.bytes)}`);
      }
      return out;
    },
    async borrar(rutas) {
      for (const r of rutas) contenido.delete(r);
    },
    async copiar(desde, hacia) {
      const a = contenido.get(desde);
      if (!a) throw new StoreError("El archivo de origen no existe.", 404);
      contenido.set(hacia, { ...a });
    },
  };
}

const codigoClave = (c: string) => c.trim().toLowerCase();

export function memoryStore(archivos: Archivos = archivosEnMemoria()): LoinStore {
  const configs = new Map<string, StoredConfig>();
  const tdi = new Map<string, GrupoTdi[]>();
  const ndi = new Map<string, NivelNdi[]>();
  const parametros = new Map<string, Parametro & { baseId: string }>();
  const disciplinas = new Map<string, Disciplina & { projectId: string }>();
  const subdisciplinas = new Map<string, Subdisciplina & { projectId: string }>();
  const unidades = new Map<string, Unidad & { projectId: string }>();
  const elementos = new Map<string, Elemento & { projectId: string }>();
  const imagenes = new Map<string, ImagenGuardada & { projectId: string }>();
  const plantillas = new Map<string, Plantilla & { baseId: string }>();
  const etapas = new Map<string, Etapa & { projectId: string }>();
  const matriz = new Map<string, CeldaMatriz & { projectId: string }>();
  const modelos = new Map<string, ModeloDisciplina & { projectId: string }>();
  const asociaciones = new Map<string, AsociacionManual & { projectId: string }>();
  const campos = new Map<string, CamposModelo>();
  const auditorias = new Map<string, Auditoria & { projectId: string }>();
  const resultados = new Map<string, Map<number, LoteAuditoria>>();
  const excepciones = new Map<string, Excepcion & { projectId: string }>();
  const solicitudes = new Map<string, Solicitud & { projectId: string }>();
  let ultimaCreada = 0;
  const ahora = () => new Date().toISOString();
  const rechazo = (motivo: (typeof MOTIVOS)[number]) => new StoreError(motivo, motivo === "disciplina-ajena" ? 400 : 409);
  const sin = <T extends object, K extends string>(x: T, k: K): Omit<T, K> => {
    const copia = structuredClone(x) as Record<string, unknown>;
    delete copia[k];
    return copia as Omit<T, K>;
  };

  /** Version 0 creates (the id must be new), otherwise the row must still be at `version` and belong to `dueno`. */
  function revisarVersion<T extends { version: number }>(mapa: Map<string, T>, id: string, version: number, esDelDueno: (x: T) => boolean): T | null {
    const actual = mapa.get(id);
    if (version === 0) {
      if (actual) throw rechazo("version-conflict");
      return null;
    }
    if (!actual || !esDelDueno(actual) || actual.version !== version) throw rechazo("version-conflict");
    return actual;
  }

  return {
    async getConfig(projectId) {
      const c = configs.get(projectId);
      return c ? structuredClone(c) : null;
    },
    async saveConfig(projectId, c) {
      configs.set(projectId, structuredClone(c));
    },
    async getGruposTdi(baseId) {
      const g = tdi.get(baseId);
      return g ? structuredClone(g) : null;
    },
    async saveGruposTdi(baseId, grupos) {
      tdi.set(baseId, structuredClone(grupos));
    },
    async getNivelesNdi(baseId) {
      const n = ndi.get(baseId);
      return n ? structuredClone(n) : null;
    },
    async saveNivelesNdi(baseId, niveles) {
      ndi.set(baseId, structuredClone(niveles));
    },
    async proyectosDeBase(baseId) {
      return [...configs].filter(([, c]) => c.baseProjectId === baseId).map(([id]) => id);
    },

    async listParametros(baseId) {
      return [...parametros.values()]
        .filter((p) => p.baseId === baseId)
        .sort((a, b) => a.tdi.localeCompare(b.tdi) || (a.numero ?? Infinity) - (b.numero ?? Infinity) || a.codigo.localeCompare(b.codigo))
        .map((p) => sin(p, "baseId"));
    },
    async saveParametros(baseId, filas, user) {
      // Checked first and applied after: all or none, like the SQL function.
      const siguiente = new Map([...parametros].filter(([, p]) => p.baseId === baseId));
      const guardados: Parametro[] = [];
      for (const f of filas) {
        const actual = revisarVersion(parametros, f.id, f.version, (p) => p.baseId === baseId);
        if (!actual && siguiente.has(f.id)) throw rechazo("version-conflict");
        const { version: _, ...datos } = f;
        const p = { ...structuredClone(datos), baseId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
        siguiente.set(f.id, p);
        guardados.push(sin(p, "baseId"));
      }
      const codigos = new Set<string>();
      for (const p of siguiente.values()) {
        if (codigos.has(codigoClave(p.codigo))) throw rechazo("duplicate-code");
        codigos.add(codigoClave(p.codigo));
      }
      for (const [id, p] of siguiente) parametros.set(id, p);
      return guardados;
    },

    async listDisciplinas(projectId) {
      return [...disciplinas.values()].filter((d) => d.projectId === projectId).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((d) => sin(d, "projectId"));
    },
    async saveDisciplina(projectId, f, user) {
      const actual = revisarVersion(disciplinas, f.id, f.version, (d) => d.projectId === projectId);
      if ([...disciplinas.values()].some((d) => d.projectId === projectId && d.id !== f.id && codigoClave(d.codigo) === codigoClave(f.codigo))) throw rechazo("duplicate-code");
      const { version: _, ...datos } = f;
      const d = { ...structuredClone(datos), projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
      disciplinas.set(f.id, d);
      return sin(d, "projectId");
    },
    async listSubdisciplinas(projectId) {
      return [...subdisciplinas.values()].filter((s) => s.projectId === projectId).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((s) => sin(s, "projectId"));
    },
    async saveSubdisciplina(projectId, f, user) {
      const actual = revisarVersion(subdisciplinas, f.id, f.version, (s) => s.projectId === projectId);
      const disciplinaId = actual?.disciplinaId ?? f.disciplinaId;
      if (disciplinas.get(disciplinaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      if ([...subdisciplinas.values()].some((s) => s.disciplinaId === disciplinaId && s.id !== f.id && codigoClave(s.codigo) === codigoClave(f.codigo))) throw rechazo("duplicate-code");
      const { version: _, ...datos } = f;
      const s = { ...structuredClone(datos), disciplinaId, projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
      subdisciplinas.set(f.id, s);
      return sin(s, "projectId");
    },
    async listUnidades(projectId) {
      return [...unidades.values()].filter((u) => u.projectId === projectId).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((u) => sin(u, "projectId"));
    },
    async saveUnidad(projectId, f, user) {
      const actual = revisarVersion(unidades, f.id, f.version, (u) => u.projectId === projectId);
      if ([...unidades.values()].some((u) => u.projectId === projectId && u.id !== f.id && codigoClave(u.codigo) === codigoClave(f.codigo))) throw rechazo("duplicate-code");
      const { version: _, ...datos } = f;
      const u = { ...structuredClone(datos), projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
      unidades.set(f.id, u);
      return sin(u, "projectId");
    },
    async listElementos(projectId) {
      return [...elementos.values()].filter((e) => e.projectId === projectId).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((e) => sin(e, "projectId"));
    },
    async saveElemento(projectId, f, user) {
      if (disciplinas.get(f.disciplinaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      if (f.subdisciplinaId && subdisciplinas.get(f.subdisciplinaId)?.disciplinaId !== f.disciplinaId) throw rechazo("disciplina-ajena");
      if (f.unidades.some((u) => unidades.get(u)?.projectId !== projectId)) throw rechazo("disciplina-ajena");
      const actual = revisarVersion(elementos, f.id, f.version, (e) => e.projectId === projectId);
      if ([...elementos.values()].some((e) => e.disciplinaId === f.disciplinaId && e.id !== f.id && codigoClave(e.codigo) === codigoClave(f.codigo))) throw rechazo("duplicate-code");
      const { version: _, ...datos } = f;
      const e = { ...structuredClone(datos), projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
      elementos.set(f.id, e);
      return sin(e, "projectId");
    },

    async listImagenes(projectId) {
      return [...imagenes.values()].filter((i) => i.projectId === projectId).map((i) => sin(i, "projectId"));
    },
    async addImagen(projectId, i) {
      if (elementos.get(i.elementoId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      const guardada = { ...structuredClone(i), subida: ahora(), projectId };
      imagenes.set(i.id, guardada);
      return sin(guardada, "projectId");
    },
    async deleteImagen(projectId, id) {
      const i = imagenes.get(id);
      if (!i || i.projectId !== projectId) return null;
      imagenes.delete(id);
      return sin(i, "projectId");
    },

    async listPlantillas(baseId) {
      return [...plantillas.values()].filter((p) => p.baseId === baseId).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((p) => sin(p, "baseId"));
    },
    async savePlantilla(baseId, f, user) {
      const actual = revisarVersion(plantillas, f.id, f.version, (p) => p.baseId === baseId);
      const { version: _, ...datos } = f;
      const p = actual
        ? { ...actual, nombre: f.nombre, descripcion: f.descripcion, activo: f.activo, version: actual.version + 1, actualizado: ahora() }
        : { ...structuredClone(datos), baseId, version: 1, creada: ahora(), creadaPor: user, actualizado: ahora() };
      plantillas.set(f.id, p);
      return sin(p, "baseId");
    },

    async listEtapas(projectId) {
      return [...etapas.values()].filter((e) => e.projectId === projectId).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo)).map((e) => sin(e, "projectId"));
    },
    async saveEtapa(projectId, f, user) {
      const actual = revisarVersion(etapas, f.id, f.version, (e) => e.projectId === projectId);
      if ([...etapas.values()].some((e) => e.projectId === projectId && e.id !== f.id && codigoClave(e.codigo) === codigoClave(f.codigo))) throw rechazo("duplicate-code");
      const { version: _, ...datos } = f;
      const e = { ...structuredClone(datos), projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user };
      etapas.set(f.id, e);
      return sin(e, "projectId");
    },
    async listMatriz(projectId) {
      return [...matriz.values()].filter((c) => c.projectId === projectId).map((c) => sin(c, "projectId"));
    },
    async saveMatriz(projectId, filas, user) {
      // Checked first and applied after: all or none, like the SQL function.
      const siguiente: (CeldaMatriz & { projectId: string })[] = [];
      const celdas = new Set([...matriz.values()].map((c) => `${c.elementoId}|${c.etapaId}`));
      for (const f of filas) {
        if (elementos.get(f.elementoId)?.projectId !== projectId || etapas.get(f.etapaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
        const actual = matriz.get(f.id);
        if (f.version === 0) {
          if (actual || celdas.has(`${f.elementoId}|${f.etapaId}`)) throw rechazo("version-conflict");
          celdas.add(`${f.elementoId}|${f.etapaId}`);
        } else if (!actual || actual.projectId !== projectId || actual.version !== f.version || actual.elementoId !== f.elementoId || actual.etapaId !== f.etapaId) {
          throw rechazo("version-conflict");
        }
        const { version: _, ...datos } = f;
        siguiente.push({ ...structuredClone(datos), projectId, version: (actual?.version ?? 0) + 1, actualizado: ahora(), actualizadoPor: user });
      }
      for (const c of siguiente) matriz.set(c.id, c);
      return siguiente.map((c) => sin(c, "projectId"));
    },

    async listModelos(projectId) {
      return [...modelos.values()].filter((m) => m.projectId === projectId).map((m) => sin(m, "projectId"));
    },
    async saveModelo(projectId, m, user) {
      const guardado = { ...structuredClone(m), actualizado: ahora(), actualizadoPor: user, projectId };
      modelos.set(`${projectId}|${m.fileId}`, guardado);
      return sin(guardado, "projectId");
    },
    async listAsociaciones(projectId) {
      return [...asociaciones.values()].filter((a) => a.projectId === projectId).map((a) => sin(a, "projectId"));
    },
    async asociar(projectId, elementoId, objetos, user) {
      if (elementoId !== null && elementos.get(elementoId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      for (const o of objetos) {
        const k = `${projectId}|${o.ifcGuid}`;
        if (elementoId === null) asociaciones.delete(k);
        else asociaciones.set(k, { ifcGuid: o.ifcGuid, fileId: o.fileId, elementoId, creado: ahora(), creadoPor: user, projectId });
      }
      return objetos.length;
    },
    async getCamposModelo(projectId) {
      const c = campos.get(projectId);
      return c ? structuredClone(c) : null;
    },
    async saveCamposModelo(projectId, data, user) {
      campos.set(projectId, { ...structuredClone(data), leido: ahora(), leidoPor: user });
    },

    async listAuditorias(projectId) {
      return [...auditorias.values()].filter((a) => a.projectId === projectId).sort((a, b) => b.creada.localeCompare(a.creada)).map((a) => sin(a, "projectId"));
    },
    async contarAuditorias(projectId) {
      return [...auditorias.values()].filter((a) => a.projectId === projectId && a.estado === "completa").length;
    },
    async getAuditoria(projectId, id) {
      const a = auditorias.get(id);
      if (!a || a.projectId !== projectId) return null;
      const lotes = [...(resultados.get(id)?.values() ?? [])].sort((x, y) => x.parte - y.parte);
      return { auditoria: sin(a, "projectId"), lotes: structuredClone(lotes) };
    },
    async crearAuditoria(projectId, a, user) {
      if (etapas.get(a.etapaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      if (auditorias.has(a.id)) throw rechazo("version-conflict");
      // Strictly increasing times, so "newest first" holds within the same millisecond.
      const creada = new Date(Math.max(Date.now(), ultimaCreada + 1)).toISOString();
      ultimaCreada = Date.parse(creada);
      const nueva = { id: a.id, etapaId: a.etapaId, estado: "guardando" as const, creada, creadaPor: user, nota: a.nota, resumen: structuredClone(a.resumen), projectId };
      auditorias.set(a.id, nueva);
      return sin(nueva, "projectId");
    },
    async agregarResultados(projectId, auditoriaId, lotes) {
      const a = auditorias.get(auditoriaId);
      if (!a || a.projectId !== projectId || a.estado !== "guardando") throw rechazo("auditoria-cerrada");
      const partes = resultados.get(auditoriaId) ?? new Map<number, LoteAuditoria>();
      for (const l of lotes) if (!partes.has(l.parte)) partes.set(l.parte, structuredClone(l));
      resultados.set(auditoriaId, partes);
      return lotes.length;
    },
    async cerrarAuditoria(projectId, id, partes) {
      const a = auditorias.get(id);
      if (!a || a.projectId !== projectId || a.estado !== "guardando") throw rechazo("auditoria-cerrada");
      if ((resultados.get(id)?.size ?? 0) !== partes) throw rechazo("auditoria-incompleta");
      a.estado = "completa";
      return sin(a, "projectId");
    },
    async listExcepciones(projectId) {
      return [...excepciones.values()].filter((x) => x.projectId === projectId).sort((a, b) => b.creada.localeCompare(a.creada)).map((x) => sin(x, "projectId"));
    },
    async crearExcepciones(projectId, filas, user) {
      for (const f of filas) if (etapas.get(f.etapaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      let n = 0;
      for (const f of filas) {
        const vigente = [...excepciones.values()].some(
          (x) => x.projectId === projectId && x.activa && x.etapaId === f.etapaId && x.ifcGuid === f.ifcGuid && x.parametroId === f.parametroId
        );
        if (vigente || excepciones.has(f.id)) continue;
        excepciones.set(f.id, { ...structuredClone(f), creada: ahora(), creadaPor: user, activa: true, revocada: null, revocadaPor: null, motivoRevocacion: "", projectId });
        n++;
      }
      return n;
    },
    async revocarExcepcion(projectId, id, motivo, user) {
      const x = excepciones.get(id);
      if (!x || x.projectId !== projectId || !x.activa) throw rechazo("version-conflict");
      Object.assign(x, { activa: false, revocada: ahora(), revocadaPor: user, motivoRevocacion: motivo.trim() });
      return sin(x, "projectId");
    },
    async listSolicitudes(projectId) {
      return [...solicitudes.values()].filter((x) => x.projectId === projectId).sort((a, b) => b.creada.localeCompare(a.creada)).map((x) => sin(x, "projectId"));
    },
    async crearSolicitud(projectId, s, user) {
      if (etapas.get(s.etapaId)?.projectId !== projectId) throw rechazo("disciplina-ajena");
      const vigente = [...solicitudes.values()].some((x) => x.projectId === projectId && x.activa && x.etapaId === s.etapaId && x.ifcGuid === s.ifcGuid && x.parametroId === s.parametroId);
      if (vigente || solicitudes.has(s.id)) throw rechazo("version-conflict");
      const nueva = { ...structuredClone(s), creada: ahora(), creadaPor: user, activa: true, retirada: null, retiradaPor: null, projectId };
      solicitudes.set(s.id, nueva);
      return sin(nueva, "projectId");
    },
    async retirarSolicitud(projectId, id, user) {
      const x = solicitudes.get(id);
      if (!x || x.projectId !== projectId || !x.activa) throw rechazo("version-conflict");
      Object.assign(x, { activa: false, retirada: ahora(), retiradaPor: user });
      return sin(x, "projectId");
    },

    archivos,
  };
}

let selected: LoinStore | null | undefined;
let devStore: LoinStore | undefined;

/** Supabase when configured; in development without it, data kept in memory. */
export function loinStore(): LoinStore {
  if (selected === undefined) selected = supabaseStore();
  if (selected) return selected;
  if (process.env.NODE_ENV === "production") {
    throw new StoreError(
      "La base de datos de Requisitos BIM (LOIN) no está conectada. Conecta la integración de Supabase al proyecto en Vercel, ejecuta supabase/loin.sql y vuelve a desplegar."
    );
  }
  return (devStore ??= memoryStore());
}
