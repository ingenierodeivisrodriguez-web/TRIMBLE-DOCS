import { test } from "node:test";
import assert from "node:assert/strict";
import { documentoVacio } from "./doc";
import { compararConflicto, conflictoVacio } from "./conflicto";
import type { ItemPartida, PresupuestoDoc } from "./types";

function doc(cambios: Record<string, Partial<ItemPartida>> = {}, quitar: string[] = [], precio = 440_000): PresupuestoDoc {
  const d = documentoVacio();
  d.subpresupuestos[0].id = "sp1";
  d.insumos = {
    con: { codigo: "", descripcion: "CONCRETO 3000 PSI", unidad: "M3", precio, tipo: "MT", iu: "", omniclass: "" },
    ofi: { codigo: "", descripcion: "OFICIAL", unidad: "HH", precio: 22_500, tipo: "MO", iu: "", omniclass: "" },
  };
  const base = (id: string, descripcion: string): ItemPartida => ({
    id, tipo: "partida", nivel: 1, codigo: "", descripcion, unidad: "M3", omniclass: "", rendimiento: 6, jornada: 8, metrado: 10, origenId: null, modo: "manual",
    componentes: [{ tipo: "insumo", id: "con", cuadrilla: null, cantidad: 1.05 }, { tipo: "insumo", id: "ofi", cuadrilla: 1, cantidad: 0 }],
  });
  d.subpresupuestos[0].items = [
    { id: "t", tipo: "titulo", nivel: 0, descripcion: "ESTRUCTURA" },
    ...["c1", "c2", "c3"].filter((id) => !quitar.includes(id)).map((id) => ({ ...base(id, `PARTIDA ${id}`), ...cambios[id] })),
  ];
  return d;
}

test("sin cambios de la otra persona no hay nada que mostrar", () => {
  const c = compararConflicto(doc(), doc({ c1: { metrado: 99 } }), doc());
  assert.ok(conflictoVacio(c));
});

test("muestra lo que cambió la otra persona y lo que tiene usted, y marca los choques", () => {
  const base = doc();
  const suya = doc({ c1: { metrado: 12 }, c2: { rendimiento: 7 } });
  const mia = doc({ c1: { metrado: 15 }, c2: { descripcion: "PARTIDA c2 corregida" } });
  const c = compararConflicto(base, mia, suya);
  assert.deepEqual(c.partidas.map((p) => [p.itemId, p.choque]), [["c1", true], ["c2", false]]);
  assert.deepEqual(c.partidas[0].campos, [{ campo: "Metrado", base: "10 M3", suya: "12 M3", mia: "15 M3", choque: true }]);
  assert.deepEqual(c.partidas[1].campos.map((x) => [x.campo, x.suya, x.mia]), [["Rendimiento", "7 M3/día", "6 M3/día"]]);
  assert.equal(c.choques, 1);
});

test("el mismo cambio en las dos versiones no es un choque", () => {
  const c = compararConflicto(doc(), doc({ c1: { jornada: 10 } }), doc({ c1: { jornada: 10 } }));
  assert.equal(c.partidas[0].campos[0].choque, false);
  assert.equal(c.choques, 0);
});

test("un cambio de precio mueve el CU pero no cuenta como cambio del análisis", () => {
  const c = compararConflicto(doc(), doc(), doc({}, [], 450_000));
  assert.deepEqual(c.partidas, []);
  assert.deepEqual(c.precios.map((p) => [p.descripcion, p.base, p.suya, p.mia, p.choque]), [["CONCRETO 3000 PSI", "440,000.00", "450,000.00", "440,000.00", false]]);
});

test("cambios del análisis: el CU y la cantidad de insumos de cada versión", () => {
  const suya = doc({ c1: { componentes: [{ tipo: "insumo", id: "con", cuadrilla: null, cantidad: 1.1 }] } });
  const [p] = compararConflicto(doc(), doc(), suya).partidas;
  assert.equal(p.campos[0].campo, "Análisis (CU)");
  assert.equal(p.campos[0].suya, "484,000.00 · 1 insumo(s)");
});

test("partidas creadas y eliminadas por la otra persona; eliminar una que usted cambió es un choque", () => {
  const base = doc({}, ["c3"]);
  const suya = doc({}, ["c1"]);
  const mia = doc({ c1: { metrado: 20 } }, ["c3"]);
  const c = compararConflicto(base, mia, suya);
  assert.deepEqual(c.partidas.map((p) => [p.itemId, p.tipo, p.choque]), [["c1", "eliminada", true], ["c3", "creada", false]]);
});

test("otros cambios: capítulos, pie y gastos generales", () => {
  const suya = doc();
  suya.subpresupuestos[0].items[0] = { id: "t", tipo: "titulo", nivel: 0, descripcion: "ESTRUCTURA Y CIMENTACIÓN" };
  suya.subpresupuestos[0].pie = [];
  const c = compararConflicto(doc(), doc(), suya);
  assert.deepEqual(c.otros, ["Capítulos (agregó, quitó o renombró alguno).", "El pie del presupuesto (utilidad, impuestos…)."]);
});

test("las líneas del metrado manual que cambió la otra persona se muestran", () => {
  const l = { id: "l1", descripcion: "Losa de escalera", ubicacion: "", veces: 2, largo: 4, ancho: 3, alto: 0.15, cantidad: null };
  const c = compararConflicto(doc(), doc(), doc({ c1: { lineasMetrado: [l] } }));
  assert.deepEqual(c.partidas[0].campos.map((x) => [x.campo, x.base, x.suya]), [["Metrado manual", "—", "1 línea(s) · 3.6 M3"]]);
});

