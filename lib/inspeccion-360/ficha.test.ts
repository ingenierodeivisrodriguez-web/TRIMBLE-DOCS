import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Accion } from "./acciones";
import { accionesDelPunto, contarAcciones, cuentaAcciones, fotoMasReciente, fotoVecina, haySeleccion, pestanaInicial, posicionFoto, revisionIA } from "./ficha";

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

describe("la foto debajo de las pestañas: la más reciente y las flechas de fecha", () => {
  const foto = (id: string, tomadaEn: string, extra: { estado?: string; enCde?: boolean } = {}) => ({
    id,
    tomadaEn,
    estado: (extra.estado ?? "lista") as "lista",
    foto: extra.enCde === false ? null : ({ estado: "en_cde" } as never),
  });
  const lista = [
    foto("dic07", "2026-12-07T14:42:00Z"),
    foto("nov30", "2026-11-30T14:10:00Z"),
    foto("nov23", "2026-11-23T15:00:00Z", { estado: "anulada" }),
    foto("nov16", "2026-11-16T15:00:00Z"),
    foto("dic08", "2026-12-08T10:00:00Z", { estado: "subiendo", enCde: false }),
  ];

  it("al abrir el punto sale la foto más reciente que abre (no la que se está subiendo)", () => {
    assert.equal(fotoMasReciente(lista)?.id, "dic07");
    assert.equal(fotoMasReciente([]), null);
    assert.equal(fotoMasReciente([foto("x", "2026-12-01T10:00:00Z", { estado: "anulada" })]), null);
  });

  it("‹ va a la fecha anterior y › a la siguiente, saltando las anuladas; en los extremos no hay", () => {
    assert.equal(fotoVecina(lista, "dic07", -1)?.id, "nov30");
    assert.equal(fotoVecina(lista, "nov30", -1)?.id, "nov16");
    assert.equal(fotoVecina(lista, "nov16", -1), null);
    assert.equal(fotoVecina(lista, "nov16", 1)?.id, "nov30");
    assert.equal(fotoVecina(lista, "dic07", 1), null);
  });

  it("desde una foto anulada abierta desde la lista, las flechas buscan por fecha", () => {
    assert.equal(fotoVecina(lista, "nov23", -1)?.id, "nov16");
    assert.equal(fotoVecina(lista, "nov23", 1)?.id, "nov30");
    assert.equal(fotoVecina(lista, "no-existe", 1), null);
  });

  it("«N de M» contando desde la más antigua", () => {
    assert.deepEqual(posicionFoto(lista, "dic07"), { numero: 3, total: 3 });
    assert.deepEqual(posicionFoto(lista, "nov16"), { numero: 1, total: 3 });
    assert.equal(posicionFoto(lista, "nov23"), null);
  });
});

describe("foto ya revisada con IA", () => {
  const analisis = (estado: string, creado: string, decisiones: (string | null)[], nombre = "Ana Residente") => ({
    estado,
    creado,
    creadoPor: "ana@obra.co",
    creadoPorNombre: nombre,
    resultados: decisiones.map((decision) => ({ decision })),
  });

  it("sin análisis, o solo con análisis fallidos o rechazados, no está revisada", () => {
    assert.equal(revisionIA([]), null);
    assert.equal(revisionIA([analisis("error", "2026-12-09T06:00:00Z", []), analisis("rechazado", "2026-12-09T07:00:00Z", [])]), null);
  });

  it("toma el último análisis terminado, con quién lo hizo y sus propuestas por revisar", () => {
    const r = revisionIA([
      analisis("error", "2026-12-09T09:00:00Z", []),
      analisis("ok", "2026-12-08T10:00:00Z", ["ia_aceptada", "ia_aceptada"], "Luis Inspector"),
      analisis("ok", "2026-12-09T06:26:00Z", ["ia_aceptada", null, null]),
    ]);
    assert.deepEqual(r, { creado: "2026-12-09T06:26:00Z", quien: "Ana Residente", analisis: 2, pendientes: 2 });
  });

  it("sin nombre usa el correo de quien lo hizo", () => {
    assert.equal(revisionIA([analisis("ok", "2026-12-09T06:26:00Z", [], "")])?.quien, "ana@obra.co");
  });
});
