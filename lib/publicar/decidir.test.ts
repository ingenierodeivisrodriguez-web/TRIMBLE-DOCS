import { test } from "node:test";
import assert from "node:assert/strict";
import type { PublicarError } from "./errores";
import { SIN_PERMISO } from "./permiso";
import { ADMIN_LAB, ANA, escenario, LUIS, recibir } from "./pruebas/escenario";
import { decidirRevision } from "./revision";
import { Ctx, getActividad, getPublicaciones, PasoArchivo, publicar, sincronizar } from "./service";
import type { Comparacion, PlanSincronizacion } from "./types";

const AMBOS = ["SELVIA", "LAB"];

type Escenario = ReturnType<typeof escenario>;

/** The plan published and copied by someone who belongs to both projects. */
async function copiado(opciones: Parameters<typeof escenario>[0] = {}) {
  const e = escenario(opciones);
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  return e;
}

/** The same, with a change made in the destination (v2) and a new version in the origin (v2). */
async function distinto(opciones: Parameters<typeof escenario>[0] = {}) {
  const e = await copiado(opciones);
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "cambio hecho en la obra");
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  await e.alDia(e.ctx("SELVIA", ANA));
  return e;
}

const archivo = async (e: Escenario) => (await getPublicaciones(e.ctx("LAB", ADMIN_LAB))).publicaciones[0].archivos[0];
const paso = async (c: Ctx, cuerpo: Record<string, unknown>) => (await sincronizar(c, cuerpo)) as PasoArchivo;
const comparar = async (c: Ctx, archivoId: string) => (await sincronizar(c, { paso: "comparar", archivoId })) as Comparacion;
const contenido = (e: Escenario) => {
  const a = e.enCarpeta(e.recibidos)[0];
  return new TextDecoder().decode(a.versiones[a.versiones.length - 1].contenido);
};
const plan = async (c: Ctx) => (await sincronizar(c, { paso: "plan" })) as PlanSincronizacion;

// ---------------------------------------------------------------- fallo 1

test("fallo 1: quien solo está en el origen o solo lee la carpeta del destino no reemplaza (403) y el archivo no cambia", async () => {
  const e = await distinto();
  const a = await archivo(e);
  assert.equal(a.estado, "diferencia");
  const sinPermiso: [string, Ctx][] = [
    ["solo pertenece al origen", e.ctx("SELVIA", LUIS, ["SELVIA"])],
    ["administra el origen, pero no está en el destino", e.ctx("SELVIA", { ...LUIS, isAdmin: true }, ["SELVIA"])],
    ["está en los dos, pero en el destino solo lee la carpeta", e.ctx("LAB", LUIS, AMBOS, { soloLectura: [e.recibidos] })],
    ["lo mismo, abriendo desde el origen", e.ctx("SELVIA", LUIS, AMBOS, { soloLectura: [e.recibidos] })],
    ["está en los dos, pero en el destino no ve la carpeta", e.ctx("LAB", LUIS, AMBOS, { ocultas: [e.recibidos] })],
  ];
  for (const [quien, c] of sinPermiso) {
    for (const que of ["reemplazar", "conservar"]) {
      await assert.rejects(
        () => paso(c, { paso: que, archivoId: a.id, siVersion: a.diferenciaVersionId }),
        (err: PublicarError) => err.status === 403 && err.message === SIN_PERMISO,
        `${que}: ${quien}`
      );
    }
    assert.equal((await comparar(c, a.id)).puedeDecidir, false, quien);
  }
  assert.equal(e.enCarpeta(e.recibidos)[0].versiones.length, 2, "nadie lo cambió");
  assert.equal(contenido(e), "cambio hecho en la obra");
  assert.equal((await archivo(e)).estado, "diferencia");
});

