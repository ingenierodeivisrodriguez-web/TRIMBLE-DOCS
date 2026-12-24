import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { columnasMemoria } from "./memoria";
import {
  arbolMemoria,
  clavesDeGrupos,
  coincideBusqueda,
  comoSeMide,
  criteriosDeFabrica,
  criteriosPosibles,
  criteriosVigentes,
  filasDeMemoria,
  fuenteDelMetrado,
  porRevisar,
  rangoCodigos,
  rutaDe,
  sumaDePartes,
  totalDelArbol,
  type ElementoDeMemoria,
  type NodoMemoria,
} from "./memoriaVista";
import type { ColumnaMemoria } from "./types";

// An element of the partida «Concreto de columnas»: level, IFC class, material, code and type.
const el = (ifcGuid: string, nivel: string, cantidad: number | null, extra: Record<string, string> = {}): ElementoDeMemoria => ({
  ifcGuid,
  cantidad,
  memoria: { "bim-nivel": nivel, "bim-clase": "IfcColumn", "bim-material": "Concreto 3000 PSI", ...extra },
});
const C40 = { "bim-elemento": "Columna 40 x 40" };

const ELEMENTOS: ElementoDeMemoria[] = [
  el("g1", "PISO 1", 0.512, { ...C40, "bim-codigo": "COL-101" }),
  el("g2", "PISO 1", 0.512, { ...C40, "bim-codigo": "COL-103" }),
  el("g3", "PISO 1", 0.512, { ...C40, "bim-codigo": "COL-102" }),
  el("g4", "PISO 10", 0.6, { "bim-material": "Concreto 4000 PSI", "bim-elemento": "Columna 50 x 50", "bim-codigo": "COL-1001" }),
  el("g5", "PISO 2", 0.512, { ...C40, "bim-codigo": "COL-201" }),
  el("g6", "", 0.3),
  el("g7", "PISO 2", null, { ...C40 }),
];

const etiquetas = (nodos: NodoMemoria<ElementoDeMemoria>[]) =>
  nodos.map((n) => (n.tipo === "grupo" ? n.partes.map((p) => p.valor || "(sin dato)").join(" · ") : n.tipo === "iguales" ? `${n.elementos}× ${n.etiqueta}` : n.e.ifcGuid));

