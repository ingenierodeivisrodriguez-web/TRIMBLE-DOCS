// Schedule save conflict (Programación redesign, phase 8): when someone else
// saved the schedule while this person was editing, compare the version both
// started from (base), the one stored now (suya) and the one on screen (mia),
// task by task (duration, crews, "don't start before", predecessors and, for
// the EDT's own activities, name, package and assigned partidas), so the person
// sees what the other one changed before deciding. Same shape as the budget's
// conflict, so the same banner shows it.
import type { CampoConflicto, Conflicto, PartidaConflicto } from "./conflicto";
import { tareasDe } from "./programacion";
import type { Actividad, Dependencia, Programacion, TareaProgramada } from "./types";

const NADA = "—";
/** YYYY-MM-DD → DD-MM-AAAA (a calendar day, no time zone). */
const fecha = (iso: string) => iso.split("-").reverse().join("-");

function textoDeps(deps: Dependencia[] | undefined, etiqueta: (id: string) => string): string {
  if (!deps?.length) return NADA;
  return deps.map((d) => `${etiqueta(d.id)} ${d.tipo}${d.desfase > 0 ? `+${d.desfase}` : d.desfase < 0 ? d.desfase : ""}`).join("; ");
}

function campos(t: TareaProgramada | undefined, a: Actividad | undefined, prog: Programacion, etiqueta: (id: string) => string): Record<string, string> {
  const out: Record<string, string> = {};
  if (prog.actividades) {
    out["Nombre"] = a?.nombre ?? NADA;
    out["Paquete"] = a ? (prog.edt?.find((n) => n.id === a.nodo)?.nombre ?? NADA) : NADA;
    out["Partidas asignadas"] = a ? String(a.asignaciones.length) : NADA;
  }
  out["Duración (días)"] = t?.duracion !== undefined ? String(t.duracion) : "estimada";
  out["Cuadrillas"] = String(t?.cuadrillas ?? 1);
  out["No comenzar antes de"] = t?.inicio ? fecha(t.inicio) : NADA;
  out["Predecesoras"] = textoDeps(t?.predecesoras, etiqueta);
  return out;
}

/**
 * `etiqueta(id)`: how a task is named in the predecessors ("1.2"); `nombre(id)`:
 * its full name on screen ("1.2 MAMPOSTERÍA PISO 01"), null when it isn't there.
 */
export function compararProgramacion(
  base: Programacion,
  mia: Programacion,
  suya: Programacion,
  nombre: (id: string) => string | null,
  etiqueta: (id: string) => string = (id) => nombre(id)?.split(" ")[0] ?? "?"
): Conflicto {
  const tb = tareasDe(base);
  const tm = tareasDe(mia);
  const ts = tareasDe(suya);
  const actsDe = (p: Programacion) => new Map((p.actividades ?? []).map((a) => [a.id, a]));
  const ab = actsDe(base);
  const am = actsDe(mia);
  const as = actsDe(suya);
  const porActividades = !!(base.actividades || suya.actividades);
  // In the order they had, then the other person's new ones.
  const ids = new Set([...ab.keys(), ...as.keys(), ...Object.keys(tb), ...Object.keys(ts), ...Object.keys(tm)]);
  const nombreDe = (id: string) => nombre(id) ?? as.get(id)?.nombre ?? ab.get(id)?.nombre ?? id;

  const tareas: PartidaConflicto[] = [];
  let choques = 0;
  for (const id of ids) {
    const existe = (p: Programacion, acts: Map<string, Actividad>) => (porActividades ? acts.has(id) : true) && !!p;
    const enBase = existe(base, ab);
    const enSuya = existe(suya, as);
    const enMia = existe(mia, am);
    if (!enBase && !enSuya) continue;
    const cb = enBase ? campos(tb[id], ab.get(id), base, etiqueta) : null;
    const cs = enSuya ? campos(ts[id], as.get(id), suya, etiqueta) : null;
    const cm = enMia ? campos(tm[id], am.get(id), mia, etiqueta) : null;
    const tipo: PartidaConflicto["tipo"] = !cb ? "creada" : !cs ? "eliminada" : "cambiada";
    const lista: CampoConflicto[] = [];
    if (cs) {
      for (const [campo, suyo] of Object.entries(cs)) {
        const antes = cb?.[campo] ?? NADA;
        const mio = cm?.[campo] ?? NADA;
        if (suyo === antes) continue;
        lista.push({ campo, base: antes, suya: suyo, mia: mio, choque: !!cb && mio !== antes && mio !== suyo });
      }
    }
    if (tipo === "cambiada" && !lista.length) continue;
    // Deleted by the other person: it clashes when this person had changed it (or deleted it too: no clash).
    const cambiadaPorMi = !!cb && !!cm && Object.keys(cb).some((k) => cb[k] !== cm[k]);
    const choque = tipo === "eliminada" ? cambiadaPorMi : lista.some((c) => c.choque);
    if (choque) choques++;
    tareas.push({ itemId: id, nombre: nombreDe(id), subpresupuesto: "", tipo, campos: lista, choque });
  }

  const otros: string[] = [];
  if (base.inicio !== suya.inicio) otros.push(`Inicio del proyecto: ${fecha(base.inicio)} → ${fecha(suya.inicio)}`);
  if (base.finObjetivo !== suya.finObjetivo) otros.push(`Fecha fin objetivo: ${base.finObjetivo ? fecha(base.finObjetivo) : NADA} → ${suya.finObjetivo ? fecha(suya.finObjetivo) : NADA}`);
  if (JSON.stringify(base.calendario) !== JSON.stringify(suya.calendario)) otros.push("El calendario laboral (horas por día, festivos o días especiales)");
  if (base.redondeo !== suya.redondeo) otros.push("El redondeo de las duraciones estimadas");
  if (JSON.stringify(base.edt ?? null) !== JSON.stringify(suya.edt ?? null)) otros.push("La estructura de la EDT (paquetes de trabajo)");
  return { partidas: tareas, precios: [], otros, choques };
}