test("fallo 1: con acceso completo en la carpeta del destino, o administrando el destino, sí se reemplaza", async () => {
  const casos: [string, (e: Escenario) => Ctx][] = [
    ["acceso completo en la carpeta", (e) => e.ctx("LAB", LUIS)],
    ["acceso completo, abriendo desde el origen", (e) => e.ctx("SELVIA", LUIS)],
    ["administra el destino", (e) => e.ctx("LAB", ADMIN_LAB)],
    ["administra el destino y abre desde el origen", (e) => e.ctx("SELVIA", ANA, AMBOS, { adminDe: ["LAB"] })],
  ];
  for (const [quien, hacer] of casos) {
    const e = await distinto();
    const a = await archivo(e);
    const c = hacer(e);
    assert.equal((await comparar(c, a.id)).puedeDecidir, true, quien);
    const r = await paso(c, { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId });
    assert.equal(r.ok, true, `${quien}: ${r.mensaje}`);
    assert.equal(contenido(e), "plano versión 2", quien);
    assert.equal((await archivo(e)).estado, "al-dia", quien);
    const [ultima] = (await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas;
    assert.equal(ultima.accion, "reemplazar");
    assert.equal(ultima.usuario, c.caller.name, "queda quien lo decidió");
  }
});

test("fallo 1: quien administra el destino decide aunque la carpeta le aparezca de solo lectura; si Trimble no lo deja subir, el archivo no cambia", async () => {
  const e = await distinto();
  const a = await archivo(e);
  const c = e.ctx("LAB", ADMIN_LAB, AMBOS, { soloLectura: [e.recibidos] });
  assert.equal((await comparar(c, a.id)).puedeDecidir, true);
  const r = await paso(c, { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId }).catch((err: Error) => ({ ok: false, mensaje: err.message }));
  assert.equal(r.ok, false);
  assert.match(r.mensaje, /tu usuario no puede escribir ahí/);
  assert.deepEqual([contenido(e), (await archivo(e)).estado], ["cambio hecho en la obra", "diferencia"]);
  assert.equal((await paso(c, { paso: "conservar", archivoId: a.id, siVersion: a.diferenciaVersionId })).ok, true);
});

test("quien solo está en el destino puede conservar su versión, pero no reemplazarla: no ve el origen", async () => {
  const e = await distinto();
  const a = await archivo(e);
  const c = e.ctx("LAB", LUIS, ["LAB"]);
  const antes = await comparar(c, a.id);
  assert.deepEqual([antes.puedeDecidir, antes.puedeCopiar], [true, false]);
  assert.equal(antes.origen?.versionId, a.diferenciaOrigenVersionId, "del origen se sabe la versión que se vio");
  await assert.rejects(
    () => paso(c, { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId }),
    (err: PublicarError) => err.status === 403 && /no perteneces al proyecto origen/.test(err.message)
  );
  assert.equal(contenido(e), "cambio hecho en la obra");
  assert.equal((await archivo(e)).estado, "diferencia");
  assert.equal((await paso(c, { paso: "conservar", archivoId: a.id, siVersion: a.diferenciaVersionId })).ok, true);
  assert.equal((await archivo(e)).estado, "conservado");
  assert.equal((await comparar(e.ctx("LAB", ANA), a.id)).puedeCopiar, true, "quien está en los dos sí puede");
});

test("fallo 1: cuenta el permiso de la subcarpeta donde está el archivo, no el de la carpeta publicada", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "carpeta", id: e.planos }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  const planos = e.subcarpeta(e.recibidos, "Planos")!;
  const detalles = e.subcarpeta(planos.id, "Detalles")!;
  e.nube.sembrarArchivo(detalles.id, "DET-01.pdf", "cambiado en la obra");
  await e.alDia(e.ctx("SELVIA", ANA));
  const a = (await getPublicaciones(e.ctx("LAB", ADMIN_LAB))).publicaciones[0].archivos.find((x) => x.nombre === "DET-01.pdf")!;
  assert.equal(a.estado, "diferencia");
  for (const permisos of [{ soloLectura: [detalles.id] }, { ocultas: [detalles.id] }]) {
    await assert.rejects(() => paso(e.ctx("LAB", LUIS, AMBOS, permisos), { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId }), { status: 403 });
  }
  assert.equal((await paso(e.ctx("LAB", LUIS), { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId })).ok, true);
});

// ---------------------------------------------------------------- fallo 2

