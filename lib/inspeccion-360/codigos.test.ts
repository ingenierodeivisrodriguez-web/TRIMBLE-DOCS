import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { armarCodigo, CARPETA_PLANOS, leerCodigo, nombreArchivo, nombreArchivoPlano, normalizarSegmento, rutaCarpetas, siguienteNumero, unidadesDelPiso } from "./codigos";

describe("códigos de punto", () => {
  it("arma el código del ejemplo del plan", () => {
    assert.equal(armarCodigo({ proyecto: "MAL", torre: "TR1", piso: "P05", unidad: "APT501", numero: 1 }), "MAL-TR1-P05-APT501-C01");
  });

  it("lee un código y rechaza los mal formados", () => {
    assert.deepEqual(leerCodigo("MAL-TR1-P05-APT501-C07"), { proyecto: "MAL", torre: "TR1", piso: "P05", unidad: "APT501", numero: 7 });
    assert.equal(leerCodigo("MAL-TR1-P05-APT501-C1"), null);
    assert.equal(leerCodigo("mal-TR1-P05-APT501-C01"), null);
    assert.equal(leerCodigo("MAL-TR1-P05-APT501-C00"), null);
    assert.equal(leerCodigo("MAL-TR1-P05-APT501-EXTRA-C01"), null);
  });

  it("no arma códigos con partes inválidas y dice por qué", () => {
    assert.throws(() => armarCodigo({ proyecto: "M", torre: "TR1", piso: "P05", unidad: "APT501", numero: 1 }), /proyecto/);
    assert.throws(() => armarCodigo({ proyecto: "MAL", torre: "TR1", piso: "P05", unidad: "APT501", numero: 100 }), /1 a 99/);
  });

  it("normaliza lo que se escribe: sin tildes, espacios ni guiones, en mayúsculas", () => {
    assert.equal(normalizarSegmento("Torre 1"), "TORRE1");
    assert.equal(normalizarSegmento("apt-501"), "APT501");
    assert.equal(normalizarSegmento("Cubierta técnica"), "CUBIERTATECNICA");
  });

  it("el siguiente número nunca reutiliza uno usado, aunque el punto esté inactivo", () => {
    const puntos = [
      { torre: "TR1", piso: "P05", unidad: "APT501", numero: 1 },
      { torre: "TR1", piso: "P05", unidad: "APT501", numero: 4 },
      { torre: "TR1", piso: "P05", unidad: "APT502", numero: 9 },
    ];
    assert.equal(siguienteNumero(puntos, "TR1", "P05", "APT501"), 5);
    assert.equal(siguienteNumero(puntos, "TR1", "P06", "APT601"), 1);
  });
});

describe("nombres y carpetas en el CDE", () => {
  it("nombre con la fecha AAAA-MM-DD primero y _2, _3… si el punto ya tiene foto ese día", () => {
    const l = { anio: 2026, mes: 11, dia: 28, hora: 9, minuto: 30 };
    assert.equal(nombreArchivo("LAB-TR1-P04-APTO03-C01", l), "2026-11-28_LAB-TR1-P04-APTO03-C01.jpg");
    assert.equal(nombreArchivo("LAB-TR1-P04-APTO03-C01", l, 2), "2026-11-28_LAB-TR1-P04-APTO03-C01_2.jpg");
    assert.equal(nombreArchivo("LAB-TR4-P01-APTO501-C01", { anio: 2026, mes: 1, dia: 7 }), "2026-01-07_LAB-TR4-P01-APTO501-C01.jpg");
  });

  it("plano del piso: un archivo por piso en _Configuracion_y_Planos", () => {
    assert.equal(CARPETA_PLANOS, "_Configuracion_y_Planos");
    assert.equal(nombreArchivoPlano("TR1", "P04"), "TR1-P04_plano-calibrado.jpg");
  });

  it("carpetas Inspección 360 / torre / piso / unidad, sin carpeta por punto", () => {
    assert.deepEqual(rutaCarpetas("Inspección 360", { torre: "TR1", piso: "P04", unidad: "APTO03" }), ["Inspección 360", "TR1", "P04", "APTO03"]);
  });
});

describe("unidades del piso para el punto nuevo", () => {
  it("da las unidades con puntos activos del piso, sin repetir y en orden natural", () => {
    const puntos = [
      { torre: "TR4", piso: "P01", unidad: "APT510", estado: "activo" },
      { torre: "TR4", piso: "P01", unidad: "APT502", estado: "activo" },
      { torre: "TR4", piso: "P01", unidad: "APT502", estado: "activo" },
      { torre: "TR4", piso: "P01", unidad: "APT509", estado: "inactivo" },
      { torre: "TR4", piso: "P02", unidad: "APT601", estado: "activo" },
      { torre: "TR1", piso: "P01", unidad: "APT101", estado: "activo" },
    ];
    assert.deepEqual(unidadesDelPiso(puntos, "TR4", "P01"), ["APT502", "APT510"]);
    assert.deepEqual(unidadesDelPiso(puntos, "TR9", "P01"), []);
  });
});
