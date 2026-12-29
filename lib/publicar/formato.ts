/** How publications, files and activity read on screen. */
import type { AccionActividad, ArchivoSeguido, EntradaActividad, EstadoArchivo, EstadoPublicacion } from "./types";

export const ACCION: Record<AccionActividad, string> = {
  recepcion: "Carpeta de recepción",
  "recepcion-desactivada": "Recepción desactivada",
  publicar: "Publicado",
  copiar: "Primera copia",
  actualizar: "Versión nueva copiada",
  diferencia: "Distinto en el destino",
  reemplazar: "Reemplazado en el destino",
  conservar: "Conservado en el destino",
  falta: "Falta en el destino",
  recopiar: "Copiado otra vez",
  retirado: "Retirado en el origen",
  detener: "Publicación detenida",
  reanudar: "Publicación reanudada",
  error: "Error al copiar",
};

export const ESTADO_ARCHIVO: Record<EstadoArchivo, { texto: string; color: string; fondo: string }> = {
  pendiente: { texto: "Pendiente", color: "#5b6573", fondo: "#eef1f5" },
  "al-dia": { texto: "Al día", color: "#2e6b22", fondo: "#e6f2e1" },
  diferencia: { texto: "Distinto en el destino", color: "#8a5a00", fondo: "#fdf1d6" },
  conservado: { texto: "Conservado en el destino", color: "#5b6573", fondo: "#eef1f5" },
  falta: { texto: "Falta en el destino", color: "#8a5a00", fondo: "#fdf1d6" },
  retirado: { texto: "Retirado en el origen", color: "#5b6573", fondo: "#eef1f5" },
  error: { texto: "Error", color: "#b3261e", fondo: "#fbe5e3" },
};

export const ESTADO_PUBLICACION: Record<EstadoPublicacion, { texto: string; color: string; fondo: string }> = {
  activa: { texto: "Se actualiza", color: "#2e6b22", fondo: "#e6f2e1" },
  detenida: { texto: "Detenida", color: "#5b6573", fondo: "#eef1f5" },
  retirada: { texto: "Retirada del origen", color: "#5b6573", fondo: "#eef1f5" },
};

/** How many files of a publication are in each state. */
export function conteo(archivos: ArchivoSeguido[]): Record<EstadoArchivo, number> {
  const c: Record<EstadoArchivo, number> = { pendiente: 0, "al-dia": 0, diferencia: 0, conservado: 0, falta: 0, retirado: 0, error: 0 };
  for (const a of archivos) c[a.estado]++;
  return c;
}

/** "12 al día · 1 distinto en el destino"; "" when there are no files yet. */
export function textoConteo(archivos: ArchivoSeguido[]): string {
  const c = conteo(archivos);
  return (Object.keys(c) as EstadoArchivo[])
    .filter((k) => c[k] > 0)
    .map((k) => `${c[k]} ${ESTADO_ARCHIVO[k].texto.toLowerCase()}`)
    .join(" · ");
}

/** "https://web.connect.trimble.com/projects/AbC123/data" or "AbC123" -> "AbC123"; null when it isn't one. */
export function proyectoDeEnlace(texto: string): string | null {
  const t = texto.trim();
  const m = /projects\/([A-Za-z0-9_-]{4,64})/.exec(t);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{4,64}$/.test(t) ? t : null;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** The activity of one kind and/or containing a text (in the user, document, projects or note). */
export function filtrarActividad(entradas: EntradaActividad[], filtro: { accion?: AccionActividad | ""; texto?: string }): EntradaActividad[] {
  const buscado = sinTildes(filtro.texto?.trim() ?? "");
  return entradas.filter((e) => {
    if (filtro.accion && e.accion !== filtro.accion) return false;
    if (!buscado) return true;
    return sinTildes([e.usuario, e.nombre, e.nota, e.origenNombre, e.destinoNombre, ACCION[e.accion]].filter(Boolean).join(" ")).includes(buscado);
  });
}

/** "v3 → v1" from the origin and destination versions of an activity row or a file. */
export function versiones(origen: number | null, destino: number | null): string {
  if (origen === null && destino === null) return "";
  return `v${origen ?? "?"} → v${destino ?? "?"}`;
}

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
  const avisos = [r.conAvisos ? cuenta(r.conAvisos, "publicación con avisos", "publicaciones con avisos") : "", r.sinUsuario ? `${r.sinUsuario} sin usuario en ambos proyectos` : ""].filter(Boolean);
  const bien = !problemas.length && !avisos.length && !r.avisos.length;
  const copiados = r.copiados ? cuenta(r.copiados, "versión copiada", "versiones copiadas") : "";
  const inicio = problemas.length ? problemas : bien ? [copiados || (r.revisadas ? "Todo al día" : "No hay publicaciones activas de este proyecto ni hacia él")] : copiados ? [copiados] : [];
  return { tono: r.errores.length ? "error" : bien ? "ok" : "aviso", texto: [...inicio, ...(problemas.length && copiados ? [copiados] : []), `Revisado el ${r.cuando}`, ...avisos].join(" · ") };
}
