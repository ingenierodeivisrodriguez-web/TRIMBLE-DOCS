// Dragging Gantt bars (Programación redesign, phase 4): moving a bar sets its "don't start before"
// date and stretching its right edge sets its duration, both on working days of the calendar.
// Nothing moves silently: a start the predecessors don't allow is refused with the reason.
import type { SubpresupuestoCalculado } from "./calc";
import { fechaCorta, sumarDias } from "./calendario";
import { conTareas, programar, tareasDe } from "./programacion";
import type { PresupuestoDoc, Programacion } from "./types";

/** At most a year ahead looking for a working day. */
const MAX_DIAS_BUSQUEDA = 370;
const r2 = (x: number) => Math.round(x * 100) / 100;

export type ResultadoArrastre = { ok: true; prog: Programacion; texto: string } | { ok: false; aviso: string };

/** The schedule with the task's own settings changed (or removed when nothing is left). */
function conTarea(prog: Programacion, id: string, cambio: (t: Record<string, unknown>) => void): Programacion {
  const tareas = { ...tareasDe(prog) };
  const t: Record<string, unknown> = { ...(tareas[id] ?? {}) };
  cambio(t);
  if (Object.keys(t).length) tareas[id] = t;
  else delete tareas[id];
  return conTareas(prog, tareas);
}

/**
 * Moves a task to start on `fecha` (a holiday or rest day goes to the next working day). Starting on
 * the date its predecessors give, the fixed date is removed; later, it becomes its "don't start before";
 * earlier than its predecessors allow, nothing changes and the reason comes back.
 */
export function moverInicio(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion, id: string, fecha: string): ResultadoArrastre {
  const libre = conTarea(prog, id, (t) => delete t.inicio);
  const res = programar(doc, calculados, libre);
  const f = res.porId.get(id);
  if (!f || f.tipo !== "partida") return { ok: false, aviso: "Esa barra no es una actividad: solo se mueven las actividades." };
  let dia = fecha;
  for (let i = 0; i < MAX_DIAS_BUSQUEDA && res.cal.horasDel(dia) <= 0; i++) dia = sumarDias(dia, 1);
  const actual = programar(doc, calculados, prog).porId.get(id);
  if (dia < f.inicio) {
    const nombres = f.predecesoras.map((p) => res.porId.get(p.id)).filter((p) => !!p).map((p) => `${p!.fila} ${p!.descripcion}`);
    return {
      ok: false,
      aviso: nombres.length
        ? `«${f.descripcion}» no puede empezar el ${fechaCorta(dia)}: sus predecesoras (${nombres.join("; ")}) la dejan empezar desde el ${fechaCorta(f.inicio)}. Si de verdad puede empezar antes, cambie o quite la predecesora.`
        : `«${f.descripcion}» no puede empezar el ${fechaCorta(dia)}: la programación empieza el ${fechaCorta(prog.inicio)}.`,
    };
  }
  const nuevo = dia === f.inicio ? libre : conTarea(prog, id, (t) => (t.inicio = dia));
  return { ok: true, prog: nuevo, texto: `«${f.descripcion}» empieza el ${fechaCorta(dia)}${actual ? ` (antes ${fechaCorta(actual.inicio)})` : ""}.` };
}

/**
 * Stretches a task to end on `fin` (a rest day goes back to the last working day): its duration becomes
 * the working days from its start to the end of that day, at least half a day.
 */
export function estirarFin(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>, prog: Programacion, id: string, fin: string): ResultadoArrastre {
  const res = programar(doc, calculados, prog);
  const f = res.porId.get(id);
  if (!f || f.tipo !== "partida") return { ok: false, aviso: "Esa barra no es una actividad: solo se estiran las actividades." };
  let dia = fin;
  for (let i = 0; i < MAX_DIAS_BUSQUEDA && res.cal.horasDel(dia) <= 0 && dia > f.inicio; i++) dia = sumarDias(dia, -1);
  if (dia < f.inicio) return { ok: false, aviso: `«${f.descripcion}» no puede terminar antes de empezar (${fechaCorta(f.inicio)}).` };
  const jornada = prog.calendario.jornada || 8;
  const dias = Math.max(r2((res.cal.horaDe(sumarDias(dia, 1)) - f.es) / jornada), 0.5);
  if (Math.abs(dias - f.duracion) < 0.005) return { ok: false, aviso: "" };
  return { ok: true, prog: conTarea(prog, id, (t) => (t.duracion = dias)), texto: `«${f.descripcion}»: ${dias} días hábiles (antes ${f.duracion}), termina el ${fechaCorta(dia)}.` };
}
