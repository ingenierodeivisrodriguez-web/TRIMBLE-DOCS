import { test } from "node:test";
import assert from "node:assert/strict";
import { archivosPorDecidir, botonDe, contenido, csvActividad, enviadasDesde, estadoDe, filtrarActividad, listar, persona, resumenRevision, rutaCorta, textoConteo, textoRitmo, versiones, type Revision } from "./formato";
import type { ArchivoSeguido, EntradaActividad, EstadoArchivo, PublicacionInfo } from "./types";

const archivo = (estado: EstadoArchivo, nombre = "EST-001.pdf", subcarpeta = "") => ({ id: nombre + estado, estado, nombre, subcarpeta }) as ArchivoSeguido;
const publicacion = (x: Partial<PublicacionInfo>): PublicacionInfo =>
  ({ id: "p1", estado: "activa", modo: "mantener", tipo: "carpeta", nombre: "Planos", ruta: "Selvia / Planos", origenNombre: "Selvia", destinoNombre: "Laboratorio", carpetaDestinoRuta: "Laboratorio / Obra", destinoCarpetaRuta: "", proposito: null, archivos: [], ...x }) as PublicacionInfo;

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

test("la actividad se filtra por acción, proyecto, sentido y texto, sin importar tildes ni mayúsculas", () => {
  const lista = [
    entrada({ id: 1 }),
    entrada({ id: 2, accion: "actualizar", usuario: "Luis Pérez", nota: "Actualización automática" }),
    entrada({ id: 3, origenProyecto: "T", origenNombre: "Torre B", destinoProyecto: "O", destinoNombre: "Selvia" }),
  ];
  const ids = (f: Partial<Parameters<typeof filtrarActividad>[1]>) => filtrarActividad(lista, { aqui: "O", ...f }).map((e) => e.id);
  assert.deepEqual(ids({}), [1, 2, 3]);
  assert.deepEqual(ids({ accion: "actualizar" }), [2]);
  assert.deepEqual(ids({ texto: "perez" }), [2]);
  assert.deepEqual(ids({ texto: "cimentacion", grupo: "enviados" }), [1, 2]);
  assert.deepEqual(ids({ grupo: "recibidos" }), [3]);
  assert.deepEqual(ids({ proyecto: "D" }), [1, 2]);
});

test("«Por decidir» deja solo lo que todavía espera, una vez por archivo", () => {
  const pubs = [publicacion({ archivos: [archivo("diferencia", "A.dwg", "Detalles"), archivo("al-dia", "B.dwg")] }), publicacion({ id: "p2", estado: "detenida", archivos: [archivo("diferencia", "C.dwg")] })];
  const esperan = archivosPorDecidir(pubs);
  assert.deepEqual([...esperan], ["p1|Detalles/A.dwg"]);
  const d = (id: number, publicacionId: string, nombre: string) => entrada({ id, publicacionId, nombre, accion: "diferencia" });
  const lista = [d(5, "p1", "Detalles/A.dwg"), d(4, "p1", "Detalles/A.dwg"), d(3, "p1", "B.dwg"), d(2, "p2", "C.dwg"), entrada({ id: 1, publicacionId: "p1", nombre: "Detalles/A.dwg", accion: "copiar" })];
  assert.deepEqual(filtrarActividad(lista, { aqui: "O", grupo: "por-decidir", esperan }).map((e) => e.id), [5]);
});

test("el CSV abre en Excel en español y ninguna celda se vuelve fórmula", () => {
  const csv = csvActividad([entrada({ usuario: "Ana Ruiz (ana@obra.co)", nombre: "=HYPERLINK(1)", nota: 'Coordinación; "nivel 2"', versionOrigen: 4, versionDestino: 3 })]);
  const [titulos, fila] = csv.split("\r\n");
  assert.ok(titulos.startsWith("\uFEFFFecha;Usuario;Correo;Qué pasó;Documento"));
  assert.equal(fila, "28-10-2026 10:00;Ana Ruiz;ana@obra.co;Publicado;'=HYPERLINK(1);v4;v3;Selvia;Laboratorio;\"Coordinación; \"\"nivel 2\"\"\"");
});

