import { test } from "node:test";
import assert from "node:assert/strict";
import { desescalar, disponibles, eliminarGrupo, escalar, mover, nuevoGrupo, renombrar, tipoDe } from "./barraEdt";
import { programacionVacia } from "./programacion";
import type { Programacion } from "./types";

// TORRE 1 > PISO 01 (a1, a2) and PISO 02 (a3); TORRE 2 (a4).
function prog(): Programacion {
  return {
    ...programacionVacia("2026-12-01"),
    edt: [
      { id: "t1", padre: null, nombre: "TORRE 1", responsable: "", ubicacion: [] },
      { id: "p1", padre: "t1", nombre: "PISO 01", responsable: "", ubicacion: [] },
      { id: "p2", padre: "t1", nombre: "PISO 02", responsable: "", ubicacion: [] },
      { id: "t2", padre: null, nombre: "TORRE 2", responsable: "", ubicacion: [] },
    ],
    actividades: [
      { id: "a1", nodo: "p1", nombre: "Columnas", asignaciones: [] },
      { id: "a2", nodo: "p1", nombre: "Placa", asignaciones: [] },
      { id: "a3", nodo: "p2", nombre: "Mampostería", asignaciones: [] },
      { id: "a4", nodo: "t2", nombre: "Excavación", asignaciones: [] },
    ],
  };
}
const ok = (r: { prog: Programacion } | { error: string }) => {
  if ("error" in r) throw new Error(r.error);
  return r.prog;
};

test("renombrar: el grupo queda en mayúsculas, el paquete como se escribió; vacío no", () => {
  assert.equal(ok(renombrar(prog(), "p1", "  piso   uno ")).edt!.find((n) => n.id === "p1")!.nombre, "PISO UNO");
  assert.equal(ok(renombrar(prog(), "a1", "Columnas C-40x40")).actividades!.find((a) => a.id === "a1")!.nombre, "Columnas C-40x40");
  assert.deepEqual(renombrar(prog(), "a1", "   "), { error: "El nombre no puede quedar vacío." });
  assert.equal(tipoDe(prog(), "zz"), null);
});

test("subir y bajar: un paquete dentro de su grupo, un grupo dentro de su nivel", () => {
  const p = ok(mover(prog(), "a2", -1));
  assert.deepEqual(p.actividades!.filter((a) => a.nodo === "p1").map((a) => a.id), ["a2", "a1"]);
  assert.match((mover(prog(), "a1", -1) as { error: string }).error, /primer paquete/);
  // a3 is the only package of PISO 02: it doesn't jump to another group.
  assert.match((mover(prog(), "a3", 1) as { error: string }).error, /último paquete/);
  const g = ok(mover(prog(), "p2", -1));
  assert.deepEqual(g.edt!.filter((n) => n.padre === "t1").map((n) => n.id), ["p2", "p1"]);
});

test("escalar: el grupo entra al de arriba; el paquete entra al último subgrupo de su grupo", () => {
  const g = ok(escalar(prog(), "p2"));
  assert.equal(g.edt!.find((n) => n.id === "p2")!.padre, "p1");
  assert.match((escalar(prog(), "t1") as { error: string }).error, /No hay un grupo arriba/);
  // A package in TORRE 2 (no subgroups) can't go in; one added to TORRE 1 goes into PISO 02.
  assert.match((escalar(prog(), "a4") as { error: string }).error, /no tiene subgrupos/);
  const conT1 = { ...prog(), actividades: [...prog().actividades!, { id: "a5", nodo: "t1", nombre: "Cubierta", asignaciones: [] }] };
  assert.equal(ok(escalar(conT1, "a5")).actividades!.find((a) => a.id === "a5")!.nodo, "p2");
});

test("desescalar: el grupo sale detrás del suyo; el paquete sube al grupo de su grupo; nunca queda sin grupo", () => {
  const g = ok(desescalar(prog(), "p1"));
  assert.equal(g.edt!.find((n) => n.id === "p1")!.padre, null);
  assert.deepEqual(g.edt!.filter((n) => !n.padre).map((n) => n.id), ["t1", "p1", "t2"]);
  assert.equal(ok(desescalar(prog(), "a3")).actividades!.find((a) => a.id === "a3")!.nodo, "t1");
  assert.match((desescalar(prog(), "a4") as { error: string }).error, /siempre va dentro de un grupo/);
  assert.match((desescalar(prog(), "t2") as { error: string }).error, /primer nivel/);
});

test("nuevo grupo: queda después del elegido en su nivel, o después del grupo del paquete", () => {
  const r = nuevoGrupo(prog(), "p1", "nuevo");
  assert.deepEqual(r.prog.edt!.filter((n) => n.padre === "t1").map((n) => n.id), ["p1", "nuevo", "p2"]);
  assert.equal(nuevoGrupo(prog(), "a4", "n2").prog.edt!.find((n) => n.id === "n2")!.padre, null);
  assert.equal(nuevoGrupo(prog(), null, "n3").prog.edt!.at(-1)!.id, "n3");
});

test("eliminar grupo: lo que tiene pasa al de arriba; en el primer nivel con paquetes no", () => {
  const p = ok(eliminarGrupo(prog(), "p1"));
  assert.equal(p.actividades!.find((a) => a.id === "a1")!.nodo, "t1");
  assert.match((eliminarGrupo(prog(), "t2") as { error: string }).error, /primer nivel/);
});

test("disponibles dice por qué un botón no aplica", () => {
  const d = disponibles(prog(), "a1");
  assert.equal(d.bajar, null);
  assert.match(d.subir!, /primer paquete/);
  assert.match(d.escalar!, /no tiene subgrupos/);
  assert.equal(d.desescalar, null);
  assert.match(disponibles(prog(), null).subir!, /Elija/);
});
