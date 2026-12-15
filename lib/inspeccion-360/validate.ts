// Everything that comes from the browser is checked here before the service uses it.
import { ServiceError } from "../propiedades/service";
import { errorSegmento, normalizarSegmento } from "./codigos";
import { normalizarGiro } from "./comparar";
import { esEstado, porcentajeParaGuardar } from "./estados";
import { CambioEstado, CambiosElementos, CambiosPunto, DecisionResultado, ElementoNuevo, MAX_BYTES_FOTO, MAX_ELEMENTOS_ANALISIS, MAX_ELEMENTOS_BUSQUEDA, MAX_ELEMENTOS_CAMBIO, MAX_MINIATURA, MAX_VISTA_IA, NuevaSubida, NuevoAnalisis, NuevoPunto, RefElemento, Vec3 } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_TRIMBLE = /^[A-Za-z0-9_-]{1,64}$/;

const malo = (mensaje: string) => new ServiceError(mensaje, 400, "datos");
const objeto = (body: unknown): Record<string, unknown> => {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw malo("Los datos enviados no son válidos.");
  return body as Record<string, unknown>;
};
function texto(v: unknown, campo: string, max: number): string {
  if (v === undefined || v === null) return "";
  if (typeof v !== "string") throw malo(`${campo}: debe ser texto.`);
  const t = v.trim();
  if (t.length > max) throw malo(`${campo}: máximo ${max} caracteres.`);
  return t;
}
function numero(v: unknown, campo: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw malo(`${campo}: debe ser un número entre ${min} y ${max}.`);
  return v;
}
function version(v: unknown): number {
  if (!Number.isInteger(v) || (v as number) < 0) throw malo("Falta la versión de lo que se está guardando.");
  return v as number;
}
function rumbo(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const r = numero(v, "Rumbo", 0, 360);
  return r === 360 ? 0 : r;
}

export function validarId(id: string): string {
  if (!UUID.test(id)) throw malo("El identificador no es válido.");
  return id.toLowerCase();
}

