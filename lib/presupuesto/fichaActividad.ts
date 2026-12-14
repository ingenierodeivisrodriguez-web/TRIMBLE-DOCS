import { cambioDe, type CambioParte, type ParteActividad } from "./partidasActividad";
import { redondearDuracion, type AsignacionFila } from "./programacion";
import type { Actividad, RedondeoDuracion } from "./types";

/** A partida of the activity sheet. */
export interface RenglonFicha {
  partida: string;
  unidad: string;
  /** Its part of the partida's metrado (the activity's quantity). */
  cantidad: number;
  /** % of the partida it has now. */
  pct: number;
  /** % its model elements give (null: the activity has no elements, the % is typed). */
  parte: number | null;
  /** What applying the elements' % would do (null without elements). */
  cambio: CambioParte | null;
  rendimiento: number;
  /** Working days this part takes with the activity's crews (null: no quantity or rendimiento). */
  dias: number | null;
}

export interface FichaActividad {
  renglones: RenglonFicha[];
  /** Partidas its elements belong to that the activity does not have yet. */
  faltan: ParteActividad[];
  /** The slowest partida: it sets the activity's duration (null if none can be estimated). */
  manda: { partida: string; dias: number } | null;
}

/**
 * The activity sheet: each partida with its quantity, the % its elements give,
 * and the days it takes (quantity ÷ (rendimiento × cuadrillas), in days of the
 * calendar's jornada). The partidas are done at the same time by their own
 * crews, so the slowest one sets the duration.
 */
export function fichaActividad(
  asignaciones: AsignacionFila[],
  partes: ParteActividad[],
  conElementos: boolean,
  cuadrillas: number,
  jornadaCalendario: number,
  redondeo: RedondeoDuracion
): FichaActividad {
  const parteDe = new Map(partes.map((p) => [p.partida, p]));
  let manda: { partida: string; bruto: number } | null = null;
  const renglones = asignaciones.map((a): RenglonFicha => {
    const p = parteDe.get(a.partida);
    let dias: number | null = null;
    if (a.cantidad > 0 && a.item.rendimiento > 0 && cuadrillas > 0 && jornadaCalendario > 0) {
      const jornada = a.item.jornada > 0 ? a.item.jornada : jornadaCalendario;
      const bruto = (a.cantidad / (a.item.rendimiento * cuadrillas)) * (jornada / jornadaCalendario);
      dias = redondearDuracion(bruto, redondeo);
      if (!manda || bruto > manda.bruto) manda = { partida: a.partida, bruto };
    }
    return {
      partida: a.partida,
      unidad: a.item.unidad,
      cantidad: a.cantidad,
      pct: a.pct,
      parte: conElementos ? p?.pct ?? 0 : null,
      cambio: conElementos ? cambioDe(p ?? { actividadId: "", partida: a.partida, pct: 0, actual: a.pct }) : null,
      rendimiento: a.item.rendimiento,
      dias,
    };
  });
  const tiene = new Set(asignaciones.map((a) => a.partida));
  const faltan = conElementos ? partes.filter((p) => !tiene.has(p.partida) && p.pct > 0) : [];
  const m = manda as { partida: string; bruto: number } | null;
  return { renglones, faltan, manda: m ? { partida: m.partida, dias: redondearDuracion(m.bruto, redondeo) } : null };
}

/**
 * The activities that splitting these partidas by place would replace (all
 * their partidas are split, so they go away with their id).
 */
export function actividadesQueSeReemplazan(actividades: Pick<Actividad, "id" | "asignaciones">[], partidas: Iterable<string>): string[] {
  const set = new Set(partidas);
  return actividades.filter((a) => a.asignaciones.length > 0 && a.asignaciones.every((x) => set.has(x.partida))).map((a) => a.id);
}

/** The IFCGUIDs of an activity after adding and removing some (removing wins). */
export function cambiarElementos(actuales: string[], anadir: string[], quitar: string[]): { anadidos: string[]; quitados: string[] } {
  const tiene = new Set(actuales);
  const fuera = new Set(quitar);
  return {
    anadidos: [...new Set(anadir)].filter((g) => !tiene.has(g) && !fuera.has(g)),
    quitados: [...fuera].filter((g) => tiene.has(g)),
  };
}
