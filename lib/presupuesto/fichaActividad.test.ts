import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { actividadesQueSeReemplazan, cambiarElementos, fichaActividad } from "./fichaActividad";
import type { AsignacionFila } from "./programacion";
import type { ItemPartida } from "./types";

const asig = (partida: string, cantidad: number, rendimiento: number, pct: number, jornada = 8): AsignacionFila => ({
  partida,
  item: { id: partida, unidad: "m3", rendimiento, jornada } as unknown as ItemPartida,
  pct,
  cantidad,
  parcial: 0,
});

describe("ficha de la actividad", () => {
  it("la duración la manda la partida más lenta", () => {
    const f = fichaActividad([asig("concreto", 4.32, 6, 17), asig("formaleta", 57.6, 10, 33), asig("acero", 410, 250, 100)], [], false, 1, 8, "dia");
    assert.deepEqual(
      f.renglones.map((r) => [r.partida, r.dias]),
      [
        ["concreto", 1],
        ["formaleta", 6],
        ["acero", 2],
      ]
    );
    assert.deepEqual(f.manda, { partida: "formaleta", dias: 6 });
    // Without elements the % stays typed.
    assert.equal(f.renglones[0].parte, null);
    assert.equal(f.renglones[0].cambio, null);
  });

  it("cuenta las cuadrillas y la jornada propia de la partida", () => {
    const f = fichaActividad([asig("excavacion", 40, 10, 100, 4)], [], false, 2, 8, "no");
    // 40 ÷ (10 × 2) = 2 days of 4 h = 1 day of 8 h.
    assert.equal(f.renglones[0].dias, 1);
  });

  it("sin cantidad o sin rendimiento no estima", () => {
    const f = fichaActividad([asig("a", 0, 5, 10), asig("b", 3, 0, 10)], [], false, 1, 8, "dia");
    assert.deepEqual(
      f.renglones.map((r) => r.dias),
      [null, null]
    );
    assert.equal(f.manda, null);
  });

  it("con elementos muestra la parte calculada y las partidas que le faltan", () => {
    const partes = [
      { actividadId: "c1", partida: "concreto", pct: 20, actual: 17 },
      { actividadId: "c1", partida: "acero", pct: 0, actual: 100 },
      { actividadId: "c1", partida: "formaleta", pct: 33.3333, actual: null },
    ];
    const f = fichaActividad([asig("concreto", 4, 6, 17), asig("acero", 410, 250, 100)], partes, true, 1, 8, "dia");
    assert.deepEqual(
      f.renglones.map((r) => [r.partida, r.parte, r.cambio]),
      [
        ["concreto", 20, "cambia"],
        ["acero", 0, "sobra"],
      ]
    );
    assert.deepEqual(
      f.faltan.map((p) => p.partida),
      ["formaleta"]
    );
  });

  it("dice qué actividades desaparecen al dividir sus partidas por ubicación", () => {
    const actividades = [
      { id: "a", asignaciones: [{ partida: "p1", pct: 100 }] },
      { id: "b", asignaciones: [{ partida: "p1", pct: 50 }, { partida: "p2", pct: 50 }] },
      { id: "hito", asignaciones: [] },
    ];
    assert.deepEqual(actividadesQueSeReemplazan(actividades, ["p1"]), ["a"]);
    assert.deepEqual(actividadesQueSeReemplazan(actividades, ["p1", "p2"]), ["a", "b"]);
  });

  it("añade solo elementos nuevos y quita solo los que tiene", () => {
    assert.deepEqual(cambiarElementos(["g1", "g2"], ["g2", "g3", "g3"], ["g1", "g9"]), { anadidos: ["g3"], quitados: ["g1"] });
  });
});
