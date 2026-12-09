import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { memoriaLectura } from "../lecturas/presupuesto";
import type { Caller } from "../propiedades/service";
import {
  type DatoElemento,
  type ElementoModeloGuardado,
  franjasDePisos,
  type ModeloDisciplina,
  planGuardado,
  pisoDeElemento,
  pisosDesactualizados,
  resumenDatosModelo,
  sugerirDisciplina,
  tipoDelObjeto,
  validarDatosElementos,
  validarDisciplinas,
} from "./datosModelo";
import { actualizarPisosModelo, datosModelo, guardarDatosModelo, guardarDisciplinas } from "./datosModeloServicio";
import type { Caja } from "./elementos";
import type { ReferenciaPiso } from "./pisos";
import { memoryStore } from "./store";

const caja = (min: [number, number, number], max: [number, number, number]): Caja => ({ min, max });

// Tower TR1: slabs (20 × 20 m) at 0 and 3 m; tower TR2: a slab at 0 m, 100 m away.
const REFS = [
  { torre: "TR1", piso: "P01", caja: caja([0, 0, 0], [20, 20, 0.2]) },
  { torre: "TR1", piso: "P02", caja: caja([0, 0, 3], [20, 20, 3.2]) },
  { torre: "TR2", piso: "P01", caja: caja([100, 0, 0], [120, 20, 0.2]) },
];
const PISOS = franjasDePisos(REFS);

const dato = (guid: string, c: Caja | null, extra: Partial<DatoElemento> = {}): DatoElemento => ({ modelId: "m1", guid, modelo: "MAL-ARQ.ifc", clase: "IFCWALL", nombre: "Muro", tipo: "Muro:Bloque 15", caja: c, ...extra });

describe("Datos del modelo: disciplina sugerida por el nombre del archivo", () => {
  it("lee las siglas y las palabras de cada disciplina", () => {
    assert.equal(sugerirDisciplina("MAL-EST-TR1.ifc"), "EST");
    assert.equal(sugerirDisciplina("Estructura Torre 1.ifc"), "EST");
    assert.equal(sugerirDisciplina("MAL_ARQ01.ifc"), "ARQ");
    assert.equal(sugerirDisciplina("Arquitectónico TR2.ifc"), "ARQ");
    assert.equal(sugerirDisciplina("Redes hidrosanitarias.ifc"), "HID");
    assert.equal(sugerirDisciplina("MAL-HID-P1-P5.ifc"), "HID");
    assert.equal(sugerirDisciplina("Instalaciones eléctricas.ifc"), "ELE");
    assert.equal(sugerirDisciplina("TR1-ELE.ifc"), "ELE");
    assert.equal(sugerirDisciplina("TR1-HVAC.ifc"), "MEC");
  });

  it("no sugiere nada si el nombre no dice ninguna o dice dos", () => {
    assert.equal(sugerirDisciplina("Modelo coordinado.ifc"), null);
    assert.equal(sugerirDisciplina("MEP.ifc"), null);
    assert.equal(sugerirDisciplina("MAL-EST-ARQ.ifc"), null);
    // "Estación" is not "EST": only whole codes count.
    assert.equal(sugerirDisciplina("Estacion de bombeo.ifc"), null);
  });
});

describe("Datos del modelo: tipo del elemento", () => {
  it("usa el ObjectType del IFC y, sin él, una propiedad de tipo", () => {
    assert.equal(tipoDelObjeto(" Muro básico:Bloque 15 "), "Muro básico:Bloque 15");
    assert.equal(tipoDelObjeto("", [{ properties: [{ name: "Altura", value: 3 }, { name: "Family and Type", value: "Columna:C40x40" }] }]), "Columna:C40x40");
    assert.equal(tipoDelObjeto(null, [{ properties: [{ name: "Tipo", value: "" }] }]), "");
  });
});

