import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cantidadConFormula, etiquetaFormula, medir, partesPorElementos, revisarFormulaMedicion, siguienteLetra } from "./actividadElementos";
import { FormulaError } from "./formula";

const registro = (values: Record<string, number>) => ({ id: 1, modelId: "m", values }) as never;

describe("fórmula de cantidad con los datos del elemento", () => {
  it("formaleta de columna: área total menos dos veces el área de sección", () => {
    const f = revisarFormulaMedicion({ expresion: "a - b * 2", variables: { a: "Cotas · Área", B: "Cotas · Área de sección" } });
    assert.deepEqual(f.variables, { A: "Cotas · Área", B: "Cotas · Área de sección" });
    assert.equal(cantidadConFormula(registro({ "Cotas · Área": 5.28, "Cotas · Área de sección": 0.24 }), f), 4.8);
    // Without one of the data there is no quantity (it is reported, not taken as 0).
    assert.equal(cantidadConFormula(registro({ "Cotas · Área": 5.28 }), f), null);
  });

  it("rechaza fórmulas con datos no elegidos, nombres raros o mal escritas", () => {
    assert.throws(() => revisarFormulaMedicion({ expresion: "A * C", variables: { A: "x" } }), FormulaError);
    assert.throws(() => revisarFormulaMedicion({ expresion: "1", variables: { "área": "x" } }), FormulaError);
    assert.throws(() => revisarFormulaMedicion({ expresion: "(A + 2", variables: { A: "x" } }), FormulaError);
    assert.throws(() => revisarFormulaMedicion({ expresion: "A / 0", variables: { A: "x" } }), FormulaError);
    assert.throws(() => revisarFormulaMedicion({ expresion: "", variables: {} }), FormulaError);
  });
});

describe("medir un elemento con propiedad, conteo o fórmula", () => {
  it("usa la fórmula solo cuando la medición es de fórmula, y la muestra con el nombre de cada dato", () => {
    const f = { expresion: "A - B * 2", variables: { A: "Cotas · Área", B: "Cotas · Área de sección" } };
    const r = registro({ "Cotas · Área": 5.28, "Cotas · Área de sección": 0.24 });
    assert.equal(medir(r, "@formula", f), 4.8);
    assert.equal(medir(r, "@formula", null), null);
    assert.equal(medir(r, "Cotas · Área"), 5.28);
    assert.equal(medir(r, "@count"), 1);
    assert.equal(etiquetaFormula(f), "Fórmula A - B * 2 (A = Área, B = Área de sección)");
    assert.equal(siguienteLetra(["A", "C"]), "B");
  });
});

describe("parte de cada partida en una actividad por sus elementos", () => {
  const G = (n: number) => `0${String(n).padStart(21, "A")}`;
  const concreto = [1, 2, 3, 4].map((n) => ({ itemId: "conc", ifcGuid: G(n), cantidad: n === 4 ? 2 : 1 }));
  const actividades = [
    { id: "col1", asignaciones: [{ partida: "conc", pct: 50 }, { partida: "acero", pct: 50 }] },
    { id: "col2", asignaciones: [{ partida: "conc", pct: 50 }] },
    { id: "manual", asignaciones: [{ partida: "conc", pct: 10 }] },
  ];
  const elementos = [
    { actividadId: "col1", ifcGuid: G(1), modelId: "m" },
    { actividadId: "col1", ifcGuid: G(2), modelId: "m" },
    { actividadId: "col2", ifcGuid: G(3), modelId: "m" },
    { actividadId: "col2", ifcGuid: G(4), modelId: "m" },
  ];

  it("reparte una partida entre actividades según la cantidad de sus elementos; las que no tienen elementos conservan su %", () => {
    const r = partesPorElementos(actividades, elementos, concreto);
    assert.deepEqual(
      r.map((p) => [p.actividadId, p.partida, p.pct, p.actual, p.sinElementos]),
      [
        ["col1", "conc", 40, 50, false],
        ["col1", "acero", 0, 50, true],
        ["col2", "conc", 60, 50, false],
      ]
    );
  });

  it("las partidas medidas por conteo reparten por número de elementos", () => {
    const r = partesPorElementos(actividades.slice(0, 2), elementos, concreto, () => true);
    assert.deepEqual(r.filter((p) => p.partida === "conc").map((p) => p.pct), [50, 50]);
  });
});
