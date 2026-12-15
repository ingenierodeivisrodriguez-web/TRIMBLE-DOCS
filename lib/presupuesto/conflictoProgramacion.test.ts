import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conflictoVacio } from "./conflicto";
import { compararProgramacion } from "./conflictoProgramacion";
import { programacionVacia } from "./programacion";
import type { Programacion, TareaProgramada } from "./types";

const NOMBRES: Record<string, string> = { est: "1.1 ESTRUCTURA PISO 01", mam: "1.2 MAMPOSTERÍA PISO 01", pan: "1.3 PAÑETE PISO 01" };
const nombre = (id: string) => NOMBRES[id] ?? null;
const prog = (tareas: Record<string, TareaProgramada>, cambios: Partial<Programacion> = {}): Programacion => ({ ...programacionVacia("2026-11-09"), tareas, ...cambios });
const BASE = prog({
  est: { duracion: 18 },
  mam: { duracion: 14, predecesoras: [{ id: "est", tipo: "FC", desfase: 0 }] },
  pan: { duracion: 12, predecesoras: [{ id: "mam", tipo: "CC", desfase: 4 }] },
});

describe("conflicto al guardar la programación (rediseño de Programación, fase 8)", () => {
  it("muestra lo que cambió la otra persona, tarea por tarea, y en rojo lo que choca con lo suyo", () => {
    const suya = prog({ ...BASE.tareas, mam: { duracion: 16, predecesoras: [{ id: "est", tipo: "FC", desfase: 0 }] }, pan: { duracion: 12, predecesoras: [{ id: "mam", tipo: "FC", desfase: 2 }], inicio: "2026-12-07" } });
    const mia = prog({ ...BASE.tareas, mam: { duracion: 15, predecesoras: [{ id: "est", tipo: "FC", desfase: 0 }] } });
    const c = compararProgramacion(BASE, mia, suya, nombre);
    assert.deepEqual(
      c.partidas.map((t) => [t.nombre, t.tipo, t.choque, t.campos.map((x) => `${x.campo}: ${x.base} | ${x.suya} | ${x.mia}${x.choque ? " ✗" : ""}`)]),
      [
        ["1.2 MAMPOSTERÍA PISO 01", "cambiada", true, ["Duración (días): 14 | 16 | 15 ✗"]],
        ["1.3 PAÑETE PISO 01", "cambiada", false, ["No comenzar antes de: — | 07-12-2026 | —", "Predecesoras: 1.2 CC+4 | 1.2 FC+2 | 1.2 CC+4"]],
      ]
    );
    assert.equal(c.choques, 1);
  });

  it("calendario, inicio y EDT van en «También cambió»; si la otra persona no cambió nada, queda vacío", () => {
    const suya = prog(BASE.tareas, { inicio: "2026-11-16", calendario: { ...BASE.calendario, especiales: [{ fecha: "2026-12-08", horas: 0, nombre: "Inmaculada" }] } });
    const c = compararProgramacion(BASE, BASE, suya, nombre);
    assert.deepEqual(c.otros, ["Inicio del proyecto: 09-11-2026 → 16-11-2026", "El calendario laboral (horas por día, festivos o días especiales)"]);
    assert.ok(conflictoVacio(compararProgramacion(BASE, prog({ ...BASE.tareas, est: { duracion: 20 } }), BASE, nombre)));
  });

  it("con actividades propias de la EDT: nuevas, eliminadas (choca si usted la había cambiado) y renombradas", () => {
    const act = (id: string, nombre: string, extra: Partial<TareaProgramada> = {}) => ({ id, nodo: "n1", nombre, asignaciones: [], ...extra });
    const conEdt = (acts: ReturnType<typeof act>[]) => prog({}, { edt: [{ id: "n1", padre: null, nombre: "PISO 01" }] as never, actividades: acts });
    const base = conEdt([act("a1", "Muros"), act("a2", "Pañete")]);
    const suya = conEdt([act("a1", "Muros de fachada"), act("a3", "Enchape", { duracion: 5 })]);
    const mia = conEdt([act("a1", "Muros"), act("a2", "Pañete", { duracion: 9 })]);
    const c = compararProgramacion(base, mia, suya, () => null);
    assert.deepEqual(
      c.partidas.map((t) => [t.nombre, t.tipo, t.choque]),
      [
        ["Muros de fachada", "cambiada", false],
        ["Pañete", "eliminada", true],
        ["Enchape", "creada", false],
      ]
    );
  });
});
