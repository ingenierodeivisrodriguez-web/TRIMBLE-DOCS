import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caja } from "./elementos";
import { anguloVisible, azimutDeVista, conEstados, encajar, estadosDePuntos, rumboDeBrujula, enFranja, etiquetaPiso, fondoNoCubre, franjaDelPiso, limitesDe, pisoDelToque, MAX_RECTS, planoDelPiso, proyeccionConFondo, pisosDelProyecto, pisosPendientes, proyeccionSinFondo, puntosDelPiso, puntosParaCalibrar, sectorEnPantalla, sectorRadar } from "./mapa";
import type { PuntoVista } from "./types";

const caja = (min: [number, number, number], max: [number, number, number]): Caja => ({ min, max });
const L = { minX: -5, minY: -5, maxX: 15, maxY: 15 };

describe("plano del piso desde las cajas del modelo", () => {
  it("la losa del piso, los muros cortados a 1,2 m y nada de lo que no corta o es de otro piso", () => {
    const p = planoDelPiso(
      [
        caja([0, 0, -0.2], [10, 8, 0]), // losa del piso (piso en z 0)
        caja([0, 0, 0], [10, 0.15, 2.5]), // muro largo
        caja([3, 3, 0], [3.4, 3.4, 2.5]), // columna
        caja([1, 1, 0], [3, 2, 0.45]), // mueble bajo: no lo corta el plano
        caja([0, 0, 2.6], [10, 8, 2.8]), // losa de arriba
        caja([0, 0, 3], [10, 0.15, 5.5]), // muro del piso de arriba
        caja([2, 2, 0], [6, 6, 2.5]), // muro en diagonal (caja ancha): se deja por fuera
        caja([40, 40, 0], [41, 40.1, 2.5]), // fuera de los límites
      ],
      0,
      L,
    );
    assert.deepEqual(p, { losas: [[0, 0, 10, 8]], muros: [[0, 0, 10, 0.15], [3, 3, 3.4, 3.4]] });
  });

  it("recorta lo que sale de los límites y guarda solo los más grandes si son demasiados", () => {
    assert.deepEqual(planoDelPiso([caja([-20, 0, 0], [20, 0.2, 3])], 0, L).muros, [[-5, 0, 15, 0.2]]);
    const muchos = Array.from({ length: MAX_RECTS + 10 }, (_, i) => caja([0, i * 0.001, 0], [i === 0 ? 9 : 1, i * 0.001 + 0.1, 3]));
    const m = planoDelPiso(muchos, 0, L).muros;
    assert.equal(m.length, MAX_RECTS);
    assert.equal(m[0][2], 9);
  });

  it("los límites rodean los puntos con un margen", () => {
    assert.deepEqual(limitesDe([{ x: 0, y: 0 }, { x: 10, y: 6 }], 2), { minX: -2, minY: -2, maxX: 12, maxY: 8 });
    assert.equal(limitesDe([]), null);
  });
});

describe("puntos del mapa", () => {
  const pt = (id: string, numero: number, piso: string, extra: Partial<PuntoVista> = {}) =>
    ({ id, numero, codigo: `MAL-T1-${piso}-A1-C0${numero}`, torre: "T1", piso, espacio: "Sala", estado: "activo", capturas: 1, x: numero, y: 0, ...extra }) as PuntoVista;

  it("los activos de la misma torre y piso; solo los que tienen fotos se pueden visitar", () => {
    const actual = pt("a", 1, "P2", { capturas: 0 });
    const r = puntosDelPiso(actual, [actual, pt("b", 2, "P2"), pt("c", 3, "P2", { capturas: 0 }), pt("d", 4, "P3"), pt("e", 5, "P2", { estado: "inactivo" })]);
    assert.deepEqual(r.map((p) => [p.id, p.etiqueta, p.conFotos]), [["a", "C01", true], ["b", "C02", true], ["c", "C03", false]]);
  });
});

