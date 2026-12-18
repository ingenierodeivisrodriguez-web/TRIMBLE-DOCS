import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { campoParaPartida, candidatos, nivelesDeReferencia, planDeVinculo, resumenGrupos } from "./candidatosBim";
import type { ElementoBim } from "./modeloBim";
import { CONTEO } from "./types";

const el = (guid: string, clase: string, nombre = ""): ElementoBim => ({ modelId: "m1", id: guid.charCodeAt(0), guid, clase, nombre, nivelPropio: null, zmin: 0 });
// Floor 01: a wall of masonry (linked), two pipes and a toilet without partida; floor 02: a pipe without partida.
const E = [el("W", "IfcWall"), el("P1", "IfcPipeSegment", "PVC 4"), el("P2", "IfcPipeSegment", "PVC 2"), el("S", "IfcSanitaryTerminal", "Sanitario"), el("Q", "IfcPipeSegment")];
const nivelDe = new Map(E.map((e) => [e, e.guid === "Q" ? "PISO 02" : "PISO 01"] as const));
const niveles = ["PISO 01", "PISO 02"];
const partidasDe = new Map([["W", ["mam"]]]);

describe("Asistente de la Programación: elementos del modelo para una actividad sin vínculo (fase 4)", () => {
  it("toma los niveles donde están los elementos de las otras actividades del grupo", () => {
    assert.deepEqual(nivelesDeReferencia(E, nivelDe, niveles, new Set(["W"])), ["PISO 01"]);
    assert.deepEqual(nivelesDeReferencia(E, nivelDe, niveles, new Set()), []);
  });

  it("agrupa por tipo solo los elementos sin partida de esos niveles", () => {
    const g = candidatos(E, nivelDe, niveles, partidasDe, ["PISO 01"]);
    assert.deepEqual(
      g.map((x) => [x.clase, x.elementos, x.miembros.map((m) => m.guid)]),
      [
        ["IfcPipeSegment", 2, ["P1", "P2"]],
        ["IfcSanitaryTerminal", 1, ["S"]],
      ],
    );
    assert.equal(resumenGrupos(g), "2 PipeSegment, 1 SanitaryTerminal");
  });

  it("solo vincula a partidas de la actividad, cada elemento una vez, y cuenta los grupos que quedan sin partida", () => {
    const g = candidatos(E, nivelDe, niveles, partidasDe, ["PISO 01"]);
    const plan = planDeVinculo(
      [
        { grupo: 0, partida: "tub", motivo: "Tubería sanitaria" },
        { grupo: 1, partida: "otra", motivo: "No es de esta actividad" },
        { grupo: 5, partida: "tub", motivo: "Grupo que no existe" },
      ],
      g,
      new Set(["tub", "apa"]),
    );
    assert.equal(plan.total, 2);
    assert.equal(plan.sinPartida, 1);
    assert.deepEqual(plan.porPartida.get("tub")?.map((m) => m.guid), ["P1", "P2"]);
    assert.deepEqual(plan.motivos.get("tub"), ["Tubería sanitaria"]);
  });

  it("mide con la forma de medir de la partida, o con la propiedad que va con su unidad", () => {
    const campos = [{ key: "Dims.Length", label: "Dimensiones · Length", unit: "m", count: 3 }];
    assert.deepEqual(campoParaPartida({ itemId: "x", campo: "Dims.Length", campoLabel: "Largo", unidad: "m", formula: null }, "ML", campos), { campo: "Dims.Length", formula: null, nuevo: false });
    assert.deepEqual(campoParaPartida(null, "ML", campos), { campo: "Dims.Length", formula: null, nuevo: true });
    assert.deepEqual(campoParaPartida(null, "UND", campos), { campo: CONTEO, formula: null, nuevo: true });
    assert.equal(campoParaPartida(null, "M3", campos), null);
  });
});
