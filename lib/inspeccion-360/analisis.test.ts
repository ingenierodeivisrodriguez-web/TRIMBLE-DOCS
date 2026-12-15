import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Caller } from "../propiedades/service";
import type { ClienteVision, ConfigIA, PeticionVision, RespuestaVision } from "./ia";
import { analisisDeCaptura, analizarCaptura, asociarElementos, cambiarEstado, crearPunto, type Ctx, editarPunto, estado, estadoIA, estadosVigentes, guardarConfig, historialElemento, listarCapturas, validarCaptura, validarResultados, vistaAnalisis } from "./service";
import { archivosEnMemoria, memoryStore } from "./store";
import type { Captura } from "./types";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const LUIS: Caller = { id: "luis2", name: "Luis Inspector", isAdmin: false };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
const AHORA = new Date("2026-11-30T15:00:00Z");
const M = "h_Bb7AOsKlg";
const MURO = "0aB3cD4eF5gH6iJ7kL8mN9";
const PUERTA = "1Zy$Xw_Vu2Ts3Rq4Po5Nm6";
const ACERO = "2Hh7Gg6Ff5Ee4Dd3Cc2Bb1";
const VISTA = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64")}`;
const CONFIG: ConfigIA = { habilitada: true, proveedor: "anthropic", modelo: "claude-sonnet-5-5", cupoCop: 20_000, trm: 4000, motivo: "" };

type Respuesta = Record<string, unknown>;

/** A fake model: answers what the test says and remembers what it was asked. */
function iaFalsa(respuesta: (p: PeticionVision) => Partial<RespuestaVision> | Error) {
  const pedidas: PeticionVision[] = [];
  const cliente: ClienteVision = {
    modelo: "claude-sonnet-5-5",
    async analizar(p) {
      pedidas.push(p);
      const r = respuesta(p);
      if (r instanceof Error) throw r;
      return { texto: null, modelo: "claude-sonnet-5-5", tokens: [{ modelo: "claude-sonnet-5-5", entrada: 9000, salida: 1500, cacheEscritura: 0, cacheLectura: 0 }], rechazo: null, ...r };
    },
  };
  return { cliente, pedidas };
}

const elemento = (marca: number, cambios: Respuesta = {}) => ({ marca, vista: 3, visibilidad: "completa", fraccion_visible: 0.9, estado: "en_ejecucion", confianza: 0.85, evidencia: "Mampostería a media altura.", defecto: "", ...cambios });

async function entorno(opciones: { config?: ConfigIA; respuesta?: (p: PeticionVision) => Partial<RespuestaVision> | Error; sinValidar?: boolean } = {}) {
  const archivos = archivosEnMemoria();
  const store = memoryStore(archivos);
  const ia = iaFalsa(opciones.respuesta ?? (() => ({ texto: JSON.stringify({ vistas: [], elementos: [elemento(1), elemento(2, { estado: "ejecutado_visualmente", confianza: 0.95 })] }) })));
  const config = opciones.config ?? CONFIG;
  const ctx = (caller: Caller): Ctx => ({ projectId: P, caller, store, ahora: () => AHORA, deps: { ia: () => ({ config, cliente: config.habilitada ? ia.cliente : null }) } });
  await guardarConfig(ctx(ADMIN), { codigoProyecto: "mal", editores: ["luis2"], inspectores: ["luis2"], version: 0 });
  const p = await crearPunto(ctx(ADMIN), { torre: "TR1", piso: "P05", unidad: "APT501", modelId: M, piso3d: [0, 0, 0] });
  const punto = await editarPunto(ctx(ADMIN), p.id, { version: p.version, rumboGrados: 30 });
  await asociarElementos(ctx(LUIS), punto.id, {
    agregar: [
      { modelId: M, guid: MURO, clase: "IFCWALL", nombre: "Muro medianero", distancia: 2, fuente: "auto" },
      { modelId: M, guid: PUERTA, clase: "IFCDOOR", nombre: "Puerta P2", distancia: 2.3, fuente: "auto" },
      { modelId: M, guid: ACERO, clase: "IFCREINFORCINGBAR", nombre: "Refuerzo", distancia: 2, fuente: "auto" },
    ],
  });
  const captura: Captura = {
    id: "3f1c2a52-2c3e-4d0b-9f0e-6d1f2a3b4c5d", projectId: P, puntoId: punto.id, tomadaEn: "2026-11-30T09:00:00-05:00", observaciones: "", estado: "lista", motivo: "",
    inspectorId: "luis2", inspectorNombre: "Luis Inspector", creado: AHORA.toISOString(), actualizado: AHORA.toISOString(), actualizadoPor: null, giroGrados: 0, giroPor: null, giroEn: null,
    validadaEn: null, validadaPorNombre: "", validacionNota: "",
  };
  await store.crearCaptura(captura);
  if (!opciones.sinValidar) await validarCaptura(ctx(LUIS), captura.id, {});
  const pedido = { elementos: [{ modelId: M, guid: MURO, numero: 1 }, { modelId: M, guid: PUERTA, numero: 2 }, { modelId: M, guid: ACERO, numero: 3 }], vistas: Array(8).fill(VISTA) };
  return { store, archivos, ctx, punto, captura, pedido, ia };
}

