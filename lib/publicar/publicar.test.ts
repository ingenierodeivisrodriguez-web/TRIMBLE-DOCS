// Publishing with the folder chosen, periodic updates, single copies, packages and the account of each pair.
import { test } from "node:test";
import assert from "node:assert/strict";
import { revisarVencidas, revisionAutomatica } from "./automatico";
import type { DepsCuenta } from "./cuenta";
import { eliminarPaquete, getPaquetes, guardarPaquete } from "./paquetes";
import { conectarPareja, desconectarPareja, getParejas } from "./parejas";
import { ADMIN_LAB, ANA, escenario, LUIS, recibir } from "./pruebas/escenario";
import { cambiarEstado, Ctx, EN_ESPERA, getActividad, getPublicaciones, publicar } from "./service";

type Escenario = ReturnType<typeof escenario>;
const AMBOS = ["SELVIA", "LAB"];
const el = (ctx: Ctx, dia: string): Ctx => ({ ...ctx, deps: { ...ctx.deps, ahora: () => new Date(`${dia}T15:00:00Z`) } });
const plano = (e: Escenario) => ({ tipo: "archivo" as const, id: e.plano });
/** Ana belongs to both, and only reads the folders in `soloLectura`. */
const ana = (e: Escenario, soloLectura: string[] = []) => e.ctx("SELVIA", ANA, AMBOS, null, { soloLectura });
/** Luis belongs only to the origin. */
const luis = (e: Escenario) => e.ctx("SELVIA", LUIS, ["SELVIA"]);
const unica = async (ctx: Ctx) => (await getPublicaciones(ctx)).publicaciones[0];
const DEPS = { oauth: { clientId: "c", secret: "s", scope: "x" }, administradores: [], redirectUri: "http://localhost", ahora: () => Date.now() } as unknown as DepsCuenta;

test("lo publicado llega a la carpeta elegida, aunque el destino no haya definido una de recepción", async () => {
  const e = escenario();
  const obra = e.nube.sembrarCarpeta(e.proyectos.LAB.raiz, "Obra");
  const r = await publicar(ana(e), { destino: "LAB", carpetaId: obra, items: [plano(e), { tipo: "carpeta", id: e.detalles }], nota: "Semana 52", proposito: "coordinacion" });
  assert.deepEqual([r.publicadas.length, r.avisos, r.espera], [2, [], ""]);
  await e.alDia(ana(e));
  assert.deepEqual(e.enCarpeta(obra).map((a) => a.name), ["EST-001.pdf"]);
  assert.deepEqual(e.enCarpeta(e.subcarpeta(obra, "Detalles")!.id).map((a) => a.name), ["DET-01.pdf"]);
  const p = (await getPublicaciones(ana(e))).publicaciones.find((x) => x.tipo === "archivo")!;
  assert.deepEqual([p.carpetaDestinoRuta, p.proposito, p.modo, p.frecuencia], ["Laboratorio / Obra", "coordinacion", "mantener", "manual"]);
});

test("la carpeta destino se valida con la sesión de quien publica: ni de solo lectura, ni de otro proyecto, ni sin pertenecer allá", async () => {
  const e = escenario();
  const obra = e.nube.sembrarCarpeta(e.proyectos.LAB.raiz, "Obra");
  const a = (ctx: Ctx, carpetaId: string) => publicar(ctx, { destino: "LAB", carpetaId, items: [plano(e)], nota: "" });
  await assert.rejects(() => a(ana(e, [obra]), obra), /No tienes permiso para subir archivos en esa carpeta/);
  await assert.rejects(() => a(luis(e), obra), /solo puedes publicar en las carpetas que ya autorizó/);
  // The connected account could write there, but it doesn't authorize anybody.
  await assert.rejects(() => a(e.ctx("SELVIA", LUIS, ["SELVIA"], AMBOS, {}, AMBOS), obra), /No perteneces a ese proyecto/);
  assert.equal((await getPublicaciones(luis(e))).publicaciones.length, 0);
  // The reception folder already defined is an authorized one, for whoever doesn't belong there or only reads.
  await recibir(e);
  assert.equal((await a(luis(e), e.recibidos)).espera, EN_ESPERA, "se guarda, y dice que falta el usuario en ambos");
});

