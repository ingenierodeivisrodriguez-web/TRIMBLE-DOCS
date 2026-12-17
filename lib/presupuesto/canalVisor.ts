// Two-way selection between the memoria de cantidades (in the budget table)
// and the 3D viewer of the side panel. The table asks for elements; the viewer
// reports what the person picked in it. A selection the table caused comes back
// from the viewer as an event: it is recognised and dropped, so nothing loops.
// The viewer also hands over each element's state against the loaded version.
import type { EstadoElemento } from "./miniVisor";

export type OrigenSeleccion = "tabla" | "visor";

export interface SeleccionVisor {
  itemId: string;
  guids: string[];
  origen: OrigenSeleccion;
}

/** What the panel's viewer offers while it shows a partida with its elements located. */
export interface ControlVisor {
  itemId: string;
  seleccionar(guids: string[]): Promise<void>;
}

export interface CanalVisor {
  /** The viewer shows this partida (or nothing, with null). A request waiting for it runs now. */
  registrar(control: ControlVisor | null): void;
  /** The table picks elements. False when the viewer isn't showing that partida yet (kept for when it is). */
  pedir(itemId: string, guids: string[]): boolean;
  /** The viewer's selection changed (only the partida's elements). */
  desdeVisor(itemId: string, guids: string[]): void;
  actual(): SeleccionVisor | null;
  suscribir(fn: (s: SeleccionVisor | null) => void): () => void;
  /** Each element's state against the loaded version (from the viewer's check of the partida). */
  publicarEstados(itemId: string, estados: Map<string, EstadoElemento>): void;
  estados(itemId: string): Map<string, EstadoElemento> | null;
  suscribirEstados(fn: (itemId: string) => void): () => void;
}

const mismos = (a: string[], b: string[]) => a.length === b.length && a.every((g) => b.includes(g));

export function crearCanalVisor(): CanalVisor {
  let control: ControlVisor | null = null;
  let pendiente: { itemId: string; guids: string[] } | null = null;
  let actual: SeleccionVisor | null = null;
  const subs = new Set<(s: SeleccionVisor | null) => void>();
  const estados = new Map<string, Map<string, EstadoElemento>>();
  const subsEstados = new Set<(itemId: string) => void>();
  const publicar = (s: SeleccionVisor | null) => {
    actual = s;
    for (const fn of subs) fn(s);
  };
  return {
    registrar(c) {
      control = c;
      if (c && pendiente?.itemId === c.itemId) {
        const guids = pendiente.guids;
        pendiente = null;
        void c.seleccionar(guids);
      }
    },
    pedir(itemId, guids) {
      publicar({ itemId, guids, origen: "tabla" });
      if (control?.itemId === itemId) {
        pendiente = null;
        void control.seleccionar(guids);
        return true;
      }
      pendiente = { itemId, guids };
      return false;
    },
    desdeVisor(itemId, guids) {
      // The echo of what the table just asked for: nothing new.
      if (actual && actual.itemId === itemId && mismos(actual.guids, guids)) return;
      if (!guids.length && (!actual || actual.itemId !== itemId)) return;
      publicar({ itemId, guids, origen: "visor" });
    },
    actual: () => actual,
    publicarEstados(itemId, e) {
      estados.set(itemId, e);
      for (const fn of subsEstados) fn(itemId);
    },
    estados: (itemId) => estados.get(itemId) ?? null,
    suscribirEstados(fn) {
      subsEstados.add(fn);
      return () => void subsEstados.delete(fn);
    },
    suscribir(fn) {
      subs.add(fn);
      return () => void subs.delete(fn);
    },
  };
}
