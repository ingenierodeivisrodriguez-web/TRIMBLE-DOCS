import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cambiosDeDatosPorPartida, cambiosDeReparto, estadoVersiones, faltantesEnModelo, ultimasRevisiones } from "./versionModelo";

const G = (n: number) => `0000000000000000000000`.slice(0, 21) + String.fromCharCode(65 + n);

describe("versión nueva del modelo", () => {
  it("sabe si la versión es la revisada, una nueva o la primera", () => {
    const revisiones = [
      { modelId: "m1", versionId: "v1", revisadoAt: "2026-12-01T10:00:00Z", revisadoPor: "Ana" },
      { modelId: "m1", versionId: "v2", revisadoAt: "2026-12-10T10:00:00Z", revisadoPor: "Ana" },
      { modelId: "m2", versionId: "w1", revisadoAt: "2026-12-05T10:00:00Z", revisadoPor: null },
    ];
    assert.equal(ultimasRevisiones(revisiones).get("m1")?.versionId, "v2");
    const e = estadoVersiones(
      [
        { fileId: "m1", versionId: "v3", nombre: "Estructura" },
        { fileId: "m2", versionId: "w1", nombre: "Arquitectura" },
        { fileId: "m3", versionId: "x1", nombre: "Hidráulica" },
        { fileId: "m4", versionId: "", nombre: "Sin dato" },
      ],
      revisiones
    );
    assert.deepEqual(
      e.map((x) => [x.fileId, x.cambio, x.revisada?.versionId ?? null]),
      [
        ["m1", "nueva", "v2"],
        ["m2", "igual", "w1"],
        ["m3", "primera", null],
        ["m4", "desconocida", null],
      ]
    );
  });

  it("encuentra los vínculos cuyo elemento ya no está, y conserva los que tienen avance", () => {
    const f = faltantesEnModelo(
      new Set(["m1"]),
      new Set([G(0), G(1)]),
      [
        { itemId: "p1", ifcGuid: G(0), modelId: "m1", cantidad: 2 },
        { itemId: "p1", ifcGuid: G(2), modelId: "m1", cantidad: 3 },
        { itemId: "p1", ifcGuid: G(3), modelId: "m1", cantidad: 1, ejecutado: "2026-12-01" },
        // Another model that was not read: not judged.
        { itemId: "p2", ifcGuid: G(9), modelId: "m9", cantidad: 1 },
      ],
      [
        { actividadId: "a1", ifcGuid: G(2), modelId: "m1" },
        { actividadId: "a1", ifcGuid: G(1), modelId: "m1" },
      ]
    );
    assert.deepEqual(f.partidas, [{ itemId: "p1", guids: [G(2)], conAvance: [G(3)] }]);
    assert.deepEqual(f.actividades, [{ actividadId: "a1", guids: [G(2)] }]);
    assert.equal(f.elementos, 2);
  });

  it("avisa cómo cambiaría el reparto de las actividades, sin aplicarlo", () => {
    // Partida p1 with 3 columns of 1 m3: a1 has two (66.67 %), a2 one (33.33 %).
    const vinculos = [
      { itemId: "p1", ifcGuid: G(0), modelId: "m1", cantidad: 1 },
      { itemId: "p1", ifcGuid: G(1), modelId: "m1", cantidad: 1 },
      { itemId: "p1", ifcGuid: G(2), modelId: "m1", cantidad: 1 },
    ];
    const elementosActividad = [
      { actividadId: "a1", ifcGuid: G(0), modelId: "m1" },
      { actividadId: "a1", ifcGuid: G(1), modelId: "m1" },
      { actividadId: "a2", ifcGuid: G(2), modelId: "m1" },
    ];
    const actividades = [
      { id: "a1", asignaciones: [{ partida: "p1", pct: 66.6667 }] },
      { id: "a2", asignaciones: [{ partida: "p1", pct: 33.3333 }] },
    ];
    const sinCambios = cambiosDeReparto(actividades, elementosActividad, vinculos, { partidas: [], actividades: [], elementos: 0 }, new Map());
    assert.deepEqual(sinCambios, []);
    // In the new version one column of a1 is gone and the one of a2 grows to 2 m3.
    const faltan = faltantesEnModelo(new Set(["m1"]), new Set([G(0), G(2)]), vinculos, elementosActividad);
    const c = cambiosDeReparto(actividades, elementosActividad, vinculos, faltan, new Map([[`p1|${G(2)}`, 2]]));
    assert.deepEqual(
      c.map((x) => [x.actividadId, x.antes, x.despues]),
      [
        ["a1", 66.6667, 33.3333],
        ["a2", 33.3333, 66.6667],
      ]
    );
  });
});

it("la versión nueva también avisa las partidas cuyos elementos cambiaron de tipo con el mismo IFCGUID", () => {
  const cols = [{ id: "tipo", label: "Tipo", fuente: "modelo" as const }];
  const elementos = [
    { itemId: "p24", ifcGuid: "A", memoria: { tipo: "IFCWALL" } },
    { itemId: "p24", ifcGuid: "B", memoria: { tipo: "IFCWALL" } },
    { itemId: "p24", ifcGuid: "C", memoria: { tipo: "IFCWALL" } },
    { itemId: "p30", ifcGuid: "D", memoria: { tipo: "IFCSLAB" } },
    { itemId: "p31", ifcGuid: "E", memoria: null },
  ];
  const ahora = new Map([
    ["A", { tipo: "IFCCOLUMN" }],
    ["B", { tipo: "IFCCOLUMN" }],
    ["C", { tipo: "IFCWALL" }],
    ["D", { tipo: "IFCSLAB" }],
    ["E", { tipo: "IFCBEAM" }],
  ]);
  const r = cambiosDeDatosPorPartida(elementos, ahora, cols);
  assert.equal(r.length, 1);
  assert.equal(r[0].itemId, "p24");
  assert.deepEqual(r[0].cambios, [{ columna: "Tipo", antes: "IFCWALL", ahora: "IFCCOLUMN", elementos: 2 }]);
  assert.deepEqual(r[0].guids, ["A", "B"]);
});