describe("análisis con IA de una foto 360", () => {
  it("propone un estado por elemento, registra el costo y guarda las vistas que vio la IA", async () => {
    const e = await entorno();
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    assert.equal(a.estado, "ok");
    assert.deepEqual(a.resultados.map((r) => [r.numero, r.estadoPropuesto, r.regla]), [
      [1, "en_ejecucion", "R0"],
      [2, "ejecutado_visualmente", "R0"],
      [3, "no_verificable", "R1"],
    ]);
    // 9000 × 2 + 1500 × 10 = 33 000 µUSD = USD 0,033 → $ 132 a TRM 4000.
    assert.equal(a.costoCop, 132);
    assert.equal(a.creadoPorNombre, "Luis Inspector");
    assert.equal(e.archivos.contenido.size, 8);
    assert.equal((await vistaAnalisis(e.ctx(MARTA), a.id, 8)).length, 4);
    // The reinforcement is not asked to the model; the list goes with numbers and distances.
    assert.match(e.ia.pedidas[0].texto, /1: Muro medianero \(Muro, a 2 m del trípode\)/);
    assert.doesNotMatch(e.ia.pedidas[0].texto, /Refuerzo/);
    assert.equal(e.ia.pedidas[0].imagenes.length, 8);
    assert.equal((await analisisDeCaptura(e.ctx(MARTA), e.captura.id))[0].resultados.length, 3);
  });

  it("un retroceso frente al estado validado sale como posible no conformidad", async () => {
    const e = await entorno({ respuesta: () => ({ texto: JSON.stringify({ vistas: [], elementos: [elemento(1, { estado: "ejecutado_visualmente", confianza: 0.95 }), elemento(2)] }) }) });
    const primero = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    const muro = primero.resultados.find((r) => r.numero === 1)!;
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "ejecutado_visualmente" }] });
    const e2 = { ...e, ia: e.ia };
    e2.ia.cliente.analizar = async () => ({ texto: JSON.stringify({ vistas: [], elementos: [elemento(1, { estado: "no_iniciado", confianza: 0.9 }), elemento(2)] }), modelo: "claude-sonnet-5-5", tokens: [], rechazo: null });
    // To look for going back, the person asks to review the executed ones too.
    const segundo = await analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, incluirEjecutados: true });
    assert.deepEqual([segundo.resultados[0].estadoPropuesto, segundo.resultados[0].regla], ["posible_nc", "R8"]);
  });

  it("los elementos ya validados como ejecutados no se vuelven a mandar a la IA, salvo que se pida", async () => {
    const e = await entorno();
    const primero = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    const puerta = primero.resultados.find((r) => r.numero === 2)!;
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: puerta.id, estado: "ejecutado_visualmente" }] });

    const segundo = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    assert.deepEqual(segundo.resultados.map((r) => r.numero), [1, 3]);
    assert.equal(segundo.elementos, 2);
    assert.doesNotMatch(e.ia.pedidas[1].texto, /Puerta P2/);
    assert.match(e.ia.pedidas[1].texto, /1: Muro medianero/);

    const conTodos = await analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, incluirEjecutados: true });
    assert.deepEqual(conTodos.resultados.map((r) => r.numero), [1, 2, 3]);
    assert.match(e.ia.pedidas[2].texto, /2: Puerta P2/);

    // All executed: nothing is sent and nothing is charged.
    const muro = segundo.resultados.find((r) => r.numero === 1)!;
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "ejecutado_visualmente" }] });
    const soloEjecutados = { ...e.pedido, elementos: e.pedido.elementos.slice(0, 2) };
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, soloEjecutados), /ya están validados como «Ejecutado visualmente»/);
    assert.equal(e.ia.pedidas.length, 3);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, incluirEjecutados: "sí" }), /no es válido/);
  });

  it("aceptar o corregir deja el estado validado; una propuesta se decide una sola vez y solo los editores deciden", async () => {
    const e = await entorno();
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    const [muro, puerta] = a.resultados;
    await assert.rejects(validarResultados(e.ctx(MARTA), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion" }] }), /administradores del proyecto y los inspectores/);
    const r = await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion" }, { resultadoId: puerta.id, estado: "en_ejecucion", nota: "Falta la hoja" }] });
    assert.deepEqual(r, { validados: 2, omitidos: 0 });
    assert.deepEqual(await validarResultados(e.ctx(ADMIN), { decisiones: [{ resultadoId: muro.id, estado: "no_iniciado" }] }), { validados: 0, omitidos: 1 });
    const vigentes = await estadosVigentes(e.ctx(MARTA));
    assert.deepEqual(vigentes.map((v) => [v.guid, v.estado, v.fuente]).sort(), [[MURO, "en_ejecucion", "ia_aceptada"], [PUERTA, "en_ejecucion", "ia_corregida"]].sort());
    const despues = (await analisisDeCaptura(e.ctx(MARTA), e.captura.id))[0].resultados;
    assert.deepEqual(despues.map((x) => [x.decision, x.estadoFinal, x.decididoPorNombre]).slice(0, 2), [["aceptado", "en_ejecucion", "Luis Inspector"], ["corregido", "en_ejecucion", "Luis Inspector"]]);
  });

  it("sin cupo o sin IA configurada no se llama al modelo", async () => {
    const apagada = await entorno({ config: { ...CONFIG, habilitada: false, motivo: "La IA no está configurada en el servidor (falta ANTHROPIC_API_KEY en Vercel)." } });
    assert.equal((await estadoIA(apagada.ctx(MARTA))).nivel, "deshabilitada");
    await assert.rejects(analizarCaptura(apagada.ctx(LUIS), apagada.captura.id, apagada.pedido), /ANTHROPIC_API_KEY/);

    const corta = await entorno({ config: { ...CONFIG, cupoCop: 500 } });
    await analizarCaptura(corta.ctx(LUIS), corta.captura.id, corta.pedido); // $ 132 of $ 500
    const estado = await estadoIA(corta.ctx(MARTA));
    assert.equal(estado.nivel, "agotado");
    assert.equal(estado.gastoCop, 132);
    await assert.rejects(analizarCaptura(corta.ctx(LUIS), corta.captura.id, corta.pedido), /Se agotó el cupo/);
    assert.equal(corta.ia.pedidas.length, 1);
  });

  it("un error del servicio de IA queda registrado sin costo; un rechazo queda registrado y no deja propuestas", async () => {
    const falla = await entorno({ respuesta: () => new Error("El servicio de IA está ocupado o falló.") });
    await assert.rejects(analizarCaptura(falla.ctx(LUIS), falla.captura.id, falla.pedido), /ocupado/);
    const [registro] = await analisisDeCaptura(falla.ctx(LUIS), falla.captura.id);
    assert.deepEqual([registro.estado, registro.costoCop, registro.resultados.length], ["error", 0, 0]);

    const rechazo = await entorno({ respuesta: () => ({ texto: null, rechazo: "cyber" }) });
    await assert.rejects(analizarCaptura(rechazo.ctx(LUIS), rechazo.captura.id, rechazo.pedido), /no analizó esta foto/);
    assert.equal((await analisisDeCaptura(rechazo.ctx(LUIS), rechazo.captura.id))[0].estado, "rechazado");
  });

  it("pide el rumbo calibrado, elementos del punto y vistas JPEG; quien solo mira no analiza", async () => {
    const e = await entorno();
    await assert.rejects(analizarCaptura(e.ctx(MARTA), e.captura.id, e.pedido), /administradores del proyecto y los editores/);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, elementos: [{ modelId: M, guid: "3Zz9Yy8Xx7Ww6Vv5Uu4Tt3", numero: 1 }] }), /Ninguno de esos elementos/);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, vistas: ["data:image/png;base64,AAAA"] }), /JPEG/);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, vistas: ["data:image/jpeg;base64,AAAA"] }), /no es una imagen JPEG/);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, elementos: [{ modelId: M, guid: MURO, numero: 1 }, { modelId: M, guid: PUERTA, numero: 1 }] }), /repetidos/);
    const sinRumbo = await editarPunto(e.ctx(ADMIN), e.punto.id, { version: e.punto.version, rumboGrados: null });
    assert.equal(sinRumbo.rumboGrados, null);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido), /Calibre el rumbo/);
  });
});

