import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { programacionVacia } from "./programacion";
import { contenidoDelLugar, MOTIVO_REEMPLAZO, vaciarLugar } from "./reemplazarEdt";
import type { Actividad, NodoEdt, Programacion } from "./types";

const nodo = (id: string, padre: string | null, nombre = id): NodoEdt => ({ id, padre, nombre, responsable: "", ubicacion: [] });
const act = (id: string, n: string, extra: Partial<Actividad> = {}): Actividad => ({ id, nodo: n, nombre: id, asignaciones: [], ...extra });

/** The owner's case: two empty test groups at the top. */
function vacios(): Programacion {
  return { ...programacionVacia("2026-10-13"), edt: [nodo("c", null, "CONTRUCCION"), nodo("s", null, "SDSSD")], actividades: [] };
}

/** A tower with two floors and packages; «p1» was saved, «nueva» only exists in the draft. */
function conPaquetes(): Programacion {
  return {
    ...programacionVacia("2026-10-13"),
    edt: [nodo("t", null, "TORRE 1"), nodo("p1", "t", "PISO 1"), nodo("p2", "t", "PISO 2"), nodo("x", null, "EXTERIORES")],
    actividades: [
      act("col1", "p1", { asignaciones: [{ partida: "pa", pct: 60 }] }),
      act("col2", "p2", { asignaciones: [{ partida: "pa", pct: 40 }], predecesoras: [{ id: "col1", tipo: "FC", desfase: 0 }] }),
      act("nueva", "p2"),
      act("anden", "x", { predecesoras: [{ id: "col2", tipo: "FC", desfase: 0 }] }),
    ],
  };
}

describe("lo que ya tiene el lugar donde va la EDT del modelo", () => {
  it("en la raíz: todos los grupos, los de primer nivel aparte, y ningún paquete en el caso del dueño", () => {
    const c = contenidoDelLugar(vacios(), null, new Set());
    assert.deepEqual(c.primeros.map((n) => n.nombre), ["CONTRUCCION", "SDSSD"]);
    assert.equal(c.grupos.length, 2);
    assert.equal(c.paquetes.length, 0);
  });

  it("separa los paquetes que ya existían de los que solo están en el borrador", () => {
    const c = contenidoDelLugar(conPaquetes(), null, new Set(["col1", "col2", "anden"]));
    assert.deepEqual(c.aAnular.map((a) => a.id), ["col1", "col2", "anden"]);
    assert.deepEqual(c.delBorrador.map((a) => a.id), ["nueva"]);
  });

  it("dentro de un grupo: solo lo que ese grupo tiene, sin el grupo mismo", () => {
    const c = contenidoDelLugar(conPaquetes(), "t", new Set(["col1", "col2", "anden"]));
    assert.deepEqual(c.grupos.map((n) => n.id), ["p1", "p2"]);
    assert.deepEqual(c.paquetes.map((a) => a.id), ["col1", "col2", "nueva"]);
  });

  it("sin saber cuáles existían, todos se anulan y ninguno se borra", () => {
    const c = contenidoDelLugar(conPaquetes(), null);
    assert.equal(c.aAnular.length, 4);
    assert.equal(c.delBorrador.length, 0);
  });
});

describe("vaciar el lugar antes de poner la EDT del modelo", () => {
  it("el caso del dueño: quita los dos grupos vacíos y no anula nada", () => {
    const r = vaciarLugar(vacios(), null, new Set(), "2026-12-23");
    assert.ok(!("error" in r));
    assert.equal(r.gruposQuitados, 2);
    assert.deepEqual(r.prog.edt, []);
    assert.deepEqual(r.anulados, []);
  });

  it("en la raíz anula lo que existía con el motivo y quita lo del borrador", () => {
    const r = vaciarLugar(conPaquetes(), null, new Set(["col1", "col2", "anden"]), "2026-12-23");
    assert.ok(!("error" in r));
    assert.deepEqual(r.prog.actividades, []);
    assert.deepEqual(r.prog.edt, []);
    assert.deepEqual(r.quitados, ["nueva"]);
    assert.deepEqual(r.anulados, ["col1", "col2", "anden"]);
    const anuladas = r.prog.anuladas ?? [];
    assert.equal(anuladas.length, 3);
    assert.ok(anuladas.every((a) => a.anulacion.motivo === MOTIVO_REEMPLAZO && a.anulacion.fecha === "2026-12-23"));
    assert.ok(!anuladas.some((a) => a.id === "nueva"), "lo que solo estaba en el borrador no queda entre los anulados");
  });

  it("dentro de un grupo deja el grupo vacío y lo de afuera sigue, sin el enlace a lo anulado", () => {
    const r = vaciarLugar(conPaquetes(), "t", new Set(["col1", "col2", "anden"]), "2026-12-23");
    assert.ok(!("error" in r));
    assert.deepEqual(r.prog.edt?.map((n) => n.id), ["t", "x"]);
    assert.deepEqual(r.prog.actividades?.map((a) => a.id), ["anden"]);
    assert.equal(r.prog.actividades?.[0].predecesoras, undefined);
    // The link is kept in the annulment, to put it back when reactivated.
    const col2 = r.prog.anuladas?.find((a) => a.id === "col2");
    assert.deepEqual(col2?.anulacion.sucesoras, [{ actividad: "anden", dep: { id: "col2", tipo: "FC", desfase: 0 } }]);
  });

  it("libera el % de cada partida para la regla del 100 %", () => {
    const r = vaciarLugar(conPaquetes(), "t", new Set(["col1", "col2"]), "2026-12-23");
    assert.ok(!("error" in r));
    const asignado = (r.prog.actividades ?? []).flatMap((a) => a.asignaciones).filter((x) => x.partida === "pa");
    assert.deepEqual(asignado, []);
  });
});
