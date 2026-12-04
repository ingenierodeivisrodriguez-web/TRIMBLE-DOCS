import { test } from "node:test";
import assert from "node:assert/strict";
import { cuentaVistas, filasDeVista, pestanasPanel, vistaInicial } from "./vistas";

const cierre = { cuando: "2026-12-01T10:00:00Z", quien: "Ana" } as never;
const fila = (id: string, porRevisar: number, opciones: { activo?: boolean; cerrado?: boolean } = {}) => ({
  id,
  porRevisar,
  cierre: opciones.cerrado ? cierre : null,
  flujo: { activo: opciones.activo ?? true },
});

const filas = [
  fila("losa-N12", 3),
  fila("muros-sotano", 0),
  fila("redes-torre1", 0, { cerrado: true }),
  fila("viejo", 2, { activo: false }),
];

test("Mis pendientes: solo flujos abiertos con archivos que esperan mi paso", () => {
  assert.deepEqual(filasDeVista(filas, "pendientes").map((f) => f.id), ["losa-N12"]);
});

test("Cerrados: los cerrados por su última decisión y los desactivados", () => {
  assert.deepEqual(filasDeVista(filas, "cerrados").map((f) => f.id), ["redes-torre1", "viejo"]);
});

test("Todos los flujos: todos, también los cerrados", () => {
  assert.equal(filasDeVista(filas, "todos").length, 4);
});

test("las pestañas cuentan archivos pendientes y flujos", () => {
  assert.deepEqual(cuentaVistas(filas), { pendientes: { flujos: 1, archivos: 3 }, todos: 4, cerrados: 2 });
});

test("al abrir: Mis pendientes si algo me espera; si no, Todos los flujos", () => {
  assert.equal(vistaInicial(filas), "pendientes");
  assert.equal(vistaInicial([fila("muros-sotano", 0)]), "todos");
});

test("panel del flujo: Permisos solo para quien puede cambiar el flujo", () => {
  assert.deepEqual(pestanasPanel(true), ["archivos", "historial", "permisos", "comentarios"]);
  assert.deepEqual(pestanasPanel(false), ["archivos", "historial", "comentarios"]);
});
