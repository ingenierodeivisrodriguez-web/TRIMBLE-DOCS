import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { memoriaLectura } from "../lecturas/presupuesto";
import type { Caller } from "../propiedades/service";
import type { LineaBaseDatos, TareaBase } from "../presupuesto/types";
import type { Estado } from "./estados";
import { aportesPorElemento, avanceDeFotos, type DatosSeguimiento, diaDe, estadoAlDia, pctDeEstado, Seguimiento, semaforoDe, semaforoProgramacion, tablasSeguimiento } from "./seguimiento";
import { memoriaInspeccion360 } from "../lecturas/inspeccion360";
import { avanceDeFotos as servicioAvanceFotos, semaforoProgramacion as servicioSemaforo } from "../presupuesto/servicioAvance";
import { memoryStore as presupuestoMemoria } from "../presupuesto/store";
import { seguimiento } from "./service";
import { memoryStore } from "./store";
import type { Captura, ElementoPunto, EstadoValidado, Punto } from "./types";

const LV = { horasSemana: [8, 8, 8, 8, 8, 0, 0], jornada: 8, especiales: [] };

const tarea = (id: string, costo: number, es: number, ef: number, inicio: string, fin: string, extra: Partial<TareaBase> = {}): TareaBase => ({
  id, tipo: "partida", spId: "sp1", nivel: 1, numero: "1", descripcion: id.toUpperCase(), unidad: "M2", ancestros: [], metrado: 1, costo, es, ef, inicio, fin, duracion: (ef - es) / 8, ...extra,
});

/** Muros (5 days, $ 1.000) and then pañete (5 days, $ 3.000), from Monday 05-10-2026, Monday to Friday. */
const BASE: LineaBaseDatos = {
  calendarioInicio: "2026-10-05",
  calendario: LV,
  inicio: "2026-10-05",
  fin: "2026-10-16",
  total: 4000,
  tareas: [tarea("muro", 1000, 0, 40, "2026-10-05", "2026-10-09"), tarea("panete", 3000, 40, 80, "2026-10-12", "2026-10-16")],
} as LineaBaseDatos;

const punto = { id: "p1", codigo: "MAL-T1-P2-A201-C01", torre: "T1", piso: "P2", unidad: "A201", espacio: "Sala", estado: "activo" } as Punto;
const captura = (id: string, tomadaEn: string): Captura => ({ id, puntoId: "p1", tomadaEn, estado: "lista", inspectorNombre: "Luis" }) as Captura;
const elemento = (guid: string, nombre: string): ElementoPunto => ({ puntoId: "p1", modelId: "m1", guid, clase: "IfcWall", nombre, quitadoEn: null }) as ElementoPunto;
const validado = (guid: string, estado: Estado, capturaId: string | null, validadoEn: string): EstadoValidado =>
  ({ modelId: "m1", guid, estado, capturaId, validadoEn, fuente: capturaId ? "ia_aceptada" : "manual", puntoId: "p1", validadoPorNombre: "Ana", nota: "", resultadoId: null }) as EstadoValidado;

const C0 = captura("c0", "2026-10-02T09:00:00-05:00");
const C1 = captura("c1", "2026-10-07T10:00:00-05:00");
const C2 = captura("c2", "2026-10-20T10:00:00-05:00");

function datos(extra: Partial<DatosSeguimiento> = {}): DatosSeguimiento {
  return {
    puntos: [punto],
    capturas: [C0, C1, C2],
    elementos: [elemento("A1", "Muro 1"), elemento("A2", "Muro 2"), elemento("B1", "Pañete sala"), elemento("X1", "Puerta")],
    estados: [
      validado("A1", "ejecutado_visualmente", "c1", "2026-10-07T12:00:00-05:00"),
      validado("A2", "en_ejecucion", "c0", "2026-10-02T12:00:00-05:00"),
      validado("X1", "no_iniciado", null, "2026-10-07T20:00:00-05:00"),
      // Validated later from a later photo: it must not change what photo c1 says.
      validado("A1", "no_iniciado", "c2", "2026-10-20T12:00:00-05:00"),
    ],
    base: BASE,
    elementosPresupuesto: [
      { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null },
      { itemId: "muro", ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null },
      { itemId: "panete", ifcGuid: "B1", modelId: "m1", cantidad: null, memoria: null },
    ],
    pesoEnEjecucion: 50,
    ...extra,
  };
}