test("una publicación dice primero lo que hay que atender, y «Al día» solo si todo está resuelto", () => {
  const de = (x: Partial<PublicacionInfo>) => estadoDe(publicacion(x)).texto;
  assert.equal(de({ archivos: [] }), "Pendiente");
  assert.equal(de({ archivos: [archivo("al-dia"), archivo("conservado")] }), "Al día");
  assert.equal(de({ archivos: [archivo("al-dia"), archivo("pendiente")] }), "Pendiente");
  assert.equal(de({ archivos: [archivo("error"), archivo("diferencia")] }), "Por decidir");
  assert.equal(de({ archivos: [archivo("al-dia"), archivo("falta")] }), "Falta en destino");
  assert.equal(de({ archivos: [archivo("retirado")] }), "Retirado en origen");
  assert.equal(de({ estado: "detenida", archivos: [archivo("al-dia")] }), "Pausado");
  assert.equal(de({ estado: "detenida", modo: "una-vez", archivos: [archivo("al-dia")] }), "Copiado una vez");
});

test("la tarjeta de publicaciones solo lleva lo que este proyecto envía, nunca lo que recibe", () => {
  const pubs = [publicacion({ id: "sale", origenProyecto: "LAB", destinoProyecto: "MP" }), publicacion({ id: "llega", origenProyecto: "MP", destinoProyecto: "LAB" })];
  assert.deepEqual(enviadasDesde(pubs, "LAB").map((p) => p.id), ["sale"]);
  assert.deepEqual(enviadasDesde([pubs[1]], "LAB"), []);
});

test("«Dejar de actualizar» sale solo en lo que se mantiene al día; en pausa, «Reanudar»; y cada fila dice su frecuencia", () => {
  const boton = (x: Partial<PublicacionInfo>) => botonDe(publicacion({ archivos: [archivo("al-dia")], ...x }))?.texto ?? null;
  assert.equal(boton({ frecuencia: "semanal" }), "Dejar de actualizar");
  assert.equal(boton({ frecuencia: "manual" }), "Dejar de actualizar");
  assert.equal(boton({ estado: "detenida", frecuencia: "semanal" }), "Reanudar");
  assert.equal(boton({ modo: "una-vez", archivos: [archivo("pendiente")] }), null);
  assert.equal(boton({ modo: "una-vez", archivos: [archivo("error")] }), null);
  assert.equal(boton({ modo: "una-vez", estado: "detenida" }), "Mantener al día");
  assert.equal(boton({ estado: "retirada" }), null);
  const ritmo = (x: Partial<PublicacionInfo>) => textoRitmo(publicacion(x));
  assert.deepEqual([ritmo({ frecuencia: "diaria" }), ritmo({ frecuencia: "semanal" }), ritmo({ frecuencia: "mensual" }), ritmo({ frecuencia: "manual" }), ritmo({ modo: "una-vez", frecuencia: "manual" })], ["Cada día", "Cada semana", "Cada mes", "Al abrir la extensión", "Solo una vez"]);
});

