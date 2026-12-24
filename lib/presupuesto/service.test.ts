import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Caller, ServiceError } from "../propiedades/service";
import { documentoVacio } from "./doc";
import {
  consultarElementos,
  consultarElementosActividad,
  Ctx,
  eliminarInsumo,
  getCatalogo,
  getDocumento,
  getEstado,
  getResumen,
  guardarDocumento,
  guardarElementos,
  guardarElementosActividad,
  guardarProgramacion,
  guardarInsumos,
  guardarMedicion,
  guardarPartidas,
  pedirActualizacionMemoria,
  tomarVista,
  updateConfig,
  getRendimientosRef,
  guardarRendimientosRef,
  activarFuenteRef,
  revisionModelos,
  marcarModeloRevisado,
  getHistorial,
  usosDePartidas,
} from "./service";
import { programacionVacia } from "./programacion";
import { memoryStore, PresupuestoStore } from "./store";
import { memoriaReferenciasPartida } from "../lecturas/referenciasPartida";
import type { PresupuestoDoc, Programacion } from "./types";

const admin: Caller = { id: "u1", name: "Ana", isAdmin: true };
const editorPorGrupo: Caller = { id: "u2", name: "Luis", isAdmin: false, memberOfGroups: async (ids) => new Set(ids.filter((i) => i === "g-costos")) };
const lector: Caller = { id: "u3", name: "Marta", isAdmin: false, memberOfGroups: async () => new Set() };

const OBRA = "obra1";
const BASE = "baseEmpresa";
const G1 = "3CqVfw$t15ihB2vPgB1wri";
const G2 = "0000000000000000000000";
const UUID1 = "11111111-1111-4111-8111-111111111111";
const UUID2 = "22222222-2222-4222-8222-222222222222";
const PARTIDA = "33333333-3333-4333-8333-333333333333";

/** Who the caller is in each project (absent: not a member). */
function ctx(store: PresupuestoStore, caller: Caller, projectId = OBRA, membership: Record<string, Caller> = {}): Ctx {
  return {
    projectId,
    caller,
    store,
    deps: {
      callerIn: async (id) => {
        if (id === projectId) return caller;
        const c = membership[id];
        if (!c) throw new Error("not a member");
        return c;
      },
      projectName: async (id) => `Proyecto ${id}`,
    },
  };
}

async function rejects(promise: Promise<unknown>, status: number, code?: string) {
  await assert.rejects(promise, (err: unknown) => {
    assert.ok(err instanceof ServiceError, String(err));
    assert.equal(err.status, status, err.message);
    if (code) assert.equal(err.code, code);
    return true;
  });
}

const insumo = (id: string, codigo: string, descripcion: string) => ({ id, codigo, descripcion, unidad: "BOL", precio: 22.2, tipo: "MT", iu: "21", omniclass: "" });

function docConPartida(): PresupuestoDoc {
  const doc = documentoVacio();
  doc.insumos[UUID1] = { codigo: "C1", descripcion: "CEMENTO", unidad: "BOL", precio: 22.2, tipo: "MT", iu: "", omniclass: "" };
  doc.subpresupuestos[0].items = [
    { id: "t1", tipo: "titulo", nivel: 0, descripcion: "CONCRETO" },
    {
      id: "p1",
      tipo: "partida",
      nivel: 1,
      codigo: "",
      descripcion: "CONCRETO EN COLUMNAS",
      unidad: "M3",
      omniclass: "22-03 30 00",
      rendimiento: 20,
      jornada: 8,
      componentes: [{ tipo: "insumo", id: UUID1, cuadrilla: null, cantidad: 9 }],
      metrado: 0,
      origenId: null,
    },
  ];
  return doc;
}

