import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  candidatosRef,
  claveRef,
  compararImportacion,
  diferenciaPct,
  fuenteVigente,
  leerTablaRef,
  rendimientoParaJornada,
  unidadNormal,
  type FilaRefGuardada,
} from "./rendimientosRef";

describe("rendimientos de referencia", () => {
  it("lee la hoja desde su encabezado, con coma decimal y jornada por defecto", () => {
    const hoja = [
      ["RENDIMIENTOS DE MI EMPRESA 2026"],
      [],
      ["Código", "Descripción", "Unidad", "Rendimiento", "Cuadrilla"],
      ["C-01", "Concreto columnas 3000 psi", "M3", "6,5", "1 of + 4 ay"],
      [null, "Formaleta columnas", "m²", 10, ""],
      [null, "Sin rendimiento", "M2", "", ""],
      [null, "Sin unidad", "", 3, ""],
      [null, "Formaleta columnas", "M2", 12, ""],
      [],
    ];
    const r = leerTablaRef(hoja, "Mi empresa");
    assert.equal(r.sinEncabezado, false);
    assert.deepEqual(
      r.filas.map((f) => [f.codigo, f.descripcion, f.unidad, f.rendimiento, f.jornada, f.cuadrilla]),
      [
        ["C-01", "Concreto columnas 3000 psi", "M3", 6.5, 8, "1 of + 4 ay"],
        ["", "Formaleta columnas", "m²", 10, 8, ""],
      ]
    );
    assert.deepEqual(
      r.descartadas.map((d) => d.fila),
      [6, 7, 8]
    );
    assert.equal(leerTablaRef([["a", "b"]], "x").sinEncabezado, true);
  });

  it("une las formas de escribir las unidades", () => {
    assert.equal(unidadNormal("M³"), "m3");
    assert.equal(unidadNormal("mt2"), "m2");
    assert.equal(unidadNormal("M"), "ml");
    assert.equal(unidadNormal("Un."), "und");
    assert.equal(claveRef({ codigo: "", descripcion: "Formaleta  Columnas", unidad: "m²" }), claveRef({ codigo: "", descripcion: "formaleta columnas", unidad: "M2" }));
  });

  it("compara por hora de trabajo y lleva la referencia a la jornada de la partida", () => {
    // 10 m2/día de 8 h = 1,25 m2/h; la partida hace 12 m2 en 8 h = 1,5 m2/h: 20 % más.
    assert.equal(diferenciaPct({ rendimiento: 12, jornada: 8 }, { rendimiento: 10, jornada: 8 }), 20);
    assert.equal(diferenciaPct({ rendimiento: 10, jornada: 8 }, { rendimiento: 12.5, jornada: 10 }), 0);
    assert.equal(rendimientoParaJornada({ rendimiento: 12.5, jornada: 10 }, 8), 10);
  });

  it("al importar separa nuevas, las que cambian y las iguales", () => {
    const g = (descripcion: string, rendimiento: number, activo = true): FilaRefGuardada => ({
      fuente: "F",
      codigo: "",
      descripcion,
      unidad: "M2",
      rendimiento,
      jornada: 8,
      cuadrilla: "",
      clave: claveRef({ codigo: "", descripcion, unidad: "M2" }),
      activo,
    });
    const f = (descripcion: string, rendimiento: number) => ({ fuente: "F", codigo: "", descripcion, unidad: "M2", rendimiento, jornada: 8, cuadrilla: "" });
    const r = compararImportacion([g("Pañete", 15), g("Estuco", 20), g("Pintura", 30, false)], [f("Pañete", 15), f("Estuco", 18), f("Pintura", 30), f("Enchape", 8)]);
    assert.deepEqual(
      r.nuevas.map((x) => x.descripcion),
      ["Enchape"]
    );
    assert.deepEqual(
      r.cambian.map((x) => [x.fila.descripcion, x.antes.rendimiento]),
      [
        ["Estuco", 20],
        ["Pintura", 30],
      ]
    );
    assert.equal(r.iguales, 1);
  });

  it("los candidatos son activos, de la misma unidad y parecidos", () => {
    const tabla = [
      { descripcion: "Formaleta para columnas", unidad: "M2", activo: true },
      { descripcion: "Formaleta para vigas", unidad: "m²", activo: true },
      { descripcion: "Formaleta columnas vieja", unidad: "M2", activo: false },
      { descripcion: "Concreto columnas", unidad: "M3", activo: true },
      { descripcion: "Pintura", unidad: "M2", activo: true },
    ];
    assert.deepEqual(
      candidatosRef({ descripcion: "Formaleta columnas", unidad: "m2" }, tabla, 5).map((x) => x.descripcion),
      ["Formaleta para columnas", "Formaleta para vigas"]
    );
  });

  it("muestra la fuente solo mientras el rendimiento sigue siendo el de la tabla", () => {
    assert.equal(fuenteVigente({ rendimiento: 10, rendimientoRef: { fuente: "Mi empresa", valor: 10 } }), "Mi empresa");
    assert.equal(fuenteVigente({ rendimiento: 11, rendimientoRef: { fuente: "Mi empresa", valor: 10 } }), null);
    assert.equal(fuenteVigente({ rendimiento: 10 }), null);
  });
});