describe("Datos del modelo: piso por la altura del elemento", () => {
  it("cada piso de referencia llega hasta el siguiente de su torre", () => {
    const p1 = PISOS.find((p) => p.torre === "TR1" && p.piso === "P01")!;
    assert.deepEqual([p1.franja.z0, p1.franja.z1], [0, 3]);
    const p2 = PISOS.find((p) => p.torre === "TR1" && p.piso === "P02")!;
    assert.deepEqual([p2.franja.z0, p2.franja.z1], [3, 6.5]);
  });

  it("ubica el elemento en el piso cuya franja tiene su base y su centro", () => {
    assert.deepEqual(pisoDeElemento(caja([5, 5, 0.2], [6, 6, 3]), PISOS), { torre: "TR1", piso: "P01" });
    assert.deepEqual(pisoDeElemento(caja([2, 2, 3.2], [2.4, 2.4, 6]), PISOS), { torre: "TR1", piso: "P02" });
    assert.deepEqual(pisoDeElemento(caja([110, 5, 0.2], [111, 6, 3]), PISOS), { torre: "TR2", piso: "P01" });
  });

  it("queda «Sin piso» fuera de todo contorno, sin caja o sin pisos de referencia", () => {
    assert.equal(pisoDeElemento(caja([50, 5, 0.2], [51, 6, 3]), PISOS), null);
    assert.equal(pisoDeElemento(null, PISOS), null);
    assert.equal(pisoDeElemento(caja([5, 5, 0.2], [6, 6, 3]), []), null);
  });

  it("con referencias angostas de dos torres al mismo nivel no adivina", () => {
    const columnas = franjasDePisos([
      { torre: "TA", piso: "P01", caja: caja([0, 0, 0], [0.4, 0.4, 3]) },
      { torre: "TB", piso: "P01", caja: caja([50, 0, 0], [50.4, 0.4, 3]) },
    ]);
    assert.equal(pisoDeElemento(caja([10, 0, 0.5], [11, 1, 2]), columnas), null);
    // With a single tower it is that tower's floor.
    assert.deepEqual(pisoDeElemento(caja([10, 0, 0.5], [11, 1, 2]), columnas.slice(0, 1)), { torre: "TA", piso: "P01" });
  });
});

describe("Datos del modelo: validar lo que llega del navegador", () => {
  it("acepta una tanda y normaliza la clase", () => {
    const r = validarDatosElementos({ elementos: [{ modelId: "m1", guid: "G1", clase: " IfcWall ", nombre: " Muro ", tipo: "T", modelo: "A.ifc", caja: { min: [0, 0, 0], max: [1, 1, 3] } }, { modelId: "m1", guid: "G2" }] });
    assert.ok(Array.isArray(r));
    assert.deepEqual(r[0], { modelId: "m1", guid: "G1", modelo: "A.ifc", clase: "IFCWALL", nombre: "Muro", tipo: "T", caja: { min: [0, 0, 0], max: [1, 1, 3] } });
    assert.equal(r[1].caja, null);
  });

  it("rechaza tandas vacías o grandes, elementos sin IFCGUID y cajas al revés", () => {
    assert.equal(typeof validarDatosElementos({ elementos: [] }), "string");
    assert.equal(typeof validarDatosElementos({ elementos: Array.from({ length: 501 }, (_, i) => ({ modelId: "m", guid: `G${i}` })) }), "string");
    assert.equal(typeof validarDatosElementos({ elementos: [{ modelId: "m1" }] }), "string");
    assert.equal(typeof validarDatosElementos({ elementos: [{ modelId: "m1", guid: "G", caja: { min: [2, 0, 0], max: [1, 1, 1] } }] }), "string");
  });

  it("las disciplinas solo pueden ser las de la lista, un modelo una vez", () => {
    assert.deepEqual(validarDisciplinas({ cambios: [{ modelId: "m1", nombre: " A.ifc ", disciplina: "EST", version: 2 }] }), [{ modelId: "m1", nombre: "A.ifc", disciplina: "EST", version: 2 }]);
    assert.equal(typeof validarDisciplinas({ cambios: [{ modelId: "m1", disciplina: "XYZ" }] }), "string");
    assert.equal(typeof validarDisciplinas({ cambios: [{ modelId: "m1", disciplina: "EST" }, { modelId: "m1", disciplina: "ARQ" }] }), "string");
  });
});

