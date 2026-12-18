import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { esArchivoBim, extension } from "./archivosBim";

describe("archivos BIM del explorador", () => {
  it("reconoce modelos sin importar mayúsculas", () => {
    assert.equal(esArchivoBim("CIRCUITOS TR2.rvt"), true);
    assert.equal(esArchivoBim("Torre 1.IFC"), true);
    assert.equal(esArchivoBim("coordinación.trb"), true);
  });
  it("deja fuera planos, imágenes y archivos sin extensión", () => {
    assert.equal(esArchivoBim("casa rodante nivelpromo HastaLoma.png"), false);
    assert.equal(esArchivoBim("plano.pdf"), false);
    assert.equal(esArchivoBim("LEEME"), false);
    assert.equal(extension(".ifc"), "");
  });
});
