import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dentroDelRango, direccionAccion, distanciaAlTripode, hastaElBorde, plantaDesdeFoto, posicionAccion, posicionDeAccion, posicionEnPlanta, rayoCaja, sitioDesdeMapa } from "./acciones3d";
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

describe("acción ubicada en el mapa del piso", () => {
  it("toma la x, y del mapa; la altura sigue el pitch de la foto sin pasar del piso ni del techo", () => {
    cerca(posicionEnPlanta([0, 0, 1.5], { x: 3, y: 4 }, 0), [3, 4, 1.5]);
    cerca(posicionEnPlanta([0, 0, 1.5], { x: 1, y: 0 }, Math.PI / 4), [1, 0, 2.5]);
    cerca(posicionEnPlanta([0, 0, 1.5], { x: 5, y: 0 }, Math.PI / 4), [5, 0, 3.1]);
    cerca(posicionEnPlanta([0, 0, 1.5], { x: 5, y: 0 }, -Math.PI / 4), [5, 0, 0.1]);
  });

  it("con sitio en el mapa manda el mapa; sin él, el rayo desde la foto", () => {
    const cajas = [caja([3, -1, 0], [3.2, 1, 3])];
    cerca(posicionDeAccion([0, 0, 1.5], 0, { yaw: 0, pitch: 0, plantaX: -2, plantaY: 1 }, cajas), [-2, 1, 1.5]);
    cerca(posicionDeAccion([0, 0, 1.5], 0, { yaw: 0, pitch: 0, plantaX: null, plantaY: null }, cajas), [2.95, 0, 1.5]);
    cerca(posicionDeAccion([0, 0, 1.5], null, { yaw: 0, pitch: 0, plantaX: 1, plantaY: 1 }, cajas), [1, 1, 1.5]);
  });
});

describe("la foto, el mapa y el visor 3D muestran el mismo sitio", () => {
  const rango = { minX: -4, minY: -4, maxX: 4, maxY: 4 };

  it("un rayo que sale por la ventana se queda en el borde del mapa", () => {
    assert.equal(hastaElBorde([0, 0, 1.5], [1, 0, 0], rango), 4);
    assert.equal(hastaElBorde([0, 0, 1.5], [1, 0, 0], null), Infinity);
    // sin choque iría a 2 m; con un muro a 10 m, el borde del mapa (4 m) manda
    cerca(posicionAccion([0, 0, 1.5], 0, 0, 0, [caja([10, -1, 0], [10.2, 1, 3])], rango), [3.95, 0, 1.5]);
    cerca(posicionAccion([3, 0, 1.5], 0, 0, 0, [], rango), [3.95, 0, 1.5]);
  });

  it("un sitio del mapa nunca queda fuera de su área", () => {
    assert.deepEqual(dentroDelRango({ x: 9, y: -9 }, rango), { x: 4, y: -4 });
    cerca(posicionEnPlanta([0, 0, 1.5], { x: 9, y: 0 }, 0, rango), [4, 0, 1.5]);
  });

  it("al mover el pin en el mapa, el pin de la foto mira hacia allí a la misma altura", () => {
    const s = sitioDesdeMapa([0, 0, 1.5], 90, { x: 2, y: 0 }, 2.5, rango);
    assert.deepEqual(s.planta, { x: 2, y: 0 });
    // rumbo 90 (yaw 0 mira a +Y); +X queda a la derecha: yaw = π/2
    cerca([s.yaw!, s.pitch!], [Math.PI / 2, Math.atan2(1, 2)]);
    // y el visor 3D lo pone en el mismo punto
    cerca(posicionDeAccion([0, 0, 1.5], 90, { yaw: s.yaw!, pitch: s.pitch!, plantaX: 2, plantaY: 0 }, [], rango), [2, 0, 2.5]);
    assert.deepEqual(sitioDesdeMapa([0, 0, 1.5], null, { x: 2, y: 0 }, 1.5, rango), { planta: { x: 2, y: 0 }, yaw: null, pitch: null });
  });

  it("al mover el pin en la foto, el del mapa gira a la misma distancia sin salir del área", () => {
    cerca(Object.values(plantaDesdeFoto([0, 0, 1.5], 90, 0, { x: 2, y: 0 }, rango)!), [0, 2]);
    cerca(Object.values(plantaDesdeFoto([0, 0, 1.5], 90, 0, { x: 6, y: 0 }, rango)!), [0, 4]);
    assert.equal(plantaDesdeFoto([0, 0, 1.5], 90, 0, null, rango), null);
  });
});

describe("distancia de una acción al trípode", () => {
  it("se mide en planta, con un decimal (la altura no cuenta)", () => {
    assert.equal(distanciaAlTripode([0, 0, 1.5], [3, 4, 2.6]), 5);
    assert.equal(distanciaAlTripode([10, 10, 0], [10.04, 11.26, 0]), 1.3);
  });
});
