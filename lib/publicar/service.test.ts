import { test } from "node:test";
import assert from "node:assert/strict";
import { TrimbleApiError } from "../trimbleApi";
import type { PublicarError } from "./errores";
import { ADMIN_LAB, ANA, escenario, LUIS, recibir } from "./pruebas/escenario";
import { cambiarEstado, Ctx, getActividad, getPublicaciones, getRecepciones, guardarRecepcion, desactivarRecepcion, PasoArchivo, publicar, recepcionHacia, sincronizar } from "./service";
import type { PlanSincronizacion } from "./types";

test("solo un administrador del destino define la carpeta de recepción, y queda en la actividad", async () => {
  const e = escenario();
  await assert.rejects(() => guardarRecepcion(e.ctx("LAB", ANA), { origen: "SELVIA", carpetaId: e.recibidos }), /Solo un administrador/);
  const r = await recibir(e);
  assert.equal(r.recepciones.length, 1);
  assert.equal(r.recepciones[0].carpetaRuta, "Laboratorio / Recibidos");
  assert.equal(r.recepciones[0].origenNombre, "Selvia");
  const { entradas } = await getActividad(e.ctx("LAB", ANA), {});
  assert.equal(entradas[0].accion, "recepcion");
  assert.match(entradas[0].nota, /Laboratorio \/ Recibidos/);
});

test("publicar un archivo lo copia directo en la carpeta de recepción, con la nota en la actividad", async () => {
  const e = escenario();
  await recibir(e);
  const desde = await recepcionHacia(e.ctx("SELVIA", ANA), "LAB");
  assert.equal(desde.recepcion?.carpetaRuta, "Laboratorio / Recibidos");
  const r = await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "Para coordinación de estructura" });
  assert.equal(r.publicadas.length, 1);
  const { plan, pasos } = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(plan.tareas.length, 1);
  assert.equal(pasos[0].ok, true, pasos[0].mensaje);
  const copiados = e.enCarpeta(e.recibidos);
  assert.equal(copiados.length, 1);
  assert.equal(copiados[0].name, "EST-001.pdf");
  assert.equal(copiados[0].versiones.length, 1);
  const { entradas } = await getActividad(e.ctx("LAB", ADMIN_LAB), {});
  const [copia, publicada] = entradas;
  assert.equal(publicada.accion, "publicar");
  assert.equal(publicada.nota, "Para coordinación de estructura");
  assert.equal(publicada.usuario, "Ana Ruiz");
  assert.equal(copia.accion, "copiar");
  assert.equal(copia.versionOrigen, 1);
  assert.equal(copia.versionDestino, 1);
  const pubs = await getPublicaciones(e.ctx("LAB", ADMIN_LAB));
  assert.equal(pubs.publicaciones[0].archivos[0].estado, "al-dia");
});

test("una versión nueva en el origen llega como versión nueva del mismo archivo en el destino", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  // Opened from the destination by someone who belongs to both projects.
  const { plan, pasos } = await e.alDia(e.ctx("LAB", ADMIN_LAB));
  assert.equal(plan.tareas[0].motivo, "version");
  assert.equal(pasos[0].ok, true, pasos[0].mensaje);
  const [a] = e.enCarpeta(e.recibidos);
  assert.equal(a.versiones.length, 2);
  assert.equal(new TextDecoder().decode(a.versiones[1].contenido), "plano versión 2");
  const { entradas } = await getActividad(e.ctx("SELVIA", ANA), {});
  assert.equal(entradas[0].accion, "actualizar");
  assert.equal(entradas[0].nota, "Actualización automática – versión 2 del origen.");
  assert.equal(entradas[0].usuario, "Admin Laboratorio");
  const otra = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(otra.plan.tareas.length, 0, "al día: no hay nada que copiar");
});

test("sin carpeta de recepción la publicación espera, y se copia cuando el administrador la define", async () => {
  const e = escenario();
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const antes = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(antes.plan.tareas.length, 0);
  assert.match(antes.plan.avisos[0], /espera que un administrador de Laboratorio defina la carpeta de recepción/);
  await recibir(e);
  const despues = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(despues.pasos[0].ok, true);
  assert.equal(e.enCarpeta(e.recibidos).length, 1);
});

