import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aristas, direccion, direccionDePixel, enVista, pixelDeDireccion, puntoEtiqueta, rayoDeVista, recorrerVista, tramosEnVista, type Vista, vistasAlrededor } from "./proyeccion";
import { azimutEntre, yawHacia } from "./recorrido";
import type { Vec3 } from "./types";

const cerca = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} ≠ ${b}`);
const OJO: Vec3 = [0, 0, 1.5];

describe("dónde se ve un punto del modelo en la foto 360", () => {
  it("lo que está hacia el rumbo queda en el centro de la foto; a la derecha, yaw positivo", () => {
    // Rumbo 90°: the middle of the photo faces the model's +Y.
    cerca(direccion(OJO, 90, [0, 5, 1.5]).yaw, 0);
    cerca(direccion(OJO, 90, [5, 0, 1.5]).yaw, Math.PI / 2); // +X is 90° clockwise from +Y: to the right
    cerca(direccion(OJO, 90, [-5, 0, 1.5]).yaw, -Math.PI / 2);
  });

  it("usa la misma convención que el recorrido entre puntos (yawHacia)", () => {
    const p: Vec3 = [3, -2, 0];
    const lugar = { x: OJO[0], y: OJO[1] };
    cerca(direccion(OJO, 37, p).yaw, yawHacia(37, azimutEntre(lugar, { x: p[0], y: p[1] })), 1e-3);
  });

  it("el pitch mira hacia el piso para lo que está abajo de la cámara", () => {
    cerca(direccion(OJO, 0, [1.5, 0, 0]).pitch, -Math.PI / 4);
  });

  it("las aristas de una caja forman un solo camino que empieza y termina en esquinas", () => {
    const camino = aristas({ min: [0, 0, 0], max: [1, 2, 3] }, 4);
    assert.equal(camino.length, 1 + 15 * 4);
    assert.deepEqual(camino[0], [0, 0, 0]);
    assert.deepEqual(camino[camino.length - 1], [0, 0, 3]);
  });

  it("la etiqueta de un muro queda frente a la cámara, cerca de la altura de los ojos", () => {
    const muro = { min: [-2, 2, 0], max: [2, 2.15, 2.8] } as { min: Vec3; max: Vec3 };
    assert.deepEqual(puntoEtiqueta(OJO, muro).map((v) => Math.round(v * 100) / 100), [0, 2.04, 1.45]);
  });
});

describe("pixeles de la foto equirrectangular con el giro guardado", () => {
  const W = 8000;
  const H = 4000;
  it("sin giro, el centro de la pantalla es el centro de la imagen", () => {
    assert.deepEqual(pixelDeDireccion({ yaw: 0, pitch: 0 }, 0, W, H), { u: W / 2, v: H / 2 });
  });

  it("con giro, el centro de la pantalla toma la columna corrida (en pantalla, yaw = yaw de la imagen − giro)", () => {
    const giro = Math.PI / 6;
    cerca(pixelDeDireccion({ yaw: 0, pitch: 0 }, giro, W, H).u, W * (0.5 + 1 / 12), 1e-6);
    const d = direccionDePixel(1234, 777, giro, W, H);
    const p = pixelDeDireccion(d, giro, W, H);
    cerca(p.u, 1234, 1e-6);
    cerca(p.v, 777, 1e-6);
  });

  it("da la vuelta en el borde de la imagen", () => {
    const p = pixelDeDireccion({ yaw: Math.PI - 1e-9, pitch: 0 }, 0.2, W, H);
    assert.ok(p.u >= 0 && p.u < W);
  });
});

describe("vistas en perspectiva para la IA", () => {
  const v: Vista = { yaw: 0.7, pitch: -0.2, campo: 90, lado: 768 };

  it("el centro de la vista mira hacia donde apunta la vista", () => {
    const d = rayoDeVista(v, 384, 384);
    cerca(d.yaw, 0.7, 1e-9);
    cerca(d.pitch, -0.2, 1e-9);
  });

  it("ida y vuelta: la dirección de un pixel cae en ese mismo pixel", () => {
    const d = rayoDeVista(v, 100.5, 650.5);
    const p = enVista(v, d)!;
    cerca(p.x, 100.5, 1e-6);
    cerca(p.y, 650.5, 1e-6);
  });

  it("lo que está detrás de la cámara no se dibuja", () => {
    assert.equal(enVista(v, { yaw: 0.7 + Math.PI, pitch: 0.2 }), null);
  });

  it("un camino que pasa por detrás de la cámara se corta en tramos", () => {
    const frente: Vista = { yaw: 0, pitch: 0, campo: 90, lado: 768 };
    const camino = [-0.3, -0.1, 0.1, 0.3, 2.5, 3, -2.8, -0.3, -0.2].map((yaw) => ({ yaw, pitch: 0 }));
    const tramos = tramosEnVista(frente, camino);
    assert.equal(tramos.length, 2);
    assert.equal(tramos[0].length, 4);
  });

  it("ocho vistas de 90° cada 45°, empezando en el centro de la foto", () => {
    const l = vistasAlrededor();
    assert.equal(l.length, 8);
    cerca(l[0].yaw, 0);
    cerca(l[2].yaw, Math.PI / 2);
    cerca(l[4].yaw, Math.PI);
  });
});

describe("recorrer una vista pixel por pixel", () => {
  it("da los mismos pixeles de la foto que rayoDeVista + pixelDeDireccion", () => {
    const v: Vista = { yaw: -1.2, pitch: 0.3, campo: 90, lado: 16 };
    const giro = 0.4;
    const vistos: [number, number, number, number][] = [];
    recorrerVista(v, giro, 4000, 2000, (i, j, u, vv) => vistos.push([i, j, u, vv]));
    assert.equal(vistos.length, 256);
    for (const [i, j, u, vv] of [vistos[0], vistos[77], vistos[255]]) {
      const p = pixelDeDireccion(rayoDeVista(v, i + 0.5, j + 0.5), giro, 4000, 2000);
      cerca(u, p.u, 1e-6);
      cerca(vv, p.v, 1e-6);
    }
  });
});
