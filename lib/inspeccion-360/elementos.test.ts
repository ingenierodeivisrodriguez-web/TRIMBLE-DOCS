import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type Caja, cajaDeVisor, coloresDePuntos, type ElementoModelo, entradaSegmento, esFisico, esOclusor, nombreClase, type Ocupado, planAsociacion, visiblesDesde } from "./elementos";
import type { Vec3 } from "./types";

const caja = (min: Vec3, max: Vec3): Caja => ({ min, max });
const el = (clave: string, clase: string, min: Vec3, max: Vec3): ElementoModelo => ({ clave, clase, caja: caja(min, max) });

// A small room around the tripod, like the owner's sketch: the tripod at (0, 0) on the floor at
// z = 0, camera at 1.5 m; walls 15 cm thick, 2.8 m high; the slab above at 2.8–3.0 m.
const OJO: Vec3 = [0, 0, 1.5];
const escena: ElementoModelo[] = [
  el("losa-piso", "IFCSLAB", [-10, -10, -0.2], [10, 10, 0]),
  el("losa-techo", "IFCSLAB", [-10, -10, 2.8], [10, 10, 3.0]),
  el("muro-norte", "IFCWALL", [-2, 2, 0], [2, 2.15, 2.8]),
  el("muro-sur", "IFCWALLSTANDARDCASE", [-2, -2.15, 0], [2, -2, 2.8]),
  el("muro-este", "IFCWALL", [2, -2, 0], [2.15, 2, 2.8]),
  el("muro-oeste", "IFCWALL", [-2.15, -2, 0], [-2, 2, 2.8]),
  el("puerta-oeste", "IFCDOOR", [-2.12, -0.5, 0], [-2.03, 0.5, 2.1]),
  el("enchape-piso", "IFCCOVERING", [-1.9, -1.9, 0], [1.9, 1.9, 0.02]),
  el("muro-otra-alcoba", "IFCWALL", [-3, 4, 0], [3, 4.15, 2.8]),
  el("muro-piso-arriba", "IFCWALL", [-1, 1, 3.0], [1, 1.15, 5.8]),
  el("muro-lejano", "IFCWALL", [9, -1, 0], [9.15, 1, 2.8]),
  el("espacio-alcoba", "IFCSPACE", [-2, -2, 0], [2, 2, 2.8]),
  el("vano-puerta", "IFCOPENINGELEMENT", [-2.15, -0.5, 0], [-2, 0.5, 2.1]),
];
const claves = (l: { clave: string }[]) => l.map((v) => v.clave).sort();

describe("qué elementos se ven desde el trípode", () => {
  it("toma los muros, la puerta, el enchape y las losas del recinto donde está el punto", () => {
    assert.deepEqual(claves(visiblesDesde(OJO, 0, escena)), ["enchape-piso", "losa-piso", "losa-techo", "muro-este", "muro-norte", "muro-oeste", "muro-sur", "puerta-oeste"].sort());
  });

  it("un muro tapa lo que está detrás; la losa de techo tapa el piso de arriba; lo lejano y lo que no es elemento quedan fuera", () => {
    const vistos = new Set(claves(visiblesDesde(OJO, 0, escena)));
    for (const fuera of ["muro-otra-alcoba", "muro-piso-arriba", "muro-lejano", "espacio-alcoba", "vano-puerta"]) assert.equal(vistos.has(fuera), false, fuera);
  });

  it("sin el muro norte, el muro de la otra alcoba se ve", () => {
    const sinNorte = escena.filter((e) => e.clave !== "muro-norte");
    assert.ok(claves(visiblesDesde(OJO, 0, sinNorte)).includes("muro-otra-alcoba"));
  });

  it("la caja de un muro en diagonal no tapa (es mucho más grande que el muro)", () => {
    const diagonal = el("muro-diagonal", "IFCWALL", [0.5, 2.3, 0], [3.5, 5.3, 2.8]);
    assert.equal(esOclusor(diagonal), false);
    const sinNorte = [...escena.filter((e) => e.clave !== "muro-norte"), diagonal];
    const vistos = claves(visiblesDesde(OJO, 0, sinNorte));
    assert.ok(vistos.includes("muro-otra-alcoba"));
    assert.ok(vistos.includes("muro-diagonal"));
  });

  it("da la distancia del trípode al elemento, el más cercano primero", () => {
    const v = visiblesDesde(OJO, 0, escena);
    assert.deepEqual([v[0].clave, v[0].distancia], ["losa-techo", 1.3]); // the slab above, 1.3 m over the camera
    assert.equal(v.find((x) => x.clave === "enchape-piso")?.distancia, 1.48);
    const norte = v.find((x) => x.clave === "muro-norte");
    assert.equal(norte?.distancia, 2);
  });

  it("descarta cajas rotas o enormes del visor", () => {
    assert.equal(cajaDeVisor({ min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: Number.NaN, z: 1 } }), null);
    assert.equal(cajaDeVisor({ min: { x: 0, y: 0, z: 0 }, max: { x: 900, y: 1, z: 1 } }), null);
    assert.deepEqual(cajaDeVisor({ min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 2, z: 3 } }), caja([0, 0, 0], [1, 2, 3]));
  });

  it("clases que no son elementos físicos", () => {
    assert.equal(esFisico("IfcWall"), true);
    assert.equal(esFisico("IFCBUILDINGSTOREY"), false);
    assert.equal(esFisico("IFCWALLTYPE"), false);
    assert.equal(esFisico(""), true);
  });

  it("un segmento que solo roza la cara de una caja no la atraviesa", () => {
    const c = caja([0, 0, 0], [1, 1, 1]);
    assert.equal(entradaSegmento([-1, 0.5, 0.5], [2, 0.5, 0.5], c), 1 / 3);
    assert.equal(entradaSegmento([-1, 1, 0.5], [2, 1, 0.5], c), null);
    assert.equal(entradaSegmento([-1, 2, 0.5], [2, 2, 0.5], c), null);
  });
});