describe("% de ejecución de cada elemento (fase 2)", () => {
  it("al aceptar o corregir se guarda el %: en ejecución el escrito, no iniciado 0 y ejecutado 100", async () => {
    const e = await entorno();
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    const [muro, puerta] = a.resultados;
    // The AI said "ejecutado" for the door; the person types 90 % → En ejecución (a correction).
    const r = await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion", porcentaje: 40 }, { resultadoId: puerta.id, estado: "en_ejecucion", porcentaje: 90 }] });
    assert.deepEqual(r, { validados: 2, omitidos: 0 });
    const vigentes = new Map((await estadosVigentes(e.ctx(MARTA))).map((v) => [v.guid, v]));
    assert.deepEqual([vigentes.get(MURO)?.estado, vigentes.get(MURO)?.porcentaje, vigentes.get(MURO)?.fuente], ["en_ejecucion", 40, "ia_aceptada"]);
    assert.deepEqual([vigentes.get(PUERTA)?.estado, vigentes.get(PUERTA)?.porcentaje, vigentes.get(PUERTA)?.fuente], ["en_ejecucion", 90, "ia_corregida"]);
    const despues = (await analisisDeCaptura(e.ctx(MARTA), e.captura.id))[0].resultados;
    assert.deepEqual(despues.slice(0, 2).map((x) => x.porcentajeFinal), [40, 90]);
  });

  it("un % que no cuadra con el estado se rechaza", async () => {
    const e = await entorno();
    const [muro] = (await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido)).resultados;
    await assert.rejects(validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "ejecutado_visualmente", porcentaje: 90 }] }), /siempre 100 %/);
    await assert.rejects(validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion", porcentaje: 100 }] }), /de 1 a 99 %/);
    await assert.rejects(validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion", porcentaje: "40" }] }), /número entero/);
    // En ejecución without a % is allowed (not measured).
    assert.deepEqual(await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion" }] }), { validados: 1, omitidos: 0 });
    assert.equal((await estadosVigentes(e.ctx(MARTA)))[0].porcentaje, null);
  });

  it("el estado y el % se cambian a mano con nota; queda en el historial y no pisa un cambio de otra persona", async () => {
    const e = await entorno();
    const [muro] = (await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido)).resultados;
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "ejecutado_visualmente" }] });
    const visto = (await estadosVigentes(e.ctx(LUIS))).find((v) => v.guid === MURO)!;
    const cambio = { modelId: M, guid: MURO, puntoId: e.punto.id, estado: "en_ejecucion", porcentaje: 85, nota: "Falta el pañete de la cara norte", vistoEn: visto.validadoEn };

    await assert.rejects(cambiarEstado(e.ctx(MARTA), cambio), /administradores del proyecto y los inspectores/);
    await assert.rejects(cambiarEstado(e.ctx(LUIS), { ...cambio, nota: "" }), /Escriba una nota/);
    await assert.rejects(cambiarEstado(e.ctx(LUIS), { ...cambio, porcentaje: 0 }), /de 1 a 99 %/);
    await assert.rejects(cambiarEstado(e.ctx(LUIS), { ...cambio, guid: "3Zz9Yy8Xx7Ww6Vv5Uu4Tt3" }), /no está asociado a este punto/);
    await assert.rejects(cambiarEstado(e.ctx(LUIS), { ...cambio, vistoEn: null }), /cambió mientras usted lo editaba: ahora es «Ejecutado visualmente · 100 %»/);

    const nuevo = await cambiarEstado(e.ctx(LUIS), cambio);
    assert.deepEqual([nuevo.estado, nuevo.porcentaje, nuevo.fuente], ["en_ejecucion", 85, "manual"]);
    // The change by hand rests on the point's validated photo.
    assert.equal(nuevo.capturaId, e.captura.id);
    // Someone else saw the old state: nothing is overwritten.
    await assert.rejects(cambiarEstado(e.ctx(ADMIN), { ...cambio, porcentaje: 60 }), /ahora es «En ejecución · 85 %» \(por Luis Inspector/);
    await assert.rejects(cambiarEstado(e.ctx(LUIS), { ...cambio, vistoEn: nuevo.validadoEn }), /No cambió nada/);

    const h = await historialElemento(e.ctx(MARTA), { modelId: M, guid: MURO });
    assert.deepEqual(h.estados.map((x) => [x.estado, x.porcentaje, x.fuente, x.nota]), [
      ["en_ejecucion", 85, "manual", "Falta el pañete de la cara norte"],
      ["ejecutado_visualmente", 100, "ia_corregida", ""],
    ]);
    // A manual 100 % counts as executed: the AI leaves it out next time.
    const ultimo = (await estadosVigentes(e.ctx(LUIS))).find((v) => v.guid === MURO)!;
    await cambiarEstado(e.ctx(LUIS), { ...cambio, estado: "ejecutado_visualmente", porcentaje: 100, nota: "Terminado", vistoEn: ultimo.validadoEn });
    const otro = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    assert.deepEqual(otro.resultados.map((r) => r.numero), [2, 3]);
  });
});

