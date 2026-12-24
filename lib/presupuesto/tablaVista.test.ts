import { test } from "node:test";
import assert from "node:assert/strict";
import { cantidadCorta, chipVinculo, rubrosVisibles, totalSubpresupuesto } from "./tablaVista";
import type { FilaPieCalculada } from "./calc";

test("columnas: mano de obra y materiales siempre, el resto con «Más columnas»", () => {
  assert.deepEqual(rubrosVisibles(false), ["MO", "MT"]);
  assert.deepEqual(rubrosVisibles(true), ["MO", "MT", "EQ", "SC", "SP"]);
});

test("cantidad corta para el chip del vínculo 3D", () => {
  assert.equal(cantidadCorta(0.54), "0.54");
  assert.equal(cantidadCorta(18.2), "18.2");
  assert.equal(cantidadCorta(45), "45");
  assert.equal(cantidadCorta(1250), "1.3k");
  assert.equal(cantidadCorta(12480), "12k");
});

test("chip del vínculo 3D: metrado del modelo, metrado manual o sin elementos", () => {
  assert.equal(chipVinculo(0, 5, null), null);
  const modelo = chipVinculo(12, 0.54, { campoLabel: "Volumen" }, "M3")!;
  assert.equal(modelo.texto, "3D 0.54 M3 (12 elem.)");
  assert.equal(modelo.activo, true);
  assert.match(modelo.title, /Volumen/);
  // The owner's joined partidas (23-12-2026): the total with its unit and how many elements.
  assert.equal(chipVinculo(92, 147.552, { campoLabel: "NetVolume" }, "M3")!.texto, "3D 147.55 M3 (92 elem.)");
  assert.equal(chipVinculo(11, 1317.54, { campoLabel: "NetSurfaceArea" }, "M2")!.texto, "3D 1,317.54 M2 (11 elem.)");
  assert.equal(chipVinculo(1200, 5, { campoLabel: "Conteo" })!.texto, "3D 5.00 (1,200 elem.)");
  const manual = chipVinculo(1, 840, null)!;
  assert.equal(manual.texto, "3D · 1 elem.");
  assert.equal(manual.activo, false);
  assert.match(manual.title, /1 elemento del modelo vinculados/);
});

test("total del subpresupuesto: la última fila del pie con valor, si no el costo directo", () => {
  const fila = (descripcion: string, valor: number | null, error: string | null = null): FilaPieCalculada => ({
    fila: { descripcion, variable: "X", formula: "", resaltar: false } as FilaPieCalculada["fila"],
    valor,
    error,
  });
  assert.deepEqual(totalSubpresupuesto(100, []), { etiqueta: "Costo directo", valor: 100 });
  assert.deepEqual(totalSubpresupuesto(100, [fila("Utilidad", 10), fila("TOTAL", 128)]), { etiqueta: "TOTAL", valor: 128 });
  assert.deepEqual(totalSubpresupuesto(100, [fila("Utilidad", 10), fila("TOTAL", null, "Fórmula mala")]), { etiqueta: "Utilidad", valor: 10 });
});
