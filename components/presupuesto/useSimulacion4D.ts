"use client";

import { useMemo } from "react";
import { actividadesDe4D, actividadesEnCurso, estadosEn, fechasDeElementos, type Estado4D, type FilaActividad4D } from "../../lib/presupuesto/simulacion4d";
import type { ModeloLeido, Simulacion4D } from "./VisorBim";

const SIN_CUENTA: Record<Estado4D, number> = { hecho: 0, curso: 0, pendiente: 0 };

/**
 * What the viewer shows on the player's day: each model element's state from
 * its activity's dates. `simulacion` is null while no element belongs to an
 * activity (the time line still runs over the Gantt) or without a day.
 */
export function useSimulacion4D({
  leido,
  filas,
  nombrePaquete,
  fecha,
  pendiente,
  propios,
}: {
  leido: ModeloLeido | null;
  filas: FilaActividad4D[];
  nombrePaquete: (id: string) => string | undefined;
  fecha: string;
  pendiente: Simulacion4D["pendiente"];
  /** Activities each element is linked to by IFCGUID (saved and not saved yet). */
  propios?: ReadonlyMap<string, readonly string[]>;
}) {
  const actividades = useMemo(() => actividadesDe4D(filas, nombrePaquete), [filas, nombrePaquete]);
  const fechas = useMemo(
    () => (leido ? fechasDeElementos(leido.elementos, leido.nivelDe, leido.partidasDe, actividades, propios) : new Map<string, { inicio: string; fin: string; actividades: string[] }>()),
    [leido, actividades, propios]
  );
  const { estados, cuenta } = useMemo(() => (fecha && fechas.size ? estadosEn(fecha, fechas) : { estados: new Map<string, Estado4D>(), cuenta: SIN_CUENTA }), [fecha, fechas]);
  const simulacion = useMemo<Simulacion4D | null>(() => (fecha && fechas.size ? { estados, pendiente } : null), [estados, pendiente, fecha, fechas.size]);
  const enCurso = useMemo(() => actividadesEnCurso(fecha, actividades, fechas), [fecha, actividades, fechas]);
  return { simulacion, cuenta, enCurso, vinculados: fechas.size };
}
