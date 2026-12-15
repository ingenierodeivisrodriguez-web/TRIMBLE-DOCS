import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { memoryStore } from "./store";
import { MAX_ELEMENTOS_VISTA, modelosDeVista, PREFIJO_PUNTO, puntoDeVista, validarVista } from "./vistas";
import { pedirVista, tomarVista } from "./vistasServicio";

const P = "BUJGfcZ3AEI";
const ANA: Caller = { id: "ana1", name: "Ana Residente", isAdmin: false };
const LUIS: Caller = { id: "luis2", name: "Luis Inspector", isAdmin: false };
const G = (n: number) => `0${String(n).padStart(21, "A")}`;

describe("resaltar en el modelo 3D · el pedido", () => {
  it("valida los elementos, quita los repetidos y recorta el título", () => {
    const v = validarVista({ titulo: `  ${"x".repeat(250)}`, elementos: [{ modelId: "m1", guid: G(1) }, { modelId: "m1", guid: G(1) }, { modelId: "m2", guid: G(1) }] });
    assert.ok(typeof v !== "string");
    assert.deepEqual([v.titulo.length, v.elementos], [200, [{ modelId: "m1", guid: G(1) }, { modelId: "m2", guid: G(1) }]]);
    assert.match(validarVista({ elementos: [] }) as string, /No hay elementos/);
    assert.match(validarVista({ elementos: [{ modelId: "m1" }] }) as string, /no es válido/);
    assert.match(validarVista({ elementos: Array.from({ length: MAX_ELEMENTOS_VISTA + 1 }, (_, i) => ({ modelId: "m", guid: `g${i}` })) }) as string, /Máximo 5\.000/);
  });

  it("el visor se abre con el modelo que tiene más elementos; el panel carga los demás", () => {
    assert.deepEqual(modelosDeVista([{ modelId: "b", guid: "1" }, { modelId: "a", guid: "2" }, { modelId: "a", guid: "3" }, { modelId: "c", guid: "4" }]), ["a", "b", "c"]);
  });
});

describe("resaltar en el modelo 3D · servicio", () => {
  it("cada persona toma su pedido una sola vez; uno nuevo reemplaza al anterior; el de otra persona no se mezcla", async () => {
    const store = memoryStore();
    let ahora = new Date("2026-12-09T15:00:00Z");
    const ctx = (caller: Caller) => ({ projectId: P, caller, store, deps: {}, ahora: () => ahora });
    assert.deepEqual(await pedirVista(ctx(ANA), { titulo: "Lo marcado", elementos: [{ modelId: "m1", guid: G(1) }] }), { elementos: 1, modelos: ["m1"] });
    await pedirVista(ctx(ANA), { titulo: "Avanzaron", elementos: [{ modelId: "m2", guid: G(2) }, { modelId: "m1", guid: G(3) }, { modelId: "m2", guid: G(4) }] });
    assert.deepEqual(await tomarVista(ctx(LUIS)), { vista: null });
    ahora = new Date("2026-12-09T15:10:00Z");
    const r = await tomarVista(ctx(ANA));
    assert.deepEqual([r.vista?.titulo, r.vista?.elementos.length], ["Avanzaron", 3]);
    assert.deepEqual(await tomarVista(ctx(ANA)), { vista: null });
  });

  it("un pedido de hace más de 30 minutos ya no se resalta; un cuerpo inválido es un error 400", async () => {
    const store = memoryStore();
    let ahora = new Date("2026-12-09T15:00:00Z");
    const ctx = { projectId: P, caller: ANA, store, deps: {}, ahora: () => ahora };
    await pedirVista(ctx, { elementos: [{ modelId: "m1", guid: G(1) }] });
    ahora = new Date("2026-12-09T15:31:00Z");
    assert.deepEqual(await tomarVista(ctx), { vista: null });
    await assert.rejects(pedirVista(ctx, { elementos: "nada" }), (e: Error & { status?: number }) => e.status === 400 && /No hay elementos/.test(e.message));
  });
});

describe("abrir un punto desde la programación (rediseño de Programación, fase 6)", () => {
  it("el título «Punto 360° <código>» nombra el punto; otros títulos no", () => {
    assert.equal(puntoDeVista(`${PREFIJO_PUNTO}LAB-TR1-P01-APTO03-C01 · MAMPOSTERÍA PISO 01`), "LAB-TR1-P01-APTO03-C01");
    assert.equal(puntoDeVista("Avanzaron del 01-11-2026 al 15-11-2026"), null);
    assert.equal(puntoDeVista(`${PREFIJO_PUNTO}no-es-un-codigo`), null);
  });
});
