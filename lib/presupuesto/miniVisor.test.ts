import { test } from "node:test";
import assert from "node:assert/strict";
import { modelosDe, planDesvincular, planMedir, planVincular, revisarPartida, sinCantidad } from "./miniVisor";

test("vincular la selección añade solo los elementos nuevos y no vuelve a medir los que ya estaban", () => {
  const plan = planVincular(["A", "B", "B", null, "C"], [{ ifcGuid: "B" }]);
  assert.deepEqual(plan.anadir, ["A", "C"]);
  assert.equal(plan.yaEstaban, 1);
  assert.equal(plan.sinGuid, 1);
});

test("desvincular quita solo los elementos de la partida que no tienen avance", () => {
  const plan = planDesvincular(["A", "B", "X", "A"], [
    { ifcGuid: "A", ejecutado: null },
    { ifcGuid: "B", ejecutado: "2026-12-01" },
  ]);
  assert.deepEqual(plan.quitar, ["A"]);
  assert.equal(plan.conAvance, 1);
  assert.equal(plan.ajenos, 1);
});

test("los modelos a cargar van del más usado al menos usado", () => {
  assert.deepEqual(modelosDe([{ modelId: "m2" }, { modelId: "m1" }, { modelId: "m2" }, { modelId: "" }]), ["m2", "m1"]);
});

test("medir de nuevo: cada elemento encontrado toma su cantidad y los demás conservan la suya", () => {
  const vinc = [
    { itemId: "p", ifcGuid: "A", modelId: "m1", cantidad: null, memoria: { piso: "1" } },
    { itemId: "p", ifcGuid: "B", modelId: "m1", cantidad: null, memoria: null },
    { itemId: "p", ifcGuid: "C", modelId: "m2", cantidad: 3, memoria: null, ejecutado: "2026-12-01" },
  ];
  const plan = planMedir(vinc, new Map([["A", 0.25], ["B", null]]));
  assert.deepEqual(plan.upsert, [
    { ifcGuid: "A", modelId: "m1", cantidad: 0.25, memoria: { piso: "1" } },
    { ifcGuid: "B", modelId: "m1", cantidad: null, memoria: null },
  ]);
  assert.equal(plan.sinDato, 1);
  assert.equal(plan.noEncontrados, 1);
  assert.equal(plan.suma, 0.25);
  assert.equal(sinCantidad(vinc), 2);
});

test("versión nueva: los muros que pasaron a columnas ya no están y la cantidad cambia", () => {
  const vinc = [
    { ifcGuid: "M1", modelId: "f1", cantidad: 1.2, ejecutado: null },
    { ifcGuid: "M2", modelId: "f1", cantidad: 1.5, ejecutado: "2026-12-01" },
    { ifcGuid: "C1", modelId: "f1", cantidad: 0.5, ejecutado: null },
    { ifcGuid: "O1", modelId: "f2", cantidad: 2, ejecutado: null },
  ];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.deepEqual(r.faltan, ["M1"]);
  assert.equal(r.faltanConAvance, 1);
  assert.equal(r.guardada, 5.2);
  assert.equal(r.actual, 4.1); // C1 medida 0.6 + M2 ejecutado conserva 1.5 + O1 (modelo sin cargar) 2
  assert.equal(r.cambia, true);
  assert.deepEqual(r.versionesNuevas, ["Estructura.ifc"]);
});

test("versión nueva sin cambios en la partida: no hay alerta", () => {
  const vinc = [{ ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null }];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.equal(r.cambia, false);
  assert.equal(r.actual, 0.6);
});

test("sin medir (partida sin forma de medir) solo cuentan los elementos que faltan", () => {
  const vinc = [{ ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null }];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), null, []);
  assert.equal(r.actual, null);
  assert.equal(r.cambia, false);
});

test("un elemento ejecutado que ya no está se conserva y no deja la alerta encendida", () => {
  const vinc = [
    { ifcGuid: "M2", modelId: "f1", cantidad: 1.5, ejecutado: "2026-12-01" },
    { ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null },
  ];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.equal(r.faltanConAvance, 1);
  assert.equal(r.cambia, false);
});
