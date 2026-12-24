import { test } from "node:test";
import assert from "node:assert/strict";
import {
  capitulos,
  gruposRepetidos,
  igualEnCapitulo,
  InfoCopia,
  mismaPartida,
  planUnion,
  unirEnDocumento,
  unirEnProgramacion,
} from "./unirPartidas";
import type { ElementoVinculado, Item, ItemPartida, PresupuestoDoc, Programacion } from "./types";

const partida = (id: string, descripcion: string, unidad: string, extra: Partial<ItemPartida> = {}): ItemPartida => ({
  id,
  tipo: "partida",
  nivel: 0,
  codigo: "",
  descripcion,
  unidad,
  omniclass: "",
  rendimiento: 1,
  jornada: 8,
  componentes: [{ tipo: "insumo", id: "cemento", cuadrilla: null, cantidad: 7 }],
  metrado: 0,
  origenId: null,
  ...extra,
});
const titulo = (id: string, descripcion: string, nivel: number): Item => ({ id, tipo: "titulo", nivel, descripcion });
const doc = (items: Item[]): PresupuestoDoc => ({ subpresupuestos: [{ id: "sp", nombre: "GENERAL", items, pie: [] }], insumos: {}, subpartidas: {}, gastos: { items: [] } as never });

const GUID = (n: number) => `0${String(n).padStart(21, "A")}`;
const elementos = (itemId: string, desde: number, cantidades: (number | null)[]): ElementoVinculado[] =>
  cantidades.map((cantidad, k) => ({ itemId, ifcGuid: GUID(desde + k), modelId: "m1", cantidad, memoria: null }));

// The owner's budget (23-12-2026): four catalog partidas copied once per family of the model.
const concreto = (id: string) => partida(id, "SUMINISTRO DE CONCRETO", "M3", { codigo: "PT-0040", origenId: "cat-concreto" });
const acero = (id: string) => partida(id, "SUMINISTRO DE ACERO DE REFUERZO 60000 PSI", "KG", { codigo: "PT-0036", origenId: "cat-acero" });
const formaletaCol = (id: string) => partida(id, "FORMALETA PARA COLUMNAS", "M2", { codigo: "PT-0057", origenId: "cat-fcol" });
const formaletaPlaca = (id: string) => partida(id, "FORMALETA PLACAS DE ENTREPISO", "M2", { codigo: "PT-0061", origenId: "cat-fpla" });
const DUENO: Item[] = [
  concreto("c1"), acero("a1"), formaletaCol("f1"),
  concreto("c2"), acero("a2"), formaletaCol("f2"),
  concreto("c3"), acero("a3"), formaletaPlaca("p1"),
  concreto("c4"), acero("a4"), formaletaPlaca("p2"),
];

test("misma partida: misma unidad y mismo origen del catálogo, o mismo código y descripción", () => {
  assert.equal(mismaPartida(concreto("x"), concreto("y")), true);
  assert.equal(mismaPartida({ codigo: "pt-0040", descripcion: "Suministro de concreto ", unidad: "m3" }, concreto("y")), true);
  assert.equal(mismaPartida({ codigo: "", descripcion: "EXCAVACIÓN", unidad: "M3" }, { codigo: "", descripcion: "excavacion", unidad: "m3" }), true);
  // Another unit is never the same partida, even from the same catalog partida.
  assert.equal(mismaPartida({ ...concreto("x"), unidad: "M2" }, concreto("y")), false);
  assert.equal(mismaPartida({ codigo: "PT-1", descripcion: "CONCRETO", unidad: "M3" }, { codigo: "PT-2", descripcion: "CONCRETO", unidad: "M3" }), false);
  // Same catalog partida with its description changed in the budget: still the same one.
  assert.equal(mismaPartida({ ...concreto("x"), descripcion: "CONCRETO 3000 PSI" }, concreto("y")), true);
});

test("capítulo de cada fila: el título más cercano arriba con menor nivel", () => {
  const items: Item[] = [titulo("A", "ESTRUCTURA", 0), titulo("B", "PISO 1", 1), { ...concreto("p1"), nivel: 2 }, { ...concreto("p2"), nivel: 1 }, concreto("p3")];
  assert.deepEqual(capitulos(items), [null, "A", "B", "A", null]);
});

