import { test } from "node:test";
import assert from "node:assert/strict";
import { estadoPasos, tonoArchivo, tonoDocumento } from "./tonos";

test("cada estado del flujo tiene su color: por aprobar en azul, aprobado verde, rechazado rojo", () => {
  assert.equal(tonoDocumento("por-revisar"), "revision");
  assert.equal(tonoDocumento("por-aprobar"), "aprobacion");
  assert.equal(tonoDocumento("aprobado"), "aprobado");
  assert.equal(tonoDocumento("rechazado"), "rechazado");
  assert.equal(tonoDocumento("sin-archivos"), "cerrado");
});

test("un archivo con versión nueva sale como aviso y uno retirado como cerrado", () => {
  assert.equal(tonoArchivo("pendiente"), "revision");
  assert.equal(tonoArchivo("nueva-version"), "aviso");
  assert.equal(tonoArchivo("aprobado"), "aprobado");
  assert.equal(tonoArchivo("rechazado"), "rechazado");
  assert.equal(tonoArchivo("retirado"), "cerrado");
});

test("pasos: los anteriores completados, el actual activo y los siguientes pendientes", () => {
  assert.deepEqual(estadoPasos(3, 1, "en-curso"), ["completado", "activo", "pendiente"]);
});

test("pasos: un rechazo marca en rojo el paso donde se rechazó", () => {
  assert.deepEqual(estadoPasos(2, 0, "rechazado"), ["rechazado", "pendiente"]);
});

test("pasos: con todo aprobado, todos quedan completados", () => {
  assert.deepEqual(estadoPasos(3, 2, "aprobado"), ["completado", "completado", "completado"]);
});
