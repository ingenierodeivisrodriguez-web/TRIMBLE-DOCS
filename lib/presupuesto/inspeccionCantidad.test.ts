import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDataset, type RawObject } from "../graficos/modelData";
import {
  aporteAlItem,
  combinarMemoria,
  compararCantidad,
  cubicacionDe,
  datosDeFicha,
  descuentoNeto,
  nombreNormal,
  resumenDeSeleccion,
  revisarGeometria,
  textoDimensiones,
  textoPorcentaje,
  tituloDelElemento,
} from "./inspeccionCantidad";
import type { ColumnaMemoria, ElementoVinculado } from "./types";

// Property types as the viewer gives them: lengths in mm (0), areas in m² (1), volumes in m³ (2), plain numbers (7).
const L = 0;
const A = 1;
const V = 2;
const NUM = 7;

/** One element read like the viewer does, ready for cubicacionDe. */
function elemento(clase: string, sets: Record<string, [string, number, number][]>) {
  const raw: RawObject = {
    id: 1,
    class: clase,
    properties: Object.entries(sets).map(([name, props]) => ({ name, properties: props.map(([n, value, type]) => ({ name: n, value, type })) })),
  };
  const ds = buildDataset("m", "Estructura.ifc", [raw]);
  return cubicacionDe(ds.fields.values(), ds.records[0].values, clase);
}

const cerca = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test("nombres de propiedades comparados como palabras: NetVolume, CrossSectionArea y acentos", () => {
  assert.equal(nombreNormal("NetVolume"), "net volume");
  assert.equal(nombreNormal("CrossSectionArea"), "cross section area");
  assert.equal(nombreNormal("Área de sección"), "area de seccion");
  assert.equal(nombreNormal("  Longitud_de-corte "), "longitud de corte");
});

test("losa: largo, ancho y espesor, área base, volúmenes y coincide con la geometría", () => {
  const c = elemento("IfcSlab", {
    Qto_SlabBaseQuantities: [
      ["Length", 15000, L],
      ["Width", 24000, L],
      ["Depth", 200, L],
      ["GrossArea", 360, A],
      ["NetVolume", 72, V],
      ["GrossVolume", 72, V],
    ],
  });
  assert.deepEqual(
    c.dimensiones.map((d) => [d.rol, d.etiqueta, d.valor]),
    [
      ["largo", "Length", 15],
      ["ancho", "Width", 24],
      ["espesor", "Depth", 0.2],
    ]
  );
  assert.equal(textoDimensiones(c.dimensiones), "15.00 m (Largo) × 24.00 m (Ancho) × 0.20 m (Espesor)");
  assert.deepEqual(c.areaBase, { etiqueta: "GrossArea", valor: 360, tipo: "planta" });
  assert.deepEqual(c.volumenNeto, { etiqueta: "NetVolume", valor: 72 });
  assert.deepEqual(c.volumenBruto, { etiqueta: "GrossVolume", valor: 72 });
  assert.equal(c.geometria?.texto, "15.00 × 24.00 × 0.20 m");
  cerca(c.geometria!.valor, 72);
  assert.equal(revisarGeometria(c).estado, "coincide");
  assert.equal(descuentoNeto(c), null, "sin huecos: el neto es el bruto");
});

test("columna: la sección por el largo va antes que largo × ancho × alto", () => {
  const c = elemento("IfcColumn", {
    Qto_ColumnBaseQuantities: [
      ["Length", 3200, L],
      ["CrossSectionArea", 0.16, A],
      ["NetVolume", 0.512, V],
      ["GrossVolume", 0.512, V],
    ],
    Dimensiones: [
      ["b", 400, L],
      ["h", 400, L],
    ],
  });
  assert.deepEqual(
    c.dimensiones.map((d) => d.rol),
    ["largo", "ancho", "alto"]
  );
  assert.deepEqual(c.areaBase, { etiqueta: "CrossSectionArea", valor: 0.16, tipo: "seccion" });
  assert.equal(c.geometria?.texto, "0.16 m² × 3.20 m");
  cerca(c.geometria!.valor, 0.512);
  assert.deepEqual(revisarGeometria(c), { estado: "coincide", volumen: { etiqueta: "GrossVolume", valor: 0.512 } });
});