test("una carpeta publicada llega como carpeta en la recepción, con sus subcarpetas y los archivos nuevos", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "carpeta", id: e.planos }], nota: "Carpeta de planos" });
  const { pasos } = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(pasos.length, 2);
  assert.ok(pasos.every((p) => p.ok));
  const planosDestino = e.subcarpeta(e.recibidos, "Planos")!;
  assert.ok(planosDestino);
  assert.deepEqual(e.enCarpeta(planosDestino.id).map((a) => a.name), ["EST-001.pdf"]);
  const detallesDestino = e.subcarpeta(planosDestino.id, "Detalles")!;
  assert.deepEqual(e.enCarpeta(detallesDestino.id).map((a) => a.name), ["DET-01.pdf"]);
  e.nube.sembrarArchivo(e.detalles, "DET-02.pdf", "detalle 2");
  const otra = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(otra.plan.tareas.length, 1);
  assert.equal(otra.plan.tareas[0].subcarpeta, "Detalles");
  assert.deepEqual(e.enCarpeta(detallesDestino.id).map((a) => a.name).sort(), ["DET-01.pdf", "DET-02.pdf"]);
  assert.equal([...e.nube.carpetas.values()].filter((c) => c.name === "Planos").length, 2, "una en el origen y una en el destino");
});

test("un cambio hecho en el destino no se pisa: queda como diferencia hasta que alguien lo reemplace", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "cambio hecho en la obra");
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  const { pasos } = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(pasos[0].ok, false);
  assert.equal(pasos[0].diferencia, true);
  assert.match(pasos[0].mensaje, /No se reemplaza sin confirmación/);
  const [a] = e.enCarpeta(e.recibidos);
  assert.equal(a.versiones.length, 2, "quedó el cambio de la obra");
  const otra = await e.alDia(e.ctx("SELVIA", ANA));
  assert.equal(otra.plan.tareas.length, 0);
  assert.equal(otra.plan.diferencias, 1);
  const [seguido] = (await getPublicaciones(e.ctx("LAB", ADMIN_LAB))).publicaciones[0].archivos;
  assert.equal(seguido.estado, "diferencia");
  await assert.rejects(() => sincronizar(e.ctx("LAB", ADMIN_LAB), { paso: "reemplazar", archivoId: seguido.id, siVersion: "archivo-v1" }), { status: 409 }, "solo con la versión que se vio");
  const r = (await sincronizar(e.ctx("LAB", ADMIN_LAB), { paso: "reemplazar", archivoId: seguido.id, siVersion: `${a.id}-v2` })) as PasoArchivo;
  assert.equal(r.ok, true, r.mensaje);
  assert.equal(e.enCarpeta(e.recibidos)[0].versiones.length, 3);
  const { entradas } = await getActividad(e.ctx("LAB", ADMIN_LAB), {});
  assert.deepEqual(entradas.slice(0, 2).map((x) => x.accion), ["reemplazar", "diferencia"]);
});

test("un archivo borrado en el origen queda retirado y no se borra en el destino", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  e.nube.quitarArchivo(e.plano);
  const { plan } = await e.alDia(e.ctx("SELVIA", ANA));
  assert.match(plan.avisos[0], /ya no está en el origen/);
  assert.equal(e.enCarpeta(e.recibidos).length, 1);
  const [p] = (await getPublicaciones(e.ctx("SELVIA", ANA))).publicaciones;
  assert.equal(p.estado, "retirada");
  assert.equal((await getActividad(e.ctx("LAB", ADMIN_LAB), {})).entradas[0].accion, "retirado");
});

test("pausar deja de enviar versiones y reanudar vuelve; solo quien publicó o un administrador del origen", async () => {
  const e = escenario();
  await recibir(e);
  const { publicadas } = await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  await e.alDia(e.ctx("SELVIA", ANA));
  await assert.rejects(() => cambiarEstado(e.ctx("SELVIA", LUIS), { id: publicadas[0], accion: "detener" }), /Solo quien la publicó/);
  await cambiarEstado(e.ctx("SELVIA", ANA), { id: publicadas[0], accion: "detener" });
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  assert.equal((await e.alDia(e.ctx("SELVIA", ANA))).plan.tareas.length, 0);
  // An administrator of the project that receives doesn't decide what the origin sends.
  await assert.rejects(() => cambiarEstado(e.ctx("LAB", ADMIN_LAB), { id: publicadas[0], accion: "reanudar" }), (err: PublicarError) => err.status === 403 && /administrador de Selvia/.test(err.message));
  await cambiarEstado(e.ctx("SELVIA", { ...LUIS, isAdmin: true }), { id: publicadas[0], accion: "reanudar" });
  assert.equal((await e.alDia(e.ctx("SELVIA", ANA))).plan.tareas.length, 1);
  const { entradas } = await getActividad(e.ctx("SELVIA", ANA), {});
  assert.deepEqual(entradas.filter((x) => x.accion === "detener" || x.accion === "reanudar").map((x) => [x.accion, x.usuario]), [["reanudar", "Luis Pérez"], ["detener", "Ana Ruiz"]]);
});

