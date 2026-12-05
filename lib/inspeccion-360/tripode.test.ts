import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aMarca, alturaValida, codigoCortoNuevo, COLOR_TRIPODE, etiquetaTripode, lenteDelTripode, marcasTripode } from "./tripode";

describe("trípode provisional", () => {
  it("pasa los metros del visor a milímetros del markup", () => {
    assert.deepEqual(aMarca([12.48, 7.2154, 3]), { positionX: 12480, positionY: 7215, positionZ: 3000 });
  });

  it("rotula con el código corto o «Trípode» y dos decimales", () => {
    assert.equal(etiquetaTripode("C01", 1.5), "C01 (1.50 m)");
    assert.equal(etiquetaTripode(null, 1.65), "Trípode (1.65 m)");
    assert.equal(etiquetaTripode("  ", 1.5), "Trípode (1.50 m)");
  });

  it("sube el lente la altura del trípode sobre la losa", () => {
    assert.deepEqual(lenteDelTripode([1, 2, 3], 1.5), [1, 2, 4.5]);
  });

  it("dibuja la varilla, tres patas que llegan a la losa y la etiqueta en el lente", () => {
    const { lineas, texto } = marcasTripode([10, 5, 3], 1.5, "C01 (1.50 m)");
    assert.equal(lineas.length, 4);
    assert.deepEqual(lineas[0].start, { positionX: 10000, positionY: 5000, positionZ: 3000 });
    assert.deepEqual(lineas[0].end, { positionX: 10000, positionY: 5000, positionZ: 4500 });
    for (const pata of lineas.slice(1)) {
      assert.equal(pata.end.positionZ, 3000);
      assert.equal(pata.start.positionZ, 3500);
      const d = Math.hypot(pata.end.positionX - 10000, pata.end.positionY - 5000);
      assert.ok(Math.abs(d - 300) <= 1);
    }
    assert.deepEqual(texto.start, lineas[0].end);
    assert.equal(texto.text, "C01 (1.50 m)");
    assert.deepEqual(texto.color, COLOR_TRIPODE);
  });
});

describe("trípode provisional: altura y código del formulario", () => {
  it("acepta la altura con coma o punto entre 0,50 y 2,50 m", () => {
    assert.equal(alturaValida("1,65"), 1.65);
    assert.equal(alturaValida(" 1.5 "), 1.5);
    assert.equal(alturaValida("0.5"), 0.5);
    assert.equal(alturaValida("2.5"), 2.5);
    assert.equal(alturaValida(""), null);
    assert.equal(alturaValida("0.4"), null);
    assert.equal(alturaValida("3"), null);
    assert.equal(alturaValida("1."), 1);
    assert.equal(alturaValida("abc"), null);
  });

  it("da el código corto solo con torre, piso y unidad completos", () => {
    assert.equal(codigoCortoNuevo(1, true), "C01");
    assert.equal(codigoCortoNuevo(12, true), "C12");
    assert.equal(codigoCortoNuevo(3, false), null);
  });
});
