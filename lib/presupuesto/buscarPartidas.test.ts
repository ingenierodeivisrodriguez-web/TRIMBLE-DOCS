import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { avisoFuentes, coincide, opcionesBuscador } from "./buscarPartidas";

const presupuesto = [
  { id: "p1", numero: "4.1", descripcion: "Formaleta columnas", unidad: "m2" },
  { id: "p2", numero: "4.2", descripcion: "Concreto columnas 3000 PSI", unidad: "m3" },
];
const catalogo = [
  { id: "c1", descripcion: "Pañete muros interiores", unidad: "M2" },
  { id: "c2", descripcion: "Concreto zapatas 3000 PSI", unidad: "M3" },
  { id: "c3", descripcion: "Excavación manual zapatas", unidad: "M3" },
];
const nada = { presupuesto: new Set<string>(), catalogo: new Set<string>() };

describe("Buscador de partidas del paso 2", () => {
  it("busca por todas las palabras, sin importar tildes ni mayúsculas", () => {
    assert.equal(coincide(catalogo[2], "excavacion ZAPATA"), true);
    assert.equal(coincide(catalogo[2], "excavación columna"), false);
    assert.equal(coincide(presupuesto[0], "4.1"), true);
  });

  it("sin texto: todo el presupuesto y primero las del catálogo que se parecen a la familia", () => {
    const r = opcionesBuscador("", presupuesto, catalogo, nada, "Zapata 1200 x 1200 x 450mm");
    assert.deepEqual(r.presupuesto.map((p) => p.id), ["p1", "p2"]);
    assert.deepEqual(r.catalogo.map((c) => c.id), ["c2", "c3", "c1"]);
    assert.equal(r.crear, null);
  });

  it("con texto: filtra las dos listas y ofrece crear la partida nueva con ese texto", () => {
    const r = opcionesBuscador(" concreto ", presupuesto, catalogo, nada, "Columna");
    assert.deepEqual(r.presupuesto.map((p) => p.id), ["p2"]);
    assert.deepEqual(r.catalogo.map((c) => c.id), ["c2"]);
    assert.equal(r.crear, "concreto");
  });

  it("deja por fuera las que la familia ya tiene o ya están propuestas", () => {
    const r = opcionesBuscador("", presupuesto, catalogo, { presupuesto: new Set(["p1"]), catalogo: new Set(["c2"]) }, "Zapata");
    assert.deepEqual(r.presupuesto.map((p) => p.id), ["p2"]);
    assert.deepEqual(r.catalogo.map((c) => c.id), ["c3", "c1"]);
  });

  it("el aviso depende de dónde hay partidas", () => {
    assert.equal(avisoFuentes(3, 10), "");
    assert.match(avisoFuentes(0, 10), /Buscando en el Listado Maestro/);
    assert.match(avisoFuentes(0, 0), /La IA propondrá actividades nuevas/);
  });
});
