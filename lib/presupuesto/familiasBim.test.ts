import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDataset, type RawObject } from "../graficos/modelData";
import { cuantiaDe, familiasDelModelo, formulaCuantia, medirFamilia, nombreFamilia } from "./familiasBim";
import type { ElementoBim } from "./modeloBim";

const g = (n: number) => `0${String(n).padStart(21, "A")}`;
const obj = (id: number, guid: string, volumen: number, area: number): RawObject => ({
  id,
  class: "IfcColumn",
  properties: [
    {
      name: "Cotas",
      properties: [
        { name: "IfcGUID", value: guid, type: 5 },
        { name: "Volumen", value: volumen, type: 2 },
        { name: "Área", value: area, type: 1 },
      ],
    },
  ],
});
const el = (n: number, clase: string, nombre: string): ElementoBim => ({ modelId: "m1", id: n, guid: g(n), clase, nombre, nivelPropio: null, zmin: 0 });

describe("familias del modelo para asociar partidas (1 a N)", () => {
  it("da nombres legibles: quita el id de Revit y usa la clase si no hay nombre", () => {
    assert.equal(nombreFamilia("IFCCOLUMN", "Columna:40 x 40 cm:123456"), "Columna 40 x 40 cm");
    assert.equal(nombreFamilia("IFCCOLUMN", "Columna:Columna 40 x 40:998"), "Columna 40 x 40");
    assert.equal(nombreFamilia("IFCSLAB", ""), "Placa");
    assert.equal(nombreFamilia("IFCBUILDINGELEMENTPROXY", ""), "BUILDINGELEMENTPROXY");
  });

  it("agrupa por familia, cuenta niveles y las partidas que ya tiene cada una", () => {
    const els = [el(1, "IFCCOLUMN", "Columna:40 x 40 cm:1"), el(2, "IFCCOLUMN", "Columna:40 x 40 cm:2"), el(3, "IFCSLAB", "Placa:e=15 cm:3")];
    const nivelDe = new Map([[els[0], "Piso 1"], [els[1], "Piso 2"], [els[2], "Piso 2"]]);
    const f = familiasDelModelo(els, ["Piso 1", "Piso 2"], nivelDe, [
      { ifcGuid: g(1), itemId: "form" },
      { ifcGuid: g(2), itemId: "form" },
      { ifcGuid: g(1), itemId: "conc" },
    ]);
    assert.equal(f.length, 2);
    assert.equal(f[0].nombre, "Columna 40 x 40 cm");
    assert.deepEqual(f[0].niveles, ["Piso 1", "Piso 2"]);
    assert.deepEqual(f[0].partidas, [
      { itemId: "form", vinculados: 2 },
      { itemId: "conc", vinculados: 1 },
    ]);
    assert.deepEqual(f[1].partidas, []);
  });

  it("mide el acero en kg como volumen × cuantía, y el concreto por su volumen", () => {
    const ds = buildDataset("m1", "Estructura.rvt", [obj(1, g(1), 0.4, 4), obj(2, g(2), 0.4, 4)]);
    const registros = new Map(ds.records.filter((r) => r.ifcGuid).map((r) => [r.ifcGuid!, r]));
    const miembros = [1, 2].map((n) => ({ guid: g(n), modelId: "m1" }));
    const acero = medirFamilia(miembros, { id: "acero", unidad: "kg" }, [], registros, [ds], [], 120);
    assert.equal(acero?.total, 96);
    assert.equal(cuantiaDe(acero?.formula), 120);
    const conc = medirFamilia(miembros, { id: "conc", unidad: "M3" }, [], registros, [ds], []);
    assert.equal(conc?.total, 0.8);
  });

  it("no cambia en silencio cómo se mide una partida que ya se mide de otra forma", () => {
    const ds = buildDataset("m1", "Estructura.rvt", [obj(1, g(1), 0.4, 4)]);
    const registros = new Map(ds.records.filter((r) => r.ifcGuid).map((r) => [r.ifcGuid!, r]));
    const area = ds.records[0] && Object.keys(ds.records[0].values).find((k) => /rea/.test(k));
    const r = medirFamilia([{ guid: g(1), modelId: "m1" }], { id: "acero", unidad: "kg" }, [], registros, [ds], [{ itemId: "acero", campo: area!, campoLabel: "Área", unidad: "m²" }], 120);
    assert.equal(r?.origen, "guardada");
    assert.equal(r?.total, 4);
  });

  it("lee la cuantía de su fórmula y nada de otras fórmulas", () => {
    assert.equal(cuantiaDe(formulaCuantia("x", 95.5)), 95.5);
    assert.equal(cuantiaDe({ expresion: "A - B * 2", variables: { A: "a", B: "b" } }), null);
    assert.equal(cuantiaDe(null), null);
  });
});
