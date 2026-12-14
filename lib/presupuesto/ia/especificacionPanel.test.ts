import { test } from "node:test";
import assert from "node:assert/strict";
import { pendienteDe, reemplaza } from "./especificacionPanel";
import type { BorradorIA } from "./tipos";

const b = (id: string, itemId: string, estado: BorradorIA["estado"], creado: string) =>
  ({ id, tarea: "edt", itemId, estado, creado, propuesta: { descripcion: "d", criterios: "c", confianza: "alta" } }) as BorradorIA;

test("la pestaña muestra el borrador pendiente más reciente de la partida", () => {
  const lista = [b("1", "c1", "pendiente", "2026-12-10"), b("2", "c1", "pendiente", "2026-12-14"), b("3", "c1", "rechazado", "2026-12-15"), b("4", "c2", "pendiente", "2026-12-16")];
  assert.equal(pendienteDe(lista, "c1")?.id, "2");
  assert.equal(pendienteDe(lista, "c9"), null);
});

test("aceptar avisa qué texto escrito antes se reemplaza", () => {
  assert.deepEqual(reemplaza({ descripcion: "Concreto 3000 psi", criterios: "" }, { descripcion: "Concreto de 21 MPa", criterios: "Cilindros" }), { descripcion: true, criterios: false });
  assert.deepEqual(reemplaza(undefined, { descripcion: "x", criterios: "y" }), { descripcion: false, criterios: false });
  assert.deepEqual(reemplaza({ descripcion: " igual ", criterios: "igual" }, { descripcion: "igual", criterios: "igual" }), { descripcion: false, criterios: false });
});