describe("reglas del semáforo y de los estados", () => {
  it("ejecutado visualmente vale 100 %, en ejecución el peso elegido, no iniciado 0 % y el resto no se mide", () => {
    assert.deepEqual(
      (["ejecutado_visualmente", "en_ejecucion", "no_iniciado", "pendiente_revision", "posible_nc", "no_verificable", null] as const).map((e) => pctDeEstado(e, 50)),
      [100, 50, 0, null, null, null, null],
    );
  });

  it("en ejecución con % escrito vale ese %; sin % vale el peso elegido (bloque 14)", () => {
    assert.equal(pctDeEstado("en_ejecucion", 50, 80), 80);
    assert.equal(pctDeEstado("en_ejecucion", 25, null), 25);
    assert.equal(pctDeEstado("ejecutado_visualmente", 50, null), 100);
    assert.equal(pctDeEstado("no_iniciado", 50, 0), 0);
  });

  it("pendiente por iniciar, atrasado, al día, adelantado, terminado y sin medir", () => {
    assert.deepEqual(
      [semaforoDe(0, 0), semaforoDe(60, 50), semaforoDe(60, 60.3), semaforoDe(0, 25), semaforoDe(40, 100), semaforoDe(40, null)],
      ["pendiente_por_iniciar", "atrasado", "al_dia", "adelantado", "terminado", "sin_medir"],
    );
  });

  it("la fecha de la foto se toma en hora de Bogotá", () => {
    assert.equal(diaDe("2026-10-08T03:00:00Z"), "2026-10-07");
  });
});

describe("costo planeado de cada elemento", () => {
  it("reparte el costo de la partida entre sus elementos por cantidad, o por conteo si no hay cantidades", () => {
    const a = aportesPorElemento(BASE, datos().elementosPresupuesto);
    assert.deepEqual([a.get("A1")![0].costo, a.get("A2")![0].costo, a.get("B1")![0].costo, a.has("X1")], [750, 250, 3000, false]);
  });

  it("con tareas de la EDT, cada tarea reparte su parte de la partida solo entre los elementos de su lugar", () => {
    const base = {
      ...BASE,
      tareas: [
        tarea("t-p1", 400, 0, 40, "2026-10-05", "2026-10-09", { asignaciones: [{ partida: "muro", pct: 40, costo: 400 }], ubicacion: [{ columna: "zona", valor: "PISO 1" }] }),
        tarea("t-p2", 600, 40, 80, "2026-10-12", "2026-10-16", { asignaciones: [{ partida: "muro", pct: 60, costo: 600 }], ubicacion: [{ columna: "zona", valor: "PISO 2" }] }),
      ],
    } as LineaBaseDatos;
    const a = aportesPorElemento(base, [
      { itemId: "muro", ifcGuid: "A1", modelId: "m1", cantidad: null, memoria: { zona: "Piso 1" } },
      { itemId: "muro", ifcGuid: "A2", modelId: "m1", cantidad: null, memoria: { zona: "Piso 2" } },
      { itemId: "muro", ifcGuid: "A3", modelId: "m1", cantidad: null, memoria: { zona: "Piso 2" } },
    ]);
    assert.deepEqual([a.get("A1")!.map((x) => x.costo), a.get("A2")!.map((x) => x.costo), a.get("A3")![0].inicio], [[400], [300], "2026-10-12"]);
  });
});

