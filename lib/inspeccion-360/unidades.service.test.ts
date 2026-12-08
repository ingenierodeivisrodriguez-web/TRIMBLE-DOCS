import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { type Ctx, guardarTorre, guardarUnidad, quitarTorre, quitarUnidad, unidadesDelProyecto } from "./service";
import { memoryStore } from "./store";
import type { PlanoPiso, Punto } from "./types";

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

  it("la unidad guarda su sigla escrita a mano y no se repite", async () => {
    const { ctx } = preparar();
    const e1 = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", sigla: " et1 ", orden: 1, version: 0 });
    assert.equal(e1.sigla, "ET1");
    await assert.rejects(guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 2", sigla: "ET1", version: 0 }), /La sigla «ET1» ya es de «Etapa 1»/);
    assert.equal((await unidadesDelProyecto(ctx(MARTA))).unidades[0].sigla, "ET1");
  });

  it("cambiar el código de una torre: sus puntos, planos y nombre pasan al código nuevo", async () => {
    const { store, ctx } = preparar();
    const punto = (id: string, codigo: string, torre: string, piso: string) => store.crearPunto({ id, projectId: P, codigo, torre, piso, estado: "activo", version: 1 } as Punto);
    await punto("11111111-1111-4111-8111-111111111111", "LAB-TR2-P1-APTO01-C01", "TR2", "P1");
    await punto("22222222-2222-4222-8222-222222222222", "LAB-TR2-S1-PAS-C01", "TR2", "S1");
    await punto("33333333-3333-4333-8333-333333333333", "LAB-TR4-P1-APTO01-C01", "TR4", "P1");
    await store.crearPlano({ id: "44444444-4444-4444-8444-444444444444", projectId: P, torre: "TR2", piso: "P1", origen: "archivo", nombreOriginal: "p.png", ruta: "r", ancho: 10, alto: 10, tamano: 1, calibracion: null, activo: true, motivo: "", version: 1, creado: "", creadoPor: "x", creadoPorNombre: "", actualizado: "", actualizadoPor: null } as PlanoPiso, "");
    const e1 = await guardarUnidad(ctx(ADMIN), { tipo: "etapa", nombre: "Etapa 1", version: 0 });
    const t = await guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: e1.clave, version: 0 });
    await assert.rejects(guardarTorre(ctx(MARTA), { torre: "TR2", nuevaTorre: "TR3", nombre: "Torre 3", unidad: e1.clave, version: t.version }), /Solo los administradores/);
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR2", nuevaTorre: "TR4", nombre: "Torre 3", unidad: e1.clave, version: t.version }), /La torre TR4 ya existe/);
    const r = await guardarTorre(ctx(ADMIN), { torre: "TR2", nuevaTorre: "tr3", nombre: "Torre 3", unidad: e1.clave, version: t.version });
    assert.deepEqual([r.torre, r.nombre, r.unidad, r.version, r.puntos, r.planos], ["TR3", "Torre 3", e1.clave, 2, 2, 1]);
    const p = await store.obtenerPunto(P, "22222222-2222-4222-8222-222222222222");
    assert.deepEqual([p?.codigo, p?.torre, p?.piso], ["LAB-TR3-S1-PAS-C01", "TR3", "S1"]);
    assert.equal((await store.planoActivo(P, "TR3", "P1"))?.id, "44444444-4444-4444-8444-444444444444");
    assert.equal(await store.planoActivo(P, "TR2", "P1"), null);
    assert.deepEqual((await unidadesDelProyecto(ctx(ADMIN))).torres.map((x) => x.torre), ["TR3"]);
    // The old code is refused afterwards: the screen must read the list again.
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR2", nombre: "Torre 2", unidad: null, version: t.version }), esConflicto);
  });

  it("una torre sin pisos ni nombre guardado también cambia de código", async () => {
    const { store, ctx } = preparar();
    const r = await guardarTorre(ctx(ADMIN), { torre: "TR5", nuevaTorre: "TR6", nombre: "Torre 6", unidad: null, version: 0 });
    assert.deepEqual([r.torre, r.puntos, r.planos], ["TR6", 0, 0]);
    assert.deepEqual((await store.listarTorres(P)).map((x) => x.torre), ["TR6"]);
    await assert.rejects(guardarTorre(ctx(ADMIN), { torre: "TR6", nuevaTorre: "T", nombre: "Torre 6", unidad: null, version: r.version }), /La torre lleva de 2 a 6/);
  });

  it("una torre nueva sin pisos todavía se agrega, y si fue por error se quita (queda inactiva)", async () => {
    const { store, ctx } = preparar();
    const t = await guardarTorre(ctx(ADMIN), { torre: "TR5", nombre: "Torre 5", unidad: null, version: 0 });
    await assert.rejects(quitarTorre(ctx(MARTA), { torre: "TR5", version: t.version }), /Solo los administradores/);
    await assert.rejects(quitarTorre(ctx(ADMIN), { torre: "TR5", version: 9 }), esConflicto);
    assert.deepEqual(await quitarTorre(ctx(ADMIN), { torre: "TR5", version: t.version, motivo: "Agregada por error" }), { torre: "TR5" });
    assert.deepEqual(await store.listarTorres(P), []);
    await guardarTorre(ctx(ADMIN), { torre: "TR5", nombre: "Torre 5", unidad: null, version: 0 });
  });
});
