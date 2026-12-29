/** How publications, files and activity read on screen. */
import { fechaHora } from "../compras/formato";
import { NOMBRE_FRECUENCIA } from "./periodo";
import type { AccionActividad, ArchivoSeguido, EntradaActividad, EstadoArchivo, Proposito, PublicacionInfo } from "./types";

/** The colors of the mock-ups' pills. */
export type Tono = "verde" | "ambar" | "azul" | "gris" | "rojo";

export const ACCION: Record<AccionActividad, { texto: string; tono: Tono }> = {
  publicar: { texto: "Publicado", tono: "azul" },
  copiar: { texto: "Primera copia", tono: "azul" },
  actualizar: { texto: "Actualizado", tono: "verde" },
  diferencia: { texto: "Distinto en destino", tono: "ambar" },
  reemplazar: { texto: "Reemplazado en destino", tono: "verde" },
  conservar: { texto: "Conservado en destino", tono: "gris" },
  falta: { texto: "Falta en destino", tono: "ambar" },
  recopiar: { texto: "Copiado otra vez", tono: "verde" },
  retirado: { texto: "Archivo retirado", tono: "gris" },
  error: { texto: "Error", tono: "rojo" },
  detener: { texto: "Dejó de actualizarse", tono: "gris" },
  reanudar: { texto: "Reanudado", tono: "azul" },
  recepcion: { texto: "Carpeta autorizada", tono: "gris" },
  "recepcion-desactivada": { texto: "Carpeta desautorizada", tono: "gris" },
};

export const ESTADO_ARCHIVO: Record<EstadoArchivo, { texto: string; tono: Tono }> = {
  pendiente: { texto: "Pendiente", tono: "gris" },
  "al-dia": { texto: "Al día", tono: "verde" },
  diferencia: { texto: "Por decidir", tono: "ambar" },
  conservado: { texto: "Conservado en destino", tono: "gris" },
  falta: { texto: "Falta en destino", tono: "ambar" },
  retirado: { texto: "Retirado en origen", tono: "gris" },
  error: { texto: "Error", tono: "rojo" },
};

export const NOMBRE_PROPOSITO: Record<Proposito, string> = { informacion: "Información", coordinacion: "Coordinación", construccion: "Construcción" };

// ---------------------------------------------------------------- the list

export type Resumen = "al-dia" | "por-decidir" | "error" | "falta" | "pendiente" | "retirado" | "pausado" | "una-vez";

const RESUMEN: Record<Resumen, { texto: string; tono: Tono }> = {
  "al-dia": { texto: "Al día", tono: "verde" },
  "por-decidir": { texto: "Por decidir", tono: "ambar" },
  error: { texto: "Error", tono: "rojo" },
  falta: { texto: "Falta en destino", tono: "ambar" },
  pendiente: { texto: "Pendiente", tono: "gris" },
  retirado: { texto: "Retirado en origen", tono: "gris" },
  pausado: { texto: "Pausado", tono: "gris" },
  "una-vez": { texto: "Copiado una vez", tono: "azul" },
};

/** How a publication is, from what needs attention first; "Al día" only when all its files are settled. */
export function estadoDe(p: PublicacionInfo): { id: Resumen; texto: string; tono: Tono } {
  const hay = (e: EstadoArchivo) => p.archivos.some((a) => a.estado === e);
  const id: Resumen =
    p.estado === "retirada"
      ? "retirado"
      : p.estado === "detenida"
        ? p.modo === "una-vez" && p.archivos.length && !["pendiente", "error", "diferencia", "falta"].some((e) => hay(e as EstadoArchivo))
          ? "una-vez"
          : "pausado"
        : hay("diferencia")
          ? "por-decidir"
          : hay("error")
            ? "error"
            : hay("falta")
              ? "falta"
              : !p.archivos.length || hay("pendiente")
                ? "pendiente"
                : p.archivos.every((a) => a.estado === "retirado")
                  ? "retirado"
                  : "al-dia";
  return { id, ...RESUMEN[id] };
}

