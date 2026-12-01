import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { calibrarPlano, type Ctx, imagenPlano, planoDePiso, planosDelProyecto, subirPlano } from "./service";
import { memoryStore } from "./store";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
const AHORA = new Date("2026-12-01T15:00:00Z");

/** A minimal JPEG (SOI + SOF0 1200 × 800 + SOS) as the browser would send it. */
function jpegDataUrl(): string {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x03, 0x20, 0x04, 0xb0, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0, 1, 2, 3]);
  return `data:image/jpeg;base64,${b.toString("base64")}`;
}

function ctx(caller: Caller, store = memoryStore()): Ctx {
  return { projectId: P, caller, store, deps: {}, ahora: () => AHORA };
}

describe("plano de fondo del mapa de un piso", () => {
  it("un editor lo sube con su calibración; cualquier miembro lo ve y descarga la imagen", async () => {
    const store = memoryStore();
    const p = await subirPlano(ctx(ADMIN, store), { torre: "TR1", piso: "P1", origen: "visor", nombreOriginal: "Vista de planta", imagen: jpegDataUrl(), calibracion: { a: [20, 0], b: [600, 400] } });
    assert.deepEqual([p.ancho, p.alto, p.origen, p.version, p.calibracion, "ruta" in p], [1200, 800, "visor", 1, { a: [20, 0], b: [600, 400] }, false]);
    const visto = await planoDePiso(ctx(MARTA, store), "TR1", "P1");
    assert.equal(visto?.id, p.id);
    assert.ok((await imagenPlano(ctx(MARTA, store), p.id)).length > 10);
    assert.equal(await planoDePiso(ctx(MARTA, store), "TR1", "P2"), null);
  });

  it("solo los editores lo ponen; solo acepta JPG y una calibración válida", async () => {
    await assert.rejects(subirPlano(ctx(MARTA), { torre: "TR1", piso: "P1", origen: "archivo", imagen: jpegDataUrl(), calibracion: null }), /Solo los administradores/);
    await assert.rejects(subirPlano(ctx(ADMIN), { torre: "TR1", piso: "P1", origen: "archivo", imagen: "data:image/png;base64,AAAA", calibracion: null }), /JPG/);
    await assert.rejects(subirPlano(ctx(ADMIN), { torre: "TR1", piso: "P1", origen: "archivo", imagen: jpegDataUrl(), calibracion: { a: [0, 0], b: [0, 0] } }), /calibración/);
    await assert.rejects(subirPlano(ctx(ADMIN), { torre: "tr1", piso: "P1", origen: "archivo", imagen: jpegDataUrl(), calibracion: null }), /Torre o piso/);
  });

  it("al poner otro plano, el anterior queda inactivo con el motivo (no se borra)", async () => {
    const store = memoryStore();
    const viejo = await subirPlano(ctx(ADMIN, store), { torre: "TR1", piso: "P1", origen: "visor", imagen: jpegDataUrl(), calibracion: null });
    const nuevo = await subirPlano(ctx(ADMIN, store), { torre: "TR1", piso: "P1", origen: "archivo", nombreOriginal: "P1.pdf", imagen: jpegDataUrl(), calibracion: null });
    assert.equal((await planoDePiso(ctx(MARTA, store), "TR1", "P1"))?.id, nuevo.id);
    await subirPlano(ctx(ADMIN, store), { torre: "TR1", piso: "P04", origen: "archivo", imagen: jpegDataUrl(), calibracion: null });
    assert.deepEqual((await planosDelProyecto(ctx(MARTA, store))).map((x) => [x.piso, x.id === nuevo.id || x.piso === "P04"]), [["P1", true], ["P04", true]]);
    const guardado = await store.obtenerPlano(P, viejo.id);
    assert.deepEqual([guardado?.activo, guardado?.motivo], [false, "Reemplazado por otro plano el 01-12-2026 por Ana Admin."]);
  });

  it("calibrar otra vez exige la versión vigente", async () => {
    const store = memoryStore();
    const p = await subirPlano(ctx(ADMIN, store), { torre: "TR1", piso: "P1", origen: "archivo", imagen: jpegDataUrl(), calibracion: null });
    const c = await calibrarPlano(ctx(ADMIN, store), p.id, { version: 1, calibracion: { a: [0, -10], b: [500, 500] } });
    assert.deepEqual([c.version, c.calibracion], [2, { a: [0, -10], b: [500, 500] }]);
    await assert.rejects(calibrarPlano(ctx(ADMIN, store), p.id, { version: 1, calibracion: { a: [1, 0], b: [0, 0] } }), (e: Error) => e.constructor.name === "ConflictoVersion");
    await assert.rejects(calibrarPlano(ctx(MARTA, store), p.id, { version: 2, calibracion: { a: [1, 0], b: [0, 0] } }), /Solo los administradores/);
  });
});
