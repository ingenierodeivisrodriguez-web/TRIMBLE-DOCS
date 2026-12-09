import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { memoriaLectura } from "../lecturas/presupuesto";
import type { Caller } from "../propiedades/service";
import { Calendario } from "../presupuesto/calendario";
import type { LineaBaseDatos, TareaBase } from "../presupuesto/types";
import {
  avanzaronEntre,
  calcularCurvaS,
  claveUnidad,
  datosCurvaS,
  type ElementoCurva,
  enCantidad,
  indicadoresCurva,
  type LineaBaseCurva,
  lecturaSpi,
  modelosCurva,
  periodosCurva,
  serieGanada,
  tablasCurvaS,
  unidadesDe,
  unidadVisible,
} from "./curvaS";
import { curvaS } from "./curvaSServicio";
import type { Estado } from "./estados";
import { memoryStore } from "./store";
import type { Captura, ElementoPunto, EstadoValidado } from "./types";

const LV = { horasSemana: [8, 8, 8, 8, 8, 0, 0], jornada: 8, especiales: [] };

const tarea = (id: string, costo: number, es: number, ef: number, inicio: string, fin: string): TareaBase => ({
  id, tipo: "partida", spId: "sp1", nivel: 1, numero: "1", descripcion: id.toUpperCase(), unidad: "M2", ancestros: [], metrado: 1, costo, es, ef, inicio, fin, duracion: (ef - es) / 8,
});

/** Muros (5 days, $ 1.000) and then pañete (5 days, $ 3.000), from Monday 05-10-2026, Monday to Friday. */
const BASE: LineaBaseDatos = {
  calendarioInicio: "2026-10-05",
  calendario: LV,
  inicio: "2026-10-05",
  fin: "2026-10-16",
  total: 5000,
  tareas: [tarea("muro", 1000, 0, 40, "2026-10-05", "2026-10-09"), tarea("panete", 3000, 40, 80, "2026-10-12", "2026-10-16")],
};
const LB: LineaBaseCurva = { nombre: "LB-01", inicio: BASE.inicio, fin: BASE.fin, total: BASE.total, calendarioInicio: BASE.calendarioInicio, calendario: BASE.calendario };

const captura = (id: string, tomadaEn: string, estado: Captura["estado"] = "lista"): Captura => ({ id, puntoId: "p1", tomadaEn, estado, inspectorNombre: "Luis" }) as Captura;
const validado = (guid: string, estado: Estado, capturaId: string | null, validadoEn: string, porcentaje: number | null = null): EstadoValidado =>
  ({ modelId: "m1", guid, estado, porcentaje, capturaId, validadoEn, fuente: capturaId ? "ia_aceptada" : "manual", puntoId: "p1", validadoPorNombre: "Ana", nota: "", resultadoId: null }) as EstadoValidado;
const enPunto = (guid: string, quitadoEn: string | null = null): ElementoPunto => ({ puntoId: "p1", modelId: "m1", guid, clase: "IfcWall", nombre: guid, quitadoEn }) as ElementoPunto;

const C0 = captura("c0", "2026-10-02T09:00:00-05:00");
const C1 = captura("c1", "2026-10-07T10:00:00-05:00");
const ANULADA = captura("c9", "2026-10-08T10:00:00-05:00", "anulada");

function elementos(estadosExtra: EstadoValidado[] = []): ElementoCurva[] {
  return datosCurvaS({
    base: BASE,
    elementosPresupuesto: [
      { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null },
      { itemId: "muro", ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null },
      { itemId: "panete", ifcGuid: "B1", modelId: "m2", cantidad: null, memoria: null },
      { itemId: "otra", ifcGuid: "X1", modelId: "m1", cantidad: 1, memoria: null },
    ],
    capturas: [C0, C1, ANULADA],
    estados: [
      validado("A1", "ejecutado_visualmente", "c1", "2026-10-07T12:00:00-05:00"),
      // Validated later, but from an older photo: it counts from 02-10, before c1.
      validado("A1", "no_iniciado", "c0", "2026-10-10T08:00:00-05:00"),
      validado("A2", "en_ejecucion", null, "2026-10-08T15:00:00-05:00", 20),
      // From a cancelled photo: it does not count.
      validado("B1", "no_iniciado", "c9", "2026-10-08T11:00:00-05:00"),
      ...estadosExtra,
    ],
    elementosPunto: [enPunto("A1"), enPunto("B1", "2026-10-03T00:00:00-05:00")],
  });
}

