import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SIN_NIVEL, type ArchivoLeido, type ElementoLeido } from "../ra/modelo";
import { cruceConPresupuesto, nivelesPorAltura, pasosVisorPropio } from "./modeloBim";
import { resumenPrueba } from "./visorIncrustado";

/** An element with one triangle whose lowest point is at height `y` (relative to the file's origin). */
const el = (guid: string, nivel: string, y: number): ElementoLeido => ({
  guid,
  clase: "IfcColumn",
  nombre: guid,
  nivel,
  archivo: 0,
  piezas: [{ color: [1, 1, 1, 1], posiciones: new Float32Array([0, y, 0, 1, y + 3, 0, 0, y + 3, 1]), normales: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }],
  triangulos: 1,
});

describe("lo que el visor propio lee del modelo", () => {
  it("ordena los niveles de abajo hacia arriba por la altura de sus elementos, sin importar el nombre", () => {
    const a: ArchivoLeido = {
      origen: [0, 100, 0],
      elementos: [el("c3", "PISO 3", 6), el("c1", "PISO 1", 0), el("c1b", "PISO 1", 0.2), el("x", SIN_NIVEL, -5), el("c10", "CUBIERTA", 9), el("c2", "PISO 2", 3)],
    };
    assert.deepEqual(
      nivelesPorAltura([a]).map((n) => [n.nivel, n.elementos, n.cota]),
      [
        ["PISO 1", 2, 100],
        ["PISO 2", 1, 103],
        ["PISO 3", 1, 106],
        ["CUBIERTA", 1, 109],
        [SIN_NIVEL, 1, 95], // always last
      ]
    );
  });

  it("cruza los elementos del modelo con las partidas por su IFCGUID", () => {
    const c = cruceConPresupuesto(
      ["g1", "g2", "g3"],
      [
        { ifcGuid: "g1", itemId: "concreto" },
        { ifcGuid: "g1", itemId: "formaleta" },
        { ifcGuid: "g2", itemId: "concreto" },
        { ifcGuid: "otro", itemId: "acero" }, // in another model
      ]
    );
    assert.deepEqual([c.coinciden, c.partidas], [2, 2]);
    assert.deepEqual(c.porGuid.get("g1"), ["concreto", "formaleta"]);
  });

  it("el resumen de la prueba lleva el título del visor propio", () => {
    const texto = resumenPrueba(pasosVisorPropio(), [], new Date(2026, 11, 10, 8, 0), "Prueba del visor 3D propio (IFC)");
    assert.match(texto, /^Prueba del visor 3D propio \(IFC\) — 10-12-2026 08:00/);
    assert.match(texto, /· Cruce con las partidas del presupuesto/);
    assert.doesNotMatch(texto, /Eventos del visor/); // no events in our own viewer
  });
});