describe("permisos del presupuesto", () => {
  it("administradores y editores (personas o grupos) editan; el resto solo consulta", async () => {
    const store = memoryStore();
    assert.equal((await getEstado(ctx(store, lector))).canEdit, false);
    await updateConfig(ctx(store, admin), { editores: [{ type: "group", id: "g-costos", name: "Costos" }] });
    assert.equal((await getEstado(ctx(store, editorPorGrupo))).canEdit, true);
    assert.equal((await getEstado(ctx(store, lector))).canEdit, false);
    await rejects(updateConfig(ctx(store, editorPorGrupo), { editores: [] }), 403, "not-admin");

    const { version } = await guardarDocumento(ctx(store, editorPorGrupo), { doc: docConPartida(), version: 0 });
    assert.equal(version, 1);
    await rejects(guardarDocumento(ctx(store, lector), { doc: docConPartida(), version: 1 }), 403, "not-editor");
    assert.equal((await getDocumento(ctx(store, lector))).doc.subpresupuestos[0].items.length, 2);
  });

  it("un guardado sobre una versión vieja no pisa el de otra persona", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 1 });
    await rejects(guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 1 }), 409, "version-conflict");
  });

  it("rechaza presupuestos mal formados", async () => {
    const store = memoryStore();
    const roto = docConPartida();
    roto.subpresupuestos[0].items[1].nivel = 3;
    await rejects(guardarDocumento(ctx(store, admin), { doc: roto, version: 0 }), 400);
    const sinPrecio = docConPartida();
    sinPrecio.insumos = {};
    await rejects(guardarDocumento(ctx(store, admin), { doc: sinPrecio, version: 0 }), 400);
  });
});

describe("catálogo en un proyecto base", () => {
  it("la obra usa el catálogo de la base; solo sus administradores o editores lo modifican", async () => {
    const store = memoryStore();
    // The base project's own catalog, edited by its administrator.
    await guardarInsumos(ctx(store, admin, BASE), { insumos: [insumo(UUID1, "C1", "CEMENTO")] });

    // Linking requires being a member of the base.
    await rejects(updateConfig(ctx(store, admin), { baseProjectId: BASE }), 403, "not-base-member");
    // A mere member of the base can't share its prices with another project.
    const lectorEnBase = { ...lector };
    await rejects(updateConfig(ctx(store, admin, OBRA, { [BASE]: lectorEnBase }), { baseProjectId: BASE }), 403, "not-base-editor");
    const estado = await updateConfig(ctx(store, admin, OBRA, { [BASE]: admin }), { baseProjectId: BASE });
    assert.equal(estado.config.baseProjectName, `Proyecto ${BASE}`);
    assert.equal((await getEstado(ctx(store, admin, OBRA, { [BASE]: lectorEnBase }))).canEditBase, false); // admin of the obra, reader in the base

    const catalogo = await getCatalogo(ctx(store, lector));
    assert.deepEqual(catalogo.insumos.map((i) => i.descripcion), ["CEMENTO"]);
    await rejects(guardarInsumos(ctx(store, admin, OBRA, { [BASE]: lectorEnBase }), { insumos: [insumo(UUID2, "A1", "ARENA")] }), 403, "not-base-editor");

    // An administrator of the base can, from the obra.
    await guardarInsumos(ctx(store, lector, OBRA, { [BASE]: admin }), { insumos: [insumo(UUID2, "A1", "ARENA")] });
    assert.equal((await getCatalogo(ctx(store, lector))).insumos.length, 2);
  });

  it("no repite códigos ni borra insumos que usan las partidas", async () => {
    const store = memoryStore();
    await guardarInsumos(ctx(store, admin), { insumos: [insumo(UUID1, "C1", "CEMENTO")] });
    await rejects(guardarInsumos(ctx(store, admin), { insumos: [insumo(UUID2, "c1 ", "OTRO")] }), 409, "duplicate-code");
    await rejects(guardarInsumos(ctx(store, admin), { insumos: [insumo(UUID2, "X", "A"), insumo("44444444-4444-4444-8444-444444444444", "x", "B")] }), 400);
    await guardarPartidas(ctx(store, admin), {
      partidas: [
        {
          id: PARTIDA,
          codigo: "P1",
          descripcion: "CONCRETO",
          unidad: "M3",
          omniclass: "22-03 30 00",
          rendimiento: 20,
          jornada: 8,
          componentes: [{ tipo: "insumo", id: UUID1, cuadrilla: null, cantidad: 9 }],
        },
      ],
    });
    await rejects(eliminarInsumo(ctx(store, admin), UUID1), 409, "in-use");
    await rejects(
      guardarPartidas(ctx(store, admin), {
        partidas: [{ id: PARTIDA, codigo: "P1", descripcion: "X", unidad: "M3", omniclass: "", rendimiento: 1, jornada: 8, componentes: [{ tipo: "subpartida", id: PARTIDA, cuadrilla: null, cantidad: 1 }] }],
      }),
      400
    );
  });
});

