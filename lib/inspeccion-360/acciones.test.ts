import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Accion, estaVencida, filtrarAcciones, permisoAccion, resumenAcciones, tablaAcciones, validarDatosAccion, validarUbicacion } from "./acciones";

const base = { titulo: "  Fisura en muro  ", descripcion: "Bajo la ventana", tipo: "no_conformidad", vence: "2026-12-15", destinatarioId: "u7", destinatarioNombre: "Luis", oficio: "mamposteria", prioridad: "alta", estado: "abierta" };

describe("datos de una acción", () => {
  it("acepta el formulario completo y limpia los textos", () => {
    assert.deepEqual(validarDatosAccion(base), { ...base, titulo: "Fisura en muro" });
  });

  it("sin destinatario ni vencimiento, y estado abierta si no viene", () => {
    const d = validarDatosAccion({ ...base, destinatarioId: "", vence: "", estado: undefined });
    assert.deepEqual([d.destinatarioId, d.destinatarioNombre, d.vence, d.estado], [null, "", null, "abierta"]);
  });

  it("rechaza título vacío, listas desconocidas y fechas imposibles", () => {
    assert.throws(() => validarDatosAccion({ ...base, titulo: " " }), /Falta el título/);
    assert.throws(() => validarDatosAccion({ ...base, tipo: "otra" }), /Tipo no válido/);
    assert.throws(() => validarDatosAccion({ ...base, oficio: "x" }), /Oficio no válido/);
    assert.throws(() => validarDatosAccion({ ...base, vence: "2026-02-30" }), /fecha de vencimiento/);
    assert.throws(() => validarDatosAccion({ ...base, titulo: "x".repeat(201) }), /máximo 200/);
  });
});

describe("sitio en la foto, permisos y vencimiento", () => {
  it("el yaw se lleva a (−π, π] y el pitch debe estar en la esfera", () => {
    assert.deepEqual(validarUbicacion({ yaw: 3 * Math.PI / 2, pitch: -0.3 }), { yaw: -1.570796, pitch: -0.3 });
    assert.throws(() => validarUbicacion({ yaw: 0, pitch: 2 }), /sitio marcado/);
  });

  it("editores cambian todo, el destinatario solo el estado, los demás nada; anulada no cambia", () => {
    const a = { destinatarioId: "u7", anulada: false };
    assert.deepEqual([permisoAccion(a, "x", true), permisoAccion(a, "u7", false), permisoAccion(a, "u8", false), permisoAccion({ ...a, anulada: true }, "x", true)], ["todo", "estado", "nada", "nada"]);
  });

  it("vencida: pasó la fecha y no está cerrada ni anulada", () => {
    const a = { vence: "2026-12-01", estado: "abierta" as const, anulada: false };
    assert.deepEqual([estaVencida(a, "2026-12-03"), estaVencida({ ...a, estado: "cerrada" }, "2026-12-03"), estaVencida(a, "2026-12-01"), estaVencida({ ...a, vence: null }, "2026-12-03")], [true, false, false, false]);
  });
});

describe("lista de acciones del proyecto (Fase 2)", () => {
  const ac = (id: string, extra: Partial<Accion>): Accion =>
    ({ id, projectId: "p", puntoId: "p1", capturaId: "c", yaw: 0, pitch: 0, titulo: id, descripcion: "", tipo: "observacion", vence: null, destinatarioId: null, destinatarioNombre: "", oficio: "otro", prioridad: "media", estado: "abierta", anulada: false, motivo: "", version: 1, creado: "2026-12-01T10:00:00Z", creadoPor: "u", creadoPorNombre: "Ana", actualizado: "", actualizadoPor: null, actualizadoPorNombre: "", ...extra }) as Accion;
  const lugares = new Map([["p1", { codigo: "LAB-TR1-P04-APTO03-C01", torre: "TR1", piso: "P04", espacio: "Sala" }], ["p2", { codigo: "LAB-TR1-P05-APTO01-C01", torre: "TR1", piso: "P05", espacio: "Cocina" }]]);
  const lista = [
    ac("baja", { prioridad: "baja" }),
    ac("critica", { prioridad: "critica", vence: "2026-12-20" }),
    ac("vencida", { prioridad: "baja", vence: "2026-12-01", destinatarioId: "u7", destinatarioNombre: "Luis" }),
    ac("cerrada", { estado: "cerrada" }),
    ac("anulada", { anulada: true, motivo: "Repetida" }),
    ac("otro piso", { puntoId: "p2", oficio: "electrico", descripcion: "Toma sin tapa" }),
  ];
  const hoy = "2026-12-03";

  it("abiertas: las vencidas primero, luego por prioridad; sin cerradas ni anuladas", () => {
    assert.deepEqual(filtrarAcciones(lista, { estado: "abiertas" }, lugares, hoy).map((a) => a.id), ["vencida", "critica", "otro piso", "baja"]);
  });

  it("filtra por estado, oficio, destinatario, piso, vencidas y texto sin tildes", () => {
    const ids = (f: Parameters<typeof filtrarAcciones>[1]) => filtrarAcciones(lista, f, lugares, hoy).map((a) => a.id);
    assert.deepEqual(ids({ estado: "cerrada" }), ["cerrada"]);
    assert.deepEqual(ids({ estado: "todas", oficio: "electrico" }), ["otro piso"]);
    assert.deepEqual(ids({ estado: "todas", destinatarioId: "u7" }), ["vencida"]);
    assert.deepEqual(ids({ estado: "todas", piso: "P05" }), ["otro piso"]);
    assert.deepEqual(ids({ estado: "abiertas", soloVencidas: true }), ["vencida"]);
    assert.deepEqual(ids({ estado: "todas", texto: "TOMA" }), ["otro piso"]);
    assert.deepEqual(ids({ estado: "todas", incluirAnuladas: true, texto: "anulada" }), ["anulada"]);
  });

  it("resumen: abiertas y vencidas, sin contar cerradas ni anuladas", () => {
    assert.deepEqual(resumenAcciones(lista, hoy), { abiertas: 4, vencidas: 1 });
  });

  it("la hoja de Excel lleva cada acción con su punto y fechas DD-MM-AAAA", () => {
    const t = tablaAcciones([lista[2]], lugares, hoy, "Laboratorio");
    assert.equal(t.subtitulo, "Laboratorio · Corte al 03-12-2026");
    assert.deepEqual(t.filas[0].celdas.slice(4, 12), ["Baja", "Abierta", "01-12-2026", "Sí", "Luis", "LAB-TR1-P04-APTO03-C01", "TR1", "P04"]);
  });
});

describe("sitio de la acción en el mapa", () => {
  it("acepta x, y cerca del trípode, null para volver al sitio de la foto, y rechaza lo demás", async () => {
    const { validarPlanta, MAX_PLANTA_M } = await import("./acciones");
    assert.deepEqual(validarPlanta({ x: 1.23456, y: -2 }, { x: 0, y: 0 }), { x: 1.235, y: -2 });
    assert.equal(validarPlanta(null, { x: 0, y: 0 }), null);
    assert.throws(() => validarPlanta({ x: "1", y: 2 }, { x: 0, y: 0 }), /no es válido/);
    assert.throws(() => validarPlanta({ x: MAX_PLANTA_M + 1, y: 0 }, { x: 0, y: 0 }), /más de/);
  });
});
