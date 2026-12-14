import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularPie, pieInicial } from "./calc";
import { evaluarFormula, FormulaError } from "./formula";
import { AIU_INICIAL, compararPies, pieAiu, redondearPie } from "./piePlantillas";

const v = (f: string, vars: Record<string, number> = {}) => evaluarFormula(f, new Map(Object.entries(vars)));

test("REDONDEAR: decimales, pesos enteros y miles, con punto y coma o coma", () => {
  assert.equal(v("REDONDEAR(1234.567; 2)"), 1234.57);
  assert.equal(v("REDONDEAR(1234.5; 0)"), 1235);
  assert.equal(v("REDONDEAR(CD * 10%; -3)", { CD: 12_345_678 }), 1_235_000);
  assert.equal(v("redondear(2.5, 0) + 1"), 4);
  assert.equal(v("REDONDEAR(-1500; -3)"), -2000);
  assert.equal(v("REDONDEAR(7.4)"), 7);
  assert.throws(() => v("REDONDEAR(1; 1.5)"), FormulaError);
  assert.throws(() => v("SUMA(1)"), /la única es REDONDEAR/);
  assert.throws(() => v("REDONDEAR(1; 2"), FormulaError);
});

test("pie AIU: administración, imprevistos y utilidad sobre el costo directo, IVA solo sobre la utilidad", () => {
  const filas = calcularPie(pieAiu(AIU_INICIAL), { cd: 100_000_000, fgg: 0 });
  assert.deepEqual(filas.map((f) => [f.fila.variable, f.valor]), [
    ["ADM", 10_000_000],
    ["IMP", 5_000_000],
    ["UTI", 5_000_000],
    ["ST", 120_000_000],
    ["IVA", 950_000],
    ["TOTAL", 120_950_000],
  ]);
  assert.equal(filas[4].fila.descripcion, "IVA 19% SOBRE LA UTILIDAD");
});

test("la administración puede salir de los gastos generales y los valores se pueden redondear al mil", () => {
  const filas = calcularPie(pieAiu({ ...AIU_INICIAL, adminDesdeGastos: true, redondeo: -3 }), { cd: 12_345_678, fgg: 0.0812 });
  assert.equal(filas[0].fila.descripcion, "ADMINISTRACIÓN (GASTOS GENERALES)");
  assert.deepEqual(filas.map((f) => f.valor), [1_002_000, 617_000, 617_000, 14_582_000, 117_000, 14_699_000]);
});

test("redondear un pie existente reemplaza el redondeo anterior y 2 decimales lo quita", () => {
  const r = redondearPie(pieInicial(), 0);
  assert.equal(r[1].formula, "REDONDEAR(CD * 0.10; 0)");
  assert.equal(redondearPie(r, -3)[1].formula, "REDONDEAR(CD * 0.10; -3)");
  assert.equal(redondearPie(r, 2)[1].formula, "CD * 0.10");
});

test("comparar muestra cuánto cambia el total antes de aplicar", () => {
  const c = compararPies(pieInicial(), pieAiu(AIU_INICIAL), { cd: 100_000_000, fgg: 0 });
  assert.equal(c.antes, 129_800_000);
  assert.equal(c.despues, 120_950_000);
  assert.equal(c.diferencia, -8_850_000);
  assert.deepEqual(c.errores, []);
});
