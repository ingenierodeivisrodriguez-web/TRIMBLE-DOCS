import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ElementoCurva, ModeloCurva } from "./curvaS";
import {
  agruparCurva,
  arbolCurva,
  bandasCurva,
  buscarEnArbol,
  COLOR_DISCIPLINA,
  coloresDeGrupos,
  contextoCurva,
  estadoMarca,
  filtrarCurva,
  GRIS,
  marcar,
  PALETA,
  pisosDe,
  SIN_LEER,
  soloEstos,
  torresDe,
} from "./curvaSGrupos";

const el = (guid: string, modelId: string, costo: number, extra: Partial<ElementoCurva> = {}): ElementoCurva => ({
  modelId,
  guid,
  aportes: [[costo, 0, 40]],
  cambios: [],
  enPunto: false,
  nombre: guid,
  categoria: "muro",
  tipo: "",
  leido: true,
  torre: "T1",
  piso: "P01",
  ...extra,
});

const MODELOS: ModeloCurva[] = [
  { modelId: "est", nombre: "EST.ifc", disciplina: "EST", sugerida: false },
  { modelId: "arq", nombre: "ARQ.ifc", disciplina: "ARQ", sugerida: true },
  { modelId: "otro", nombre: "Coordinacion.ifc", disciplina: null, sugerida: false },
];

const ELEMENTOS = [
  el("C1", "est", 400, { nombre: "Columna 1", categoria: "columna", tipo: "Columna 40x40", piso: "P02" }),
  el("C2", "est", 300, { nombre: "Columna 2", categoria: "columna", tipo: "Columna 30x60", piso: "S1" }),
  el("L1", "est", 900, { nombre: "Losa P02", categoria: "losa", tipo: "Losa 12 cm", piso: "P02" }),
  el("M1", "arq", 500, { nombre: "Muro bloque", tipo: "Bloque 15", piso: "P01" }),
  el("M2", "arq", 200, { nombre: "Muro sin piso", tipo: "Bloque 15", piso: "" }),
  el("M3", "arq", 100, { nombre: "Muro T2", tipo: "Bloque 15", torre: "T2", piso: "P01" }),
  el("X1", "otro", 50, { nombre: "", categoria: "", leido: false, torre: "", piso: "" }),
];
const CTX = contextoCurva({ elementos: ELEMENTOS, modelos: MODELOS, torres: [{ torre: "T1", nombre: "Torre 1" }] });

describe("curva S · agrupar por", () => {
  it("por disciplina: en su orden, con su color fijo, y los modelos sin disciplina al final", () => {
    const g = agruparCurva(ELEMENTOS, "disciplina", CTX, coloresDeGrupos(ELEMENTOS, "disciplina", CTX));
    assert.deepEqual(
      g.map((x) => [x.clave, x.etiqueta, x.color, x.costo, x.elementos.length]),
      [
        ["EST", "Estructura (EST)", COLOR_DISCIPLINA.EST, 1600, 3],
        ["ARQ", "Arquitectura (ARQ)", COLOR_DISCIPLINA.ARQ, 800, 3],
        ["", "Sin disciplina", GRIS, 50, 1],
      ],
    );
  });

  it("por nivel: torre y piso de abajo hacia arriba, «Sin piso» después de los pisos de su torre y lo no leído al final", () => {
    const g = agruparCurva(ELEMENTOS, "nivel", CTX, coloresDeGrupos(ELEMENTOS, "nivel", CTX));
    assert.deepEqual(
      g.map((x) => [x.clave, x.etiqueta]),
      [
        ["T1|S1", "Torre 1 · S1"],
        ["T1|P01", "Torre 1 · P01"],
        ["T1|P02", "Torre 1 · P02"],
        ["T1|", "Torre 1 · Sin piso"],
        ["T2|P01", "T2 · P01"],
        ["?", SIN_LEER],
      ],
    );
    // With a single tower, the floors go without its name.
    const unaTorre = ELEMENTOS.filter((e) => e.torre !== "T2");
    const ctx1 = contextoCurva({ elementos: unaTorre, modelos: MODELOS, torres: [] });
    assert.deepEqual(agruparCurva(unaTorre, "nivel", ctx1, new Map()).map((x) => x.etiqueta), ["S1", "P01", "P02", "Sin piso", SIN_LEER]);
  });

  it("por categoría y por familia: de mayor a menor presupuesto, lo no leído al final; la familia sin tipo lleva el nombre de su categoría", () => {
    const cats = agruparCurva(ELEMENTOS, "categoria", CTX, new Map());
    assert.deepEqual(cats.map((x) => [x.etiqueta, x.costo]), [["Losas", 900], ["Muros", 800], ["Columnas", 700], [SIN_LEER, 50]]);
    const fams = agruparCurva([...ELEMENTOS, el("M4", "arq", 10)], "familia", CTX, new Map());
    assert.deepEqual(fams.map((x) => x.etiqueta), ["Losa 12 cm", "Bloque 15", "Columna 40x40", "Columna 30x60", "Muros sin tipo", SIN_LEER]);
  });

  it("los colores salen del presupuesto en todo el proyecto: un grupo conserva el suyo al filtrar; más de ocho bandas se juntan en «Otros»", () => {
    const colores = coloresDeGrupos(ELEMENTOS, "categoria", CTX);
    assert.deepEqual([colores.get("losa"), colores.get("muro"), colores.get("columna"), colores.has("?")], [PALETA[0], PALETA[1], PALETA[2], false]);
    const soloColumnas = agruparCurva(ELEMENTOS.filter((e) => e.categoria === "columna"), "categoria", CTX, colores);
    assert.deepEqual(soloColumnas.map((x) => x.color), [PALETA[2]]);

    const muchos = Array.from({ length: 10 }, (_, i) => el(`E${i}`, "est", 100 + i, { nombre: `Elemento ${i}` }));
    const bandas = bandasCurva(agruparCurva(muchos, "elemento", CTX, coloresDeGrupos(muchos, "elemento", CTX)));
    assert.equal(bandas.length, 8);
    assert.deepEqual(bandas.slice(0, 7).map((b) => b.etiqueta), ["Elemento 9", "Elemento 8", "Elemento 7", "Elemento 6", "Elemento 5", "Elemento 4", "Elemento 3"]);
    assert.deepEqual([bandas[7].etiqueta, bandas[7].color, bandas[7].costo, bandas[7].elementos.length], ["Otros (3)", GRIS, 303, 3]);
  });
});

