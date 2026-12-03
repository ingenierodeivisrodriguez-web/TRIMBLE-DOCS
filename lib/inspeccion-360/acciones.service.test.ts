import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { accionesDelProyecto, accionesDePunto, anularAccion, crearAccion, type Ctx, editarAccion, ubicarAccionEnPlanta } from "./service";
import { memoryStore } from "./store";
import type { Captura, Punto } from "./types";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const LUIS: Caller = { id: "luis2", name: "Luis Maestro", isAdmin: false };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
const PUNTO = "11111111-1111-4111-8111-111111111111";
const FOTO = "22222222-2222-4222-8222-222222222222";

async function preparar() {
  const store = memoryStore();
  await store.crearPunto({ id: PUNTO, projectId: P, codigo: "LAB-TR1-P04-APTO03-C01", torre: "TR1", piso: "P04", estado: "activo", x: 10, y: 20, z: 1.5 } as Punto);
  await store.crearCaptura({ id: FOTO, projectId: P, puntoId: PUNTO, estado: "lista", tomadaEn: "2026-12-01T10:00:00-05:00" } as Captura);
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, deps: {}, ahora: () => new Date("2026-12-03T15:00:00Z") });
  return { store, ctx };
}

const nueva = { capturaId: FOTO, yaw: 0.5, pitch: -0.2, titulo: "Fisura en muro", descripcion: "", tipo: "no_conformidad", vence: "2026-12-10", destinatarioId: LUIS.id, destinatarioNombre: LUIS.name, oficio: "mamposteria", prioridad: "alta", estado: "abierta" };

describe("acciones sobre las fotos", () => {
  it("un editor la marca en una foto del punto; todos la ven con lo que pueden cambiar", async () => {
    const { ctx } = await preparar();
    const a = await crearAccion(ctx(ADMIN), PUNTO, nueva);
    assert.deepEqual([a.titulo, a.yaw, a.pitch, a.version, a.creadoPorNombre, a.permiso], ["Fisura en muro", 0.5, -0.2, 1, "Ana Admin", "todo"]);
    assert.deepEqual((await accionesDePunto(ctx(LUIS), PUNTO)).map((x) => x.permiso), ["estado"]);
    assert.deepEqual((await accionesDePunto(ctx(MARTA), PUNTO)).map((x) => x.permiso), ["nada"]);
    const todas = await accionesDelProyecto(ctx(LUIS));
    assert.deepEqual(todas.map((x) => [x.titulo, x.tomadaEn, x.permiso]), [["Fisura en muro", "2026-12-01T10:00:00-05:00", "estado"]]);
  });

  it("quien no es editor no crea; la foto debe ser del punto", async () => {
    const { ctx } = await preparar();
    await assert.rejects(crearAccion(ctx(MARTA), PUNTO, nueva), /Solo los administradores/);
    await assert.rejects(crearAccion(ctx(ADMIN), PUNTO, { ...nueva, capturaId: "33333333-3333-4333-8333-333333333333" }), /La foto ya no está/);
    await assert.rejects(crearAccion(ctx(ADMIN), PUNTO, { ...nueva, titulo: "" }), /Falta el título/);
  });

  it("el destinatario solo cambia el estado; la versión evita pisar cambios ajenos", async () => {
    const { ctx } = await preparar();
    const a = await crearAccion(ctx(ADMIN), PUNTO, nueva);
    const b = await editarAccion(ctx(LUIS), a.id, { version: 1, estado: "en_proceso" });
    assert.deepEqual([b.estado, b.version, b.actualizadoPorNombre], ["en_proceso", 2, "Luis Maestro"]);
    await assert.rejects(editarAccion(ctx(LUIS), a.id, { version: 2, prioridad: "baja" }), /solo puede cambiar el estado/);
    await assert.rejects(editarAccion(ctx(MARTA), a.id, { version: 2, estado: "cerrada" }), /Solo los editores/);
    await assert.rejects(editarAccion(ctx(ADMIN), a.id, { version: 1, titulo: "Otro" }), (e: Error) => e.constructor.name === "ConflictoVersion");
    const c = await editarAccion(ctx(ADMIN), a.id, { version: 2, titulo: "Fisura diagonal", prioridad: "critica" });
    assert.deepEqual([c.titulo, c.prioridad, c.estado], ["Fisura diagonal", "critica", "en_proceso"]);
  });

  it("anular deja la acción con su motivo y ya no cambia", async () => {
    const { ctx } = await preparar();
    const a = await crearAccion(ctx(ADMIN), PUNTO, nueva);
    await assert.rejects(anularAccion(ctx(ADMIN), a.id, { version: 1, motivo: "" }), /motivo/);
    const x = await anularAccion(ctx(ADMIN), a.id, { version: 1, motivo: "Marcada en la foto equivocada" });
    assert.deepEqual([x.anulada, x.motivo, x.permiso], [true, "Marcada en la foto equivocada", "nada"]);
    await assert.rejects(editarAccion(ctx(ADMIN), a.id, { version: 2, estado: "cerrada" }), /anulada/);
    assert.equal((await accionesDePunto(ctx(MARTA), PUNTO)).length, 1);
  });

  it("un editor la ubica en el mapa del piso (cerca del punto); se puede volver al sitio de la foto", async () => {
    const { ctx } = await preparar();
    const a = await crearAccion(ctx(ADMIN), PUNTO, nueva);
    assert.deepEqual([a.plantaX, a.plantaY], [null, null]);
    await assert.rejects(ubicarAccionEnPlanta(ctx(LUIS), a.id, { version: 1, planta: { x: 12, y: 21 } }), /Solo los administradores/);
    await assert.rejects(ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 1, planta: { x: 200, y: 21 } }), /más de/);
    const b = await ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 1, planta: { x: 12, y: 21.5 } });
    assert.deepEqual([b.plantaX, b.plantaY, b.version, b.titulo], [12, 21.5, 2, "Fisura en muro"]);
    await assert.rejects(ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 1, planta: { x: 11, y: 21 } }), (e: Error) => e.constructor.name === "ConflictoVersion");
    const c = await ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 2, planta: null });
    assert.deepEqual([c.plantaX, c.plantaY], [null, null]);
  });

  it("mueve el pin de la foto y el sitio del mapa juntos, o solo uno", async () => {
    const { ctx } = await preparar();
    const a = await crearAccion(ctx(ADMIN), PUNTO, nueva);
    const b = await ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 1, yaw: 1.2, pitch: 0.1, planta: { x: 11, y: 22 } });
    assert.deepEqual([b.yaw, b.pitch, b.plantaX, b.plantaY], [1.2, 0.1, 11, 22]);
    const c = await ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 2, yaw: -0.5, pitch: 0 });
    assert.deepEqual([c.yaw, c.pitch, c.plantaX], [-0.5, 0, 11]);
    await assert.rejects(ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 3 }), /Falta el sitio/);
    await assert.rejects(ubicarAccionEnPlanta(ctx(ADMIN), a.id, { version: 3, yaw: 0, pitch: 3 }), /no es válido/);
  });
});
