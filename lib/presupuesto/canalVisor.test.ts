import { test } from "node:test";
import assert from "node:assert/strict";
import { crearCanalVisor, type SeleccionVisor } from "./canalVisor";

test("la fila elegida en la memoria se selecciona en el visor que muestra la partida", () => {
  const canal = crearCanalVisor();
  const pedidos: string[][] = [];
  canal.registrar({ itemId: "p1", seleccionar: async (g) => void pedidos.push(g) });
  assert.equal(canal.pedir("p1", ["A"]), true);
  assert.deepEqual(pedidos, [["A"]]);
});

test("si el visor muestra otra partida, la selección espera a que cargue la pedida", () => {
  const canal = crearCanalVisor();
  const pedidos: string[][] = [];
  canal.registrar({ itemId: "p2", seleccionar: async (g) => void pedidos.push(g) });
  assert.equal(canal.pedir("p1", ["A"]), false);
  assert.equal(pedidos.length, 0);
  canal.registrar({ itemId: "p1", seleccionar: async (g) => void pedidos.push(g) });
  assert.deepEqual(pedidos, [["A"]]);
  canal.registrar({ itemId: "p1", seleccionar: async (g) => void pedidos.push(g) });
  assert.equal(pedidos.length, 1); // used once
});

test("el eco del visor de lo que pidió la tabla no vuelve a avisar (sin bucles)", () => {
  const canal = crearCanalVisor();
  const avisos: (SeleccionVisor | null)[] = [];
  canal.suscribir((s) => avisos.push(s));
  canal.registrar({ itemId: "p1", seleccionar: async () => undefined });
  canal.pedir("p1", ["A"]);
  canal.desdeVisor("p1", ["A"]);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0]?.origen, "tabla");
});

test("lo elegido en el visor llega a la tabla, y vaciar la selección también", () => {
  const canal = crearCanalVisor();
  const avisos: (SeleccionVisor | null)[] = [];
  const quitar = canal.suscribir((s) => avisos.push(s));
  canal.desdeVisor("p1", ["B", "C"]);
  canal.desdeVisor("p1", []);
  assert.deepEqual(avisos.map((a) => [a?.origen, a?.guids.join()]), [["visor", "B,C"], ["visor", ""]]);
  quitar();
  canal.desdeVisor("p1", ["D"]);
  assert.equal(avisos.length, 2);
});

test("el estado de cada elemento que revisó el visor llega a la memoria de esa partida", () => {
  const canal = crearCanalVisor();
  const avisos: string[] = [];
  canal.suscribirEstados((id) => avisos.push(id));
  canal.publicarEstados("p1", new Map([["A", { estado: "falta" as const, motivos: ["No está."] }]]));
  assert.deepEqual(avisos, ["p1"]);
  assert.equal(canal.estados("p1")?.get("A")?.estado, "falta");
  assert.equal(canal.estados("p2"), null);
});

test("«Propiedades» lee el elemento elegido en el visor del panel y se entera de cada cambio de selección", async () => {
  const canal = crearCanalVisor();
  let avisos = 0;
  canal.suscribirSeleccion(() => avisos++);
  assert.equal(canal.leerPropiedades(), null); // el visor del panel no está abierto
  const ficha = { nombre: "Columna C-12", clase: "IfcColumn", modelo: "Estructura.ifc", ifcGuid: null, grupos: [] };
  canal.registrar({ itemId: "p1", seleccionar: async () => {}, propiedades: async () => ficha });
  canal.avisarSeleccion();
  assert.equal(avisos, 2);
  assert.deepEqual(await canal.leerPropiedades(), ficha);
});