test("muro de Revit en español: el «Área» del muro es su cara, no su base; Volumen cuenta como neto", () => {
  const c = elemento("IfcWallStandardCase", {
    Dimensiones: [
      ["Longitud", 5000, L],
      ["Anchura", 150, L],
      ["Altura desconectada", 2800, L],
      ["Área", 14, A],
      ["Volumen", 2.1, V],
    ],
  });
  assert.equal(c.areaBase, null);
  assert.deepEqual(c.volumenNeto, { etiqueta: "Volumen", valor: 2.1 });
  assert.equal(c.volumenBruto, null);
  assert.equal(c.geometria?.texto, "5.00 × 0.15 × 2.80 m");
  assert.deepEqual(revisarGeometria(c), { estado: "coincide", volumen: { etiqueta: "Volumen", valor: 2.1 } });
});

test("losa de Revit sin largo ni ancho: el área en planta por el espesor", () => {
  const c = elemento("IfcSlab", {
    Dimensiones: [
      ["Área", 50, A],
      ["Grosor", 120, L],
      ["Volumen", 6, V],
    ],
  });
  assert.deepEqual(c.areaBase, { etiqueta: "Área", valor: 50, tipo: "planta" });
  assert.equal(c.geometria?.texto, "50.00 m² × 0.12 m");
  assert.equal(revisarGeometria(c).estado, "coincide");
});

test("viga con uniones: las dimensiones no dan el volumen del modelo y el neto descuenta lo cortado", () => {
  const c = elemento("IfcBeam", {
    Dimensiones: [
      ["Longitud", 6000, L],
      ["b", 300, L],
      ["h", 500, L],
    ],
    BaseQuantities: [
      ["NetVolume", 0.85, V],
      ["GrossVolume", 0.95, V],
    ],
  });
  cerca(c.geometria!.valor, 0.9);
  assert.deepEqual(revisarGeometria(c), { estado: "difiere", volumen: { etiqueta: "GrossVolume", valor: 0.95 } });
  assert.equal(descuentoNeto(c), 0.1);
});

test("un número sin unidad o en cero no es una dimensión, y sin dimensiones no se comprueba la geometría", () => {
  const c = elemento("IfcFooting", {
    Otros: [
      ["Length", 1.2, NUM],
      ["Width", 0, L],
      ["NetVolume", 0.72, V],
    ],
  });
  assert.deepEqual(c.dimensiones, []);
  assert.equal(c.geometria, null);
  assert.deepEqual(revisarGeometria(c), { estado: "sinDato", volumen: { etiqueta: "NetVolume", valor: 0.72 } });
});

test("cantidad guardada contra la del modelo cargado: coincide, difiere, sin cantidad, sin medida", () => {
  assert.equal(compararCantidad(0.512, 0.51200004).estado, "coincide");
  assert.deepEqual(compararCantidad(0.512, 0.53), { estado: "difiere", guardada: 0.512, enModelo: 0.53 });
  assert.deepEqual(compararCantidad(null, 0.5), { estado: "sinCantidad", guardada: null, enModelo: 0.5 });
  assert.deepEqual(compararCantidad(0.5, null), { estado: "sinMedida", guardada: 0.5, enModelo: null });
});

test("aporte al ítem: 72 de 147.55 M3 es 48.8 %, y nunca se lee 0.0 % de algo pequeño", () => {
  const a = aporteAlItem(72, 147.55)!;
  assert.equal(a.cantidad, 72);
  assert.equal(a.total, 147.55);
  assert.equal(textoPorcentaje(a.pct!), "48.8 %");
  assert.equal(aporteAlItem(5, 0)?.pct, null);
  assert.equal(aporteAlItem(null, 100), null);
  assert.equal(textoPorcentaje(0.01), "menos de 0.1 %");
  assert.equal(textoPorcentaje(0), "0.0 %");
  assert.equal(textoPorcentaje(100), "100.0 %");
});

