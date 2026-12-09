import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import { enFranja, franjaDelPiso } from "./mapa";
import { cajaConjunta, compararPisos, franjaDeReferencia, modelosDelPiso, ordenNivel, planRenombrarPiso, planRenombrarTorre, porUnidadYEspacio, validarReferencia } from "./pisos";
import { asociarPiso, type Ctx, quitarPiso, referenciasDePisos, renombrarPiso } from "./service";
import type { PuntoVista } from "./types";
import { ConflictoVersion, memoryStore } from "./store";
import type { PlanoPiso, Punto } from "./types";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };

describe("orden de los pisos por nivel", () => {
  it("sótanos primero (el más profundo antes), luego los pisos por número y al final la cubierta", () => {
    const pisos = ["P5", "CUB", "P1", "S0", "P04", "PS1", "P10", "MEZ"];
    assert.deepEqual([...pisos].sort(compararPisos), ["PS1", "S0", "P1", "P04", "P5", "P10", "MEZ", "CUB"]);
    assert.ok(ordenNivel("SS2") < ordenNivel("S1"));
    assert.equal(ordenNivel("N3"), 3);
    // The foundation goes below the deepest basement (curva S fase 3, «Por nivel / piso»).
    assert.deepEqual(["P01", "CIM", "SS3", "CUB", "FUND"].sort(compararPisos), ["CIM", "FUND", "SS3", "P01", "CUB"]);
  });
});

describe("cambiar el nombre de un piso", () => {
  const puntos = [
    { id: "a", version: 1, codigo: "LAB-TR-P1-APTO03-C01", torre: "TR", piso: "P1" },
    { id: "b", version: 2, codigo: "LAB-TR-P1-APTO03-C02", torre: "TR", piso: "P1" },
    { id: "c", version: 1, codigo: "LAB-TR1-P1-APTO03-C01", torre: "TR1", piso: "P1" },
  ];

  it("los puntos del piso cambian torre y piso en su código", () => {
    const r = planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "tr 2", piso: "p1" });
    assert.ok(!("error" in r));
    assert.deepEqual([r.torre, r.piso], ["TR2", "P1"]);
    assert.deepEqual(r.cambios.map((c) => [c.id, c.codigo, c.anterior]), [
      ["a", "LAB-TR2-P1-APTO03-C01", "LAB-TR-P1-APTO03-C01"],
      ["b", "LAB-TR2-P1-APTO03-C02", "LAB-TR-P1-APTO03-C02"],
    ]);
  });

  it("no lo hace si un código nuevo ya existe, ni con un nombre no válido", () => {
    const r = planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "TR1", piso: "P1" });
    assert.ok("error" in r && /LAB-TR1-P1-APTO03-C01/.test(r.error));
    assert.ok("error" in planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "T", piso: "P1" }));
    assert.ok("error" in planRenombrarPiso(puntos, { torre: "TR", piso: "P1" }, { torre: "TR", piso: "P1" }));
  });

  it("cambiar el código de una torre cambia los puntos de todos sus pisos y conserva el piso", () => {
    const todos = [...puntos, { id: "d", version: 4, codigo: "LAB-TR-S1-PAS-C01", torre: "TR", piso: "S1" }];
    const r = planRenombrarTorre(todos, "TR", " tr 3");
    assert.ok(!("error" in r));
    assert.equal(r.torre, "TR3");
    assert.deepEqual(r.cambios.map((c) => [c.id, c.version, c.codigo, c.piso]), [
      ["a", 1, "LAB-TR3-P1-APTO03-C01", "P1"],
      ["b", 2, "LAB-TR3-P1-APTO03-C02", "P1"],
      ["d", 4, "LAB-TR3-S1-PAS-C01", "S1"],
    ]);
  });

  it("no cambia el código de la torre a uno que ya usa otra torre, ni a uno no válido", () => {
    assert.match((planRenombrarTorre(puntos, "TR", "TR1") as { error: string }).error, /La torre TR1 ya existe/);
    assert.match((planRenombrarTorre(puntos, "TR", "T") as { error: string }).error, /La torre lleva de 2 a 6/);
    assert.match((planRenombrarTorre(puntos, "TR", "tr") as { error: string }).error, /ya tiene ese código/);
  });
});

