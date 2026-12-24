import { test } from "node:test";
import assert from "node:assert/strict";
import { cambiosDeDatos, datosPorGuardar, estadosDeElementos, modelosDe, planDesvincular, planMedir, planVincular, revisarPartida, sinCantidad } from "./miniVisor";

test("vincular la selección añade solo los elementos nuevos y no vuelve a medir los que ya estaban", () => {
  const plan = planVincular(["A", "B", "B", null, "C"], [{ ifcGuid: "B" }]);
  assert.deepEqual(plan.anadir, ["A", "C"]);
  assert.equal(plan.yaEstaban, 1);
  assert.equal(plan.sinGuid, 1);
});

test("desvincular quita solo los elementos de la partida que no tienen avance", () => {
  const plan = planDesvincular(["A", "B", "X", "A"], [
    { ifcGuid: "A", ejecutado: null },
    { ifcGuid: "B", ejecutado: "2026-12-01" },
  ]);
  assert.deepEqual(plan.quitar, ["A"]);
  assert.equal(plan.conAvance, 1);
  assert.equal(plan.ajenos, 1);
});

test("los modelos a cargar van del más usado al menos usado", () => {
  assert.deepEqual(modelosDe([{ modelId: "m2" }, { modelId: "m1" }, { modelId: "m2" }, { modelId: "" }]), ["m2", "m1"]);
});

test("medir de nuevo: cada elemento encontrado toma su cantidad y los demás conservan la suya", () => {
  const vinc = [
    { itemId: "p", ifcGuid: "A", modelId: "m1", cantidad: null, memoria: { piso: "1" } },
    { itemId: "p", ifcGuid: "B", modelId: "m1", cantidad: null, memoria: null },
    { itemId: "p", ifcGuid: "C", modelId: "m2", cantidad: 3, memoria: null, ejecutado: "2026-12-01" },
  ];
  const plan = planMedir(vinc, new Map([["A", 0.25], ["B", null]]));
  assert.deepEqual(plan.upsert, [
    { ifcGuid: "A", modelId: "m1", cantidad: 0.25, memoria: { piso: "1" } },
    { ifcGuid: "B", modelId: "m1", cantidad: null, memoria: null },
  ]);
  assert.equal(plan.sinDato, 1);
  assert.equal(plan.noEncontrados, 1);
  assert.equal(plan.suma, 0.25);
  assert.equal(sinCantidad(vinc), 2);
});

test("versión nueva: los muros que pasaron a columnas ya no están y la cantidad cambia", () => {
  const vinc = [
    { ifcGuid: "M1", modelId: "f1", cantidad: 1.2, ejecutado: null },
    { ifcGuid: "M2", modelId: "f1", cantidad: 1.5, ejecutado: "2026-12-01" },
    { ifcGuid: "C1", modelId: "f1", cantidad: 0.5, ejecutado: null },
    { ifcGuid: "O1", modelId: "f2", cantidad: 2, ejecutado: null },
  ];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.deepEqual(r.faltan, ["M1"]);
  assert.equal(r.faltanConAvance, 1);
  assert.equal(r.guardada, 5.2);
  assert.equal(r.actual, 4.1); // C1 medida 0.6 + M2 ejecutado conserva 1.5 + O1 (modelo sin cargar) 2
  assert.equal(r.cambia, true);
  assert.deepEqual(r.versionesNuevas, ["Estructura.ifc"]);
});

test("versión nueva sin cambios en la partida: no hay alerta", () => {
  const vinc = [{ ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null }];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.equal(r.cambia, false);
  assert.equal(r.actual, 0.6);
});

test("sin medir (partida sin forma de medir) solo cuentan los elementos que faltan", () => {
  const vinc = [{ ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null }];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), null, []);
  assert.equal(r.actual, null);
  assert.equal(r.cambia, false);
});

test("un elemento ejecutado que ya no está se conserva y no deja la alerta encendida", () => {
  const vinc = [
    { ifcGuid: "M2", modelId: "f1", cantidad: 1.5, ejecutado: "2026-12-01" },
    { ifcGuid: "C1", modelId: "f1", cantidad: 0.6, ejecutado: null },
  ];
  const r = revisarPartida(vinc, new Set(["f1"]), new Set(["C1"]), new Map([["C1", 0.6]]), ["Estructura.ifc"]);
  assert.equal(r.faltanConAvance, 1);
  assert.equal(r.cambia, false);
});

test("mismo IFCGUID pero el muro ahora es columna: se avisa el cambio de tipo", () => {
  const cols = [
    { id: "tipo", label: "Tipo", fuente: "modelo" as const },
    { id: "nivel", label: "Level", fuente: "modelo" as const },
    { id: "zona", label: "Zona", fuente: "propiedad" as const },
  ];
  const vinc = [
    { ifcGuid: "A", memoria: { tipo: "IFCWALL", nivel: "Piso 1", zona: "Z1" } },
    { ifcGuid: "B", memoria: { tipo: "IFCWALL", nivel: "Piso 2", zona: "" } },
    { ifcGuid: "C", memoria: { tipo: "", nivel: "Piso 3", zona: "" } },
    { ifcGuid: "D", memoria: null },
  ];
  const ahora = new Map([
    ["A", { tipo: "IFCCOLUMN", nivel: "Piso 1", zona: "Z9" }],
    ["B", { tipo: "IFCCOLUMN", nivel: "Piso 2", zona: "" }],
    ["C", { tipo: "IFCCOLUMN", nivel: "Piso 3", zona: "" }],
    ["D", { tipo: "IFCCOLUMN", nivel: "Piso 4", zona: "" }],
  ]);
  const cambios = cambiosDeDatos(vinc, ahora, cols);
  assert.deepEqual(cambios, [{ columna: "Tipo", antes: "IFCWALL", ahora: "IFCCOLUMN", elementos: 2 }]);
  const r = revisarPartida(
    [{ ifcGuid: "A", modelId: "f1", cantidad: 0.9, ejecutado: null }],
    new Set(["f1"]), new Set(["A"]), new Map([["A", 0.9]]), [], cambios
  );
  assert.equal(r.difiere, false);
  assert.equal(r.cambia, true);
});