test("partida igual en el capítulo: la del mismo título, no la de un subcapítulo; sin título, la de arriba", () => {
  const items: Item[] = [concreto("raiz"), titulo("A", "ESTRUCTURA", 0), titulo("B", "PISO 1", 1), { ...concreto("piso1"), nivel: 2 }, { ...concreto("estructura"), nivel: 1 }];
  const buscada = { origenId: "cat-concreto", codigo: "PT-0040", descripcion: "SUMINISTRO DE CONCRETO", unidad: "M3" };
  assert.equal(igualEnCapitulo(items, "A", buscada)?.id, "estructura");
  assert.equal(igualEnCapitulo(items, "B", buscada)?.id, "piso1");
  assert.equal(igualEnCapitulo(items, null, buscada)?.id, "raiz");
  // A title that is gone: the new row goes at the top, so it is compared there.
  assert.equal(igualEnCapitulo(items, "no-existe", buscada)?.id, "raiz");
  assert.equal(igualEnCapitulo(items, "A", { ...buscada, unidad: "M2" }), null);
});

test("partidas repetidas del dueño: 12 filas son 4 partidas", () => {
  const g = gruposRepetidos(doc(DUENO));
  assert.deepEqual(
    g.map((x) => x.partidas.map((p) => p.id)),
    [["c1", "c2", "c3", "c4"], ["a1", "a2", "a3", "a4"], ["f1", "f2"], ["p1", "p2"]]
  );
  assert.equal(g[0].capituloId, null);
  assert.equal(g[0].capitulo, "");
});

test("partidas repetidas: en capítulos distintos no se juntan, y se juntan por origen o por texto", () => {
  const items: Item[] = [
    titulo("P1", "PISO 1", 0),
    { ...concreto("x1"), nivel: 1 },
    titulo("P2", "PISO 2", 0),
    { ...concreto("x2"), nivel: 1 },
    // Same origin as y1, and same text as y3 (without origin): the three are one group.
    { ...concreto("y1"), nivel: 1 },
    { ...concreto("y2"), nivel: 1, descripcion: "CONCRETO PLACA" },
    { ...partida("y3", "concreto placa", "m3", { codigo: "pt-0040" }), nivel: 1 },
  ];
  const g = gruposRepetidos(doc(items));
  assert.deepEqual(g.map((x) => x.partidas.map((p) => p.id)), [["x2", "y1", "y2", "y3"]]);
  assert.equal(g[0].capitulo, "PISO 2");
});

const info = (metrado: number, delModelo: boolean, els: ElementoVinculado[], extra: Partial<InfoCopia> = {}): InfoCopia => ({
  metrado,
  delModelo,
  medicion: delModelo ? { campo: "Q · NetVolume", campoLabel: "NetVolume (m³)", formula: null } : null,
  elementos: els,
  enUso: [],
  ...extra,
});

test("unir el concreto del dueño: queda la primera fila con los 92 elementos y 147.552 M3", () => {
  const [grupo] = gruposRepetidos(doc(DUENO));
  const datos = new Map<string, InfoCopia>([
    ["c1", info(6.624, true, elementos("c1", 0, Array(48).fill(0.138)))],
    ["c2", info(17.64, true, elementos("c2", 100, Array(33).fill(17.64 / 33)))],
    ["c3", info(3.288, true, elementos("c3", 200, Array(7).fill(3.288 / 7)))],
    ["c4", info(120, true, elementos("c4", 300, [30, 30, 30, 30]))],
  ]);
  const plan = planUnion(grupo, datos);
  assert.equal(plan.conservar, "c1");
  assert.deepEqual(plan.quitar, ["c2", "c3", "c4"]);
  assert.equal(plan.bloqueo, null);
  assert.deepEqual(plan.variantes, []);
  assert.equal(plan.elementosAMover.length, 44);
  assert.equal(plan.metrado, 147.552);
  assert.equal(plan.delModelo, true);
  assert.equal(plan.metradoEscrito, null);
  assert.ok(Math.abs(plan.pesos.get("c4")! - 120 / 147.552) < 1e-12);
});

