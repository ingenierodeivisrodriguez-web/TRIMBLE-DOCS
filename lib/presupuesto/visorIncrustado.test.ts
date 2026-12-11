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

describe("modelos del proyecto para el visor de la programación", () => {
  it("muestra primero los que tienen asociados y luego los demás del proyecto, sin repetir", async () => {
    const { unirModelos } = await import("./visorIncrustado");
    const r = unirModelos(
      [{ fileId: "e1", versionId: "v1", nombre: "trespisosestructura.rvt", elementos: 95, esIfc: false }],
      [{ id: "e1", name: "trespisosestructura.rvt" }, { id: "h1", name: "Hidrosanitario.ifc", versionId: "v9" }, { id: "a1", name: "Arquitectura.rvt" }, { id: "h1", name: "Hidrosanitario.ifc" }]
    );
    assert.deepEqual(r.map((m) => [m.nombre, m.elementos]), [["trespisosestructura.rvt", 95], ["Arquitectura.rvt", 0], ["Hidrosanitario.ifc", 0]]);
    assert.equal(r[2].esIfc, true);
  });
});
