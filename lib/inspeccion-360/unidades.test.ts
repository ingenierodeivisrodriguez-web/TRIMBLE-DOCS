import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gruposDeUnidad, nombreDePiso, ordenarUnidades, sugerenciaUnidad, validarUnidad } from "./unidades";

describe("unidades constructivas: reglas", () => {
  it("sugiere una torre con el número del código", () => {
    assert.deepEqual(sugerenciaUnidad("TR1"), { tipo: "torre", nombre: "Torre 1", orden: 1 });
    assert.deepEqual(sugerenciaUnidad("T04"), { tipo: "torre", nombre: "Torre 4", orden: 4 });
    assert.deepEqual(sugerenciaUnidad("TR"), { tipo: "torre", nombre: "Torre TR", orden: 0 });
  });

  it("acepta tipo, nombre (sin espacios de más) y orden", () => {
    assert.deepEqual(validarUnidad({ tipo: "tramo", nombre: "  Tramo   1 ", orden: 2 }, "TR4", []), { tipo: "tramo", nombre: "Tramo 1", orden: 2 });
    assert.deepEqual(validarUnidad({ tipo: "torre", nombre: "Torre 1" }, "TR1", []), { tipo: "torre", nombre: "Torre 1", orden: 0 });
  });

  it("rechaza tipo, nombre u orden no válidos", () => {
    assert.match(validarUnidad({ tipo: "casa", nombre: "X" }, "TR1", []) as string, /Tipo/);
    assert.match(validarUnidad({ tipo: "torre", nombre: "  " }, "TR1", []) as string, /nombre/);
    assert.match(validarUnidad({ tipo: "torre", nombre: "x".repeat(41) }, "TR1", []) as string, /nombre/);
    assert.match(validarUnidad({ tipo: "torre", nombre: "T", orden: 1.5 }, "TR1", []) as string, /Orden/);
    assert.match(validarUnidad({ tipo: "torre", nombre: "T", orden: 1000 }, "TR1", []) as string, /Orden/);
  });

  it("no deja repetir el nombre de otra unidad (sin importar mayúsculas ni tildes), sí el de la misma", () => {
    const otras = [{ torre: "TR1", nombre: "Torre Única" }];
    assert.match(validarUnidad({ tipo: "torre", nombre: "torre unica" }, "TR2", otras) as string, /Ya hay una unidad llamada «Torre Única» \(código TR1\)/);
    assert.equal(typeof validarUnidad({ tipo: "bloque", nombre: "Torre única" }, "TR1", otras), "object");
  });

  it("ordena por orden, luego por nombre", () => {
    const l = [{ torre: "TR4", nombre: "Tramo 1", orden: 2 }, { torre: "TR2", nombre: "Torre 10", orden: 1 }, { torre: "TR1", nombre: "Torre 2", orden: 1 }];
    assert.deepEqual(ordenarUnidades(l).map((u) => u.torre), ["TR1", "TR2", "TR4"]);
  });
});

describe("unidades constructivas: la lista del panel", () => {
  const unidades = [
    { torre: "TR4", tipo: "tramo" as const, nombre: "Tramo 1", orden: 2 },
    { torre: "TR1", tipo: "torre" as const, nombre: "Torre 1", orden: 1 },
    { torre: "TR9", tipo: "torre" as const, nombre: "Torre 9", orden: 9 },
  ];
  it("agrupa por unidad en su orden y deja los códigos sin unidad al final (las unidades sin pisos no salen)", () => {
    const g = gruposDeUnidad(["TR4", "TR1", "TR", "TR1", "S1"], unidades);
    assert.deepEqual(g.map((x) => [x.clave, x.unidad?.nombre ?? null, x.torres, x.sinUnidad]), [
      ["u:TR1", "Torre 1", ["TR1"], false],
      ["u:TR4", "Tramo 1", ["TR4"], false],
      ["sin", null, ["S1", "TR"], true],
    ]);
  });
  it("sin unidades leídas (falta el bloque 11), un grupo por código como antes", () => {
    assert.deepEqual(gruposDeUnidad(["TR4", "TR1"], null).map((x) => [x.clave, x.sinUnidad]), [["t:TR1", false], ["t:TR4", false]]);
  });
  it("todos con unidad: no hay grupo «Sin unidad»", () => {
    assert.equal(gruposDeUnidad(["TR1"], unidades).some((x) => x.sinUnidad), false);
  });
  it("nombra el piso por su unidad, o por su código si no tiene", () => {
    assert.equal(nombreDePiso("TR1", "S00", unidades), "Torre 1 · S00");
    assert.equal(nombreDePiso("TR", "P01", unidades), "TR · P01");
    assert.equal(nombreDePiso("TR1", "P01", null), "TR1 · P01");
  });
});