test("fallo 2: si el destino vuelve a cambiar (v2 → v3), el primer Reemplazar responde 409 con las versiones nuevas y el segundo queda al día", async () => {
  const e = await distinto();
  const c = e.ctx("LAB", ADMIN_LAB);
  const antes = await archivo(e);
  const id = e.enCarpeta(e.recibidos)[0].id;
  assert.equal(antes.diferenciaVersionId, `${id}-v2`);
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "otro cambio de la obra");
  let nueva: Comparacion | undefined;
  await assert.rejects(
    () => paso(c, { paso: "reemplazar", archivoId: antes.id, siVersion: antes.diferenciaVersionId }),
    (err: PublicarError) => {
      nueva = err.datos as Comparacion;
      return err.status === 409 && err.message === "El archivo volvió a cambiar en el destino. Revisa la versión nueva y confirma de nuevo.";
    }
  );
  assert.equal(contenido(e), "otro cambio de la obra", "el primer clic no pisa nada");
  assert.equal(nueva!.destino?.versionId, `${id}-v3`);
  assert.equal(nueva!.destino?.revision, 3);
  assert.equal(nueva!.origen?.revision, 2);
  assert.equal(nueva!.puedeDecidir, true);
  const registro = await archivo(e);
  assert.equal(registro.diferenciaVersionId, `${id}-v3`, "el registro queda con la versión real");
  assert.equal(registro.estado, "diferencia");
  const r = await paso(c, { paso: "reemplazar", archivoId: antes.id, siVersion: nueva!.destino!.versionId });
  assert.equal(r.ok, true, r.mensaje);
  assert.equal(contenido(e), "plano versión 2");
  assert.equal((await archivo(e)).estado, "al-dia");
});

test("fallo 2: si cambia justo mientras se sube (Trimble lo rechaza), también queda para decidir con la versión nueva", async () => {
  const e = await distinto({ sinCopiaTrimble: true });
  const a = await archivo(e);
  const c = e.ctx("LAB", ADMIN_LAB);
  // Someone uploads another version between the check and the upload.
  const abrir = c.deps.abrir;
  let cambiado = false;
  const cliente = c.deps.aqui.cliente;
  c.deps.aqui = {
    ...c.deps.aqui,
    cliente: {
      async pedir(metodo, ruta, o) {
        if (!cambiado && metodo === "POST" && ruta.startsWith("/files/fs/upload")) {
          cambiado = true;
          e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "cambio de último momento");
        }
        return cliente.pedir(metodo, ruta, o);
      },
    },
  };
  c.deps.abrir = abrir;
  await assert.rejects(() => paso(c, { paso: "reemplazar", archivoId: a.id, siVersion: a.diferenciaVersionId }), { status: 409, code: "destino-cambio" });
  assert.equal(contenido(e), "cambio de último momento");
  const despues = await archivo(e);
  assert.equal(despues.estado, "diferencia");
  assert.equal(despues.diferenciaVersionId, `${e.enCarpeta(e.recibidos)[0].id}-v3`, "se puede decidir otra vez");
});

test("fallo 2: cada revisión deja anotada la versión que hay en el destino", async () => {
  const e = await distinto();
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "otro cambio de la obra");
  const p = await plan(e.ctx("SELVIA", ANA));
  assert.equal(p.diferencias, 1);
  assert.equal((await archivo(e)).diferenciaVersionId, `${e.enCarpeta(e.recibidos)[0].id}-v3`);
});

// ---------------------------------------------------------------- fallo 3

