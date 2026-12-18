// The EDT toolbar over the schedule table: what each button does to the chosen
// row, a group (torre, piso, zona: a node of the EDT) or a package (an activity,
// with its partidas). Nothing here is saved: the person saves with «Guardar».
import { bajarNivel, eliminarNodo, moverNodo, subirNivel } from "./edtProgramacion";
import type { Actividad, NodoEdt, Programacion } from "./types";

export type Resultado = { prog: Programacion } | { error: string };

export const MAX_NOMBRE_GRUPO = 300;
export const MAX_NOMBRE_PAQUETE = 300;

const nodos = (p: Programacion) => p.edt ?? [];
const acts = (p: Programacion) => p.actividades ?? [];

/** What the chosen row is: a group, a package, or nothing the toolbar can act on. */
export function tipoDe(prog: Programacion, id: string | null): "grupo" | "paquete" | null {
  if (!id) return null;
  if (nodos(prog).some((n) => n.id === id)) return "grupo";
  if (acts(prog).some((a) => a.id === id)) return "paquete";
  return null;
}

/** A group's name is in capitals (like the budget's titles); a package keeps what was typed. */
export function renombrar(prog: Programacion, id: string, nombre: string): Resultado {
  const limpio = nombre.replace(/\s+/g, " ").trim();
  if (!limpio) return { error: "El nombre no puede quedar vacío." };
  const tipo = tipoDe(prog, id);
  if (tipo === "grupo") return { prog: { ...prog, edt: nodos(prog).map((n) => (n.id === id ? { ...n, nombre: limpio.toUpperCase().slice(0, MAX_NOMBRE_GRUPO) } : n)) } };
  if (tipo === "paquete") return { prog: { ...prog, actividades: acts(prog).map((a) => (a.id === id ? { ...a, nombre: limpio.slice(0, MAX_NOMBRE_PAQUETE) } : a)) } };
  return { error: "Elija un grupo o un paquete." };
}

/** ↑ / ↓: a group among the groups of its level, a package among the packages of its group. */
export function mover(prog: Programacion, id: string, dir: -1 | 1): Resultado {
  const tipo = tipoDe(prog, id);
  if (tipo === "grupo") {
    const edt = moverNodo(nodos(prog), id, dir);
    return edt === nodos(prog) ? { error: dir < 0 ? "Ya es el primero de su nivel." : "Ya es el último de su nivel." } : { prog: { ...prog, edt } };
  }
  if (tipo === "paquete") {
    const lista = acts(prog);
    const a = lista.find((x) => x.id === id)!;
    const hermanos = lista.filter((x) => x.nodo === a.nodo);
    const otro = hermanos[hermanos.indexOf(a) + dir];
    if (!otro) return { error: dir < 0 ? "Ya es el primer paquete de su grupo." : "Ya es el último paquete de su grupo." };
    const out = [...lista];
    const i = out.indexOf(a);
    const j = out.indexOf(otro);
    out[i] = otro;
    out[j] = a;
    return { prog: { ...prog, actividades: out } };
  }
  return { error: "Elija un grupo o un paquete." };
}

/**
 * → Escalar (one level in):
 * - a group goes inside the group just above it, as its last subgroup (2 → 1.2);
 * - a package goes into the last subgroup of its group, the group shown just above
 *   its group's packages, as its last package.
 */
export function escalar(prog: Programacion, id: string): Resultado {
  const tipo = tipoDe(prog, id);
  if (tipo === "grupo") {
    const edt = bajarNivel(nodos(prog), id);
    return edt ? { prog: { ...prog, edt } } : { error: "No hay un grupo arriba en su mismo nivel para entrar en él." };
  }
  if (tipo === "paquete") {
    const a = acts(prog).find((x) => x.id === id)!;
    const sub = nodos(prog).filter((n) => n.padre === a.nodo);
    const destino = sub[sub.length - 1];
    if (!destino) return { error: "Su grupo no tiene subgrupos donde entrar: cree uno con «+ Grupo» y escálelo dentro." };
    return { prog: { ...prog, actividades: [...acts(prog).filter((x) => x.id !== id), { ...a, nodo: destino.id }] } };
  }
  return { error: "Elija un grupo o un paquete." };
}

/**
 * ← Desescalar (one level out):
 * - a group leaves the group that holds it and goes right after it (1.1.1 → 1.2);
 * - a package goes to the group that holds its group, as its last package. A
 *   package always lives in a group, so one in a top group can't go out.
 */
export function desescalar(prog: Programacion, id: string): Resultado {
  const tipo = tipoDe(prog, id);
  if (tipo === "grupo") {
    const edt = subirNivel(nodos(prog), id);
    return edt ? { prog: { ...prog, edt } } : { error: "Ya está en el primer nivel." };
  }
  if (tipo === "paquete") {
    const a = acts(prog).find((x) => x.id === id)!;
    const padre = nodos(prog).find((n) => n.id === a.nodo)?.padre ?? null;
    if (!padre) return { error: "Un paquete siempre va dentro de un grupo: su grupo ya está en el primer nivel." };
    return { prog: { ...prog, actividades: [...acts(prog).filter((x) => x.id !== id), { ...a, nodo: padre }] } };
  }
  return { error: "Elija un grupo o un paquete." };
}

/**
 * «+ Grupo»: a new group right after the chosen one, at its level; with a package
 * chosen, right after the package's group; with nothing chosen, at the end of the
 * first level. Returns its id, to rename it at once.
 */
export function nuevoGrupo(prog: Programacion, elegido: string | null, id: string = globalThis.crypto.randomUUID()): { prog: Programacion; id: string } {
  const edt = nodos(prog);
  const tipo = tipoDe(prog, elegido);
  const ancla = tipo === "grupo" ? edt.find((n) => n.id === elegido) : tipo === "paquete" ? edt.find((n) => n.id === acts(prog).find((a) => a.id === elegido)!.nodo) : undefined;
  const nuevo: NodoEdt = { id, padre: ancla?.padre ?? null, nombre: "NUEVO GRUPO", responsable: "", ubicacion: [] };
  if (!ancla) return { prog: { ...prog, edt: [...edt, nuevo], actividades: prog.actividades ?? [] }, id };
  const i = edt.indexOf(ancla);
  return { prog: { ...prog, edt: [...edt.slice(0, i + 1), nuevo, ...edt.slice(i + 1)] }, id };
}

/** «Eliminar grupo»: what it holds goes to the group above (refused at the top with packages). */
export function eliminarGrupo(prog: Programacion, id: string): Resultado {
  if (tipoDe(prog, id) !== "grupo") return { error: "Elija un grupo." };
  const r = eliminarNodo(prog, id);
  return "error" in r ? { error: r.error.replace("Tiene actividades y no está dentro de otro paquete: muévelas antes de eliminarlo.", "Tiene paquetes y está en el primer nivel: muévalos a otro grupo antes de eliminarlo.") } : { prog: r };
}

/** What each button would do now, to enable it (and say why not in its help). */
export function disponibles(prog: Programacion, id: string | null): Record<"subir" | "bajar" | "escalar" | "desescalar", string | null> {
  const motivo = (r: Resultado) => ("error" in r ? r.error : null);
  if (!tipoDe(prog, id)) {
    const e = "Elija un grupo o un paquete en la tabla.";
    return { subir: e, bajar: e, escalar: e, desescalar: e };
  }
  return { subir: motivo(mover(prog, id!, -1)), bajar: motivo(mover(prog, id!, 1)), escalar: motivo(escalar(prog, id!)), desescalar: motivo(desescalar(prog, id!)) };
}

export type { Actividad };
