import { test } from "node:test";
import assert from "node:assert/strict";
import { metradosDelModelo } from "../lecturas/metrado";
import { documentoVacio } from "./doc";
import { formulaLinea, metradoConsolidado, metradosConsolidados, nombreLinea, parcialLinea, sumaLineas } from "./metradoManual";
import type { ItemPartida, LineaMetrado, PresupuestoDoc } from "./types";
import { validarDocumento } from "./validate";

const linea = (id: string, medidas: Partial<LineaMetrado>): LineaMetrado => ({
  id,
  descripcion: "Losa de escalera",
  ubicacion: "",
  veces: null,
  largo: null,
  ancho: null,
  alto: null,
  cantidad: null,
  ...medidas,
});

// The owner's example: a stair slab the model doesn't have, and a deduction for an opening.
const ESCALERA = linea("l1", { veces: 2, largo: 4, ancho: 3, alto: 0.15, ubicacion: "Eje 3-4" });
const VANO = linea("l2", { descripcion: "Vano de ducto", veces: -1, cantidad: 0.36 });

function doc(partidas: Partial<ItemPartida>[]): PresupuestoDoc {
  const d = documentoVacio();
  d.subpresupuestos[0].items = partidas.map((p, k) => ({
    id: `p${k + 1}`, tipo: "partida", nivel: 0, codigo: "", descripcion: "SUMINISTRO DE CONCRETO", unidad: "M3", omniclass: "", rendimiento: 6, jornada: 8,
    componentes: [], metrado: 0, origenId: null, ...p,
  })) as ItemPartida[];
  return d;
}

test("una línea por medidas: N.º de veces × largo × ancho × alto", () => {
  assert.equal(parcialLinea(ESCALERA), 3.6);
  assert.equal(formulaLinea(ESCALERA), "2 × 4.00 × 3.00 × 0.15");
  assert.equal(nombreLinea(ESCALERA), "«Losa de escalera» (Eje 3-4)");
});

test("las medidas vacías no multiplican y sin N.º de veces cuenta una vez", () => {
  const l = linea("l", { largo: 12.5, alto: 0.2 });
  assert.equal(parcialLinea(l), 2.5);
  assert.equal(formulaLinea(l), "12.50 × 0.20");
  assert.equal(parcialLinea(linea("l", { veces: 0.5, largo: 2.345, ancho: 1 })), 1.1725);
});

test("una cantidad escrita directamente se multiplica por las veces; el descuento va con veces negativas", () => {
  assert.equal(parcialLinea(VANO), -0.36);
  assert.equal(formulaLinea(VANO), "-1 × 0.36");
  assert.equal(parcialLinea(linea("l", { cantidad: 120 })), 120);
  assert.equal(formulaLinea(linea("l", { cantidad: 120 })), "120.00");
  assert.equal(parcialLinea(linea("l", {})), 0, "sin medidas ni cantidad no suma");
  assert.equal(sumaLineas([ESCALERA, VANO]), 3.24);
  assert.equal(sumaLineas([]), null);
  assert.equal(sumaLineas(undefined), null);
});

test("el metrado consolidado: lo del modelo más las líneas manuales", () => {
  const modelo = { valor: 27.552, elementos: 16, campoLabel: "Volumen (m³)" };
  assert.deepEqual(metradoConsolidado({ lineasMetrado: [ESCALERA, VANO] }, modelo), {
    valor: 30.792,
    elementos: 16,
    campoLabel: "Volumen (m³)",
    manual: 3.24,
    lineas: 2,
  });
  // The owner's example: 27.55 from the model + 120.00 typed as a line = 147.55
  assert.equal(metradoConsolidado({ lineasMetrado: [linea("l", { cantidad: 120 })] }, { ...modelo, valor: 27.55 })!.valor, 147.55);
});

