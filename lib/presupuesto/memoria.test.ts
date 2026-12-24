import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDataset } from "../graficos/modelData";
import { Caller, ServiceError } from "../propiedades/service";
import { memoryStore as propiedadesStore } from "../propiedades/store";
import { documentoVacio } from "./doc";
import { columnasConDato, columnasMemoria, desgloseMemoria, memoriaDe, memoriaLimpia, memoriaParaGuardar, SIN_DATO_MEMORIA } from "./memoria";
import { consultarElementos, Ctx, getAtributos, getDocumento, getEstado, guardarDocumento, guardarElementos, updateConfig } from "./service";
import { memoryStore } from "./store";
import type { ColumnaMemoria, Memoria } from "./types";

const ventana = (id: number, props: Record<string, string | number>) => ({
  id,
  class: "IfcWindow",
  properties: [{ name: "Ubicación", properties: Object.entries(props).map(([name, value]) => ({ name, value, type: typeof value === "number" ? 7 : 5 })) }],
});

// The columns a project of the owner used (block, set, zone, zone name, space).
const UBICACION: ColumnaMemoria[] = [
  { id: "bloque", label: "Bloque", fuente: "modelo", clave: "Bloque" },
  { id: "conjunto", label: "Conjunto", fuente: "modelo", clave: "Conjunto" },
  { id: "zona", label: "Zona", fuente: "modelo", clave: "Zona" },
  { id: "nombreZona", label: "Nombre de zona", fuente: "modelo", clave: "Nombre de zona" },
  { id: "espacio", label: "Espacio", fuente: "modelo", clave: "Espacio" },
];

