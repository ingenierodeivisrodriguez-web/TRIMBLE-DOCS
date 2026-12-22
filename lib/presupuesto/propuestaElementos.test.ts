import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIN_NIVEL_BIM } from "./modeloBim";
import { claveNivel, mismaPalabra, palabrasDe, proponerElementos, type ElementoAProponer } from "./propuestaElementos";

const el = (guid: string, clase: string, nombre: string, nivel: string): ElementoAProponer => ({ guid, modelId: "m1", clase, nombre, nivel });

// A small model: columns on two floors, a beam, the ground slab, a floor slab and a tile finish.
const MODELO = [
  el("c1", "IfcColumn", "Columna:40 x 40 cm:111", "Piso 1"),
  el("c2", "IfcColumn", "Columna:30 x 30 cm:112", "Piso 1"),
  el("c3", "IfcColumn", "Columna:40 x 40 cm:113", "Piso 2"),
  el("v1", "IfcBeam", "Viga:30 x 45:120", "Piso 1"),
  el("s1", "IfcSlab", "Piso:Contrapiso 10 cm:130", "Nivel 0"),
  el("s2", "IfcSlab", "Losa:Entrepiso 12 cm:131", "Piso 1"),
  el("e1", "IfcCovering", "Enchape cerámico 30x30:140", "Piso 1"),
  el("x1", "IfcColumn", "Columna:40 x 40 cm:150", SIN_NIVEL_BIM),
];

describe("elementos propuestos para cada actividad (vínculo actividad ↔ elementos, fase 2)", () => {
  it("las palabras del nombre se comparan sin tildes, en singular o plural", () => {
    assert.deepEqual(palabrasDe("Columnas en concreto de 40"), ["columnas", "concreto"]);
    assert.equal(mismaPalabra("columnas", "columna"), true);
    assert.equal(mismaPalabra("pared", "paredes"), true);
    assert.equal(mismaPalabra("viga", "vigueta"), false);
    assert.equal(claveNivel("PISO 01"), claveNivel("Piso 1"));
  });

  it("cada actividad recibe los elementos de su nombre en el nivel de su grupo", () => {
    const [columnas, contrapiso, enchape] = proponerElementos(
      [
        { id: "columnas", nombre: "columnas", grupos: ["ESTRUCTURA", "PISO 1"] },
        { id: "contrapiso", nombre: "placa contrapiso", grupos: ["ESTRUCTURA", "CIMENTACIÓN"] },
        { id: "enchape", nombre: "enchape", grupos: ["ACABADOS", "PISO 01"] },
      ],
      MODELO,
    );
    // Only the columns on Piso 1, by family.
    assert.equal(columnas.nivel, "Piso 1");
    assert.deepEqual(
      columnas.familias.map((f) => [f.nombre, f.elementos.map((e) => e.ifcGuid)]),
      [["Columna 30 x 30 cm", ["c2"]], ["Columna 40 x 40 cm", ["c1"]]],
    );
    // No group is named like a level of the model: every level counts (and only the ground slab says «contrapiso»).
    assert.equal(contrapiso.nivel, null);
    assert.deepEqual(contrapiso.familias.flatMap((f) => f.elementos.map((e) => e.ifcGuid)), ["s1"]);
    // «PISO 01» is the model's «Piso 1».
    assert.deepEqual(enchape.familias.flatMap((f) => f.elementos.map((e) => e.ifcGuid)), ["e1"]);
  });

  it("no vuelve a proponer lo que ya está ligado a la actividad: lo cuenta", () => {
    const [p] = proponerElementos([{ id: "columnas", nombre: "Columnas", grupos: ["PISO 1"] }], MODELO, new Map([["columnas", new Set(["c1"])]]));
    assert.deepEqual(p.familias.flatMap((f) => f.elementos.map((e) => e.ifcGuid)), ["c2"]);
    assert.equal(p.ligados, 1);
  });

  it("el piso escrito en el nombre no estorba; un nombre que no es del modelo no propone nada", () => {
    const [conPiso, vigas, otra] = proponerElementos(
      [
        { id: "a", nombre: "Columnas piso 1", grupos: ["PISO 1"] },
        { id: "b", nombre: "Viga", grupos: ["Piso 1"] },
        { id: "c", nombre: "Impermeabilización de cubierta", grupos: ["PISO 1"] },
      ],
      MODELO,
    );
    assert.deepEqual(conPiso.familias.flatMap((f) => f.elementos.map((e) => e.ifcGuid)).sort(), ["c1", "c2"]);
    assert.deepEqual(vigas.familias.flatMap((f) => f.elementos.map((e) => e.ifcGuid)), ["v1"]);
    assert.deepEqual(otra.familias, []);
  });
});