test("unir el acero sin medir: sin bloqueo, metrado escrito en 0 y partes por número de elementos", () => {
  const [, grupo] = gruposRepetidos(doc(DUENO));
  const datos = new Map<string, InfoCopia>([
    ["a1", info(0, false, elementos("a1", 0, Array(48).fill(null)))],
    ["a2", info(0, false, elementos("a2", 100, Array(33).fill(null)))],
    ["a3", info(0, false, elementos("a3", 200, Array(7).fill(null)))],
    ["a4", info(0, false, elementos("a4", 300, Array(4).fill(null)))],
  ]);
  const plan = planUnion(grupo, datos);
  assert.equal(plan.bloqueo, null);
  assert.equal(plan.metradoEscrito, 0);
  assert.equal(plan.elementosAMover.length, 44);
  assert.equal(plan.pesos.get("a1"), 48 / 92);
});

test("no se unen copias que miden distinto, ni una escrita a mano con otra del modelo", () => {
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2")] };
  const nombre = (id: string) => (id === "c1" ? "ítem 1" : "ítem 2");
  const distinta = planUnion(
    grupo,
    new Map([
      ["c1", info(5, true, elementos("c1", 0, [5]))],
      ["c2", info(2, true, elementos("c2", 10, [2]), { medicion: { campo: "@count", campoLabel: "Cantidad de elementos", formula: null } })],
    ]),
    {},
    nombre
  );
  assert.match(distinta.bloqueo!, /Miden sus elementos de forma distinta \(ítem 1: NetVolume \(m³\); ítem 2: Cantidad de elementos\)/);
  const mezcla = planUnion(
    grupo,
    new Map([
      ["c1", info(5, true, elementos("c1", 0, [5]))],
      ["c2", info(12, false, [], { medicion: { campo: "Q · NetVolume", campoLabel: "NetVolume (m³)", formula: null } })],
    ]),
    {},
    nombre
  );
  assert.match(mezcla.bloqueo!, /ítem 2 tiene el metrado escrito a mano y ítem 1 lo toma del modelo/);
  // A typed copy in 0 (nothing to add) joins without trouble.
  const vacia = planUnion(
    grupo,
    new Map([
      ["c1", info(5, true, elementos("c1", 0, [5]))],
      ["c2", info(0, false, [], { medicion: { campo: "Q · NetVolume", campoLabel: "NetVolume (m³)", formula: null } })],
    ])
  );
  assert.equal(vacia.bloqueo, null);
  assert.equal(vacia.metrado, 5);
});

test("una copia vacía se une a otra que mide: la fila que queda toma su forma de medir", () => {
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2")] };
  const plan = planUnion(
    grupo,
    new Map([
      ["c1", info(0, false, [], { medicion: null })],
      ["c2", info(7, true, elementos("c2", 0, [3, 4]))],
    ])
  );
  assert.equal(plan.bloqueo, null);
  assert.equal(plan.conservar, "c1");
  assert.equal(plan.copiarMedicion, "c2");
  assert.equal(plan.metrado, 7);
  assert.equal(plan.elementosAMover.length, 2);
  // The row that stays already measures: nothing to copy.
  assert.equal(planUnion({ ...grupo, partidas: [concreto("c2"), concreto("c1")] }, new Map([["c1", info(0, false, [], { medicion: null })], ["c2", info(7, true, elementos("c2", 0, [3, 4]))]])).copiarMedicion, null);
});

test("no se une una copia con elementos sin medir a otra que sí los mide, ni una con metrado escrito en 0 a una del modelo", () => {
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2")] };
  const nombre = (id: string) => (id === "c1" ? "ítem 1" : "ítem 2");
  const sinMedir = planUnion(grupo, new Map([["c1", info(5, true, elementos("c1", 0, [5]))], ["c2", info(0, false, elementos("c2", 10, [null]), { medicion: null })]]), {}, nombre);
  assert.match(sinMedir.bloqueo!, /ítem 2 tiene elementos del modelo sin medir y ítem 1 los mide con NetVolume/);
  const escritaEnCero = planUnion(grupo, new Map([["c1", info(5, true, elementos("c1", 0, [5]))], ["c2", info(0, false, [], { manual: true })]]), {}, nombre);
  assert.match(escritaEnCero.bloqueo!, /ítem 2 tiene el metrado escrito a mano/);
});

