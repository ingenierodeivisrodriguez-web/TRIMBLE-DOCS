import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conLimite, modeloMasUsado } from "./visorIncrustado";

describe("visor 3D de Trimble incrustado", () => {
  it("abre el visor con el modelo que más elementos tiene asociados", () => {
    assert.equal(modeloMasUsado([{ modelId: "a" }, { modelId: "b" }, { modelId: "b" }, { modelId: "" }]), "b");
    assert.equal(modeloMasUsado([]), null);
  });

  it("un paso que el visor nunca responde termina con un mensaje claro", async () => {
    assert.equal(await conLimite(Promise.resolve(7), 50, "no respondió"), 7);
    await assert.rejects(conLimite(new Promise(() => undefined), 20, "El visor no respondió."), /no respondió/);
  });
});
