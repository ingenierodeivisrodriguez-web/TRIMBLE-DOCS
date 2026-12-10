import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leerPartidasBim, mensajePartidasBim } from "./partidasBim";

const partidas = [
  { id: "losa", numero: "2.1", descripcion: "Concreto losa de entrepiso", unidad: "m3" },
  { id: "muro", numero: "3.1", descripcion: "Mampostería en bloque", unidad: "m2" },
];

describe("IA: partidas para elementos del modelo sin partida", () => {
  it("manda grupos y partidas como datos con códigos cortos, sin precios", () => {
    const m = mensajePartidasBim([{ clase: "IFCSLAB", elementos: 8, niveles: ["Piso 1"], ejemplos: ["Losa 12 cm"] }], partidas);
    assert.match(m, /"grupo":"G1"/);
    assert.match(m, /"codigo":"P2"/);
    assert.doesNotMatch(m, /precio|valor/i);
  });

  it("lee solo partidas de la lista, cada grupo una vez, y deja sin partida lo demás", () => {
    const r = leerPartidasBim(
      JSON.stringify({
        grupos: [
          { grupo: "G1", partida: "P1", motivo: "Son losas" },
          { grupo: "G1", partida: "P2", motivo: "repetido" },
          { grupo: "G2", partida: "P9", motivo: "inventada" },
          { grupo: "G3", partida: "", motivo: "Ninguna" },
          { grupo: "G7", partida: "P1", motivo: "no existe" },
        ],
      }),
      3,
      partidas
    );
    assert.deepEqual(r, [
      { grupo: 0, partida: "losa", motivo: "Son losas" },
      { grupo: 1, partida: null, motivo: "inventada" },
      { grupo: 2, partida: null, motivo: "Ninguna" },
    ]);
  });
});