describe("memoria de cantidades", () => {
  const ds = buildDataset("m", "Arq", [
    ventana(1, { Bloque: "Etapa 1", Conjunto: "Torre 1", Zona: "Residencial", "Nombre de Zona": "xx01", Espacio: "Alcoba", Otro: "x" }),
    ventana(2, { bloque: "Etapa 1", Espacio: 12 }),
    ventana(3, { Otro: "x" }),
  ]);

  it("lee bloque, conjunto, zona, nombre de zona y espacio de las propiedades del modelo", () => {
    assert.deepEqual(memoriaDe(ds, ds.records[0], UBICACION), { bloque: "Etapa 1", conjunto: "Torre 1", zona: "Residencial", nombreZona: "xx01", espacio: "Alcoba" });
    assert.deepEqual(memoriaDe(ds, ds.records[1], UBICACION), { bloque: "Etapa 1", conjunto: "", zona: "", nombreZona: "", espacio: "12" });
    assert.equal(memoriaDe(ds, ds.records[2], UBICACION), null);
  });

  it("limpia la memoria que llega del navegador: textos sin espacios, sin claves inválidas", () => {
    assert.deepEqual(memoriaLimpia({ bloque: " A ", extra: 1, "mal id!": "x" }), { bloque: "A", extra: "1" });
    assert.equal(memoriaLimpia({}), null);
  });

  it("lee las columnas que elige el usuario: nombre, nivel, propiedad con su set; las de Propiedades e ID no se leen del modelo", () => {
    const ds2 = buildDataset("m", "Arq", [
      {
        id: 1,
        class: "IfcWall",
        product: { name: "Muro M-1" },
        properties: [
          { name: "Ubicación", properties: [{ name: "Nivel", value: "Piso 3", type: 5 }, { name: "Torre", value: "T1", type: 5 }] },
          { name: "Otro", properties: [{ name: "Torre", value: "OTRA", type: 5 }] },
        ],
      },
    ]);
    const cols: ColumnaMemoria[] = [
      { id: "n", label: "Nombre", fuente: "modelo", clave: "Nombre" },
      { id: "l", label: "Nivel", fuente: "modelo", clave: "nivel" },
      { id: "t", label: "Torre", fuente: "modelo", clave: "Otro · Torre" },
      { id: "p", label: "Estado", fuente: "propiedad", clave: "11111111-1111-4111-8111-111111111111" },
      { id: "g", label: "ID", fuente: "ifcguid", clave: "" },
    ];
    assert.deepEqual(memoriaDe(ds2, ds2.records[0], cols), { n: "Muro M-1", l: "Piso 3", t: "OTRA" });
  });

  it("lee solos el nivel, la clase IFC y el material; la unidad estructural, con la propiedad elegida", () => {
    const columna = (id: number, sets: Record<string, Record<string, string>>) => ({
      id,
      class: "IfcColumn",
      properties: Object.entries(sets).map(([name, props]) => ({ name, properties: Object.entries(props).map(([n, value]) => ({ name: n, value, type: 5 })) })),
    });
    const m = buildDataset("m", "Est", [
      columna(1, { Level: { Level: "PISO 1" }, Restricciones: { "Nivel base": "PISO 1" }, "Materiales y acabados": { Material: "Pintura", "Material estructural": "Concreto 3000 PSI" }, Datos: { Torre: "T1" } }),
      columna(2, { Restricciones: { "Nivel base": "PISO 2" }, "Materiales y acabados": { Material: "Concreto 4000 PSI" } }),
      columna(3, { Material: { Name: "Acero A36" } }),
      columna(4, { Otro: { X: "1" } }),
    ]);
    const cols = columnasMemoria([{ id: "bim-unidad", label: "Unidad estructural", fuente: "modelo", clave: "Datos · Torre" }]);
    assert.deepEqual(cols.map((c) => c.id), ["bim-nivel", "bim-unidad", "bim-clase", "bim-material", "bim-codigo", "bim-elemento"]);
    const sinNombre = { "bim-codigo": "", "bim-elemento": "" };
    assert.deepEqual(memoriaDe(m, m.records[0], cols), { "bim-nivel": "PISO 1", "bim-unidad": "T1", "bim-clase": "IfcColumn", "bim-material": "Concreto 3000 PSI", ...sinNombre });
    assert.deepEqual(memoriaDe(m, m.records[1], cols), { "bim-nivel": "PISO 2", "bim-unidad": "", "bim-clase": "IfcColumn", "bim-material": "Concreto 4000 PSI", ...sinNombre });
    assert.deepEqual(memoriaDe(m, m.records[2], cols), { "bim-nivel": "", "bim-unidad": "", "bim-clase": "IfcColumn", "bim-material": "Acero A36", ...sinNombre }, "el material de un set «Material» (IFC)");
    // without a property chosen for the unit, it stays empty (no guess)
    assert.equal(memoriaDe(m, m.records[0], columnasMemoria(null))?.["bim-unidad"], "");
  });

  it("una propiedad elegida para el nivel o el material manda sobre la búsqueda automática; la clase IFC no cambia", () => {
    const cols = columnasMemoria([
      { id: "bim-nivel", label: "Otro título", fuente: "modelo", clave: "Restricciones · Nivel base" },
      { id: "bim-material", label: "Material", fuente: "modelo", clave: "Materiales y acabados · Material" },
      { id: "bim-clase", label: "Clase IFC", fuente: "modelo", clave: "Otra" },
      { id: "c1", label: "Marca", fuente: "modelo", clave: "Marca" },
    ]);
    assert.deepEqual(
      cols.map((c) => [c.id, c.label, c.clave]),
      [
        ["bim-nivel", "Nivel / Piso", "Restricciones · Nivel base"],
        ["bim-unidad", "Unidad estructural", ""],
        ["bim-clase", "Clase IFC", "@class"],
        ["bim-material", "Material", "Materiales y acabados · Material"],
        ["bim-codigo", "Código", "@codigo"],
        ["bim-elemento", "Elemento", "@elemento"],
        ["c1", "Marca", "Marca"],
      ]
    );
    const m = buildDataset("m", "Est", [
      {
        id: 1,
        class: "IfcColumn",
        properties: [
          { name: "Level", properties: [{ name: "Level", value: "NIVEL REF", type: 5 }] },
          { name: "Restricciones", properties: [{ name: "Nivel base", value: "PISO 3", type: 5 }] },
          { name: "Materiales y acabados", properties: [{ name: "Material", value: "Pintura", type: 5 }, { name: "Material estructural", value: "Concreto", type: 5 }] },
        ],
      },
    ]);
    const mem = memoriaDe(m, m.records[0], cols);
    assert.equal(mem?.["bim-nivel"], "PISO 3");
    assert.equal(mem?.["bim-material"], "Pintura");
    // the project's own columns stay after the fixed ones, and with no columns saved there are none of its own
    assert.deepEqual(columnasMemoria([]).map((c) => c.id), ["bim-nivel", "bim-unidad", "bim-clase", "bim-material", "bim-codigo", "bim-elemento"]);
  });

  it("lee solos el código (Marca) y lo que es cada elemento (su tipo en el modelo, o su nombre)", () => {
    const m = buildDataset("m", "Est", [
      {
        id: 1,
        class: "IfcColumn",
        product: { name: "Columna rectangular:40 x 40:1234", objectType: "Columna rectangular:40 x 40" },
        properties: [{ name: "Datos de identidad", properties: [{ name: "Marca de tipo", value: "C1", type: 5 }, { name: "Marca", value: "COL-101", type: 5 }] }],
      },
      {
        id: 2,
        class: "IfcColumn",
        properties: [
          { name: "Datos de identidad", properties: [{ name: "Marca de tipo", value: "C2", type: 5 }] },
          { name: "Trimble Connect Identity Data", properties: [{ name: "Family Type", value: "Columna circular:D50", type: 5 }] },
        ],
      },
      { id: 3, class: "IfcSlab", product: { name: "Losa L-1" }, properties: [{ name: "Otro", properties: [{ name: "X", value: "1", type: 5 }] }] },
    ]);
    const cols = columnasMemoria(null);
    const nombre = (i: number) => {
      const mem = memoriaDe(m, m.records[i], cols);
      return [mem?.["bim-codigo"], mem?.["bim-elemento"]];
    };
    assert.deepEqual(nombre(0), ["COL-101", "Columna rectangular:40 x 40"], "la Marca del ejemplar antes que la del tipo; el tipo IFC del objeto");
    assert.deepEqual(nombre(1), ["C2", "Columna circular:D50"], "sin Marca, la Marca de tipo; sin tipo IFC, la familia y tipo");
    assert.deepEqual(nombre(2), ["", "Losa L-1"], "sin ninguna marca, el código queda vacío; sin tipo, el nombre");
    // a property chosen for the code wins over the one found by itself
    const otra = columnasMemoria([{ id: "bim-codigo", label: "", fuente: "modelo", clave: "Datos de identidad · Marca de tipo" }]);
    assert.equal(memoriaDe(m, m.records[0], otra)?.["bim-codigo"], "C1");
  });

  it("el código y el elemento no sirven para agrupar ni ubicar: son de cada elemento", () => {
    const cols = columnasMemoria([{ id: "bim-unidad", label: "", fuente: "modelo", clave: "Datos · Torre" }]);
    assert.deepEqual(columnasConDato(cols).map((c) => c.id), ["bim-nivel", "bim-unidad", "bim-clase", "bim-material"]);
    assert.deepEqual(columnasConDato(columnasMemoria(null)).map((c) => c.id), ["bim-nivel", "bim-clase", "bim-material"], "sin propiedad elegida, la unidad estructural tampoco");
  });

  it("guarda solo las columnas del modelo y conserva lo anterior donde la lectura nueva no encontró dato", () => {
    const cols: ColumnaMemoria[] = [
      { id: "a", label: "A", fuente: "modelo", clave: "A" },
      { id: "b", label: "B", fuente: "modelo", clave: "B" },
      { id: "p", label: "P", fuente: "propiedad", clave: "11111111-1111-4111-8111-111111111111" },
    ];
    assert.deepEqual(memoriaParaGuardar(cols, { a: "viejo", b: "B1", p: "Aprobado" }, { a: "nuevo", b: "" }), { a: "nuevo", b: "B1" });
    assert.equal(memoriaParaGuardar(cols, null, null), null);
  });
});