describe("curva S · qué medir", () => {
  const arbol = arbolCurva(ELEMENTOS, CTX);

  it("el árbol va de disciplina a categoría, familia y elemento; lo no leído queda bajo «Sin leer del modelo» sin familias", () => {
    const resumen = (n: (typeof arbol)[number]): unknown => [n.etiqueta, n.costo, ...(n.hijos.length ? [n.hijos.map(resumen)] : [])];
    assert.deepEqual(arbol.map(resumen), [
      [
        "Estructura (EST)",
        1600,
        [
          ["Losas", 900, [["Losa 12 cm", 900, [["Losa P02", 900]]]]],
          ["Columnas", 700, [["Columna 40x40", 400, [["Columna 1", 400]]], ["Columna 30x60", 300, [["Columna 2", 300]]]]],
        ],
      ],
      ["Arquitectura (ARQ)", 800, [["Muros", 800, [["Bloque 15", 800, [["Muro bloque", 500], ["Muro sin piso", 200], ["Muro T2", 100]]]]]]],
      ["Sin disciplina", 50, [[SIN_LEER, 50, [["X1", 50]]]]],
    ]);
    assert.deepEqual([arbol[0].color, arbol[0].nivel, arbol[0].hijos[0].nivel, arbol[0].hijos[0].hijos[0].nivel, arbol[0].hijos[0].hijos[0].hijos[0].nivel], [COLOR_DISCIPLINA.EST, 0, 1, 2, 3]);
  });

  it("buscar: una familia que coincide queda entera; un elemento que coincide queda solo, con sus padres abiertos", () => {
    const fam = buscarEnArbol(arbol, "bloque 15");
    assert.deepEqual(fam.nodos.map((n) => [n.etiqueta, n.elementos.length, n.hijos.map((c) => c.hijos.map((f) => f.hijos.length))]), [["Arquitectura (ARQ)", 3, [[3]]]]);
    const uno = buscarEnArbol(arbol, "COLUMNA 2");
    assert.deepEqual(uno.nodos.map((n) => [n.etiqueta, n.costo, n.elementos.map((e) => e.guid)]), [["Estructura (EST)", 300, ["C2"]]]);
    assert.deepEqual([...uno.abrir].sort(), ["c:EST|columna", "d:EST", "f:EST|columna|Columna 30x60"]);
    assert.deepEqual(buscarEnArbol(arbol, "  ").nodos, arbol);
  });

  it("marcar y desmarcar: todo, nada o parte; «solo estos» deja medidos únicamente los de un grupo", () => {
    const est = arbol[0].elementos;
    let fuera = marcar(new Set(), est, false);
    assert.deepEqual([estadoMarca(est, fuera), estadoMarca(ELEMENTOS, fuera), estadoMarca(arbol[1].elementos, fuera)], ["nada", "parte", "todo"]);
    fuera = marcar(fuera, [est[0]], true);
    assert.equal(estadoMarca(est, fuera), "parte");
    const solo = soloEstos(ELEMENTOS, arbol[1].elementos, fuera);
    assert.deepEqual(ELEMENTOS.filter((e) => !solo.has(e.guid)).map((e) => e.guid), ["M1", "M2", "M3"]);
  });

  it("torres y pisos de lo leído, y el filtro: por piso deja por fuera lo no leído", () => {
    assert.deepEqual(torresDe(ELEMENTOS), ["T1", "T2"]);
    assert.deepEqual([pisosDe(ELEMENTOS, "T1"), pisosDe(ELEMENTOS, null)], [["S1", "P01", "P02", ""], ["S1", "P01", "P02", ""]]);
    assert.deepEqual(filtrarCurva(ELEMENTOS, "T1", "P02").map((e) => e.guid), ["C1", "L1"]);
    assert.deepEqual(filtrarCurva(ELEMENTOS, "T1", "").map((e) => e.guid), ["M2"]);
    assert.deepEqual(filtrarCurva(ELEMENTOS, null, null).length, 7);
    assert.deepEqual(filtrarCurva(ELEMENTOS, "T2", null).map((e) => e.guid), ["M3"]);
  });
});