test("si se pausa mientras se está copiando, lo que falta no se copia ni cuenta como error", async () => {
  const e = escenario();
  await recibir(e);
  const { publicadas } = await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "carpeta", id: e.planos }], nota: "" });
  const plan = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "plan" })) as PlanSincronizacion;
  await cambiarEstado(e.ctx("SELVIA", ANA), { id: publicadas[0], accion: "detener" });
  const r = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "copiar", archivoId: plan.tareas[0].archivoId })) as PasoArchivo;
  assert.deepEqual([r.ok, r.pausada], [false, true]);
  assert.equal((await getPublicaciones(e.ctx("SELVIA", ANA))).publicaciones[0].archivos[0].estado, "pendiente");
});

test("dos personas no copian el mismo archivo a la vez", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const plan = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "plan" })) as PlanSincronizacion;
  const id = plan.tareas[0].archivoId;
  assert.equal(await e.store.tomarArchivo(id, new Date(Date.now() + 600_000).toISOString(), new Date().toISOString()), true);
  const r = (await sincronizar(e.ctx("LAB", ADMIN_LAB), { paso: "copiar", archivoId: id })) as PasoArchivo;
  assert.equal(r.ocupado, true);
  assert.equal(e.enCarpeta(e.recibidos).length, 0);
});

