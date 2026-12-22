import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { miniGanttPasos } from "./miniGantt";
import type { FilaGantt } from "./programacion";
import { avanzar, desplazamientoDias, etiqueta4D, indiceDe, marca4D, rangoDePasos } from "./reproductor4d";
import { clavePaso, esProvisional, filasPorPaso, modoAutomatico, nombresDePasos, pasosDeSecuencia } from "./secuencia4d";
import { estadosEn } from "./simulacion4d";
import type { TipoDependencia } from "./types";

const act = (id: string, pred: [string, TipoDependencia][] = []) => ({ id, predecesoras: pred.map(([p, tipo]) => ({ id: p, tipo })) });

// The owner's model (22-12-2026): five floors; each floor's columns and proxies
// go with the slab above them, after the floor below.
const EDT: Record<string, { nombre: string; tipo?: string }> = {
  est: { nombre: "ESTRUCTURA", tipo: "sistema" },
  p1: { nombre: "Piso 1", tipo: "nivel" },
  p2: { nombre: "Piso 2", tipo: "nivel" },
  p3: { nombre: "Piso 3", tipo: "nivel" },
  s1: { nombre: "Estructura", tipo: "sistema" },
  s2: { nombre: "Estructura", tipo: "sistema" },
  s3: { nombre: "Estructura", tipo: "sistema" },
  paq: { nombre: "CIMENTACIÓN" },
};
const nodo = (id: string) => EDT[id];

describe("simulación 4D por secuencia: duraciones provisionales", () => {
  it("una actividad sin duración escrita y sin nada para estimarla es provisional; con duración escrita o estimada no", () => {
    assert.equal(esProvisional({ tipo: "partida", estimada: true, estimacion: null }), true);
    assert.equal(esProvisional({ tipo: "partida", estimada: false, estimacion: null }), false, "la persona escribió la duración");
    assert.equal(esProvisional({ tipo: "partida", estimada: true, estimacion: 3 }), false, "sale de cantidad ÷ rendimiento");
    assert.equal(esProvisional({ tipo: "titulo", estimada: true, estimacion: null }), false, "un grupo no es una actividad");
    assert.equal(esProvisional({ tipo: "partida", vacia: true, estimada: true, estimacion: null }), false);
  });

  it("arranca por secuencia si al menos una es provisional, y por fechas si ninguna", () => {
    assert.equal(modoAutomatico(1), "secuencia");
    assert.equal(modoAutomatico(13), "secuencia");
    assert.equal(modoAutomatico(0), "fechas");
  });
});

describe("simulación 4D por secuencia: el paso de cada actividad", () => {
  it("sin predecesoras va en el paso 1; tras una «fin a comienzo», un paso después; con otro enlace, en el mismo paso", () => {
    const pasos = pasosDeSecuencia([
      act("excavacion"),
      act("solado", [["excavacion", "FC"]]),
      act("acero", [["solado", "FC"]]),
      act("formaleta", [["acero", "CC"]]),
      act("concreto", [["formaleta", "FC"], ["acero", "FC"]]),
      act("curado", [["concreto", "FF"]]),
      act("cerramiento"),
    ]);
    assert.deepEqual(Object.fromEntries(pasos), { excavacion: 1, solado: 2, acero: 3, formaleta: 3, concreto: 4, curado: 4, cerramiento: 1 });
  });

  it("no cuentan las duraciones ni los desfases: los 5 pisos del modelo dan 5 pasos sin huecos", () => {
    const filas = [
      act("col1"), act("prx1"), act("losa2"),
      act("col2", [["col1", "FC"], ["losa2", "FC"]]), act("prx2", [["prx1", "FC"]]), act("losa3", [["losa2", "FC"]]),
      act("col3", [["col2", "FC"]]), act("prx3", [["prx2", "FC"]]), act("losa4", [["losa3", "FC"]]),
      act("col4", [["col3", "FC"]]), act("prx4", [["prx3", "FC"]]), act("losa5", [["losa4", "FC"]]),
      act("prx5", [["prx4", "FC"], ["losa5", "FC"]]),
    ];
    const pasos = pasosDeSecuencia(filas);
    assert.deepEqual([...new Set(pasos.values())].sort(), [1, 2, 3, 4, 5]);
    assert.equal(pasos.get("losa2"), 1);
    assert.equal(pasos.get("col4"), 4);
    assert.equal(pasos.get("prx5"), 5);
  });

  it("ignora una predecesora que no está entre estas actividades o que cierra un ciclo", () => {
    const pasos = pasosDeSecuencia([act("a", [["fuera", "FC"], ["c", "FC"]]), act("b", [["a", "FC"]]), act("c", [["b", "FC"]]), act("d", [["d", "FC"]])]);
    assert.equal(pasos.size, 4);
    assert.equal(pasos.get("d"), 1, "su propia predecesora no cuenta");
    // The loop a → b → c → a is broken where it closes: each still gets a step.
    assert.ok([...pasos.values()].every((p) => p >= 1 && p <= 3));
  });
});

