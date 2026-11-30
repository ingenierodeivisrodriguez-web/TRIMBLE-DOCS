import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { configIA } from "./ia";

describe("configuración de la IA desde las variables de Vercel", () => {
  it("con la clave y nada más: Sonnet 5.5, cupo de $ 20.000 al mes y TRM de 4000", () => {
    assert.deepEqual(configIA({ ANTHROPIC_API_KEY: "sk-x" }), { habilitada: true, motivo: "", modelo: "claude-sonnet-5-5", cupoCop: 20000, trm: 4000 });
  });

  it("toma el modelo, el cupo y la TRM que se pongan", () => {
    const c = configIA({ ANTHROPIC_API_KEY: "sk-x", I360_IA_MODELO: "claude-opus-5-5", I360_IA_CUPO_MENSUAL_COP: "50000", PRESUPUESTO_IA_TRM: "3950" });
    assert.deepEqual([c.habilitada, c.modelo, c.cupoCop, c.trm], [true, "claude-opus-5-5", 50000, 3950]);
  });

  it("sin clave, con cupo 0 o con un modelo que no es de Claude, queda apagada con el motivo", () => {
    assert.match(configIA({}).motivo, /ANTHROPIC_API_KEY/);
    assert.equal(configIA({ ANTHROPIC_API_KEY: "sk-x", I360_IA_CUPO_MENSUAL_COP: "0" }).habilitada, false);
    assert.match(configIA({ ANTHROPIC_API_KEY: "sk-x", I360_IA_MODELO: "gemini-3.8-flash" }).motivo, /modelo de Claude/);
  });
});