async function preparar() {
  const store = memoryStore();
  const punto = (id: string, codigo: string, torre: string, piso: string, estado: "activo" | "inactivo" = "activo") =>
    store.crearPunto({ id, projectId: P, codigo, torre, piso, estado, version: 1 } as Punto);
  await punto("11111111-1111-4111-8111-111111111111", "LAB-TR-P1-APTO03-C05", "TR", "P1");
  await punto("22222222-2222-4222-8222-222222222222", "LAB-TR1-P1-APTO03-C01", "TR1", "P1");
  await punto("33333333-3333-4333-8333-333333333333", "LAB-TR3-P2-APTO01-C01", "TR3", "P2", "inactivo");
  const plano = (id: string, torre: string, piso: string) =>
    store.crearPlano({ id, projectId: P, torre, piso, origen: "archivo", nombreOriginal: "p.png", ruta: "r", ancho: 10, alto: 10, tamano: 1, calibracion: null, activo: true, motivo: "", version: 1, creado: "", creadoPor: "x", creadoPorNombre: "", actualizado: "", actualizadoPor: null } as PlanoPiso, "");
  await plano("44444444-4444-4444-8444-444444444444", "TR1", "P1");
  await plano("55555555-5555-4555-8555-555555555555", "TR3", "P2");
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, deps: {}, ahora: () => new Date("2026-12-03T15:00:00Z") });
  return { store, ctx };
}

