import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ValidacionFoto } from "../inspeccion-360/seguimiento";
import type { ElementoVinculado } from "./types";
import { adelantoDias, estadosAlDia, metradoValidado, ultimaValidada, vistaActividad, type Punto360 } from "./visorActividad";

const G = (n: number) => `0${String(n).padStart(21, "A")}`;
const el = (n: number, itemId: string, cantidad: number | null, piso = "P01"): ElementoVinculado => ({ itemId, ifcGuid: G(n), modelId: "m1", cantidad, memoria: { piso } });
const val = (n: number, estado: ValidacionFoto["estado"], capturaId: string | null, validadoEn = "2026-12-10T10:00:00Z", porcentaje: number | null = null): ValidacionFoto => ({ modelId: "m1", guid: G(n), estado, capturaId, validadoEn, porcentaje });

describe("modelo 3D de la actividad (rediseño de Programación, fase 5)", () => {
  const fechas = new Map([
    ["f1", Date.parse("2026-12-01T15:00:00Z")],
    ["f2", Date.parse("2026-12-12T15:00:00Z")],
  ]);

  it("el estado de cada elemento es el último validado desde una foto validada hasta el día", () => {
    const estados = estadosAlDia(
      [val(1, "en_ejecucion", "f1"), val(1, "ejecutado_visualmente", "f2"), val(2, "en_ejecucion", "f1"), val(3, "ejecutado_visualmente", null), val(4, "no_iniciado", "fx")],
      fechas,
      "2026-12-14",
    );
    assert.deepEqual(estados.map((e) => [e.guid, e.estado]), [[G(1), "ejecutado_visualmente"], [G(2), "en_ejecucion"]]);
    // Before the second photo, element 1 was still in progress.
    assert.equal(estadosAlDia([val(1, "en_ejecucion", "f1"), val(1, "ejecutado_visualmente", "f2")], fechas, "2026-12-05")[0].estado, "en_ejecucion");
  });

  it("pinta los elementos de sus partidas en su ubicación, con el % validado y los puntos que los ven", () => {
    const tarea = { id: "a1", tipo: "partida" as const, costo: 100, asignaciones: [{ partida: "mam", pct: 100, costo: 100 }], ubicacion: [{ columna: "piso", valor: "P01" }] };
    const elementos = [el(1, "mam", 30), el(2, "mam", 10), el(3, "mam", 10), el(4, "mam", 10, "P02"), el(5, "panete", 10)];
    const estados = estadosAlDia([val(1, "ejecutado_visualmente", "f2"), val(2, "en_ejecucion", "f2", undefined, 60), val(3, "posible_nc", "f2")], fechas, "2026-12-14");
    const puntos: Punto360[] = [
      { id: "p1", codigo: "LAB-TR1-P01-APTO03-C01", modelId: "m1", x: 1, y: 2, z: 3, guids: [G(1), G(2), G(5)] },
      { id: "p2", codigo: "LAB-TR1-P02-APTO03-C01", modelId: "m1", x: 1, y: 2, z: 6, guids: [G(4)] },
    ];
    const v = vistaActividad(tarea, elementos, estados, puntos);
    assert.deepEqual(v.grupos.ejecutado.map((e) => e.ifcGuid), [G(1)]);
    assert.deepEqual(v.grupos.en_ejecucion.map((e) => e.ifcGuid), [G(2)]);
    assert.deepEqual(v.grupos.sin_validar.map((e) => e.ifcGuid), [G(3)]);
    assert.equal(v.total, 3);
    assert.equal(v.medidos, 2);
    // By quantity: (30 × 100 % + 10 × 60 %) / 40 = 90 %.
    assert.equal(v.pct, 90);
    assert.deepEqual(v.puntos.map((p) => [p.codigo, p.ven]), [["LAB-TR1-P01-APTO03-C01", 2]]);
  });

  it("con dos partidas el avance pesa por el monto de cada una, no por cantidades de unidades distintas", () => {
    const tarea = { id: "a1", tipo: "partida" as const, costo: 400, asignaciones: [{ partida: "piso", pct: 100, costo: 300 }, { partida: "guarda", pct: 100, costo: 100 }] };
    const el = (g: string, itemId: string, cantidad: number) => ({ ifcGuid: g, modelId: "m", itemId, cantidad, memoria: {}, ejecutado: null }) as unknown as ElementoVinculado;
    const v = vistaActividad(tarea, [el("g1", "piso", 10), el("g2", "piso", 10), el("g3", "guarda", 500)], [
      { guid: "g1", modelId: "m", estado: "ejecutado_visualmente", porcentaje: null },
      { guid: "g2", modelId: "m", estado: "no_iniciado", porcentaje: null },
      { guid: "g3", modelId: "m", estado: "ejecutado_visualmente", porcentaje: null },
    ], []);
    // piso: half done → 150 of 300; guarda: done → 100 of 100; (150 + 100) / 400 = 62.5 %.
    assert.equal(v.pct, 62.5);
  });

  it("los elementos ligados a la actividad por IFCGUID también se ven: sin partidas pesan uno cada uno", () => {
    // «columnas» made by hand: no partidas, two elements linked to it straight.
    const columnas = { id: "columnas", tipo: "partida" as const, costo: 0, asignaciones: [] };
    const estados = [{ guid: G(1), modelId: "m1", estado: "ejecutado_visualmente" as const, porcentaje: null }];
    const v = vistaActividad(columnas, [], estados, [], 50, [{ ifcGuid: G(1), modelId: "m1" }, { ifcGuid: G(2), modelId: "m1" }, { ifcGuid: G(2), modelId: "m1" }]);
    assert.equal(v.total, 2);
    assert.deepEqual([v.grupos.ejecutado.map((e) => e.ifcGuid), v.grupos.sin_validar.map((e) => e.ifcGuid)], [[G(1)], [G(2)]]);
    assert.equal(v.pct, 100);
    // Before: by its partidas only, nothing.
    assert.equal(vistaActividad(columnas, [], estados, []).total, 0);
  });

  it("con partidas, un elemento ligado a la actividad cuenta en su partida aunque esté fuera de su ubicación; los demás solo se ven", () => {
    const tarea = { id: "a1", tipo: "partida" as const, costo: 100, asignaciones: [{ partida: "mam", pct: 100, costo: 100 }], ubicacion: [{ columna: "piso", valor: "P01" }] };
    const estados = [
      { guid: G(1), modelId: "m1", estado: "ejecutado_visualmente" as const, porcentaje: null },
      { guid: G(4), modelId: "m1", estado: "no_iniciado" as const, porcentaje: null },
      { guid: G(9), modelId: "m1", estado: "no_iniciado" as const, porcentaje: null },
    ];
    // Element 4 is in P02 but linked to the activity; element 9 has no partida of it.
    const v = vistaActividad(tarea, [el(1, "mam", 30), el(4, "mam", 10, "P02")], estados, [], 50, [{ ifcGuid: G(4), modelId: "m1" }, { ifcGuid: G(9), modelId: "m1" }]);
    assert.equal(v.total, 3);
    // (30 × 100 % + 10 × 0 %) / 40 = 75 %: element 9 has no cost and doesn't move the %.
    assert.equal(v.pct, 75);
    assert.deepEqual(metradoValidado(tarea, [el(1, "mam", 30), el(4, "mam", 10, "P02")], estados, 50, [{ ifcGuid: G(4), modelId: "m1" }]), { validado: 30, total: 40 });
  });

  it("una partida del presupuesto es su propia actividad; sin estados validados el % no existe", () => {
    const v = vistaActividad({ id: "panete", tipo: "partida", costo: 5 }, [el(5, "panete", null), el(6, "panete", null)], [], []);
    assert.equal(v.total, 2);
    assert.equal(v.grupos.sin_validar.length, 2);
    assert.equal(v.pct, null);
  });
});

