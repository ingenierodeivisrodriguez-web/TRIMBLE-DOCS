import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { carpetaAntigua, carpetasAntiguas, esNombreAntiguo, mismoContenido, planReorganizacion } from "./reorganizar";

const RAIZ = "Inspección 360";
const apto03 = { id: "p1", codigo: "LAB-TR1-P04-APTO03-C01", torre: "TR1", piso: "P04", unidad: "APTO03", numero: 1 };
const dddd = { id: "p2", codigo: "LAB-TR1-P1-DDDD-C01", torre: "TR1", piso: "P1", unidad: "DDDD", numero: 1 };

const foto = (id: string, capturaId: string, nombreArchivo: string, estado = "en_cde") => ({ id, capturaId, nombreArchivo, estado, cdeFileId: estado === "en_cde" ? `f-${id}` : null });
const captura = (id: string, puntoId: string, tomadaEn: string, estado = "lista") => ({ id, puntoId, tomadaEn, estado, creado: tomadaEn });

describe("fotos antiguas: nombre y carpeta nuevos (fase 3b)", () => {
  it("reconoce el nombre antiguo y el nuevo", () => {
    assert.equal(esNombreAntiguo("LAB-TR1-P1-X04-C01_20261126-1546_360.jpg"), true);
    assert.equal(esNombreAntiguo("2026-11-26_LAB-TR1-P1-X04-C01.jpg"), false);
    assert.equal(esNombreAntiguo("2026-11-26_LAB-TR1-P1-X04-C01_2.jpg"), false);
  });

  it("la foto antigua va a torre / piso / unidad con la fecha primero", () => {
    const plan = planReorganizacion(RAIZ, [foto("a", "c1", "LAB-TR1-P04-APTO03-C01_20261126-1802_360.jpg")], [captura("c1", "p1", "2026-11-26T18:02:00-05:00")], [apto03]);
    assert.equal(plan.length, 1);
    assert.equal(plan[0].nombreNuevo, "2026-11-26_LAB-TR1-P04-APTO03-C01.jpg");
    assert.deepEqual(plan[0].carpetaNueva, ["Inspección 360", "TR1", "P04", "APTO03"]);
    assert.deepEqual(plan[0].carpetaAntigua, ["Inspección 360", "TR1", "P04", "APTO03", "C01"]);
    assert.equal(plan[0].anulada, false);
  });

  it("tres fotos del mismo punto el mismo día quedan _2 y _3 en el orden en que se tomaron, y la anulada también se mueve", () => {
    const fotos = [
      foto("z", "c3", "LAB-TR1-P1-DDDD-C01_20261127-0922_360.jpg"),
      foto("x", "c1", "LAB-TR1-P1-DDDD-C01_20261127-0759_360.jpg"),
      foto("y", "c2", "LAB-TR1-P1-DDDD-C01_20261127-0805_360.jpg"),
      foto("w", "c0", "LAB-TR1-P1-DDDD-C01_20261126-2301_360.jpg"),
    ];
    const capturas = [
      captura("c3", "p2", "2026-11-27T09:22:00-05:00"),
      captura("c1", "p2", "2026-11-27T07:59:00-05:00"),
      captura("c2", "p2", "2026-11-27T08:05:00-05:00"),
      captura("c0", "p2", "2026-11-26T23:01:00-05:00", "anulada"),
    ];
    const plan = planReorganizacion(RAIZ, fotos, capturas, [dddd]);
    assert.deepEqual(
      plan.map((p) => [p.fotoId, p.nombreNuevo, p.anulada]),
      [
        ["w", "2026-11-26_LAB-TR1-P1-DDDD-C01.jpg", true],
        ["x", "2026-11-27_LAB-TR1-P1-DDDD-C01.jpg", false],
        ["y", "2026-11-27_LAB-TR1-P1-DDDD-C01_2.jpg", false],
        ["z", "2026-11-27_LAB-TR1-P1-DDDD-C01_3.jpg", false],
      ],
    );
  });

  it("no choca con una foto nueva del mismo día y deja fuera las ya movidas o que no están en Trimble", () => {
    const fotos = [
      foto("nueva", "c1", "2026-11-27_LAB-TR1-P1-DDDD-C01.jpg"),
      foto("vieja", "c2", "LAB-TR1-P1-DDDD-C01_20261127-0805_360.jpg"),
      foto("subiendo", "c3", "LAB-TR1-P1-DDDD-C01_20261127-0900_360.jpg", "error"),
    ];
    const capturas = [captura("c1", "p2", "2026-11-27T07:59:00-05:00"), captura("c2", "p2", "2026-11-27T08:05:00-05:00"), captura("c3", "p2", "2026-11-27T09:00:00-05:00")];
    const plan = planReorganizacion(RAIZ, fotos, capturas, [dddd]);
    assert.deepEqual(plan.map((p) => [p.fotoId, p.nombreNuevo]), [["vieja", "2026-11-27_LAB-TR1-P1-DDDD-C01_2.jpg"]]);
  });

  it("mover una foto no cambia el nombre que les toca a las demás", () => {
    const capturas = [captura("c1", "p2", "2026-11-27T07:59:00-05:00"), captura("c2", "p2", "2026-11-27T08:05:00-05:00")];
    const antes = planReorganizacion(RAIZ, [foto("x", "c1", "LAB-TR1-P1-DDDD-C01_20261127-0759_360.jpg"), foto("y", "c2", "LAB-TR1-P1-DDDD-C01_20261127-0805_360.jpg")], capturas, [dddd]);
    // The second one is moved first (the first failed): the first keeps its name when retried.
    const despues = planReorganizacion(RAIZ, [foto("x", "c1", "LAB-TR1-P1-DDDD-C01_20261127-0759_360.jpg"), foto("y", "c2", antes[1].nombreNuevo)], capturas, [dddd]);
    assert.equal(despues[0].nombreNuevo, antes[0].nombreNuevo);
  });

  it("la carpeta antigua sale del código del nombre, aunque el piso se haya renombrado después", () => {
    const renombrado = { ...apto03, codigo: "LAB-TR1-P4-APTO03-C01", piso: "P4" };
    assert.deepEqual(carpetaAntigua(RAIZ, "LAB-TR1-P04-APTO03-C01_20261126-1802_360.jpg", renombrado), ["Inspección 360", "TR1", "P04", "APTO03", "C01"]);
    assert.deepEqual(carpetaAntigua(RAIZ, "IMG_0001.jpg", renombrado), ["Inspección 360", "TR1", "P4", "APTO03", "C01"]);
  });

  it("lista cada carpeta antigua una sola vez", () => {
    assert.deepEqual(
      carpetasAntiguas([{ carpetaAntigua: ["Inspección 360", "TR1", "P1", "DDDD", "C01"] }, { carpetaAntigua: "Inspección 360 / TR1 / P1 / DDDD / C01" }, { carpetaAntigua: ["Inspección 360", "TR1", "P04", "APTO03", "C02"] }]),
      ["Inspección 360 / TR1 / P1 / DDDD / C01", "Inspección 360 / TR1 / P04 / APTO03 / C02"],
    );
  });

  it("compara dos archivos byte por byte", () => {
    assert.equal(mismoContenido(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
    assert.equal(mismoContenido(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
    assert.equal(mismoContenido(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), false);
  });
});
