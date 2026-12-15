import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estirarFin, moverInicio } from "./arrastre";
import { calcularSubpresupuesto } from "./calc";
import { documentoVacio, resolverPresupuesto } from "./doc";
import { programacionVacia, programar, tareasDe } from "./programacion";
import type { ItemPartida, PresupuestoDoc, Programacion } from "./types";

const LV = { horasSemana: [8, 8, 8, 8, 8, 0, 0], jornada: 8, especiales: [{ fecha: "2026-10-12", horas: 0, nombre: "Día de la Raza" }] };

const partida = (id: string): ItemPartida => ({
  id, tipo: "partida", nivel: 1, codigo: "", descripcion: id.toUpperCase(), unidad: "M2", omniclass: "", rendimiento: 10, jornada: 8,
  componentes: [{ tipo: "insumo", id: "cem", cuadrilla: null, cantidad: 1 }], metrado: 10, origenId: null,
});

function documento(): PresupuestoDoc {
  const doc = documentoVacio();
  doc.insumos = { cem: { codigo: "", descripcion: "CEMENTO", unidad: "BOL", precio: 1000, tipo: "MT", iu: "", omniclass: "" } };
  doc.subpresupuestos[0].items = [{ id: "t1", tipo: "titulo", nivel: 0, descripcion: "ESTRUCTURA" }, partida("muro"), partida("panete")];
  return doc;
}
const DOC = documento();
const CALC = new Map(DOC.subpresupuestos.map((sp) => [sp.id, calcularSubpresupuesto(sp, resolverPresupuesto(DOC), () => null)]));

/** Muro 5 days from Monday 05-10-2026, then pañete 3 days (Monday 12-10 is a holiday). */
const PROG: Programacion = {
  ...programacionVacia("2026-10-05"),
  calendario: LV,
  tareas: { muro: { duracion: 5 }, panete: { duracion: 3, predecesoras: [{ id: "muro", tipo: "FC", desfase: 0 }] } },
};
const fechas = (p: Programacion, id: string) => {
  const f = programar(DOC, CALC, p).porId.get(id)!;
  return [f.inicio, f.fin, f.duracion];
};

describe("arrastrar barras del Gantt (rediseño de Programación, fase 4)", () => {
  it("mover una barra más tarde fija su «no comenzar antes de»; un día no laborable pasa al siguiente hábil", () => {
    assert.deepEqual(fechas(PROG, "panete"), ["2026-10-13", "2026-10-15", 3]);
    const r = moverInicio(DOC, CALC, PROG, "panete", "2026-10-17"); // Saturday
    assert.ok(r.ok);
    assert.equal(tareasDe(r.prog).panete.inicio, "2026-10-19");
    assert.deepEqual(fechas(r.prog, "panete"), ["2026-10-19", "2026-10-21", 3]);
    assert.match(r.texto, /empieza el 19-10-2026 \(antes 13-10-2026\)/);
  });

  it("volver a la fecha que dan las predecesoras quita la fecha fija", () => {
    const movida = moverInicio(DOC, CALC, PROG, "panete", "2026-10-19");
    assert.ok(movida.ok);
    const r = moverInicio(DOC, CALC, movida.prog, "panete", "2026-10-12"); // holiday → 13-10
    assert.ok(r.ok);
    assert.deepEqual(tareasDe(r.prog).panete, { duracion: 3, predecesoras: [{ id: "muro", tipo: "FC", desfase: 0 }] });
  });

  it("antes de lo que permiten sus predecesoras no se mueve: avisa cuál la detiene", () => {
    const r = moverInicio(DOC, CALC, PROG, "panete", "2026-10-07");
    assert.equal(r.ok, false);
    assert.match((r as { aviso: string }).aviso, /no puede empezar el 07-10-2026: sus predecesoras \(\d+ MURO\) la dejan empezar desde el 13-10-2026/);
    const antes = moverInicio(DOC, CALC, PROG, "muro", "2026-10-01");
    assert.match((antes as { aviso: string }).aviso, /la programación empieza el 05-10-2026/);
  });

  it("estirar el borde derecho cambia la duración en días hábiles; un fin de semana vuelve al último día hábil", () => {
    const r = estirarFin(DOC, CALC, PROG, "muro", "2026-10-14"); // 5 + 13 and 14 (12 is a holiday)
    assert.ok(r.ok);
    assert.equal(tareasDe(r.prog).muro.duracion, 7);
    assert.deepEqual(fechas(r.prog, "panete"), ["2026-10-15", "2026-10-19", 3]);
    const corta = estirarFin(DOC, CALC, PROG, "muro", "2026-10-07");
    assert.ok(corta.ok);
    assert.equal(tareasDe(corta.prog).muro.duracion, 3);
    // Sunday goes back to Friday 09-10: the same 5 days, nothing changes.
    assert.deepEqual(estirarFin(DOC, CALC, PROG, "muro", "2026-10-11"), { ok: false, aviso: "" });
    assert.match((estirarFin(DOC, CALC, PROG, "panete", "2026-10-09") as { aviso: string }).aviso, /no puede terminar antes de empezar/);
  });
});