/** What this project sends to others. What it receives is read in the activity ("Recibidos"). */
export const enviadasDesde = (publicaciones: PublicacionInfo[], projectId: string) => publicaciones.filter((p) => p.origenProyecto === projectId);

/** How often it's copied: "Cada semana", "Solo una vez". */
export const textoRitmo = (p: Pick<PublicacionInfo, "modo" | "frecuencia">) => (p.modo === "una-vez" ? "Solo una vez" : NOMBRE_FRECUENCIA[p.frecuencia]);

/**
 * The button of a publication, or null. Only what is kept up to date can be
 * paused: something copied only once has no updating to stop.
 */
export function botonDe(p: PublicacionInfo): { accion: "detener" | "reanudar"; texto: string } | null {
  if (p.estado === "retirada") return null;
  if (p.estado === "activa") return p.modo === "mantener" ? { accion: "detener", texto: "Dejar de actualizar" } : null;
  return { accion: "reanudar", texto: estadoDe(p).id === "una-vez" ? "Mantener al día" : "Reanudar" };
}

export type FiltroLista = "todos" | "al-dia" | "por-decidir" | "error" | "pausado" | "retirado" | "falta";

export const FILTROS_LISTA: { id: FiltroLista; texto: string }[] = [
  { id: "todos", texto: "Todos" },
  { id: "al-dia", texto: "Al día" },
  { id: "por-decidir", texto: "Por decidir" },
  { id: "error", texto: "Error" },
  { id: "pausado", texto: "Pausado" },
  { id: "retirado", texto: "Retirado en origen" },
  { id: "falta", texto: "Falta en destino" },
];

