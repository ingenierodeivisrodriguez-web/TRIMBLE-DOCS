import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ESQUEMA_COMPARAR, ESQUEMA_RESPUESTA, type Estado, ESTADOS, estadoDePorcentaje, leerPorcentaje, listaParaIA, leerRespuesta, llevaPorcentaje, NOMBRE_ESTADO, paraAnalizar, porcentajeDe, porcentajeFijo, porcentajeParaGuardar, proponer, type RespuestaElemento, resumenCambios, verificablePorFoto, yaEjecutado } from "./estados";

const r = (cambios: Partial<RespuestaElemento> = {}): RespuestaElemento => ({
  marca: 1,
  vista: 3,
  visibilidad: "completa",
  fraccionVisible: 0.9,
  estado: "en_ejecucion",
  confianza: 0.85,
  evidencia: "Mampostería hasta media altura.",
  defecto: "",
  ...cambios,
});

describe("reglas de evidencia: de la respuesta de la IA a la propuesta", () => {
  it("con buena evidencia, la propuesta es el estado que dio la IA", () => {
    assert.deepEqual(proponer("IFCWALL", r(), null), { estado: "en_ejecucion", regla: "R0", motivo: "" });
    assert.equal(proponer("IFCWALL", r({ estado: "ejecutado_visualmente", confianza: 0.9 }), null).estado, "ejecutado_visualmente");
  });

  it("el acero de refuerzo y las zapatas no se verifican con foto (ni se le preguntan a la IA)", () => {
    assert.equal(verificablePorFoto("IfcReinforcingBar"), false);
    assert.equal(verificablePorFoto("IFCFOOTING"), false);
    assert.equal(verificablePorFoto("IFCWALL"), true);
    assert.equal(proponer("IFCREINFORCINGBAR", r({ estado: "ejecutado_visualmente", confianza: 1 }), null).estado, "no_verificable");
  });

  it("si la IA no responde por un elemento, queda pendiente por revisión", () => {
    assert.deepEqual(proponer("IFCWALL", undefined, null).estado, "pendiente_revision");
  });

  it("tapado o fuera de la foto: no verificable en esta toma", () => {
    assert.equal(proponer("IFCWALL", r({ visibilidad: "oculto" }), null).estado, "no_verificable");
    assert.equal(proponer("IFCWALL", r({ visibilidad: "fuera_de_cuadro" }), null).regla, "R3");
  });

  it("un defecto visible es posible no conformidad", () => {
    const p = proponer("IFCWALL", r({ estado: "ejecutado_visualmente", defecto: "Mancha de humedad en la esquina superior" }), null);
    assert.equal(p.estado, "posible_nc");
    assert.match(p.motivo, /Mancha de humedad/);
  });

  it("duda, poca seguridad o poco visible: pendiente por revisión", () => {
    assert.equal(proponer("IFCWALL", r({ estado: "no_identificable" }), null).regla, "R5");
    assert.equal(proponer("IFCWALL", r({ confianza: 0.3 }), null).regla, "R6");
    assert.equal(proponer("IFCWALL", r({ visibilidad: "parcial", fraccionVisible: 0.4 }), null).regla, "R7");
  });

  it("retroceso frente al estado validado: posible no conformidad, sin tocar el validado", () => {
    const p = proponer("IFCWALL", r({ estado: "no_iniciado", confianza: 0.9 }), "ejecutado_visualmente");
    assert.equal(p.estado, "posible_nc");
    assert.equal(p.regla, "R8");
    assert.equal(proponer("IFCWALL", r({ estado: "ejecutado_visualmente", confianza: 0.95 }), "en_ejecucion").estado, "ejecutado_visualmente");
  });

  it("«ejecutado» con poca seguridad o sin evidencia baja a pendiente por revisión", () => {
    assert.equal(proponer("IFCWALL", r({ estado: "ejecutado_visualmente", confianza: 0.7 }), null).regla, "R9");
    assert.equal(proponer("IFCWALL", r({ estado: "ejecutado_visualmente", confianza: 0.95, evidencia: "" }), null).regla, "R9");
  });
});

