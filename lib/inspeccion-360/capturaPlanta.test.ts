import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buscarMarca, calibracionConMarcas, calibracionRecortada, COLORES_MARCA, corteDePlanta, encuadrePlanta, nivelDePiso, puntosDeMarca, recorteEnImagen, zonaDePlanta } from "./capturaPlanta";
import type { Caja } from "./elementos";
import { aPixel, calibracionDeVista, dePixel } from "./plano";

// Slab of a floor: 10.2 × 15.2 m (the owner's test building), 0.2 m thick, its top at N+3.00.
const losa: Caja = { min: [0, 0, 2.8], max: [10.2, 15.2, 3] };
// The column of TORRE4 · PISO3 the owner used as 📍 in the tests of 04-12-2026.
const pilar: Caja = { min: [4.85, 4.9, 0], max: [5.15, 5.1, 3] };
const cerca = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

describe("plano desde el modelo: nivel, zona y corte", () => {
  it("con una losa, el piso es su cara superior; con una columna, su base", () => {
    assert.equal(nivelDePiso(losa), 3);
    assert.equal(nivelDePiso(pilar), 0);
  });

  it("una losa abarca el piso: la zona es la losa con 1 m alrededor", () => {
    assert.deepEqual(zonaDePlanta(losa, []), { minX: -1, minY: -1, maxX: 11.2, maxY: 16.2 });
  });

  it("con un 📍 pequeño, la zona son los puntos de captura del piso con 3 m alrededor", () => {
    const puntos = [
      { x: 2, y: 3 },
      { x: 8, y: 12 },
    ];
    assert.deepEqual(zonaDePlanta(pilar, puntos), { minX: -1, minY: 0, maxX: 11, maxY: 15 });
  });

  it("con un 📍 pequeño y sin puntos no hay zona (se deja la imagen completa)", () => {
    assert.equal(zonaDePlanta(pilar, []), null);
  });

  it("el corte va a 1,20 m sobre el piso, horizontal, en milímetros y hacia +Z (medido en Trimble)", () => {
    assert.deepEqual(corteDePlanta(losa), { positionX: 5100, positionY: 7600, positionZ: 4200, directionX: 0, directionY: 0, directionZ: 1 });
  });
});

describe("plano desde el modelo: cámara y marcas", () => {
  it("la cámara mira recto abajo, con +Y arriba, sobre el centro de la zona", () => {
    const e = encuadrePlanta(pilar, { minX: -1, minY: 0, maxX: 11, maxY: 15 }, 2000 / 1300);
    assert.deepEqual([e.cx, e.cy], [5, 7.5]);
    assert.equal(e.camara.yaw, 0);
    assert.equal(e.camara.pitch, 0);
    assert.equal(e.camara.projectionType, "ortho");
    assert.ok(e.camara.position.z > 1.2);
    assert.equal(e.camara.orthoSize, 15);
  });

  it("sin zona, la cámara va sobre el 📍", () => {
    const e = encuadrePlanta(pilar, null, 1.6);
    assert.deepEqual([e.cx, e.cy], [5, 5]);
  });

  it("las dos marcas van a 3 m del centro de la cámara, en lados opuestos, sobre el piso", () => {
    const [a, b] = puntosDeMarca(losa, { cx: 5.1, cy: 7.6 });
    assert.deepEqual(a, { x: 2.1, y: 6.1, z: 3.1 });
    assert.deepEqual(b, { x: 8.1, y: 9.1, z: 3.1 });
  });

  /** An RGBA image of grey with discs of colour. */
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
});

