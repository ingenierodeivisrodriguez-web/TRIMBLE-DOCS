import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { type Ctx, guardarUnidad, quitarUnidad, unidadesDelProyecto } from "./service";
import { memoryStore } from "./store";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };

function preparar() {
  const store = memoryStore();
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, deps: {}, ahora: () => new Date("2026-12-04T15:00:00Z") });
  return { store, ctx };
}

describe("unidades constructivas: servicio", () => {
  it("un editor asigna la unidad de un código y todos la ven en orden", async () => {
    const { ctx } = preparar();
    await guardarUnidad(ctx(ADMIN), { torre: "TR4", tipo: "tramo", nombre: "Tramo 1", orden: 2, version: 0 });
    const t1 = await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", orden: 1, version: 0 });
    assert.equal(t1.version, 1);
    assert.equal(t1.creadoPor, "Ana Admin");
    const l = await unidadesDelProyecto(ctx(MARTA));
    assert.deepEqual(l.map((u) => [u.torre, u.nombre]), [["TR1", "Torre 1"], ["TR4", "Tramo 1"]]);
    assert.equal("projectId" in l[0], false);
  });

  it("quien no es editor no puede asignar ni quitar", async () => {
    const { ctx } = preparar();
    await assert.rejects(guardarUnidad(ctx(MARTA), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 0 }), /Solo los administradores/);
    const u = await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 0 });
    await assert.rejects(quitarUnidad(ctx(MARTA), { torre: "TR1", version: u.version }), /Solo los administradores/);
  });

  it("cambiar una unidad deja la anterior inactiva; con una versión vieja se rechaza", async () => {
    const { store, ctx } = preparar();
    await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 0 });
    await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "bloque", nombre: "Bloque A", version: 1 });
    await assert.rejects(guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 1 }), (e: Error) => e.constructor.name === "ConflictoVersion");
    const l = await store.listarUnidades(P);
    assert.deepEqual(l.map((u) => u.nombre), ["Bloque A"]);
  });

  it("no deja repetir el nombre de otra unidad ni datos no válidos", async () => {
    const { ctx } = preparar();
    await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 0 });
    await assert.rejects(guardarUnidad(ctx(ADMIN), { torre: "TR2", tipo: "torre", nombre: "TORRE 1", version: 0 }), /Ya hay una unidad llamada/);
    await assert.rejects(guardarUnidad(ctx(ADMIN), { torre: "tr 2", tipo: "torre", nombre: "Torre 2", version: 0 }), /Código de torre/);
    await assert.rejects(guardarUnidad(ctx(ADMIN), { torre: "TR2", tipo: "casa", nombre: "Torre 2", version: 0 }), /Tipo/);
  });

  it("quitar la unidad devuelve el código a «sin unidad» (queda inactiva, no se borra)", async () => {
    const { store, ctx } = preparar();
    const u = await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "torre", nombre: "Torre 1", version: 0 });
    await assert.rejects(quitarUnidad(ctx(ADMIN), { torre: "TR1", version: 7 }), (e: Error) => e.constructor.name === "ConflictoVersion");
    assert.deepEqual(await quitarUnidad(ctx(ADMIN), { torre: "TR1", version: u.version, motivo: "Mal asignada" }), { torre: "TR1" });
    assert.deepEqual(await store.listarUnidades(P), []);
    await guardarUnidad(ctx(ADMIN), { torre: "TR1", tipo: "tramo", nombre: "Tramo 1", version: 0 });
  });
});