describe("color de los puntos por sus acciones", () => {
  const a = (puntoId: string, tipo: string, estado: string, anulada = false) => ({ puntoId, tipo, estado, anulada });
  it("rojo con una no conformidad sin cerrar, azul con todo cerrado, gris con algo pendiente o sin acciones", () => {
    const e = estadosDePuntos([
      a("nc", "no_conformidad", "en_proceso"),
      a("nc", "observacion", "cerrada"),
      a("ok", "no_conformidad", "cerrada"),
      a("ok", "calidad", "cerrada"),
      a("pend", "observacion", "abierta"),
      a("pend", "no_conformidad", "cerrada"),
    ]);
    assert.equal(e.get("nc"), "no_conformidad");
    assert.equal(e.get("ok"), "verificado");
    assert.equal(e.get("pend"), "pendiente");
    assert.equal(e.get("sin"), undefined);
  });
  it("las acciones anuladas no cuentan", () => {
    const e = estadosDePuntos([a("p", "no_conformidad", "abierta", true), a("p", "observacion", "cerrada"), a("q", "no_conformidad", "abierta", true)]);
    assert.equal(e.get("p"), "verificado");
    assert.equal(e.get("q"), undefined);
  });
  it("un punto sin acciones queda pendiente en el mapa", () => {
    const r = conEstados([{ id: "x", etiqueta: "C01", codigo: "", espacio: "", x: 0, y: 0, conFotos: true }], new Map());
    assert.equal(r[0].estado, "pendiente");
  });
  it("la brújula cuenta desde el norte del modelo (+Y) en sentido horario", () => {
    assert.deepEqual([rumboDeBrujula(90), rumboDeBrujula(0), rumboDeBrujula(180), rumboDeBrujula(270), rumboDeBrujula(89.6)], [0, 90, 270, 180, 0]);
  });
});

describe("radar de la foto", () => {
  it("mira hacia el rumbo con yaw 0 y gira al lado contrario del yaw (el yaw crece hacia la derecha)", () => {
    assert.equal(azimutDeVista(90, 0), 90);
    assert.equal(azimutDeVista(90, Math.PI / 2), 0);
    assert.equal(azimutDeVista(0, Math.PI / 2), 270);
  });

  it("el ángulo visible se cierra con el zoom y se abre con pantallas anchas", () => {
    assert.equal(Math.round(anguloVisible(0, 1)), 90);
    assert.equal(Math.round(anguloVisible(100, 1)), 30);
    assert.ok(anguloVisible(0, 2) > 120 && anguloVisible(0, 2) < 130);
    assert.equal(anguloVisible(0, 100), 170);
  });

  it("el sector va del punto hacia el azimut, con la y del modelo volteada para el dibujo", () => {
    assert.equal(sectorRadar(1, 2, 0, 90, 4), "M 1 -2 L 3.83 0.83 A 4 4 0 0 0 3.83 -4.83 Z");
  });
});

describe("mapa en pixeles de pantalla", () => {
  it("una sola escala para x y y (sin deformar), centrado y con la y hacia arriba", () => {
    const e = encajar({ minX: 0, minY: 0, maxX: 20, maxY: 10 }, 216, 216, 8);
    assert.equal(e.escala, 10);
    assert.deepEqual([e.x(0), e.y(10), e.x(20), e.y(0)], [8, 58, 208, 158]);
  });

  it("el sector en pantalla gira con el azimut del modelo", () => {
    assert.equal(sectorEnPantalla(100, 100, 90, 90, 50), "M 100 100 L 135.4 64.6 A 50 50 0 0 0 64.6 64.6 Z");
  });
});

describe("mapa sobre el plano calibrado", () => {
  it("los puntos caen donde la calibración dice y el radar gira con el plano", () => {
    // 10 px/m, plano girado 90°: el +Y del modelo apunta a la izquierda de la imagen.
    const f = { ancho: 1000, alto: 1000, calibracion: { a: [0, -10] as [number, number], b: [500, 500] as [number, number] } };
    const pr = proyeccionConFondo(f, [{ x: 0, y: 0 }, { x: 10, y: 0 }], 200, 10);
    const a = pr.punto(0, 0);
    const b = pr.punto(10, 0);
    // (0,0) → píxel (500, 500); (10,0) → (500, 400): el segundo queda arriba del primero en pantalla.
    assert.ok(Math.abs(a.X - b.X) < 1e-9 && b.Y < a.Y);
    assert.equal(Math.round(pr.angulo(90)), 180);
    assert.ok(pr.imagen && pr.imagen.ancho > 200);
  });

  it("sin plano, el modelo encajado y el radar con el azimut tal cual", () => {
    const pr = proyeccionSinFondo({ minX: 0, minY: 0, maxX: 20, maxY: 20 }, 220, 10);
    assert.deepEqual([pr.alto, pr.punto(0, 20), pr.angulo(45), pr.imagen], [220, { X: 10, Y: 10 }, 45, null]);
  });
});