describe("elementos del modelo por actividad (IFCGUID)", () => {
  const conActividades = (ids: string[]) => ({
    ...programacionVacia("2026-12-14"),
    edt: [{ id: "n1", padre: null, nombre: "Torre A", responsable: "", ubicacion: [], tipo: "torre" }],
    actividades: ids.map((id) => ({ id, nodo: "n1", nombre: id, asignaciones: [] })),
  });

  it("solo se ligan a actividades guardadas, por quien edita, y se sueltan al quitar la actividad", async () => {
    const store = memoryStore();
    await rejects(guardarElementosActividad(ctx(store, admin), { actividadId: "a1", upsert: [{ ifcGuid: G1, modelId: "m" }] }), 400);
    await guardarProgramacion(ctx(store, admin), { programacion: conActividades(["a1", "a2"]), version: 0 });
    await rejects(guardarElementosActividad(ctx(store, lector), { actividadId: "a1", upsert: [] }), 403);
    await rejects(guardarElementosActividad(ctx(store, admin), { actividadId: "a1", upsert: [{ ifcGuid: "malo", modelId: "m" }] }), 400);

    await guardarElementosActividad(ctx(store, admin), { actividadId: "a1", upsert: [{ ifcGuid: G1, modelId: "m" }, { ifcGuid: G2, modelId: "m" }] });
    // The same element may be in two activities (e.g. formwork and pouring).
    await guardarElementosActividad(ctx(store, admin), { actividadId: "a2", upsert: [{ ifcGuid: G1, modelId: "m" }] });
    assert.deepEqual(
      (await consultarElementosActividad(ctx(store, lector), { ifcGuids: [G1] })).elementos.map((e) => e.actividadId).sort(),
      ["a1", "a2"]
    );
    await guardarElementosActividad(ctx(store, admin), { actividadId: "a1", remove: [G2] });
    assert.deepEqual((await consultarElementosActividad(ctx(store, lector), { actividadIds: ["a1"] })).elementos.map((e) => e.ifcGuid), [G1]);

    await guardarProgramacion(ctx(store, admin), { programacion: conActividades(["a1"]), version: 1 });
    assert.deepEqual((await consultarElementosActividad(ctx(store, lector), { ifcGuids: [G1] })).elementos.map((e) => e.actividadId), ["a1"]);
  });

  it("la medición con fórmula exige una fórmula válida y la guarda; otra medición la borra", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await rejects(guardarMedicion(ctx(store, admin), { itemId: "p1", campo: "@formula", campoLabel: "Fórmula", unidad: "m²" }), 400);
    await rejects(guardarMedicion(ctx(store, admin), { itemId: "p1", campo: "@formula", campoLabel: "Fórmula", unidad: "m²", formula: { expresion: "A - C", variables: { A: "x" } } }), 400);
    await guardarMedicion(ctx(store, admin), { itemId: "p1", campo: "@formula", campoLabel: "Área - 2 × sección", unidad: "m²", formula: { expresion: "A - B * 2", variables: { A: "Cotas · Área", B: "Cotas · Área de sección" } } });
    assert.deepEqual((await getResumen(ctx(store, lector))).mediciones[0].formula, { expresion: "A - B * 2", variables: { A: "Cotas · Área", B: "Cotas · Área de sección" } });
    await guardarMedicion(ctx(store, admin), { itemId: "p1", campo: "Cotas · Área", campoLabel: "Área", unidad: "m²", formula: { expresion: "A", variables: { A: "x" } } });
    assert.equal((await getResumen(ctx(store, lector))).mediciones[0].formula, null);
  });
});