test("sin líneas el metrado es el del modelo, como antes; en metrado escrito las líneas no cuentan", () => {
  const modelo = { valor: 7.74, elementos: 16, campoLabel: "Volumen" };
  assert.equal(metradoConsolidado({}, modelo), modelo);
  assert.equal(metradoConsolidado({ lineasMetrado: [] }, null), null);
  assert.equal(metradoConsolidado({ modo: "manual", lineasMetrado: [ESCALERA] }, modelo), null, "lo escrito a mano manda");
  assert.equal(metradoConsolidado({ modo: "3d", lineasMetrado: [ESCALERA] }, modelo)!.valor, 11.34);
});

test("una partida con líneas y sin elementos medidos toma solo sus líneas", () => {
  assert.deepEqual(metradoConsolidado({ lineasMetrado: [ESCALERA] }, null), { valor: 3.6, elementos: 0, campoLabel: "", manual: 3.6, lineas: 1 });
});

test("todas las partidas del presupuesto: modelo, modelo y líneas, escrita a mano", () => {
  const d = doc([{}, { lineasMetrado: [ESCALERA] }, { modo: "manual", lineasMetrado: [VANO] }, { lineasMetrado: [VANO] }]);
  const modelo = new Map([
    ["p1", { valor: 5, elementos: 4, campoLabel: "Volumen" }],
    ["p2", { valor: 2.4, elementos: 3, campoLabel: "Volumen" }],
    ["p3", { valor: 1, elementos: 1, campoLabel: "Volumen" }],
  ]);
  const m = metradosConsolidados(d, modelo);
  assert.deepEqual([...m.keys()], ["p1", "p2", "p4"]);
  assert.equal(m.get("p1"), modelo.get("p1"));
  assert.equal(m.get("p2")!.valor, 6);
  assert.equal(m.get("p4")!.valor, -0.36);
  assert.equal(metradosConsolidados(null, modelo).size, 0);
});

test("Compras y Control de Obra leen el metrado con las líneas manuales", () => {
  const d = doc([{ lineasMetrado: [ESCALERA] }, { modo: "manual", metrado: 9, lineasMetrado: [ESCALERA] }]);
  const mediciones = [
    { itemId: "p1", campo: "Q · Volumen", campoLabel: "Volumen" },
    { itemId: "p2", campo: "Q · Volumen", campoLabel: "Volumen" },
  ] as never;
  const resumen = [
    { itemId: "p1", elementos: 4, suma: 2.4 },
    { itemId: "p2", elementos: 2, suma: 1.2 },
  ] as never;
  const m = metradosDelModelo(d, mediciones, resumen);
  assert.equal(m.get("p1")!.valor, 6);
  assert.equal(m.has("p2"), false, "la escrita a mano usa su metrado escrito");
});

test("el servidor guarda las líneas con sus medidas y quita los datos que no son de la línea", () => {
  const d = doc([{ lineasMetrado: [{ ...ESCALERA, descripcion: "  Losa de escalera  ", extra: "x" } as never, VANO] }]);
  const v = validarDocumento(JSON.parse(JSON.stringify(d)));
  const p = v.subpresupuestos[0].items[0] as ItemPartida;
  assert.deepEqual(p.lineasMetrado, [{ ...ESCALERA }, VANO]);
  const sin = validarDocumento(JSON.parse(JSON.stringify(doc([{ lineasMetrado: [] }]))));
  assert.equal("lineasMetrado" in sin.subpresupuestos[0].items[0], false, "una lista vacía no se guarda");
});

test("el servidor no guarda una línea sin medidas ni cantidad, ni una medida negativa", () => {
  const guardar = (l: Partial<LineaMetrado>) => () => validarDocumento(JSON.parse(JSON.stringify(doc([{ lineasMetrado: [linea("l", l)] }]))));
  assert.throws(guardar({}), /escriba sus medidas o su cantidad/);
  assert.throws(guardar({ largo: -2 }), /largo debe ser mayor o igual a 0/);
  assert.throws(guardar({ cantidad: 2, descripcion: " " }), /descripción es obligatori/);
  assert.doesNotThrow(guardar({ veces: -1, cantidad: 2 }), "un descuento sí se guarda");
  assert.throws(
    () => validarDocumento(JSON.parse(JSON.stringify(doc([{ lineasMetrado: [ESCALERA, ESCALERA] }])))),
    /línea repetida/
  );
});