test("publicar otra vez lo activo solo cambia su ritmo; para otra carpeta hay que detenerlo, y ahí se copia de nuevo", async () => {
  const e = escenario();
  const obra = e.nube.sembrarCarpeta(e.proyectos.LAB.raiz, "Obra");
  const otra = e.nube.sembrarCarpeta(e.proyectos.LAB.raiz, "Otra");
  const hoy = el(ana(e), "2026-12-29");
  const a = (carpetaId: string, extra = {}) => publicar(hoy, { destino: "LAB", carpetaId, items: [plano(e)], nota: "", ...extra });
  await a(obra);
  await e.alDia(hoy);
  assert.match((await a(obra)).avisos[0], /ya está publicado en Laboratorio\.$/);
  assert.match((await a(obra, { frecuencia: "semanal", proximaRevision: "2027-01-05" })).avisos[0], /ahora se actualiza cada semana, próxima el 05-01-2027/);
  assert.match((await a(otra)).avisos[0], /ya está publicado en «Laboratorio \/ Obra»: para enviarlo a otra carpeta/);
  const { id } = await unica(hoy);
  await cambiarEstado(hoy, { id, accion: "detener" });
  assert.deepEqual((await a(otra)).publicadas, [id]);
  await e.alDia(hoy);
  assert.equal(e.enCarpeta(otra).length, 1);
  assert.equal(e.enCarpeta(obra).length, 1, "lo copiado antes queda donde estaba");
});

test("con actualización periódica la primera copia sale ya, y las versiones nuevas esperan su fecha", async () => {
  const e = escenario();
  const hoy = el(ana(e), "2026-12-29");
  await assert.rejects(() => publicar(hoy, { destino: "LAB", carpetaId: e.recibidos, items: [plano(e)], nota: "", frecuencia: "semanal", proximaRevision: "2026-12-28" }), /debe ser hoy o un día después/);
  await publicar(hoy, { destino: "LAB", carpetaId: e.recibidos, items: [{ tipo: "carpeta", id: e.planos }], nota: "", frecuencia: "semanal", proximaRevision: "2027-01-05" });
  assert.equal((await e.alDia(hoy)).pasos.length, 2);
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  e.nube.sembrarArchivo(e.planos, "EST-002.pdf", "plano nuevo");
  const antes = await e.alDia(el(ana(e), "2027-01-04"));
  assert.deepEqual([antes.plan.tareas.length, antes.plan.programadas], [0, 2]);
  assert.equal((await unica(hoy)).proximaRevision, "2027-01-05");
  const llego = await e.alDia(el(ana(e), "2027-01-06"));
  assert.deepEqual([llego.pasos.length, llego.plan.programadas], [2, 0]);
  assert.equal((await unica(hoy)).proximaRevision, "2027-01-12", "sigue los martes");
  // The destination is still watched while it waits.
  e.nube.archivos.delete(e.enCarpeta(e.subcarpeta(e.recibidos, "Planos")!.id).find((a) => a.name === "EST-002.pdf")!.id);
  assert.equal((await e.alDia(el(ana(e), "2027-01-07"))).plan.faltan, 1);
});

test("«Copiar solo una vez» copia, se detiene sola y no lleva versiones nuevas; al reanudarla se mantiene al día", async () => {
  const e = escenario();
  await publicar(ana(e), { destino: "LAB", carpetaId: e.recibidos, items: [{ tipo: "carpeta", id: e.planos }], nota: "", modo: "una-vez" });
  assert.equal((await e.alDia(ana(e))).pasos.length, 2);
  const p = await unica(ana(e));
  assert.deepEqual([p.estado, p.modo], ["detenida", "una-vez"]);
  const { entradas } = await getActividad(ana(e), {});
  assert.match(entradas[0].nota, /Copia única terminada/);
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  assert.equal((await e.alDia(ana(e))).pasos.length, 0);
  await cambiarEstado(ana(e), { id: p.id, accion: "reanudar" });
  assert.equal((await unica(ana(e))).modo, "mantener");
  assert.equal((await e.alDia(ana(e))).pasos.length, 1);
});

test("una copia única no se cierra mientras un archivo espere una decisión", async () => {
  const e = escenario();
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "otro contenido");
  await publicar(ana(e), { destino: "LAB", carpetaId: e.recibidos, items: [plano(e)], nota: "", modo: "una-vez" });
  await e.alDia(ana(e));
  const p = await unica(ana(e));
  assert.deepEqual([p.estado, p.archivos[0].estado], ["activa", "diferencia"]);
});

