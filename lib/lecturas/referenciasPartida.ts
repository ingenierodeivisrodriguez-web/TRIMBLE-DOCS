import { clienteSupabase, eq, faltaTabla } from "../compras/supabase";
import { StoreError } from "../propiedades/store";

/**
 * Read-only: which budget partidas another extension keeps by their id, so Presupuesto's «Unir
 * partidas repetidas» never removes one of those rows (it can stay, as the row the others join).
 * Compras keeps it in its requisition lines; Control de Obra in its measurements (an annulled one
 * no longer counts). Presupuesto never writes those tables: this module can only send GET requests.
 */
export interface UsoPartida {
  /** Requisition lines in Compras that point to the partida. */
  compras: number;
  /** Control de Obra measurements of the partida that are not annulled. */
  obra: number;
}

export interface LecturaReferenciasPartida {
  /** Only the partidas that are used somewhere appear. */
  usos(projectId: string, itemIds: string[]): Promise<Record<string, UsoPartida>>;
}

/** Ids per request: they go in the address. */
const LOTE = 100;

/** That extension's tables aren't there: it isn't installed, so nothing of it uses the partida. */
class SinTabla extends Error {}

export function supabaseReferenciasPartida(): LecturaReferenciasPartida | null {
  const db = clienteSupabase((_status, body) => (faltaTabla(body) ? new SinTabla() : null));
  if (!db) return null;
  const leer = async <T>(path: string): Promise<T[]> => {
    try {
      return await db.all<T>(path);
    } catch (err) {
      if (err instanceof SinTabla) return [];
      throw err;
    }
  };
  // Only ever GET.
  return {
    async usos(projectId, itemIds) {
      const out: Record<string, UsoPartida> = {};
      const sumar = (id: string, campo: keyof UsoPartida) => {
        out[id] ??= { compras: 0, obra: 0 };
        out[id][campo]++;
      };
      const ids = [...new Set(itemIds)];
      for (let i = 0; i < ids.length; i += LOTE) {
        const lista = ids.slice(i, i + LOTE).map((id) => `"${id}"`).join(",");
        const [lineas, mediciones] = await Promise.all([
          leer<{ partida_item_id: string }>(`/compras_requisicion_lineas?project_id=${eq(projectId)}&partida_item_id=in.(${encodeURIComponent(lista)})&select=partida_item_id`),
          leer<{ partida_id: string }>(`/obra_mediciones?project_id=${eq(projectId)}&partida_id=in.(${encodeURIComponent(lista)})&estado=neq.anulada&select=partida_id`),
        ]);
        for (const l of lineas) sumar(l.partida_item_id, "compras");
        for (const m of mediciones) sumar(m.partida_id, "obra");
      }
      return out;
    },
  };
}

/** Fixed data, for tests and for `next dev` without a database. */
export function memoriaReferenciasPartida(datos: Record<string, Record<string, UsoPartida>> = {}): LecturaReferenciasPartida {
  return {
    usos: async (projectId, itemIds) => Object.fromEntries(itemIds.filter((id) => datos[projectId]?.[id]).map((id) => [id, { ...datos[projectId][id] }])),
  };
}

let elegida: LecturaReferenciasPartida | null | undefined;
let dev: LecturaReferenciasPartida | undefined;

export function lecturaReferenciasPartida(): LecturaReferenciasPartida {
  if (elegida === undefined) elegida = supabaseReferenciasPartida();
  if (elegida) return elegida;
  if (process.env.NODE_ENV === "production") throw new StoreError("La base de datos no está conectada (Supabase).");
  return (dev ??= memoriaReferenciasPartida());
}
