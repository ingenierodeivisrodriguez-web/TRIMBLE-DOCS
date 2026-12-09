import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Accion } from "./acciones";
import { accionesDelPunto, contarAcciones, cuentaAcciones, haySeleccion, pestanaInicial } from "./ficha";

describe("la pestaña con la que abre el punto", () => {
  it("sin pestaña usada antes, abre «360° y Mapa»", () => {
    assert.equal(pestanaInicial(null, null), "foto");
  });

  it("vuelve a la última pestaña que la persona usó", () => {
    assert.equal(pestanaInicial(null, "acciones"), "acciones");
    assert.equal(pestanaInicial(undefined, "elementos"), "elementos");
  });

  it("llegando caminando desde otra foto o desde la lista de acciones, abre la foto", () => {
    assert.equal(pestanaInicial({ fecha: "2026-12-07T09:42:00Z" }, "elementos"), "foto");
    assert.equal(pestanaInicial({ fecha: "2026-12-07T09:42:00Z", accionId: "a1" }, "acciones"), "foto");
  });
});

describe("las acciones del punto en su pestaña", () => {
  const ac = (id: string, extra: Partial<Accion>): Accion =>
    ({ id, projectId: "p", puntoId: "p1", capturaId: "c", yaw: 0, pitch: 0, titulo: id, descripcion: "", tipo: "observacion", vence: null, destinatarioId: null, destinatarioNombre: "", oficio: "otro", prioridad: "media", estado: "abierta", anulada: false, motivo: "", version: 1, creado: "2026-12-01T10:00:00Z", creadoPor: "u", creadoPorNombre: "Ana", actualizado: "", actualizadoPor: null, actualizadoPorNombre: "", ...extra }) as Accion;
  const lista = [
    ac("cerrada crítica", { estado: "cerrada", prioridad: "critica" }),
    ac("baja", { prioridad: "baja" }),
    ac("en proceso alta", { estado: "en_proceso", prioridad: "alta" }),
    ac("vencida", { prioridad: "baja", vence: "2026-12-01" }),
    ac("anulada", { anulada: true, motivo: "Repetida" }),
  ];
  const hoy = "2026-12-08";

  it("cuenta por estado sin las anuladas", () => {
    assert.deepEqual(contarAcciones(lista), { todas: 4, abierta: 2, en_proceso: 1, cerrada: 1, pendientes: 3 });
    assert.deepEqual(contarAcciones([]), { todas: 0, abierta: 0, en_proceso: 0, cerrada: 0, pendientes: 0 });
  });

  it("la pestaña muestra las pendientes en naranja; si todas están cerradas, cuántas hay en gris", () => {
    assert.deepEqual(cuentaAcciones(contarAcciones(lista)), { numero: 3, alerta: true });
    assert.deepEqual(cuentaAcciones(contarAcciones([ac("c1", { estado: "cerrada" }), ac("c2", { estado: "cerrada" })])), { numero: 2, alerta: false });
    assert.equal(cuentaAcciones(contarAcciones([ac("x", { anulada: true })])), null);
  });

  it("todas: vencidas primero, luego por prioridad, y las cerradas al final aunque sean críticas", () => {
    assert.deepEqual(accionesDelPunto(lista, "todas", hoy).map((a) => a.id), ["vencida", "en proceso alta", "baja", "cerrada crítica"]);
  });

  it("filtra por estado", () => {
    assert.deepEqual(accionesDelPunto(lista, "abierta", hoy).map((a) => a.id), ["vencida", "baja"]);
    assert.deepEqual(accionesDelPunto(lista, "en_proceso", hoy).map((a) => a.id), ["en proceso alta"]);
    assert.deepEqual(accionesDelPunto(lista, "cerrada", hoy).map((a) => a.id), ["cerrada crítica"]);
  });
});

describe("clic en el modelo 3D", () => {
  it("hay selección solo si trae algún elemento", () => {
    assert.equal(haySeleccion([{ modelId: "m1", objectRuntimeIds: [12] }]), true);
    assert.equal(haySeleccion([{ modelId: "m1", objectRuntimeIds: [] }]), false);
    assert.equal(haySeleccion([{ modelId: "m1" }]), false);
    assert.equal(haySeleccion([]), false);
    assert.equal(haySeleccion(undefined), false);
  });
});
