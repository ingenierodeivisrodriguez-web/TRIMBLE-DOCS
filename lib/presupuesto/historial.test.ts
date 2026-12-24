import { test } from "node:test";
import assert from "node:assert/strict";
import { documentoVacio } from "./doc";
import { cambioElementos, cambiosDocumento, insumosDePartida, MAX_LINEAS_HISTORIAL, motivoLimpio } from "./historial";
import type { ItemPartida, PresupuestoDoc } from "./types";

function doc(partidas: Partial<ItemPartida>[], precioConcreto = 440_000): PresupuestoDoc {
  const d = documentoVacio();
  d.subpresupuestos[0].nombre = "Estructura";
  d.insumos = {
    con: { codigo: "C1", descripcion: "CONCRETO 3000 PSI", unidad: "M3", precio: precioConcreto, tipo: "MT", iu: "", omniclass: "" },
    ofi: { codigo: "O1", descripcion: "OFICIAL", unidad: "HH", precio: 22_500, tipo: "MO", iu: "", omniclass: "" },
  };
  d.subpresupuestos[0].items = partidas.map((p) => ({
    id: "c1", tipo: "partida", nivel: 1, codigo: "", descripcion: "CONCRETO COLUMNAS", unidad: "M3", omniclass: "", rendimiento: 6, jornada: 8,
    componentes: [{ tipo: "insumo", id: "con", cuadrilla: null, cantidad: 1.05 }, { tipo: "insumo", id: "ofi", cuadrilla: 1, cantidad: 1.3333 }],
    metrado: 10, origenId: null, modo: "manual", ...p,
  })) as ItemPartida[];
  return d;
}

test("el primer guardado no deja historial: no hay con qué comparar", () => {
  assert.deepEqual(cambiosDocumento(null, doc([{}])), []);
});

test("un guardado sin cambios no deja historial", () => {
  assert.deepEqual(cambiosDocumento(doc([{}]), doc([{}])), []);
});

test("los cambios del análisis se describen en palabras de obra", () => {
  const antes = doc([{}]);
  const despues = doc([{ metrado: 12.5, rendimiento: 7, componentes: [{ tipo: "insumo", id: "con", cuadrilla: null, cantidad: 1.08 }, { tipo: "insumo", id: "ofi", cuadrilla: 2, cantidad: 2.2857 }] }]);
  const [e] = cambiosDocumento(antes, despues);
  assert.equal(e.accion, "modifico");
  assert.equal(e.itemId, "c1");
  assert.deepEqual(e.detalle, ["Metrado: 10 → 12.5 M3.", "Rendimiento: 6 → 7 M3/día.", "Cantidad de CONCRETO 3000 PSI: 1.05 → 1.08.", "Cuadrilla de OFICIAL: 1 → 2."]);
});

test("el metrado de una partida medida con el modelo no se registra como escrito", () => {
  assert.deepEqual(cambiosDocumento(doc([{ modo: "3d" }]), doc([{ modo: "3d", metrado: 99 }])), []);
});

test("partidas creadas y eliminadas, y precios cambiados", () => {
  const creada = cambiosDocumento(doc([]), doc([{}]));
  assert.equal(creada[0].accion, "creo");
  assert.match(creada[0].detalle[0], /Creó la partida en «Estructura»: 10 M3/);
  const eliminada = cambiosDocumento(doc([{}]), doc([]));
  assert.equal(eliminada[0].accion, "elimino");
  const precio = cambiosDocumento(doc([{}]), doc([{}], 450_000));
  assert.deepEqual(precio.map((e) => [e.accion, e.insumoId, e.itemId]), [["precio", "con", null]]);
  assert.equal(precio[0].detalle[0], "Precio de CONCRETO 3000 PSI: 440,000.00 → 450,000.00 por M3.");
});

test("insumos agregados y quitados, y cambios de la especificación", () => {
  const antes = doc([{ edt: { descripcion: "a", criterios: "b", responsable: "" } }]);
  const despues = doc([{ componentes: [{ tipo: "insumo", id: "ofi", cuadrilla: 1, cantidad: 1.3333 }], edt: { descripcion: "a2", criterios: "b", responsable: "Residente" } }]);
  assert.deepEqual(cambiosDocumento(antes, despues)[0].detalle, ["Quitó CONCRETO 3000 PSI.", "Cambió la descripción del trabajo.", "Responsable: — → Residente."]);
});

test("una entrada no pasa del máximo de líneas", () => {
  const muchos = Array.from({ length: 40 }, (_, k) => ({ tipo: "insumo" as const, id: `x${k}`, cuadrilla: null, cantidad: 1 }));
  const [e] = cambiosDocumento(doc([{}]), doc([{ componentes: muchos }]));
  assert.equal(e.detalle.length, MAX_LINEAS_HISTORIAL);
  assert.match(e.detalle.at(-1)!, /y \d+ cambio\(s\) más/);
});

test("vínculos del modelo, insumos de la partida y motivo", () => {
  assert.deepEqual(cambioElementos("c1", "2.1 CONCRETO", 3, 0).map((e) => e.accion), ["vinculo"]);
  assert.deepEqual(cambioElementos("c1", "2.1 CONCRETO", 0, 2)[0].detalle, ["Quitó 2 elemento(s) del modelo."]);
  assert.deepEqual(insumosDePartida({ componentes: [{ tipo: "insumo", id: "con", cuadrilla: null, cantidad: 1 }, { tipo: "subpartida", id: "s", cuadrilla: null, cantidad: 1 }, { tipo: "insumo", id: "con", cuadrilla: null, cantidad: 2 }] }), ["con"]);
  assert.equal(motivoLimpio("  ajuste   por  interventoría "), "ajuste por interventoría");
  assert.equal(motivoLimpio(""), null);
  assert.equal(motivoLimpio(5), null);
});

test("las líneas del metrado manual que se agregan, cambian o quitan quedan en el historial", () => {
  const l = (id: string, extra = {}) => ({ id, descripcion: "Losa de escalera", ubicacion: "Eje 3-4", veces: 2, largo: 4, ancho: 3, alto: 0.15, cantidad: null, ...extra });
  const vano = { id: "l2", descripcion: "Vano de ducto", ubicacion: "", veces: -1, largo: null, ancho: null, alto: null, cantidad: 0.36 };
  const [agrego] = cambiosDocumento(doc([{ modo: "3d" }]), doc([{ modo: "3d", lineasMetrado: [l("l1"), vano] }]));
  assert.deepEqual(agrego.detalle, [
    "Metrado manual: agregó «Losa de escalera» (Eje 3-4), 2 × 4.00 × 3.00 × 0.15 = 3.6 M3.",
    "Metrado manual: agregó «Vano de ducto», -1 × 0.36 = -0.36 M3.",
  ]);
  const [cambio] = cambiosDocumento(doc([{ modo: "3d", lineasMetrado: [l("l1"), vano] }]), doc([{ modo: "3d", lineasMetrado: [l("l1", { alto: 0.18 })] }]));
  assert.deepEqual(cambio.detalle, [
    "Metrado manual: cambió «Losa de escalera» (Eje 3-4), 2 × 4.00 × 3.00 × 0.18: 3.6 → 4.32 M3.",
    "Metrado manual: quitó «Vano de ducto», -0.36 M3.",
  ]);
  const [texto] = cambiosDocumento(doc([{ modo: "3d", lineasMetrado: [l("l1")] }]), doc([{ modo: "3d", lineasMetrado: [l("l1", { ubicacion: "Eje 4-5" })] }]));
  assert.deepEqual(texto.detalle, ["Metrado manual: cambió «Losa de escalera» (Eje 4-5)."]);
});