export function validarConfig(body: unknown): { codigoProyecto: string | null; carpetaNombre: string | null; editores: string[]; inspectores: string[] | null; version: number } {
  const b = objeto(body);
  let codigoProyecto: string | null = null;
  if (b.codigoProyecto !== undefined && b.codigoProyecto !== null && b.codigoProyecto !== "") {
    codigoProyecto = normalizarSegmento(String(b.codigoProyecto));
    const e = errorSegmento("proyecto", codigoProyecto);
    if (e) throw malo(e);
  }
  const carpeta = texto(b.carpetaNombre, "Carpeta del CDE", 120);
  if (carpeta && /[\\/:*?"<>|]/.test(carpeta)) throw malo("La carpeta del CDE no puede llevar \\ / : * ? \" < > |.");
  const editores = b.editores === undefined ? [] : b.editores;
  if (!Array.isArray(editores) || editores.length > 200 || editores.some((e) => typeof e !== "string" || !ID_TRIMBLE.test(e))) throw malo("La lista de editores no es válida.");
  // Absent: the inspectors stay as they are (an older screen does not send them).
  const inspectores = b.inspectores === undefined ? null : b.inspectores;
  if (inspectores !== null && (!Array.isArray(inspectores) || inspectores.length > 200 || inspectores.some((e) => typeof e !== "string" || !ID_TRIMBLE.test(e)))) throw malo("La lista de inspectores no es válida.");
  return { codigoProyecto, carpetaNombre: carpeta || null, editores: [...new Set(editores as string[])], inspectores: inspectores === null ? null : [...new Set(inspectores as string[])], version: version(b.version) };
}

function segmento(v: unknown, parte: "torre" | "piso" | "unidad"): string {
  const s = normalizarSegmento(texto(v, parte, 40));
  const e = errorSegmento(parte, s);
  if (e) throw malo(e);
  return s;
}

export function validarNuevoPunto(body: unknown): NuevoPunto {
  const b = objeto(body);
  const p = b.piso3d;
  if (!Array.isArray(p) || p.length !== 3 || p.some((c) => typeof c !== "number" || !Number.isFinite(c) || Math.abs(c) > 1e9)) {
    throw malo("Falta el punto tocado en el modelo (x, y, z).");
  }
  const modelId = texto(b.modelId, "Modelo", 64);
  if (!ID_TRIMBLE.test(modelId)) throw malo("Falta el modelo donde se ubicó el punto.");
  const versionId = b.versionId ? texto(b.versionId, "Versión del modelo", 64) : null;
  if (versionId && !ID_TRIMBLE.test(versionId)) throw malo("La versión del modelo no es válida.");
  let n: number | undefined;
  if (b.numero !== undefined && b.numero !== null && b.numero !== "") {
    n = Number(b.numero);
    const e = errorSegmento("numero", n);
    if (e) throw malo(e);
  }
  return {
    torre: segmento(b.torre, "torre"),
    piso: segmento(b.piso, "piso"),
    unidad: segmento(b.unidad, "unidad"),
    numero: n,
    espacio: texto(b.espacio, "Espacio", 120),
    zona: texto(b.zona, "Zona", 120),
    referenciaFisica: texto(b.referenciaFisica, "Referencia física", 500),
    modelId,
    versionId,
    piso3d: p as Vec3,
    alturaM: b.alturaM === undefined ? undefined : numero(b.alturaM, "Altura del trípode", 0.5, 2.5),
    rumboGrados: rumbo(b.rumboGrados),
  };
}

export function validarCambiosPunto(body: unknown): CambiosPunto {
  const b = objeto(body);
  const c: CambiosPunto = { version: version(b.version) };
  if (b.espacio !== undefined) c.espacio = texto(b.espacio, "Espacio", 120);
  if (b.zona !== undefined) c.zona = texto(b.zona, "Zona", 120);
  if (b.referenciaFisica !== undefined) c.referenciaFisica = texto(b.referenciaFisica, "Referencia física", 500);
  if (b.alturaM !== undefined) c.alturaM = numero(b.alturaM, "Altura del trípode", 0.5, 2.5);
  if (b.rumboGrados !== undefined) c.rumboGrados = rumbo(b.rumboGrados);
  if (b.estado !== undefined) {
    if (b.estado !== "activo" && b.estado !== "inactivo") throw malo("Estado no válido.");
    c.estado = b.estado;
    c.motivo = texto(b.motivo, "Motivo", 1000);
    if (c.estado === "inactivo" && !c.motivo) throw malo("Para desactivar un punto escriba el motivo.");
  }
  return c;
}

export function validarNuevaSubida(body: unknown, ahora: Date): NuevaSubida {
  const b = objeto(body);
  const puntoId = validarId(texto(b.puntoId, "Punto", 64));
  const tomadaEn = texto(b.tomadaEn, "Fecha de la foto", 40);
  const t = Date.parse(tomadaEn);
  if (!/[+-]\d{2}:\d{2}$|Z$/.test(tomadaEn) || Number.isNaN(t)) throw malo("La fecha y hora de la foto no son válidas.");
  if (t > ahora.getTime() + 24 * 3600 * 1000 || t < Date.parse("2000-01-01T00:00:00Z")) throw malo("La fecha de la foto está fuera de rango (¿la hora de la cámara está bien?).");
  const tamano = b.tamano;
  if (!Number.isInteger(tamano) || (tamano as number) <= 0) throw malo("El tamaño de la foto no es válido.");
  if ((tamano as number) > MAX_BYTES_FOTO) throw malo("La foto pesa más de 60 MB.");
  const entero = (v: unknown, campo: string) => {
    if (v === undefined || v === null) return null;
    if (!Number.isInteger(v) || (v as number) <= 0 || (v as number) > 100000) throw malo(`${campo} no válido.`);
    return v as number;
  };
  const miniatura = typeof b.miniatura === "string" ? b.miniatura : "";
  if (miniatura && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(miniatura) || miniatura.length > MAX_MINIATURA)) throw malo("La miniatura de la foto no es válida.");
  return {
    puntoId,
    tomadaEn,
    observaciones: texto(b.observaciones, "Observaciones", 4000),
    nombreOriginal: texto(b.nombreOriginal, "Nombre del archivo", 255),
    tamano: tamano as number,
    ancho: entero(b.ancho, "Ancho"),
    alto: entero(b.alto, "Alto"),
    miniatura,
  };
}

