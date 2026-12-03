import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anguloEnImagen, aPixel, calibracionDeVista, calibrarConDos, escalaDe, leerCalibracion, recorteDe } from "./plano";

const cerca = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

describe("calibración del plano con dos puntos", () => {
  it("plano derecho a 20 px por metro: escala, posición y la y del modelo hacia arriba en la imagen", () => {
    // C01 en (0, 0) está en el píxel (100, 500); C03 en (10, 5) en (300, 400).
    const c = calibrarConDos({ x: 0, y: 0 }, { u: 100, v: 500 }, { x: 10, y: 5 }, { u: 300, v: 400 });
    assert.ok(typeof c !== "string");
    cerca(escalaDe(c), 20);
    const p = aPixel(c, 5, 10);
    cerca(p.u, 200);
    cerca(p.v, 300);
    cerca(anguloEnImagen(c, 90), 90);
  });

  it("plano girado 90°: el norte del modelo queda a la izquierda de la imagen", () => {
    // +Y del modelo apunta hacia la izquierda del plano: (0,1) m → (−10 px, 0).
    const c = calibrarConDos({ x: 0, y: 0 }, { u: 500, v: 500 }, { x: 0, y: 10 }, { u: 400, v: 500 });
    assert.ok(typeof c !== "string");
    const p = aPixel(c, 10, 0);
    cerca(p.u, 500);
    cerca(p.v, 400);
    cerca(anguloEnImagen(c, 90), 180);
  });

  it("rechaza puntos del modelo muy juntos o clics en el mismo sitio", () => {
    assert.match(String(calibrarConDos({ x: 0, y: 0 }, { u: 0, v: 0 }, { x: 0.5, y: 0 }, { u: 100, v: 0 })), /más separados/);
    assert.match(String(calibrarConDos({ x: 0, y: 0 }, { u: 0, v: 0 }, { x: 5, y: 0 }, { u: 5, v: 5 })), /mismo sitio/);
  });
});

describe("plano tomado del visor 3D", () => {
  it("la calibración estimada centra la vista y pone la y del modelo hacia arriba", () => {
    const c = calibracionDeVista(10, 20, 40, 1200, 800);
    cerca(escalaDe(c), 20);
    const centro = aPixel(c, 10, 20);
    cerca(centro.u, 600);
    cerca(centro.v, 400);
    cerca(aPixel(c, 10, 30).v, 200);
  });
});

describe("de la imagen al modelo", () => {
  it("dePixel deshace aPixel con cualquier giro y escala", async () => {
    const { dePixel } = await import("./plano");
    const c = { a: [3, -4] as [number, number], b: [120, 80] as [number, number] };
    const p = aPixel(c, 7.5, -2.25);
    const m = dePixel(c, p.u, p.v);
    cerca(m.x, 7.5);
    cerca(m.y, -2.25);
  });
});

describe("datos del navegador y recorte del mapa", () => {
  it("solo acepta una calibración con números y escala razonable", () => {
    assert.deepEqual(leerCalibracion({ a: [2, 0], b: [1, 1] }), { a: [2, 0], b: [1, 1] });
    assert.equal(leerCalibracion({ a: [0, 0], b: [1, 1] }), null);
    assert.equal(leerCalibracion({ a: ["2", 0], b: [1, 1] }), null);
    assert.equal(leerCalibracion(null), null);
  });

  it("el mapa muestra la zona de los puntos con margen, dentro de la imagen", () => {
    const c = calibracionDeVista(0, 0, 100, 1000, 1000); // 10 px/m, centro (500, 500)
    assert.deepEqual(recorteDe(c, [{ x: -10, y: 0 }, { x: 10, y: 0 }], 1000, 1000), { u0: 350, v0: 450, u1: 650, v1: 550 });
    assert.deepEqual(recorteDe(c, [], 1000, 800), { u0: 0, v0: 0, u1: 1000, v1: 800 });
  });
});
