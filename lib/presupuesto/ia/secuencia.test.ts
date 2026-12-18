import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FilaGantt } from "../programacion";
import type { TareaProgramada } from "../types";
import {
  aplicarSugerencia,
  leerSecuencia,
  mensajeSecuencia,
  textoEnlace,
  vistaPrevia,
  type ActividadSecuenciaIA,
} from "./secuencia";

// est → mam (FC) → pan (CC+4); hid has no predecessors.
const ACT: ActividadSecuenciaIA[] = [
  {
    id: "est",
    nombre: "1.1 ESTRUCTURA PISO 01",
    unidad: "M3",
    duracion: 18,
    ruta: "TORRE 1 > PISO 01",
    critica: true,
    predecesoras: [],
  },
  {
    id: "mam",
    nombre: "1.2 MAMPOSTERÍA PISO 01",
    unidad: "M2",
    duracion: 14,
    ruta: "TORRE 1 > PISO 01",
    critica: true,
    predecesoras: [{ id: "est", tipo: "FC", desfase: 0 }],
  },
  {
    id: "pan",
    nombre: "1.3 PAÑETE PISO 01",
    unidad: "M2",
    duracion: 12,
    ruta: "TORRE 1 > PISO 01",
    critica: false,
    predecesoras: [{ id: "mam", tipo: "CC", desfase: 4 }],
  },
  {
    id: "hid",
    nombre: "1.4 INSTALACIONES HIDROSANITARIAS PISO 01",
    unidad: "GLB",
    duracion: 6,
    ruta: "TORRE 1 > PISO 01",
    critica: false,
    predecesoras: [{ id: "pan", tipo: "FC", desfase: 0 }],
  },
];
const resp = (s: unknown[]) => JSON.stringify({ sugerencias: s });

