import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { miniGantt } from "./miniGantt";
import type { FilaGantt } from "./programacion";

const fila = (id: string, numero: string, inicio: string, fin: string, pred: string[] = []): FilaGantt =>
  ({ id, numero, descripcion: `Actividad ${numero}`, tipo: "partida", inicio, fin, critica: false, predecesoras: pred.map((p) => ({ id: p, tipo: "FC", desfase: 0 })) }) as unknown as FilaGantt;
// Monday to Saturday; Sundays and 08-12-2026 (holiday) don't count.
const horasDel = (f: string) => (new Date(`${f}T12:00:00Z`).getUTCDay() === 0 || f === "2026-12-08" ? 0 : 8);

describe("mini-Gantt del paso 3 del asistente", () => {
  it("ordena por inicio, cuenta días hábiles y deja solo los enlaces entre las barras", () => {
    const g = miniGantt(
      [fila("b", "1.2", "2026-12-07", "2026-12-12", ["a", "otra"]), fila("a", "1.1", "2026-12-01", "2026-12-05")],
      horasDel,
      new Set(["b"])
    )!;
    assert.equal(g.inicio, "2026-12-01");
    assert.equal(g.fin, "2026-12-12");
    assert.equal(g.dias, 12);
    // 12 days minus Sunday 06-12 and the holiday 08-12.
    assert.equal(g.habiles, 10);
    assert.deepEqual(g.barras.map((b) => [b.id, b.desde, b.dias, b.cambio]), [
      ["a", 0, 5, false],
      ["b", 6, 6, true],
    ]);
    assert.deepEqual(g.barras[1].predecesoras, [{ id: "a", tipo: "FC" }]);
  });

  it("sin fechas no hay mini-Gantt", () => {
    assert.equal(miniGantt([], horasDel, new Set()), null);
  });
});
