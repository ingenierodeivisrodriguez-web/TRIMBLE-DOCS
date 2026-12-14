import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aplicarPartes, cambioDe, claveParte, insertarEnCapitulo, partesDeActividades, tiposDeActividad } from "./partidasActividad";
import { programacionVacia } from "./programacion";
import type { Item } from "./types";

const ea = (actividadId: string, ifcGuid: string) => ({ actividadId, ifcGuid, modelId: "m" });

describe("partidas de las actividades desde sus elementos", () => {
  const actividades = [
    { id: "c1", nombre: "Columnas", asignaciones: [] },
    { id: "c2", nombre: "Columnas ", asignaciones: [{ partida: "concreto", pct: 50 }] },
    { id: "v1", nombre: "Vigas", asignaciones: [{ partida: "acero", pct: 10 }] },
    { id: "x", nombre: "Curado", asignaciones: [{ partida: "concreto", pct: 5 }] },
  ];
  const elementos = [ea("c1", "g1"), ea("c1", "g2"), ea("c2", "g3"), ea("v1", "g4")];

  it("agrupa las actividades con elementos por su nombre", () => {
    assert.deepEqual(tiposDeActividad(actividades, elementos), [
      { nombre: "Columnas", actividadIds: ["c1", "c2"], guids: ["g1", "g2", "g3"] },
      { nombre: "Vigas", actividadIds: ["v1"], guids: ["g4"] },
    ]);
  });

  it("reparte cada partida por la cantidad de sus elementos en cada actividad", () => {
    const enlaces = [
      { itemId: "concreto", ifcGuid: "g1", cantidad: 1 },
      { itemId: "concreto", ifcGuid: "g2", cantidad: 1 },
      { itemId: "concreto", ifcGuid: "g3", cantidad: 3 },
      { itemId: "formaleta", ifcGuid: "g1", cantidad: null },
      { itemId: "formaleta", ifcGuid: "g3", cantidad: null },
    ];
    const partes = partesDeActividades(actividades, elementos, enlaces);
    const de = (a: string, p: string) => partes.find((x) => x.actividadId === a && x.partida === p)!;
    assert.deepEqual([de("c1", "concreto").pct, de("c1", "concreto").actual], [40, null]);
    assert.deepEqual([de("c2", "concreto").pct, de("c2", "concreto").actual], [60, 50]);
    // No quantity yet: by count (1 of 2 elements in each).
    assert.equal(de("c1", "formaleta").pct, 50);
    // The beams have steel typed but none of its elements.
    assert.deepEqual([de("v1", "acero").pct, cambioDe(de("v1", "acero"))], [0, "sobra"]);
    // An activity without elements keeps its typed %.
    assert.equal(partes.some((x) => x.actividadId === "x"), false);
    assert.deepEqual(partes.map(cambioDe).filter((c) => c !== "igual").sort(), ["cambia", "nueva", "nueva", "nueva", "sobra"]);
  });

  it("agrega las nuevas, cambia un % escrito solo si la persona lo acepta y no toca lo demás", () => {
    const prog = { ...programacionVacia("2026-12-14"), actividades: actividades.map((a) => ({ ...a, nodo: "n" })) };
    const partes = partesDeActividades(actividades, elementos, [
      { itemId: "concreto", ifcGuid: "g1", cantidad: 2 },
      { itemId: "concreto", ifcGuid: "g3", cantidad: 2 },
    ]);
    const sinAceptar = aplicarPartes(prog, partes, new Set());
    assert.deepEqual([sinAceptar.nuevas, sinAceptar.cambiadas], [1, 0]);
    assert.deepEqual(sinAceptar.prog.actividades!.find((a) => a.id === "c2")!.asignaciones, [{ partida: "concreto", pct: 50 }]);
    assert.deepEqual(sinAceptar.prog.actividades!.find((a) => a.id === "c1")!.asignaciones, [{ partida: "concreto", pct: 50 }]);
    assert.deepEqual(sinAceptar.prog.actividades!.find((a) => a.id === "v1")!.asignaciones, [{ partida: "acero", pct: 10 }]);

    // 50 → 50: nothing to accept; make c2 differ.
    const otra = partesDeActividades(actividades, elementos, [
      { itemId: "concreto", ifcGuid: "g1", cantidad: 1 },
      { itemId: "concreto", ifcGuid: "g3", cantidad: 3 },
    ]);
    const c2 = otra.find((x) => x.actividadId === "c2")!;
    const aceptado = aplicarPartes(prog, otra, new Set([claveParte(c2)]));
    assert.equal(aceptado.cambiadas, 1);
    assert.deepEqual(aceptado.prog.actividades!.find((a) => a.id === "c2")!.asignaciones, [{ partida: "concreto", pct: 75 }]);
  });
});

describe("partidas nuevas dentro de un capítulo", () => {
  const t = (id: string, nivel: number): Item => ({ id, tipo: "titulo", nivel, descripcion: id });
  const p = (id: string, nivel: number) => ({ id, tipo: "partida", nivel, descripcion: id }) as unknown as Item;

  it("van al final del capítulo, un nivel debajo de su título; sin capítulo, al final", () => {
    const items = [t("A", 0), p("a1", 1), t("A2", 1), p("a21", 2), t("B", 0), p("b1", 1)];
    assert.deepEqual(
      insertarEnCapitulo(items, "A", [p("n", 5)]).map((x) => `${x.id}:${x.nivel}`),
      ["A:0", "a1:1", "A2:1", "a21:2", "n:1", "B:0", "b1:1"]
    );
    assert.deepEqual(insertarEnCapitulo(items, "A2", [p("n", 0)]).map((x) => x.id), ["A", "a1", "A2", "a21", "n", "B", "b1"]);
    assert.deepEqual(insertarEnCapitulo(items, null, [p("n", 3)]).slice(-1).map((x) => `${x.id}:${x.nivel}`), ["n:0"]);
  });
});