test("un paquete guardado por alguien con permiso autoriza su carpeta para quien no pertenece al destino", async () => {
  const e = escenario();
  const obra = e.nube.sembrarCarpeta(e.proyectos.LAB.raiz, "Obra");
  const datos = { nombre: "Entrega semanal", destino: "LAB", carpetaId: obra, proposito: "coordinacion", frecuencia: "semanal", elementos: [{ tipo: "archivo", id: e.plano, nombre: "EST-001.pdf", ruta: "Selvia / Planos" }] };
  await assert.rejects(() => guardarPaquete(luis(e), datos), /solo puedes publicar en las carpetas que ya autorizó/);
  await assert.rejects(() => guardarPaquete(ana(e, [obra]), datos), /No tienes permiso para subir archivos/);
  const { paquetes, id } = await guardarPaquete(ana(e), datos);
  assert.deepEqual([paquetes[0].nombre, paquetes[0].carpetaRuta, paquetes[0].carpetaAutorizada], ["Entrega semanal", "Laboratorio / Obra", true]);
  assert.equal((await publicar(luis(e), { destino: "LAB", carpetaId: obra, items: [plano(e)], nota: "" })).publicadas.length, 1);
  // Names don't repeat; only who saved it (or an administrator) changes or removes it, and nothing is deleted.
  await assert.rejects(() => guardarPaquete(ana(e), { ...datos, nombre: "entrega SEMANAL" }), /Ya hay un paquete llamado/);
  await assert.rejects(() => guardarPaquete(luis(e), { ...datos, id, nombre: "Otro" }), /Solo quien guardó el paquete/);
  await assert.rejects(() => eliminarPaquete(luis(e), { id }), /Solo quien guardó el paquete/);
  await eliminarPaquete(ana(e), { id });
  assert.deepEqual((await getPaquetes(ana(e))).paquetes, []);
  await assert.rejects(() => publicar(luis(e), { destino: "LAB", carpetaId: obra, items: [{ tipo: "carpeta", id: e.detalles }], nota: "" }), /solo puedes publicar/);
});

test("un paquete no se guarda sin nombre, sin elementos o con datos mal escritos", async () => {
  const e = escenario();
  const datos = { nombre: "Semanal", destino: "LAB", carpetaId: e.recibidos, elementos: [{ tipo: "archivo", id: e.plano }] };
  const guardar = (x: object) => () => guardarPaquete(ana(e), { ...datos, ...x });
  await assert.rejects(guardar({ nombre: " " }), /Escribe un nombre/);
  await assert.rejects(guardar({ elementos: [] }), /entre 1 y 200/);
  await assert.rejects(guardar({ elementos: [{ tipo: "otro", id: "x" }] }), /archivo o una carpeta/);
  await assert.rejects(guardar({ destino: "SELVIA" }), /otro proyecto/);
  await assert.rejects(guardar({ frecuencia: "cada-hora" }), /frecuencia no es válida/);
  await assert.rejects(guardar({ proposito: "otro" }), /no es válido/);
});

test("la cuenta de la pareja copia aunque la general no esté en los dos proyectos", async () => {
  const e = escenario();
  await recibir(e);
  const ctx = e.ctx("SELVIA", LUIS, ["SELVIA"], ["LAB"], {}, AMBOS);
  assert.equal((await publicar(ctx, { destino: "LAB", carpetaId: e.recibidos, items: [plano(e)], nota: "" })).espera, "");
  assert.equal((await e.alDia(ctx)).pasos[0]?.ok, true);
  assert.match((await getActividad(ctx, {})).entradas[0].nota, /cuenta conectada \(miembro2@dyco\.co\)/);
});