describe("pantalla de la memoria de cantidades: grupos y subtotales", () => {
  it("agrupa por nivel en orden natural (PISO 2 antes que PISO 10) con los elementos sin dato al final", () => {
    const arbol = arbolMemoria(ELEMENTOS, ["bim-nivel"]);
    assert.deepEqual(etiquetas(arbol), ["PISO 1", "PISO 2", "PISO 10", "(sin dato)"]);
    assert.deepEqual(
      arbol.map((n) => [n.elementos, n.cantidad]),
      [
        [3, 1.536],
        [2, 0.512],
        [1, 0.6],
        [1, 0.3],
      ]
    );
  });

  it("con cualquier agrupación el total es el mismo: la suma de los elementos", () => {
    const total = 0.512 * 4 + 0.6 + 0.3;
    for (const criterios of [[], ["bim-nivel"], ["bim-material", "bim-nivel"], ["bim-clase", "bim-material", "bim-nivel"], ["bim-nivel", "bim-material"]]) {
      assert.equal(totalDelArbol(arbolMemoria(ELEMENTOS, criterios)), Number(total.toFixed(4)), `agrupado por ${criterios.join(" › ") || "nada"}`);
    }
    // a group without any measured element has no subtotal (not zero)
    const soloSinMedir = arbolMemoria([el("x", "PISO 3", null)], ["bim-nivel"]);
    assert.equal(soloSinMedir[0].cantidad, null);
    assert.equal(totalDelArbol([]), null);
  });

  it("un grupo con un solo grupo adentro va en una sola fila (PISO 1 · Concreto 3000 PSI), con lo suyo un nivel más adentro", () => {
    const arbol = arbolMemoria(ELEMENTOS, ["bim-nivel", "bim-material"]);
    assert.deepEqual(etiquetas(arbol), ["PISO 1 · Concreto 3000 PSI", "PISO 2 · Concreto 3000 PSI", "PISO 10 · Concreto 4000 PSI", "(sin dato) · Concreto 3000 PSI"]);
    const piso1 = arbol[0];
    if (piso1.tipo !== "grupo") throw new Error("grupo");
    assert.deepEqual(piso1.partes.map((p) => p.columna), ["bim-nivel", "bim-material"]);
    assert.equal(piso1.nivel, 0);
    assert.equal(piso1.hijos[0].nivel, 1);
    assert.equal(piso1.hijos[0].tipo === "iguales" && piso1.hijos[0].hijos[0].nivel, 2);
    // the keys stay different, and the total the same
    assert.equal(new Set(clavesDeGrupos(arbol)).size, 4);
    assert.equal(totalDelArbol(arbol), totalDelArbol(arbolMemoria(ELEMENTOS, [])));
  });

  it("un nivel sin dato en ninguno de sus elementos no se muestra (no hay cuatro «Sin dato» uno dentro de otro)", () => {
    // nobody has a structural unit: the tree goes straight to the levels
    assert.deepEqual(etiquetas(arbolMemoria(ELEMENTOS, ["bim-unidad", "bim-nivel"])), ["PISO 1", "PISO 2", "PISO 10", "(sin dato)"]);
    // elements never read from the model: no group at all, just the elements
    const sinLeer = [{ ifcGuid: "a", cantidad: 1, memoria: null }, { ifcGuid: "b", cantidad: 2, memoria: null }];
    const arbol = arbolMemoria(sinLeer, ["bim-nivel", "bim-unidad", "bim-clase", "bim-material"]);
    assert.deepEqual(etiquetas(arbol), ["a", "b"]);
    assert.equal(totalDelArbol(arbol), 3);
    // but where some have it, the others go to «sin dato»
    const piso2 = arbolMemoria(ELEMENTOS, ["bim-nivel", "bim-codigo"])[1];
    if (piso2.tipo !== "grupo") throw new Error("grupo");
    assert.deepEqual(etiquetas(piso2.hijos), ["COL-201", "(sin dato)"]);
  });

  it("varios niveles de agrupación: cada grupo con sus hijos y subtotal, y al cambiar el orden cambia el árbol", () => {
    const porMaterial = arbolMemoria(ELEMENTOS, ["bim-material", "bim-nivel"]);
    assert.deepEqual(etiquetas(porMaterial), ["Concreto 3000 PSI", "Concreto 4000 PSI · PISO 10"]);
    const c3000 = porMaterial[0];
    assert.equal(c3000.tipo, "grupo");
    if (c3000.tipo !== "grupo") return;
    assert.deepEqual(etiquetas(c3000.hijos), ["PISO 1", "PISO 2", "(sin dato)"]);
    assert.equal(c3000.cantidad, 2.348);
    assert.equal(c3000.hijos[0].nivel, 1);
    // the keys of one grouping are stable and different between groups
    const claves = clavesDeGrupos(porMaterial);
    assert.equal(new Set(claves).size, claves.length);
    assert.deepEqual(clavesDeGrupos(arbolMemoria(ELEMENTOS, ["bim-material", "bim-nivel"])), claves);
  });
});

