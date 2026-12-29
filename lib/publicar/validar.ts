/** What the browser sends about how something is published. */
import { isValidIsoDate } from "../propiedades/values";
import { PublicarError } from "./errores";
import { FRECUENCIAS } from "./periodo";
import type { Frecuencia, Modo, Proposito } from "./types";

const PROPOSITOS: Proposito[] = ["informacion", "coordinacion", "construccion"];

export function leerProposito(v: unknown): Proposito | null {
  if (v === undefined || v === null || v === "") return null;
  if (!PROPOSITOS.includes(v as Proposito)) throw new PublicarError("«Para qué sirve» no es válido.");
  return v as Proposito;
}

export function leerFrecuencia(v: unknown): Frecuencia {
  if (v === undefined || v === null || v === "") return "manual";
  if (!FRECUENCIAS.includes(v as Frecuencia)) throw new PublicarError("La frecuencia no es válida.");
  return v as Frecuencia;
}

export function leerModo(v: unknown): Modo {
  if (v === undefined || v === null || v === "" || v === "mantener") return "mantener";
  if (v !== "una-vez") throw new PublicarError("Elige «Mantener al día» o «Copiar solo una vez».");
  return v;
}

/** The next review of a periodic publication ("AAAA-MM-DD", today or later); null when it isn't periodic. */
export function leerProximaRevision(v: unknown, frecuencia: Frecuencia, hoy: string): string | null {
  if (frecuencia === "manual") return null;
  if (typeof v !== "string" || !isValidIsoDate(v)) throw new PublicarError("Escribe la fecha de la próxima actualización como DD-MM-AAAA.");
  if (v < hoy) throw new PublicarError("La próxima actualización debe ser hoy o un día después.");
  return v;
}