describe("puntos para calibrar el plano", () => {
  it("todos los activos de la torre, primero los del piso, con el piso en la etiqueta", () => {
    const pt = (id: string, numero: number, piso: string, torre = "TR1", estado: "activo" | "inactivo" = "activo") =>
      ({ id, numero, codigo: id, torre, piso, espacio: "", estado, capturas: 1, x: numero, y: 0 }) as PuntoVista;
    const actual = pt("a", 1, "P04");
    const r = puntosParaCalibrar(actual, [pt("b", 2, "P01"), actual, pt("c", 3, "P01", "TR2"), pt("d", 4, "P02", "TR1", "inactivo"), pt("e", 1, "P01")]);
    assert.deepEqual(r.map((p) => [p.id, p.etiqueta, p.mismoPiso]), [["a", "P04 · C01", true], ["e", "P01 · C01", false], ["b", "P01 · C02", false]]);
  });
});

describe("planos de los pisos (configuración inicial)", () => {
  const pt = (piso: string, estado: "activo" | "inactivo" = "activo") => ({ torre: "TR1", piso, estado }) as PuntoVista;
  const plano = (piso: string, calibrado: boolean) => ({ torre: "TR1", piso, calibracion: calibrado ? { a: [1, 0], b: [0, 0] } : null }) as never;

  it("junta los pisos con puntos, con plano y agregados a mano, ordenados por torre y piso", () => {
    const pisos = pisosDelProyecto([pt("P10"), pt("P2"), pt("P2"), pt("P3", "inactivo")], [plano("P2", true), plano("P5", false)], [{ torre: "TR1", piso: "P7" }]);
    assert.deepEqual(pisos.map((p) => [p.piso, p.puntos, !!p.plano]), [["P2", 2, true], ["P5", 0, true], ["P7", 0, false], ["P10", 1, false]]);
  });

  it("pendientes: pisos con puntos sin plano calibrado", () => {
    const pisos = pisosDelProyecto([pt("P1"), pt("P2"), pt("P4")], [plano("P1", true), plano("P2", false)]);
    assert.deepEqual(pisos.map(etiquetaPiso), ["P1 — plano calibrado · 1 punto", "P2 — plano sin calibrar · 1 punto", "P4 — sin plano · 1 punto"]);
    assert.equal(etiquetaPiso({ torre: "TR1", piso: "P7", puntos: 0, plano: null }), "P7 — sin plano");
    assert.deepEqual(pisosPendientes(pisos).map((p) => p.piso), ["P2", "P4"]);
  });
});

describe("aislar un piso en el modelo", () => {
  const pt = (piso: string, z: number) => ({ torre: "TR1", piso, estado: "activo", z, alturaM: 1.5 }) as PuntoVista;

  it("la franja va del piso de sus puntos al piso siguiente de la torre, o 3,5 m sin piso arriba", () => {
    const puntos = [pt("P01", 1.5), pt("P01", 1.6), pt("P02", 4.5), pt("P03", 7.5)];
    assert.deepEqual(franjaDelPiso("TR1", "P01", puntos), { z0: 0.05, z1: 3 });
    assert.deepEqual(franjaDelPiso("TR1", "P03", puntos), { z0: 6, z1: 9.5 });
    assert.equal(franjaDelPiso("TR1", "P09", puntos), null);
  });

  it("un elemento es del piso si arranca en su franja (la losa del piso incluida)", () => {
    const f = { z0: 3, z1: 6 };
    assert.deepEqual(
      [caja([0, 0, 2.8], [5, 5, 3]), caja([0, 0, 3], [0.2, 5, 5.8]), caja([0, 0, 5.8], [5, 5, 6]), caja([0, 0, 0], [0.2, 5, 2.8])].map((c) => enFranja(c, f)),
      [true, true, false, false],
    );
  });
});

