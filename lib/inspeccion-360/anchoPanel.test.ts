import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ANCHO_MINIMO_PANEL, avisoAnchoPanel } from "./anchoPanel";

describe("ancho mínimo del panel del visor", () => {
  it("avisa con el ancho actual cuando el panel es más angosto que el mínimo", () => {
    assert.equal(ANCHO_MINIMO_PANEL, 540);
    assert.equal(avisoAnchoPanel(380.4), "El panel está angosto (380 de 540 px): arrastre su borde derecho hacia la derecha hasta que desaparezca este aviso.");
  });

  it("no avisa con el ancho mínimo o más, ni antes de medir", () => {
    assert.equal(avisoAnchoPanel(540), null);
    assert.equal(avisoAnchoPanel(900), null);
    assert.equal(avisoAnchoPanel(0), null);
    assert.equal(avisoAnchoPanel(Number.NaN), null);
  });
});
