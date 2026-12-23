import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paginar } from "./paginas";

describe("páginas de una tabla", () => {
  it("la página 5 de 89 filas de a 10 muestra de la 41 a la 50 y los botones 1 … 4 5 6 … 9", () => {
    assert.deepEqual(paginar(89, 10, 5), { pagina: 5, paginas: 9, desde: 40, hasta: 50, botones: [1, null, 4, 5, 6, null, 9] });
    assert.equal(paginar(89, 10, 9).hasta, 89);
  });

  it("un salto de una sola página muestra esa página, no puntos", () => {
    assert.deepEqual(paginar(89, 10, 4).botones, [1, 2, 3, 4, 5, null, 9]);
    assert.deepEqual(paginar(89, 10, 1).botones, [1, 2, null, 9]);
    assert.deepEqual(paginar(89, 25, 2).botones, [1, 2, 3, 4]);
    assert.deepEqual(paginar(89, 25, 4).botones, [1, 2, 3, 4]);
  });

  it("si al filtrar quedan menos páginas, se queda en la última que hay", () => {
    const p = paginar(2, 10, 7);
    assert.deepEqual([p.pagina, p.desde, p.hasta, p.botones], [1, 0, 2, [1]]);
    assert.deepEqual([paginar(0, 10, 1).desde, paginar(0, 10, 1).hasta], [0, 0]);
  });
});
