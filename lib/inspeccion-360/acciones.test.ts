import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estaVencida, permisoAccion, validarDatosAccion, validarUbicacion } from "./acciones";

const base = { titulo: "  Fisura en muro  ", descripcion: "Bajo la ventana", tipo: "no_conformidad", vence: "2026-12-15", destinatarioId: "u7", destinatarioNombre: "Luis", oficio: "mamposteria", prioridad: "alta", estado: "abierta" };

describe("datos de una acción", () => {
  it("acepta el formulario completo y limpia los textos", () => {
    assert.deepEqual(validarDatosAccion(base), { ...base, titulo: "Fisura en muro" });
  });

  it("sin destinatario ni vencimiento, y estado abierta si no viene", () => {
    const d = validarDatosAccion({ ...base, destinatarioId: "", vence: "", estado: undefined });
    assert.deepEqual([d.destinatarioId, d.destinatarioNombre, d.vence, d.estado], [null, "", null, "abierta"]);
  });

  it("rechaza título vacío, listas desconocidas y fechas imposibles", () => {
    assert.throws(() => validarDatosAccion({ ...base, titulo: " " }), /Falta el título/);
    assert.throws(() => validarDatosAccion({ ...base, tipo: "otra" }), /Tipo no válido/);
    assert.throws(() => validarDatosAccion({ ...base, oficio: "x" }), /Oficio no válido/);
    assert.throws(() => validarDatosAccion({ ...base, vence: "2026-02-30" }), /fecha de vencimiento/);
    assert.throws(() => validarDatosAccion({ ...base, titulo: "x".repeat(201) }), /máximo 200/);
  });
});

describe("sitio en la foto, permisos y vencimiento", () => {
  it("el yaw se lleva a (−π, π] y el pitch debe estar en la esfera", () => {
    assert.deepEqual(validarUbicacion({ yaw: 3 * Math.PI / 2, pitch: -0.3 }), { yaw: -1.570796, pitch: -0.3 });
    assert.throws(() => validarUbicacion({ yaw: 0, pitch: 2 }), /sitio marcado/);
  });

  it("editores cambian todo, el destinatario solo el estado, los demás nada; anulada no cambia", () => {
    const a = { destinatarioId: "u7", anulada: false };
    assert.deepEqual([permisoAccion(a, "x", true), permisoAccion(a, "u7", false), permisoAccion(a, "u8", false), permisoAccion({ ...a, anulada: true }, "x", true)], ["todo", "estado", "nada", "nada"]);
  });

  it("vencida: pasó la fecha y no está cerrada ni anulada", () => {
    const a = { vence: "2026-12-01", estado: "abierta" as const, anulada: false };
    assert.deepEqual([estaVencida(a, "2026-12-03"), estaVencida({ ...a, estado: "cerrada" }, "2026-12-03"), estaVencida(a, "2026-12-01"), estaVencida({ ...a, vence: null }, "2026-12-03")], [true, false, false, false]);
  });
});