describe("plan de la asociación automática de un punto", () => {
  const M = "modelo1";
  const v = (guid: string, distancia: number) => ({ modelId: M, guid, distancia });
  const ocupado = (puntoId: string, fuente: "auto" | "manual", distanciaM: number | null): Ocupado => ({ puntoId, codigo: `MAL-TR1-P05-APT501-${puntoId}`, fuente, distanciaM });

  it("agrega lo libre, cuenta lo que ya está y deja fuera lo que una persona quitó", () => {
    const ocupados = new Map([[`${M}|g2`, ocupado("C01", "auto", 2)]]);
    const plan = planAsociacion("C01", [v("g1", 1), v("g2", 2), v("g3", 3), v("g1", 1)], ocupados, new Set([`${M}|g3`]));
    assert.deepEqual(plan.nuevos.map((x) => x.guid), ["g1"]);
    assert.equal(plan.yaEstan, 1);
    assert.equal(plan.descartados, 1);
  });

  it("nunca quita un elemento a otro punto por sí sola: si este punto lo ve más cerca, lo propone", () => {
    const ocupados = new Map([
      [`${M}|g1`, ocupado("C02", "auto", 4)],
      [`${M}|g2`, ocupado("C02", "auto", 1)],
      [`${M}|g3`, ocupado("C02", "manual", 6)],
      [`${M}|g4`, ocupado("C02", "auto", 2.03)],
    ]);
    const plan = planAsociacion("C01", [v("g1", 2), v("g2", 3), v("g3", 1), v("g4", 2)], ocupados, new Set());
    assert.deepEqual(plan.nuevos, []);
    assert.deepEqual(plan.masCercaAqui.map((x) => [x.guid, x.desde.puntoId]), [["g1", "C02"]]);
    // g2 is closer to C02, g3 was put there by a person, g4 is a 3 cm tie: they stay.
    assert.equal(plan.enOtros, 3);
  });
});

describe("nombre de la clase en palabras de obra", () => {
  it("traduce las clases IFC más comunes", () => {
    assert.equal(nombreClase("IFCWALLSTANDARDCASE"), "Muro");
    assert.equal(nombreClase("IfcCovering"), "Enchape / acabado");
    assert.equal(nombreClase("IFCSANITARYTERMINAL"), "Aparato sanitario");
    assert.equal(nombreClase(""), "Elemento");
    assert.equal(nombreClase("IFCTRANSPORTELEMENT"), "Transportelement");
  });
});

describe("colores por punto", () => {
  it("cada punto de la lista recibe un color distinto; pasados los doce se repiten en orden", () => {
    const ids = Array.from({ length: 14 }, (_, i) => `p${i}`);
    const c = coloresDePuntos(ids);
    assert.equal(new Set(ids.slice(0, 12).map((id) => c.get(id))).size, 12);
    assert.equal(c.get("p12"), c.get("p0"));
    assert.equal(c.get("p13"), c.get("p1"));
    assert.ok([...c.values()].every((x) => /^#[0-9A-F]{6}$/.test(x)));
  });
});
