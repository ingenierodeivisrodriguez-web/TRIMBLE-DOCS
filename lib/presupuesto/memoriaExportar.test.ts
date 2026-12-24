import { test } from "node:test";
import assert from "node:assert/strict";
import { tablaMemoria, vecesLinea, type MemoriaExportable } from "./memoriaExportar";
import { COLUMNAS_FIJAS_MEMORIA, type LineaMetrado } from "./types";

const GUID = (n: number) => `0${String(n).padStart(21, "A")}`;
const columna = (n: number, nivel: string, cantidad: number | null) => ({
  ifcGuid: GUID(n),
  cantidad,
  memoria: { "bim-nivel": nivel, "bim-clase": "IfcColumn", "bim-material": "Concreto 3000 PSI", "bim-codigo": `COL-${100 + n}`, "bim-elemento": "Columna 40x40" },
});
const ESCALERA: LineaMetrado = { id: "l1", descripcion: "Losa de escalera", ubicacion: "Eje 3-4", veces: 2, largo: 4, ancho: 3, alto: 0.15, cantidad: null };

// Four columns of 0.512 m³ on two floors, plus a stair slab the model doesn't have.
const memoria = (extra: Partial<MemoriaExportable> = {}): MemoriaExportable => ({
  numero: "1.2",
  descripcion: "SUMINISTRO DE CONCRETO",
  unidad: "M3",
  metrado: 5.65,
  delModelo: true,
  medicion: { campo: "Q · NetVolume", campoLabel: "Cantidades · NetVolume", formula: null },
  columnas: COLUMNAS_FIJAS_MEMORIA,
  criterios: ["bim-nivel"],
  elementos: [columna(1, "PISO 1", 0.512), columna(2, "PISO 1", 0.512), columna(3, "PISO 1", 0.512), columna(4, "PISO 2", 0.512)],
  lineas: [ESCALERA],
  ...extra,
});

const celda = (t: ReturnType<typeof tablaMemoria>, fila: number, header: string) => t.filas[fila].celdas[t.columnas.findIndex((c) => c.header === header)];

test("la memoria en Excel: elemento por elemento con su IFCGUID, los grupos con su subtotal y el total de la partida", () => {
  const t = tablaMemoria(memoria(), { detallada: true });
  assert.deepEqual(
    t.columnas.map((c) => c.header),
    ["Código", "Elemento / grupo", "Clase IFC", "Material", "IFCGUID", "Cant.", "Fórmula de cálculo", "Parcial (M3)", "Subtotal (M3)", "Origen"],
    "sin la unidad estructural sin elegir ni el nivel, que agrupa"
  );
  assert.deepEqual(
    t.filas.map((f) => f.celdas[1]),
    [
      "Nivel / Piso: PISO 1 (3 elementos)",
      "Columna 40x40",
      "Columna 40x40",
      "Columna 40x40",
      "Nivel / Piso: PISO 2 (1 elemento)",
      "Columna 40x40",
      "Metrado manual (1 línea)",
      "Losa de escalera · Eje 3-4",
      "TOTAL CONSOLIDADO (4 elementos y 1 línea manual)",
    ]
  );
  assert.equal(celda(t, 0, "Subtotal (M3)"), 1.536);
  assert.equal(celda(t, 0, "Fórmula de cálculo"), "0.51 + 0.51 + 0.51");
  assert.deepEqual([t.filas[0].negrita, t.filas[1].nivel], [true, 1]);
  assert.deepEqual([celda(t, 1, "Código"), celda(t, 1, "IFCGUID"), celda(t, 1, "Fórmula de cálculo"), celda(t, 1, "Parcial (M3)")], ["COL-101", GUID(1), "NetVolume", 0.512]);
  assert.deepEqual([celda(t, 7, "Cant."), celda(t, 7, "Fórmula de cálculo"), celda(t, 7, "Subtotal (M3)"), celda(t, 7, "Origen")], ["2 und", "2 × 4.00 × 3.00 × 0.15", 3.6, "Manual"]);
  assert.equal(celda(t, 8, "Subtotal (M3)"), 5.65);
  assert.equal(t.columnas.find((c) => c.header === "Subtotal (M3)")!.cantidad, true);
  assert.equal(t.titulo, "Memoria de cantidades: SUMINISTRO DE CONCRETO");
  assert.equal(t.subtitulo, "Ítem 1.2 · 5.65 M3 · 4 elementos y 1 línea manual · se mide con NetVolume · agrupado por Nivel / Piso");
});

test("en PDF los elementos iguales van en una fila y no lleva IFCGUID", () => {
  const t = tablaMemoria(memoria(), { detallada: false });
  assert.equal(t.columnas.some((c) => c.header === "IFCGUID"), false);
  const piso1 = t.filas.findIndex((f) => f.celdas[1] === "Nivel / Piso: PISO 1 (3 elementos)");
  assert.deepEqual(t.filas[piso1 + 1].celdas.slice(0, 2), ["COL-101 a COL-103", "Columna 40x40 (3 und)"]);
  assert.equal(celda(t, piso1 + 1, "Fórmula de cálculo"), "0.512 × 3");
  assert.equal(celda(t, piso1 + 1, "Subtotal (M3)"), 1.536);
  assert.equal(t.filas.length, 7);
  // The group label may run over the empty cells beside it.
  assert.deepEqual([celda(t, piso1, "Código"), celda(t, piso1, "Clase IFC"), celda(t, piso1, "Origen")], [null, null, null]);
  assert.equal(t.desbordar, true);
});

test("con el metrado escrito a mano: las líneas no suman y la diferencia va como ajuste", () => {
  const t = tablaMemoria(memoria({ delModelo: false, metrado: 10 }), { detallada: true });
  const nombres = t.filas.map((f) => f.celdas[1]);
  assert.ok(nombres.includes("Metrado manual (1 línea): no suma, la partida está en metrado escrito"));
  const ajuste = t.filas.find((f) => String(f.celdas[1]).startsWith("Ajuste manual"))!;
  assert.equal(ajuste.celdas[t.columnas.findIndex((c) => c.header === "Subtotal (M3)")], 7.952);
  assert.equal(nombres.at(-1), "TOTAL CONSOLIDADO (4 elementos)");
  assert.match(t.subtitulo!, /metrado escrito a mano/);
});

test("sin agrupar, los elementos sin nombre muestran su IFCGUID y un N.º de veces vacío cuenta 1", () => {
  const sinNombre = { ifcGuid: GUID(9), cantidad: 1, memoria: null };
  const t = tablaMemoria(memoria({ criterios: [], elementos: [sinNombre], lineas: [] }), { detallada: false });
  assert.deepEqual(t.filas.map((f) => f.celdas[1]), [GUID(9), "TOTAL CONSOLIDADO (1 elemento)"]);
  assert.equal(vecesLinea({ veces: null }), "1 und");
  assert.equal(vecesLinea({ veces: -1 }), "-1 und");
  assert.equal(vecesLinea({ veces: 0.5 }), "0.50 und");
});
