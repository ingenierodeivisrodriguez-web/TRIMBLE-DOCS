import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ElementoBim } from "./modeloBim";
import { actividadesDe4D, actividadesEnCurso, estadoEn, estadosEn, fechasDeElementos, fechasDeVinculados, visual4D } from "./simulacion4d";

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

  it("un elemento ligado a una actividad por IFCGUID toma sus fechas, tenga o no partida", () => {
    // The wall (no scheduled partida) linked to «l»; column 1 also linked to «c2»; an unknown activity is ignored.
    const propios = new Map([["g4", ["l"]], ["g1", ["c2"]], ["g3", ["borrada"]]]);
    const f = fechasDeElementos(e, nivelDe, partidasDe, actividades, propios);
    assert.deepEqual(f.get("m|4"), { inicio: "2026-11-09", fin: "2026-11-13", actividades: ["l"] });
    assert.deepEqual(f.get("m|1"), { inicio: "2026-11-02", fin: "2026-11-20", actividades: ["c2", "c1"] });
    assert.deepEqual(f.get("m|3")?.actividades, ["l"]);
    // Without a GUID it can't be linked.
    assert.equal(f.has("m|5"), false);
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

describe("simulación 4D de la pestaña Programación", () => {
  // Two EDT packages split by level, and a task of the budget's outline (its own partida).
  const tareas = [
    { id: "p1", tipo: "partida" as const, costo: 10, asignaciones: [{ partida: "col", pct: 50, costo: 5 }], ubicacion: [{ columna: "nivel", valor: "Piso 1" }], inicio: "2026-11-02", fin: "2026-11-06" },
    { id: "p2", tipo: "partida" as const, costo: 10, asignaciones: [{ partida: "col", pct: 50, costo: 5 }], ubicacion: [{ columna: "nivel", valor: "Piso 2" }], inicio: "2026-11-16", fin: "2026-11-20" },
    { id: "losa", tipo: "partida" as const, costo: 8, inicio: "2026-11-09", fin: "2026-11-13" },
    { id: "sinFecha", tipo: "partida" as const, costo: 1, asignaciones: [{ partida: "muro", pct: 100, costo: 1 }], inicio: "", fin: "" },
  ];
  const v = (itemId: string, ifcGuid: string, nivel: string | null) => ({ itemId, ifcGuid, modelId: "m", memoria: nivel ? { nivel } : null });

  it("cada elemento vinculado toma las fechas de la actividad de su partida en su ubicación", () => {
    const f = fechasDeVinculados(tareas, [v("col", "g1", "PISO 1"), v("col", "g2", "Piso 2"), v("losa", "g3", null), v("muro", "g4", "Piso 1"), v("col", "g5", "Sótano")]);
    assert.deepEqual(f.get("g1"), { inicio: "2026-11-02", fin: "2026-11-06", actividades: ["p1"], modelId: "m" });
    assert.deepEqual(f.get("g2"), { inicio: "2026-11-16", fin: "2026-11-20", actividades: ["p2"], modelId: "m" });
    assert.deepEqual(f.get("g3"), { inicio: "2026-11-09", fin: "2026-11-13", actividades: ["losa"], modelId: "m" });
    // Its activity has no dates, or no activity is in its place: left out.
    assert.equal(f.has("g4"), false);
    assert.equal(f.has("g5"), false);
  });

  it("un elemento de dos partidas va del primer inicio al último fin", () => {
    const f = fechasDeVinculados(tareas, [v("col", "g1", "Piso 1"), v("losa", "g1", "Piso 1")]);
    assert.deepEqual(f.get("g1"), { inicio: "2026-11-02", fin: "2026-11-13", actividades: ["p1", "losa"], modelId: "m" });
  });

  it("los elementos ligados a una actividad por IFCGUID toman sus fechas aunque la actividad no tenga partidas", () => {
    // «columnas» of PISO 1 made by hand: no partidas, its elements linked to it straight.
    const columnas = { id: "columnas", tipo: "partida" as const, costo: 0, asignaciones: [], inicio: "2026-11-23", fin: "2026-11-27" };
    const propios = [
      { actividadId: "columnas", ifcGuid: "g7", modelId: "m2" },
      // Also of p2's partida, but outside its place: being linked to p2 it counts there too.
      { actividadId: "p2", ifcGuid: "g5", modelId: "m" },
      // Its activity has no dates: left out.
      { actividadId: "sinFecha", ifcGuid: "g8", modelId: "m" },
    ];
    const f = fechasDeVinculados([...tareas, columnas], [v("col", "g5", "Sótano")], propios);
    assert.deepEqual(f.get("g7"), { inicio: "2026-11-23", fin: "2026-11-27", actividades: ["columnas"], modelId: "m2" });
    assert.deepEqual(f.get("g5"), { inicio: "2026-11-16", fin: "2026-11-20", actividades: ["p2"], modelId: "m" });
    assert.equal(f.has("g8"), false);
  });

  it("cómo se ve cada estado en el visor", () => {
    assert.equal(visual4D("hecho", "oculto"), "hecho");
    assert.equal(visual4D("curso", "oculto"), "curso");
    assert.equal(visual4D("pendiente", "oculto"), "oculto");
    assert.equal(visual4D("pendiente", "transparente"), "fantasma");
    assert.equal(visual4D(undefined, "transparente"), "sinProgramar");
  });
});