describe("capturas 360° y tarjeta sincronizada (rediseño de Programación, fase 6)", () => {
  it("la última captura validada es la más reciente que el inspector validó", () => {
    const c = (id: string, tomadaEn: string, validadaEn: string | null) => ({ id, puntoId: "p1", tomadaEn, inspector: "Ana", validadaEn, validadaPor: validadaEn ? "Luis" : "", miniatura: "" });
    assert.equal(ultimaValidada([c("a", "2026-12-01T10:00:00Z", "2026-12-02T10:00:00Z"), c("b", "2026-12-12T10:00:00Z", "2026-12-12T16:00:00Z"), c("c", "2026-12-13T10:00:00Z", null)])?.id, "b");
    assert.equal(ultimaValidada([c("c", "2026-12-13T10:00:00Z", null)]), null);
  });

  it("adelanto o atraso en días hábiles frente a lo programado a hoy", () => {
    // 14 days of 8 h (112 h); by today 4 days should be done (32 h); 65 % validated = 72.8 h → +5.1 days.
    assert.equal(adelantoDias({ es: 0, ef: 112 }, 65, 32, 8), 5.1);
    // 15 % when 33 % was due: behind.
    assert.equal(adelantoDias({ es: 0, ef: 96 }, 15, 32, 8), -2.2);
    assert.equal(adelantoDias({ es: 0, ef: 96 }, null, 32, 8), null);
    // Not due yet and not started: on time.
    assert.equal(adelantoDias({ es: 200, ef: 296 }, 0, 32, 8), 0);
  });

  it("metrado validado: lo ejecutado completo y lo en ejecución por su %", () => {
    const tarea = { id: "mam", tipo: "partida" as const };
    const elementos = [el(1, "mam", 30), el(2, "mam", 10), el(3, "mam", 10)];
    const estados = [
      { guid: G(1), modelId: "m1", estado: "ejecutado_visualmente" as const, porcentaje: null },
      { guid: G(2), modelId: "m1", estado: "en_ejecucion" as const, porcentaje: 60 },
    ];
    assert.deepEqual(metradoValidado(tarea, elementos, estados), { validado: 36, total: 50 });
    assert.equal(metradoValidado(tarea, [el(1, "mam", null)], estados), null);
  });
});