describe("pantalla de la memoria de cantidades: elementos iguales en una fila", () => {
  it("junta los del mismo tipo y la misma cantidad, con el rango de códigos (COL-101 a COL-103)", () => {
    const piso1 = arbolMemoria(ELEMENTOS, ["bim-nivel"])[0];
    assert.equal(piso1.tipo, "grupo");
    if (piso1.tipo !== "grupo") return;
    assert.equal(piso1.hijos.length, 1);
    const fila = piso1.hijos[0];
    assert.equal(fila.tipo, "iguales");
    if (fila.tipo !== "iguales") return;
    assert.equal(fila.etiqueta, "Columna 40 x 40");
    assert.equal(fila.codigos, "COL-101 a COL-103");
    assert.equal(fila.unitaria, 0.512);
    assert.equal(fila.cantidad, 1.536);
    assert.deepEqual(fila.hijos.map((h) => h.e.memoria?.["bim-codigo"]), ["COL-101", "COL-102", "COL-103"], "por dentro, en orden de código");
  });

  it("no junta los que no tienen tipo ni los de distinta cantidad, y se puede ver uno por uno", () => {
    const piso2 = arbolMemoria(ELEMENTOS, ["bim-nivel"])[1];
    if (piso2.tipo !== "grupo") throw new Error("grupo");
    assert.deepEqual(etiquetas(piso2.hijos), ["g5", "g7"], "misma columna, una sin cantidad: quedan aparte");
    const sinTipo = arbolMemoria([el("a", "P", 1), el("b", "P", 1)], []);
    assert.deepEqual(etiquetas(sinTipo), ["a", "b"]);
    assert.deepEqual(etiquetas(arbolMemoria(ELEMENTOS, [], false)).length, 7, "sin juntar, una fila por elemento");
  });

  it("el rango de códigos: «a» solo si van seguidos (un hueco escondería al que quedó aparte); si no, se nombran", () => {
    assert.equal(rangoCodigos(["COL-103", "COL-101", "COL-102"]), "COL-101 a COL-103");
    assert.equal(rangoCodigos(["COL-201", "COL-202", "COL-203", "COL-205", "COL-206"]), "COL-201, COL-202 y 3 más", "falta la COL-204");
    assert.equal(rangoCodigos(["COL-2", "COL-10", "COL-1"]), "COL-1, COL-2, COL-10");
    assert.equal(rangoCodigos(["A1", "B2", "C3", "D4"]), "A1, B2 y 2 más", "prefijos distintos");
    assert.equal(rangoCodigos(["B", "A"]), "A, B");
    assert.equal(rangoCodigos(["C1", "C1", "C1"]), "C1");
    assert.equal(rangoCodigos(["COL-1", ""]), "");
    assert.equal(rangoCodigos([]), "");
  });
});

describe("pantalla de la memoria de cantidades: plegar, buscar y revisar", () => {
  const arbol = arbolMemoria(ELEMENTOS, ["bim-nivel"]);

  it("las filas visibles: los grupos abiertos muestran lo suyo y las filas de iguales solo al abrirlas", () => {
    const ninguno = new Set<string>();
    const todas = filasDeMemoria(arbol, ninguno, ninguno);
    assert.deepEqual(
      todas.map((f) => f.nodo.tipo),
      ["grupo", "iguales", "grupo", "elemento", "elemento", "grupo", "elemento", "grupo", "elemento"]
    );
    const piso1 = arbol[0];
    const plegado = filasDeMemoria(arbol, new Set([piso1.clave]), ninguno);
    assert.equal(plegado.length, todas.length - 1);
    assert.equal(plegado[0].abierto, false);
    const iguales = piso1.tipo === "grupo" ? piso1.hijos[0] : null;
    const conIguales = filasDeMemoria(arbol, ninguno, new Set([iguales!.clave]));
    assert.equal(conIguales.length, todas.length + 3);
    // folding everything leaves only the outermost groups
    assert.equal(filasDeMemoria(arbol, new Set(clavesDeGrupos(arbol)), ninguno).length, 4);
  });

  it("la ruta de un elemento elegido en el visor: sus grupos y su fila de iguales, para abrirlos", () => {
    const ruta = rutaDe(arbol, "g2");
    assert.equal(ruta.length, 2);
    assert.equal(ruta[0], arbol[0].clave);
    assert.deepEqual(rutaDe(arbol, "g4"), [arbol[2].clave], "uno solo en su grupo: solo el grupo");
    assert.deepEqual(rutaDe(arbol, "no-existe"), []);
  });

  it("busca por IFCGUID, código, tipo o material, sin tildes ni mayúsculas", () => {
    assert.equal(coincideBusqueda(ELEMENTOS[0], "col-101"), true);
    assert.equal(coincideBusqueda(ELEMENTOS[3], "concreto 4000"), true);
    assert.equal(coincideBusqueda(ELEMENTOS[0], "4000"), false);
    assert.equal(coincideBusqueda(ELEMENTOS[5], "G6"), true);
    assert.equal(coincideBusqueda({ ifcGuid: "x", cantidad: 1, memoria: { m: "Mampostería" } }, "MAMPOSTERIA"), true);
    assert.equal(coincideBusqueda(ELEMENTOS[0], "  "), true);
  });

  it("por revisar: sin cantidad, o con aviso frente al modelo (no está o cambió)", () => {
    assert.equal(porRevisar({ cantidad: null }, null), true);
    assert.equal(porRevisar({ cantidad: 1 }, { estado: "modificado", motivos: ["Volumen"] }), true);
    assert.equal(porRevisar({ cantidad: 1 }, { estado: "falta", motivos: [] }), true);
    assert.equal(porRevisar({ cantidad: 1 }, { estado: "ok", motivos: [] }), false);
    assert.equal(porRevisar({ cantidad: 1 }, undefined), false, "sin revisar contra el modelo no es una alerta");
  });
});

