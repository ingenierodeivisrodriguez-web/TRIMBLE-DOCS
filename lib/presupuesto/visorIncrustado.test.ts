import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { conLimite, modeloMasUsado, pasosIniciales, resumenPrueba } from "./visorIncrustado";

describe("prueba del visor 3D incrustado", () => {
  it("abre el visor con el modelo que más elementos tiene asociados", () => {
    assert.equal(modeloMasUsado([{ modelId: "a" }, { modelId: "b" }, { modelId: "b" }, { modelId: "" }]), "b");
    assert.equal(modeloMasUsado([]), null);
  });

  it("un paso que el visor nunca responde termina con un mensaje claro", async () => {
    assert.equal(await conLimite(Promise.resolve(7), 50, "no respondió"), 7);
    await assert.rejects(conLimite(new Promise(() => undefined), 20, "El visor no respondió en 45 segundos."), /no respondió en 45 segundos/);
  });

  it("el resumen para pegar dice cada paso, los eventos y la fecha DD-MM-AAAA, nunca la sesión", () => {
    const pasos = pasosIniciales().map((p) =>
      p.clave === "conectar" ? { ...p, estado: "ok" as const, detalle: "Conectado." } : p.clave === "color" ? { ...p, estado: "error" as const, detalle: "No permitido" } : p
    );
    const texto = resumenPrueba(pasos, ["embed.session.invalid", "embed.session.invalid", "viewer.onModelStateChanged"], new Date(2026, 11, 10, 9, 5));
    assert.match(texto, /^Prueba del visor 3D incrustado \(Presupuesto\) — 10-12-2026 09:05/);
    assert.match(texto, /✓ Conectar con el visor incrustado: Conectado\./);
    assert.match(texto, /✗ Pintar elementos: No permitido/);
    assert.match(texto, /· Tomar una foto del visor$/m);
    assert.match(texto, /Eventos del visor: embed\.session\.invalid, viewer\.onModelStateChanged$/);
    assert.equal(pasosIniciales().length, 10);
  });
});