test("fallo 3: una copia «Al día» que alguien edita en el destino pasa a «Distinto en el destino» sin versión nueva en el origen", async () => {
  const e = await copiado();
  assert.equal((await archivo(e)).estado, "al-dia");
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "cambio hecho en la obra");
  const r = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(r.plan.tareas.length, 0);
  assert.equal(r.plan.diferencias, 1);
  const a = await archivo(e);
  assert.equal(a.estado, "diferencia");
  assert.equal(a.diferenciaVersionId, `${e.enCarpeta(e.recibidos)[0].id}-v2`, "queda la versión que se vio");
  assert.equal(contenido(e), "cambio hecho en la obra");
  const [ultima] = (await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas;
  assert.equal(ultima.accion, "diferencia");
  await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal((await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas.filter((x) => x.accion === "diferencia").length, 1, "no se anota en cada revisión");
});

test("fallo 3: una copia «Al día» que alguien borra en el destino pasa a «Falta en el destino», no se copia sola y sale en los avisos", async () => {
  const e = await copiado();
  e.nube.quitarArchivo(e.enCarpeta(e.recibidos)[0].id);
  const r = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(r.plan.tareas.length, 0);
  assert.equal(r.plan.faltan, 1);
  assert.match(r.plan.avisos[0], /“EST-001\.pdf” falta en el destino/);
  assert.equal((await archivo(e)).estado, "falta");
  assert.equal(e.enCarpeta(e.recibidos).length, 0, "no se copió solo");
  assert.equal((await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas[0].accion, "falta");
  // Not even when the origin has a new version.
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  const otra = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(otra.plan.tareas.length, 0);
  assert.equal(otra.plan.faltan, 1);
  assert.equal(e.enCarpeta(e.recibidos).length, 0);
  assert.equal((await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas.filter((x) => x.accion === "falta").length, 1);
});

test("fallo 3: volver a copiar lo que falta es una decisión de alguien con permiso en la carpeta", async () => {
  const e = await copiado();
  e.nube.quitarArchivo(e.enCarpeta(e.recibidos)[0].id);
  await e.alDia(e.ctx("SELVIA", ANA));
  const a = await archivo(e);
  await assert.rejects(() => paso(e.ctx("SELVIA", LUIS, ["SELVIA"]), { paso: "recopiar", archivoId: a.id }), { status: 403, message: SIN_PERMISO });
  assert.equal((await paso(e.ctx("SELVIA", ANA), { paso: "copiar", archivoId: a.id })).ok, false, "el paso automático no la copia");
  assert.equal(e.enCarpeta(e.recibidos).length, 0);
  const r = await paso(e.ctx("LAB", LUIS), { paso: "recopiar", archivoId: a.id });
  assert.equal(r.ok, true, r.mensaje);
  assert.equal(e.enCarpeta(e.recibidos).length, 1);
  assert.equal((await archivo(e)).estado, "al-dia");
  assert.equal((await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas[0].accion, "recopiar");
});

test("fallo 3: si el destino no se puede leer, no se dice que falte nada", async () => {
  const e = await copiado();
  const c = e.ctx("LAB", ADMIN_LAB);
  const cliente = c.deps.aqui.cliente;
  c.deps.aqui = { ...c.deps.aqui, cliente: { pedir: (m, r, o) => (r.endsWith("/items") ? Promise.resolve({ estado: 503, cuerpo: {} }) : cliente.pedir(m, r, o)) } };
  const p = await plan(c);
  assert.equal(p.faltan, 0);
  assert.match(p.avisos[0], /no se pudo revisar lo que hay en el destino/);
  assert.equal((await archivo(e)).estado, "al-dia");
});

test("fallo 3: borrar la carpeta completa en el destino deja una sola línea en la actividad", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "carpeta", id: e.planos }], nota: "" });
  e.nube.sembrarArchivo(e.planos, "EST-002.pdf", "otro plano");
  await e.alDia(e.ctx("SELVIA", ANA));
  const planos = e.subcarpeta(e.recibidos, "Planos")!;
  for (const c of [e.subcarpeta(planos.id, "Detalles")!, planos]) {
    e.enCarpeta(c.id).forEach((a) => e.nube.quitarArchivo(a.id));
    e.nube.carpetas.delete(c.id);
  }
  const r = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(r.plan.faltan, 3);
  assert.match(r.plan.avisos[0], /3 archivos faltan en el destino/);
  const faltas = (await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas.filter((x) => x.accion === "falta");
  assert.deepEqual(faltas.map((x) => x.nombre).sort(), ["Detalles (carpeta)", "Planos (carpeta)"]);
  const a = (await getPublicaciones(e.ctx("LAB", ADMIN_LAB))).publicaciones[0].archivos[0];
  const intento = await paso(e.ctx("LAB", ADMIN_LAB), { paso: "recopiar", archivoId: a.id });
  assert.equal(intento.ok, false);
  assert.match(intento.mensaje, /ya no está en el destino/);
});

