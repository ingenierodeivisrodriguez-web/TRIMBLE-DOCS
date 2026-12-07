import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { etiquetaUnidad, gruposDeUnidad, nombreDePiso, nombreTorre, normalizarSigla, ordenarUnidades, siglaTorre, sugerenciaSiglaTorre, sugerenciaTorre, sugerenciaUnidad, unidadDeTorre, validarTorre, validarUnidad } from "./unidades";

describe("unidades constructivas: reglas", () => {
  it("propone la siguiente etapa libre, después de la última en orden", () => {
    assert.deepEqual(sugerenciaUnidad([]), { tipo: "etapa", nombre: "Etapa 1", sigla: "ET1", orden: 1 });
    assert.deepEqual(sugerenciaUnidad([{ nombre: "ETAPA 1", sigla: "", orden: 3 }, { nombre: "Tramo 2", sigla: "ET2", orden: 1 }]), { tipo: "etapa", nombre: "Etapa 3", sigla: "ET3", orden: 4 });
  });

  it("propone el nombre de la torre con el número del código", () => {
    assert.equal(sugerenciaTorre("TR1"), "Torre 1");
    assert.equal(sugerenciaTorre("T04"), "Torre 4");
    assert.equal(sugerenciaTorre("TR"), "Torre TR");
    assert.equal(sugerenciaSiglaTorre("TR4"), "T4");
    assert.equal(sugerenciaSiglaTorre("TR"), "");
  });

  it("acepta fase, etapa, tramo, sector u otro, con nombre sin espacios de más y orden", () => {
    assert.deepEqual(validarUnidad({ tipo: "tramo", nombre: "  Tramo   1 ", sigla: " tm 1", orden: 2 }, null, []), { tipo: "tramo", nombre: "Tramo 1", sigla: "TM1", orden: 2 });
    assert.deepEqual(validarUnidad({ tipo: "etapa", nombre: "Etapa 1" }, null, []), { tipo: "etapa", nombre: "Etapa 1", sigla: "", orden: 0 });
    assert.equal(typeof validarUnidad({ tipo: "fase", nombre: "Fase A" }, null, []), "object");
    assert.equal(typeof validarUnidad({ tipo: "sector", nombre: "Sector norte" }, null, []), "object");
  });

  it("una torre no es una unidad constructiva; rechaza nombre u orden no válidos", () => {
    assert.match(validarUnidad({ tipo: "torre", nombre: "Torre 1" }, null, []) as string, /Tipo/);
    assert.match(validarUnidad({ tipo: "etapa", nombre: "  " }, null, []) as string, /nombre/);
    assert.match(validarUnidad({ tipo: "etapa", nombre: "x".repeat(41) }, null, []) as string, /nombre/);
    assert.match(validarUnidad({ tipo: "etapa", nombre: "E", orden: 1.5 }, null, []) as string, /Orden/);
    assert.match(validarUnidad({ tipo: "etapa", nombre: "E", orden: 1000 }, null, []) as string, /Orden/);
  });

  it("no deja repetir el nombre de otra unidad (sin importar mayúsculas ni tildes), sí el de la misma", () => {
    const otras = [{ clave: "u1", nombre: "Etapa Única", sigla: "EU" }];
    assert.match(validarUnidad({ tipo: "etapa", nombre: "etapa unica" }, null, otras) as string, /Ya hay una unidad llamada «Etapa Única»/);
    assert.equal(typeof validarUnidad({ tipo: "fase", nombre: "Etapa única" }, "u1", otras), "object");
  });

  it("la sigla se escribe a mano (mayúsculas, sin espacios) y no se repite entre unidades", () => {
    assert.equal(normalizarSigla(" et 1 "), "ET1");
    assert.equal(normalizarSigla("Étapa-2"), "ETAPA-2");
    const otras = [{ clave: "u1", nombre: "Etapa 1", sigla: "ET1" }];
    assert.match(validarUnidad({ tipo: "etapa", nombre: "Etapa 2", sigla: "et1" }, null, otras) as string, /La sigla «ET1» ya es de «Etapa 1»/);
    assert.equal(typeof validarUnidad({ tipo: "etapa", nombre: "Etapa uno", sigla: "ET1" }, "u1", otras), "object");
    assert.match(validarUnidad({ tipo: "etapa", nombre: "Etapa 2", sigla: "ET/2" }, null, otras) as string, /Sigla/);
    assert.match(validarUnidad({ tipo: "etapa", nombre: "Etapa 2", sigla: "X".repeat(11) }, null, otras) as string, /Sigla/);
    assert.equal(etiquetaUnidad({ nombre: "Etapa 1", sigla: "ET1" }), "Etapa 1 (ET1)");
    assert.equal(etiquetaUnidad({ nombre: "Etapa 1", sigla: "" }), "Etapa 1");
  });

  it("ordena por orden, luego por nombre", () => {
    const l = [{ clave: "c", nombre: "Tramo 1", orden: 2 }, { clave: "b", nombre: "Etapa 10", orden: 1 }, { clave: "a", nombre: "Etapa 2", orden: 1 }];
    assert.deepEqual(ordenarUnidades(l).map((u) => u.clave), ["a", "b", "c"]);
  });
});