describe("Datos del modelo: guardar una tanda", () => {
  const base = { projectId: "P1", quien: "Ana", ahora: "2026-12-09T15:00:00.000Z", nuevoId: (() => { let n = 0; return () => `nuevo-${++n}`; })() };
  const previo: ElementoModeloGuardado = { ...dato("G1", caja([5, 5, 0.2], [6, 6, 3])), id: "fila-1", projectId: "P1", torre: "TR1", piso: "P02", leido: "2026-12-01T10:00:00.000Z", leidoPor: "Luis", creado: "2026-12-01T10:00:00.000Z", creadoPor: "Luis" };
  const igual: ElementoModeloGuardado = { ...previo, guid: "G3", id: "fila-3", piso: "P01" };

  it("cuenta nuevos, cambiados (y de piso) e iguales, y conserva la fila de los ya leídos", () => {
    const { filas, resultado } = planGuardado([dato("G1", previo.caja), dato("G2", caja([50, 5, 0.2], [51, 6, 3])), dato("G3", igual.caja)], [previo, igual], PISOS, base);
    assert.deepEqual(resultado, { guardados: 3, nuevos: 1, cambiados: 1, cambiosPiso: 1, iguales: 1, sinPiso: 1 });
    const g1 = filas.find((f) => f.guid === "G1")!;
    assert.deepEqual([g1.id, g1.creadoPor, g1.leidoPor, g1.torre, g1.piso], ["fila-1", "Luis", "Ana", "TR1", "P01"]);
    const g2 = filas.find((f) => f.guid === "G2")!;
    assert.deepEqual([g2.id, g2.torre, g2.piso, g2.creado], ["nuevo-1", "", "", base.ahora]);
  });

  it("un cambio de tipo o de caja también cuenta como cambiado; el mismo elemento dos veces cuenta una", () => {
    const { resultado } = planGuardado([dato("G3", igual.caja, { tipo: "Muro:Bloque 20" }), dato("G3", igual.caja, { tipo: "Muro:Bloque 20" })], [igual], PISOS, base);
    assert.deepEqual(resultado, { guardados: 1, nuevos: 0, cambiados: 1, cambiosPiso: 0, iguales: 0, sinPiso: 0 });
  });

  it("dice qué elementos guardados tienen otro piso según las referencias de hoy", () => {
    assert.deepEqual(pisosDesactualizados([previo, igual, { ...igual, id: "sin-caja", caja: null }], PISOS), [{ id: "fila-1", torre: "TR1", piso: "P01" }]);
  });
});

describe("Datos del modelo: resumen de ⚙", () => {
  it("junta modelos vinculados, leídos y con disciplina, con sus cuentas", () => {
    const filas: ElementoModeloGuardado[] = [
      { ...dato("G1", caja([5, 5, 0.2], [6, 6, 3])), id: "1", projectId: "P1", torre: "TR1", piso: "P01", leido: "2026-12-09T10:00:00.000Z", leidoPor: "Ana", creado: "", creadoPor: "Ana" },
      { ...dato("G2", null), id: "2", projectId: "P1", torre: "", piso: "", leido: "2026-12-09T11:00:00.000Z", leidoPor: "Ana", creado: "", creadoPor: "Ana" },
    ];
    const modelos: ModeloDisciplina[] = [{ id: "x", projectId: "P1", modelId: "m3", nombre: "MAL-ELE.ifc", disciplina: "ELE", activo: true, motivo: "", version: 2, creado: "", creadoPor: "", actualizado: "", actualizadoPor: null }];
    const vinculados = [{ modelId: "m1", guid: "G1" }, { modelId: "m1", guid: "G1" }, { modelId: "m1", guid: "G2" }, { modelId: "m1", guid: "G9" }, { modelId: "m2", guid: "H1" }];
    const r = resumenDatosModelo({ vinculados, filas, modelos, pisos: PISOS });
    assert.equal(r.vinculados.length, 4);
    assert.deepEqual([r.leidos, r.sinPiso, r.faltan, r.desactualizados, r.pisosConReferencia], [2, 1, 2, 0, 3]);
    const m1 = r.modelos.find((m) => m.modelId === "m1")!;
    assert.deepEqual(m1, { modelId: "m1", nombre: "MAL-ARQ.ifc", disciplina: null, sugerida: "ARQ", version: 0, vinculados: 3, leidos: 2, sinPiso: 1, leido: "2026-12-09T11:00:00.000Z" });
    assert.deepEqual(r.modelos.map((m) => m.modelId), ["m1", "m3", "m2"]);
    assert.equal(r.modelos.find((m) => m.modelId === "m3")!.disciplina, "ELE");
  });
});

