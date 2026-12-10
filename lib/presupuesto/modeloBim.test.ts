import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { asignarNiveles, ElementoBim, elementosDeFila, esElementoFisico, filasDeElementos, gruposSinPartida, nivelDePropiedades, repartoPorNiveles, resumenParaIA, selectorDe, SIN_NIVEL_BIM } from "./modeloBim";

const el = (id: number, clase: string, zmin: number | null, nivelPropio: string | null = null, guid: string | null = `g${id}`): ElementoBim => ({
  modelId: "m",
  id,
  guid,
  clase,
  nombre: `${clase} ${id}`,
  nivelPropio,
  zmin,
});

describe("modelos BIM para la IA de la programación", () => {
  it("lee el nivel de las propiedades de Revit, la más explícita primero", () => {
    assert.equal(nivelDePropiedades([{ properties: [{ name: "Base Constraint", value: "Nivel 1" }, { name: "Reference_Level", value: "PISO 2" }] }]), "PISO 2");
    assert.equal(nivelDePropiedades([{ properties: [{ name: "Restricción de base", value: "Nivel 1" }] }]), "Nivel 1");
    assert.equal(nivelDePropiedades([{ properties: [{ name: "Volumen", value: 3 }] }]), null);
  });

  it("deja fuera los contenedores del modelo (proyecto, niveles, grupos)", () => {
    assert.deepEqual(["IFCWALL", "IFCSLAB", "IFCBUILDINGSTOREY", "IFCGROUP", "IFCPROJECT", "IfcSite", "IfcColumn"].map(esElementoFisico), [true, true, false, false, false, false, true]);
  });

  it("con niveles en las propiedades, los ordena de abajo hacia arriba por altura", () => {
    const e = [el(1, "IfcColumn", 3.1, "PISO 2"), el(2, "IfcColumn", 0, "PISO 1"), el(3, "IfcSlab", 6, "CUBIERTA"), el(4, "IfcWall", null, null)];
    const r = asignarNiveles(e);
    assert.equal(r.origen, "propiedades");
    assert.deepEqual(r.niveles, ["PISO 1", "PISO 2", "CUBIERTA", SIN_NIVEL_BIM]);
  });

  it("sin niveles en el modelo, agrupa por la altura donde empieza cada elemento", () => {
    // Footings at -1.0, columns and slab of floor 1 from 0 to 0.3, floor 2 at 3.0 and 3.05.
    const e = [el(1, "IfcFooting", -1), el(2, "IfcColumn", 0), el(3, "IfcSlab", 0.3), el(4, "IfcColumn", 3), el(5, "IfcBeam", 3.05), el(6, "IfcWall", null)];
    const r = asignarNiveles(e);
    assert.equal(r.origen, "altura");
    assert.deepEqual(r.niveles, ["NIVEL 1 (cota -1.00)", "NIVEL 2 (cota 0.00)", "NIVEL 3 (cota 3.00)", SIN_NIVEL_BIM]);
    assert.equal(r.nivelDe.get(e[2]), "NIVEL 2 (cota 0.00)");
    assert.equal(r.nivelDe.get(e[4]), "NIVEL 3 (cota 3.00)");
  });

  it("el resumen para la IA da, por nivel, las partidas con sus elementos y cantidades, y lo que no tiene partida por tipo", () => {
    const e = [el(1, "IfcColumn", 0, "PISO 1"), el(2, "IfcColumn", 0, "PISO 1"), el(3, "IfcSlab", 2.8, "PISO 1"), el(4, "IfcColumn", 3, "PISO 2")];
    const { niveles, nivelDe } = asignarNiveles(e);
    const filas = resumenParaIA(e, niveles, nivelDe, [
      { ifcGuid: "g1", itemId: "concreto", cantidad: 0.5 },
      { ifcGuid: "g2", itemId: "concreto", cantidad: 0.5 },
      { ifcGuid: "g4", itemId: "concreto", cantidad: 0.45 },
    ]);
    assert.deepEqual(
      filas.map((f) => [f.nivel, f.partida, f.clase, f.elementos, f.cantidad]),
      [
        ["PISO 1", "concreto", "IfcColumn", 2, 1],
        ["PISO 1", null, "IfcSlab", 1, null],
        ["PISO 2", "concreto", "IfcColumn", 1, 0.45],
      ]
    );
  });

  it("agrupa por tipo los elementos sin partida, con sus niveles y ejemplos", () => {
    const e = [el(1, "IfcSlab", 3, "PISO 2"), el(2, "IfcSlab", 0, "PISO 1"), el(3, "IfcWall", 0, "PISO 1"), el(4, "IfcSlab", 0, "PISO 1", null)];
    const r = asignarNiveles(e);
    const g = gruposSinPartida(e, r.niveles, r.nivelDe, new Map([["g3", ["p1"]]]));
    assert.equal(g.length, 1);
    assert.equal(g[0].clase, "IfcSlab");
    assert.equal(g[0].elementos, 2);
    assert.deepEqual(g[0].niveles, ["PISO 1", "PISO 2"]);
    assert.deepEqual(g[0].miembros.map((x) => x.guid), ["g1", "g2"]);
  });

  it("reparte cada partida por nivel según su cantidad, o por número de elementos si no mide", () => {
    const e = [el(1, "IfcColumn", 0, "PISO 1"), el(2, "IfcColumn", 0, "PISO 1"), el(3, "IfcColumn", 3, "PISO 2"), el(4, "IfcSlab", 3, "PISO 2"), el(5, "IfcSlab", 6, "PISO 3")];
    const r = asignarNiveles(e);
    const asociados = [
      { ifcGuid: "g1", itemId: "col", cantidad: 1 },
      { ifcGuid: "g2", itemId: "col", cantidad: 1 },
      { ifcGuid: "g3", itemId: "col", cantidad: 2 },
      { ifcGuid: "g4", itemId: "losa", cantidad: null },
      { ifcGuid: "g5", itemId: "losa", cantidad: null },
    ];
    const { ubicaciones, sinElementos } = repartoPorNiveles(e, r.niveles, r.nivelDe, asociados, ["col", "losa", "pintura"]);
    assert.deepEqual(ubicaciones, [
      { valor: "PISO 1", pcts: { col: 50 } },
      { valor: "PISO 2", pcts: { col: 50, losa: 50 } },
      { valor: "PISO 3", pcts: { losa: 50 } },
    ]);
    assert.deepEqual(sinElementos, ["pintura"]);
  });

  it("une la tabla y el visor: elementos de un renglón y renglones de lo seleccionado", () => {
    const e = [el(1, "IfcSlab", 0, "PISO 1"), el(2, "IfcSlab", 3, "PISO 2"), el(3, "IfcWall", 0, "PISO 1"), el(4, "IfcColumn", 0, "PISO 1")];
    const r = asignarNiveles(e);
    const partidasDe = new Map([["g1", ["losa"]], ["g2", ["losa"]], ["g4", ["col", "acero"]]]);
    const filas = resumenParaIA(e, r.niveles, r.nivelDe, [
      { ifcGuid: "g1", itemId: "losa", cantidad: 1 },
      { ifcGuid: "g2", itemId: "losa", cantidad: 1 },
      { ifcGuid: "g4", itemId: "col", cantidad: 1 },
      { ifcGuid: "g4", itemId: "acero", cantidad: 1 },
    ]);
    const losaPiso1 = filas.find((f) => f.nivel === "PISO 1" && f.partida === "losa")!;
    assert.deepEqual(elementosDeFila(e, losaPiso1, r.nivelDe, partidasDe).map((x) => x.id), [1]);
    const muros = filas.find((f) => f.partida === null)!;
    assert.deepEqual(elementosDeFila(e, muros, r.nivelDe, partidasDe).map((x) => x.id), [3]);
    // A column in two partidas lights both rows; a slab of floor 2 only its own.
    assert.deepEqual(filasDeElementos(filas, [e[3]], r.nivelDe, partidasDe).map((i) => filas[i].partida).sort(), ["acero", "col"]);
    assert.deepEqual(filasDeElementos(filas, [e[1]], r.nivelDe, partidasDe).map((i) => `${filas[i].nivel} ${filas[i].partida}`), ["PISO 2 losa"]);
    assert.deepEqual(selectorDe([e[0], e[2]]), { modelObjectIds: [{ modelId: "m", objectRuntimeIds: [1, 3] }] });
  });
});