describe("plano desde el modelo: calibración con las marcas", () => {
  // What the viewer really did in the owner's test: 25.0 m from top to bottom of a 2000 × 1300 image.
  const W = 2000;
  const H = 1300;
  const e = encuadrePlanta(losa, zonaDePlanta(losa, []), W / H);
  const real = calibracionDeVista(e.cx, e.cy, 25, W, H);
  const marcas = puntosDeMarca(losa, e);
  const en = (dx = 0, dy = 0) =>
    marcas.map((m) => {
      const p = aPixel(real, m.x, m.y);
      return { u: p.u + dx, v: p.v + dy };
    }) as [{ u: number; v: number }, { u: number; v: number }];

  it("da la escala real del visor (52 px por metro) aunque haya pedido otra", () => {
    const r = calibracionConMarcas([marcas[0], marcas[1]], en(), { x: e.cx, y: e.cy }, W, H);
    assert.ok(typeof r !== "string");
    cerca(r.calibracion.a[0], 52, 1e-4);
    cerca(r.calibracion.a[1], 0, 1e-6);
    assert.equal(r.desvioPx, 0);
    const p = aPixel(r.calibracion, 10.2, 15.2);
    const q = aPixel(real, 10.2, 15.2);
    cerca(p.u, q.u, 1e-3);
    cerca(p.v, q.v, 1e-3);
  });

  it("si el visor dibuja los círculos corridos (anclados por abajo), la calibración no cambia", () => {
    const r = calibracionConMarcas([marcas[0], marcas[1]], en(0, -12), { x: e.cx, y: e.cy }, W, H);
    assert.ok(typeof r !== "string");
    const p = aPixel(r.calibracion, 0, 0);
    const q = aPixel(real, 0, 0);
    cerca(p.u, q.u, 1e-3);
    cerca(p.v, q.v, 1e-3);
    assert.equal(r.desvioPx, 12);
  });

  it("marcas que no cuadran con el centro de la cámara: no se calibra", () => {
    assert.match(calibracionConMarcas([marcas[0], marcas[1]], en(300, 0), { x: e.cx, y: e.cy }, W, H) as string, /no cuadran/);
  });

  it("una imagen girada no se acepta", () => {
    const [a, b] = en();
    const girada: [{ u: number; v: number }, { u: number; v: number }] = [a, { u: b.u, v: b.v + 60 }];
    assert.match(calibracionConMarcas([marcas[0], marcas[1]], girada, { x: e.cx, y: e.cy }, W, H) as string, /girada/);
  });

  it("dos marcas en el mismo sitio no sirven", () => {
    const [a] = en();
    assert.match(calibracionConMarcas([marcas[0], marcas[1]], [a, a], { x: e.cx, y: e.cy }, W, H) as string, /mismo sitio/);
  });
});

describe("plano desde el modelo: recorte a la zona del piso", () => {
  const W = 2000;
  const H = 1300;
  const zona = zonaDePlanta(losa, [])!;
  const e = encuadrePlanta(losa, zona, W / H);
  const cal = calibracionDeVista(e.cx, e.cy, 25, W, H);

  it("recorta la losa con su margen (12,2 × 17,2 m a 52 px/m)", () => {
    const r = recorteEnImagen(cal, zona, W, H);
    assert.ok(r);
    cerca(r.u1 - r.u0, 12.2 * 52, 2);
    cerca(r.v1 - r.v0, Math.min(17.2 * 52, H), 2);
  });

  it("después de recortar (y achicar), un punto del modelo sigue cayendo en su sitio", () => {
    const r = recorteEnImagen(cal, zona, W, H)!;
    const nueva = calibracionRecortada(cal, r, 0.5);
    const antes = aPixel(cal, 7.3, 2.1);
    const despues = aPixel(nueva, 7.3, 2.1);
    cerca(despues.u, (antes.u - r.u0) * 0.5, 1e-3);
    cerca(despues.v, (antes.v - r.v0) * 0.5, 1e-3);
    const vuelta = dePixel(nueva, despues.u, despues.v);
    cerca(vuelta.x, 7.3, 1e-4);
    cerca(vuelta.y, 2.1, 1e-4);
  });

  it("una zona que no cae en la imagen no se recorta", () => {
    assert.equal(recorteEnImagen(cal, { minX: 500, minY: 500, maxX: 510, maxY: 510 }, W, H), null);
  });
});