describe("cuadro de seguimiento por foto", () => {
  it("una fila por foto lista, la más reciente primero, con el número de elementos del punto", () => {
    const filas = new Seguimiento(datos({ capturas: [C0, C1, C2, { ...captura("c3", "2026-10-21T10:00:00-05:00"), estado: "anulada" }] })).filas();
    assert.deepEqual(filas.map((f) => [f.capturaId, f.elementos]), [["c2", 4], ["c1", 4], ["c0", 4]]);
  });

  it("al miércoles 07-10-2026: valor planeado, % de ejecución, valor ganado y semáforo de la foto", () => {
    const f = new Seguimiento(datos()).fila(C1);
    assert.deepEqual(
      { bac: f.bac, pv: f.pv, ev: f.ev, pctPlaneado: f.pctPlaneado, pctReal: f.pctReal, spi: f.spi, semaforo: f.semaforo, medidos: f.medidos, conPrograma: f.conPrograma },
      { bac: 4000, pv: 600, ev: 875, pctPlaneado: 15, pctReal: 21.88, spi: 1.458, semaforo: "adelantado", medidos: 3, conPrograma: 3 },
    );
  });

  it("cada elemento con su partida, fechas, estado vigente a la fecha de la foto y su semáforo", () => {
    const d = new Seguimiento(datos()).detalle(C1);
    assert.deepEqual(
      d.map((x) => [x.guid, x.partidas, x.pv, x.estado, x.fuenteEstado, x.pctReal, x.ev, x.semaforo]),
      [
        ["A1", "MURO", 450, "ejecutado_visualmente", "esta_foto", 100, 750, "terminado"],
        ["A2", "MURO", 150, "en_ejecucion", "anterior", 50, 125, "atrasado"],
        ["B1", "PANETE", 0, null, null, null, 0, "sin_medir"],
        ["X1", "", 0, "no_iniciado", "manual", 0, 0, "sin_programa"],
      ],
    );
  });

  it("una foto antes del inicio no ve estados validados después, y lo que ya empezó va adelantado", () => {
    const d = new Seguimiento(datos()).detalle(C0);
    assert.deepEqual(d.map((x) => [x.guid, x.estado, x.semaforo]).slice(0, 2), [["A1", null, "sin_medir"], ["A2", "en_ejecucion", "adelantado"]]);
  });

  it("el peso de «En ejecución» cambia el valor ganado", () => {
    assert.equal(new Seguimiento(datos({ pesoEnEjecucion: 75 })).fila(C1).ev, 937.5);
  });

  it("sin línea base: elementos y estados, sin pesos", () => {
    const f = new Seguimiento(datos({ base: null })).fila(C1);
    assert.deepEqual([f.elementos, f.medidos, f.bac, f.pctReal, f.semaforo], [4, 3, 0, null, "sin_programa"]);
  });
});

describe("colores en el modelo y Excel", () => {
  it("en el modelo, cada elemento con el semáforo de la última foto de su punto", () => {
    const m = new Seguimiento(datos()).modelo();
    // The latest photo is c2 (20-10-2026): A1 was validated «no iniciado» there and muros should be done.
    assert.deepEqual(m.map((x) => [x.guid, x.semaforo]), [["A1", "atrasado"], ["A2", "atrasado"], ["B1", "sin_medir"], ["X1", "sin_programa"]]);
  });

  it("el Excel lleva una hoja de fotos y otra de elementos, con fechas DD-MM-AAAA y sin pesos donde no hay programa", () => {
    const s = new Seguimiento(datos());
    const fila = s.fila(C1);
    const [fotos, elementos] = tablasSeguimiento({ lineaBase: { nombre: "LB", inicio: "2026-10-05", fin: "2026-10-16" }, pesoEnEjecucion: 50 }, [fila], { c1: s.detalle(C1) }, "Torre Malibú");
    assert.equal(fotos.subtitulo, "Torre Malibú · Línea base «LB» (05-10-2026 a 16-10-2026) · «En ejecución» vale 50 %");
    assert.deepEqual(fotos.filas[0].celdas.slice(0, 2), ["07-10-2026 10:00", "MAL-T1-P2-A201-C01"]);
    assert.deepEqual(fotos.filas[0].celdas.slice(10), [4000, 600, 15, 21.88, 875, 1.458, "Adelantado"]);
    assert.equal(elementos.filas.length, 4);
    assert.deepEqual(elementos.filas[0].celdas.slice(6, 10), ["05-10-2026", "09-10-2026", "Ejecutado visualmente", "Esta foto"]);
    assert.deepEqual(elementos.filas[3].celdas.slice(10), [null, null, null, 0, null, "Sin programa"]);
  });
});

