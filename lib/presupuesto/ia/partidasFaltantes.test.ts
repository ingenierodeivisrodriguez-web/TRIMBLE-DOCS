import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogoFaltantesTexto, leerPartidasFaltantes, MAX_PROPUESTAS_POR_TIPO, mensajePartidasFaltantes } from "./partidasFaltantes";

const presupuesto = [
  { id: "concreto", descripcion: "Concreto 3000 psi columnas", unidad: "M3" },
  { id: "acero", descripcion: "Acero de refuerzo 60000 psi", unidad: "KG" },
];
const catalogo = [{ id: "cat-formaleta", descripcion: "Formaleta columnas", unidad: "M2" }];

describe("IA: partidas que les faltan a las actividades", () => {
  it("manda tipos, presupuesto y catálogo como datos con códigos cortos, sin precios", () => {
    const m = mensajePartidasFaltantes("Edificio de 5 pisos", [{ nombre: "Columnas", clases: ["IFCCOLUMN"], elementos: 24, ejemplos: ["C-40x60"], tiene: ["Concreto 3000 psi columnas"] }], presupuesto);
    assert.match(m, /"tipo":"T1"/);
    assert.match(m, /P2 \| Acero de refuerzo/);
    assert.match(m, /Edificio de 5 pisos/);
    assert.doesNotMatch(m, /precio|valor/i);
    assert.match(catalogoFaltantesTexto(catalogo), /C1 \| Formaleta columnas \| M2/);
  });

  it("lee códigos de las listas, nuevas con descripción y unidad, y descarta lo inventado, repetido o que ya tiene", () => {
    const r = leerPartidasFaltantes(
      JSON.stringify({
        tipos: [
          {
            tipo: "T1",
            partidas: [
              { codigo: "P1", descripcion: "", unidad: "", motivo: "ya la tiene" },
              { codigo: "P2", descripcion: "x", unidad: "x", motivo: "Falta el acero" },
              { codigo: "P2", descripcion: "", unidad: "", motivo: "repetida" },
              { codigo: "C1", descripcion: "", unidad: "", motivo: "Falta formaleta" },
              { codigo: "C9", descripcion: "", unidad: "", motivo: "inventada" },
              { codigo: "", descripcion: "Curado de concreto con antisol", unidad: "m2", motivo: "Curado" },
              { codigo: "", descripcion: "Sin unidad", unidad: "", motivo: "incompleta" },
            ],
          },
          { tipo: "T1", partidas: [{ codigo: "P2", descripcion: "", unidad: "", motivo: "tipo repetido" }] },
          { tipo: "T5", partidas: [] },
        ],
      }),
      2,
      presupuesto,
      catalogo,
      (t) => new Set(t === 0 ? ["concreto"] : [])
    );
    assert.deepEqual(r, [
      {
        tipo: 0,
        partidas: [
          { fuente: "presupuesto", id: "acero", descripcion: "Acero de refuerzo 60000 psi", unidad: "KG", motivo: "Falta el acero" },
          { fuente: "catalogo", id: "cat-formaleta", descripcion: "Formaleta columnas", unidad: "M2", motivo: "Falta formaleta" },
          { fuente: "nueva", id: null, descripcion: "Curado de concreto con antisol", unidad: "M2", motivo: "Curado" },
        ],
      },
    ]);
  });

  it(`propone como máximo ${MAX_PROPUESTAS_POR_TIPO} partidas por tipo`, () => {
    const partidas = Array.from({ length: 10 }, (_, i) => ({ codigo: "", descripcion: `Partida ${i}`, unidad: "UND", motivo: "" }));
    const r = leerPartidasFaltantes(JSON.stringify({ tipos: [{ tipo: "T1", partidas }] }), 1, presupuesto, catalogo);
    assert.equal(r[0].partidas.length, MAX_PROPUESTAS_POR_TIPO);
  });

  it("una respuesta que no es JSON es un error", () => {
    assert.throws(() => leerPartidasFaltantes("hola", 1, presupuesto, catalogo), /no se pudo leer/);
  });
});
