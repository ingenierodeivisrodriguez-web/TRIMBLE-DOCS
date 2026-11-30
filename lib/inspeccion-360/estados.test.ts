import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ESQUEMA_RESPUESTA, ESTADOS, leerRespuesta, listaParaIA, NOMBRE_ESTADO, proponer, type RespuestaElemento, verificablePorFoto } from "./estados";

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
