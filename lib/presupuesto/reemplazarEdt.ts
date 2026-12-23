// «Crear la EDT desde el modelo» can replace what the EDT already has (23-12-2026): in the
// place where the tree goes (the whole EDT, or what a chosen group holds) its groups leave and
// its packages are annulled — or, if they only existed in the AI draft, removed — before the
// model's tree is added. Nothing with values is deleted (owner's rule 3).
import { eliminarActividades } from "./edtProgramacion";
import { anularPaquete } from "./paquete";
import type { Actividad, NodoEdt, Programacion } from "./types";

export const MOTIVO_REEMPLAZO = "Reemplazada por la EDT del modelo";

export interface ContenidoLugar {
  /** Groups inside the place (all of them at the top; under a chosen group, its descendants). */
  grupos: NodoEdt[];
  /** The groups right in the place, for the summary ("CONTRUCCION, SDSSD"). */
  primeros: NodoEdt[];
  /** Active packages in the place. */
  paquetes: Actividad[];
  /** Of those, the ones that exist outside the draft: they are annulled. */
  aAnular: Actividad[];
  /** And the ones only in the draft: they are removed. */
  delBorrador: Actividad[];
}

/** The nodes under `padre` (every node when null), the group itself left out. */
function gruposDentro(edt: NodoEdt[], padre: string | null): NodoEdt[] {
  if (padre === null) return [...edt];
  const hijos = new Map<string, NodoEdt[]>();
  for (const n of edt) if (n.padre) hijos.set(n.padre, [...(hijos.get(n.padre) ?? []), n]);
  const out: NodoEdt[] = [];
  const pila = [...(hijos.get(padre) ?? [])];
  while (pila.length) {
    const n = pila.shift()!;
    out.push(n);
    pila.push(...(hijos.get(n.id) ?? []));
  }
  return out;
}

/**
 * What the place already holds. `existentes` are the packages of the schedule outside the AI
 * draft; without it, every package counts as existing (annulled, never removed).
 */
export function contenidoDelLugar(prog: Programacion, padre: string | null, existentes?: Set<string>): ContenidoLugar {
  const edt = prog.edt ?? [];
  const grupos = gruposDentro(edt, padre);
  const ids = new Set(grupos.map((n) => n.id));
  if (padre !== null) ids.add(padre);
  const paquetes = (prog.actividades ?? []).filter((a) => (padre === null ? true : ids.has(a.nodo)));
  const existe = (a: Actividad) => !existentes || existentes.has(a.id);
  return {
    grupos,
    primeros: grupos.filter((n) => n.padre === padre),
    paquetes,
    aAnular: paquetes.filter(existe),
    delBorrador: paquetes.filter((a) => !existe(a)),
  };
}

export interface ResultadoReemplazo {
  prog: Programacion;
  gruposQuitados: number;
  /** Ids of the packages annulled. */
  anulados: string[];
  /** Ids of the draft-only packages removed (their pending model links go too). */
  quitados: string[];
}

/**
 * Empties the place: draft-only packages are removed, the others annulled with the reason
 * (their % of each partida is freed and the links to them kept to reactivate them), and the
 * groups inside leave the EDT. A chosen group itself stays, empty, to receive the new tree.
 */
export function vaciarLugar(prog: Programacion, padre: string | null, existentes: Set<string> | undefined, hoy: string, por = ""): ResultadoReemplazo | { error: string } {
  const c = contenidoDelLugar(prog, padre, existentes);
  const quitados = c.delBorrador.map((a) => a.id);
  let out = quitados.length ? eliminarActividades(prog, new Set(quitados)) : prog;
  const anulados: string[] = [];
  for (const a of c.aAnular) {
    const r = anularPaquete(out, a.id, MOTIVO_REEMPLAZO, por, hoy);
    if ("error" in r) return { error: `No se pudo anular «${a.nombre}»: ${r.error}` };
    out = r.prog;
    anulados.push(a.id);
  }
  const fuera = new Set(c.grupos.map((n) => n.id));
  out = { ...out, edt: (out.edt ?? []).filter((n) => !fuera.has(n.id)) };
  return { prog: out, gruposQuitados: fuera.size, anulados, quitados };
}