describe("curva S · datos de cada elemento (servidor)", () => {
  it("cada elemento con costo en la línea base lleva sus aportes y sus estados en el orden en que cuentan", () => {
    const els = elementos();
    assert.deepEqual(
      els.map((e) => [e.guid, e.modelId, e.aportes, e.cambios, e.enPunto]),
      [
        ["A1", "m1", [[750, 0, 40]], [[Date.parse(C0.tomadaEn), "no_iniciado", null], [Date.parse(C1.tomadaEn), "ejecutado_visualmente", null]], true],
        ["A2", "m1", [[250, 0, 40]], [[Date.parse("2026-10-08T15:00:00-05:00"), "en_ejecucion", 20]], false],
        ["B1", "m2", [[3000, 40, 80]], [], false],
      ],
    );
  });
});

describe("curva S · periodos", () => {
  const cal = new Calendario(LV, "2026-10-05");
  it("la quincena va del 1 al 15 y del 16 al fin de mes, con las horas del calendario", () => {
    const q = periodosCurva(cal, "2026-10-05", "2026-11-20", "quincena");
    assert.deepEqual(
      q.map((p) => [p.desde, p.hasta, p.etiqueta, p.h0, p.h1]),
      [
        ["2026-10-01", "2026-10-15", "Oct-2026 (1-15)", 0, 72],
        ["2026-10-16", "2026-10-31", "Oct-2026 (16-31)", 72, 160],
        ["2026-11-01", "2026-11-15", "Nov-2026 (1-15)", 160, 240],
        ["2026-11-16", "2026-11-30", "Nov-2026 (16-30)", 240, 328],
      ],
    );
    assert.equal(periodosCurva(cal, "2026-12-20", "2027-01-05", "quincena").map((p) => p.hasta).join(" "), "2026-12-31 2027-01-15");
  });
  it("la semana y el mes son los de Presupuesto", () => {
    assert.deepEqual(periodosCurva(cal, "2026-10-05", "2026-10-20", "semana").map((p) => [p.desde, p.hasta]), [["2026-10-05", "2026-10-11"], ["2026-10-12", "2026-10-18"], ["2026-10-19", "2026-10-25"]]);
    assert.deepEqual(periodosCurva(cal, "2026-10-05", "2026-11-02", "mes").map((p) => p.etiqueta), ["Oct-2026", "Nov-2026"]);
  });
});

