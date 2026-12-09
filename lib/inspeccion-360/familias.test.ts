import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FAMILIAS, familiaDe, NOMBRE_FAMILIA } from "./familias";

describe("la familia de cada elemento, para su miniatura", () => {
  it("por la clase IFC", () => {
    assert.equal(familiaDe("IFCSLAB", "Losa entrepiso L-04"), "losa");
    assert.equal(familiaDe("IfcColumn", "C-08"), "columna");
    assert.equal(familiaDe("IFCBEAM"), "viga");
    assert.equal(familiaDe("IFCDOOR", "P-03"), "puerta");
    assert.equal(familiaDe("IFCWINDOW"), "ventana");
    assert.equal(familiaDe("IFCFURNISHINGELEMENT", "Mueble cocina"), "mueble");
    assert.equal(familiaDe("IFCFURNITURE"), "mueble");
    assert.equal(familiaDe("IFCSTAIRFLIGHT"), "escalera");
    assert.equal(familiaDe("IFCRAILING"), "baranda");
    assert.equal(familiaDe("IFCCOVERING", "Enchape baño"), "enchape");
    assert.equal(familiaDe("IFCPIPESEGMENT"), "tuberia");
    assert.equal(familiaDe("IFCDUCTSEGMENT"), "ducto");
    assert.equal(familiaDe("IFCCABLECARRIERSEGMENT"), "cable");
    assert.equal(familiaDe("IFCSANITARYTERMINAL", "Inodoro"), "sanitario");
    assert.equal(familiaDe("IFCLIGHTFIXTURE"), "luminaria");
    assert.equal(familiaDe("IFCAIRTERMINAL"), "terminal");
    assert.equal(familiaDe("IFCMEMBER", "S_900mm"), "perfil");
    assert.equal(familiaDe(" ifcfooting "), "zapata");
  });

  it("los muros: mampostería, partición liviana o fachada según el nombre", () => {
    assert.equal(familiaDe("IFCWALLSTANDARDCASE", "Muro 3 Genérico - 200 mm"), "muro");
    assert.equal(familiaDe("IFCWALL", "Tabique"), "particion");
    assert.equal(familiaDe("IFCWALL", "Muro 4 Partición con yeso (Divisorio)"), "particion");
    assert.equal(familiaDe("IFCWALL", "DRYWALL 12 mm"), "particion");
    assert.equal(familiaDe("IFCWALL", "Muro cortina fachada norte"), "fachada");
    assert.equal(familiaDe("IFCCURTAINWALL", "MC-01"), "fachada");
  });

  it("un elemento genérico (proxy) por su nombre; si no dice nada, «otro»", () => {
    assert.equal(familiaDe("IFCBUILDINGELEMENTPROXY", "Mesón derecha cocina"), "mueble");
    assert.equal(familiaDe("IFCBUILDINGELEMENTPROXY", "Lavamanos"), "sanitario");
    assert.equal(familiaDe("IFCBUILDINGELEMENTPROXY", "Bloque genérico"), "otro");
    assert.equal(familiaDe("", ""), "otro");
  });

  it("cada familia tiene su nombre", () => {
    for (const f of FAMILIAS) assert.ok(NOMBRE_FAMILIA[f], f);
  });
});
