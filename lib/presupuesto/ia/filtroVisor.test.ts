import { test } from "node:test";
import assert from "node:assert/strict";
import { estructuraModelo, filtrarElementos, leerFiltroVisor, nivelesQueCoinciden, textoEstructura } from "./filtroVisor";
import type { ElementoBim } from "../modeloBim";

const el = (id: number, clase: string, nombre: string): ElementoBim => ({ modelId: "m1", id, guid: `g${id}`, clase, nombre, nivelPropio: null, zmin: 0 });
const niveles = ["PISO 01", "PISO 02", "PISO 12", "CUBIERTA"];
const elementos = [
  el(1, "IfcColumn", "Columna C-40x40"),
  el(2, "IFCCOLUMN", "Columna C-30x60"),
  el(3, "IfcWallStandardCase", "Muro M-15"),
  el(4, "IfcWall", "Muro M-20"),
  el(5, "IfcSlab", "Losa 12 cm"),
  el(6, "IfcColumn", "Columna C-40x40"),
];
const nivelDe = new Map<ElementoBim, string>([
  [elementos[0], "PISO 02"],
  [elementos[1], "PISO 02"],
  [elementos[2], "PISO 02"],
  [elementos[3], "PISO 01"],
  [elementos[4], "PISO 02"],
  [elementos[5], "PISO 12"],
]);

test("un nivel dicho con palabras encuentra el del modelo por su nombre o su número", () => {
  assert.deepEqual(nivelesQueCoinciden("piso 2", niveles), ["PISO 02"]);
  assert.deepEqual(nivelesQueCoinciden("PISO 12", niveles), ["PISO 12"]);
  assert.deepEqual(nivelesQueCoinciden("Nivel 1", niveles), ["PISO 01"]);
  assert.deepEqual(nivelesQueCoinciden("cubierta", niveles), ["CUBIERTA"]);
  assert.deepEqual(nivelesQueCoinciden("sótano", niveles), []);
});

test("ilumina las columnas del piso 2: clase sin importar mayúsculas y nivel por número", () => {
  const r = filtrarElementos(elementos, nivelDe, niveles, { accion: "iluminar", niveles: ["piso 2"], clases: ["IfcColumn"], tipos: [] });
  assert.deepEqual(r.elementos.map((e) => e.id), [1, 2]);
  assert.deepEqual(r.nivelesUsados, ["PISO 02"]);
  assert.deepEqual(r.sinCoincidencia, []);
});

test("solo los muros tipo M-15 (la clase estándar cuenta como muro) y lo que no existe se dice", () => {
  assert.deepEqual(filtrarElementos(elementos, nivelDe, niveles, { accion: "seleccionar", niveles: [], clases: ["IfcWall"], tipos: ["m-15"] }).elementos.map((e) => e.id), [3]);
  const r = filtrarElementos(elementos, nivelDe, niveles, { accion: "aislar", niveles: ["sótano"], clases: ["IfcBeam"], tipos: [] });
  assert.deepEqual(r.elementos, []);
  assert.deepEqual(r.sinCoincidencia, ["nivel «sótano»", "clase «IfcBeam»"]);
});

test("lee el filtro de la respuesta; sin nada que buscar no hay filtro", () => {
  assert.deepEqual(leerFiltroVisor({ accion: "aislar", niveles: ["piso 2", "piso 2", 3], clases: ["IfcSlab"], tipos: [] }), { accion: "aislar", niveles: ["piso 2"], clases: ["IfcSlab"], tipos: [] });
  assert.equal(leerFiltroVisor({ accion: "otra", niveles: ["p"] })?.accion, "iluminar");
  assert.equal(leerFiltroVisor({ accion: "aislar", niveles: [], clases: [], tipos: [] }), null);
  assert.equal(leerFiltroVisor(null), null);
});

test("la estructura del modelo cuenta niveles, clases y tipos para el contexto", () => {
  const e = estructuraModelo(elementos, nivelDe, niveles);
  assert.deepEqual(e.niveles, [
    { nombre: "PISO 01", n: 1 },
    { nombre: "PISO 02", n: 4 },
    { nombre: "PISO 12", n: 1 },
    { nombre: "CUBIERTA", n: 0 },
  ]);
  assert.deepEqual(e.clases[0], { nombre: "IfcColumn", n: 2 });
  assert.deepEqual(e.tipos[0], { nombre: "Columna C-40x40", n: 2 });
  assert.match(textoEstructura(e), /^Niveles: PISO 01 \(1\); PISO 02 \(4\)/);
});
