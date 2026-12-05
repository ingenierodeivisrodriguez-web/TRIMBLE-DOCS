import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarPorTipo, tipoArchivo, tiposPresentes } from "./explorador";

const items = [
  { tipo: "carpeta", nombre: "Estructura" },
  { tipo: "archivo", nombre: "EST-T2-LOSA.pdf" },
  { tipo: "archivo", nombre: "EST-T2-LOSA.DWG" },
  { tipo: "archivo", nombre: "Torre 2.rvt" },
  { tipo: "archivo", nombre: "Planta piso 3.PDF" },
  { tipo: "archivo", nombre: "léame" },
];

test("cada archivo va a su tipo por la extensión, sin importar mayúsculas", () => {
  assert.equal(tipoArchivo("Planta piso 3.PDF"), "PDF");
  assert.equal(tipoArchivo("EST-T2-LOSA.DWG"), "Planos CAD");
  assert.equal(tipoArchivo("Torre 2.rvt"), "Modelos");
  assert.equal(tipoArchivo("Modelo.ifc"), "Modelos");
  assert.equal(tipoArchivo("foto obra.jpeg"), "Imágenes");
  assert.equal(tipoArchivo("Cantidades.xlsx"), "Office");
  assert.equal(tipoArchivo("léame"), "Otros");
  assert.equal(tipoArchivo("archivo.xyz"), "Otros");
});

test("el filtro ofrece solo los tipos que hay en la carpeta, en orden fijo", () => {
  assert.deepEqual(tiposPresentes(items), ["PDF", "Planos CAD", "Modelos", "Otros"]);
  assert.deepEqual(tiposPresentes([{ tipo: "carpeta", nombre: "a.pdf" }]), [], "folders don't count");
});

test("al filtrar se ven las carpetas y solo los archivos de ese tipo", () => {
  assert.deepEqual(filtrarPorTipo(items, "PDF").map((i) => i.nombre), ["Estructura", "EST-T2-LOSA.pdf", "Planta piso 3.PDF"]);
  assert.equal(filtrarPorTipo(items, "").length, items.length);
});
