import { test } from "node:test";
import assert from "node:assert/strict";
import { modelosDe, planDesvincular, planMedir, planVincular, sinCantidad } from "./miniVisor";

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
