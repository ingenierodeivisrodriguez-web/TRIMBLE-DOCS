import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clienteVision, clienteVisionGemini, configIA, leerVisionGemini, MARGEN_PENSAMIENTO, type ModelosGemini } from "./ia";

describe("configuración de la IA desde las variables de Vercel", () => {
  it("con la clave de Anthropic y nada más: Sonnet 5.5, cupo de $ 20.000 al mes y TRM de 4000", () => {
    assert.deepEqual(configIA({ ANTHROPIC_API_KEY: "sk-x" }), { habilitada: true, motivo: "", proveedor: "anthropic", modelo: "claude-sonnet-5-5", cupoCop: 20000, trm: 4000 });
  });

  it("toma el modelo, el cupo y la TRM que se pongan", () => {
    const c = configIA({ ANTHROPIC_API_KEY: "sk-x", I360_IA_MODELO: "claude-opus-5-5", I360_IA_CUPO_MENSUAL_COP: "50000", PRESUPUESTO_IA_TRM: "3950" });
    assert.deepEqual([c.habilitada, c.modelo, c.cupoCop, c.trm], [true, "claude-opus-5-5", 50000, 3950]);
  });

  it("solo con la clave de Gemini usa Gemini: el modelo de Presupuesto si es de Gemini, si no gemini-3.8-flash", () => {
    const sola = configIA({ GEMINI_API_KEY: "g-x" });
    assert.deepEqual([sola.habilitada, sola.proveedor, sola.modelo], [true, "google", "gemini-3.8-flash"]);
    assert.equal(configIA({ GEMINI_API_KEY: "g-x", PRESUPUESTO_IA_MODELO: "gemini-3.5-flash-lite" }).modelo, "gemini-3.5-flash-lite");
    assert.equal(configIA({ GOOGLE_API_KEY: "g-x" }).proveedor, "google");
  });

  it("con las dos claves prefiere Claude, salvo que I360_IA_MODELO pida un modelo de Gemini", () => {
    assert.equal(configIA({ ANTHROPIC_API_KEY: "sk-x", GEMINI_API_KEY: "g-x" }).proveedor, "anthropic");
    const g = configIA({ ANTHROPIC_API_KEY: "sk-x", GEMINI_API_KEY: "g-x", I360_IA_MODELO: "gemini-4-argon" });
    assert.deepEqual([g.proveedor, g.modelo], ["google", "gemini-4-argon"]);
  });

  it("sin clave, con cupo 0, con un modelo raro o sin la clave del modelo pedido, queda apagada con el motivo", () => {
    assert.match(configIA({}).motivo, /GEMINI_API_KEY o ANTHROPIC_API_KEY/);
    assert.equal(configIA({ GEMINI_API_KEY: "g-x", I360_IA_CUPO_MENSUAL_COP: "0" }).habilitada, false);
    assert.match(configIA({ GEMINI_API_KEY: "g-x", I360_IA_MODELO: "gpt-9" }).motivo, /Claude o de Gemini/);
    assert.match(configIA({ GEMINI_API_KEY: "g-x", I360_IA_MODELO: "claude-sonnet-5-5" }).motivo, /falta ANTHROPIC_API_KEY/);
    assert.equal(clienteVision({}, configIA({})), null);
  });
});

describe("Gemini mirando las vistas", () => {
  const peticion = { sistema: "Eres inspector", texto: "Elementos: 1 Muro", imagenes: [{ etiqueta: "Vista 1", base64: "QUJD" }], esquema: { type: "object" }, maxTokens: 1000 };

  it("manda el texto, cada vista con su rótulo, el esquema y espacio para pensar; cobra lo pensado como salida", async () => {
    let pedido: unknown;
    const falso: ModelosGemini = {
      async generateContent(p) {
        pedido = p;
        return { text: '{"elementos":[]}', usageMetadata: { promptTokenCount: 2000, candidatesTokenCount: 300, thoughtsTokenCount: 700 }, candidates: [{ finishReason: "STOP" }] } as never;
      },
    };
    const r = await clienteVisionGemini("g-x", "gemini-3.8-flash", null, falso).analizar(peticion);
    const p = pedido as { model: string; contents: { parts: Record<string, unknown>[] }[]; config: Record<string, unknown> };
    assert.equal(p.model, "gemini-3.8-flash");
    assert.deepEqual(p.contents[0].parts, [{ text: "Elementos: 1 Muro" }, { text: "Vista 1" }, { inlineData: { mimeType: "image/jpeg", data: "QUJD" } }]);
    assert.deepEqual([p.config.systemInstruction, p.config.responseJsonSchema, p.config.maxOutputTokens], ["Eres inspector", { type: "object" }, 1000 + MARGEN_PENSAMIENTO]);
    assert.deepEqual(r, { texto: '{"elementos":[]}', modelo: "gemini-3.8-flash", rechazo: null, tokens: [{ modelo: "gemini-3.8-flash", entrada: 2000, salida: 1000, cacheEscritura: 0, cacheLectura: 0 }] });
  });

  it("un bloqueo de seguridad o una respuesta cortada no deja texto y dice por qué", () => {
    assert.equal(leerVisionGemini({ promptFeedback: { blockReason: "SAFETY" } }, "m").rechazo, "SAFETY");
    assert.equal(leerVisionGemini({ text: '{"elem', candidates: [{ finishReason: "MAX_TOKENS" }] }, "m").texto, null);
  });
});