describe("elementos del modelo", () => {
  it("se asocian a partidas guardadas y se limpian cuando la partida se borra", async () => {
    const store = memoryStore();
    await rejects(guardarElementos(ctx(store, admin), { itemId: "p1", upsert: [{ ifcGuid: G1, modelId: "m", cantidad: 2 }] }), 400);
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await rejects(guardarElementos(ctx(store, lector), { itemId: "p1", upsert: [] }), 403);
    await rejects(guardarElementos(ctx(store, admin), { itemId: "t1", upsert: [] }), 400); // a title

    await guardarElementos(ctx(store, admin), {
      itemId: "p1",
      upsert: [
        { ifcGuid: G1, modelId: "m", cantidad: 2.5 },
        { ifcGuid: G2, modelId: "m", cantidad: 1.5 },
      ],
    });
    await guardarMedicion(ctx(store, admin), { itemId: "p1", campo: "Dimensions · Volume", campoLabel: "Volume (m³)", unidad: "m³" });
    let resumen = await getResumen(ctx(store, lector));
    assert.deepEqual(resumen.resumen, [{ itemId: "p1", elementos: 2, suma: 4 }]);
    assert.equal(resumen.mediciones[0].campo, "Dimensions · Volume");

    await guardarElementos(ctx(store, admin), { itemId: "p1", remove: [G2] });
    assert.deepEqual((await consultarElementos(ctx(store, lector), { ifcGuids: [G1, G2] })).elementos.map((e) => e.ifcGuid), [G1]);
    await rejects(guardarElementos(ctx(store, admin), { itemId: "p1", upsert: [{ ifcGuid: "no-es-guid", modelId: "m", cantidad: 1 }] }), 400);

    const sinPartida = docConPartida();
    sinPartida.subpresupuestos[0].items = sinPartida.subpresupuestos[0].items.slice(0, 1);
    sinPartida.insumos = {};
    await guardarDocumento(ctx(store, admin), { doc: sinPartida, version: 1 });
    resumen = await getResumen(ctx(store, lector));
    assert.deepEqual(resumen, { mediciones: [], resumen: [] });
  });
});

describe("actualizar la memoria de todas las partidas", () => {
  it("avisa que no hay elementos asociados y no deja nada pendiente", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await rejects(pedirActualizacionMemoria(ctx(store, admin)), 400);
    assert.equal((await tomarVista(ctx(store, admin))).vista, null);
  });

  it("deja la tarea para el panel del visor y responde con el modelo que tiene más elementos", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await guardarElementos(ctx(store, admin), {
      itemId: "p1",
      upsert: [
        { ifcGuid: G1, modelId: "arq", cantidad: 1 },
        { ifcGuid: G2, modelId: "est", cantidad: 1 },
        { ifcGuid: "1111111111111111111111", modelId: "est", cantidad: 1 },
      ],
    });
    await rejects(pedirActualizacionMemoria(ctx(store, lector)), 403); // only who can edit
    assert.deepEqual(await pedirActualizacionMemoria(ctx(store, admin)), { modelId: "est", modelos: 2, elementos: 3 });
    assert.deepEqual(await store.modelosUsados(OBRA), [
      { modelId: "arq", elementos: 1 },
      { modelId: "est", elementos: 2 },
    ]);
    const vista = (await tomarVista(ctx(store, admin))).vista!;
    assert.equal(vista.tarea, "memoria");
    assert.deepEqual(vista.elementos, []);
    assert.equal((await tomarVista(ctx(store, admin))).vista, null); // taken once
  });
});

describe("rendimientos de referencia (tabla que carga el dueño)", () => {
  it("se guardan por fuente, se actualizan sin repetirse y una fuente se desactiva sin borrarse", async () => {
    const store = memoryStore();
    const fila = (descripcion: string, rendimiento: number) => ({ fuente: "Mi empresa", codigo: "", descripcion, unidad: "M2", rendimiento, jornada: 8, cuadrilla: "" });
    await guardarRendimientosRef(ctx(store, admin), { filas: [fila("Pañete", 15), fila("Estuco", 20)] });
    await guardarRendimientosRef(ctx(store, admin), { filas: [fila("pañete", 16)] });
    let r = await getRendimientosRef(ctx(store, admin));
    assert.deepEqual(
      r.filas.map((x) => [x.descripcion, x.rendimiento, x.activo]),
      [
        ["Estuco", 20, true],
        ["pañete", 16, true],
      ]
    );
    assert.equal(r.puedeEditar, true);
    await activarFuenteRef(ctx(store, admin), { fuente: "Mi empresa", activo: false });
    r = await getRendimientosRef(ctx(store, admin));
    assert.equal(r.filas.length, 2);
    assert.ok(r.filas.every((x) => !x.activo));
  });

  it("solo quien edita los catálogos la cambia, y rechaza filas sin rendimiento o repetidas", async () => {
    const store = memoryStore();
    const f = { fuente: "F", codigo: "", descripcion: "Pañete", unidad: "M2", rendimiento: 15, jornada: 8, cuadrilla: "" };
    await rejects(guardarRendimientosRef(ctx(store, lector), { filas: [f] }), 403);
    assert.equal((await getRendimientosRef(ctx(store, lector))).puedeEditar, false);
    await rejects(guardarRendimientosRef(ctx(store, admin), { filas: [{ ...f, rendimiento: 0 }] }), 400);
    await rejects(guardarRendimientosRef(ctx(store, admin), { filas: [f, { ...f, descripcion: "PAÑETE" }] }), 400);
  });
});