describe("editar y quitar pisos (servicio)", () => {
  it("un editor une TR · P1 a TR1 · P1: el punto cambia de código y guarda el anterior", async () => {
    const { store, ctx } = await preparar();
    await assert.rejects(renombrarPiso(ctx(MARTA), { torre: "TR", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P1" }), /Solo los administradores/);
    const r = await renombrarPiso(ctx(ADMIN), { torre: "TR", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P1" });
    assert.deepEqual(r, { torre: "TR1", piso: "P1", puntos: 1, plano: false });
    const p = await store.obtenerPunto(P, "11111111-1111-4111-8111-111111111111");
    assert.deepEqual([p?.codigo, p?.torre, p?.piso, p?.version], ["LAB-TR1-P1-APTO03-C05", "TR1", "P1", 2]);
  });

  it("el plano se mueve con el piso; si los dos pisos tienen plano no se unen", async () => {
    const { store, ctx } = await preparar();
    const r = await renombrarPiso(ctx(ADMIN), { torre: "TR1", piso: "P1", nuevaTorre: "TR1", nuevoPiso: "P01" });
    assert.equal(r.plano, true);
    assert.equal((await store.planoActivo(P, "TR1", "P01"))?.id, "44444444-4444-4444-8444-444444444444");
    assert.equal(await store.planoActivo(P, "TR1", "P1"), null);
    await assert.rejects(renombrarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", nuevaTorre: "TR1", nuevoPiso: "P01" }), /ya tiene plano/);
  });

  it("solo se quita un piso sin puntos activos; su plano queda en el historial con el motivo", async () => {
    const { store, ctx } = await preparar();
    await assert.rejects(quitarPiso(ctx(ADMIN), { torre: "TR1", piso: "P1", motivo: "error" }), /tiene 1 punto activo/);
    await assert.rejects(quitarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", motivo: "" }), /motivo/);
    assert.deepEqual(await quitarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", motivo: "Piso creado por error" }), { plano: true });
    assert.equal(await store.planoActivo(P, "TR3", "P2"), null);
    const p = await store.obtenerPlano(P, "55555555-5555-4555-8555-555555555555");
    assert.deepEqual([p?.activo, p?.motivo], [false, "Piso quitado: Piso creado por error"]);
  });
});

const caja = (min: [number, number, number], max: [number, number, number]) => ({ min, max });
const LOSA_P4 = caja([0, 0, 9.8], [20, 15, 10]);

describe("elemento de referencia de un piso", () => {
  it("una losa da el nivel, un piso de alto y su contorno con 1 m alrededor; una columna da su alto, sin contorno", () => {
    assert.deepEqual(franjaDeReferencia(LOSA_P4, 3), { z0: 9.8, z1: 12.8, contorno: [-1, -1, 21, 16] });
    assert.deepEqual(franjaDeReferencia(caja([5, 5, 3], [5.4, 5.4, 5.8]), 3), { z0: 3, z1: 5.8, contorno: null });
    assert.deepEqual(cajaConjunta([caja([0, 0, 0], [1, 1, 1]), caja([-2, 3, 0.5], [0.5, 4, 2])]), caja([-2, 0, 0], [1, 4, 2]));
    assert.equal(cajaConjunta([]), null);
  });

  it("«Aislar piso» funciona sin puntos: la franja sale del elemento y llega al piso siguiente", () => {
    const refs = [
      { torre: "TR1", piso: "P04", caja: LOSA_P4 },
      { torre: "TR1", piso: "P05", caja: caja([0, 0, 12.6], [20, 15, 12.8]) },
    ];
    assert.deepEqual(franjaDelPiso("TR1", "P04", [], refs), { z0: 9.8, z1: 12.6, contorno: [-1, -1, 21, 16] });
    // A floor with points ends where the next floor's reference starts.
    const pt = { torre: "TR1", piso: "P03", estado: "activo", z: 8.3, alturaM: 1.5 } as PuntoVista;
    assert.deepEqual(franjaDelPiso("TR1", "P03", [pt], refs), { z0: 6.8, z1: 9.8 });
    // The reference wins over the points' average.
    assert.equal(franjaDelPiso("TR1", "P04", [{ ...pt, piso: "P04", z: 11.9 }], refs)?.z0, 9.8);
  });

  it("con contorno, los elementos de otra torre a la misma altura quedan fuera", () => {
    const f = franjaDelPiso("TR1", "P04", [], [{ torre: "TR1", piso: "P04", caja: LOSA_P4 }])!;
    assert.deepEqual([caja([2, 2, 10], [2.4, 2.4, 12.6]), caja([40, 2, 10], [40.4, 2.4, 12.6]), caja([2, 2, 12.8], [2.4, 2.4, 15])].map((c) => enFranja(c, f)), [true, false, false]);
  });

  it("lo que llega del navegador se revisa", () => {
    const bien = { refs: [{ modelId: "m1", guid: "3x9Hk" }], nombre: " Losa N+9,80 · IfcSlab ", caja: LOSA_P4 };
    assert.deepEqual(validarReferencia(bien), { refs: [{ modelId: "m1", guid: "3x9Hk" }], nombre: "Losa N+9,80 · IfcSlab", caja: LOSA_P4 });
    assert.equal(typeof validarReferencia({ ...bien, refs: [] }), "string");
    assert.equal(typeof validarReferencia({ ...bien, caja: caja([0, 0, 5], [1, 1, 4]) }), "string");
    assert.equal(typeof validarReferencia({ ...bien, refs: [{ modelId: "m1" }] }), "string");
  });
});

describe("elemento de referencia (servicio)", () => {
  const datos = (nombre: string, version: number) => ({ torre: "TR1", piso: "P1", refs: [{ modelId: "m1", guid: "g-" + nombre }], nombre, caja: LOSA_P4, version });

  it("un editor asocia el piso; otro elemento reemplaza al anterior solo si lo vio (versión), y el anterior queda en el historial", async () => {
    const { ctx } = await preparar();
    await assert.rejects(asociarPiso(ctx(MARTA), datos("Losa", 0)), /Solo los administradores/);
    const r = await asociarPiso(ctx(ADMIN), datos("Losa", 0));
    assert.deepEqual([r.torre, r.piso, r.nombre, r.version, r.creadoPor], ["TR1", "P1", "Losa", 1, "Ana Admin"]);
    await assert.rejects(asociarPiso(ctx(ADMIN), datos("Columna", 0)), ConflictoVersion);
    await asociarPiso(ctx(ADMIN), datos("Columna", 1));
    assert.deepEqual((await referenciasDePisos(ctx(MARTA))).map((x) => x.nombre), ["Columna"]);
  });

  it("al editar el piso el elemento se mueve con él; al quitar el piso queda inactivo", async () => {
    const { ctx } = await preparar();
    await asociarPiso(ctx(ADMIN), { ...datos("Losa", 0), torre: "TR3", piso: "P2" });
    await renombrarPiso(ctx(ADMIN), { torre: "TR3", piso: "P2", nuevaTorre: "TR3", nuevoPiso: "P02" });
    assert.deepEqual((await referenciasDePisos(ctx(ADMIN))).map((x) => [x.piso, x.version]), [["P02", 2]]);
    await quitarPiso(ctx(ADMIN), { torre: "TR3", piso: "P02", motivo: "Piso creado por error" });
    assert.deepEqual(await referenciasDePisos(ctx(ADMIN)), []);
  });
});

describe("modelos de un piso (para cargarlos al aislarlo)", () => {
  it("primero los del elemento de referencia, luego los de sus puntos activos, sin repetir", () => {
    const puntos = [
      { torre: "TORRE4", piso: "PISO1", estado: "activo", modelId: "arq" },
      { torre: "TORRE4", piso: "PISO1", estado: "inactivo", modelId: "viejo" },
      { torre: "TORRE4", piso: "PISO2", estado: "activo", modelId: "otro" },
      { torre: "TORRE4", piso: "PISO1", estado: "activo", modelId: "est" },
    ];
    const refs = [{ torre: "TORRE4", piso: "PISO1", refs: [{ modelId: "est", guid: "g1" }] }];
    assert.deepEqual(modelosDelPiso("TORRE4", "PISO1", puntos, refs), ["est", "arq"]);
    assert.deepEqual(modelosDelPiso("TORRE4", "PISO3", puntos, refs), []);
  });
});

describe("puntos de un piso por unidad y espacio", () => {
  const p = (unidad: string, numero: number, espacio: string) => ({ id: `${unidad}-${numero}`, unidad, numero, espacio });

  it("ordena piso › unidad › espacio › punto", () => {
    const g = porUnidadYEspacio([p("APT502", 1, "Sala"), p("APT501", 3, "Cocina"), p("APT501", 1, "Sala"), p("APT501", 2, "Cocina")]);
    assert.deepEqual(
      g.map((u) => [u.unidad, u.espacios.map((e) => [e.espacio, e.puntos.map((x) => x.numero)])]),
      [
        ["APT501", [["Cocina", [2, 3]], ["Sala", [1]]]],
        ["APT502", [["Sala", [1]]]],
      ],
    );
    assert.deepEqual(g[0].puntos.map((x) => x.id), ["APT501-2", "APT501-3", "APT501-1"]);
  });

  it("las unidades van por número (APT2 antes que APT10)", () => {
    assert.deepEqual(porUnidadYEspacio([p("APT10", 1, ""), p("APT2", 1, "")]).map((u) => u.unidad), ["APT2", "APT10"]);
  });

  it("un mismo espacio escrito distinto es uno solo, y «sin espacio» va al final", () => {
    const g = porUnidadYEspacio([p("LC01", 3, "baño"), p("LC01", 1, "Baño "), p("LC01", 2, ""), p("LC01", 4, "Bodega")]);
    assert.deepEqual(g[0].espacios.map((e) => [e.espacio, e.puntos.map((x) => x.numero)]), [["Baño", [1, 3]], ["Bodega", [4]], ["", [2]]]);
  });
});
