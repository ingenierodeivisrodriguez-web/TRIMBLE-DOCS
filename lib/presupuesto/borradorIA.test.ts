import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { marcasBorrador, parecido } from "./borradorIA";
import type { FilaGantt } from "./programacion";

const fila = (id: string, numero: string, descripcion: string, inicio = "2026-12-01", fin = "2026-12-05", tipo = "partida"): FilaGantt =>
  ({ id, numero, descripcion, tipo, inicio, fin, ancestros: [], predecesoras: [] }) as unknown as FilaGantt;

describe("borrador de la IA en el Gantt", () => {
  it("marca lo nuevo y lo que cambió de fechas, y deja quieto lo igual", () => {
    const actuales = [fila("a", "1.1", "Pañete Piso 01"), fila("b", "1.2", "Enchapes Piso 01")];
    const borrador = [fila("a", "1.1", "Pañete Piso 01"), fila("b", "1.2", "Enchapes Piso 01", "2026-12-07", "2026-12-12"), fila("c", "1.3", "Cielo raso Piso 01")];
    const m = marcasBorrador(actuales, borrador);
    assert.equal(m.has("a"), false);
    assert.deepEqual(m.get("b"), { nuevo: false, similar: null });
    assert.deepEqual(m.get("c"), { nuevo: true, similar: null });
  });

  it("avisa posible similitud de un paquete nuevo con uno que ya existe", () => {
    const actuales = [fila("x", "1.5", "Acabados y Enchapes Piso 01", undefined, undefined, "titulo")];
    const borrador = [...actuales, fila("n", "1.7", "Enchapes y acabados piso 1", undefined, undefined, "titulo")];
    assert.deepEqual(marcasBorrador(actuales, borrador).get("n")?.similar, { numero: "1.5", descripcion: "Acabados y Enchapes Piso 01" });
  });

  it("el parecido ignora tildes, artículos y números", () => {
    assert.equal(parecido("Mampostería del Piso 02", "mamposteria piso"), 1);
    assert.equal(parecido("Estructura", "Cubierta"), 0);
  });
});