describe("modo del metrado y diccionario EDT", () => {
  const admin: Caller = { id: "u1", name: "Ana", isAdmin: true };
  const G1 = "3CqVfw$t15ihB2vPgB1wri";
  const ctx = (store = memoryStore()): Ctx => ({ projectId: "obra1", caller: admin, store, deps: { callerIn: async () => admin, projectName: async () => "" } });

  it("guarda el modo, la EDT y la memoria de los elementos", async () => {
    const c = ctx();
    const doc = documentoVacio();
    doc.subpresupuestos[0].items = [
      { id: "p1", tipo: "partida", nivel: 0, codigo: "", descripcion: "ZAPATAS", unidad: "UN", omniclass: "", rendimiento: 1, jornada: 8, componentes: [], metrado: 3, origenId: null, modo: "manual", edt: { descripcion: "Zapatas de concreto", criterios: "f'c 210", responsable: "Ing. Pérez" } },
    ];
    await guardarDocumento(c, { doc, version: 0 });
    const guardado = (await getDocumento(c)).doc.subpresupuestos[0].items[0] as { modo?: string; edt?: { responsable: string } };
    assert.equal(guardado.modo, "manual");
    assert.equal(guardado.edt?.responsable, "Ing. Pérez");

    const memoria = { bloque: "Etapa 1", conjunto: "Torre 1", zona: "Residencial", nombreZona: "xx01", espacio: "Alcoba" };
    await guardarElementos(c, { itemId: "p1", upsert: [{ ifcGuid: G1, modelId: "m", cantidad: 1, memoria }] });
    assert.deepEqual((await consultarElementos(c, { itemIds: ["p1"] })).elementos[0].memoria, memoria);
  });

  it("descarta un modo desconocido y una EDT vacía", async () => {
    const c = ctx();
    const doc = documentoVacio();
    doc.subpresupuestos[0].items = [
      { id: "p1", tipo: "partida", nivel: 0, codigo: "", descripcion: "X", unidad: "", omniclass: "", rendimiento: 1, jornada: 8, componentes: [], metrado: 0, origenId: null, modo: "raro" as never, edt: { descripcion: "", criterios: "", responsable: "" } },
    ];
    await guardarDocumento(c, { doc, version: 0 });
    const it = (await getDocumento(c)).doc.subpresupuestos[0].items[0] as { modo?: string; edt?: unknown };
    assert.equal(it.modo, undefined);
    assert.equal(it.edt, undefined);
  });
});