describe("curva S · planeado, ganado y proyección (navegador)", () => {
  it("al corte: planeado de la línea base, ganado por los estados vigentes, SPI, variación en días y terminación proyectada", () => {
    const c = calcularCurvaS(LB, elementos(), { periodicidad: "semana", corte: "2026-10-09", peso: 50 });
    const i = c.indicadores;
    // Muro planned in full by Friday 09-10; A1 executed (750) and A2 at the 20 % typed (50).
    assert.deepEqual([i.bac, i.pv, i.ev, i.pctPlaneado, i.pctGanado, i.spi, i.sv], [4000, 1000, 800, 25, 20, 0.8, -200]);
    // 800 was planned at hour 32 (day 4): one working day behind; pace 32 ÷ 40 → 80 h ÷ 0,8 = hour 100 (Wednesday 21-10).
    assert.deepEqual([i.svDias, i.spiT, i.finEstimado, i.diasFrenteAFin, i.terminada], [-1, 0.8, "2026-10-21", 5, false]);
    // Coverage: A1 is in a point (B1 was removed from its point).
    assert.deepEqual([i.elementos, i.medidos, i.costoMedido, i.ejecutados, i.enPuntos, i.costoEnPuntos], [3, 2, 1000, 1, 1, 750]);
    assert.deepEqual(
      c.puntos.map((p) => [p.fecha, p.tipo, p.pv, p.ev, p.proyeccion, p.avanzaron, p.medidos]),
      [
        ["2026-10-09", "corte", 1000, 800, 800, 2, 2],
        ["2026-10-11", "periodo", 1000, null, 800, null, null],
        ["2026-10-18", "periodo", 4000, null, 2800, null, null],
        ["2026-10-21", "fin_proyectado", 4000, null, 4000, null, null],
        ["2026-10-25", "periodo", 4000, null, 4000, null, null],
      ],
    );
    assert.deepEqual([c.puntos[0].etiqueta, c.puntos[1].etiqueta, c.puntos[1].desde, c.puntos[3].etiqueta], ["Corte 09-10-2026", "Sem 1 (05-10)", "2026-10-05", "Terminación proyectada 21-10-2026"]);
  });

  it("«En ejecución» sin % escrito toma el peso; lo pendiente por revisión cuenta 0 y no se mide; quincenas con puntos hasta el corte", () => {
    const extra = [validado("B1", "en_ejecucion", null, "2026-10-14T10:00:00-05:00"), validado("A2", "pendiente_revision", null, "2026-10-15T09:00:00-05:00")];
    const c = calcularCurvaS(LB, elementos(extra), { periodicidad: "quincena", corte: "2026-10-20", peso: 50 });
    const i = c.indicadores;
    assert.deepEqual([i.pv, i.ev, i.spi, i.medidos, i.svDias, i.finEstimado], [4000, 2250, 0.563, 2, -4.9, "2026-10-27"]);
    assert.deepEqual(
      c.puntos.map((p) => [p.fecha, p.tipo, p.pv, p.ev, p.proyeccion, p.avanzaron, p.medidos]),
      [
        ["2026-10-15", "periodo", 3400, 2250, null, 2, 2],
        ["2026-10-20", "corte", 4000, 2250, 2250, 0, 2],
        ["2026-10-27", "fin_proyectado", 4000, null, 4000, null, null],
        ["2026-10-31", "periodo", 4000, null, 4000, null, null],
      ],
    );
    // With 75 % for «En ejecución», B1 earns more; A2, in review, still counts 0.
    assert.equal(calcularCurvaS(LB, elementos(extra), { periodicidad: "quincena", corte: "2026-10-20", peso: 75 }).indicadores.ev, 3000);
  });

  it("todo ejecutado: terminada al corte, sin proyección; sin estados: ganado 0 y sin ritmo para proyectar", () => {
    const todo = [validado("A2", "ejecutado_visualmente", null, "2026-10-12T10:00:00-05:00"), validado("B1", "ejecutado_visualmente", null, "2026-10-16T10:00:00-05:00")];
    const t = calcularCurvaS(LB, elementos(todo), { periodicidad: "semana", corte: "2026-10-16", peso: 50 });
    assert.deepEqual([t.indicadores.terminada, t.indicadores.finEstimado, t.indicadores.svDias, t.indicadores.spiT, t.indicadores.ejecutados], [true, "2026-10-16", null, null, 3]);
    assert.equal(t.puntos.filter((p) => p.proyeccion !== null).map((p) => p.fecha).join(), "2026-10-16");

    const sin = elementos().map((e) => ({ ...e, cambios: [] }));
    const s = calcularCurvaS(LB, sin, { periodicidad: "mes", corte: "2026-10-09", peso: 50 });
    assert.deepEqual([s.indicadores.ev, s.indicadores.spi, s.indicadores.svDias, s.indicadores.spiT, s.indicadores.finEstimado, s.indicadores.medidos], [0, 0, -5, 0, null, 0]);
    assert.deepEqual(s.puntos.map((p) => [p.fecha, p.ev, p.proyeccion]), [["2026-10-09", 0, 0], ["2026-10-31", null, null]]);
  });

  it("lectura del SPI con medio punto de margen", () => {
    assert.deepEqual([lecturaSpi(0.89, false).texto, lecturaSpi(1, false).texto, lecturaSpi(1.04, false).texto, lecturaSpi(null, false).texto, lecturaSpi(0.5, true).texto], ["Atrasado", "Al día", "Adelantado", "Sin programa a la fecha", "Terminado"]);
  });
});

