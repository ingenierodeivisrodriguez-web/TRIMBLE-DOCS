import { clienteSupabase, eq, faltaTabla } from "../compras/supabase";
import { esEstado } from "../inspeccion-360/estados";
import type { ValidacionFoto } from "../inspeccion-360/seguimiento";
import { StoreError } from "../propiedades/store";

/**
 * Read-only access to what Inspección 360° validated, for Presupuesto's «Leer el avance de las fotos
 * 360°». Presupuesto never writes in the i360_* tables: this module can only send GET requests.
 */
export interface LecturaInspeccion360 {
  /** Every validated state of the project's elements. */
  validaciones(projectId: string): Promise<ValidacionFoto[]>;
  /**
   * The ready photos of the project that an inspector validated (bloque 17): id and when each was
   * taken (ISO). Only the states validated from these count in a cut (owner's rule, 14-12-2026).
   */
  fotosValidadas(projectId: string): Promise<{ id: string; tomadaEn: string }[]>;
}

export const SIN_VALIDACION_FOTOS =
  "Falta el paso «Validar foto» de Inspección 360° en Supabase: ejecute otra vez supabase/inspeccion-360.sql (bloque 17) en el SQL Editor.";

export const SIN_INSPECCION =
  "No se encontraron las tablas de Inspección 360° en Supabase (supabase/inspeccion-360.sql, bloques 1 a 4): instale Inspección 360° y valide estados de las fotos para leer su avance.";

export function supabaseInspeccion360(): LecturaInspeccion360 | null {
  const db = clienteSupabase((_status, body) => (/validada_en/.test(body) ? new StoreError(SIN_VALIDACION_FOTOS) : faltaTabla(body) ? new StoreError(SIN_INSPECCION) : null));
  if (!db) return null;
  // Only ever GET.
  return {
    async validaciones(projectId) {
      // Every column: works before and after bloque 14 (the % typed for En ejecución).
      const rows = await db.all<{ model_id: string; ifc_guid: string; estado: string; captura_id: string | null; validado_en: string; porcentaje?: number | null }>(
        `/i360_estados?project_id=${eq(projectId)}&select=*&order=validado_en,id`,
      );
      return rows
        .filter((r) => esEstado(r.estado))
        .map((r) => ({ modelId: r.model_id, guid: r.ifc_guid, estado: r.estado as ValidacionFoto["estado"], porcentaje: typeof r.porcentaje === "number" ? r.porcentaje : null, capturaId: r.captura_id, validadoEn: r.validado_en }));
    },
    async fotosValidadas(projectId) {
      const rows = await db.all<{ id: string; tomada_en: string }>(`/i360_capturas?project_id=${eq(projectId)}&estado=eq.lista&validada_en=not.is.null&select=id,tomada_en&order=id`);
      return rows.map((r) => ({ id: r.id, tomadaEn: r.tomada_en }));
    },
  };
}

/** Fixed data, for tests and for `next dev` without a database (`fotos`: the validated ones). */
export function memoriaInspeccion360(datos: Record<string, { validaciones?: ValidacionFoto[]; fotos?: { id: string; tomadaEn: string }[] }> = {}): LecturaInspeccion360 {
  return {
    validaciones: async (p) => structuredClone(datos[p]?.validaciones ?? []),
    fotosValidadas: async (p) => structuredClone(datos[p]?.fotos ?? []),
  };
}

let elegida: LecturaInspeccion360 | null | undefined;
let dev: LecturaInspeccion360 | undefined;

export function lecturaInspeccion360(): LecturaInspeccion360 {
  if (elegida === undefined) elegida = supabaseInspeccion360();
  if (elegida) return elegida;
  if (process.env.NODE_ENV === "production") throw new StoreError("La base de datos no está conectada (Supabase).");
  return (dev ??= memoriaInspeccion360());
}