test("una copia que usa otra extensión es la que queda; si son dos, la segunda queda separada", () => {
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2"), concreto("c3")] };
  const plan = planUnion(
    grupo,
    new Map([
      ["c1", info(1, true, elementos("c1", 0, [1]))],
      ["c2", info(2, true, elementos("c2", 10, [2]), { enUso: ["1 línea de requisición en Compras"] })],
      ["c3", info(3, true, elementos("c3", 20, [3]), { enUso: ["mediciones en Control de Obra"] })],
    ])
  );
  assert.equal(plan.conservar, "c2");
  assert.deepEqual(plan.quitar, ["c1"]);
  assert.deepEqual(plan.fuera, [{ id: "c3", motivo: "No se puede quitar: mediciones en Control de Obra." }]);
  assert.equal(plan.metrado, 3);
});

test("un elemento en dos copias con cantidad distinta: queda el de la fila que se conserva y se cuenta", () => {
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2")] };
  const comun = GUID(1);
  const plan = planUnion(
    grupo,
    new Map([
      ["c1", info(2, true, [{ itemId: "c1", ifcGuid: comun, modelId: "m1", cantidad: 2, memoria: null }])],
      ["c2", info(5, true, [{ itemId: "c2", ifcGuid: comun, modelId: "m1", cantidad: 3, memoria: null }, ...elementos("c2", 50, [2])])],
    ])
  );
  assert.equal(plan.distintos, 1);
  assert.deepEqual(plan.elementosAMover.map((e) => e.ifcGuid), [GUID(50)]);
  // The joined quantity counts each element once.
  assert.equal(plan.metrado, 4);
});

test("dejar una copia separada y elegir el análisis de otra", () => {
  const otra = { ...concreto("c3"), rendimiento: 12 };
  const grupo = { spId: "sp", capituloId: null, capitulo: "", partidas: [concreto("c1"), concreto("c2"), otra] };
  const datos = new Map([
    ["c1", info(1, true, elementos("c1", 0, [1]))],
    ["c2", info(2, true, elementos("c2", 10, [2]))],
    ["c3", info(3, true, elementos("c3", 20, [3]))],
  ]);
  const todas = planUnion(grupo, datos, { analisisDe: "c3" });
  assert.deepEqual(todas.variantes, ["c1", "c3"]);
  assert.equal(todas.analisisDe, "c3");
  const sinLaSegunda = planUnion(grupo, datos, { dejarFuera: new Set(["c2"]), analisisDe: "c2" });
  assert.deepEqual(sinLaSegunda.quitar, ["c3"]);
  assert.deepEqual(sinLaSegunda.fuera, [{ id: "c2", motivo: "Usted la dejó separada." }]);
  // An analysis of a copy left out can't be the one that stays.
  assert.equal(sinLaSegunda.analisisDe, "c1");
  // When the row that stays is not the first (Compras uses it), it stands for its analysis and starts chosen.
  const usada = new Map(datos);
  usada.set("c2", { ...usada.get("c2")!, enUso: ["1 línea de requisición en Compras"] });
  const conUso = planUnion(grupo, usada);
  assert.equal(conUso.conservar, "c2");
  assert.deepEqual(conUso.variantes, ["c2", "c3"]);
  assert.equal(conUso.analisisDe, "c2");
  // Choosing a copy with the same analysis as another chooses that analysis.
  assert.equal(planUnion(grupo, usada, { analisisDe: "c1" }).analisisDe, "c2");
  assert.equal(planUnion(grupo, usada, { analisisDe: "c3" }).analisisDe, "c3");
});