test("sin ser miembro del destino solo se publica si definió la carpeta de recepción; sin nadie en los dos, el plan avisa qué hacer", async () => {
  const e = escenario();
  const luis = () => e.ctx("SELVIA", LUIS, ["SELVIA"]);
  await assert.rejects(() => publicar(luis(), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" }), /elige una carpeta que ya haya autorizado alguien con permiso allá/);
  await assert.rejects(() => recepcionHacia(luis(), "LAB"), /no ha definido una carpeta de recepción/);
  await recibir(e);
  const r = await publicar(luis(), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  assert.equal(r.publicadas.length, 1);
  const { plan } = await e.alDia(e.ctx("LAB", ADMIN_LAB, ["LAB"]));
  assert.equal(plan.tareas.length, 0);
  assert.equal(plan.sinUsuario, 1);
  assert.match(plan.avisos[0], /no perteneces al proyecto origen\. Se copia cuando abra la extensión alguien que esté en los dos proyectos; todavía no lo ha hecho nadie: pide que inviten a esa persona/);
  assert.match((await e.alDia(luis())).plan.avisos[0], /no perteneces al proyecto destino/);
  assert.equal((await getActividad(e.ctx("OTRO", LUIS, ["OTRO"]), {})).entradas.length, 0, "otro proyecto no ve esta actividad");
});

test("como en el dibujo del dueño: una sola persona en los dos proyectos publica, y las versiones nuevas llegan cuando la abre", async () => {
  const e = escenario();
  const ambos = ["SELVIA", "LAB"];
  // Member 2: administrator of the origin, plain user of the destination.
  const enOrigen = () => e.ctx("SELVIA", { id: "u-m2", name: "Miembro 2", isAdmin: true }, ambos);
  const enDestino = () => e.ctx("LAB", { id: "u-m2", name: "Miembro 2", isAdmin: false }, ambos);
  // Member 1, administrator of the destination only, says where it arrives.
  await guardarRecepcion(e.ctx("LAB", ADMIN_LAB, ["LAB"]), { origen: "SELVIA", carpetaId: e.recibidos });
  await publicar(enOrigen(), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "Emisión" });
  const primera = await e.alDia(enOrigen());
  assert.equal(primera.pasos[0]?.ok, true, primera.pasos[0]?.mensaje);
  assert.equal(e.enCarpeta(e.recibidos).length, 1);
  // A new version: member 1 alone doesn't see the origin, so it waits and says why.
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  const solo = await e.alDia(e.ctx("LAB", ADMIN_LAB, ["LAB"]));
  assert.equal(solo.plan.tareas.length, 0);
  assert.match(solo.plan.avisos[0], /no perteneces al proyecto origen\. .*en los dos proyectos \(la última vez fue el \d\d-\d\d-\d{4} \d\d:\d\d\)\.$/);
  // Member 2 opens it in the destination: it arrives as a new version.
  const despues = await e.alDia(enDestino());
  assert.equal(despues.pasos[0]?.ok, true, despues.pasos[0]?.mensaje);
  assert.equal(e.enCarpeta(e.recibidos)[0].versiones.length, 2);
  const { entradas } = await getActividad(e.ctx("LAB", ADMIN_LAB, ["LAB"]), {});
  assert.equal(entradas[0].accion, "actualizar");
  assert.equal(entradas[0].usuario, "Miembro 2");
});

test("si Trimble falla al abrir el otro proyecto, el aviso no dice que la persona no pertenece a él", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const con = (err: Error): Ctx => {
    const c = e.ctx("SELVIA", ANA);
    return { ...c, deps: { ...c.deps, abrir: async () => { throw err; } } };
  };
  const { plan } = await e.alDia(con(new TrimbleApiError("Trimble Connect respondió 503.", 503)));
  assert.deepEqual([plan.tareas.length, plan.sinUsuario, plan.conAvisos], [0, 0, 1]);
  assert.match(plan.avisos[0], /no se pudo abrir el otro proyecto \(Trimble Connect respondió 503\)/);
  // The session ended: nothing can be reviewed, and the screen asks to reload.
  await assert.rejects(() => e.alDia(con(new TrimbleApiError("Token vencido", 401))), { status: 401 });
});

test("quien publica sin ver el destino le da su nombre real al proyecto origen en la recepción", async () => {
  const e = escenario();
  await guardarRecepcion(e.ctx("LAB", ADMIN_LAB, ["LAB"]), { origen: "SELVIA", carpetaId: e.recibidos });
  assert.equal((await recepcionHacia(e.ctx("SELVIA", LUIS, ["SELVIA"]), "LAB")).recepcion?.origenNombre, "SELVIA", "el administrador no lo ve: queda el id");
  await publicar(e.ctx("SELVIA", LUIS, ["SELVIA"]), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const [rec] = (await getRecepciones(e.ctx("LAB", ADMIN_LAB, ["LAB"]))).recepciones;
  assert.equal(rec.origenNombre, "Selvia");
});

test("si Trimble no copia entre proyectos, el servidor sube el archivo y la copia se registra al confirmarse", async () => {
  const e = escenario({ sinCopiaTrimble: true });
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const plan = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "plan" })) as PlanSincronizacion;
  const c = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "copiar", archivoId: plan.tareas[0].archivoId })) as PasoArchivo;
  assert.equal(c.listo, false);
  assert.ok(c.uploadId);
  const f = (await sincronizar(e.ctx("SELVIA", ANA), { paso: "confirmar", archivoId: plan.tareas[0].archivoId })) as PasoArchivo;
  assert.equal(f.listo, true, f.mensaje);
  assert.equal((await getActividad(e.ctx("SELVIA", ANA), {})).entradas[0].accion, "copiar");
});

test("publicar dos veces lo mismo avisa y no lo duplica; una carpeta de recepción desactivada no recibe lo nuevo", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  const otra = await publicar(e.ctx("SELVIA", ANA), { destino: "LAB", items: [{ tipo: "archivo", id: e.plano }], nota: "" });
  assert.equal(otra.publicadas.length, 0);
  assert.match(otra.avisos[0], /ya está publicado en Laboratorio/);
  await desactivarRecepcion(e.ctx("LAB", ADMIN_LAB), { origen: "SELVIA" });
  assert.equal((await recepcionHacia(e.ctx("SELVIA", ANA), "LAB")).recepcion, null);
  assert.equal((await e.alDia(e.ctx("SELVIA", ANA))).plan.tareas.length, 0);
});

test("la actividad se filtra por días y rechaza fechas mal escritas", async () => {
  const e = escenario();
  await recibir(e);
  assert.equal((await getActividad(e.ctx("LAB", ANA), { desde: "2999-01-01" })).entradas.length, 0);
  assert.equal((await getActividad(e.ctx("LAB", ANA), { hasta: "2000-01-01" })).entradas.length, 0);
  assert.equal((await getActividad(e.ctx("LAB", ANA), {})).entradas.length, 1);
  await assert.rejects(() => getActividad(e.ctx("LAB", ANA), { desde: "28-10-2026" }), /fecha no es válida/);
});
