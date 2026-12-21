import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { avanzar, desplazamientoDias, etiqueta4D, fechaEn, indiceDe, MS_POR_DIA_4D, rango4D, rangoDeActividades } from "./reproductor4d";

// Monday to Friday; weekends and 12-10-2026 (holiday) don't count.
const horasDel = (f: string) => {
  const d = new Date(`${f}T12:00:00Z`).getUTCDay();
  return d === 0 || d === 6 || f === "2026-10-12" ? 0 : 8;
};

describe("reproductor de la simulación 4D", () => {
  it("recorre solo los días hábiles entre el primer inicio y el último fin", () => {
    const r = rangoDeActividades(
      [
        { inicio: "2026-10-14", fin: "2026-10-16" },
        { inicio: "2026-10-13", fin: "2026-10-14" },
        { inicio: "2026-10-19", fin: "2026-10-21" },
        { inicio: "", fin: "" },
      ],
      horasDel
    )!;
    assert.equal(r.inicio, "2026-10-13");
    assert.equal(r.fin, "2026-10-21");
    assert.deepEqual(r.habiles, ["2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21"]);
  });

  it("sin actividades con fechas no hay rango; sin días hábiles usa todos los días", () => {
    assert.equal(rangoDeActividades([{ inicio: "", fin: "" }], horasDel), null);
    assert.equal(rango4D("2026-10-20", "2026-10-19", horasDel), null);
    assert.deepEqual(rango4D("2026-10-17", "2026-10-18", horasDel)!.habiles, ["2026-10-17", "2026-10-18"]);
  });

  it("la etiqueta dice el día hábil y la fecha en DD-MM-AAAA", () => {
    const r = rango4D("2026-10-13", "2026-10-21", horasDel)!;
    assert.equal(etiqueta4D(r, 0), "Día 1 de 7 · 13-10-2026");
    assert.equal(etiqueta4D(r, 2.7), "Día 3 de 7 · 15-10-2026");
    assert.equal(etiqueta4D(r, 99), "Día 7 de 7 · 21-10-2026");
    assert.equal(fechaEn(r, 4.2), "2026-10-19");
  });

  it("un clic en un fin de semana se va al último día hábil anterior", () => {
    const r = rango4D("2026-10-13", "2026-10-21", horasDel)!;
    assert.equal(indiceDe(r, "2026-10-18"), 3);
    assert.equal(indiceDe(r, "2026-10-19"), 4);
    assert.equal(indiceDe(r, "2026-10-01"), 0);
    assert.equal(indiceDe(r, "2026-11-30"), 6);
  });

  it("la línea va en la mitad del día y cruza el fin de semana sin saltar", () => {
    const r = rango4D("2026-10-13", "2026-10-21", horasDel)!;
    assert.equal(desplazamientoDias(r, 0), 0.5);
    assert.equal(desplazamientoDias(r, 1.5), 2);
    // Friday 16 (day 3) to Monday 19 (day 6): halfway is Sunday's middle.
    assert.equal(desplazamientoDias(r, 3.5), 5);
    assert.equal(desplazamientoDias(r, 6), 8.5);
  });

  it("avanza más rápido a 2x y 4x y para en el último día", () => {
    const r = rango4D("2026-10-13", "2026-10-21", horasDel)!;
    assert.deepEqual(avanzar(r, 0, MS_POR_DIA_4D, 1), { posicion: 1, terminado: false });
    assert.deepEqual(avanzar(r, 0, MS_POR_DIA_4D, 4), { posicion: 4, terminado: false });
    assert.deepEqual(avanzar(r, 5.5, MS_POR_DIA_4D, 2), { posicion: 6, terminado: true });
  });
});