const COLUMNAS: ColumnaMemoria[] = [
  { id: "bim-nivel", label: "Nivel / Piso", fuente: "modelo", clave: "@nivel" },
  { id: "bim-unidad", label: "Unidad estructural", fuente: "modelo", clave: "" },
  { id: "bim-clase", label: "Clase IFC", fuente: "modelo", clave: "@class" },
  { id: "bim-material", label: "Material", fuente: "modelo", clave: "@material" },
];

test("datos de la ficha: lo guardado manda; lo del modelo llena lo vacío y se muestra si difiere", () => {
  const datos = datosDeFicha(
    COLUMNAS,
    { "bim-nivel": "PISO 1", "bim-clase": "IfcColumn", "bim-material": "" },
    { "bim-nivel": "PISO 2", "bim-clase": "ifccolumn", "bim-material": "Concreto 28 MPa" },
    "2b$49X_k81Z_90P3mQx1_1"
  );
  const por = new Map(datos.map((d) => [d.id, d]));
  assert.deepEqual(
    datos.map((d) => d.etiqueta),
    ["Clase IFC", "IFCGUID", "Unidad estructural", "Nivel / Piso", "Material"]
  );
  assert.deepEqual(por.get("bim-nivel"), { id: "bim-nivel", etiqueta: "Nivel / Piso", valor: "PISO 1", sinGuardar: false, enModelo: "PISO 2", sinElegir: false });
  assert.equal(por.get("bim-clase")?.enModelo, null, "solo cambian mayúsculas: no es otro valor");
  assert.equal(por.get("bim-material")?.valor, "Concreto 28 MPa");
  assert.equal(por.get("bim-material")?.sinGuardar, true);
  assert.equal(por.get("ifcguid")?.valor, "2b$49X_k81Z_90P3mQx1_1");
  assert.equal(por.get("bim-unidad")?.sinElegir, true);
  assert.equal(por.get("bim-unidad")?.valor, "");
});

test("nombre del elemento: código · elemento y su lugar; sin datos, su IFCGUID", () => {
  const memoria = combinarMemoria({ "bim-codigo": "COL-201", "bim-nivel": "" }, { "bim-codigo": "C-9", "bim-elemento": "Columna 40x40", "bim-nivel": "PISO 1", "bim-unidad": "Torre A" });
  assert.deepEqual(tituloDelElemento(memoria, "g1"), { titulo: "COL-201 · Columna 40x40", lugar: "PISO 1 - Torre A" });
  assert.deepEqual(tituloDelElemento(null, "g1"), { titulo: "g1", lugar: "" });
  assert.equal(combinarMemoria(null, null), null);
});

test("varios elementos elegidos: cuántos, cuánto suman y su parte del ítem", () => {
  const e = (ifcGuid: string, cantidad: number | null, codigo = ""): ElementoVinculado => ({
    itemId: "p1",
    ifcGuid,
    modelId: "m1",
    cantidad,
    memoria: codigo ? { "bim-codigo": codigo } : null,
  });
  const r = resumenDeSeleccion([e("g1", 0.512, "COL-101"), e("g2", 0.512, "COL-102"), e("g3", null)], 8.01, 2);
  assert.equal(r.elementos, 3);
  assert.equal(r.conCantidad, 2);
  assert.equal(r.suma, 1.024);
  assert.equal(textoPorcentaje(r.aporte!.pct!), "12.8 %");
  assert.deepEqual(r.nombres, ["COL-101", "COL-102"]);
  assert.equal(r.mas, 1);
  assert.equal(resumenDeSeleccion([e("g3", null)], 8).aporte, null);
});