describe("versión nueva del modelo (fase 8)", () => {
  it("devuelve los vínculos del modelo y guarda qué versión se revisó; solo editores la marcan", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await guardarElementos(ctx(store, admin), { itemId: "p1", upsert: [{ ifcGuid: G1, modelId: "m1", cantidad: 2 }, { ifcGuid: G2, modelId: "m2", cantidad: 1 }] });
    let r = await revisionModelos(ctx(store, lector), { modelIds: ["m1"] });
    assert.deepEqual(r.elementos.map((e) => e.ifcGuid), [G1]);
    assert.deepEqual(r.revisiones, []);
    await rejects(marcarModeloRevisado(ctx(store, lector), { modelId: "m1", versionId: "v1" }), 403);
    await marcarModeloRevisado(ctx(store, admin), { modelId: "m1", versionId: "v1", resumen: { faltanPartidas: 0 } });
    r = await revisionModelos(ctx(store, lector), { modelIds: ["m1"] });
    assert.deepEqual(r.revisiones.map((x) => [x.modelId, x.versionId, x.revisadoPor]), [["m1", "v1", "Ana"]]);
    await rejects(revisionModelos(ctx(store, admin), { modelIds: [] }), 400);
  });
});

describe("historial de cambios (rediseño, fase 5)", () => {
  it("cada guardado registra qué cambió en la partida y en sus precios, con el motivo", async () => {
    const store = memoryStore();
    const r0 = await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    assert.equal(r0.historial, true);
    assert.deepEqual((await getHistorial(ctx(store, lector), "p1")).registros, []);
    const doc = docConPartida();
    const p = doc.subpresupuestos[0].items[1] as Extract<PresupuestoDoc["subpresupuestos"][number]["items"][number], { tipo: "partida" }>;
    p.rendimiento = p.rendimiento + 1;
    doc.insumos[UUID1] = { ...doc.insumos[UUID1], precio: 25 };
    await guardarDocumento(ctx(store, admin), { doc, version: r0.version, motivo: "  Cotización nueva de cemento " });
    const { registros } = await getHistorial(ctx(store, lector), "p1");
    assert.deepEqual(registros.map((r) => r.accion).sort(), ["modifico", "precio"]);
    assert.ok(registros.every((r) => r.motivo === "Cotización nueva de cemento" && r.creadoPor === "Ana"));
    assert.match(registros.find((r) => r.accion === "precio")!.detalle[0], /CEMENTO: 22.20 → 25.00/);
  });

  it("vincular y quitar elementos del modelo queda en el historial de la partida", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await guardarElementos(ctx(store, admin), { itemId: "p1", upsert: [{ ifcGuid: G1, modelId: "m1", cantidad: 2 }] });
    await guardarElementos(ctx(store, admin), { itemId: "p1", remove: [G1] });
    const { registros } = await getHistorial(ctx(store, admin), "p1");
    assert.deepEqual(registros.map((r) => r.accion), ["desvinculo", "vinculo"]);
    assert.match(registros[1].descripcion, /CONCRETO EN COLUMNAS/);
  });

  it("quitar elementos que ya no están en el modelo guarda el motivo en el historial", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await guardarElementos(ctx(store, admin), { itemId: "p1", upsert: [{ ifcGuid: G1, modelId: "m1", cantidad: 2 }] });
    await guardarElementos(ctx(store, admin), { itemId: "p1", remove: [G1], motivo: "  Muros cambiados a columnas en la versión nueva " });
    const { registros } = await getHistorial(ctx(store, admin), "p1");
    assert.equal(registros[0].accion, "desvinculo");
    assert.equal(registros[0].motivo, "Muros cambiados a columnas en la versión nueva");
  });

  it("un guardado en conflicto no deja historial", async () => {
    const store = memoryStore();
    await guardarDocumento(ctx(store, admin), { doc: docConPartida(), version: 0 });
    await rejects(guardarDocumento(ctx(store, admin), { doc: documentoVacio(), version: 0 }), 409);
    assert.deepEqual((await getHistorial(ctx(store, admin), "p1")).registros, []);
  });
});