/** The turn to save and the saved one the person was looking at (to notice another person's change). */
export function validarAlineacion(body: unknown): { giro: number; anterior: number } {
  const o = objeto(body);
  const grados = (v: unknown, que: string) => {
    if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 360) throw malo(`${que}: escriba un número de grados entre −180 y 180.`);
    return normalizarGiro(v);
  };
  return { giro: grados(o.giro, "Giro"), anterior: grados(o.anterior, "Giro anterior") };
}

/** The optional note of a photo's validation. */
export function validarNotaValidacion(body: unknown): string {
  return texto(objeto(body ?? {}).nota, "Nota", 1000).trim();
}

export function validarMotivo(body: unknown): string {
  const motivo = texto(objeto(body).motivo, "Motivo", 1000);
  if (!motivo) throw malo("Escriba el motivo.");
  return motivo;
}

const GUID_IFC = /^[0-3][0-9A-Za-z_$]{21}$/;

/** Text read from the model (class, name): trimmed and cut to `max`, without control characters. */
function delModelo(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function refElemento(v: unknown): RefElemento {
  const o = objeto(v);
  if (typeof o.modelId !== "string" || !ID_TRIMBLE.test(o.modelId)) throw malo("El modelo de un elemento no es válido.");
  if (typeof o.guid !== "string" || !GUID_IFC.test(o.guid)) throw malo(`El GUID «${String(o.guid).slice(0, 40)}» no es un IFCGUID válido.`);
  return { modelId: o.modelId, guid: o.guid };
}

function lista(v: unknown, campo: string, max: number): unknown[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw malo(`${campo}: debe ser una lista.`);
  if (v.length > max) throw malo(`${campo}: máximo ${max} elementos por vez.`);
  return v;
}

/** One element per model and GUID (the last one wins). */
function unicos<T extends RefElemento>(l: T[]): T[] {
  return [...new Map(l.map((e) => [`${e.modelId}|${e.guid}`, e])).values()];
}

export function validarCambiosElementos(body: unknown): CambiosElementos {
  const b = objeto(body);
  const agregar = unicos(
    lista(b.agregar, "Agregar", MAX_ELEMENTOS_CAMBIO).map((v): ElementoNuevo => {
      const r = refElemento(v);
      const o = v as Record<string, unknown>;
      if (o.fuente !== "auto" && o.fuente !== "manual") throw malo("El origen de un elemento no es válido.");
      const d = o.distancia;
      if (d !== undefined && d !== null && (typeof d !== "number" || !Number.isFinite(d) || d < 0 || d > 99999)) throw malo("La distancia de un elemento no es válida.");
      return { ...r, clase: delModelo(o.clase, 80), nombre: delModelo(o.nombre, 200), distancia: typeof d === "number" ? Math.round(d * 100) / 100 : null, fuente: o.fuente };
    }),
  );
  const quitar = unicos(lista(b.quitar, "Quitar", MAX_ELEMENTOS_CAMBIO).map(refElemento));
  const mover = unicos(lista(b.mover, "Mover", MAX_ELEMENTOS_CAMBIO).map(refElemento));
  if (!agregar.length && !quitar.length) throw malo("No hay elementos para agregar ni para quitar.");
  return { agregar, quitar, mover };
}

export function validarBusquedaElementos(body: unknown): RefElemento[] {
  return unicos(lista(objeto(body).elementos, "Elementos", MAX_ELEMENTOS_BUSQUEDA).map(refElemento));
}

const VISTA_JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** The elements (by the number drawn on the views) and the marked views of a photo to analyse. */
export function validarNuevoAnalisis(body: unknown): NuevoAnalisis {
  const b = objeto(body);
  const elementos = unicos(
    lista(b.elementos, "Elementos", MAX_ELEMENTOS_ANALISIS).map((v) => {
      const r = refElemento(v);
      const numero = (v as Record<string, unknown>).numero;
      if (!Number.isInteger(numero) || (numero as number) < 1 || (numero as number) > 9999) throw malo("El número de un elemento no es válido.");
      return { ...r, numero: numero as number };
    }),
  );
  if (!elementos.length) throw malo("No hay elementos para analizar.");
  if (new Set(elementos.map((e) => e.numero)).size !== elementos.length) throw malo("Hay números de elemento repetidos.");
  const vistas = lista(b.vistas, "Vistas", 8).map((v) => {
    if (typeof v !== "string" || v.length > MAX_VISTA_IA || !VISTA_JPEG.test(v)) throw malo("Una de las vistas no es una imagen JPEG válida o pesa demasiado.");
    return v;
  });
  if (!vistas.length) throw malo("Faltan las vistas de la foto.");
  if (b.incluirEjecutados !== undefined && typeof b.incluirEjecutados !== "boolean") throw malo("«Revisar también los ya ejecutados» no es válido.");
  const incluir = b.incluirEjecutados === true ? { incluirEjecutados: true } : {};
  if (b.anterior === undefined || b.anterior === null) return { elementos, vistas, ...incluir };
  const a = objeto(b.anterior);
  const anteriores = lista(a.vistas, "Vistas de la foto anterior", 8).map((v) => {
    if (typeof v !== "string" || v.length > MAX_VISTA_IA || !VISTA_JPEG.test(v)) throw malo("Una de las vistas de la foto anterior no es una imagen JPEG válida o pesa demasiado.");
    return v;
  });
  if (!anteriores.length) throw malo("Faltan las vistas de la foto anterior.");
  return { elementos, vistas, anterior: { capturaId: validarId(String(a.capturaId ?? "")), vistas: anteriores }, ...incluir };
}

/** What a person decided on the AI's proposals. */
export function validarDecisiones(body: unknown): DecisionResultado[] {
  const l = lista(objeto(body).decisiones, "Decisiones", 500).map((v) => {
    const o = objeto(v);
    if (!esEstado(o.estado)) throw malo("Estado no válido.");
    return { resultadoId: validarId(String(o.resultadoId ?? "")), estado: o.estado, porcentaje: porcentajeDe(o.estado, o.porcentaje), nota: texto(o.nota, "Nota", 1000) };
  });
  if (!l.length) throw malo("No hay decisiones para guardar.");
  return l;
}

/** The % sent with a state, checked against it (No iniciado 0, Ejecutado 100, En ejecución 1–99 or empty). */
function porcentajeDe(estado: Parameters<typeof porcentajeParaGuardar>[0], v: unknown): number | null {
  if (v !== undefined && v !== null && typeof v !== "number") throw malo("El % ejecutado debe ser un número entero de 0 a 100.");
  try {
    return porcentajeParaGuardar(estado, v as number | null | undefined);
  } catch (err) {
    throw malo(err instanceof Error ? err.message : String(err));
  }
}

/** A state and % changed by hand (the note is required: it stays in the element's history). */
export function validarCambioEstado(body: unknown): CambioEstado {
  const o = objeto(body);
  const ref = refElemento(o);
  if (!esEstado(o.estado)) throw malo("Estado no válido.");
  const nota = texto(o.nota, "Nota", 1000).trim();
  if (nota.length < 3) throw malo("Escriba una nota que explique el cambio (queda en el historial del elemento).");
  if (o.vistoEn !== null && (typeof o.vistoEn !== "string" || Number.isNaN(Date.parse(o.vistoEn)))) throw malo("Falta el estado que tenía el elemento.");
  return { ...ref, puntoId: validarId(String(o.puntoId ?? "")), estado: o.estado, porcentaje: porcentajeDe(o.estado, o.porcentaje), nota, vistoEn: o.vistoEn as string | null };
}
