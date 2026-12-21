import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ElementoBim } from "./modeloBim";
import { actividadesDe4D, actividadesEnCurso, estadoEn, estadosEn, fechasDeElementos } from "./simulacion4d";

const el = (id: number, clase: string, guid: string | null): ElementoBim => ({ modelId: "m", id, guid, clase, nombre: "", nivelPropio: null, zmin: 0 });

describe("simulación 4D", () => {
  const e = [el(1, "IfcColumn", "g1"), el(2, "IfcColumn", "g2"), el(3, "IfcSlab", "g3"), el(4, "IfcWall", "g4"), el(5, "IfcWall", null)];
  const nivelDe = new Map([
    [e[0], "Piso 1"],
    [e[1], "Piso 2"],
    [e[2], "Piso 2"],
    [e[3], "Piso 1"],
    [e[4], "Piso 1"],
  ]);
  const partidasDe = new Map([
    ["g1", ["col"]],
    ["g2", ["col"]],
    ["g3", ["losa"]],
    ["g4", ["muro"]],
  ]);
  const actividades = [
    { id: "c1", partidas: ["col"], paquetes: ["ESTRUCTURA", "PISO 1"], inicio: "2026-11-02", fin: "2026-11-06" },
    { id: "c2", partidas: ["col"], paquetes: ["ESTRUCTURA", "Piso 2"], inicio: "2026-11-16", fin: "2026-11-20" },
    { id: "l", partidas: ["losa"], paquetes: ["ESTRUCTURA"], inicio: "2026-11-09", fin: "2026-11-13" },
  ];

  it("cada elemento toma la actividad de su partida en su nivel, o la única de la partida", () => {
    const f = fechasDeElementos(e, nivelDe, partidasDe, actividades);
    assert.deepEqual(f.get("m|1"), { inicio: "2026-11-02", fin: "2026-11-06", actividades: ["c1"] });
    assert.deepEqual(f.get("m|2"), { inicio: "2026-11-16", fin: "2026-11-20", actividades: ["c2"] });
    assert.deepEqual(f.get("m|3")?.actividades, ["l"]);
    // A partida that is not scheduled, and an element without partida, stay out.
    assert.equal(f.has("m|4"), false);
    assert.equal(f.has("m|5"), false);
  });

  it("sin actividad en su nivel, toma de la primera a la última de su partida", () => {
    const f = fechasDeElementos([el(9, "IfcColumn", "g9")], new Map(), new Map([["g9", ["col"]]]), actividades);
    assert.deepEqual(f.get("m|9"), { inicio: "2026-11-02", fin: "2026-11-20", actividades: ["c1", "c2"] });
  });

  it("en una fecha: por venir, en ejecución (inicio y fin incluidos) o construido", () => {
    const r = { inicio: "2026-11-02", fin: "2026-11-06" };
    assert.deepEqual(["2026-11-01", "2026-11-02", "2026-11-06", "2026-11-07"].map((d) => estadoEn(d, r)), ["pendiente", "curso", "curso", "hecho"]);
    const { cuenta } = estadosEn("2026-11-10", fechasDeElementos(e, nivelDe, partidasDe, actividades));
    assert.deepEqual(cuenta, { hecho: 1, curso: 1, pendiente: 1 });
  });

  it("las actividades del Gantt: sus partidas (o ella misma sin asignaciones) y los nombres de sus paquetes", () => {
    const filas = [
      { id: "g", tipo: "titulo", descripcion: "ESTRUCTURA", asignaciones: [], ancestros: [], inicio: "2026-11-02", fin: "2026-11-20" },
      { id: "a", tipo: "partida", descripcion: "Columnas piso 1", asignaciones: [{ partida: "col" }, { partida: "acero" }], ancestros: ["g", "p1"], inicio: "2026-11-02", fin: "2026-11-06" },
      { id: "b", tipo: "partida", descripcion: "Losa", asignaciones: [], ancestros: ["g", "x"], inicio: "2026-11-09", fin: "2026-11-13" },
    ];
    const nombres: Record<string, string> = { g: "ESTRUCTURA", p1: "Piso 1" };
    assert.deepEqual(actividadesDe4D(filas, (id) => nombres[id]), [
      { id: "a", nombre: "Columnas piso 1", partidas: ["col", "acero"], paquetes: ["ESTRUCTURA", "Piso 1"], inicio: "2026-11-02", fin: "2026-11-06" },
      { id: "b", nombre: "Losa", partidas: ["b"], paquetes: ["ESTRUCTURA"], inicio: "2026-11-09", fin: "2026-11-13" },
    ]);
  });

  it("en ejecución en una fecha solo cuentan las actividades que tienen elementos del modelo", () => {
    const fechas = fechasDeElementos(e, nivelDe, partidasDe, actividades);
    const conMuro = [...actividades, { id: "m", partidas: ["muro"], paquetes: [], inicio: "2026-11-02", fin: "2026-11-30" }];
    assert.deepEqual(actividadesEnCurso("2026-11-03", conMuro, fechas).map((a) => a.id), ["c1"]);
    assert.deepEqual(actividadesEnCurso("2026-11-10", conMuro, fechas).map((a) => a.id), ["l"]);
    assert.deepEqual(actividadesEnCurso("", conMuro, fechas), []);
  });
});
