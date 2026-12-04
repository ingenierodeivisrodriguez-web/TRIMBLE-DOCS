/**
 * The color family ("tono") of each state, shared by every screen of Flujos
 * documentales (design phase 1, 04-12-2026): the chips and step circles take
 * their colors from here, so the same state always looks the same.
 */
import type { EstadoDocumento } from "./lista";
import type { EstadoArchivo } from "./types";

export type Tono = "revision" | "aprobacion" | "aprobado" | "rechazado" | "aviso" | "cerrado";

/** A flow's documents (the list's Estado column). */
export function tonoDocumento(estado: EstadoDocumento): Tono {
  switch (estado) {
    case "por-revisar":
      return "revision";
    case "por-aprobar":
      return "aprobacion";
    case "aprobado":
      return "aprobado";
    case "rechazado":
      return "rechazado";
    default:
      return "cerrado";
  }
}

/** One file of a flow. */
export function tonoArchivo(estado: EstadoArchivo): Tono {
  switch (estado) {
    case "pendiente":
      return "revision";
    case "nueva-version":
      return "aviso";
    case "aprobado":
      return "aprobado";
    case "rechazado":
      return "rechazado";
    default:
      return "cerrado";
  }
}

export type EstadoPaso = "completado" | "activo" | "pendiente" | "rechazado";

/**
 * How each step of a flow looks in the step circles: before the current one,
 * done; the current one, active (or rejected); after it, pending. When
 * everything is approved every step is done.
 */
export function estadoPasos(total: number, actual: number, situacion: "en-curso" | "rechazado" | "aprobado"): EstadoPaso[] {
  return Array.from({ length: total }, (_, i) => {
    if (situacion === "aprobado" || i < actual) return "completado";
    if (i > actual) return "pendiente";
    return situacion === "rechazado" ? "rechazado" : "activo";
  });
}
