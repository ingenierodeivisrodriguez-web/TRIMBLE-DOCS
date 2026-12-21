import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leerFamiliasBim, mensajeFamiliasBim } from "./familiasBim";

const partidas = [
  { id: "form", numero: "4.1", descripcion: "Formaleta columnas", unidad: "m2" },
  { id: "acero", numero: "4.2", descripcion: "Acero de refuerzo Fy 420 MPa", unidad: "kg" },
  { id: "conc", numero: "4.3", descripcion: "Concreto columnas 3000 PSI", unidad: "m3" },
];
const familias = [
  { clase: "IFCCOLUMN", familia: "Columna 40 x 40 cm", elementos: 12, niveles: ["Piso 2"], vinculadas: ["form"] },
  { clase: "IFCWALL", familia: "Muro bloque 12", elementos: 2, niveles: ["Piso 2"], vinculadas: [] },
];

describe("IA: partidas por familia del modelo (1 a N)", () => {
  it("manda las familias con las partidas que ya tienen, por código y sin precios", () => {
    const m = mensajeFamiliasBim(familias, partidas);
    assert.match(m, /"familia":"F1"/);
    assert.match(m, /"nombre":"Columna 40 x 40 cm"/);
    assert.match(m, /"ya_tiene":\["P1"\]/);
    assert.doesNotMatch(m, /precio|valor/i);
  });

  it("lee varias partidas por familia, sin las que ya tiene, repetidas ni inventadas", () => {
    const r = leerFamiliasBim(
      JSON.stringify({
        familias: [
          {
            familia: "F1",
            partidas: [
              { partida: "P1", motivo: "ya la tiene", cuantia: 0 },
              { partida: "P2", motivo: "Acero de la columna", cuantia: 120 },
              { partida: "P3", motivo: "Concreto de la columna", cuantia: 50 },
              { partida: "P3", motivo: "repetida", cuantia: 0 },
              { partida: "P9", motivo: "inventada", cuantia: 0 },
            ],
          },
          { familia: "F1", partidas: [{ partida: "P2", motivo: "familia repetida", cuantia: 0 }] },
          { familia: "F2", partidas: [] },
          { familia: "F8", partidas: [{ partida: "P1", motivo: "no existe", cuantia: 0 }] },
        ],
      }),
      familias,
      partidas
    );
    assert.deepEqual(r, [
      { familia: 0, partida: "acero", motivo: "Acero de la columna", cuantia: 120 },
      { familia: 0, partida: "conc", motivo: "Concreto de la columna", cuantia: null },
    ]);
  });

  it("descarta una cuantía fuera de rango", () => {
    const r = leerFamiliasBim(JSON.stringify({ familias: [{ familia: "F2", partidas: [{ partida: "P2", motivo: "x", cuantia: 5000 }] }] }), familias, partidas);
    assert.equal(r[0].cuantia, null);
  });
});