describe("columnas configurables de la memoria", () => {
  const admin: Caller = { id: "u1", name: "Ana", isAdmin: true };
  const editor: Caller = { id: "u2", name: "Luis", isAdmin: false, memberOfGroups: async () => new Set() };
  const lector: Caller = { id: "u3", name: "Marta", isAdmin: false, memberOfGroups: async () => new Set() };
  const G1 = "3CqVfw$t15ihB2vPgB1wri";
  const G2 = "0000000000000000000000";
  const forbidden = (e: unknown) => e instanceof ServiceError && e.status === 403;
  const invalid = (e: unknown) => e instanceof ServiceError && e.status === 400;

  async function entorno() {
    const store = memoryStore();
    const props = propiedadesStore();
    const def = await props.insertDefinition("obra1", { title: "Estado", dataType: "text", group: "General", sortOrder: 0 }, "x");
    const fecha = await props.insertDefinition("obra1", { title: "Fecha de instalación", dataType: "date", group: "General", sortOrder: 1 }, "x");
    await props.saveValues("obra1", [{ ifcGuid: G1, modelId: "m" }], [{ attributeId: def.id, value: "Aprobado" }, { attributeId: fecha.id, value: "2026-03-09" }], "x");
    const ctx = (caller: Caller): Ctx => ({ projectId: "obra1", caller, store, deps: { propiedades: () => props, callerIn: async () => caller, projectName: async () => "" } });
    const doc = documentoVacio();
    doc.subpresupuestos[0].items = [
      { id: "p1", tipo: "partida", nivel: 0, codigo: "", descripcion: "MURO", unidad: "M2", omniclass: "", rendimiento: 1, jornada: 8, componentes: [], metrado: 1, origenId: null },
    ];
    await guardarDocumento(ctx(admin), { doc, version: 0 });
    return { ctx, def, fecha };
  }

  it("empieza con nivel, unidad estructural, clase IFC y material, y los editores (no solo los administradores) agregan columnas", async () => {
    const { ctx, def } = await entorno();
    const FIJAS = ["bim-nivel", "bim-unidad", "bim-clase", "bim-material", "bim-codigo", "bim-elemento"];
    assert.deepEqual((await getEstado(ctx(lector))).config.memoriaColumnas.map((c) => c.id), FIJAS);
    const columnas = [
      { id: "nivel", label: "Nivel", fuente: "modelo", clave: "Nivel" },
      { id: "estado", label: "Estado", fuente: "propiedad", clave: def.id },
      { id: "guid", label: "ID", fuente: "ifcguid", clave: "" },
    ];
    await assert.rejects(updateConfig(ctx(lector), { memoriaColumnas: columnas }), forbidden);
    await updateConfig(ctx(admin), { editores: [{ type: "user", id: "u2", name: "Luis" }] });
    const estado = await updateConfig(ctx(editor), { memoriaColumnas: columnas });
    assert.deepEqual(estado.config.memoriaColumnas.map((c) => c.id), [...FIJAS, "nivel", "estado", "guid"]);
    // the structural unit's property is saved with the rest; the IFC class can't be changed
    const conUnidad = await updateConfig(ctx(editor), {
      memoriaColumnas: [
        { id: "bim-unidad", label: "Otro", fuente: "modelo", clave: "Datos · Torre" },
        { id: "bim-clase", label: "X", fuente: "modelo", clave: "Otra" },
        ...columnas,
      ],
    });
    const fijas = conUnidad.config.memoriaColumnas.slice(0, 6).map((c) => [c.id, c.label, c.clave]);
    assert.deepEqual(fijas, [
      ["bim-nivel", "Nivel / Piso", "@nivel"],
      ["bim-unidad", "Unidad estructural", "Datos · Torre"],
      ["bim-clase", "Clase IFC", "@class"],
      ["bim-material", "Material", "@material"],
      ["bim-codigo", "Código", "@codigo"],
      ["bim-elemento", "Elemento", "@elemento"],
    ]);
    // but only an administrator changes the editors
    await assert.rejects(updateConfig(ctx(editor), { editores: [] }), forbidden);
  });

  it("rechaza columnas mal formadas o de más", async () => {
    const { ctx } = await entorno();
    const mala = (c: unknown) => assert.rejects(updateConfig(ctx(admin), { memoriaColumnas: c }), invalid);
    await mala([{ id: "a", label: "A", fuente: "otra", clave: "x" }]);
    await mala([{ id: "a", label: "A", fuente: "propiedad", clave: "no-es-uuid" }]);
    await mala([{ id: "a", label: "A", fuente: "modelo", clave: "X" }, { id: "a", label: "B", fuente: "modelo", clave: "Y" }]);
    await mala(Array.from({ length: 7 }, (_, i) => ({ id: "c" + i, label: "C", fuente: "modelo", clave: "X" })));
    // the six fixed data don't count among the project's six
    const seis = Array.from({ length: 6 }, (_, i) => ({ id: "c" + i, label: "C", fuente: "modelo", clave: "X" }));
    const fijas = ["bim-nivel", "bim-unidad", "bim-clase", "bim-material", "bim-codigo", "bim-elemento"].map((id) => ({ id, label: "", fuente: "modelo", clave: "" }));
    const estado = await updateConfig(ctx(admin), { memoriaColumnas: [...fijas, ...seis] });
    assert.equal(estado.config.memoriaColumnas.length, 12);
  });

  it("une al listado los valores actuales de la app Propiedades, ya formateados", async () => {
    const { ctx, def, fecha } = await entorno();
    await updateConfig(ctx(admin), {
      memoriaColumnas: [
        { id: "estado", label: "Estado", fuente: "propiedad", clave: def.id },
        { id: "fecha", label: "Fecha", fuente: "propiedad", clave: fecha.id },
        { id: "nivel", label: "Nivel", fuente: "modelo", clave: "Nivel" },
      ],
    });
    await guardarElementos(ctx(admin), {
      itemId: "p1",
      upsert: [
        { ifcGuid: G1, modelId: "m", cantidad: 2, memoria: { nivel: "Piso 2" } },
        { ifcGuid: G2, modelId: "m", cantidad: 3, memoria: { nivel: "Piso 3" } },
      ],
    });
    const { elementos } = await consultarElementos(ctx(lector), { itemIds: ["p1"] });
    const por = new Map(elementos.map((e) => [e.ifcGuid, e.memoria]));
    assert.deepEqual(por.get(G1), { nivel: "Piso 2", estado: "Aprobado", fecha: "09-03-2026" });
    assert.deepEqual(por.get(G2), { nivel: "Piso 3", estado: "", fecha: "" });
    assert.deepEqual((await getAtributos(ctx(lector))).atributos.map((a) => a.title), ["Estado", "Fecha de instalación"]);
  });
});

