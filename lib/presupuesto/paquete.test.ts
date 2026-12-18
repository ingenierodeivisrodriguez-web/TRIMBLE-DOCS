import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { aplicarPaquete, disponible, excesosRegla100, partidasQuitadas, repartoActividad, type PartidaReparto } from "./paquete";
import { programacionVacia } from "./programacion";
import type { Actividad, Programacion } from "./types";

const act = (id: string, asignaciones: [string, number][], extra: Partial<Actividad> = {}): Actividad => ({ id, nodo: "n1", nombre: `Paquete ${id}`, asignaciones: asignaciones.map(([partida, pct]) => ({ partida, pct })), ...extra });
const prog = (actividades: Actividad[]): Programacion => ({ ...programacionVacia("2026-12-14"), edt: [{ id: "n1", padre: null, nombre: "Piso 01", responsable: "", ubicacion: [] }], actividades });
const partidas = new Map<string, PartidaReparto>([
  ["p51", { numero: "5.1", descripcion: "Enchape cerámica baño", unidad: "M2", metrado: 427.5, parcial: 26932500 }],
  ["p52", { numero: "5.2", descripcion: "Enchape piso cocina", unidad: "M2", metrado: 186, parcial: 10788000 }],
]);

describe("paquete EDT: reparto de partidas", () => {
  it("el disponible de una partida es lo que no toman los otros paquetes", () => {
    const acts = [act("a", [["p51", 33.33]]), act("b", [["p51", 40]])];
    assert.equal(disponible(acts, "p51", "a"), 60);
    assert.equal(disponible(acts, "p51"), 26.67);
    assert.equal(disponible([act("c", [["p51", 70]]), act("d", [["p51", 40]])], "p51"), 0);
  });

  it("la cantidad y el monto del paquete salen del % de cada partida", () => {
    const acts = [act("a", [["p51", 33.33], ["p52", 40]]), act("b", [["p52", 10]])];
    const r = repartoActividad(acts[0], acts, partidas);
    assert.equal(r.filas[0].cantidad, 142.4858);
    assert.equal(r.filas[0].monto, 8976602.25);
    assert.equal(r.filas[0].saldo, 66.67);
    assert.equal(r.filas[1].monto, 4315200);
    assert.equal(r.filas[1].saldo, 50);
    assert.deepEqual(r.filas[1].otras.map((o) => o.nombre), ["Paquete b"]);
    assert.equal(r.total, 13291802.25);
  });

  it("una partida que ya no está en el presupuesto queda sin monto", () => {
    const r = repartoActividad(act("a", [["borrada", 50]]), [], partidas);
    assert.equal(r.filas[0].info, null);
    assert.equal(r.total, 0);
  });
});

describe("paquete EDT: regla del 100 % al guardar", () => {
  it("rechaza una partida que sube por encima de 100 %", () => {
    assert.deepEqual(excesosRegla100(prog([act("a", [["p51", 60]])]), prog([act("a", [["p51", 60]]), act("b", [["p51", 45]])])), [{ partida: "p51", pct: 105 }]);
    assert.deepEqual(excesosRegla100(null, prog([act("a", [["p51", 40]]), act("b", [["p51", 60]])])), []);
  });

  it("una programación vieja que ya pasaba de 100 % se guarda mientras no empeore", () => {
    const vieja = prog([act("a", [["p51", 70]]), act("b", [["p51", 40]])]);
    assert.deepEqual(excesosRegla100(vieja, vieja), []);
    assert.deepEqual(excesosRegla100(vieja, prog([act("a", [["p51", 65]]), act("b", [["p51", 40]])])), []);
    assert.equal(excesosRegla100(vieja, prog([act("a", [["p51", 75]]), act("b", [["p51", 40]])])).length, 1);
  });
});

describe("paquete EDT: aplicar el editor", () => {
  const base = prog([act("a", [["p51", 33.33], ["p52", 25]]), act("b", [["p52", 60]])]);

  it("quitar una partida exige motivo y lo guarda con quién y cuándo", () => {
    const borrador = act("a", [["p51", 33.33]]);
    assert.deepEqual(partidasQuitadas(base.actividades![0], borrador), [{ partida: "p52", pct: 25 }]);
    const sin = aplicarPaquete(base, borrador, {}, "Ana", "2026-12-18");
    assert.ok("error" in sin && sin.error.includes("motivo"));
    const con = aplicarPaquete(base, borrador, { p52: "  Se pasa al paquete 1.6  " }, "Ana", "2026-12-18");
    assert.ok("prog" in con);
    assert.deepEqual(con.prog.actividades![0].retiros, [{ partida: "p52", pct: 25, motivo: "Se pasa al paquete 1.6", fecha: "2026-12-18", por: "Ana" }]);
    assert.deepEqual(con.prog.actividades![0].asignaciones, [{ partida: "p51", pct: 33.33 }]);
  });

  it("no deja pasar ninguna partida de 100 % contando los otros paquetes", () => {
    const r = aplicarPaquete(base, act("a", [["p51", 33.33], ["p52", 50]]), {}, "Ana", "2026-12-18");
    assert.ok("error" in r && r.error.includes("110"));
    const ok = aplicarPaquete(base, act("a", [["p51", 33.33], ["p52", 40]]), {}, "Ana", "2026-12-18");
    assert.ok("prog" in ok && ok.prog.actividades![0].asignaciones[1].pct === 40);
  });

  it("un % en cero no se aplica: la partida se desmarca", () => {
    const r = aplicarPaquete(base, act("a", [["p51", 0], ["p52", 25]]), {}, "Ana", "2026-12-18");
    assert.ok("error" in r);
  });

  it("conserva los motivos de antes y agrega un paquete nuevo al final", () => {
    const conRetiro = prog([act("a", [["p51", 10]], { retiros: [{ partida: "p52", pct: 5, motivo: "Antes", fecha: "2026-12-01", por: "Luis" }] })]);
    const r = aplicarPaquete(conRetiro, act("a", [["p51", 20]]), {}, "Ana", "2026-12-18");
    assert.ok("prog" in r && r.prog.actividades![0].retiros?.[0].motivo === "Antes");
    const nuevo = aplicarPaquete(conRetiro, act("z", [["p52", 30]]), {}, "Ana", "2026-12-18");
    assert.ok("prog" in nuevo && nuevo.prog.actividades!.length === 2);
  });
});