describe("curva S · Excel", () => {
  it("una hoja con los valores de cada periodo y otra con los indicadores, fechas DD-MM-AAAA", () => {
    const op = { periodicidad: "semana" as const, corte: "2026-10-09", peso: 50 };
    const c = calcularCurvaS(LB, elementos(), op);
    const [hoja, ind] = tablasCurvaS(LB, c, op, "Laboratorio");
    assert.deepEqual([hoja.hoja, ind.hoja], ["Curva S", "Indicadores"]);
    assert.match(hoja.subtitulo!, /Laboratorio · Línea base «LB-01» \(05-10-2026 a 16-10-2026\) · Corte 09-10-2026 · Periodo semanal · «En ejecución» sin % escrito vale 50 %/);
    assert.deepEqual(hoja.filas[0].celdas, ["Corte 09-10-2026", "", "09-10-2026", 1000, 25, 800, 20, 0.8, 800, 2, 2]);
    assert.equal(hoja.filas[0].negrita, true);
    assert.deepEqual(hoja.filas[1].celdas.slice(0, 3), ["Sem 1 (05-10)", "05-10-2026", "11-10-2026"]);
    const valor = (t: string) => ind.filas.find((f) => f.celdas[0] === t)?.celdas[1];
    assert.deepEqual([valor("Terminación proyectada"), valor("Presupuesto total de la línea base"), valor("Presupuesto de los elementos en puntos 360°")], ["21-10-2026", 5000, 750]);
  });
});

describe("curva S · servicio", () => {
  const P = "BUJGfcZ3AEI";
  const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
  const ahora = () => new Date("2026-12-10T03:00:00Z");

  it("cualquier miembro la lee; sin línea base o sin elementos vinculados avisa; hoy es el día en Bogotá", async () => {
    const sinBase = await curvaS({ projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => memoriaLectura() }, ahora });
    assert.deepEqual([sinBase.lineaBase, sinBase.elementos, sinBase.hoy], [null, [], "2026-12-09"]);
    assert.match(sinBase.aviso, /línea base vigente/);
    const sinElementos = await curvaS({ projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => memoriaLectura({ [P]: { lineaBase: { nombre: "LB-01", datos: BASE } } }) }, ahora });
    assert.match(sinElementos.aviso, /Ningún elemento del modelo está vinculado/);
    const caido = await curvaS({ projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => ({ ...memoriaLectura(), lineaBaseVigente: async () => { throw new Error("red"); } }) }, ahora });
    assert.match(caido.aviso, /No se pudo leer el Presupuesto/);
  });

  it("con línea base manda la línea base sin tareas y cada elemento una vez", async () => {
    const lectura = memoriaLectura({ [P]: { lineaBase: { nombre: "LB-01", datos: BASE }, elementos: { muro: [{ ifcGuid: "A1", modelId: "m1", cantidad: 1, memoria: null }], panete: [{ ifcGuid: "A1", modelId: "m1", cantidad: 2, memoria: null }] } } });
    const r = await curvaS({ projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => lectura }, ahora });
    assert.deepEqual(r.lineaBase, LB);
    assert.deepEqual([r.aviso, r.elementos.map((e) => [e.guid, e.aportes])], ["", [["A1", [[1000, 0, 40], [3000, 40, 80]]]]]);
  });
});

