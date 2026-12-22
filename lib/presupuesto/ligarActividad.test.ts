import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { partidasDeLoLigado, planLigar, planQuitar } from "./ligarActividad";

describe("ligar elementos desde el visor del panel de Programación (22-12-2026)", () => {
  it("liga solo lo que la actividad no tiene, una vez cada uno, con el modelo de donde se seleccionó", () => {
    const plan = planLigar(
      [
        { guid: "c1", modelId: "estructura" },
        { guid: "c2", modelId: "estructura" },
        { guid: "c2", modelId: "estructura" },
        { guid: "l1", modelId: "estructura" },
        { guid: null, modelId: "estructura" },
      ],
      ["l1"], // the slab is already the activity's (from its partida)
    );
    assert.deepEqual(plan, { anadir: [{ ifcGuid: "c1", modelId: "estructura" }, { ifcGuid: "c2", modelId: "estructura" }], yaEstaban: 1, sinGuid: 1 });
  });

  it("quitar solo saca lo ligado a mano; lo que llega por una partida se queda y se avisa", () => {
    const plan = planQuitar(["c1", "c2", "l1", "x9", "c1"], ["c1", "c2"], ["c1", "c2", "l1"]);
    assert.deepEqual(plan, { quitar: ["c1", "c2"], dePartida: 1, ajenos: 1 });
  });
});

describe("partidas que miden los elementos ligados a la actividad", () => {
  // 4 floors of 12 columns: «columnas» of Piso 1 has its 12 linked by hand.
  const columnas = Array.from({ length: 48 }, (_, i) => `c${i + 1}`);
  const piso1 = columnas.slice(0, 12).map((ifcGuid) => ({ ifcGuid, modelId: "m" }));
  const enlaces = [
    ...columnas.map((ifcGuid) => ({ itemId: "formaleta", ifcGuid, cantidad: 2.34 })),
    ...columnas.map((ifcGuid) => ({ itemId: "acero", ifcGuid, cantidad: i(ifcGuid) <= 12 ? 30 : 10 })),
    { itemId: "losa", ifcGuid: "l1", cantidad: 50 },
  ];
  function i(g: string) {
    return Number(g.slice(1));
  }

  it("propone cada partida con el % que hacen sus elementos ligados (por metrado), sin tocar las demás", () => {
    const r = partidasDeLoLigado({ id: "columnas", asignaciones: [] }, piso1, enlaces);
    assert.deepEqual(r, [
      // steel: 12 × 30 of (12 × 30 + 36 × 10) = 360 of 720
      { partida: "acero", pct: 50, actual: null, cambio: "nueva", ligados: 12, total: 48 },
      { partida: "formaleta", pct: 25, actual: null, cambio: "nueva", ligados: 12, total: 48 },
    ]);
  });

  it("un % escrito distinto sale como «cambia»; uno igual no se propone", () => {
    const r = partidasDeLoLigado(
      { id: "columnas", asignaciones: [{ partida: "formaleta", pct: 100 }, { partida: "acero", pct: 50 }] },
      piso1,
      enlaces,
    );
    assert.deepEqual(r, [{ partida: "formaleta", pct: 25, actual: 100, cambio: "cambia", ligados: 12, total: 48 }]);
  });

  it("sin cantidades en el modelo (o medida por conteo) reparte por número de elementos", () => {
    const sinCantidad = columnas.slice(0, 16).map((ifcGuid) => ({ itemId: "concreto", ifcGuid, cantidad: null }));
    const r = partidasDeLoLigado({ id: "columnas", asignaciones: [] }, piso1, sinCantidad);
    assert.deepEqual(r.map((p) => [p.partida, p.pct]), [["concreto", 75]]);
    const porConteo = partidasDeLoLigado({ id: "columnas", asignaciones: [] }, piso1, enlaces.filter((e) => e.itemId === "acero"), (id) => id === "acero");
    assert.deepEqual(porConteo.map((p) => [p.partida, p.pct]), [["acero", 25]]);
  });

  it("sin elementos ligados no propone nada", () => {
    assert.deepEqual(partidasDeLoLigado({ id: "columnas", asignaciones: [] }, [], enlaces), []);
  });
});