// ---------------------------------------------------------------- conservar

test("conservar deja la versión del destino, queda en la actividad y se vuelve a preguntar solo con otra versión del origen", async () => {
  const e = await distinto();
  const c = e.ctx("LAB", LUIS);
  const a = await archivo(e);
  const vista = await comparar(c, a.id);
  const r = await paso(c, { paso: "conservar", archivoId: a.id, siVersion: vista.destino!.versionId, origenVisto: vista.origen!.versionId });
  assert.equal(r.ok, true, r.mensaje);
  assert.equal((await archivo(e)).estado, "conservado");
  assert.equal(contenido(e), "cambio hecho en la obra");
  const [ultima] = (await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas;
  assert.equal(ultima.accion, "conservar");
  assert.equal(ultima.usuario, "Luis Pérez");
  const igual = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(igual.plan.tareas.length + igual.plan.diferencias, 0, "ya está decidido");
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 3");
  const otra = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(otra.plan.tareas.length, 0, "nunca se pisa lo que la persona conservó");
  assert.equal(otra.plan.diferencias, 1);
  assert.equal(contenido(e), "cambio hecho en la obra");
  assert.match((await archivo(e)).mensaje, /en el origen hay una nueva \(versión 3\)/);
});

test("conservar una versión que ya cambió responde 409; y si el origen cambió después de mirarlo, se vuelve a preguntar", async () => {
  const e = await distinto();
  const c = e.ctx("LAB", ADMIN_LAB);
  const a = await archivo(e);
  const vista = await comparar(c, a.id);
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "otro cambio de la obra");
  await assert.rejects(() => paso(c, { paso: "conservar", archivoId: a.id, siVersion: vista.destino!.versionId }), { status: 409 });
  const otra = await comparar(c, a.id);
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 3");
  assert.equal((await paso(c, { paso: "conservar", archivoId: a.id, siVersion: otra.destino!.versionId, origenVisto: otra.origen!.versionId })).ok, true);
  assert.equal((await plan(e.ctx("SELVIA", ANA))).diferencias, 1, "la versión 3 no se había visto");
});

// ---------------------------------------------------------------- the pure rule

test("la revisión decide según lo que hay en el origen y en el destino", () => {
  const s = (estado: Parameters<typeof decidirRevision>[0]["estado"], x: Partial<Parameters<typeof decidirRevision>[0]> = {}) => ({ estado, origenVersionId: "o1", destinoFileId: "f", destinoVersionId: "d1", diferenciaVersionId: null, ...x });
  assert.equal(decidirRevision(s("al-dia"), "o1", { versionId: "d1" }), "nada");
  assert.equal(decidirRevision(s("al-dia"), "o2", { versionId: "d1" }), "copiar");
  assert.equal(decidirRevision(s("al-dia"), "o1", { versionId: "d2" }), "comparar");
  assert.equal(decidirRevision(s("al-dia"), "o2", null), "falta");
  assert.equal(decidirRevision(s("falta"), "o1", null), "sigue-falta");
  assert.equal(decidirRevision(s("falta"), "o1", { versionId: "d1" }), "volvio");
  assert.equal(decidirRevision(s("diferencia", { diferenciaVersionId: "d2" }), "o1", { versionId: "d2" }), "espera");
  assert.equal(decidirRevision(s("diferencia", { diferenciaVersionId: "d2" }), "o1", { versionId: "d3" }), "comparar");
  assert.equal(decidirRevision(s("diferencia", { destinoFileId: null, destinoVersionId: null, diferenciaVersionId: "d2" }), "o1", null), "copiar", "nunca se había copiado y ya no hay conflicto");
  assert.equal(decidirRevision(s("conservado"), "o1", { versionId: "d9" }), "nada");
  assert.equal(decidirRevision(s("conservado"), "o2", { versionId: "d9" }), "preguntar-otra-vez");
  assert.equal(decidirRevision(s("pendiente", { origenVersionId: null, destinoFileId: null, destinoVersionId: null }), "o1", null), "copiar");
});