describe("lectura de la respuesta de la IA", () => {
  it("toma solo los números pedidos, lleva los valores a su rango y se queda con el más seguro si uno se repite", () => {
    const texto = JSON.stringify({
      vistas: [{ vista: 2, util: false, motivo: "oscura" }, { vista: 3, util: true, motivo: "" }],
      elementos: [
        { marca: 1, vista: 3, visibilidad: "completa", fraccion_visible: 1.4, estado: "en_ejecucion", confianza: 0.6, evidencia: "a", defecto: "" },
        { marca: 1, vista: 4, visibilidad: "completa", fraccion_visible: 0.8, estado: "ejecutado_visualmente", confianza: 0.9, evidencia: "b", defecto: "" },
        { marca: 99, vista: 1, visibilidad: "completa", fraccion_visible: 1, estado: "no_iniciado", confianza: 1, evidencia: "", defecto: "" },
        { marca: 2, vista: 12, visibilidad: "rara", fraccion_visible: -1, estado: "terminado", confianza: 2, evidencia: "c", defecto: "" },
      ],
    });
    const { elementos, vistasNoUtiles } = leerRespuesta(texto, [1, 2]);
    assert.equal(elementos.size, 2);
    assert.equal(elementos.get(1)?.estado, "ejecutado_visualmente");
    assert.deepEqual(elementos.get(2), { marca: 2, vista: null, visibilidad: "parcial", fraccionVisible: 0, estado: "no_identificable", confianza: 1, evidencia: "c", defecto: "" });
    assert.deepEqual(vistasNoUtiles, [2]);
  });

  it("una respuesta que no es el JSON esperado se rechaza", () => {
    assert.throws(() => leerRespuesta("no es json", [1]), /formato esperado/);
    assert.throws(() => leerRespuesta('{"vistas": []}', [1]), /formato esperado/);
  });
});

describe("estados e instrucciones", () => {
  it("los seis estados tienen nombre en palabras de obra", () => {
    assert.equal(ESTADOS.length, 6);
    assert.equal(NOMBRE_ESTADO.no_verificable, "No verificable mediante fotografía");
    assert.equal(NOMBRE_ESTADO.posible_nc, "Posible no conformidad");
  });

  it("el esquema solo deja a la IA los cuatro estados que puede elegir", () => {
    assert.deepEqual(ESQUEMA_RESPUESTA.properties.elementos.items.properties.estado.enum, ["no_iniciado", "en_ejecucion", "ejecutado_visualmente", "no_identificable"]);
  });

  it("la lista para la IA: número, nombre, clase y distancia", () => {
    assert.equal(listaParaIA([{ numero: 7, nombre: "Muro medianero", claseNombre: "Muro", distancia: 2 }]), "7: Muro medianero (Muro, a 2 m del trípode)");
  });
});

describe("comparación con la foto anterior (Fase C)", () => {
  it("un retroceso visible frente a la foto anterior es posible no conformidad", () => {
    const p = proponer("IFCWALL", r({ estado: "en_ejecucion", cambio: "retrocedio", confianza: 0.8 }), null, "23-11-2026");
    assert.deepEqual([p.estado, p.regla], ["posible_nc", "R10"]);
    assert.match(p.motivo, /23-11-2026/);
  });

  it("con poca seguridad, el retroceso no se propone (queda pendiente por revisión)", () => {
    assert.equal(proponer("IFCWALL", r({ cambio: "retrocedio", confianza: 0.3 }), null).regla, "R6");
  });

  it("avanzar o seguir igual no cambia la propuesta", () => {
    assert.equal(proponer("IFCWALL", r({ cambio: "avanzo" }), null).estado, "en_ejecucion");
    assert.equal(proponer("IFCWALL", r({ cambio: "igual" }), null).estado, "en_ejecucion");
  });

  it("lee el cambio de la respuesta; uno desconocido queda como no comparable", () => {
    const texto = JSON.stringify({ vistas: [], elementos: [
      { marca: 1, vista: 1, visibilidad: "completa", fraccion_visible: 1, estado: "en_ejecucion", confianza: 0.9, evidencia: "a", defecto: "", cambio: "avanzo" },
      { marca: 2, vista: 1, visibilidad: "completa", fraccion_visible: 1, estado: "en_ejecucion", confianza: 0.9, evidencia: "a", defecto: "", cambio: "mejoro" },
    ] });
    const { elementos } = leerRespuesta(texto, [1, 2]);
    assert.equal(elementos.get(1)?.cambio, "avanzo");
    assert.equal(elementos.get(2)?.cambio, "no_comparable");
  });

  it("el esquema con comparación exige el cambio de cada elemento", () => {
    assert.ok(ESQUEMA_COMPARAR.properties.elementos.items.required.includes("cambio"));
    assert.deepEqual(ESQUEMA_COMPARAR.properties.elementos.items.properties.cambio.enum, ["avanzo", "igual", "retrocedio", "no_comparable"]);
    assert.ok(!(ESQUEMA_RESPUESTA.properties.elementos.items.required as readonly string[]).includes("cambio"));
  });

  it("resumen del análisis: cuántos avanzaron, siguieron igual, retrocedieron", () => {
    assert.equal(resumenCambios(["avanzo", "avanzo", "igual", "retrocedio", "no_comparable", null]), "2 avanzaron · 1 siguió igual · 1 retrocedió · 1 no se pudo comparar");
    assert.equal(resumenCambios([]), "");
  });
});