describe("comparación con la foto anterior e historial (Fase C)", () => {
  async function conAnterior(respuesta?: (p: PeticionVision) => Partial<RespuestaVision> | Error) {
    const e = await entorno({ respuesta });
    const anterior: Captura = { ...(await e.store.obtenerCaptura(P, e.captura.id))!, id: "4a2d3b63-3d4f-4e1c-8a1f-7e2a3b4c5d6e", tomadaEn: "2026-11-23T09:00:00-05:00" };
    await e.store.crearCaptura(anterior);
    return { ...e, anterior, pedidoC: { ...e.pedido, anterior: { capturaId: anterior.id, vistas: Array(8).fill(VISTA) } } };
  }
  const conCambio = (cambios: string[]) => () => ({
    texto: JSON.stringify({ vistas: [], elementos: cambios.map((c, i) => elemento(i + 1, { cambio: c })) }),
  });

  it("manda las 8 vistas actuales y las 8 de la foto anterior, guarda el cambio de cada elemento y las vistas de antes", async () => {
    const e = await conAnterior(conCambio(["avanzo", "igual"]));
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedidoC);
    assert.equal(a.versionInstrucciones, "i360-comparar-v1");
    assert.equal(a.capturaAnteriorId, e.anterior.id);
    assert.equal(a.vistasAnteriores, 8);
    assert.deepEqual(a.resultados.map((r) => r.cambio), ["avanzo", "igual", null]);
    const pedida = e.ia.pedidas[0];
    assert.equal(pedida.imagenes.length, 16);
    assert.equal(pedida.imagenes[8].etiqueta, "Vista 1 (anterior, 23-11-2026)");
    assert.match(pedida.sistema, /foto ANTERIOR/);
    assert.match(pedida.texto, /Foto anterior: 23-11-2026/);
    assert.equal(e.archivos.contenido.size, 16);
    assert.equal((await vistaAnalisis(e.ctx(MARTA), a.id, 3, "anterior")).length, 4);
  });

  it("un retroceso visible frente a la foto anterior sale como posible no conformidad", async () => {
    const e = await conAnterior(conCambio(["retrocedio", "avanzo"]));
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedidoC);
    assert.deepEqual([a.resultados[0].estadoPropuesto, a.resultados[0].regla], ["posible_nc", "R10"]);
    assert.match(a.resultados[0].motivo, /23-11-2026/);
  });

  it("la foto anterior debe ser del mismo punto y de una fecha más vieja", async () => {
    const e = await conAnterior();
    const posterior: Captura = { ...e.anterior, id: "5b3e4c74-4e5a-4f2d-9b2a-8f3b4c5d6e7f", tomadaEn: "2026-12-01T09:00:00-05:00" };
    await e.store.crearCaptura(posterior);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, anterior: { capturaId: posterior.id, vistas: [VISTA] } }), /fecha más vieja/);
    await assert.rejects(analizarCaptura(e.ctx(LUIS), e.captura.id, { ...e.pedido, anterior: { capturaId: "6c4f5d85-5f6b-4a3e-8c3b-9a4c5d6e7f80", vistas: [VISTA] } }), /no es de este punto/);
  });

  it("sin foto anterior el análisis no lleva cambio (funciona antes de correr el bloque 5)", async () => {
    const e = await entorno();
    const a = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido);
    assert.equal(a.capturaAnteriorId, undefined);
    assert.equal("cambio" in a.resultados[0], false);
  });

  it("el historial de un elemento: lo que vio la IA en cada fecha y lo que validó la persona", async () => {
    const e = await conAnterior(conCambio(["avanzo", "igual"]));
    const primero = await analizarCaptura(e.ctx(LUIS), e.anterior.id, e.pedido); // the older photo, without comparison
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: primero.resultados[0].id, estado: "en_ejecucion" }] });
    const segundo = await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedidoC);
    await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: segundo.resultados[0].id, estado: "ejecutado_visualmente", nota: "Terminado" }] });
    const h = await historialElemento(e.ctx(MARTA), { modelId: M, guid: MURO });
    assert.deepEqual(h.resultados.map((r) => [r.tomadaEn, r.cambio ?? null, r.tomadaEnAnterior]), [
      ["2026-11-30T09:00:00-05:00", "avanzo", "2026-11-23T09:00:00-05:00"],
      ["2026-11-23T09:00:00-05:00", null, null],
    ]);
    assert.deepEqual(h.estados.map((x) => [x.estado, x.nota]), [["ejecutado_visualmente", "Terminado"], ["en_ejecucion", ""]]);
    await assert.rejects(historialElemento(e.ctx(MARTA), { modelId: M, guid: "no-es-guid" }), /IFCGUID válido/);
  });
});