describe("simulación 4D por secuencia: el nombre de cada paso", () => {
  it("es el piso donde está la mayoría de sus actividades (la losa del piso de arriba no cambia el nombre)", () => {
    const filas = [
      { id: "col1", ancestros: ["est", "p1", "s1"] },
      { id: "prx1", ancestros: ["est", "p1", "s1"] },
      { id: "losa2", ancestros: ["est", "p2", "s2"] },
      { id: "col2", ancestros: ["est", "p2", "s2"] },
      { id: "losa3", ancestros: ["est", "p3", "s3"] },
      { id: "prx2", ancestros: ["est", "p2", "s2"] },
    ];
    const pasos = new Map([["col1", 1], ["prx1", 1], ["losa2", 1], ["col2", 2], ["losa3", 2], ["prx2", 2]]);
    assert.deepEqual(nombresDePasos(filas, pasos, nodo), ["Piso 1", "Piso 2"]);
  });

  it("en un empate gana el que va primero; sin piso, el paquete; sin nada, sin nombre", () => {
    const filas = [
      { id: "a", ancestros: ["est", "p3", "s3"] },
      { id: "b", ancestros: ["est", "p1", "s1"] },
      { id: "c", ancestros: ["paq"] },
      { id: "d", ancestros: [] },
    ];
    const pasos = new Map([["a", 1], ["b", 1], ["c", 2], ["d", 3]]);
    assert.deepEqual(nombresDePasos(filas, pasos, nodo), ["Piso 3", "CIMENTACIÓN", ""]);
  });
});

describe("simulación 4D por secuencia: el reproductor y el modelo", () => {
  const rango = rangoDePasos(["Piso 1", "Piso 2", "Piso 3", "Piso 4", "Cubierta"])!;

  it("dice «Paso 3 de 5 · Piso 3» y marca la línea «P3», sin fechas", () => {
    assert.equal(etiqueta4D(rango, 2), "Paso 3 de 5 · Piso 3");
    assert.equal(etiqueta4D(rango, 4.6), "Paso 5 de 5 · Cubierta");
    assert.equal(marca4D(rango, 2), "P3");
    assert.equal(etiqueta4D(rangoDePasos(["", ""])!, 0), "Paso 1 de 2");
    assert.equal(rangoDePasos([]), null);
  });

  it("la línea va por la mitad de cada columna y se desliza a la siguiente; un paso dura 1,2 s a 1x", () => {
    assert.equal(desplazamientoDias(rango, 0), 0.5);
    assert.equal(desplazamientoDias(rango, 2.5), 3);
    assert.deepEqual(avanzar(rango, 0, 1200, 1), { posicion: 1, terminado: false });
    assert.deepEqual(avanzar(rango, 3, 600, 4), { posicion: 4, terminado: true });
    assert.equal(indiceDe(rango, clavePaso(4)), 3);
  });

  it("en el modelo: lo de pasos anteriores está construido, lo del paso actual en ejecución y lo que sigue por construir", () => {
    const pasos = new Map([["col1", 1], ["losa2", 1], ["col2", 2], ["losa3", 3]]);
    const porPaso = filasPorPaso(
      [
        { id: "col1", inicio: "2026-10-13", fin: "2026-10-13" },
        { id: "losa2", inicio: "2026-10-13", fin: "2026-10-13" },
        { id: "col2", inicio: "2026-10-14", fin: "2026-10-14" },
        { id: "losa3", inicio: "2026-10-15", fin: "2026-10-15" },
        { id: "sinPaso", inicio: "2026-10-16", fin: "2026-10-16" },
      ],
      pasos
    );
    assert.deepEqual(porPaso.map((f) => f.id), ["col1", "losa2", "col2", "losa3"]);
    // An element in two activities goes from its first step to its last.
    const fechas = new Map([
      ["columna", { inicio: porPaso[0].inicio, fin: porPaso[0].fin }],
      ["nudo", { inicio: porPaso[0].inicio, fin: porPaso[2].fin }],
      ["losa", { inicio: porPaso[3].inicio, fin: porPaso[3].fin }],
    ]);
    const { estados, cuenta } = estadosEn(clavePaso(2), fechas);
    assert.deepEqual(Object.fromEntries(estados), { columna: "hecho", nudo: "curso", losa: "pendiente" });
    assert.deepEqual(cuenta, { hecho: 1, curso: 1, pendiente: 1 });
  });

  it("las claves de los pasos se ordenan como los pasos, también después del 9", () => {
    assert.ok(clavePaso(9) < clavePaso(10));
    assert.ok(clavePaso(99) < clavePaso(100));
  });
});

describe("mini-Gantt del paso 3 por secuencia", () => {
  const fila = (id: string, numero: string, inicio: string, pred: string[] = [], estimacion: number | null = null): FilaGantt =>
    ({ id, numero, descripcion: `Actividad ${numero}`, tipo: "partida", inicio, fin: inicio, critica: false, estimada: true, estimacion, predecesoras: pred.map((p) => ({ id: p, tipo: "FC", desfase: 0 })) }) as unknown as FilaGantt;

  it("pone cada barra en su paso, una columna de ancho, ordenadas por paso, con todas las columnas aunque alguna quede vacía", () => {
    const g = miniGanttPasos(
      [fila("b", "1.2", "2026-10-14", ["a", "fuera"]), fila("a", "1.1", "2026-10-13"), fila("c", "1.3", "2026-10-15", ["b"], 4)],
      new Map([["a", 1], ["b", 2], ["c", 4]]),
      ["Piso 1", "Piso 2", "Piso 3", "Cubierta"],
      new Set(["b"])
    )!;
    assert.deepEqual(g.pasos, ["Piso 1", "Piso 2", "Piso 3", "Cubierta"]);
    assert.equal(g.dias, 4);
    assert.deepEqual(g.barras.map((b) => [b.id, b.desde, b.dias, b.cambio, b.provisional]), [
      ["a", 0, 1, false, true],
      ["b", 1, 1, true, true],
      ["c", 3, 1, false, false],
    ]);
    assert.deepEqual(g.barras[1].predecesoras, [{ id: "a", tipo: "FC" }]);
  });

  it("sin pasos no hay mini-Gantt", () => {
    assert.equal(miniGanttPasos([fila("a", "1.1", "2026-10-13")], new Map(), [], new Set()), null);
  });
});