describe("el piso del trípode, por el sitio del clic", () => {
  const pt = (torre: string, piso: string, x: number, y: number, z: number) => ({ torre, piso, estado: "activo", x, y, z, alturaM: 1.5 }) as PuntoVista;
  const puntos = [pt("TR1", "P01", 2, 2, 1.5), pt("TR1", "P02", 2, 2, 4.5), pt("TR1", "P03", 3, 1, 7.5)];

  it("una torre: el piso cuya franja tiene la altura del clic (la losa incluida)", () => {
    assert.deepEqual(pisoDelToque([8, 5, 0.02], puntos), { torre: "TR1", piso: "P01" });
    assert.deepEqual(pisoDelToque([8, 5, 3.05], puntos), { torre: "TR1", piso: "P02" });
    assert.deepEqual(pisoDelToque([8, 5, 2.9], puntos), { torre: "TR1", piso: "P02" });
    assert.deepEqual(pisoDelToque([8, 5, 6.9], puntos), { torre: "TR1", piso: "P03" });
    // Above the last floor's band (the roof) or below the first one, no floor.
    assert.equal(pisoDelToque([8, 5, 9.4], puntos), null);
    assert.equal(pisoDelToque([8, 5, -1], puntos), null);
    assert.equal(pisoDelToque([8, 5, 3], []), null);
  });

  it("dos torres a la misma altura: decide el contorno del elemento de referencia", () => {
    const losa = (torre: string, x0: number) => ({ torre, piso: "P02", caja: { min: [x0, 0, 2.8] as [number, number, number], max: [x0 + 20, 15, 3] as [number, number, number] } });
    const refs = [losa("TR1", 0), losa("TR2", 40)];
    assert.deepEqual(pisoDelToque([50, 7, 3.0], [], refs), { torre: "TR2", piso: "P02" });
    assert.deepEqual(pisoDelToque([10, 7, 3.0], [], refs), { torre: "TR1", piso: "P02" });
    // Outside both outlines (a gap between the towers), no floor.
    assert.equal(pisoDelToque([30, 7, 3.0], [], refs), null);
  });

  it("dos torres sin contorno: el punto más cercano, si está cerca; si no, la persona elige", () => {
    const dos = [...puntos, pt("TR2", "P02", 60, 2, 4.5)];
    assert.deepEqual(pisoDelToque([58, 3, 3.05], dos), { torre: "TR2", piso: "P02" });
    assert.deepEqual(pisoDelToque([5, 3, 3.05], dos), { torre: "TR1", piso: "P02" });
    assert.equal(pisoDelToque([31, 3, 3.05], dos), null);
  });
});

describe("del mapa en pantalla al modelo (arrastrar una acción)", () => {
  it("modelo() deshace punto() con y sin plano de fondo", () => {
    const vuelta = (pr: ReturnType<typeof proyeccionSinFondo>) => {
      const s = pr.punto(6.5, 13.25);
      const m = pr.modelo(s.X, s.Y);
      assert.ok(Math.abs(m.x - 6.5) < 1e-9 && Math.abs(m.y - 13.25) < 1e-9, `${m.x}, ${m.y}`);
    };
    vuelta(proyeccionSinFondo({ minX: 0, minY: 0, maxX: 20, maxY: 30 }, 220, 10));
    vuelta(proyeccionConFondo({ ancho: 1000, alto: 800, calibracion: { a: [8, 6], b: [300, 400] } }, [{ x: 0, y: 0 }, { x: 10, y: 5 }], 200, 10));
  });
});

describe("plano de fondo que no cubre el punto", () => {
  // 20 px per metre, the model's origin at the image's bottom left corner: 50 m × 40 m on a 1000 × 800 image.
  const f = { ancho: 1000, alto: 800, calibracion: { a: [20, 0] as [number, number], b: [0, 800] as [number, number] } };
  const p = (id: string, x: number, y: number) => ({ id, x, y });

  it("el plano sirve si el punto actual cae dentro de la imagen, o apenas al borde", () => {
    assert.equal(fondoNoCubre(f, [p("a", 25, 20), p("b", 400, 20)], "a"), false);
    assert.equal(fondoNoCubre(f, [p("a", 51, -1)], "a"), false);
  });

  it("no sirve si el punto actual cae lejos de la imagen, aunque otros puntos queden dentro", () => {
    assert.equal(fondoNoCubre(f, [p("a", 25, 20), p("b", 400, 20)], "b"), true);
    assert.equal(fondoNoCubre(f, [p("b", -45, 70)], "b"), true);
  });

  it("sin punto actual mira todos: no sirve solo si ninguno cae en la imagen", () => {
    assert.equal(fondoNoCubre(f, [p("a", 400, 20), p("b", 25, 20)], "nuevo"), false);
    assert.equal(fondoNoCubre(f, [p("a", 400, 20), p("b", 25, 300)], "nuevo"), true);
    assert.equal(fondoNoCubre(f, [], "nuevo"), false);
  });
});
