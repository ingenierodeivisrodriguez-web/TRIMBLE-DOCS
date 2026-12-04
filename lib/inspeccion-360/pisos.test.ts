import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { compararPisos, ordenNivel, planRenombrarPiso } from "./pisos";
import { type Ctx, quitarPiso, renombrarPiso } from "./service";
import { memoryStore } from "./store";
import type { PlanoPiso, Punto } from "./types";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };

describe("orden de los pisos por nivel", () => {
  it("sótanos primero (el más profundo antes), luego los pisos por número y al final la cubierta", () => {
    const pisos = ["P5", "CUB", "P1", "S0", "P04", "PS1", "P10", "MEZ"];
    assert.deepEqual([...pisos].sort(compararPisos), ["PS1", "S0", "P1", "P04", "P5", "P10", "MEZ", "CUB"]);
    assert.ok(ordenNivel("SS2") < ordenNivel("S1"));
    assert.equal(ordenNivel("N3"), 3);
  });
});

describe("cambiar el nombre de un piso", () => {
  const puntos = [
    { id: "a", version: 1, codigo: "LAB-TR-P1-APTO03-C01", torre: "TR", piso: "P1" },
    { id: "b", version: 2, codigo: "LAB-TR-P1-APTO03-C02", torre: "TR", piso: "P1" },
    { id: "c", version: 1, codigo: "LAB-TR1-P1-APTO03-C01", torre: "TR1", piso: "P1" },
  ];

  it("los puntos del piso cambian torre y piso en su código", () => {
    const r = planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "tr 2", piso: "p1" });
    assert.ok(!("error" in r));
    assert.deepEqual([r.torre, r.piso], ["TR2", "P1"]);
    assert.deepEqual(r.cambios.map((c) => [c.id, c.codigo, c.anterior]), [
      ["a", "LAB-TR2-P1-APTO03-C01", "LAB-TR-P1-APTO03-C01"],
      ["b", "LAB-TR2-P1-APTO03-C02", "LAB-TR-P1-APTO03-C02"],
    ]);
  });

  it("no lo hace si un código nuevo ya existe, ni con un nombre no válido", () => {
    const r = planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "TR1", piso: "P1" });
    assert.ok("error" in r && /LAB-TR1-P1-APTO03-C01/.test(r.error));
    assert.ok("error" in planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "T", piso: "P1" }));
    assert.ok("error" in planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "TR", piso: "P1" }));
  });
});

async function preparar() {
  const store = memoryStore();
  const punto = (id: string, codigo: string, torre: string, piso: string, estado: "activo" | "inactivo" = "activo") =>
    store.crearPunto({ id, projectId: P, codigo, torre, piso, estado, version: 1 } as Punto);
  await punto("11111111-1111-4111-8111-111111111111", "LAB-TR-P1-APTO03-C05", "TR", "P1");
  await punto("22222222-2222-4222-8222-222222222222", "LAB-TR1-P1-APTO03-C01", "TR1", "P1");
  await punto("33333333-3333-4333-8333-333333333333", "LAB-TR3-P2-APTO01-C01", "TR3", "P2", "inactivo");
  const plano = (id: string, torre: string, piso: string) =>
    store.crearPlano({ id, projectId: P, torre, piso, origen: "archivo", nombreOriginal: "p.png", ruta: "r", ancho: 10, alto: 10, tamano: 1, calibracion: null, activo: true, motivo: "", version: 1, creado: "", creadoPor: "x", creadoPorNombre: "", actualizado: "", actualizadoPor: null } as PlanoPiso, "");
  await plano("44444444-4444-4444-8444-444444444444", "TR1", "P1");
  await plano("55555555-5555-4555-8555-555555555555", "TR3", "P2");
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, deps: {}, ahora: () => new Date("2026-12-03T15:00:00Z") });
  return { store, ctx };
}

describe("editar y quitar pisos (servicio)", () => {
  it("un editor une TR · P1 a TR1 · P1: el punto cambia de código y guarda el anterior", async () => {
    const { store, ctx } = await preparar();
    await assert.rejects(renombrarPiso(ctx(MARTA), { torre: "TR", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P1" }), /Solo los administradores/);
    const r = await renombrarPiso(ctx(ADMIN), { torre: "TR", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P1" });
    assert.deepEqual(r, { torre: "TR1", piso: "P1", puntos: 1, plano: false });
    const p = await store.obtenerPunto(P, "11111111-1111-4111-8111-111111111111");
    assert.deepEqual([p?.codigo, p?.torre, p?.piso, p?.version], ["LAB-TR1-P1-APTO03-C05", "TR1", "P1", 2]);
  });

  it("el plano se mueve con el piso; si los dos pisos tienen plano no se unen", async () => {
    const { store, ctx } = await preparar();
    const r = await renombrarPiso(ctx(ADMIN), { torre: "TR1", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P01" });
    assert.equal(r.plano, true);
    assert.equal((await store.planoActivo(P, "TR1", "P01"))?.id, "44444444-4444-4444-8444-444444444444");
    assert.equal(await store.planoActivo(P, "TR1", "P1"), null);
    await assert.rejects(renombrarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", nuevaTorre: "TR1", nuevoPiso: "P01" }), /ya tiene plano/);
  });

  it("solo se quita un piso sin puntos activos; su plano queda en el historial con el motivo", async () => {
    const { store, ctx } = await preparar();
    await assert.rejects(quitarPiso(ctx(ADMIN), { torre: "TR1", piso: "P1", motivo: "error" }), /tiene 1 punto activo/);
    await assert.rejects(quitarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", motivo: "" }), /motivo/);
    assert.deepEqual(await quitarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", motivo: "Piso creado por error" }), { plano: true });
    assert.equal(await store.planoActivo(P, "TR3", "P2"), null);
    const p = await store.obtenerPlano(P, "55555555-5555-4555-8555-555555555555");
    assert.deepEqual([p?.activo, p?.motivo], [false, "Piso quitado: Piso creado por error"]);
  });
});
