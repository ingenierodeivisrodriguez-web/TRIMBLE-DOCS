import { clienteSupabase, eq, faltaTabla } from "../compras/supabase";
import { esEstado } from "../inspeccion-360/estados";
import type { ValidacionFoto } from "../inspeccion-360/seguimiento";
import type { Captura360, Punto360 } from "../presupuesto/visorActividad";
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
  /** The active 360° points with where they are and the elements each one sees (Programación's 3D panel). */
  puntos(projectId: string): Promise<Punto360[]>;
  /** The ready photos of some points, newest first, with their thumbnail (Programación's «Capturas 360°»). */
  capturas(projectId: string, puntoIds: string[], limite: number): Promise<Captura360[]>;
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
    async puntos(projectId) {
      const [ps, els] = await Promise.all([
        db.all<{ id: string; codigo: string; model_id: string; x: number | string; y: number | string; z: number | string }>(
          `/i360_puntos?project_id=${eq(projectId)}&estado=eq.activo&select=id,codigo,model_id,x,y,z&order=codigo`,
        ),
        db.all<{ punto_id: string; ifc_guid: string }>(`/i360_punto_elementos?project_id=${eq(projectId)}&quitado_en=is.null&select=punto_id,ifc_guid&order=id`),
      ]);
      const ven = new Map<string, string[]>();
      for (const e of els) ven.set(e.punto_id, [...(ven.get(e.punto_id) ?? []), e.ifc_guid]);
      return ps.map((p) => ({ id: p.id, codigo: p.codigo, modelId: p.model_id, x: Number(p.x), y: Number(p.y), z: Number(p.z), guids: ven.get(p.id) ?? [] }));
    },
    async capturas(projectId, puntoIds, limite) {
      if (!puntoIds.length) return [];
      const cs = await db.all<{ id: string; punto_id: string; tomada_en: string; inspector_nombre: string; validada_en: string | null; validada_por_nombre: string | null }>(
        `/i360_capturas?project_id=${eq(projectId)}&punto_id=in.(${puntoIds.join(",")})&estado=eq.lista&select=id,punto_id,tomada_en,inspector_nombre,validada_en,validada_por_nombre&order=tomada_en.desc,id&limit=${limite}`,
      );
      const mini = new Map<string, string>();
      for (let i = 0; i < cs.length; i += 50) {
        const ids = cs.slice(i, i + 50).map((c) => c.id);
        const fs = await db.all<{ captura_id: string; miniatura: string }>(`/i360_fotos?project_id=${eq(projectId)}&captura_id=in.(${ids.join(",")})&tipo=eq.360&select=captura_id,miniatura&order=id`);
        for (const f of fs) if (f.miniatura && !mini.has(f.captura_id)) mini.set(f.captura_id, f.miniatura);
      }
      return cs.map((c) => ({
        id: c.id,
        puntoId: c.punto_id,
        tomadaEn: c.tomada_en,
        inspector: c.inspector_nombre ?? "",
        validadaEn: c.validada_en,
        validadaPor: c.validada_por_nombre ?? "",
        miniatura: mini.get(c.id) ?? "",
      }));
    },
  };
}

/** Fixed data, for tests and for `next dev` without a database (`fotos`: the validated ones). */
export function memoriaInspeccion360(
  datos: Record<string, { validaciones?: ValidacionFoto[]; fotos?: { id: string; tomadaEn: string }[]; puntos?: Punto360[]; capturas?: Captura360[] }> = {},
): LecturaInspeccion360 {
  return {
    validaciones: async (p) => structuredClone(datos[p]?.validaciones ?? []),
    fotosValidadas: async (p) => structuredClone(datos[p]?.fotos ?? []),
    puntos: async (p) => structuredClone(datos[p]?.puntos ?? []),
    capturas: async (p, ids, limite) =>
      structuredClone((datos[p]?.capturas ?? []).filter((c) => ids.includes(c.puntoId)).sort((a, b) => (a.tomadaEn < b.tomadaEn ? 1 : -1)).slice(0, limite)),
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