describe("curva S · fase 3: datos del modelo y cantidades de cada elemento (servidor)", () => {
  const MODELO = [{ modelId: "m1", guid: "A1", modelo: "EST-Torre1.ifc", clase: "IfcWall", nombre: "Muro bloque 15", tipo: "Muro básico:Bloque 15", torre: "T1", piso: "P02" }];

  it("cada elemento lleva su categoría, tipo, torre y piso; sin leer del modelo toma clase y nombre de su punto 360°", () => {
    const els = datosCurvaS({
      base: BASE,
      elementosPresupuesto: [
        { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null },
        { itemId: "muro", ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null },
        { itemId: "panete", ifcGuid: "B1", modelId: "m2", cantidad: null, memoria: null },
      ],
      capturas: [],
      estados: [],
      elementosPunto: [enPunto("B1")],
      datosModelo: MODELO,
    });
    assert.deepEqual(
      els.map((e) => [e.guid, e.nombre, e.categoria, e.tipo, e.leido, e.torre, e.piso]),
      [
        ["A1", "Muro bloque 15", "muro", "Muro básico:Bloque 15", true, "T1", "P02"],
        ["A2", "", "", "", false, "", ""],
        ["B1", "B1", "muro", "", false, "", ""],
      ],
    );
  });

  it("la cantidad del elemento en su partida se reparte entre sus aportes como su costo, con la unidad de la medición", () => {
    const base: LineaBaseDatos = {
      ...BASE,
      tareas: [
        { ...tarea("t1", 400, 0, 40, "2026-10-05", "2026-10-09"), asignaciones: [{ partida: "muro", pct: 40, costo: 400 }] },
        { ...tarea("t2", 600, 40, 80, "2026-10-12", "2026-10-16"), asignaciones: [{ partida: "muro", pct: 60, costo: 600 }] },
        tarea("panete", 3000, 40, 80, "2026-10-12", "2026-10-16"),
      ],
    };
    const els = datosCurvaS({
      base,
      elementosPresupuesto: [
        { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null },
        { itemId: "panete", ifcGuid: "A1", modelId: "m1", cantidad: 12, memoria: null },
        { itemId: "panete", ifcGuid: "B1", modelId: "m1", cantidad: null, memoria: null },
      ],
      capturas: [],
      estados: [],
      elementosPunto: [],
      mediciones: [
        { itemId: "muro", unidad: "M3" },
        { itemId: "panete", unidad: "m2 " },
      ],
    });
    // Pañete is split by quantity among the elements that have one: A1 takes all of it, B1 has none (no quantity, no share).
    assert.deepEqual(els.map((e) => [e.guid, e.aportes]), [["A1", [[400, 0, 40, 1.2, "m³"], [600, 40, 80, 1.8, "m³"], [3000, 40, 80, 12, "m²"]]]]);
    assert.deepEqual([claveUnidad("M³"), claveUnidad(" m 3."), unidadVisible("M2"), unidadVisible("Und")], ["m3", "m3", "m²", "Und"]);
  });

  it("la disciplina de cada modelo: la guardada en ⚙, si no la que sugiere el nombre del archivo, si no ninguna", () => {
    const modelos = modelosCurva(["m2", "m1", "m3", "m1"], [{ modelId: "m1", nombre: "Modelo.ifc", disciplina: "HID" }], new Map([["m2", "ARQ_Torre1.ifc"], ["m3", "Coordinacion.ifc"]]));
    assert.deepEqual(modelos, [
      { modelId: "m1", nombre: "Modelo.ifc", disciplina: "HID", sugerida: false },
      { modelId: "m2", nombre: "ARQ_Torre1.ifc", disciplina: "ARQ", sugerida: true },
      { modelId: "m3", nombre: "Coordinacion.ifc", disciplina: null, sugerida: false },
    ]);
  });
});

