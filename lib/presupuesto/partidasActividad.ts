// Phase 4 of the IFCGUID re-engineering: the partidas of each activity come
// from its model elements. Activities of the same kind (the columns of every
// floor) are matched with partidas once; each partida is then split among
// those activities by the quantity of its elements in each one. A share that
// would change what the schedule already has is shown, never applied silently.
import type { Actividad, ElementoActividad, Item, Programacion } from "./types";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export interface TipoActividad {
  /** The activity name shared by its activities ("Columnas"). */
  nombre: string;
  actividadIds: string[];
  /** Its elements (unique IFCGUIDs). */
  guids: string[];
}

/** Activities with model elements grouped by name, in the order they first appear. */
export function tiposDeActividad(actividades: Pick<Actividad, "id" | "nombre">[], elementos: ElementoActividad[]): TipoActividad[] {
  const deActividad = new Map<string, string[]>();
  for (const e of elementos) deActividad.set(e.actividadId, [...(deActividad.get(e.actividadId) ?? []), e.ifcGuid]);
  const out = new Map<string, TipoActividad>();
  for (const a of actividades) {
    const guids = deActividad.get(a.id);
    if (!guids?.length) continue;
    const clave = a.nombre.trim().toLowerCase();
    const t = out.get(clave) ?? { nombre: a.nombre.trim(), actividadIds: [], guids: [] };
    t.actividadIds.push(a.id);
    t.guids.push(...guids);
    out.set(clave, t);
  }
  return [...out.values()].map((t) => ({ ...t, guids: [...new Set(t.guids)] }));
}

export interface EnlacePartida {
  itemId: string;
  ifcGuid: string;
  cantidad: number | null;
}

export interface ParteActividad {
  actividadId: string;
  partida: string;
  /** % from its elements (0 when it has none of the partida's elements). */
  pct: number;
  /** What the schedule has now (null: not assigned). */
  actual: number | null;
}

/**
 * Each activity with elements, and every partida that measures some of them
 * (or that it already has): the % of the partida its elements make up. A
 * partida whose elements have no quantity yet is split by count.
 */
export function partesDeActividades(
  actividades: Pick<Actividad, "id" | "asignaciones">[],
  elementosActividad: ElementoActividad[],
  enlaces: EnlacePartida[],
  porConteo: (itemId: string) => boolean = () => false
): ParteActividad[] {
  const deActividad = new Map<string, Set<string>>();
  for (const e of elementosActividad) deActividad.set(e.actividadId, (deActividad.get(e.actividadId) ?? new Set()).add(e.ifcGuid));
  const dePartida = new Map<string, Map<string, number | null>>();
  for (const e of enlaces) {
    const m = dePartida.get(e.itemId) ?? new Map<string, number | null>();
    m.set(e.ifcGuid, e.cantidad);
    dePartida.set(e.itemId, m);
  }
  const peso = (itemId: string, m: Map<string, number | null>) => {
    // By count when it is measured by count, or none of its elements has a quantity yet.
    const contar = porConteo(itemId) || [...m.values()].every((q) => !q);
    return (q: number | null) => (contar ? 1 : q ?? 0);
  };
  const out: ParteActividad[] = [];
  for (const a of actividades) {
    const guids = deActividad.get(a.id);
    if (!guids?.size) continue;
    const actual = new Map(a.asignaciones.map((x) => [x.partida, x.pct]));
    const partidas = new Set<string>(actual.keys());
    for (const [itemId, m] of dePartida) for (const g of guids) if (m.has(g)) partidas.add(itemId);
    for (const partida of partidas) {
      const m = dePartida.get(partida) ?? new Map<string, number | null>();
      const w = peso(partida, m);
      let total = 0;
      let propia = 0;
      for (const [g, q] of m) {
        total += w(q);
        if (guids.has(g)) propia += w(q);
      }
      out.push({ actividadId: a.id, partida, pct: total > 0 ? r4((propia / total) * 100) : 0, actual: actual.get(partida) ?? null });
    }
  }
  return out;
}

export type CambioParte = "nueva" | "cambia" | "igual" | "sobra";

/** What applying a share would do: add it, change the typed %, nothing, or flag a partida the activity has without elements. */
export function cambioDe(p: ParteActividad): CambioParte {
  if (p.actual === null) return p.pct > 0 ? "nueva" : "igual";
  if (p.pct === 0) return "sobra";
  return Math.abs(p.actual - p.pct) < 0.01 ? "igual" : "cambia";
}

export const claveParte = (p: Pick<ParteActividad, "actividadId" | "partida">) => `${p.actividadId}|${p.partida}`;

/**
 * The schedule with the shares applied: new ones always, changed ones only if
 * the person accepted them (`aceptadas`), the rest untouched. A partida the
 * activity has without any of its elements stays (the person removes it).
 */
export function aplicarPartes(prog: Programacion, partes: ParteActividad[], aceptadas: Set<string>): { prog: Programacion; nuevas: number; cambiadas: number } {
  let nuevas = 0;
  let cambiadas = 0;
  const porActividad = new Map<string, ParteActividad[]>();
  for (const p of partes) porActividad.set(p.actividadId, [...(porActividad.get(p.actividadId) ?? []), p]);
  const actividades = (prog.actividades ?? []).map((a) => {
    const lista = porActividad.get(a.id);
    if (!lista) return a;
    let asignaciones = a.asignaciones;
    for (const p of lista) {
      const c = cambioDe(p);
      if (c === "nueva") {
        asignaciones = [...asignaciones, { partida: p.partida, pct: p.pct }];
        nuevas++;
      } else if (c === "cambia" && aceptadas.has(claveParte(p))) {
        asignaciones = asignaciones.map((x) => (x.partida === p.partida ? { ...x, pct: p.pct } : x));
        cambiadas++;
      }
    }
    return asignaciones === a.asignaciones ? a : { ...a, asignaciones };
  });
  return { prog: { ...prog, actividades }, nuevas, cambiadas };
}

/**
 * The items of a subpresupuesto with new partidas at the end of a chapter
 * (its title and everything under it), one level below the title; with no
 * title, at the end of the subpresupuesto at the top level.
 */
export function insertarEnCapitulo(items: Item[], tituloId: string | null, nuevos: Item[]): Item[] {
  if (!tituloId) return [...items, ...nuevos.map((n) => ({ ...n, nivel: 0 }))];
  const i = items.findIndex((x) => x.id === tituloId && x.tipo === "titulo");
  if (i < 0) return [...items, ...nuevos.map((n) => ({ ...n, nivel: 0 }))];
  const nivel = items[i].nivel;
  let fin = i + 1;
  while (fin < items.length && items[fin].nivel > nivel) fin++;
  return [...items.slice(0, fin), ...nuevos.map((n) => ({ ...n, nivel: nivel + 1 })), ...items.slice(fin)];
}
