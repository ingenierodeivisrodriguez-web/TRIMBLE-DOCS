import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calibracionDePlanta, contornoEnImagen, corteDePlanta, encuadrePlanta, hipotesisDeEscala, MARGEN_PLANTA_M, nivelDePiso, revisarPlanta } from "./capturaPlanta";
import type { Caja } from "./elementos";
import { aPixel, dePixel } from "./plano";

// Slab of TR1 · P04: 32 × 20 m, 0.2 m thick, its top at N+9.00.
const losa: Caja = { min: [100, 200, 8.8], max: [132, 220, 9] };
const cerca = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

describe("planta desde el modelo: nivel y corte", () => {
  it("con una losa, el piso es su cara superior", () => {
    assert.equal(nivelDePiso(losa), 9);
  });

  it("con una columna (alta), el piso es su base", () => {
    assert.equal(nivelDePiso({ min: [0, 0, 6], max: [0.4, 0.4, 8.8] }), 6);
  });

  it("el corte va a 1,20 m sobre el piso, en el centro del piso, en milímetros y horizontal", () => {
    const c = corteDePlanta(losa);
    assert.deepEqual(c, { positionX: 116000, positionY: 210000, positionZ: 10200, directionX: 0, directionY: 0, directionZ: 1 });
  });
});

describe("planta desde el modelo: encuadre de la cámara", () => {
  it("la cámara mira recto hacia abajo, con el +Y del modelo arriba, en proyección ortogonal", () => {
    const e = encuadrePlanta(losa, 16 / 10);
    assert.equal(e.camara.yaw, 0);
    assert.equal(e.camara.pitch, 0);
    assert.equal(e.camara.projectionType, "ortho");
    assert.deepEqual([e.camara.position.x, e.camara.position.y], [116, 210]);
    assert.ok(e.camara.position.z > 10.2, "la cámara queda por encima del corte");
  });

  it("losa de 32 × 20 m en imagen 16:10: manda el fondo (20 m + 1 m a cada lado = 22 m)", () => {
    const e = encuadrePlanta(losa, 16 / 10);
    assert.equal(e.orthoSize, 22);
    assert.equal(e.camara.orthoSize, 22);
  });

  it("piso muy ancho: manda el ancho (40 m + 2 m de margen / 1,6 = 26,25 m de alto)", () => {
    assert.equal(encuadrePlanta({ min: [0, 0, 0], max: [40, 10, 0.2] }, 16 / 10).orthoSize, 26.25);
  });

  it("piso alargado en Y: manda el alto (más el margen de 1 m a cada lado)", () => {
    const e = encuadrePlanta({ min: [0, 0, 0], max: [10, 40, 0.2] }, 16 / 10);
    assert.equal(e.orthoSize, 40 + 2 * MARGEN_PLANTA_M);
  });

  it("una proporción que no sirve usa 16:10", () => {
    assert.equal(encuadrePlanta(losa, 0).orthoSize, encuadrePlanta(losa, 1.6).orthoSize);
    assert.equal(encuadrePlanta(losa, Number.NaN).orthoSize, 22);
  });
});

describe("planta desde el modelo: calibración exacta", () => {
  const e = encuadrePlanta(losa, 1600 / 1000);
  const cal = calibracionDePlanta(e, 1600, 1000);

  it("el centro del piso cae en el centro de la imagen", () => {
    const p = aPixel(cal, 116, 210);
    cerca(p.u, 800, 1e-3);
    cerca(p.v, 500, 1e-3);
  });

  it("el norte del modelo (+Y) queda arriba y el este (+X) a la derecha", () => {
    const n = aPixel(cal, 116, 215);
    const o = aPixel(cal, 121, 210);
    assert.ok(n.v < 500);
    assert.ok(o.u > 800);
  });

  it("la losa queda centrada y arriba le sobra exactamente 1 m de margen", () => {
    const izq = aPixel(cal, 100, 210).u;
    const der = aPixel(cal, 132, 210).u;
    cerca(izq, 1600 - der, 1e-3);
    cerca(aPixel(cal, 116, 220).v, 1000 / 22, 1e-2);
    cerca(1000 - aPixel(cal, 116, 200).v, 1000 / 22, 1e-2);
  });

  it("ida y vuelta: un píxel vuelve al mismo punto del modelo", () => {
    const p = aPixel(cal, 103.4, 217.9);
    const m = dePixel(cal, p.u, p.v);
    cerca(m.x, 103.4, 1e-4);
    cerca(m.y, 217.9, 1e-4);
  });
});

describe("planta desde el modelo: revisión de la imagen", () => {
  it("con el encuadre correcto, el piso queda completo y no hay aviso", () => {
    const e = encuadrePlanta(losa, 1.6);
    assert.equal(revisarPlanta(calibracionDePlanta(e, 1600, 1000), losa, 1600, 1000), null);
  });

  it("si la imagen sale de otra proporción que la pedida, una esquina queda afuera y se pide calibrar", () => {
    const e = encuadrePlanta(losa, 1.6);
    assert.match(revisarPlanta(calibracionDePlanta(e, 1000, 1000), losa, 1000, 1000) ?? "", /no quedó completo/);
  });

  it("si la escala real del visor fuera muy distinta, el piso queda diminuto y se pide calibrar", () => {
    const e = encuadrePlanta(losa, 1.6);
    const mala = calibracionDePlanta({ ...e, orthoSize: e.orthoSize * 5 }, 1600, 1000);
    assert.match(revisarPlanta(mala, losa, 1600, 1000) ?? "", /muy pequeño/);
  });

  it("una imagen vacía se rechaza", () => {
    const e = encuadrePlanta(losa, 1.6);
    assert.match(revisarPlanta(calibracionDePlanta(e, 1600, 1000), losa, 0, 0) ?? "", /vacía/);
  });
});

describe("planta desde el modelo: prueba en Trimble (fase 2)", () => {
  it("el corte se puede pedir con la dirección contraria", () => {
    assert.equal(corteDePlanta(losa, -1).directionZ, -1);
    assert.equal(corteDePlanta(losa, -1).positionZ, 10200);
  });

  it("tres hipótesis de escala: la supuesta (alto) coincide con la calibración de la planta", () => {
    const e = encuadrePlanta(losa, 1.6);
    const h = hipotesisDeEscala(e, 1600, 1000);
    assert.deepEqual(h.map((x) => x.clave), ["alto", "ancho", "mitad"]);
    assert.deepEqual(h[0].calibracion, calibracionDePlanta(e, 1600, 1000));
  });

  it("con «ancho» el piso sale más grande y con «mitad» más pequeño que con «alto»", () => {
    const e = encuadrePlanta(losa, 1.6);
    const [alto, ancho, mitad] = hipotesisDeEscala(e, 1600, 1000).map((x) => x.calibracion.a[0]);
    assert.ok(mitad < alto && alto < ancho);
    cerca(mitad, alto / 2, 1e-4);
    cerca(ancho, alto * 1.6, 1e-4);
  });

  it("el contorno son las cuatro esquinas de la losa en píxeles", () => {
    const e = encuadrePlanta(losa, 1.6);
    const pts = contornoEnImagen(calibracionDePlanta(e, 1600, 1000), losa).split(" ");
    assert.equal(pts.length, 4);
    const [u, v] = pts[0].split(",").map(Number);
    assert.ok(u > 0 && u < 800 && v > 500 && v < 1000, "la esquina suroeste queda abajo a la izquierda");
  });
});
