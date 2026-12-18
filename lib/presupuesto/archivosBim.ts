// Which files of a Trimble Connect folder the 3D viewer can open as models.

/** Extensions Trimble Connect's 3D viewer opens (IFC, Revit, SketchUp, Tekla/TRB, CAD, Navisworks...). */
export const EXTENSIONES_BIM = ["ifc", "ifczip", "ifcxml", "rvt", "trb", "tekla", "skp", "dwg", "dxf", "dgn", "nwd", "nwc", "obj", "fbx", "las", "laz", "e57"] as const;

/** The lower-case extension of a file name ("" without one). */
export function extension(nombre: string): string {
  const i = nombre.lastIndexOf(".");
  return i > 0 ? nombre.slice(i + 1).toLowerCase() : "";
}

export function esArchivoBim(nombre: string): boolean {
  return (EXTENSIONES_BIM as readonly string[]).includes(extension(nombre));
}