test("Configuración muestra cada pareja, si su cuenta sirve y qué permiso le falta", async () => {
  const e = escenario();
  await recibir(e);
  await publicar(ana(e), { destino: "LAB", carpetaId: e.recibidos, items: [plano(e)], nota: "" });
  const [sin] = (await getParejas(luis(e), DEPS)).parejas;
  assert.deepEqual([sin.origenNombre, sin.destinoNombre, sin.cuenta, sin.yoEnAmbos, sin.lectura], ["Selvia", "Laboratorio", null, false, null]);
  const con = e.ctx("LAB", ADMIN_LAB, ["LAB"], null, {}, AMBOS);
  const [bien] = (await getParejas(con, DEPS)).parejas;
  assert.deepEqual([bien.cuenta?.nombre, bien.enAmbos, bien.lectura, bien.escritura, bien.cuenta?.general, bien.cuenta?.puedeDesconectar], ["miembro2", true, true, true, false, true]);
  e.nube.carpetas.get(e.recibidos)!.permiso = "READ";
  const [mal] = (await getParejas(con, DEPS, { origen: "SELVIA", destino: "LAB" })).parejas;
  assert.equal(mal.escritura, false);
  assert.match(mal.comprobaciones.find((c) => !c.ok)!.mensaje, /en Laboratorio, dale a miembro2@dyco\.co acceso completo/);
  const [fuera] = (await getParejas(e.ctx("LAB", ADMIN_LAB, ["LAB"], null, {}, ["LAB"]), DEPS)).parejas;
  assert.equal(fuera.enAmbos, false);
  assert.match(fuera.problema, /ya no pertenece a los dos proyectos/);
});

test("solo quien pertenece a los dos proyectos conecta su cuenta, y solo en parejas de este proyecto", async () => {
  const e = escenario();
  const par = { origen: "SELVIA", destino: "LAB" };
  await assert.rejects(() => conectarPareja(luis(e), DEPS, par), /debes pertenecer a los dos proyectos/);
  // Not even with an account already connected that is in both.
  await assert.rejects(() => conectarPareja(e.ctx("SELVIA", LUIS, ["SELVIA"], AMBOS, {}, AMBOS), DEPS, par), /debes pertenecer a los dos proyectos/);
  await assert.rejects(() => conectarPareja(ana(e), DEPS, { origen: "LAB", destino: "OTRO" }), /no es de este proyecto/);
  await assert.rejects(() => desconectarPareja(ana(e), DEPS, { origen: "LAB", destino: "OTRO" }), /no es de este proyecto/);
  assert.match((await conectarPareja(ana(e), DEPS, par)).url, /^https:/);
});

test("la revisión automática está apagada salvo que se active, y copia solo lo vencido sin decidir por nadie", async () => {
  assert.deepEqual([undefined, "", "false", "1", "true"].map(revisionAutomatica), [false, false, false, false, true]);
  const e = escenario();
  const hoy = el(ana(e), "2026-12-29");
  await publicar(hoy, { destino: "LAB", carpetaId: e.recibidos, items: [plano(e)], nota: "", frecuencia: "diaria", proximaRevision: "2026-12-30" });
  await publicar(hoy, { destino: "LAB", carpetaId: e.recibidos, items: [{ tipo: "carpeta", id: e.detalles }], nota: "" });
  await e.alDia(hoy);
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 2");
  e.nube.sembrarArchivo(e.detalles, "DET-01.pdf", "detalle 2");
  const correr = (dia: string, pareja: string[] | null) =>
    revisarVencidas(e.store, (par) => e.conectada("miembro2@dyco.co", par ? pareja : null), { ahora: () => new Date(`${dia}T15:00:00Z`), esperar: async () => undefined, fetch: e.nube.fetchFalso });
  assert.equal((await correr("2026-12-29", AMBOS)).revisadas, 0, "aún no llega su fecha");
  assert.equal((await correr("2026-12-30", ["LAB"])).sinCuenta, 1);
  assert.deepEqual(await correr("2026-12-30", AMBOS), { revisadas: 1, copiados: 1, sinCuenta: 0, errores: 0, incompleta: false });
  const { entradas } = await getActividad(hoy, {});
  assert.deepEqual([entradas[0].usuario, entradas[0].nombre], ["Revisión automática", "EST-001.pdf"]);
  // Changed in the destination: it waits for a person.
  e.nube.sembrarArchivo(e.recibidos, "EST-001.pdf", "cambiado allá");
  e.nube.sembrarArchivo(e.planos, "EST-001.pdf", "plano versión 3");
  assert.equal((await correr("2026-12-31", AMBOS)).copiados, 0);
  assert.equal((await getPublicaciones(hoy)).publicaciones.find((p) => p.tipo === "archivo")!.archivos[0].estado, "diferencia");
});
