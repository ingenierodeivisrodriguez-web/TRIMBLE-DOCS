import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buscarElementos, contarRamas, enRama, enUnidad, parteDe, rangoLod, siguienteCodigo } from "./arbol";
import { indiceCeldas, SIN_REQUERIMIENTO } from "./matriz";
import type { CeldaMatriz, Disciplina, Elemento, Etapa, Lod, Subdisciplina } from "./types";

const v = { version: 1, actualizado: "", actualizadoPor: null };
const disciplina = (id: string, nombre: string): Disciplina => ({ id, codigo: id.toUpperCase(), nombre, color: "#2a78d6", orden: 0, activo: true, ...v });
const parte = (id: string, disciplinaId: string, nombre: string, activo = true): Subdisciplina => ({ id, disciplinaId, codigo: id.toUpperCase(), nombre, orden: 0, activo, ...v });
const elemento = (id: string, disciplinaId: string, subdisciplinaId: string | null = null, unidades: string[] = [], claseIfc = "IfcWall"): Elemento => ({
  id, disciplinaId, subdisciplinaId, unidades, codigo: id.toUpperCase(), nombre: id, claseIfc, tipoPredefinido: "", clasificacionSistema: "", clasificacionCodigo: "", notas: "",
  parametros: [], regla: null, orden: 0, activo: true, ...v,
});

const disciplinas = [disciplina("arq", "Arquitectura"), disciplina("est", "Estructura")];
const partes = [parte("arq-01", "arq", "Acabados y Albañilería"), parte("arq-02", "arq", "Carpintería"), parte("arq-09", "arq", "Vieja", false)];
const elementos = [
  elemento("muro", "arq", "arq-01"),
  elemento("puerta", "arq", "arq-02", ["ta", "tb"], "IfcDoor"),
  elemento("baranda", "arq", "arq-02", ["ta"], "IfcRailing"),
  elemento("silla", "arq", "arq-09"),
  elemento("viga", "est", null, ["tb"], "IfcBeam"),
];

describe("árbol de disciplinas y unidades estructurales", () => {
  it("un elemento sin unidades vale para todas; con unidades, solo para esas", () => {
    const en = (u: string | null) => elementos.filter((e) => enUnidad(e, u)).map((e) => e.id);
    assert.deepEqual(en(null), ["muro", "puerta", "baranda", "silla", "viga"]);
    assert.deepEqual(en("ta"), ["muro", "puerta", "baranda", "silla"]);
    assert.deepEqual(en("tb"), ["muro", "puerta", "silla", "viga"]);
    assert.deepEqual(en("podio"), ["muro", "silla"]);
  });

  it("cuenta por disciplina y subdisciplina; lo de una subdisciplina inactiva queda en \"Sin subdisciplina\"", () => {
    const c = contarRamas(elementos, partes).get("arq")!;
    assert.deepEqual([c.total, [...c.partes], c.sin], [4, [["arq-01", 1], ["arq-02", 2]], 1]);
    assert.equal(contarRamas(elementos, partes, true).get("arq")!.partes.get("arq-09"), 1);
    // The counts of a unit are those of its elements.
    assert.equal(contarRamas(elementos.filter((e) => enUnidad(e, "tb")), partes).get("arq")!.partes.get("arq-02"), 1);
  });

  it("al elegir la disciplina se ven todos; al elegir una rama, solo los suyos", () => {
    const en = (sub: string | null) => elementos.filter((e) => enRama(e, { disciplinaId: "arq", sub }, partes)).map((e) => e.id);
    assert.deepEqual(en(null), ["muro", "puerta", "baranda", "silla"]);
    assert.deepEqual(en("arq-02"), ["puerta", "baranda"]);
    assert.deepEqual(en("sin"), ["silla"]);
    // A part of another discipline doesn't count (the element was moved).
    assert.equal(parteDe(elemento("x", "est", "arq-01"), partes), null);
  });

  it("el buscador encuentra por elemento, clase, disciplina o subdisciplina, sin tildes", () => {
    const busca = (t: string) => buscarElementos(t, elementos, disciplinas, partes).map((e) => e.id);
    assert.deepEqual(busca("carpinteria"), ["puerta", "baranda"]);
    assert.deepEqual(busca("estructura"), ["viga"]);
    assert.deepEqual(busca("ifcdoor"), ["puerta"]);
    assert.deepEqual(busca("arq bar"), ["baranda"]);
  });

  it("el LOD del elemento es el rango entre sus etapas", () => {
    const etapa = (id: string): Etapa => ({ id, codigo: id, nombre: `Etapa ${id}`, fecha: null, orden: 0, activo: true, ...v });
    const celda = (elementoId: string, etapaId: string, lod: Lod | null): CeldaMatriz => ({ ...SIN_REQUERIMIENTO, id: elementoId + etapaId, elementoId, etapaId, lod, ndi: 1, ...v });
    const indice = indiceCeldas([celda("muro", "a", 100), celda("muro", "b", 350), celda("puerta", "a", 200), celda("viga", "a", null)]);
    const r = rangoLod("muro", [etapa("a"), etapa("b"), etapa("c")], indice)!;
    assert.deepEqual([r.min, r.max, r.etapas], [100, 350, [{ nombre: "Etapa a", lod: 100 }, { nombre: "Etapa b", lod: 350 }]]);
    assert.deepEqual([rangoLod("puerta", [etapa("a")], indice)?.min, rangoLod("puerta", [etapa("a")], indice)?.max], [200, 200]);
    assert.equal(rangoLod("viga", [etapa("a")], indice), null);
  });

  it("propone el código siguiente de la disciplina", () => {
    assert.equal(siguienteCodigo("ARQ", []), "ARQ-01");
    assert.equal(siguienteCodigo("ARQ", ["ARQ-01", "arq-04", "OTRA-9"]), "ARQ-05");
  });
});
