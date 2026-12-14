import { test } from "node:test";
import assert from "node:assert/strict";
import { calcularSubpresupuesto, type MetradoModelo } from "./calc";
import { documentoVacio, resolverPresupuesto } from "./doc";
import { filasPendientes, revisarSubpresupuesto } from "./revision";
import type { ItemPartida, PresupuestoDoc } from "./types";

function caso(partidas: Partial<ItemPartida>[], modelo: Record<string, number> = {}) {
  const d: PresupuestoDoc = documentoVacio();
  d.insumos = {
    con: { codigo: "", descripcion: "CONCRETO", unidad: "M3", precio: 440_000, tipo: "MT", iu: "", omniclass: "" },
    ofi: { codigo: "", descripcion: "OFICIAL", unidad: "HH", precio: 22_500, tipo: "MO", iu: "", omniclass: "" },
    gra: { codigo: "", descripcion: "GRAVA SIN COTIZAR", unidad: "M3", precio: 0, tipo: "MT", iu: "", omniclass: "" },
    her: { codigo: "", descripcion: "HERRAMIENTA MENOR", unidad: "%MO", precio: 0, tipo: "EQ", iu: "", omniclass: "" },
  };
  d.subpresupuestos[0].items = [
    { id: "t1", tipo: "titulo", nivel: 0, descripcion: "PRELIMINARES" },
    { id: "t2", tipo: "titulo", nivel: 0, descripcion: "ESTRUCTURA" },
    ...partidas.map((p, k) => ({
      id: `p${k + 1}`, tipo: "partida" as const, nivel: 1, codigo: "", descripcion: `PARTIDA ${k + 1}`, unidad: "M3", omniclass: "", rendimiento: 6, jornada: 8, metrado: 10, origenId: null,
      componentes: [{ tipo: "insumo" as const, id: "con", cuadrilla: null, cantidad: 1.05 }, { tipo: "insumo" as const, id: "ofi", cuadrilla: 1, cantidad: 0 }, { tipo: "insumo" as const, id: "her", cuadrilla: null, cantidad: 5 }],
      ...p,
    })),
  ];
  const mm = new Map<string, MetradoModelo>(Object.entries(modelo).map(([id, valor]) => [id, { valor, elementos: 3, campoLabel: "Volumen" }]));
  const efectivo = (id: string) => (d.subpresupuestos[0].items.find((i) => i.id === id && i.tipo === "partida" && i.modo === "manual") ? null : mm.get(id) ?? null);
  const calc = calcularSubpresupuesto(d.subpresupuestos[0], resolverPresupuesto(d), efectivo);
  return { calc, mm };
}

test("una partida con análisis completo y metrado está revisada (el %MO no pide precio)", () => {
  const { calc, mm } = caso([{}]);
  const r = revisarSubpresupuesto(calc.filas, new Set(), mm);
  assert.deepEqual([r.total, r.revisadas, r.pendientes.size], [1, 1, 0]);
});

test("motivos del análisis: sin insumos, rendimiento en cero, sin precio y metrado en cero", () => {
  const { calc, mm } = caso([
    { componentes: [] },
    { rendimiento: 0 },
    { componentes: [{ tipo: "insumo", id: "gra", cuadrilla: null, cantidad: 1 }] },
    { metrado: 0 },
    { componentes: [{ tipo: "insumo", id: "borrado", cuadrilla: null, cantidad: 1 }] },
  ]);
  const r = revisarSubpresupuesto(calc.filas, new Set(), mm);
  assert.equal(r.revisadas, 0);
  assert.deepEqual(r.pendientes.get("p1"), ["El análisis no tiene insumos."]);
  assert.ok(r.pendientes.get("p2")!.includes("El rendimiento está en cero."));
  assert.deepEqual(r.pendientes.get("p3"), ["Sin precio: GRAVA SIN COTIZAR."]);
  assert.deepEqual(r.pendientes.get("p4"), ["El metrado está en cero."]);
  assert.deepEqual(r.pendientes.get("p5"), ["(insumo no encontrado): El insumo ya no existe."]);
});

test("la cantidad del modelo: sin elementos o con un metrado escrito distinto queda pendiente", () => {
  const { calc, mm } = caso([{}, { modo: "manual", metrado: 10 }, { modo: "manual", metrado: 0.54 }, {}], { p2: 0.54, p3: 0.54, p4: 0.54 });
  const r = revisarSubpresupuesto(calc.filas, new Set(["p1", "p2", "p3", "p4"]), mm);
  assert.deepEqual(r.pendientes.get("p1"), ["Mide elementos del modelo, pero no tiene elementos vinculados."]);
  assert.deepEqual(r.pendientes.get("p2"), ["El metrado escrito (10) no es el del modelo (0.54 M3)."]);
  assert.equal(r.pendientes.has("p3"), false);
  assert.equal(r.pendientes.has("p4"), false);
});

test("el filtro deja las pendientes con sus capítulos y quita los capítulos sin pendientes", () => {
  const { calc, mm } = caso([{}, { metrado: 0 }]);
  const r = revisarSubpresupuesto(calc.filas, new Set(), mm);
  assert.deepEqual(filasPendientes(calc.filas, r.pendientes).map((f) => f.item.id), ["t2", "p2"]);
});
