import { test } from "node:test";
import assert from "node:assert/strict";
import { modelosDe, planDesvincular, planVincular } from "./miniVisor";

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
