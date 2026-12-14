import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ModelDataset, ObjectRecord } from "../graficos/modelData";
import type { ElementoBim } from "./modeloBim";
import { programacionVacia } from "./programacion";
import {
  agregarArbolAEdt,
  arbolPropuesto,
  campoSugerido,
  camposDeUbicacion,
  conDecisiones,
  faltaDecidir,
  faltantes,
  sistemaDe,
  ubicarElementos,
} from "./ubicacionBim";

const TORRE = "Datos · Torre";
const el = (guid: string, clase: string, nombre = ""): ElementoBim => ({ modelId: "m1", id: Number(guid.replace(/\D/g, "")) || 1, guid, clase, nombre, nivelPropio: null, zmin: 0 });

describe("sistema y actividad de cada elemento", () => {
  it("sale de la clase IFC; los muros de concreto son estructura y los demás mampostería", () => {
    assert.deepEqual([sistemaDe("IfcColumn").sistema.nombre, sistemaDe("IfcColumn").actividad], ["Estructura", "Columnas"]);
    assert.equal(sistemaDe("IFCFOOTING").sistema.nombre, "Cimentación");
    assert.equal(sistemaDe("IfcWall", "Muro concreto 15 cm").actividad, "Muros de concreto");
    assert.equal(sistemaDe("IfcWall", "Bloque No. 5").sistema.nombre, "Mampostería");
    assert.equal(sistemaDe("IfcPipeSegment").sistema.nombre, "Instalaciones hidrosanitarias");
    assert.deepEqual([sistemaDe("IfcProxyRaro").sistema.nombre, sistemaDe("IfcProxyRaro").actividad], ["Otros", "ProxyRaro"]);
  });
});

describe("ubicación de los elementos", () => {
  const elementos = [el("g1", "IfcColumn"), el("g2", "IfcColumn"), el("g3", "IfcBeam"), el("g4", "IfcColumn"), el("g5", "IfcSlab")];
  const nivelDe = new Map([
    [elementos[0], "Piso 1"],
    [elementos[1], "Piso 2"],
    [elementos[2], "Piso 1"],
    [elementos[3], "Sin nivel"],
    [elementos[4], "Piso 1"],
  ]);
  const rec = (torre?: string): ObjectRecord => ({ runtimeId: 1, values: torre ? { [TORRE]: torre, "Datos · Nombre": `x${Math.random()}` } : {} });
  const registros = new Map<string, ObjectRecord>([
    ["g1", rec("Torre A")],
    ["g2", rec("Torre A")],
    ["g3", rec("Torre B")],
    ["g4", rec("Torre A")],
    ["g5", rec()],
  ]);
  const ds = { fields: new Map([[TORRE, { key: TORRE, label: "Torre", group: "Datos", kind: "text" }]]) } as unknown as ModelDataset;

  it("propone las propiedades de texto con pocos valores y reconoce la de torre por su nombre", () => {
    const campos = camposDeUbicacion([ds], registros, ["g1", "g2", "g3", "g4", "g5"]);
    assert.deepEqual(campos.map((c) => [c.key, c.valores, c.cuenta]), [[TORRE, ["Torre A", "Torre B"], 4]]);
    assert.equal(campoSugerido(campos, "torre"), TORRE);
    assert.equal(campoSugerido(campos, "etapa"), null);
  });

  it("avisa de los elementos sin torre o sin nivel y no deja seguir sin decidir", () => {
    const u = ubicarElementos(elementos, nivelDe, registros, { etapa: { tipo: "fija", valor: "Etapa 1" }, torre: { tipo: "propiedad", campo: TORRE } });
    assert.deepEqual(faltantes(u), { etapa: 0, torre: 1, nivel: 1 });
    assert.deepEqual(faltaDecidir(u, {}), ["torre", "nivel"]);
    assert.deepEqual(faltaDecidir(u, { torre: { tipo: "asignar", valor: " " }, nivel: { tipo: "excluir" } }), ["torre"]);
    const d = conDecisiones(u, { torre: { tipo: "asignar", valor: "Torre A" }, nivel: { tipo: "excluir" } });
    assert.equal(d.excluidos, 1);
    assert.deepEqual(d.ubicados.map((x) => [x.elemento.guid, x.torre, x.nivel]), [
      ["g1", "Torre A", "Piso 1"],
      ["g2", "Torre A", "Piso 2"],
      ["g3", "Torre B", "Piso 1"],
      ["g5", "Torre A", "Piso 1"],
    ]);
  });

  it("arma etapa › torre › nivel › sistema con una actividad por tipo de elemento y los liga a sus elementos", () => {
    const u = ubicarElementos(elementos, nivelDe, registros, { etapa: { tipo: "ninguna" }, torre: { tipo: "propiedad", campo: TORRE } });
    const { ubicados } = conDecisiones(u, { torre: { tipo: "asignar", valor: "Torre A" }, nivel: { tipo: "asignar", valor: "Piso 2" } });
    const arbol = arbolPropuesto(ubicados, ["Piso 1", "Piso 2"]);
    // No etapa in use: the tree starts at the towers.
    assert.deepEqual(arbol.map((n) => [n.tipo, n.nombre, n.elementos]), [["torre", "Torre A", 4], ["torre", "Torre B", 1]]);
    const a = arbol[0];
    assert.deepEqual(a.hijos.map((n) => n.nombre), ["Piso 1", "Piso 2"]);
    assert.deepEqual(a.hijos[0].hijos[0].actividades.map((x) => [x.nombre, x.elementos.map((e) => e.guid)]), [["Columnas", ["g1"]], ["Losas", ["g5"]]]);

    let n = 0;
    const r = agregarArbolAEdt(programacionVacia("2026-12-14"), arbol, null, () => `id${++n}`);
    assert.equal(r.nodos, 2 + 3 + 3); // torres, niveles, sistemas
    assert.equal(r.actividades, 4);
    const nodo = (nombre: string) => r.prog.edt!.find((x) => x.nombre === nombre)!;
    assert.equal(nodo("Torre A").tipo, "torre");
    assert.equal(nodo("Torre A").padre, null);
    const estructura = r.prog.edt!.filter((x) => x.tipo === "sistema");
    assert.ok(estructura.every((x) => x.diccionario?.criterios));
    // Columns of floor 2 come after columns of floor 1 of the same tower.
    const col = r.prog.actividades!.filter((x) => x.nombre === "Columnas");
    assert.equal(col.length, 2);
    assert.deepEqual(col[1].predecesoras, [{ id: col[0].id, tipo: "FC", desfase: 0 }]);
    assert.equal(r.prog.actividades!.find((x) => x.nombre === "Vigas")!.predecesoras, undefined); // tower B starts on its own
    assert.deepEqual(r.elementosPorActividad.get(col[1].id), [
      { ifcGuid: "g2", modelId: "m1" },
      { ifcGuid: "g4", modelId: "m1" },
    ]);
    assert.ok(r.prog.actividades!.every((x) => x.asignaciones.length === 0));
  });
});
