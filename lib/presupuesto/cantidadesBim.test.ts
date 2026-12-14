import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDataset, type RawObject } from "../graficos/modelData";
import { cantidadesDelModelo } from "./cantidadesBim";
import { CONTEO } from "./types";

// Volume type 2 (m³), area type 1 (m²) as the viewer reports them.
const obj = (id: number, guid: string, volumen: number, area?: number): RawObject => ({
  id,
  class: "IfcColumn",
  properties: [
    {
      name: "Cotas",
      properties: [
        { name: "IfcGUID", value: guid, type: 5 },
        { name: "Volumen", value: volumen, type: 2 },
        ...(area !== undefined ? [{ name: "Área", value: area, type: 1 }] : []),
      ],
    },
  ],
});

function modelo() {
  const g = (n: number) => `0${String(n).padStart(21, "A")}`;
  const ds = buildDataset("m1", "Estructura.rvt", [obj(1, g(1), 0.4, 2.4), obj(2, g(2), 0.35, 2.1), obj(3, g(3), 1.2, 12), obj(4, g(4), 1.3)]);
  const registros = new Map(ds.records.filter((r) => r.ifcGuid).map((r) => [r.ifcGuid!, r]));
  return { ds, registros, g };
}

describe("cantidades de las partidas desde el modelo BIM", () => {
  it("suma el volumen para m³ y el área para m², y avisa qué cambia", () => {
    const { ds, registros, g } = modelo();
    const asociados = [
      { ifcGuid: g(1), itemId: "concreto", cantidad: null, modelId: "m1" },
      { ifcGuid: g(2), itemId: "concreto", cantidad: null, modelId: "m1" },
      { ifcGuid: g(3), itemId: "placa", cantidad: null, modelId: "m1" },
      { ifcGuid: g(4), itemId: "placa", cantidad: null, modelId: "m1" },
    ];
    const r = cantidadesDelModelo(asociados, registros, [ds], [{ id: "concreto", unidad: "M3" }, { id: "placa", unidad: "M2" }, { id: "nada", unidad: "M3" }], []);
    assert.equal(r.length, 2);
    const [c, p] = r;
    assert.equal(c.origen, "sugerida");
    assert.equal(c.total, 0.75);
    assert.equal(c.cambian, 2);
    assert.equal(c.actual, null);
    // The 4th slab has no area: it counts 0 and is reported.
    assert.equal(p.total, 12);
    assert.deepEqual([p.elementos, p.conValor], [2, 1]);
  });

  it("respeta la propiedad que ya usa la partida y la elegida por la persona; conteo para unidades", () => {
    const { ds, registros, g } = modelo();
    const campoVol = [...ds.fields.keys()].find((k) => k.endsWith("Volumen"))!;
    const asociados = [
      { ifcGuid: g(1), itemId: "concreto", cantidad: 0.4 },
      { ifcGuid: g(2), itemId: "concreto", cantidad: 0.35 },
    ];
    const med = [{ itemId: "concreto", campo: campoVol, campoLabel: "Cotas · Volumen", unidad: "m³" }];
    const igual = cantidadesDelModelo(asociados, registros, [ds], [{ id: "concreto", unidad: "M3" }], med)[0];
    assert.deepEqual([igual.origen, igual.total, igual.actual, igual.cambian], ["guardada", 0.75, 0.75, 0]);
    const contado = cantidadesDelModelo(asociados, registros, [ds], [{ id: "concreto", unidad: "M3" }], med, { concreto: CONTEO })[0];
    assert.deepEqual([contado.origen, contado.total, contado.cambian], ["elegida", 2, 2]);
    // A formula over the element's data: volume × 10 for the first two columns.
    const conFormula = cantidadesDelModelo(asociados, registros, [ds], [{ id: "concreto", unidad: "M3" }], med, { concreto: "@formula" }, { concreto: { expresion: "A * 10", variables: { A: campoVol } } })[0];
    assert.deepEqual([conFormula.origen, conFormula.total, conFormula.cambian], ["elegida", 7.5, 2]);
    assert.match(conFormula.campoLabel, /^Fórmula A \* 10/);
    const sinMedida = cantidadesDelModelo(asociados, registros, [ds], [{ id: "concreto", unidad: "GLB-X" }], [])[0];
    assert.deepEqual([sinMedida.origen, sinMedida.total], ["ninguna", null]);
  });
});