describe("Datos del modelo: servicio", () => {
  const P = "BUJGfcZ3AEI";
  const ADMIN: Caller = { id: "ana1", name: "Ana Admin", isAdmin: true };
  const LECTOR: Caller = { id: "luis2", name: "Luis Lector", isAdmin: false };
  const ahora = () => new Date("2026-12-09T15:00:00Z");
  const lectura = memoriaLectura({ [P]: { elementos: { muro: [{ ifcGuid: "G1", modelId: "m1", cantidad: 1, memoria: null }, { ifcGuid: "G2", modelId: "m1", cantidad: 1, memoria: null }] } } });

  async function conReferencias() {
    const store = memoryStore();
    for (const [i, r] of REFS.entries()) {
      const ref: ReferenciaPiso = { id: `r${i}`, projectId: P, torre: r.torre, piso: r.piso, refs: [{ modelId: "m1", guid: `L${i}` }], nombre: "Losa", caja: r.caja, activo: true, motivo: "", version: 1, creado: "", creadoPor: "Ana", actualizado: "", actualizadoPor: null };
      await store.guardarReferenciaPiso(ref, null, "");
    }
    return store;
  }

  it("guarda lo leído con su piso, resume y solo deja escribir a los editores", async () => {
    const store = await conReferencias();
    const ctx = { projectId: P, caller: ADMIN, store, deps: { presupuesto: () => lectura }, ahora };
    const antes = await datosModelo(ctx);
    assert.deepEqual([antes.vinculados.length, antes.leidos, antes.faltan, antes.puedeEditar], [2, 0, 2, true]);
    const r = await guardarDatosModelo(ctx, { elementos: [dato("G1", caja([5, 5, 0.2], [6, 6, 3]))] });
    assert.deepEqual(r, { guardados: 1, nuevos: 1, cambiados: 0, cambiosPiso: 0, iguales: 0, sinPiso: 0 });
    const despues = await datosModelo(ctx);
    assert.deepEqual([despues.leidos, despues.faltan, despues.modelos[0].nombre, despues.modelos[0].sugerida], [1, 1, "MAL-ARQ.ifc", "ARQ"]);
    const guardado = (await store.elementosModelo(P))[0];
    assert.deepEqual([guardado.torre, guardado.piso, guardado.leidoPor, guardado.leido], ["TR1", "P01", "Ana Admin", "2026-12-09T15:00:00.000Z"]);

    const lector = { ...ctx, caller: LECTOR };
    assert.equal((await datosModelo(lector)).puedeEditar, false);
    await assert.rejects(guardarDatosModelo(lector, { elementos: [dato("G2", null)] }), /administradores/);
    await assert.rejects(guardarDisciplinas(lector, { cambios: [{ modelId: "m1", disciplina: "ARQ", version: 0 }] }), /administradores/);
  });

  it("actualiza los pisos cuando cambian las referencias", async () => {
    const store = await conReferencias();
    const ctx = { projectId: P, caller: ADMIN, store, deps: { presupuesto: () => lectura }, ahora };
    await guardarDatosModelo(ctx, { elementos: [dato("G1", caja([5, 5, 3.2], [6, 6, 6]))] });
    assert.equal((await store.elementosModelo(P))[0].piso, "P02");
    // The floor P02 is removed: its reference stops being in force.
    const p02 = (await store.listarReferenciasPisos(P)).find((x) => x.piso === "P02")!;
    await store.cambiarReferenciaPiso(P, p02.id, p02.version, { motivo: "Piso quitado" }, "Ana");
    assert.equal((await datosModelo(ctx)).desactualizados, 1);
    assert.deepEqual(await actualizarPisosModelo(ctx), { actualizados: 1 });
    const fila = (await store.elementosModelo(P))[0];
    // Without P02 the element is above P01's band (0 to 3.5 m): «Sin piso».
    assert.deepEqual([fila.torre, fila.piso], ["", ""]);
    assert.equal((await datosModelo(ctx)).desactualizados, 0);
  });

  it("guarda la disciplina, deja la anterior inactiva y rechaza un cambio que no se vio", async () => {
    const store = memoryStore();
    const ctx = { projectId: P, caller: ADMIN, store, deps: { presupuesto: () => lectura }, ahora };
    assert.deepEqual(await guardarDisciplinas(ctx, { cambios: [{ modelId: "m1", nombre: "MAL-ARQ.ifc", disciplina: "ARQ", version: 0 }] }), { guardados: 1 });
    const [m1] = await store.listarModelos(P);
    assert.deepEqual([m1.disciplina, m1.nombre, m1.version], ["ARQ", "MAL-ARQ.ifc", 1]);
    // Someone else's change (version 0 is no longer the one in force).
    await assert.rejects(guardarDisciplinas(ctx, { cambios: [{ modelId: "m1", disciplina: "EST", version: 0 }] }), (e: Error) => e.constructor.name === "ConflictoVersion");
    // The same discipline again changes nothing.
    assert.deepEqual(await guardarDisciplinas(ctx, { cambios: [{ modelId: "m1", disciplina: "ARQ", version: 1 }] }), { guardados: 0 });
    assert.deepEqual(await guardarDisciplinas(ctx, { cambios: [{ modelId: "m1", disciplina: "EST", version: 1 }] }), { guardados: 1 });
    const vigentes = await store.listarModelos(P);
    assert.deepEqual(vigentes.map((m) => [m.disciplina, m.nombre]), [["EST", "MAL-ARQ.ifc"]]);
    assert.equal((await datosModelo(ctx)).modelos.find((m) => m.modelId === "m1")!.disciplina, "EST");
  });
});