describe("desglose del metrado por un dato de la memoria", () => {
  const el = (nivel: string | null, cantidad: number | null) => ({ cantidad, memoria: nivel === null ? null : { "bim-nivel": nivel } });
  const nivel = { id: "bim-nivel" };

  it("agrupa por el dato en orden natural, con los sin dato al final y el total acumulado", () => {
    const d = desgloseMemoria([el("PISO 10", 3), el("PISO 2", 1.5), el(null, 2), el("PISO 2", 0.25), el("", 1)], nivel, { valor: 7.75, delModelo: true });
    assert.deepEqual(
      d.grupos.map((g) => [g.valor, g.elementos, g.cantidad, g.acumulado]),
      [
        ["PISO 2", 2, 1.75, 1.75],
        ["PISO 10", 1, 3, 4.75],
        [SIN_DATO_MEMORIA, 2, 3, 7.75],
      ]
    );
    assert.deepEqual([d.elementos, d.sinDato, d.sinMedir, d.suma, d.ajuste, d.total], [5, 2, 0, 7.75, null, 7.75]);
  });

  it("los elementos sin cantidad cuentan como elementos pero no suman", () => {
    const d = desgloseMemoria([el("PISO 1", null), el("PISO 1", null), el("PISO 2", 4)], nivel, { valor: 4, delModelo: true });
    assert.deepEqual(d.grupos.map((g) => [g.valor, g.cantidad, g.acumulado]), [["PISO 1", null, null], ["PISO 2", 4, 4]]);
    assert.equal(d.sinMedir, 2);
    const nada = desgloseMemoria([el("PISO 1", null)], nivel, { valor: 0, delModelo: true });
    assert.deepEqual([nada.suma, nada.total, nada.ajuste], [null, 0, null]);
  });

  it("con el metrado escrito a mano, la diferencia con los elementos va como ajuste manual y el total es el metrado", () => {
    const d = desgloseMemoria([el("PISO 1", 6.624), el("PISO 2", 17.64)], nivel, { valor: 147.552, delModelo: false });
    assert.equal(d.suma, 24.264);
    assert.equal(d.ajuste, 123.288);
    assert.equal(d.total, 147.552);
    assert.equal(desgloseMemoria([el("PISO 1", 5)], nivel, { valor: 5, delModelo: false }).ajuste, null, "sin diferencia no hay ajuste");
    // without a grouping column everything is one group without data
    assert.deepEqual(desgloseMemoria([el("PISO 1", 5)], null, { valor: 5, delModelo: true }).grupos.map((g) => g.valor), [SIN_DATO_MEMORIA]);
  });

  it("con el metrado del modelo, las líneas manuales se suman a los elementos y el total es el metrado", () => {
    const d = desgloseMemoria([el("PISO 1", 6.624), el("PISO 2", 20.928)], nivel, { valor: 147.55, delModelo: true, manual: 120 });
    assert.deepEqual([d.suma, d.manual, d.ajuste, d.total], [27.552, 120, null, 147.552]);
    assert.equal(desgloseMemoria([el("PISO 1", 5)], nivel, { valor: 5, delModelo: true }).manual, null, "sin líneas");
    // typed by hand: the lines don't count and the difference is the adjustment
    const escrito = desgloseMemoria([el("PISO 1", 5)], nivel, { valor: 8, delModelo: false, manual: 3 });
    assert.deepEqual([escrito.manual, escrito.ajuste, escrito.total], [null, 3, 8]);
  });
});