describe("regla del 100 % y partidas quitadas al guardar la programación", () => {
  const conReparto = (pcts: number[], retiros?: { partida: string; pct: number; motivo: string; fecha: string; por: string }[]) => ({
    ...programacionVacia("2026-12-14"),
    edt: [{ id: "n1", padre: null, nombre: "Piso 01", responsable: "", ubicacion: [] }],
    actividades: pcts.map((pct, i) => ({ id: `a${i}`, nodo: "n1", nombre: `Paquete ${i}`, asignaciones: [{ partida: "p1", pct }], ...(i === 0 && retiros ? { retiros } : {}) })),
  });

  it("rechaza subir una partida por encima de 100 % y anota quién quitó una partida", async () => {
    const store = memoryStore();
    await guardarProgramacion(ctx(store, admin), { programacion: conReparto([60, 40]), version: 0 });
    await rejects(guardarProgramacion(ctx(store, admin), { programacion: conReparto([60, 45]), version: 1 }), 400);
    const retiro = { partida: "p9", pct: 20, motivo: "Se pasa al paquete 1.6", fecha: "2026-12-18", por: "Otro nombre" };
    await guardarProgramacion(ctx(store, admin), { programacion: conReparto([60, 40], [retiro]), version: 1 });
    const guardada = (await store.getProgramacion(OBRA))!.data as Programacion;
    assert.equal(guardada.actividades![0].retiros![0].por, admin.name);
    assert.equal(guardada.actividades![0].retiros![0].motivo, "Se pasa al paquete 1.6");
    // Annulling a package: whoever saves it is who annulled it.
    const anulada = { ...guardada.actividades![1], historial: [{ accion: "anulo", fecha: "2026-12-18", por: "X", motivo: "Duplicado" }], anulacion: { motivo: "Duplicado", fecha: "2026-12-18", por: "X", sucesoras: [] } };
    await guardarProgramacion(ctx(store, admin), { programacion: { ...guardada, actividades: [guardada.actividades![0]], anuladas: [anulada] }, version: 2 });
    const final = (await store.getProgramacion(OBRA))!.data as Programacion;
    assert.equal(final.anuladas![0].anulacion.por, admin.name);
    assert.equal(final.anuladas![0].historial![0].por, admin.name);
    await rejects(guardarProgramacion(ctx(store, admin), { programacion: { ...final, anuladas: [{ ...final.anuladas![0], anulacion: { ...final.anuladas![0].anulacion, motivo: " " } }] }, version: 3 }), 400);
  });
});

describe("partidas que usan otras extensiones (Unir partidas repetidas)", () => {
  it("dice cuáles usan Compras o Control de Obra, y sin poder revisarlo no responde «ninguna»", async () => {
    const store = memoryStore();
    const conLectura: Ctx = { ...ctx(store, lector), deps: { ...ctx(store, lector).deps, referenciasPartida: () => memoriaReferenciasPartida({ [OBRA]: { p1: { compras: 1, obra: 0 } } }) } };
    assert.deepEqual(await usosDePartidas(conLectura, { itemIds: ["p1", "p2"] }), { usos: { p1: { compras: 1, obra: 0 } } });
    assert.deepEqual(await usosDePartidas(conLectura, {}), { usos: {} });
    await rejects(usosDePartidas(conLectura, { itemIds: ["no válido"] }), 400);
    await rejects(usosDePartidas(ctx(store, lector), { itemIds: ["p1"] }), 503);
  });
});