describe("unidades constructivas: torres", () => {
  const unidades = [{ clave: "u1", nombre: "Etapa 1" }, { clave: "u2", nombre: "Etapa 2" }];
  it("una torre lleva su nombre y una unidad vigente, o ninguna", () => {
    assert.deepEqual(validarTorre({ nombre: " Torre  2 ", sigla: "t3", unidad: "u1" }, "TR2", unidades, []), { nombre: "Torre 2", sigla: "T3", unidad: "u1" });
    assert.deepEqual(validarTorre({ nombre: "Torre 2", unidad: "" }, "TR2", unidades, []), { nombre: "Torre 2", sigla: "", unidad: null });
    assert.match(validarTorre({ nombre: "Torre 2", unidad: "u9" }, "TR2", unidades, []) as string, /ya no existe/);
    assert.match(validarTorre({ nombre: "", unidad: null }, "TR2", unidades, []) as string, /nombre de la torre/);
  });

  it("dos torres con el mismo nombre solo en unidades distintas", () => {
    const torres = [{ torre: "TR1", nombre: "Torre 1", sigla: "T1", unidad: "u1" }];
    assert.match(validarTorre({ nombre: "torre 1", unidad: "u1" }, "E2T1", unidades, torres) as string, /Ya hay una torre llamada «Torre 1» \(código TR1\) en «Etapa 1»/);
    assert.equal(typeof validarTorre({ nombre: "Torre 1", unidad: "u2" }, "E2T1", unidades, torres), "object");
    assert.equal(typeof validarTorre({ nombre: "Torre 1", unidad: "u1" }, "TR1", unidades, torres), "object");
  });

  it("la sigla de la torre va aparte del código y no se repite dentro de la misma unidad", () => {
    const torres = [{ torre: "TR1", nombre: "Torre 1", sigla: "T1", unidad: "u1" }];
    assert.match(validarTorre({ nombre: "Torre 9", sigla: "t1", unidad: "u1" }, "TR9", unidades, torres) as string, /La sigla «T1» ya es de «Torre 1» \(código TR1\) en «Etapa 1»/);
    assert.equal(typeof validarTorre({ nombre: "Torre 9", sigla: "T1", unidad: "u2" }, "TR9", unidades, torres), "object");
    assert.match(validarTorre({ nombre: "Torre 9", sigla: "T 1/2", unidad: "u2" }, "TR9", unidades, torres) as string, /Sigla: .*por ejemplo T1/);
    assert.equal(siglaTorre("TR1", torres), "T1");
    assert.equal(siglaTorre("TR5", torres), "");
  });

  it("si su unidad se quitó, la torre queda sin unidad", () => {
    assert.equal(unidadDeTorre({ unidad: "u1" }, unidades), "u1");
    assert.equal(unidadDeTorre({ unidad: "u9" }, unidades), null);
    assert.equal(unidadDeTorre(undefined, unidades), null);
  });
});

describe("unidades constructivas: la lista Unidad › Torre › Piso", () => {
  const unidades = [
    { clave: "u2", tipo: "tramo" as const, nombre: "Tramo 1", sigla: "TM1", orden: 2 },
    { clave: "u1", tipo: "etapa" as const, nombre: "Etapa 1", sigla: "ET1", orden: 1 },
    { clave: "u9", tipo: "fase" as const, nombre: "Fase 9", sigla: "", orden: 9 },
  ];
  const torres = [
    { torre: "TR4", nombre: "Torre 4", unidad: "u1" },
    { torre: "TR1", nombre: "Torre 1", unidad: "u1" },
    { torre: "V1", nombre: "Vía 1", unidad: "u2" },
    { torre: "TR7", nombre: "Torre 7", unidad: "quitada" },
  ];
  it("una unidad agrupa varias torres; las unidades sin pisos no salen y las torres sin unidad van al final", () => {
    const g = gruposDeUnidad(["TR4", "TR1", "V1", "TR7", "S1", "TR1"], unidades, torres);
    assert.deepEqual(g.map((x) => [x.clave, x.unidad?.nombre ?? null, x.torres, x.sinUnidad]), [
      ["u:u1", "Etapa 1", ["TR1", "TR4"], false],
      ["u:u2", "Tramo 1", ["V1"], false],
      ["sin", null, ["S1", "TR7"], true],
    ]);
  });
  it("sin unidades leídas (falta el bloque 12), un grupo por torre", () => {
    assert.deepEqual(gruposDeUnidad(["TR4", "TR1"], null, null).map((x) => [x.clave, x.sinUnidad]), [["t:TR1", false], ["t:TR4", false]]);
  });
  it("sin unidades creadas, todas las torres van en «Sin unidad»", () => {
    assert.deepEqual(gruposDeUnidad(["TR1", "TR2"], [], torres).map((x) => [x.clave, x.torres]), [["sin", ["TR1", "TR2"]]]);
  });
  it("nombra la torre y el piso por el nombre de la torre, o por su código si no tiene", () => {
    assert.equal(nombreTorre("TR1", torres), "Torre 1");
    assert.equal(nombreDePiso("TR4", "S00", torres), "Torre 4 · S00");
    assert.equal(nombreDePiso("TR", "P01", torres), "TR · P01");
    assert.equal(nombreDePiso("TR1", "P01", null), "TR1 · P01");
  });
});