describe("curva S · fase 3: grupos, avances y cantidades (navegador)", () => {
  it("la franja de un grupo suma lo ganado por sus elementos en cada fecha; sus indicadores son los de la curva con solo ellos", () => {
    const els = elementos();
    assert.deepEqual(serieGanada(els, ["2026-10-06", "2026-10-07", "2026-10-09"], 50), [0, 750, 800]);
    assert.deepEqual(serieGanada(els.filter((e) => e.guid === "A2"), ["2026-10-07", "2026-10-09"], 50), [0, 50]);
    const soloA = indicadoresCurva(LB, els.filter((e) => e.guid !== "B1"), { corte: "2026-10-09", peso: 50 });
    assert.deepEqual([soloA.bac, soloA.pv, soloA.ev, soloA.spi, soloA.ejecutados, soloA.elementos], [1000, 1000, 800, 0.8, 1, 2]);
  });

  it("clic en un punto: los elementos que avanzaron entre la fecha anterior y la suya, con cuánto ganaron", () => {
    const els = elementos();
    assert.deepEqual(avanzaronEntre(els, "2026-10-06", "2026-10-09", 50), [
      { modelId: "m1", guid: "A1", antes: 0, despues: 100, ganado: 750 },
      { modelId: "m1", guid: "A2", antes: null, despues: 20, ganado: 50 },
    ]);
    assert.deepEqual(avanzaronEntre(els, "2026-10-07", "2026-10-09", 50).map((a) => a.guid), ["A2"]);
    assert.deepEqual(avanzaronEntre(els, null, "2026-10-03", 50), []);
  });

  it("en cantidad: las unidades de lo marcado (la de más costo primero) y la curva sumando m³ en vez de pesos", () => {
    const els = datosCurvaS({
      base: BASE,
      elementosPresupuesto: [
        { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null },
        { itemId: "muro", ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null },
        { itemId: "panete", ifcGuid: "A1", modelId: "m1", cantidad: 10, memoria: null },
        { itemId: "panete", ifcGuid: "B1", modelId: "m2", cantidad: 30, memoria: null },
      ],
      capturas: [C1],
      estados: [validado("A1", "ejecutado_visualmente", "c1", "2026-10-07T12:00:00-05:00")],
      elementosPunto: [],
      mediciones: [
        { itemId: "muro", unidad: "m3" },
        { itemId: "panete", unidad: "M2" },
      ],
    });
    assert.deepEqual(unidadesDe(els), [
      { unidad: "m²", costo: 3000, cantidad: 40, elementos: 2 },
      { unidad: "m³", costo: 1000, cantidad: 4, elementos: 2 },
    ]);
    const m3 = enCantidad(els, "M3");
    assert.deepEqual(m3.map((e) => [e.guid, e.aportes]), [["A1", [[3, 0, 40]]], ["A2", [[1, 0, 40]]]]);
    const i = indicadoresCurva(LB, m3, { corte: "2026-10-09", peso: 50 });
    // 4 m³ planned by the 9th; A1's 3 m³ executed.
    assert.deepEqual([i.bac, i.pv, i.ev, i.spi], [4, 4, 3, 0.75]);
  });

  it("Excel: lo marcado en el subtítulo, la hoja por grupo y, en cantidad, los encabezados con la unidad", () => {
    const op = { periodicidad: "semana" as const, corte: "2026-10-09", peso: 50 };
    const els = elementos();
    const c = calcularCurvaS(LB, els, op);
    const filas = [
      { etiqueta: "Estructura (EST)", indicadores: indicadoresCurva(LB, els.slice(0, 2), op) },
      { etiqueta: "Arquitectura (ARQ)", indicadores: indicadoresCurva(LB, els.slice(2), op) },
    ];
    const hojas = tablasCurvaS(LB, c, op, "Laboratorio", { marcado: "Torre 1", grupos: { titulo: "Por disciplina", filas } });
    assert.deepEqual(hojas.map((h) => h.hoja), ["Curva S", "Indicadores", "Por grupo"]);
    assert.match(hojas[0].subtitulo!, / · Medido: Torre 1$/);
    assert.deepEqual([hojas[2].titulo, hojas[2].columnas[0].header], ["Por disciplina al 09-10-2026", "Disciplina"]);
    assert.deepEqual(hojas[2].filas[0].celdas, ["Estructura (EST)", 1000, 1000, 800, 100, 80, 0.8, 1, 2]);
    const enM3 = tablasCurvaS(LB, c, op, "Laboratorio", { unidad: "m³" });
    assert.equal(enM3.length, 2);
    assert.deepEqual(enM3[0].columnas.slice(3, 6).map((x) => x.header), ["Cantidad planeada acumulada (m³)", "% planeado", "Cantidad ejecutada acumulada (m³)"]);
    assert.match(enM3[0].subtitulo!, /En cantidad \(m³\)$/);
  });
});

describe("curva S · fase 3: servicio", () => {
  const P = "BUJGfcZ3AEI";
  const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
  const ahora = () => new Date("2026-12-10T03:00:00Z");

  it("manda los modelos con su disciplina, los nombres de las torres y las cantidades con la unidad de cada partida", async () => {
    const lectura = memoriaLectura({
      [P]: {
        lineaBase: { nombre: "LB-01", datos: BASE },
        elementos: { muro: [{ ifcGuid: "A1", modelId: "m1", cantidad: 1.5, memoria: null }] },
        mediciones: [{ itemId: "muro", campo: "Volume", campoLabel: "Volumen", unidad: "m3" }],
      },
    });
    const store = memoryStore();
    await store.guardarElementosModelo([
      { id: "e1", projectId: P, modelId: "m1", guid: "A1", modelo: "ESTRUCTURA T1.ifc", clase: "IfcColumn", nombre: "Columna 40x40", tipo: "Columna concreto 40x40", caja: null, torre: "T1", piso: "P01", leido: "2026-12-09T10:00:00Z", leidoPor: "ana", creado: "2026-12-09T10:00:00Z", creadoPor: "ana" },
    ]);
    const r = await curvaS({ projectId: P, caller: MARTA, store, deps: { presupuesto: () => lectura }, ahora });
    assert.deepEqual(r.modelos, [{ modelId: "m1", nombre: "ESTRUCTURA T1.ifc", disciplina: "EST", sugerida: true }]);
    assert.deepEqual(r.torres, []);
    assert.deepEqual(r.elementos.map((e) => [e.aportes, e.categoria, e.tipo, e.torre, e.piso]), [[[[1000, 0, 40, 1.5, "m³"]], "columna", "Columna concreto 40x40", "T1", "P01"]]);
  });
});
