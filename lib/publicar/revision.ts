/**
 * What a review does with one followed file, from what the origin and the
 * destination have now. Pure: the service reads Trimble and carries it out.
 */
import type { ArchivoSeguido } from "./types";

export type Decision =
  /** Up to date, or settled by a person: nothing to do. */
  | "nada"
  /** To copy (the copy itself checks the destination again). */
  | "copiar"
  /** The copy isn't in the destination any more: a person decides whether to copy it again. */
  | "falta"
  /** Still missing since an earlier review. */
  | "sigue-falta"
  /** Different in the destination, exactly as already recorded: waits for a person. */
  | "espera"
  /** The destination has another version than the one known: read both contents. */
  | "comparar"
  /** A person kept the destination's version, and the origin has a newer one: ask again. */
  | "preguntar-otra-vez"
  /** Our copy is back where it was. */
  | "volvio";

type Seguido = Pick<ArchivoSeguido, "estado" | "origenVersionId" | "destinoFileId" | "destinoVersionId" | "diferenciaVersionId">;

/** `enDestino`: the file in its destination folder now (null: it isn't there). */
export function decidirRevision(s: Seguido, origenVersionId: string | null, enDestino: { versionId: string | null } | null): Decision {
  const cambioOrigen = s.origenVersionId !== origenVersionId;
  if (!enDestino) {
    if (s.estado === "falta") return "sigue-falta";
    // Copied before (or kept by a person) and gone: never copied again on its own.
    if (s.destinoFileId || s.estado === "conservado") return "falta";
    return "copiar";
  }
  const esLaNuestra = !!s.destinoVersionId && enDestino.versionId === s.destinoVersionId;
  switch (s.estado) {
    case "conservado":
      return cambioOrigen ? "preguntar-otra-vez" : "nada";
    case "falta":
      return esLaNuestra ? (cambioOrigen ? "copiar" : "volvio") : "comparar";
    case "diferencia":
      if (esLaNuestra) return cambioOrigen ? "copiar" : "volvio";
      return enDestino.versionId && enDestino.versionId === s.diferenciaVersionId ? "espera" : "comparar";
    case "al-dia":
      if (cambioOrigen) return "copiar";
      return esLaNuestra ? "nada" : "comparar";
    default:
      return "copiar";
  }
}
