import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { direccionAccion, posicionAccion, rayoCaja } from "./acciones3d";
import type { Caja } from "./elementos";

const cerca = (a: number[], b: number[], tol = 1e-6) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= tol, `${a} ≠ ${b}`));
const caja = (min: [number, number, number], max: [number, number, number]): Caja => ({ min, max });

describe("posición 3D de una acción", () => {
  it("con yaw 0 mira hacia el rumbo; el yaw crece hacia la derecha (azimut = rumbo − yaw)", () => {
    cerca(direccionAccion(90, 0, 0), [0, 1, 0]);
    cerca(direccionAccion(90, Math.PI / 2, 0), [1, 0, 0]);
    cerca(direccionAccion(0, 0, Math.PI / 2), [0, 0, 1]);
  });

  it("un rayo entra a la caja por su cara más cercana, o no la toca", () => {
    assert.equal(rayoCaja([0, 0, 1.5], [1, 0, 0], caja([3, -1, 0], [3.2, 1, 3])), 3);
    assert.equal(rayoCaja([0, 0, 1.5], [-1, 0, 0], caja([3, -1, 0], [3.2, 1, 3])), null);
    assert.equal(rayoCaja([0, 0, 1.5], [1, 0, 0], caja([3, 2, 0], [3.2, 4, 3])), null);
  });

  it("el pin queda justo antes del primer elemento que encuentra; sin choque, a 2 m; sin rumbo, en el trípode", () => {
    const cajas = [caja([5, -1, 0], [5.2, 1, 3]), caja([3, -1, 0], [3.2, 1, 3]), caja([0.1, -0.1, 0], [0.2, 0.1, 3])];
    cerca(posicionAccion([0, 0, 1.5], 0, 0, 0, cajas), [2.95, 0, 1.5]);
    cerca(posicionAccion([0, 0, 1.5], 180, 0, 0, cajas), [-2, 0, 1.5]);
    assert.deepEqual(posicionAccion([1, 2, 3], null, 0.4, 0.1, cajas), [1, 2, 3]);
  });
});