describe("servicio del cuadro de seguimiento", () => {
  const P = "BUJGfcZ3AEI";
  const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };

  it("cualquier miembro lo lee; sin línea base avisa, y el peso solo puede ser 25, 50 o 75", async () => {
    const ctx = { projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => memoriaLectura() } };
    const r = await seguimiento(ctx, {});
    assert.deepEqual([r.filas, r.lineaBase, r.pesoEnEjecucion], [[], null, 50]);
    assert.match(r.aviso, /línea base vigente/);
    await assert.rejects(seguimiento(ctx, { peso: "60" }), /25, 50 o 75/);
    await assert.rejects(seguimiento(ctx, { incluir: "otra" }), /Consulta no válida/);
    assert.deepEqual([(await seguimiento(ctx, { incluir: "modelo" })).modelo, (await seguimiento(ctx, { incluir: "todo" })).detalles], [[], {}]);
  });

  it("con la línea base del Presupuesto la nombra; una foto que no existe da 404", async () => {
    const lectura = memoriaLectura({ [P]: { lineaBase: { nombre: "LB aprobada", datos: BASE }, elementos: { muro: [{ ifcGuid: "A1", modelId: "m1", cantidad: 1, memoria: null }] } } });
    const ctx = { projectId: P, caller: MARTA, store: memoryStore(), deps: { presupuesto: () => lectura } };
    const r = await seguimiento(ctx, { peso: "75" });
    assert.deepEqual([r.lineaBase, r.aviso, r.pesoEnEjecucion], [{ nombre: "LB aprobada", inicio: "2026-10-05", fin: "2026-10-16" }, "", 75]);
    await assert.rejects(seguimiento(ctx, { capturaId: "00000000-0000-4000-8000-000000000000" }), /No se encontró esa foto/);
  });
});

describe("avance de las fotos para un corte de Presupuesto (Fase 3)", () => {
  const fechas = new Map([C0, C1, C2].map((c) => [c.id, Date.parse(c.tomadaEn)]));
  const d = datos();

  it("el estado de un elemento al final de un día: el de la última foto tomada hasta ese día", () => {
    const deA1 = d.estados.filter((e) => e.guid === "A1");
    assert.deepEqual([estadoAlDia(deA1, fechas, "2026-10-06"), estadoAlDia(deA1, fechas, "2026-10-07")?.estado, estadoAlDia(deA1, fechas, "2026-10-21")?.estado], [null, "ejecutado_visualmente", "no_iniciado"]);
    // A photo that is not ready (cancelled) does not count.
    assert.equal(estadoAlDia(deA1, new Map([["c2", fechas.get("c2")!]]), "2026-10-10"), null);
  });

  it("el % de cada tarea sale de sus elementos medidos, ponderados por su costo planeado, con la cobertura", () => {
    const al = (dia: string) => avanceDeFotos(BASE, d.elementosPresupuesto, d.estados, fechas, dia, 50);
    assert.deepEqual(al("2026-10-07"), [
      { tareaId: "muro", pct: 87.5, medidos: 2, total: 2, cobertura: 100 },
      { tareaId: "panete", pct: null, medidos: 0, total: 1, cobertura: 0 },
    ]);
    assert.deepEqual(al("2026-10-06")[0], { tareaId: "muro", pct: 50, medidos: 1, total: 2, cobertura: 25 });
    assert.equal(al("2026-10-20")[0].pct, 12.5);
    assert.equal(avanceDeFotos(BASE, d.elementosPresupuesto, d.estados, fechas, "2026-10-07", 75)[0].pct, 93.75);
  });

  it("Presupuesto lo lee sin escribir: sin línea base o sin estados avisa; con ellos da las tareas con %", async () => {
    const P = "BUJGfcZ3AEI";
    const store = presupuestoMemoria();
    const ctx = { projectId: P, caller: { id: "u", name: "Ana", isAdmin: false } as Caller, store, deps: { callerIn: async () => { throw new Error("no"); }, projectName: async () => "", inspeccion360: () => memoriaInspeccion360({ [P]: { validaciones: d.estados, fotos: [C0, C1, C2].map((c) => ({ id: c.id, tomadaEn: c.tomadaEn })) } }) } };
    assert.match((await servicioAvanceFotos(ctx, "2026-10-07", "50")).aviso, /línea base/);
    await store.crearLineaBase(P, { id: "00000000-0000-4000-8000-000000000001", nombre: "LB", inicio: BASE.inicio, fin: BASE.fin, total: 4000, partidas: 2, datos: BASE }, "Ana");
    await store.saveElementos(P, "muro", [{ ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null }, { ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null }], [], "Ana");
    const r = await servicioAvanceFotos(ctx, "2026-10-07", "50");
    assert.deepEqual([r.aviso, r.tareas], ["", [{ tareaId: "muro", pct: 87.5, medidos: 2, total: 2, cobertura: 100 }]]);
    await assert.rejects(servicioAvanceFotos(ctx, "07-10-2026", "50"), /Fecha no válida/);
    const sinEstados = { ...ctx, deps: { ...ctx.deps, inspeccion360: () => memoriaInspeccion360() } };
    assert.match((await servicioAvanceFotos(sinEstados, "2026-10-07", null)).aviso, /Todavía no hay fotos 360° validadas/);
  });

  it("el corte solo cuenta estados de fotos validadas: los puestos a mano sin foto y los de fotos sin validar no entran", async () => {
    const P = "BUJGfcZ3AEI";
    const store = presupuestoMemoria();
    await store.crearLineaBase(P, { id: "00000000-0000-4000-8000-000000000001", nombre: "LB", inicio: BASE.inicio, fin: BASE.fin, total: 4000, partidas: 2, datos: BASE }, "Ana");
    await store.saveElementos(P, "muro", [{ ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null }, { ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null }], [], "Ana");
    const estados = [
      ...d.estados,
      // Set by hand without a photo: Muro 2 "executed" must not count.
      validado("A2", "ejecutado_visualmente", null, "2026-10-07T21:00:00-05:00"),
    ];
    const conFotos = (fotos: Captura[]) => ({
      projectId: P,
      caller: { id: "u", name: "Ana", isAdmin: false } as Caller,
      store,
      deps: { callerIn: async () => { throw new Error("no"); }, projectName: async () => "", inspeccion360: () => memoriaInspeccion360({ [P]: { validaciones: estados, fotos: fotos.map((c) => ({ id: c.id, tomadaEn: c.tomadaEn })) } }) },
    });
    // c0 and c1 validated: Muro 1 executed (c1) and Muro 2 in progress (c0) → (3 × 100 + 1 × 50) / 4.
    assert.deepEqual((await servicioAvanceFotos(conFotos([C0, C1]), "2026-10-07", "50")).tareas, [{ tareaId: "muro", pct: 87.5, medidos: 2, total: 2, cobertura: 100 }]);
    // Photo c1 not validated: only Muro 2 from c0 is measured.
    assert.deepEqual((await servicioAvanceFotos(conFotos([C0]), "2026-10-07", "50")).tareas, [{ tareaId: "muro", pct: 50, medidos: 1, total: 2, cobertura: 25 }]);
    // No validated photo at all.
    assert.match((await servicioAvanceFotos(conFotos([]), "2026-10-07", "50")).aviso, /Todavía no hay fotos 360° validadas/);
  });
});

