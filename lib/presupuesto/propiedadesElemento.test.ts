import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarFicha, fichaDeElemento } from "./propiedadesElemento";

const columna = {
  id: 7,
  class: "IfcColumn",
  product: { name: "Columna C-12" },
  properties: [
    { name: "Dimensiones", properties: [{ name: "Área", value: 1.15, type: 1 }, { name: "Volumen", value: 0.345, type: 2 }] },
    { name: "Identidad", properties: [{ name: "Marca", value: "C-12", type: 5 }, { name: "Fecha de vaciado", value: "2026-12-05", type: 5 }] },
    { name: "Materiales", properties: [{ name: "Material", value: "Concreto 4000 psi", type: 5 }] },
  ],
};

test("las propiedades del elemento salen agrupadas, con unidades y fechas DD-MM-AAAA", () => {
  const f = fichaDeElemento(columna, "Estructura.ifc", "0KmvDwkh000000000000AB");
  assert.equal(f.nombre, "Columna C-12");
  assert.equal(f.clase, "IfcColumn");
  assert.equal(f.ifcGuid, "0KmvDwkh000000000000AB");
  assert.deepEqual(f.grupos.map((g) => g.nombre), ["Dimensiones", "Identidad", "Materiales"]);
  assert.deepEqual(f.grupos[0].filas[0], { nombre: "Área", valor: "1.15 m²", numero: true });
  assert.equal(f.grupos[1].filas[1].valor, "05-12-2026");
});

test("la ficha trae también los números con su unidad, para la cubicación", () => {
  const f = fichaDeElemento(columna, "Estructura.ifc", null);
  assert.equal(f.datos?.registro.values["Dimensiones · Volumen"], 0.345);
  assert.equal(f.datos?.campos.get("Dimensiones · Volumen")?.unit, "m³");
  assert.equal(f.datos?.registro.values["@class"], "IfcColumn");
});

test("filtrar parámetro busca en nombres y valores sin importar tildes; el grupo que coincide queda completo", () => {
  const g = fichaDeElemento(columna, "Estructura.ifc", null).grupos;
  assert.deepEqual(filtrarFicha(g, "area").map((x) => x.filas.map((f) => f.nombre)), [["Área"]]);
  assert.deepEqual(filtrarFicha(g, "concreto")[0].filas[0].nombre, "Material");
  assert.equal(filtrarFicha(g, "identidad")[0].filas.length, 2);
  assert.deepEqual(filtrarFicha(g, "acero"), []);
  assert.equal(filtrarFicha(g, "  ").length, 3);
});