describe("los elementos ya ejecutados no se vuelven a mandar a la IA", () => {
  const elementos = [
    { clave: "m1|muro", numero: 1 },
    { clave: "m1|puerta", numero: 2 },
    { clave: "m1|mueble", numero: 3 },
    { clave: "m1|losa", numero: 4 },
  ];
  const vigentes = new Map<string, Estado>([
    ["m1|muro", "ejecutado_visualmente"],
    ["m1|puerta", "en_ejecucion"],
    ["m1|mueble", "ejecutado_visualmente"],
  ]);

  it("solo «Ejecutado visualmente» cuenta como ya ejecutado", () => {
    assert.equal(yaEjecutado("ejecutado_visualmente"), true);
    for (const e of ESTADOS.filter((x) => x !== "ejecutado_visualmente")) assert.equal(yaEjecutado(e), false, e);
    assert.equal(yaEjecutado(null), false);
    assert.equal(yaEjecutado(undefined), false);
  });

  it("deja por fuera los ejecutados y manda los demás (también los que no tienen estado), sin cambiar sus números", () => {
    const { enviar, ejecutados } = paraAnalizar(elementos, (e) => e.clave, vigentes);
    assert.deepEqual(enviar.map((e) => e.numero), [2, 4]);
    assert.deepEqual(ejecutados.map((e) => e.numero), [1, 3]);
  });

  it("con «Revisar también los ya ejecutados» manda todos", () => {
    const { enviar, ejecutados } = paraAnalizar(elementos, (e) => e.clave, vigentes, true);
    assert.equal(enviar.length, 4);
    assert.equal(ejecutados.length, 0);
  });

  it("sin estados validados manda todos", () => {
    assert.equal(paraAnalizar(elementos, (e) => e.clave, new Map()).enviar.length, 4);
  });
});

describe("% de ejecución de cada elemento", () => {
  it("No iniciado es 0 %, Ejecutado visualmente 100 %, En ejecución lo escribe la persona y los demás no llevan %", () => {
    assert.equal(porcentajeFijo("no_iniciado"), 0);
    assert.equal(porcentajeFijo("ejecutado_visualmente"), 100);
    assert.equal(porcentajeFijo("en_ejecucion"), null);
    assert.deepEqual(ESTADOS.filter(llevaPorcentaje), ["no_iniciado", "en_ejecucion", "ejecutado_visualmente"]);
  });

  it("el % escrito elige el estado: 0 no iniciado, 100 ejecutado, lo de en medio en ejecución", () => {
    assert.equal(estadoDePorcentaje(0), "no_iniciado");
    assert.equal(estadoDePorcentaje(1), "en_ejecucion");
    assert.equal(estadoDePorcentaje(90), "en_ejecucion");
    assert.equal(estadoDePorcentaje(100), "ejecutado_visualmente");
  });

  it("lee lo que se escribe en la casilla: entero de 0 a 100, vacío = sin medir", () => {
    assert.equal(leerPorcentaje(""), null);
    assert.equal(leerPorcentaje("  "), null);
    assert.equal(leerPorcentaje("40"), 40);
    assert.equal(leerPorcentaje("90 %"), 90);
    assert.equal(leerPorcentaje("100"), 100);
    assert.equal(leerPorcentaje("101"), undefined);
    assert.equal(leerPorcentaje("4,5"), undefined);
    assert.equal(leerPorcentaje("-3"), undefined);
    assert.equal(leerPorcentaje("abc"), undefined);
  });

  it("lo que se guarda con cada estado, y lo que no cuadra se rechaza con un mensaje claro", () => {
    assert.equal(porcentajeParaGuardar("no_iniciado", null), 0);
    assert.equal(porcentajeParaGuardar("ejecutado_visualmente", undefined), 100);
    assert.equal(porcentajeParaGuardar("ejecutado_visualmente", 100), 100);
    assert.equal(porcentajeParaGuardar("en_ejecucion", null), null);
    assert.equal(porcentajeParaGuardar("en_ejecucion", 40), 40);
    assert.equal(porcentajeParaGuardar("posible_nc", null), null);
    assert.throws(() => porcentajeParaGuardar("ejecutado_visualmente", 90), /siempre 100 %/);
    assert.throws(() => porcentajeParaGuardar("no_iniciado", 10), /siempre 0 %/);
    assert.throws(() => porcentajeParaGuardar("en_ejecucion", 100), /de 1 a 99 %/);
    assert.throws(() => porcentajeParaGuardar("en_ejecucion", 0), /de 1 a 99 %/);
    assert.throws(() => porcentajeParaGuardar("en_ejecucion", 40.5), /entero de 0 a 100/);
    assert.throws(() => porcentajeParaGuardar("pendiente_revision", 50), /no lleva % ejecutado/);
  });

  it("los estados guardados antes del bloque 14 se leen con el % fijo de su estado", () => {
    assert.equal(porcentajeDe({ estado: "ejecutado_visualmente" }), 100);
    assert.equal(porcentajeDe({ estado: "en_ejecucion", porcentaje: null }), null);
    assert.equal(porcentajeDe({ estado: "en_ejecucion", porcentaje: 65 }), 65);
    assert.equal(porcentajeDe({ estado: "no_verificable" }), null);
  });
});