describe("semáforo de la programación (rediseño, fase 3)", () => {
  // A third activity, windows, with no element of the model linked.
  const BASE3 = { ...BASE, tareas: [...BASE.tareas, tarea("ventana", 500, 40, 56, "2026-10-12", "2026-10-13")] } as LineaBaseDatos;
  const fila = (tareaId: string, pct: number | null) => ({ tareaId, pct, medidos: pct === null ? 0 : 1, total: 1, cobertura: pct === null ? 0 : 100 });

  it("cada actividad compara lo validado con lo planeado por la línea base al final del día", () => {
    // 07-10: muros planned 60 % (3 of 5 days), pañete and ventana not due yet.
    const s = semaforoProgramacion(BASE3, [fila("muro", 87.5), fila("panete", null)], "2026-10-07");
    assert.deepEqual(
      s.map((t) => [t.tareaId, t.pctPlaneado, t.semaforo]),
      [["muro", 60, "en_tiempo"], ["panete", 0, "sin_medir"], ["ventana", 0, "sin_vinculo"]],
    );
  });

  it("verde al 100 %, rojo por debajo de lo planeado, gris si no debía empezar y no empezó", () => {
    const s = semaforoProgramacion(BASE3, [fila("muro", 100), fila("panete", 12.5)], "2026-10-14");
    assert.deepEqual(s.slice(0, 2).map((t) => [t.semaforo, t.pctPlaneado]), [["completa", 100], ["atrasada", 60]]);
    assert.equal(semaforoProgramacion(BASE3, [fila("panete", 0)], "2026-10-07")[1].semaforo, "por_iniciar");
    // Behind: the plan says 60 % on 07-10 and the photos say 50 %.
    assert.equal(semaforoProgramacion(BASE3, [fila("muro", 50)], "2026-10-07")[0].semaforo, "atrasada");
  });

  it("los elementos ligados a la actividad por IFCGUID cuentan: sin partida suya, uno cada uno; con elementos de partida, solo se ven", () => {
    const fechas = new Map([C0, C1, C2].map((c) => [c.id, Date.parse(c.tomadaEn)]));
    const d = datos();
    const propios = [
      // Windows has no element of its partida: Muro 1 (built) and the door (not started), one each.
      { actividadId: "ventana", ifcGuid: "A1", modelId: "m1" },
      { actividadId: "ventana", ifcGuid: "X1", modelId: "m1" },
      // Muros has elements of its partida: the pañete element only shows.
      { actividadId: "muro", ifcGuid: "B1", modelId: "m1" },
    ];
    assert.deepEqual(avanceDeFotos(BASE3, d.elementosPresupuesto, d.estados, fechas, "2026-10-07", 50, propios), [
      { tareaId: "muro", pct: 87.5, medidos: 2, total: 3, cobertura: 100 },
      { tareaId: "panete", pct: null, medidos: 0, total: 1, cobertura: 0 },
      { tareaId: "ventana", pct: 50, medidos: 2, total: 2, cobertura: 100 },
    ]);
  });

  it("el servicio lee los elementos ligados a cada actividad: con ellos ya no sale sin vínculo", async () => {
    const P = "BUJGfcZ3AEI";
    const store = presupuestoMemoria();
    const ctx = {
      projectId: P,
      caller: { id: "u", name: "Ana", isAdmin: false } as Caller,
      store,
      deps: { callerIn: async () => { throw new Error("no"); }, projectName: async () => "", inspeccion360: () => memoriaInspeccion360({ [P]: { validaciones: datos().estados, fotos: [C0, C1].map((c) => ({ id: c.id, tomadaEn: c.tomadaEn })) } }) },
    };
    await store.crearLineaBase(P, { id: "00000000-0000-4000-8000-000000000001", nombre: "LB", inicio: BASE3.inicio, fin: BASE3.fin, total: 4500, partidas: 3, datos: BASE3 }, "Ana");
    await store.saveElementosActividad(P, "ventana", [{ ifcGuid: "A1", modelId: "m1" }], [], "Ana");
    const r = await servicioSemaforo(ctx, "2026-10-07", "50");
    assert.deepEqual(r.tareas.map((t) => [t.tareaId, t.pct, t.semaforo]), [["muro", null, "sin_vinculo"], ["panete", null, "sin_vinculo"], ["ventana", 100, "completa"]]);
  });

  it("el servicio lo entrega aunque no haya estados validados: las actividades sin elementos salen sin vínculo y el aviso dice por qué", async () => {
    const P = "BUJGfcZ3AEI";
    const store = presupuestoMemoria();
    const ctx = (validaciones: EstadoValidado[], fotos: Captura[]) => ({
      projectId: P,
      caller: { id: "u", name: "Ana", isAdmin: false } as Caller,
      store,
      deps: { callerIn: async () => { throw new Error("no"); }, projectName: async () => "", inspeccion360: () => memoriaInspeccion360({ [P]: { validaciones, fotos: fotos.map((c) => ({ id: c.id, tomadaEn: c.tomadaEn })) } }) },
    });
    assert.deepEqual((await servicioSemaforo(ctx([], []), "2026-10-07", "50")).tareas, []);
    await store.crearLineaBase(P, { id: "00000000-0000-4000-8000-000000000001", nombre: "LB", inicio: BASE3.inicio, fin: BASE3.fin, total: 4500, partidas: 3, datos: BASE3 }, "Ana");
    await store.saveElementos(P, "muro", [{ ifcGuid: "A1", modelId: "m1", cantidad: 3, memoria: null }, { ifcGuid: "A2", modelId: "m1", cantidad: 1, memoria: null }], [], "Ana");
    const sinFotos = await servicioSemaforo(ctx(datos().estados, []), "2026-10-07", "50");
    assert.match(sinFotos.aviso, /Todavía no hay fotos 360° validadas/);
    assert.deepEqual(sinFotos.tareas.map((t) => t.semaforo), ["sin_medir", "sin_vinculo", "sin_vinculo"]);
    const r = await servicioSemaforo(ctx(datos().estados, [C0, C1]), "2026-10-07", "50");
    assert.deepEqual([r.aviso, r.tareas.map((t) => [t.tareaId, t.pct, t.semaforo])], ["", [["muro", 87.5, "en_tiempo"], ["panete", null, "sin_vinculo"], ["ventana", null, "sin_vinculo"]]]);
  });
});