test("datos por guardar: solo los elementos a los que les falta un dato que el modelo sí tiene, sin tocar su cantidad", () => {
  const cols = [
    { id: "bim-nivel", fuente: "modelo" as const },
    { id: "bim-clase", fuente: "modelo" as const },
    { id: "estado", fuente: "propiedad" as const },
  ];
  const vinc: { ifcGuid: string; modelId: string; cantidad: number | null; memoria: Record<string, string> | null }[] = [
    { ifcGuid: "A", modelId: "f1", cantidad: 0.9, memoria: null }, // never read
    { ifcGuid: "B", modelId: "f1", cantidad: 1.2, memoria: { "bim-nivel": "PISO 1", "bim-clase": "IfcColumn" } }, // complete
    { ifcGuid: "C", modelId: "f1", cantidad: null, memoria: { "bim-nivel": "PISO 2", "bim-clase": "" } }, // lacks the class
    { ifcGuid: "D", modelId: "f1", cantidad: 3, memoria: { "bim-nivel": "PISO 9" } }, // differs: not here
    { ifcGuid: "E", modelId: "f1", cantidad: 4, memoria: null }, // not found in the model
  ];
  const ahora = new Map([
    ["A", { "bim-nivel": "PISO 1", "bim-clase": "IfcColumn" }],
    ["B", { "bim-nivel": "PISO 1", "bim-clase": "IfcColumn" }],
    ["C", { "bim-nivel": "PISO 3", "bim-clase": "IfcColumn" }],
    ["D", { "bim-nivel": "PISO 2", "bim-clase": "" }],
  ]);
  const r = datosPorGuardar(vinc, ahora, cols);
  assert.deepEqual(
    r.map((e) => [e.ifcGuid, e.cantidad, e.memoria]),
    [
      ["A", 0.9, { "bim-nivel": "PISO 1", "bim-clase": "IfcColumn" }],
      ["C", null, { "bim-nivel": "PISO 2", "bim-clase": "IfcColumn" }], // the stored level stays
    ]
  );
});

test("medir de nuevo también actualiza los datos de la memoria cuando se leen", () => {
  const vinc = [{ itemId: "p", ifcGuid: "A", modelId: "f1", cantidad: 0.9, memoria: { tipo: "IFCWALL" }, ejecutado: null }];
  const plan = planMedir(vinc, new Map([["A", 0.9]]), new Map([["A", { tipo: "IFCCOLUMN" }]]));
  assert.deepEqual(plan.upsert[0].memoria, { tipo: "IFCCOLUMN" });
});

test("estado de cada elemento en la memoria: no está, cambió su área o su tipo, o está bien", () => {
  const cols = [{ id: "tipo", label: "Tipo", fuente: "modelo" as const }];
  const vinc = [
    { ifcGuid: "A", modelId: "f1", cantidad: 0.9, ejecutado: null, memoria: { tipo: "IFCWALL" } },
    { ifcGuid: "B", modelId: "f1", cantidad: 0.9, ejecutado: null, memoria: { tipo: "IFCWALL" } },
    { ifcGuid: "C", modelId: "f1", cantidad: 0.9, ejecutado: "2026-12-01", memoria: null },
    { ifcGuid: "D", modelId: "f1", cantidad: 0.9, ejecutado: null, memoria: { tipo: "IFCWALL" } },
    { ifcGuid: "E", modelId: "f2", cantidad: 1, ejecutado: null, memoria: null },
  ];
  const estados = estadosDeElementos(
    vinc,
    new Set(["f1"]),
    new Set(["A", "B", "D"]),
    new Map([["A", 1.15], ["B", 0.9], ["D", 0.9]]),
    new Map([["A", { tipo: "IFCWALL" }], ["B", { tipo: "IFCCOLUMN" }], ["D", { tipo: "IFCWALL" }]]),
    cols,
    { etiqueta: "Cotas · Área (m²)", unidad: "m²" }
  );
  assert.deepEqual(estados.get("A"), { estado: "modificado", motivos: ["Propiedad modificada: Área cambió de 0.90 m² a 1.15 m² respecto a lo guardado."] });
  assert.deepEqual(estados.get("B"), { estado: "modificado", motivos: ["Tipo cambió de IFCWALL a IFCCOLUMN."] });
  assert.equal(estados.get("C")?.estado, "falta");
  assert.match(estados.get("C")!.motivos[0], /no encontrado en la versión actual.*se conserva/);
  assert.deepEqual(estados.get("D"), { estado: "ok", motivos: [] });
  assert.equal(estados.has("E"), false); // su modelo no está cargado
});