describe("IA: revisar la secuencia de la programación (rediseño de Programación, fase 7)", () => {
  it("manda las actividades con códigos cortos, sus predecesoras y la ruta crítica, sin costos", () => {
    const m = mensajeSecuencia("Edificio de 5 pisos", ACT);
    assert.match(
      m,
      /"codigo":"A3".*"predecesoras":\[\{"codigo":"A2","tipo":"CC","desfase":4\}\]/,
    );
    assert.match(m, /"ruta_critica":true/);
    assert.doesNotMatch(m, /parcial|precio|cu"/);
  });

  it("lee agregar, quitar y aviso; descarta códigos que no existen, ciclos, enlaces iguales y repetidos", () => {
    const r = leerSecuencia(
      resp([
        {
          accion: "quitar",
          actividad: "A4",
          predecesora: "A3",
          tipo: "FC",
          desfase: 0,
          motivo: "Las instalaciones empotradas van antes del pañete.",
        },
        {
          accion: "agregar",
          actividad: "A3",
          predecesora: "A4",
          tipo: "FC",
          desfase: 0,
          motivo: "El pañete va después de las regatas y la tubería.",
        },
        {
          accion: "agregar",
          actividad: "A1",
          predecesora: "A3",
          tipo: "FC",
          desfase: 0,
          motivo: "Ciclo: la estructura después del pañete.",
        },
        {
          accion: "agregar",
          actividad: "A2",
          predecesora: "A1",
          tipo: "FC",
          desfase: 0,
          motivo: "Ya está así.",
        },
        {
          accion: "agregar",
          actividad: "A3",
          predecesora: "A2",
          tipo: "FC",
          desfase: 2,
          motivo: "Mejor fin a comienzo.",
        },
        {
          accion: "aviso",
          actividad: "A2",
          predecesora: "",
          tipo: "FC",
          desfase: 0,
          motivo: "La mampostería está en la ruta crítica.",
        },
        {
          accion: "quitar",
          actividad: "A9",
          predecesora: "A1",
          tipo: "FC",
          desfase: 0,
          motivo: "No existe.",
        },
        {
          accion: "quitar",
          actividad: "A4",
          predecesora: "A3",
          tipo: "FC",
          desfase: 0,
          motivo: "Repetida.",
        },
      ]),
      ACT,
    );
    assert.deepEqual(
      r.sugerencias.map((s) => [
        s.accion,
        s.actividad,
        s.predecesora,
        s.hoy ? textoEnlace(s.hoy) : null,
      ]),
      [
        ["quitar", "hid", "pan", null],
        ["agregar", "pan", "hid", null],
        ["agregar", "pan", "mam", "CC+4"],
        ["aviso", "mam", null, null],
      ],
    );
    assert.equal(r.descartadas, 4);
    assert.throws(() => leerSecuencia("no es json", ACT), /no se pudo leer/);
  });

  it("aceptar aplica sobre la programación de ahora: agrega, cambia o quita el enlace, y avisa si ya no se puede", () => {
    const tareas: Record<string, TareaProgramada> = Object.fromEntries(
      ACT.map((a) => [a.id, { predecesoras: a.predecesoras }]),
    );
    const porId = new Map(
      ACT.map((a, i) => [
        a.id,
        { id: a.id, tipo: "partida", fila: i + 1 } as FilaGantt,
      ]),
    );
    const { sugerencias } = leerSecuencia(
      resp([
        {
          accion: "quitar",
          actividad: "A4",
          predecesora: "A3",
          tipo: "FC",
          desfase: 0,
          motivo: "Al revés.",
        },
        {
          accion: "agregar",
          actividad: "A3",
          predecesora: "A4",
          tipo: "FC",
          desfase: 0,
          motivo: "Instalaciones antes.",
        },
        {
          accion: "agregar",
          actividad: "A3",
          predecesora: "A2",
          tipo: "FC",
          desfase: 2,
          motivo: "Fin a comienzo.",
        },
      ]),
      ACT,
    );
    // Adding before removing the reversed link would close a loop.
    assert.match(
      String(
        (
          aplicarSugerencia(tareas, { porId }, sugerencias[1]) as {
            error: string;
          }
        ).error,
      ),
      /ciclo/,
    );
    const r1 = aplicarSugerencia(tareas, { porId }, sugerencias[0]);
    assert.ok("tareas" in r1);
    assert.deepEqual(r1.tareas.hid?.predecesoras ?? [], []);
    const r2 = aplicarSugerencia(r1.tareas, { porId }, sugerencias[1]);
    assert.ok("tareas" in r2);
    const r3 = aplicarSugerencia(r2.tareas, { porId }, sugerencias[2]);
    assert.ok("tareas" in r3);
    assert.deepEqual(r3.tareas.pan.predecesoras, [
      { id: "mam", tipo: "FC", desfase: 2 },
      { id: "hid", tipo: "FC", desfase: 0 },
    ]);
    assert.match(
      String(
        (
          aplicarSugerencia(r3.tareas, { porId }, sugerencias[0]) as {
            error: string;
          }
        ).error,
      ),
      /ya no existe/,
    );
  });
});

describe("IA: cuadrillas, traslapes, avance y vista previa (asistente de la Programación)", () => {
  const conEst = ACT.map((a) => (a.id === "pan" ? { ...a, estimada: true, cuadrillas: 1, avance: 15 } : a.id === "hid" ? { ...a, estimada: false } : a));
  const porId = new Map(conEst.map((a) => [a.id, { id: a.id, tipo: "partida", predecesoras: a.predecesoras, inicio: "2026-12-09", fin: "2026-12-22", duracion: a.duracion }] as const)) as unknown as Map<string, FilaGantt>;

  it("manda las cuadrillas solo de las actividades con duración calculada, el avance y la instrucción de la persona", () => {
    const m = mensajeSecuencia("", conEst, "revisa la secuencia del piso 02");
    assert.match(m, /"codigo":"A3".*"duracion_calculada":true,"cuadrillas":1,"avance_pct":15/);
    assert.doesNotMatch(m, /"codigo":"A4"[^\n]*duracion_calculada/);
    assert.match(m, /<instruccion_persona>\n"revisa la secuencia del piso 02"\n<\/instruccion_persona>/);
    assert.doesNotMatch(mensajeSecuencia("", conEst), /instruccion_persona/);
  });

  it("acepta cuadrillas de 1 a 20 solo en actividades calculadas y distintas a las de hoy", () => {
    const { sugerencias, descartadas } = leerSecuencia(
      resp([
        { accion: "cuadrillas", actividad: "A3", predecesora: "", tipo: "FC", desfase: 0, cuadrillas: 2, motivo: "Recuperar el atraso" },
        { accion: "cuadrillas", actividad: "A4", predecesora: "", tipo: "FC", desfase: 0, cuadrillas: 2, motivo: "Duración a mano" },
        { accion: "cuadrillas", actividad: "A3", predecesora: "", tipo: "FC", desfase: 0, cuadrillas: 1, motivo: "Igual" },
        { accion: "cuadrillas", actividad: "A3", predecesora: "", tipo: "FC", desfase: 0, cuadrillas: 40, motivo: "Demasiadas" },
        { accion: "agregar", actividad: "A4", predecesora: "A2", tipo: "FC", desfase: -4, cuadrillas: 0, motivo: "Traslape técnico" },
      ]),
      conEst,
    );
    assert.equal(descartadas, 3);
    assert.deepEqual(
      sugerencias.map((x) => [x.accion, x.actividad, x.cuadrillas ?? null, x.hoyCuadrillas ?? null, x.desfase]),
      [
        ["cuadrillas", "pan", 2, 1, 0],
        ["agregar", "hid", null, null, -4],
      ],
    );
    assert.equal(textoEnlace(sugerencias[1]), "FC-4");
  });

  it("aplica las cuadrillas solo si la duración no está escrita a mano", () => {
    const s = { accion: "cuadrillas" as const, actividad: "pan", predecesora: null, tipo: "FC" as const, desfase: 0, hoy: null, motivo: "x", cuadrillas: 2, hoyCuadrillas: 1 };
    const ok = aplicarSugerencia({ pan: { predecesoras: [] } }, { porId }, s);
    assert.ok("tareas" in ok);
    assert.equal(ok.tareas.pan.cuadrillas, 2);
    const mano = aplicarSugerencia({ pan: { duracion: 12 } }, { porId }, s);
    assert.match((mano as { error: string }).error, /escrita a mano/);
  });

  it("la vista previa da las fechas de hoy y las propuestas, y no mueve el inicio de una actividad ya empezada", () => {
    const s = { accion: "agregar" as const, actividad: "hid", predecesora: "mam", tipo: "FC" as const, desfase: -4, hoy: null, motivo: "x" };
    const recalcular = () => ({ porId: new Map([["hid", { inicio: "2026-12-16", fin: "2026-12-28", duracion: 10 }]]) as unknown as Map<string, FilaGantt> });
    const tareas: Record<string, TareaProgramada> = { hid: { predecesoras: [{ id: "pan", tipo: "FC", desfase: 0 }] } };
    const hid = { id: "hid", tipo: "partida", inicio: "2026-12-23", fin: "2027-01-05", duracion: 10, predecesoras: tareas.hid.predecesoras } as unknown as FilaGantt;
    const res = { porId: new Map([...porId, ["hid", hid]]) };
    assert.deepEqual(vistaPrevia(tareas, res, s, recalcular, 0), {
      antes: { inicio: "2026-12-23", fin: "2027-01-05", duracion: 10 },
      despues: { inicio: "2026-12-16", fin: "2026-12-28", duracion: 10 },
    });
    assert.match((vistaPrevia(tareas, res, s, recalcular, 15) as { error: string }).error, /Ya empezó \(avance 15 %\)/);
    assert.equal(vistaPrevia(tareas, res, { ...s, accion: "aviso" }, recalcular, 0), null);
  });
});