test("la lista muestra publicaciones o, para lo que hay que atender, sus archivos; lo pausado no pide decisiones", () => {
  const pubs = [
    publicacion({ archivos: [archivo("diferencia", "Plano N2.dwg"), archivo("al-dia", "Vigas.dwg")] }),
    publicacion({ id: "p2", nombre: "Muros", proposito: "coordinacion", archivos: [archivo("al-dia", "Muros.dwg")] }),
    publicacion({ id: "p3", estado: "detenida", archivos: [archivo("diferencia", "Viejo.dwg")] }),
    publicacion({ id: "p4", estado: "retirada", archivos: [archivo("retirado", "Quitado.dwg")] }),
    publicacion({ id: "p5", estado: "detenida", modo: "una-vez", archivos: [archivo("al-dia", "Unico.dwg")] }),
  ];
  const ids = (f: Parameters<typeof listar>[1], t = "") => listar(pubs, f, t).publicaciones.map((p) => p.id);
  const nombres = (f: Parameters<typeof listar>[1], t = "") => listar(pubs, f, t).archivos?.map((x) => x.archivo.nombre);
  assert.deepEqual(ids("todos"), ["p1", "p2", "p3", "p4", "p5"]);
  assert.deepEqual(ids("todos", "coordinación"), ["p2"]);
  assert.deepEqual(ids("todos", "vigas"), ["p1"]);
  assert.deepEqual(ids("al-dia"), ["p2"]);
  assert.deepEqual(ids("pausado"), ["p3"], "una copia única terminada no está en pausa");
  assert.deepEqual(nombres("por-decidir"), ["Plano N2.dwg"]);
  assert.deepEqual(nombres("por-decidir", "muros"), []);
  assert.deepEqual(nombres("retirado"), ["Quitado.dwg"]);
});

test("el contenido, la persona, las rutas y las versiones se escriben en palabras", () => {
  assert.equal(contenido(publicacion({ tipo: "archivo", nombre: "CIRCUITOS TR2.rvt" })), "1 archivo (CIRCUITOS TR2.rvt)");
  assert.equal(contenido(publicacion({ archivos: [archivo("al-dia", "A"), archivo("al-dia", "B", "Detalles/Acero"), archivo("retirado", "C", "Otra")] })), "Planos: 3 carpetas - 2 archivos");
  assert.equal(contenido(publicacion({ archivos: [archivo("al-dia", "A")] })), "Planos: 1 carpeta - 1 archivo");
  assert.equal(textoConteo([archivo("al-dia"), archivo("al-dia"), archivo("diferencia")]), "2 al día · 1 por decidir");
  assert.equal(textoConteo([]), "");
  assert.deepEqual(persona("Ana Ruiz (ana@obra.co)"), { nombre: "Ana Ruiz", correo: "ana@obra.co" });
  assert.deepEqual(persona("Revisión automática"), { nombre: "Revisión automática", correo: "" });
  assert.equal(rutaCorta("Laboratorio / Obra / Planos"), "/Obra/Planos");
  assert.equal(rutaCorta("Laboratorio"), "/");
  assert.equal(versiones(14, 3), "v14 → v3");
  assert.equal(versiones(1, null), "v1 → -");
  assert.equal(versiones(null, null), "");
});

test("la franja no dice «Todo al día» si hay avisos, errores, decisiones o copias que faltan", () => {
  const r: Revision = { cuando: "23-12-2026 21:30", revisadas: 4, copiados: 0, errores: [], avisos: [], conAvisos: 0, sinUsuario: 0 };
  const nada = { porDecidir: 0, faltan: 0 };
  assert.deepEqual(resumenRevision(r, nada), { tono: "ok", texto: "Todo al día · Revisado el 23-12-2026 21:30" });
  assert.equal(resumenRevision(r, { porDecidir: 2, faltan: 0 }).texto, "2 archivos distintos esperan decisión · Revisado el 23-12-2026 21:30");
  assert.equal(resumenRevision(r, { porDecidir: 0, faltan: 1 }).texto, "1 archivo falta en el destino · Revisado el 23-12-2026 21:30");
  const avisos = resumenRevision({ ...r, avisos: ["a", "b"], conAvisos: 2, sinUsuario: 1 }, nada);
  assert.deepEqual(avisos, { tono: "aviso", texto: "Revisado el 23-12-2026 21:30 · 2 publicaciones con avisos · 1 espera a alguien que esté en los dos proyectos" });
  assert.equal(resumenRevision({ ...r, errores: ["x"] }, nada).tono, "error");
  assert.equal(resumenRevision({ ...r, copiados: 3 }, nada).texto, "3 versiones copiadas · Revisado el 23-12-2026 21:30");
  assert.match(resumenRevision({ ...r, revisadas: 0 }, nada).texto, /^No hay publicaciones activas/);
});
