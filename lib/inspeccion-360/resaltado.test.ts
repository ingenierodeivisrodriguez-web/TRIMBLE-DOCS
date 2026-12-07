import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { camaraHacia, clavesPendientes, COLOR_ELEGIDO, COLOR_PROPUESTA_IA, colorResaltado, elegidoEnModelo, leerMarcasElemento, leerResaltado, limitarMirada, miradaAElemento, mirarNuevo, textoEtiqueta } from "./resaltado";
import type { Vec3 } from "./types";

const cerca = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const OJO: Vec3 = [0, 0, 1.55];

describe("elemento resaltado (selección foto ↔ modelo)", () => {
  it("violeta si la propuesta de la IA está pendiente, azul si no", () => {
    assert.equal(colorResaltado(true), COLOR_PROPUESTA_IA);
    assert.equal(colorResaltado(false), COLOR_ELEGIDO);
    assert.equal(COLOR_PROPUESTA_IA, "#7C3AED");
    assert.equal(COLOR_ELEGIDO, "#0063A3");
  });

  it("solo cuentan como pendientes las propuestas que nadie aceptó ni corrigió", () => {
    const r = [
      { modelId: "m1", guid: "A", decision: null },
      { modelId: "m1", guid: "B", decision: "aceptado" },
      { modelId: "m1", guid: "C", decision: "corregido" },
      { modelId: "m1", guid: "A", decision: null },
    ];
    assert.deepEqual(clavesPendientes(r), ["m1|A"]);
  });

  it("la cámara se para en el trípode y mira de frente a un muro al este", () => {
    const c = camaraHacia(OJO, [3, 0, 1.55]);
    assert.deepEqual(c.position, { x: 0, y: 0, z: 1.55 });
    assert.ok(cerca(c.yaw, -Math.PI / 2));
    assert.ok(cerca(c.pitch, Math.PI / 2)); // level
  });

  it("para un elemento al norte y más abajo, la cámara gira y baja la mirada", () => {
    const c = camaraHacia(OJO, [0, 1, 0.55]);
    assert.ok(cerca(c.yaw, 0));
    assert.ok(cerca(c.pitch, Math.PI / 4)); // 45° below the horizon
  });

  it("la foto gira hacia el número del elemento, sin mirar al cenit ni al nadir", () => {
    // Rumbo 90°: the middle of the photo looks north (+Y); a wall to the north is at yaw 0.
    const muro = { min: [-1, 2, 0] as Vec3, max: [1, 2.2, 2.6] as Vec3 };
    const d = miradaAElemento(OJO, 90, muro);
    assert.ok(cerca(d.yaw, 0));
    assert.ok(Math.abs(d.pitch) < 0.5);
    const losa = { min: [-0.5, -0.5, -0.2] as Vec3, max: [0.5, 0.5, 0] as Vec3 };
    assert.equal(miradaAElemento(OJO, 90, losa).pitch, -1.2);
  });

  it("la foto no mira al cenit ni al nadir aunque el número esté muy arriba o muy abajo", () => {
    assert.deepEqual(limitarMirada({ yaw: 0.5, pitch: 1.5 }), { yaw: 0.5, pitch: 1.2 });
    assert.deepEqual(limitarMirada({ yaw: -2, pitch: -0.3 }), { yaw: -2, pitch: -0.3 });
  });

  it("fase 2: un solo elemento del punto seleccionado en el modelo 3D lo resalta", () => {
    const delPunto = [{ modelId: "m1", guid: "A" }, { modelId: "m1", guid: "B" }];
    assert.equal(elegidoEnModelo([{ modelId: "m1", guid: "B" }], 0, delPunto, null), "m1|B");
  });

  it("fase 2: no resalta si se seleccionaron varios, uno sin IFCGUID o uno de otro punto", () => {
    const delPunto = [{ modelId: "m1", guid: "A" }, { modelId: "m1", guid: "B" }];
    assert.equal(elegidoEnModelo([{ modelId: "m1", guid: "A" }, { modelId: "m1", guid: "B" }], 0, delPunto, null), null);
    assert.equal(elegidoEnModelo([{ modelId: "m1", guid: "A" }], 1, delPunto, null), null);
    assert.equal(elegidoEnModelo([{ modelId: "m1", guid: "Z" }], 0, delPunto, null), null);
    assert.equal(elegidoEnModelo([{ modelId: "m2", guid: "A" }], 0, delPunto, null), null);
  });

  it("fase 2: la misma selección leída otra vez no lo vuelve a resaltar", () => {
    const delPunto = [{ modelId: "m1", guid: "A" }];
    assert.equal(elegidoEnModelo([{ modelId: "m1", guid: "A" }], 0, delPunto, "m1|A"), null);
  });

  it("fase 3: la pantalla completa acepta las marcas bien formadas y descarta las demás", () => {
    const buena = { clave: "m1|A", numero: 3, nombre: "Muro M-12 · Muro", color: "#FFEB3B", contorno: [{ yaw: 0, pitch: 0 }, { yaw: 0.1, pitch: 0.2 }], etiqueta: { yaw: 0.05, pitch: 0.1 }, extra: "<b>" };
    const marcas = leerMarcasElemento([buena, { ...buena, color: "red" }, { ...buena, numero: "3" }, { ...buena, contorno: [{ yaw: "x", pitch: 0 }] }, null, 7]);
    assert.equal(marcas.length, 1);
    assert.deepEqual(Object.keys(marcas[0]).sort(), ["clave", "color", "contorno", "etiqueta", "nombre", "numero"]);
    assert.deepEqual(leerMarcasElemento("no"), []);
    assert.equal(leerMarcasElemento([buena, buena, buena], 2).length, 2);
  });

  it("fase 3: el elemento resaltado llega con su clave y un color válido", () => {
    assert.deepEqual(leerResaltado({ clave: "m1|A", color: "#7C3AED" }), { clave: "m1|A", color: "#7C3AED" });
    assert.equal(leerResaltado({ clave: "m1|A", color: "javascript:alert(1)" }), null);
    assert.equal(leerResaltado(null), null);
  });

  it("fase 3: la foto de la pestaña gira solo con un pedido nuevo del panel", () => {
    assert.deepEqual(mirarNuevo({ yaw: 1, pitch: 2, n: 5 }, 4), { yaw: 1, pitch: 1.2, n: 5 });
    assert.equal(mirarNuevo({ yaw: 1, pitch: 0, n: 5 }, 5), null);
    assert.equal(mirarNuevo({ yaw: 1, pitch: 0, n: 3 }, 5), null);
    assert.equal(mirarNuevo({ yaw: Number.NaN, pitch: 0, n: 9 }, 5), null);
    assert.equal(mirarNuevo(null, 0), null);
  });

  it("la etiqueta lleva número y nombre, recortado si es largo", () => {
    assert.equal(textoEtiqueta(12, "Muro M-12"), "12 · Muro M-12");
    assert.equal(textoEtiqueta(3, "Muro básico: Muro de mampostería 15 cm con pañete"), "3 · Muro básico: Muro de mamposterí…");
  });
});