test("unir en el presupuesto: se quitan las copias, queda el análisis elegido y el metrado escrito sumado", () => {
  const otra = { ...acero("a2"), rendimiento: 250, componentes: [{ tipo: "insumo" as const, id: "acero", cuadrilla: null, cantidad: 1.05 }] };
  const d = doc([acero("a1"), concreto("c1"), otra, acero("a3")]);
  const r = unirEnDocumento(d, [{ conservar: "a1", quitar: ["a2", "a3"], analisisDe: "a2", metradoEscrito: 4520 }]);
  const items = r.subpresupuestos[0].items as ItemPartida[];
  assert.deepEqual(items.map((x) => x.id), ["a1", "c1"]);
  assert.equal(items[0].rendimiento, 250);
  assert.deepEqual(items[0].componentes, otra.componentes);
  assert.equal(items[0].metrado, 4520);
  assert.equal(r.subpresupuestos[0].items[1], d.subpresupuestos[0].items[1]);
});

const prog = (extra: Partial<Programacion>): Programacion => ({
  inicio: "2026-10-13",
  finObjetivo: null,
  calendario: { horasSemana: [8, 8, 8, 8, 8, 0, 0], jornada: 8, diasEspeciales: [] } as never,
  redondeo: "arriba" as never,
  tareas: {},
  ...extra,
});
const actividad = (id: string, asignaciones: { partida: string; pct: number }[], extra = {}) => ({ id, nodo: "n", nombre: id, asignaciones, predecesoras: [], ...extra }) as never;

test("unir en la programación: el % de cada actividad pasa a su parte de la partida unida, sin pasar del 100 %", () => {
  const pesos = new Map([["c1", 0.25], ["c2", 0.75]]);
  const p = prog({
    actividades: [
      actividad("columnas", [{ partida: "c1", pct: 100 }]),
      actividad("placa", [{ partida: "c2", pct: 100 }, { partida: "otra", pct: 40 }]),
      actividad("mitad", [{ partida: "c1", pct: 50 }, { partida: "c2", pct: 50 }]),
      actividad("sin", [{ partida: "otra", pct: 60 }]),
    ],
  });
  const r = unirEnProgramacion(p, [{ conservar: "c1", quitar: ["c2"], pesos }]);
  const de = (id: string) => (r.prog.actividades ?? []).find((a) => a.id === id)!.asignaciones;
  assert.deepEqual(de("columnas"), [{ partida: "c1", pct: 25 }]);
  assert.deepEqual(de("placa"), [{ partida: "c1", pct: 75 }, { partida: "otra", pct: 40 }]);
  assert.deepEqual(de("mitad"), [{ partida: "c1", pct: 50 }]);
  assert.equal(r.prog.actividades![3], p.actividades![3]);
  assert.equal(r.actividades, 3);
  // With a date, each package that changed says so in its history.
  const conFecha = unirEnProgramacion(p, [{ conservar: "c1", quitar: ["c2"], pesos, nombre: "SUMINISTRO DE CONCRETO" }], "2026-12-23");
  assert.deepEqual(conFecha.prog.actividades![0].historial, [
    { accion: "datos", fecha: "2026-12-23", por: "", texto: "Unión de partidas repetidas: «SUMINISTRO DE CONCRETO» quedó en una sola fila; su % es ahora su parte de esa fila." },
  ]);
  assert.equal(conFecha.prog.actividades![3].historial, undefined);
  // A package with two joined partidas names both, in plural.
  const dos = unirEnProgramacion(
    prog({ actividades: [actividad("columnas", [{ partida: "c1", pct: 100 }, { partida: "f2", pct: 100 }])] }),
    [
      { conservar: "c1", quitar: ["c2"], pesos, nombre: "SUMINISTRO DE CONCRETO" },
      { conservar: "f1", quitar: ["f2"], pesos: new Map([["f1", 0.5], ["f2", 0.5]]), nombre: "FORMALETA PARA COLUMNAS" },
    ],
    "2026-12-23"
  );
  assert.equal(
    dos.prog.actividades![0].historial![0].texto,
    "Unión de partidas repetidas: «SUMINISTRO DE CONCRETO» y «FORMALETA PARA COLUMNAS» quedaron en una sola fila cada una; el % de cada una es ahora su parte de esa fila."
  );
  assert.deepEqual(dos.prog.actividades![0].asignaciones, [{ partida: "c1", pct: 25 }, { partida: "f1", pct: 50 }]);
});

