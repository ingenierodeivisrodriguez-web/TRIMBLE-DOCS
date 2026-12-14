import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leerRendimientos, mensajeRendimientos } from "./rendimientos";

const partidas = [
  { descripcion: "Formaleta columnas", unidad: "M2", candidatos: [{ descripcion: "Formaleta madera columnas", fuente: "Mi empresa" }, { descripcion: "Formaleta vigas", fuente: "Mi empresa" }] },
  { descripcion: "Pañete muros", unidad: "M2", candidatos: [{ descripcion: "Pañete liso", fuente: "Mi empresa" }] },
];

describe("IA: emparejar partidas con la tabla de rendimientos", () => {
  it("manda solo descripciones, unidades y fuentes, nunca números de rendimiento", () => {
    const m = mensajeRendimientos(partidas);
    assert.match(m, /"partida":"P1"/);
    assert.match(m, /"referencia":"R2"/);
    assert.doesNotMatch(m, /rendimiento"|jornada|precio/i);
  });

  it("acepta solo renglones de la propia partida y cada partida una vez", () => {
    const r = leerRendimientos(
      JSON.stringify({
        partidas: [
          { partida: "P1", referencia: "R1", motivo: "Mismo trabajo" },
          { partida: "P1", referencia: "R2", motivo: "repetida" },
          { partida: "P2", referencia: "R2", motivo: "no es de esta partida" },
          { partida: "P3", referencia: "R1", motivo: "no existe" },
        ],
      }),
      partidas
    );
    assert.deepEqual(r, [
      { partida: 0, candidato: 0, motivo: "Mismo trabajo" },
      { partida: 1, candidato: null, motivo: "no es de esta partida" },
    ]);
  });
});