export interface FilaArchivo {
  publicacion: PublicacionInfo;
  archivo: ArchivoSeguido;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Whether `texto` contains what was typed, regardless of accents and capitals. */
export const contiene = (texto: string, buscado: string) => sinTildes(texto).includes(sinTildes(buscado.trim()));

const DE_ARCHIVO: Partial<Record<FiltroLista, EstadoArchivo>> = { "por-decidir": "diferencia", error: "error", retirado: "retirado", falta: "falta" };

/**
 * What the list shows: publications ("Todos", "Al día", "Pausado") or, for
 * what needs looking at file by file, the files themselves. Files of paused
 * publications don't count: nobody has to act on them.
 */
export function listar(publicaciones: PublicacionInfo[], filtro: FiltroLista, buscado: string): { publicaciones: PublicacionInfo[]; archivos: FilaArchivo[] | null } {
  const lugar = (p: PublicacionInfo) => [p.nombre, p.ruta, p.origenNombre, p.destinoNombre, p.destinoCarpetaRuta || p.carpetaDestinoRuta, p.proposito ? NOMBRE_PROPOSITO[p.proposito] : ""].join(" ");
  const estado = DE_ARCHIVO[filtro];
  if (estado) {
    const archivos = publicaciones
      .filter((p) => p.estado === "activa" || (p.estado === "retirada" && estado === "retirado"))
      .flatMap((publicacion) => publicacion.archivos.filter((a) => a.estado === estado).map((archivo) => ({ publicacion, archivo })))
      .filter((f) => contiene(`${lugar(f.publicacion)} ${f.archivo.subcarpeta} ${f.archivo.nombre}`, buscado));
    return { publicaciones: [], archivos };
  }
  return {
    publicaciones: publicaciones.filter((p) => {
      if (filtro === "al-dia" && estadoDe(p).id !== "al-dia") return false;
      if (filtro === "pausado" && estadoDe(p).id !== "pausado") return false;
      return contiene([lugar(p), ...p.archivos.map((a) => a.nombre)].join(" "), buscado);
    }),
    archivos: null,
  };
}

const plural = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

/** "1 archivo (CIRCUITOS TR2.rvt)", or for a folder "Planos: 2 carpetas - 14 archivos" (the published folder counts). */
export function contenido(p: PublicacionInfo): string {
  if (p.tipo === "archivo") return `1 archivo (${p.nombre})`;
  const vivos = p.archivos.filter((a) => a.estado !== "retirado");
  // "Detalles/Acero" is two folders, whether or not "Detalles" has files of its own.
  const carpetas = new Set(vivos.flatMap((a) => (a.subcarpeta ? a.subcarpeta.split("/").map((_, i, partes) => partes.slice(0, i + 1).join("/")) : [])));
  return `${p.nombre}: ${plural(carpetas.size + 1, "carpeta", "carpetas")} - ${plural(vivos.length, "archivo", "archivos")}`;
}

/** How many files of a publication are in each state: "12 al día · 1 por decidir"; "" when there are none yet. */
export function textoConteo(archivos: ArchivoSeguido[]): string {
  return (Object.keys(ESTADO_ARCHIVO) as EstadoArchivo[])
    .map((k) => ({ k, n: archivos.filter((a) => a.estado === k).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${x.n} ${ESTADO_ARCHIVO[x.k].texto.toLowerCase()}`)
    .join(" · ");
}

/** "Proyecto / Obra / Planos" -> "/Obra/Planos", as the folder reads inside its project. */
export function rutaCorta(ruta: string): string {
  return `/${ruta.split(" / ").slice(1).join("/")}`;
}

// ---------------------------------------------------------------- activity

export type GrupoActividad = "todos" | "enviados" | "recibidos" | "por-decidir";

export interface FiltroActividad {
  /** The project the extension is open in: what it sends and what it receives. */
  aqui: string;
  grupo?: GrupoActividad;
  accion?: AccionActividad | "";
  /** The other project of the row. */
  proyecto?: string;
  texto?: string;
  /** From `archivosPorDecidir`: the files still waiting. */
  esperan?: Set<string>;
}

const claveArchivo = (publicacionId: string | null, nombre: string) => `${publicacionId}|${nombre}`;

/** The files of the active publications that wait for a decision, as the activity names them. */
export function archivosPorDecidir(publicaciones: PublicacionInfo[]): Set<string> {
  return new Set(
    publicaciones
      .filter((p) => p.estado === "activa")
      .flatMap((p) => p.archivos.filter((a) => a.estado === "diferencia").map((a) => claveArchivo(p.id, a.subcarpeta ? `${a.subcarpeta}/${a.nombre}` : a.nombre)))
  );
}

export const otroProyecto = (e: EntradaActividad, aqui: string) => (e.origenProyecto === aqui ? { id: e.destinoProyecto, nombre: e.destinoNombre || e.destinoProyecto } : { id: e.origenProyecto, nombre: e.origenNombre || e.origenProyecto });

/** The rows that match (newest first, as they come); "por-decidir" keeps the latest row of each waiting file. */
export function filtrarActividad(entradas: EntradaActividad[], f: FiltroActividad): EntradaActividad[] {
  const vistos = new Set<string>();
  return entradas.filter((e) => {
    if (f.grupo === "enviados" && e.origenProyecto !== f.aqui) return false;
    if (f.grupo === "recibidos" && e.destinoProyecto !== f.aqui) return false;
    if (f.grupo === "por-decidir") {
      const clave = claveArchivo(e.publicacionId, e.nombre);
      if (e.accion !== "diferencia" || !f.esperan?.has(clave) || vistos.has(clave)) return false;
      vistos.add(clave);
    }
    if (f.accion && e.accion !== f.accion) return false;
    if (f.proyecto && otroProyecto(e, f.aqui).id !== f.proyecto) return false;
    return contiene([e.usuario, e.nombre, e.nota, e.origenNombre, e.destinoNombre, ACCION[e.accion]?.texto].filter(Boolean).join(" "), f.texto ?? "");
  });
}

/** "Ana Ruiz (ana@obra.co)" -> name and email; without an email, only the name. */
export function persona(usuario: string | null): { nombre: string; correo: string } {
  const m = /^(.*?)\s*\(([^()\s]+@[^()\s]+)\)$/.exec(usuario ?? "");
  return m ? { nombre: m[1] || m[2], correo: m[1] ? m[2] : "" } : { nombre: usuario ?? "", correo: "" };
}

/** "v3 → v1" from the origin and destination versions of an activity row or a file; "-" where there is none. */
export function versiones(origen: number | null, destino: number | null): string {
  if (origen === null && destino === null) return "";
  return `${origen === null ? "-" : `v${origen}`} → ${destino === null ? "-" : `v${destino}`}`;
}

/** A CSV cell: quoted when needed, and never read as a formula by Excel. */
function celda(v: string): string {
  const t = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[";\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** The rows on screen as a file Excel in Spanish opens as it is (";" and a UTF-8 mark). */
export function csvActividad(entradas: EntradaActividad[]): string {
  const filas = entradas.map((e) => {
    const u = persona(e.usuario);
    return [fechaHora(e.creado), u.nombre, u.correo, ACCION[e.accion]?.texto ?? e.accion, e.nombre, e.versionOrigen === null ? "" : `v${e.versionOrigen}`, e.versionDestino === null ? "" : `v${e.versionDestino}`, e.origenNombre || e.origenProyecto, e.destinoNombre || e.destinoProyecto, e.nota];
  });
  const titulos = ["Fecha", "Usuario", "Correo", "Qué pasó", "Documento", "Versión en el origen", "Versión en el destino", "Proyecto origen", "Proyecto destino", "Notas"];
  return `\uFEFF${[titulos, ...filas].map((f) => f.map(celda).join(";")).join("\r\n")}\r\n`;
}

/** "23-12-2026" in Colombian time, from a moment. */
export const dia = (momento: string | null) => (momento ? fechaHora(momento).slice(0, 10) : "");

// ---------------------------------------------------------------- the strip

/** What the last review left, as the strip at the top of every tab tells it. */
export interface Revision {
  /** "23-12-2026 21:30". */
  cuando: string;
  revisadas: number;
  copiados: number;
  /** Files that couldn't be copied, with the reason. */
  errores: string[];
  avisos: string[];
  /** Publications with a notice, and those without a user in both projects. */
  conAvisos: number;
  sinUsuario: number;
}

const cuenta = (n: number, uno: string, varios: string) => (n === 1 ? `1 ${uno}` : `${n} ${varios}`);

/**
 * The strip's sentence. "Todo al día" only when there is nothing at all to
 * tell: no decisions, missing copies, errors or notices.
 */
export function resumenRevision(r: Revision, vivos: { porDecidir: number; faltan: number }): { tono: "ok" | "aviso" | "error"; texto: string } {
  const problemas = [
    vivos.porDecidir ? cuenta(vivos.porDecidir, "archivo distinto espera decisión", "archivos distintos esperan decisión") : "",
    vivos.faltan ? cuenta(vivos.faltan, "archivo falta en el destino", "archivos faltan en el destino") : "",
    r.errores.length ? cuenta(r.errores.length, "archivo no se pudo copiar", "archivos no se pudieron copiar") : "",
  ].filter(Boolean);
  const avisos = [r.conAvisos ? cuenta(r.conAvisos, "publicación con avisos", "publicaciones con avisos") : "", r.sinUsuario ? cuenta(r.sinUsuario, "espera a alguien que esté en los dos proyectos", "esperan a alguien que esté en los dos proyectos") : ""].filter(Boolean);
  const bien = !problemas.length && !avisos.length && !r.avisos.length;
  const copiados = r.copiados ? cuenta(r.copiados, "versión copiada", "versiones copiadas") : "";
  const inicio = problemas.length ? problemas : bien ? [copiados || (r.revisadas ? "Todo al día" : "No hay publicaciones activas de este proyecto ni hacia él")] : copiados ? [copiados] : [];
  return { tono: r.errores.length ? "error" : bien ? "ok" : "aviso", texto: [...inicio, ...(problemas.length && copiados ? [copiados] : []), `Revisado el ${r.cuando}`, ...avisos].join(" · ") };
}
