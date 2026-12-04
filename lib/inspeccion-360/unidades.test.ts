import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ordenarUnidades, sugerenciaUnidad, validarUnidad } from "./unidades";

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