describe("foto validada antes que elemento validado (regla del dueño, 14-12-2026)", () => {
  it("solo el administrador o un inspector valida una foto lista, una sola vez y sin deshacerla", async () => {
    const e = await entorno({ sinValidar: true });
    // Marta is not an inspector; Luis is (and the administrator always is).
    assert.equal((await estado(e.ctx(MARTA))).esInspector, false);
    assert.equal((await estado(e.ctx(LUIS))).esInspector, true);
    assert.equal((await listarCapturas(e.ctx(LUIS), e.punto.id))[0].puedeValidar, true);
    assert.equal((await listarCapturas(e.ctx(MARTA), e.punto.id))[0].puedeValidar, false);
    await assert.rejects(validarCaptura(e.ctx(MARTA), e.captura.id, {}), /administradores del proyecto y los inspectores/);

    const v = await validarCaptura(e.ctx(LUIS), e.captura.id, { nota: "Muros del eje 3 completos" });
    assert.equal(v.validadaPorNombre, "Luis Inspector");
    assert.equal(v.validacionNota, "Muros del eje 3 completos");
    assert.equal(v.puedeValidar, false);
    await assert.rejects(validarCaptura(e.ctx(ADMIN), e.captura.id, {}), /ya la validó Luis Inspector/);
    // A validated photo is not un-validated.
    await assert.rejects(e.store.actualizarCaptura(P, e.captura.id, { validadaEn: null }), /ya está validada/);
  });

  it("una foto que se está subiendo o anulada no se valida", async () => {
    const e = await entorno({ sinValidar: true });
    await e.store.actualizarCaptura(P, e.captura.id, { estado: "subiendo" });
    await assert.rejects(validarCaptura(e.ctx(LUIS), e.captura.id, {}), /todavía no está en Trimble Connect/);
    await e.store.actualizarCaptura(P, e.captura.id, { estado: "anulada", motivo: "Foto borrosa" });
    await assert.rejects(validarCaptura(e.ctx(LUIS), e.captura.id, {}), /está anulada/);
  });

  it("sin la foto validada no se acepta ni se corrige la propuesta de la IA", async () => {
    const e = await entorno({ sinValidar: true });
    const [muro] = (await analizarCaptura(e.ctx(LUIS), e.captura.id, e.pedido)).resultados;
    await assert.rejects(validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion", porcentaje: 40 }] }), /Primero valide la foto del 30-11-2026/);
    assert.equal((await estadosVigentes(e.ctx(LUIS))).length, 0);

    await validarCaptura(e.ctx(LUIS), e.captura.id, {});
    assert.deepEqual(await validarResultados(e.ctx(LUIS), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion", porcentaje: 40 }] }), { validados: 1, omitidos: 0 });
    const [vigente] = await estadosVigentes(e.ctx(LUIS));
    assert.deepEqual([vigente.estado, vigente.porcentaje, vigente.capturaId], ["en_ejecucion", 40, e.captura.id]);
  });

  it("un editor que no es inspector analiza con IA pero no valida estados", async () => {
    const e = await entorno();
    await guardarConfig(e.ctx(ADMIN), { codigoProyecto: "mal", editores: ["luis2", "marta3"], inspectores: ["luis2"], version: 1 });
    const [muro] = (await analizarCaptura(e.ctx(MARTA), e.captura.id, e.pedido)).resultados;
    await assert.rejects(validarResultados(e.ctx(MARTA), { decisiones: [{ resultadoId: muro.id, estado: "en_ejecucion" }] }), /los inspectores/);
    // A screen that does not send the inspectors keeps them.
    await guardarConfig(e.ctx(ADMIN), { codigoProyecto: "mal", editores: ["luis2"], version: 2 });
    assert.equal((await estado(e.ctx(LUIS))).esInspector, true);
  });

  it("el cambio a mano necesita una foto validada del punto y queda con esa foto", async () => {
    const e = await entorno({ sinValidar: true });
    const cambio = { modelId: M, guid: MURO, puntoId: e.punto.id, estado: "en_ejecucion", porcentaje: 30, nota: "Primeras hiladas", vistoEn: null };
    await assert.rejects(cambiarEstado(e.ctx(LUIS), cambio), /no tiene una foto validada/);
    await validarCaptura(e.ctx(LUIS), e.captura.id, {});
    const nuevo = await cambiarEstado(e.ctx(LUIS), cambio);
    assert.equal(nuevo.capturaId, e.captura.id);
  });
});
