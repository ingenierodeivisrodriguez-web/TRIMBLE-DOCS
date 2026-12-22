import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ifcGuidToUuid, uuidToIfcGuid } from "../propiedades/ifcGuid";
import { MapaGuids, type Visor } from "./viewerMap";

const REVIT_GUID = "3CqVfw$t15ihB2vPgB1wri";
const IFC_UUID = "e9ae8a6f-bdd4-4d6e-8b42-b39a0b07a2a1";
const IFC_GUID = uuidToIfcGuid(IFC_UUID)!;
const OTRO_GUID = "1hOSvn6df7F8_7GcBWlRGQ";

// A fake viewer with one model (it answers GUIDs as UUIDs): object 7 was found before by its GUID, 8 is an IFC object (its external
// id is the GUID as a UUID), 9 is a Revit object (GUID only as a property), 10 has no GUID at all.
function visor(): Visor {
  return {
    getModels: async () => [{ id: "m1", versionId: "v1", name: "Estructura" }],
    convertToObjectRuntimeIds: async (_m: string, ids: string[]) => ids.map((g) => (g === ifcGuidToUuid(OTRO_GUID) ? 7 : undefined)),
    convertToObjectIds: async (_m: string, ids: number[]) => ids.map((id) => (id === 8 ? IFC_UUID : "")),
    getObjectProperties: async (_m: string, ids: number[]) =>
      ids.map((id) => ({ id, properties: id === 9 ? [{ name: "Datos de identidad", properties: [{ name: "IfcGUID", value: REVIT_GUID }] }] : [] })),
  } as unknown as Visor;
}

describe("del clic en el modelo a su IFCGUID (vínculo actividad ↔ elementos, fase 3)", () => {
  it("lee el IFCGUID de lo ya ubicado, del id externo o de la propiedad, y omite lo que no tiene", async () => {
    const v = visor();
    const mapa = new MapaGuids();
    await mapa.ubicar(v, [{ ifcGuid: OTRO_GUID, modelId: "m1" }]);
    const guids = await mapa.guidsDe(v, [{ modelId: "m1", objectRuntimeIds: [7, 8, 9, 10] }]);
    assert.deepEqual(guids.sort(), [OTRO_GUID, IFC_GUID, REVIT_GUID].sort());
  });

  it("una selección vacía no da ninguno", async () => {
    assert.deepEqual(await new MapaGuids().guidsDe(visor(), [{ modelId: "m1", objectRuntimeIds: [] }]), []);
  });
});
