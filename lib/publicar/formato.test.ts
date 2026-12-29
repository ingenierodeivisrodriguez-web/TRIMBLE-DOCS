import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrarActividad, proyectoDeEnlace, resumenRevision, textoConteo, versiones, type Revision } from "./formato";
import type { ArchivoSeguido, EntradaActividad } from "./types";

const entrada = (x: Partial<EntradaActividad>): EntradaActividad => ({
  id: 1,
  creado: "2026-10-28T15:00:00.000Z",
  origenProyecto: "O",
  destinoProyecto: "D",
  origenNombre: "Selvia",
  destinoNombre: "Laboratorio",
  publicacionId: null,
  accion: "publicar",
  usuario: "Ana Ruiz",
  usuarioId: "u1",
  nombre: "EST-001 Cimentación.pdf",
  versionOrigen: null,
  versionDestino: null,
  nota: "",
  resultado: "ok",
  ...x,
});

test("el enlace de un proyecto de Trimble o su id dan el id; otro texto no", () => {
  assert.equal(proyectoDeEnlace("https://web.connect.trimble.com/projects/BUJGfcZ3AEI/data/folder/x"), "BUJGfcZ3AEI");
  assert.equal(proyectoDeEnlace("  BUJGfcZ3AEI "), "BUJGfcZ3AEI");
  assert.equal(proyectoDeEnlace("Laboratorio de pruebas"), null);
});

test("la actividad se filtra por acción y por texto, sin importar tildes ni mayúsculas", () => {
  const lista = [entrada({ id: 1 }), entrada({ id: 2, accion: "actualizar", usuario: "Luis Pérez", nota: "Actualización automática – versión 2 del origen." })];
  assert.deepEqual(filtrarActividad(lista, { accion: "actualizar" }).map((e) => e.id), [2]);
  assert.deepEqual(filtrarActividad(lista, { texto: "perez" }).map((e) => e.id), [2]);
  assert.deepEqual(filtrarActividad(lista, { texto: "cimentacion" }).map((e) => e.id), [1, 2]);
  assert.deepEqual(filtrarActividad(lista, { texto: "laboratorio", accion: "publicar" }).map((e) => e.id), [1]);
});

test("el conteo de archivos y las versiones se escriben en palabras", () => {
  const a = (estado: ArchivoSeguido["estado"]) => ({ estado }) as ArchivoSeguido;
  assert.equal(textoConteo([a("al-dia"), a("al-dia"), a("diferencia")]), "2 al día · 1 distinto en el destino");
  assert.equal(textoConteo([]), "");
  assert.equal(versiones(14, 3), "v14 → v3");
  assert.equal(versiones(null, null), "");
});

test("la franja no dice «Todo al día» si hay avisos, errores, decisiones o copias que faltan", () => {
  const r: Revision = { cuando: "23-12-2026 21:30", revisadas: 4, copiados: 0, errores: [], avisos: [], conAvisos: 0, sinUsuario: 0 };
  const nada = { porDecidir: 0, faltan: 0 };
  assert.deepEqual(resumenRevision(r, nada), { tono: "ok", texto: "Todo al día · Revisado el 23-12-2026 21:30" });
  assert.equal(resumenRevision(r, { porDecidir: 2, faltan: 0 }).texto, "2 archivos distintos esperan decisión · Revisado el 23-12-2026 21:30");
  assert.equal(resumenRevision(r, { porDecidir: 0, faltan: 1 }).texto, "1 archivo falta en el destino · Revisado el 23-12-2026 21:30");
  const avisos = resumenRevision({ ...r, avisos: ["a", "b"], conAvisos: 2, sinUsuario: 1 }, nada);
  assert.deepEqual(avisos, { tono: "aviso", texto: "Revisado el 23-12-2026 21:30 · 2 publicaciones con avisos · 1 sin usuario en ambos proyectos" });
  assert.equal(resumenRevision({ ...r, errores: ["x"] }, nada).tono, "error");
  assert.equal(resumenRevision({ ...r, copiados: 3 }, nada).texto, "3 versiones copiadas · Revisado el 23-12-2026 21:30");
  assert.match(resumenRevision({ ...r, revisadas: 0 }, nada).texto, /^No hay publicaciones activas/);
});
