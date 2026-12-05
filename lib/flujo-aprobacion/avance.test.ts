import { test } from "node:test";
import assert from "node:assert/strict";
import { avanceFlujo, avisoVence } from "./lista";

const flujo = {
  pasos: [
    { id: "p1", nombre: "Revisa", responsable: { tipo: "persona" as const, id: "ana", nombre: "Ana Ruiz" } },
    { id: "p2", nombre: "Interventoría", responsable: { tipo: "grupo" as const, id: "g1", nombre: "Interventoría" } },
    { id: "p3", nombre: "Aprueba", responsable: null },
  ],
};
const estados = (archivos: { estado: "pendiente" | "nueva-version" | "aprobado" | "rechazado" | "retirado"; pasoActual: number }[]) => avanceFlujo(flujo, archivos).map((p) => p.estado);

test("planos de la losa en Interventoría: Revisa completado, Interventoría activo, Aprueba pendiente", () => {
  assert.deepEqual(estados([{ estado: "pendiente", pasoActual: 1 }, { estado: "pendiente", pasoActual: 1 }]), ["completado", "activo", "pendiente"]);
});

test("archivos en pasos distintos: el primer paso sigue activo mientras uno espere ahí", () => {
  assert.deepEqual(estados([{ estado: "pendiente", pasoActual: 0 }, { estado: "pendiente", pasoActual: 2 }]), ["activo", "pendiente", "activo"]);
});

test("un rechazo en Revisa marca ese paso en rojo", () => {
  assert.deepEqual(estados([{ estado: "rechazado", pasoActual: 0 }, { estado: "pendiente", pasoActual: 1 }]), ["rechazado", "activo", "pendiente"]);
});

test("todo aprobado: todos los pasos completados; los retirados no cuentan", () => {
  assert.deepEqual(estados([{ estado: "aprobado", pasoActual: 2 }, { estado: "retirado", pasoActual: 0 }]), ["completado", "completado", "completado"]);
});

test("sin archivos: todos los pasos pendientes, con el nombre del responsable", () => {
  const a = avanceFlujo(flujo, []);
  assert.deepEqual(a.map((p) => p.estado), ["pendiente", "pendiente", "pendiente"]);
  assert.deepEqual(a.map((p) => p.responsable), ["Ana Ruiz", "Interventoría (grupo)", ""]);
});

test("aviso de vencimiento: vencido, hoy y mañana; nada si no hay archivos esperando o está desactivado", () => {
  const hoy = "2026-12-04";
  assert.deepEqual(avisoVence({ activo: true, vence: "2026-12-03" }, 2, hoy), { texto: "Vencido", tono: "rechazado" });
  assert.deepEqual(avisoVence({ activo: true, vence: hoy }, 1, hoy), { texto: "Vence hoy", tono: "aviso" });
  assert.deepEqual(avisoVence({ activo: true, vence: "2026-12-05" }, 1, hoy), { texto: "Mañana", tono: "aviso" });
  assert.equal(avisoVence({ activo: true, vence: "2026-12-09" }, 1, hoy), null);
  assert.equal(avisoVence({ activo: true, vence: "2026-12-03" }, 0, hoy), null);
  assert.equal(avisoVence({ activo: false, vence: "2026-12-03" }, 2, hoy), null);
});

test("flujo editado después: los círculos siguen los pasos propios del archivo rechazado", () => {
  // The flow now has only «Aprueba», but its file kept four steps and was rejected at «Revisa».
  const editado = { pasos: [{ id: "p1", nombre: "Aprueba", responsable: null }] };
  const propios = [
    { id: "p1", nombre: "Aprueba" },
    { id: "p2", nombre: "Revisa" },
    { id: "p3", nombre: "Revisar" },
    { id: "p4", nombre: "Revisar ajuste" },
  ];
  const a = avanceFlujo(editado, [{ estado: "rechazado", pasoActual: 1, pasos: propios }]);
  assert.deepEqual(a.map((p) => [p.nombre, p.estado]), [
    ["Aprueba", "completado"],
    ["Revisa", "rechazado"],
    ["Revisar", "pendiente"],
    ["Revisar ajuste", "pendiente"],
  ]);
});

test("archivos con pasos distintos: se dibujan los del flujo y un paso que el archivo no tiene no se da por hecho", () => {
  const editado = { pasos: [{ id: "p1", nombre: "Aprueba", responsable: null }] };
  const viejos = [{ id: "p9", nombre: "Revisa" }, { id: "p8", nombre: "Aprueba" }];
  const nuevos = [{ id: "p1", nombre: "Aprueba" }];
  const a = avanceFlujo(editado, [
    { estado: "rechazado", pasoActual: 1, pasos: viejos },
    { estado: "aprobado", pasoActual: 0, pasos: nuevos },
  ]);
  assert.deepEqual(a.map((p) => p.estado), ["pendiente"]);
});