test("unir en la programación: % con decimales se redondean hacia abajo y los retiros y anuladas también pasan", () => {
  const pesos = new Map([["c1", 1 / 3], ["c2", 2 / 3]]);
  const p = prog({
    actividades: [actividad("a", [{ partida: "c1", pct: 100 }], { retiros: [{ partida: "c2", pct: 30, motivo: "x", por: "", fecha: "2026-12-01" }] })],
    anuladas: [{ ...(actividad("b", [{ partida: "c2", pct: 100 }]) as object), anulacion: { motivo: "m", por: "", fecha: "2026-12-01", sucesoras: [] } } as never],
  });
  const r = unirEnProgramacion(p, [{ conservar: "c1", quitar: ["c2"], pesos }]);
  assert.deepEqual(r.prog.actividades![0].asignaciones, [{ partida: "c1", pct: 33.3333 }]);
  assert.deepEqual(r.prog.actividades![0].retiros, [{ partida: "c1", pct: 20, motivo: "x", por: "", fecha: "2026-12-01" }]);
  assert.deepEqual(r.prog.anuladas![0].asignaciones, [{ partida: "c1", pct: 66.6666 }]);
});

test("unir en la programación por partidas: la tarea de la copia pasa a la fila y las predecesoras la siguen", () => {
  const p = prog({
    tareas: {
      c2: { duracion: 4, predecesoras: [{ id: "exc", tipo: "FC", desfase: 0 }] },
      vaciado: { predecesoras: [{ id: "c2", tipo: "FC", desfase: 1 }, { id: "c1", tipo: "FC", desfase: 0 }] },
      c1: undefined as never,
    },
  });
  delete (p.tareas as Record<string, unknown>).c1;
  const r = unirEnProgramacion(p, [{ conservar: "c1", quitar: ["c2"], pesos: new Map([["c1", 0.5], ["c2", 0.5]]) }]);
  assert.deepEqual(r.prog.tareas, {
    c1: { duracion: 4, predecesoras: [{ id: "exc", tipo: "FC", desfase: 0 }] },
    vaciado: { predecesoras: [{ id: "c1", tipo: "FC", desfase: 1 }] },
  });
  assert.equal(r.tareas, 3);
  // Nothing to join: the schedule stays the same object.
  assert.equal(unirEnProgramacion(p, [{ conservar: "x", quitar: [], pesos: new Map() }]).prog, p);
});

test("unir copias con metrado manual: las líneas pasan a la fila que queda y suman a sus elementos", () => {
  const l = (id: string, cantidad: number) => ({ id, descripcion: "Losa de escalera", ubicacion: "", veces: null, largo: null, ancho: null, alto: null, cantidad });
  const d = doc([{ ...concreto("c1"), lineasMetrado: [l("l1", 1.5)] }, acero("a1"), { ...concreto("c2"), lineasMetrado: [l("l1", 2), l("l9", 0.5)] }]);
  const [grupo] = gruposRepetidos(d);
  const datos = new Map<string, InfoCopia>([
    ["c1", info(7.5, true, elementos("c1", 0, [3, 3]), { lineas: 1.5 })],
    ["c2", info(6.5, true, elementos("c2", 100, [4]), { lineas: 2.5 })],
  ]);
  const plan = planUnion(grupo, datos);
  assert.equal(plan.metrado, 14, "10 de los elementos + 4 de las líneas");
  const r = unirEnDocumento(d, [{ conservar: "c1", quitar: ["c2"], analisisDe: "c1", metradoEscrito: null }]);
  const fila = r.subpresupuestos[0].items[0] as ItemPartida;
  assert.deepEqual(fila.lineasMetrado?.map((x) => [x.id, x.cantidad]), [["l1", 1.5], ["l1-2", 2], ["l9", 0.5]]);
});

