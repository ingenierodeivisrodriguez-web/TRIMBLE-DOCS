import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buscarMarca, calibracionDePlanta, COLORES_MARCA, contornoEnImagen, corteDePlanta, encuadrePlanta, hipotesisDeEscala, MARGEN_PLANTA_M, nivelDePiso, orthoSizeDe, puntosDeMarca, revisarPlanta } from "./capturaPlanta";
import type { Caja } from "./elementos";
import { aPixel, calibrarConDos, type Calibracion, dePixel } from "./plano";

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

describe("planta desde el modelo: marcas en el visor (fase 2b)", () => {
  // The column of TORRE4 · PISO3 in the owner's test of 04-12-2026, and what the viewer applied.
  const pilar: Caja = { min: [4.85, 4.9, 0], max: [5.15, 5.1, 3] };

  it("con el orthoSize leído del visor sale un cuarto contorno (rojo), primero", () => {
    const e = encuadrePlanta(pilar, 2000 / 1300);
    assert.equal(e.orthoSize, 2.2);
    const h = hipotesisDeEscala(e, 2000, 1300, 21.45442809430961);
    assert.deepEqual(h.map((x) => x.clave), ["leido", "alto", "ancho", "mitad"]);
    cerca(orthoSizeDe(h[0].calibracion, 1300), 21.45, 0.01);
  });

  it("sin orthoSize leído (o inválido) quedan las tres hipótesis", () => {
    const e = encuadrePlanta(pilar, 1.6);
    assert.equal(hipotesisDeEscala(e, 1600, 1000, null).length, 3);
    assert.equal(hipotesisDeEscala(e, 1600, 1000, Number.NaN).length, 3);
  });

  it("las dos marcas van a 3 m del centro, en lados opuestos, sobre el piso", () => {
    const [a, b] = puntosDeMarca(pilar);
    assert.deepEqual(a, { x: 2, y: 3.5, z: 0.1 });
    assert.deepEqual(b, { x: 8, y: 6.5, z: 0.1 });
  });

  /** An RGBA image of grey with a disc of a colour. */
  function imagen(ancho: number, alto: number, discos: { u: number; v: number; r: number; color: readonly number[] }[]): Uint8ClampedArray {
    const d = new Uint8ClampedArray(ancho * alto * 4);
    for (let v = 0; v < alto; v++)
      for (let u = 0; u < ancho; u++) {
        const i = (v * ancho + u) * 4;
        const disco = discos.find((k) => Math.hypot(u + 0.5 - k.u, v + 0.5 - k.v) <= k.r);
        const c = disco ? disco.color : [200, 200, 200];
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255;
      }
    return d;
  }

  it("encuentra el centro de cada marca en la imagen", () => {
    const d = imagen(200, 120, [
      { u: 50, v: 40, r: 6, color: COLORES_MARCA[0] },
      { u: 150, v: 90, r: 6, color: COLORES_MARCA[1] },
    ]);
    const m = buscarMarca(d, 200, 120, COLORES_MARCA[0]);
    const c = buscarMarca(d, 200, 120, COLORES_MARCA[1]);
    assert.ok(m && c);
    cerca(m.u, 50, 0.2);
    cerca(m.v, 40, 0.2);
    cerca(c.u, 150, 0.2);
    cerca(c.v, 90, 0.2);
  });

  it("no confunde el gris del modelo con una marca; si la marca no salió, da null", () => {
    const d = imagen(100, 60, [{ u: 30, v: 30, r: 6, color: [90, 90, 90] }]);
    assert.equal(buscarMarca(d, 100, 60, COLORES_MARCA[0]), null);
  });

  it("con las dos marcas se calibra y la escala dice el orthoSize real del visor", () => {
    const e = encuadrePlanta(pilar, 2000 / 1300);
    const real: Calibracion = hipotesisDeEscala(e, 2000, 1300, 21.45442809430961)[0].calibracion;
    const [a, b] = puntosDeMarca(pilar);
    const cal = calibrarConDos(a, aPixel(real, a.x, a.y), b, aPixel(real, b.x, b.y));
    assert.ok(typeof cal !== "string");
    cerca(orthoSizeDe(cal, 1300), 21.45, 0.01);
  });
});
