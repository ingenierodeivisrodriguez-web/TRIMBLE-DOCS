import { test } from "node:test";
import assert from "node:assert/strict";
import { hoyEnColombia, siguienteRevision, sumarPeriodo, textoFrecuencia, vence } from "./periodo";

test("el día es el de Colombia, no el del servidor", () => {
  assert.equal(hoyEnColombia(new Date("2026-12-30T03:00:00Z")), "2026-12-29");
  assert.equal(hoyEnColombia(new Date("2026-12-30T05:00:00Z")), "2026-12-30");
});

test("la fecha avanza con su ritmo: día, semana o mes (el 31 va al último día del mes corto)", () => {
  assert.equal(sumarPeriodo("2026-12-31", "diaria"), "2027-01-01");
  assert.equal(sumarPeriodo("2026-12-28", "semanal"), "2027-01-04");
  assert.equal(sumarPeriodo("2027-01-31", "mensual"), "2027-02-28");
  assert.equal(siguienteRevision("2026-12-29", "diaria", "2026-12-29"), "2026-12-30");
  assert.equal(siguienteRevision("2026-12-01", "semanal", "2026-12-29"), "2027-01-05", "sigue siendo martes");
  assert.equal(siguienteRevision("2026-10-31", "mensual", "2027-02-28"), "2027-03-31", "no se queda en el 28");
});

test("una publicación periódica espera su fecha; las demás se revisan siempre", () => {
  assert.equal(vence({ frecuencia: "manual", proximaRevision: null }, "2026-12-29"), true);
  assert.equal(vence({ frecuencia: "semanal", proximaRevision: "2026-12-30" }, "2026-12-29"), false);
  assert.equal(vence({ frecuencia: "semanal", proximaRevision: "2026-12-29" }, "2026-12-29"), true);
  assert.equal(textoFrecuencia("semanal", "2026-12-30"), "cada semana, próxima el 30-12-2026");
  assert.equal(textoFrecuencia("manual", null), "cada vez que se abre la extensión");
});