describe("pantalla de la memoria de cantidades: criterios, fórmulas y fuente", () => {
  const conUnidad: ColumnaMemoria[] = columnasMemoria([
    { id: "bim-unidad", label: "", fuente: "modelo", clave: "Datos · Torre" },
    { id: "estado", label: "Estado", fuente: "propiedad", clave: "11111111-1111-4111-8111-111111111111" },
    { id: "guid", label: "ID", fuente: "ifcguid", clave: "" },
  ]);

  it("de fábrica agrupa por nivel, unidad estructural (si tiene propiedad), clase IFC y material", () => {
    assert.deepEqual(criteriosDeFabrica(conUnidad), ["bim-nivel", "bim-unidad", "bim-clase", "bim-material"]);
    assert.deepEqual(criteriosDeFabrica(columnasMemoria(null)), ["bim-nivel", "bim-clase", "bim-material"]);
    // the project's own columns can group too, never the IFCGUID nor the code or name of each element
    assert.deepEqual(criteriosPosibles(conUnidad).map((c) => c.id), ["bim-nivel", "bim-unidad", "bim-clase", "bim-material", "estado"]);
  });

  it("los criterios elegidos se conservan sin repetidos y sin los que ya no existen", () => {
    assert.deepEqual(criteriosVigentes(null, conUnidad), criteriosDeFabrica(conUnidad));
    assert.deepEqual(criteriosVigentes(["bim-material", "bim-nivel", "bim-material", "ya-no", "guid"], conUnidad), ["bim-material", "bim-nivel"]);
    assert.deepEqual(criteriosVigentes([], conUnidad), [], "sin criterios: una lista plana");
  });

  it("cómo se llega a un subtotal y cómo se mide cada elemento", () => {
    assert.equal(sumaDePartes([2.05, null, 3.6]), "2.05 + 3.60");
    assert.equal(sumaDePartes([1]), "");
    assert.equal(sumaDePartes([1, 1, 1, 1, 1, 1, 1], 5), "1.00 + 1.00 + 1.00 + 1.00 + 1.00 + … (7 partes)");
    assert.equal(comoSeMide({ campo: "Cotas · Volumen", campoLabel: "Cotas · Volumen", formula: null }).corto, "Volumen");
    assert.equal(comoSeMide({ campo: "@count", campoLabel: "Conteo", formula: null }).corto, "Conteo (1 und)");
    const f = comoSeMide({ campo: "@formula", campoLabel: "Fórmula", formula: { expresion: "A - B * 2", variables: { A: "Cotas · Área", B: "Cotas · Ancho" } } });
    assert.equal(f.corto, "A - B * 2");
    assert.match(f.largo, /A = Área, B = Ancho/);
    assert.equal(comoSeMide(null).corto, "Sin forma de medir");
  });

  it("la fuente del metrado: lo del modelo y el ajuste manual, con el porcentaje del modelo", () => {
    assert.deepEqual(fuenteDelMetrado({ suma: 27.55, ajuste: 120, total: 147.55 }), { modelo: 27.55, manual: 120, pctModelo: 18.7 });
    assert.deepEqual(fuenteDelMetrado({ suma: 7.74, ajuste: null, total: 7.74 }), { modelo: 7.74, manual: 0, pctModelo: 100 });
    assert.equal(fuenteDelMetrado({ suma: null, ajuste: null, total: 0 }).pctModelo, null);
    // the manual metrado lines count as manual
    assert.deepEqual(fuenteDelMetrado({ suma: 27.55, ajuste: null, manual: 120, total: 147.55 }), { modelo: 27.55, manual: 120, pctModelo: 18.7 });
  });
});
