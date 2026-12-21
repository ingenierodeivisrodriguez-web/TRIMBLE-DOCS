import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { catalogoFamiliasTexto, leerFamiliasBim, mensajeFamiliasBim } from "./familiasBim";

const partidas = [
  { id: "form", numero: "4.1", descripcion: "Formaleta columnas", unidad: "m2" },
  { id: "acero", numero: "4.2", descripcion: "Acero de refuerzo Fy 420 MPa", unidad: "kg" },
  { id: "conc", numero: "4.3", descripcion: "Concreto columnas 3000 PSI", unidad: "m3" },
];
const catalogo = [
  { id: "cat-exc", descripcion: "Excavación manual material común", unidad: "M3" },
  { id: "cat-zap", descripcion: "Concreto zapatas 3000 PSI", unidad: "M3" },
];
const familias = [
  { clase: "IFCCOLUMN", familia: "Columna 40 x 40 cm", elementos: 12, niveles: ["Piso 2"], vinculadas: ["form"] },
  { clase: "IFCWALL", familia: "Muro bloque 12", elementos: 2, niveles: ["Piso 2"], vinculadas: [] },
];
const zapatas = [{ clase: "IFCFOOTING", familia: "Zapata 1200 x 1200 x 450mm", elementos: 8, niveles: ["Cimentación"], vinculadas: [] }];

describe("IA: partidas por familia del modelo (1 a N)", () => {
  it("manda las familias con las partidas que ya tienen, por código y sin precios", () => {
    const m = mensajeFamiliasBim(familias, partidas);
    assert.match(m, /"familia":"F1"/);
    assert.match(m, /"nombre":"Columna 40 x 40 cm"/);
    assert.match(m, /"ya_tiene":\["P1"\]/);
    assert.doesNotMatch(m, /precio|valor/i);
  });

  it("con el presupuesto vacío lo dice en el mensaje en lugar de bloquear", () => {
    assert.match(mensajeFamiliasBim(zapatas, []), /El presupuesto no tiene partidas/);
  });

  it("manda el catálogo como C1, C2… y avisa si está vacío", () => {
    assert.match(catalogoFamiliasTexto(catalogo), /C2 \| Concreto zapatas 3000 PSI \| M3/);
    assert.match(catalogoFamiliasTexto([]), /vacío/);
  });

  it("lee varias partidas del presupuesto por familia, sin las que ya tiene, repetidas ni inventadas", () => {
    const r = leerFamiliasBim(
      JSON.stringify({
        familias: [
          {
            familia: "F1",
            partidas: [
              { codigo: "P1", descripcion: "", unidad: "", motivo: "ya la tiene", cuantia: 0 },
              { codigo: "P2", descripcion: "", unidad: "", motivo: "Acero de la columna", cuantia: 120 },
              { codigo: "P3", descripcion: "", unidad: "", motivo: "Concreto de la columna", cuantia: 50 },
              { codigo: "P3", descripcion: "", unidad: "", motivo: "repetida", cuantia: 0 },
              { codigo: "P9", descripcion: "", unidad: "", motivo: "inventada", cuantia: 0 },
            ],
          },
          { familia: "F1", partidas: [{ codigo: "P2", descripcion: "", unidad: "", motivo: "familia repetida", cuantia: 0 }] },
          { familia: "F2", partidas: [] },
          { familia: "F8", partidas: [{ codigo: "P1", descripcion: "", unidad: "", motivo: "no existe", cuantia: 0 }] },
        ],
      }),
      familias,
      partidas
    );
    assert.deepEqual(r, [
      { familia: 0, fuente: "presupuesto", partida: "acero", descripcion: "Acero de refuerzo Fy 420 MPa", unidad: "kg", motivo: "Acero de la columna", cuantia: 120 },
      { familia: 0, fuente: "presupuesto", partida: "conc", descripcion: "Concreto columnas 3000 PSI", unidad: "m3", motivo: "Concreto de la columna", cuantia: null },
    ]);
  });

  it("sin presupuesto, toma la partida del catálogo y propone nuevas las que no están en ninguna lista", () => {
    const r = leerFamiliasBim(
      JSON.stringify({
        familias: [
          {
            familia: "F1",
            partidas: [
              { codigo: "C1", descripcion: "", unidad: "", motivo: "Excavación de la zapata", cuantia: 0 },
              { codigo: "C2", descripcion: "", unidad: "", motivo: "Concreto de la zapata", cuantia: 0 },
              { codigo: "", descripcion: "Acero de refuerzo para zapata", unidad: "kg", motivo: "Refuerzo", cuantia: 60 },
              { codigo: "C7", descripcion: "", unidad: "", motivo: "inventada", cuantia: 0 },
              { codigo: "X1", descripcion: "Otra", unidad: "M3", motivo: "código raro", cuantia: 0 },
            ],
          },
        ],
      }),
      zapatas,
      [],
      catalogo
    );
    assert.deepEqual(
      r.map((x) => [x.fuente, x.partida, x.descripcion, x.unidad, x.cuantia]),
      [
        ["catalogo", "cat-exc", "Excavación manual material común", "M3", null],
        ["catalogo", "cat-zap", "Concreto zapatas 3000 PSI", "M3", null],
        ["nueva", null, "Acero de refuerzo para zapata", "KG", 60],
      ]
    );
  });

  it("una partida nueva sin unidad o sin descripción, o repetida, se descarta", () => {
    const r = leerFamiliasBim(
      JSON.stringify({
        familias: [
          {
            familia: "F1",
            partidas: [
              { codigo: "", descripcion: "Instalación de guardaescobas", unidad: "", motivo: "sin unidad", cuantia: 0 },
              { codigo: "", descripcion: "", unidad: "ML", motivo: "sin descripción", cuantia: 0 },
              { codigo: "", descripcion: "Instalación de guardaescobas", unidad: "ml", motivo: "Remate del piso", cuantia: 0 },
              { codigo: "", descripcion: "instalación de guardaescobas", unidad: "ML", motivo: "repetida", cuantia: 0 },
            ],
          },
        ],
      }),
      [{ clase: "IFCCOVERING", familia: "Guardaescobas cerámico 8 cm", elementos: 40, niveles: ["Piso 1"], vinculadas: [] }],
      [],
      []
    );
    assert.deepEqual(r, [{ familia: 0, fuente: "nueva", partida: null, descripcion: "Instalación de guardaescobas", unidad: "ML", motivo: "Remate del piso", cuantia: null }]);
  });

  it("descarta una cuantía fuera de rango", () => {
    const r = leerFamiliasBim(JSON.stringify({ familias: [{ familia: "F2", partidas: [{ codigo: "P2", descripcion: "", unidad: "", motivo: "x", cuantia: 5000 }] }] }), familias, partidas);
    assert.equal(r[0].cuantia, null);
  });
});
