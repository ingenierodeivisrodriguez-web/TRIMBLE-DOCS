import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { type Ctx, guardarTorre, guardarUnidad, quitarTorre, quitarUnidad, unidadesDelProyecto } from "./service";
import { memoryStore } from "./store";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
const esConflicto = (e: Error) => e.constructor.name === "ConflictoVersion";

function preparar() {
  const store = memoryStore();
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, deps: {}, ahora: () => new Date("2026-12-07T15:00:00Z") });
  return { store, ctx };
}

describe("unidades constructivas: servicio", () => {
  it("un editor crea unidades, les asigna varias torres y todos las ven en orden", async () => {
    const { ctx } = preparar();
    await guardarUnidad(ctx(ADMIN), { tipo: "tramo", nombre: "Tramo 1", orden: 2, version: 0 });
    const e1 = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", orden: 1, version: 0 });
    assert.equal(e1.version, 1);
    assert.equal(e1.creadoPor, "Ana Admin");
    await guardarTorre(ctx(ADMIN), { torre: "TR4", nombre: "Torre 4", unidad: e1.clave, version: 0 });
    await guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: e1.clave, version: 0 });
    const l = await unidadesDelProyecto(ctx(MARTA));
    assert.deepEqual(l.unidades.map((u) => u.nombre), ["Etapa 1", "Tramo 1"]);
    assert.deepEqual(l.torres.map((t) => [t.torre, t.nombre, t.unidad]), [["TR2", "Torre 2", e1.clave], ["TR4", "Torre 4", e1.clave]]);
    assert.equal("projectId" in l.unidades[0], false);
    assert.equal("projectId" in l.torres[0], false);
  });

  it("quien no es editor no puede crear, cambiar ni quitar", async () => {
    const { ctx } = preparar();
    await assert.rejects(guardarUnidad(ctx(MARTA), { tipo: "etapa", nombre: "Etapa 1", version: 0 }), /Solo los administradores/);
    const u = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    await assert.rejects(quitarUnidad(ctx(MARTA), { clave: u.clave, version: u.version }), /Solo los administradores/);
    await assert.rejects(guardarTorre(ctx(MARTA), { torre: "TR1", nombre: "Torre 1", unidad: u.clave, version: 0 }), /Solo los administradores/);
  });

  it("cambiar una unidad conserva su clave (sus torres siguen en ella) y deja la anterior inactiva", async () => {
    const { store, ctx } = preparar();
    const u = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    await guardarTorre(ctx(ADMIN), { torre: "TR1", nombre: "Torre 1", unidad: u.clave, version: 0 });
    const u2 = await guardarUnidad(ctx(ADMIN), { clave: u.clave, tipo: "fase", nombre: "Fase A", orden: 3, version: 1 });
    assert.equal(u2.clave, u.clave);
    assert.equal(u2.version, 2);
    await assert.rejects(guardarUnidad(ctx(ADMIN), { clave: u.clave, tipo: "etapa", nombre: "Etapa 1", version: 1 }), esConflicto);
    assert.deepEqual((await store.listarUnidades(P)).map((x) => x.nombre), ["Fase A"]);
    assert.equal((await unidadesDelProyecto(ctx(ADMIN))).torres[0].unidad, u.clave);
  });

  it("no deja repetir el nombre de otra unidad ni tipos que no son unidades (una torre no lo es)", async () => {
    const { ctx } = preparar();
    await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    await assert.rejects(guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "ETAPA 1", version: 0 }), /Ya hay una unidad llamada/);
    await assert.rejects(guardarUnidad(ctx(ADMIN), { tipo: "torre", nombre: "Torre 2", version: 0 }), /Tipo/);
    await assert.rejects(guardarUnidad(ctx(ADMIN), { clave: "no-existe", tipo: "etapa", nombre: "Etapa 9", version: 0 }), esConflicto);
  });

  it("una torre: código válido, unidad vigente, sin pisar un cambio que no vio", async () => {
    const { store, ctx } = preparar();
    const u = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "tr 2", nombre: "Torre 2", unidad: null, version: 0 }), /Código de torre/);
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: "otra", version: 0 }), /ya no existe/);
    const t = await guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: null, version: 0 });
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: u.clave, version: 0 }), esConflicto);
    const t2 = await guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: u.clave, version: t.version });
    assert.equal(t2.version, 2);
    const torres = await store.listarTorres(P);
    assert.deepEqual(torres.map((x) => [x.torre, x.unidad]), [["TR2", u.clave]]);
  });

  it("quitar una unidad deja sus torres sin unidad (queda inactiva, no se borra)", async () => {
    const { store, ctx } = preparar();
    const u = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    await guardarTorre(ctx(ADMIN), { torre: "TR1", nombre: "Torre 1", unidad: u.clave, version: 0 });
    await assert.rejects(quitarUnidad(ctx(ADMIN), { clave: u.clave, version: 7 }), esConflicto);
    assert.deepEqual(await quitarUnidad(ctx(ADMIN), { clave: u.clave, version: u.version, motivo: "Mal creada" }), { clave: u.clave });
    assert.deepEqual(await store.listarUnidades(P), []);
    // The tower keeps its name; its unit is no longer in force, so it counts as without a unit.
    const t = (await unidadesDelProyecto(ctx(ADMIN))).torres[0];
    assert.equal(t.nombre, "Torre 1");
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR1", nombre: "Torre 1", unidad: u.clave, version: t.version }), /ya no existe/);
    await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
  });

  it("unidades y torres guardan su sigla escrita a mano; la de la unidad no se repite", async () => {
    const { ctx } = preparar();
    const e1 = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", sigla: " et1 ", orden: 1, version: 0 });
    assert.equal(e1.sigla, "ET1");
    await assert.rejects(guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 2", sigla: "ET1", version: 0 }), /La sigla «ET1» ya es de «Etapa 1»/);
    const t = await guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 3", sigla: "t3", unidad: e1.clave, version: 0 });
    assert.deepEqual([t.torre, t.nombre, t.sigla], ["TR2", "Torre 3", "T3"]);
    const l = await unidadesDelProyecto(ctx(MARTA));
    assert.equal(l.unidades[0].sigla, "ET1");
    assert.equal(l.torres[0].sigla, "T3");
  });

  it("una torre nueva sin pisos todavía se agrega, y si fue por error se quita (queda inactiva)", async () => {
    const { store, ctx } = preparar();
    const t = await guardarTorre(ctx(ADMIN), { torre: "TR5", nombre: "Torre 5", sigla: "T5", unidad: null, version: 0 });
    await assert.rejects(quitarTorre(ctx(MARTA), { torre: "TR5", version: t.version }), /Solo los administradores/);
    await assert.rejects(quitarTorre(ctx(ADMIN), { torre: "TR5", version: 9 }), esConflicto);
    assert.deepEqual(await quitarTorre(ctx(ADMIN), { torre: "TR5", version: t.version, motivo: "Agregada por error" }), { torre: "TR5" });
    assert.deepEqual(await store.listarTorres(P), []);
    await guardarTorre(ctx(ADMIN), { torre: "TR5", nombre: "Torre 5", unidad: null, version: 0 });
  });
});
