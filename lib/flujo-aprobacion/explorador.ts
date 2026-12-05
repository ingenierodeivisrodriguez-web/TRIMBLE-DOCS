/**
 * The floating explorer's filter by file type (redesign phase 6, 04-12-2026):
 * each file goes to a family by its extension, the filter offers only the
 * families present, and folders always stay so one can keep browsing.
 */

export type TipoArchivo = "PDF" | "Planos CAD" | "Modelos" | "Imágenes" | "Office" | "Otros";

const ORDEN: TipoArchivo[] = ["PDF", "Planos CAD", "Modelos", "Imágenes", "Office", "Otros"];

const POR_EXTENSION: Record<string, TipoArchivo> = {
  pdf: "PDF",
  dwg: "Planos CAD",
  dxf: "Planos CAD",
  dgn: "Planos CAD",
  ifc: "Modelos",
  ifczip: "Modelos",
  rvt: "Modelos",
  rfa: "Modelos",
  nwd: "Modelos",
  nwc: "Modelos",
  skp: "Modelos",
  trb: "Modelos",
  tekla: "Modelos",
  jpg: "Imágenes",
  jpeg: "Imágenes",
  png: "Imágenes",
  tif: "Imágenes",
  tiff: "Imágenes",
  gif: "Imágenes",
  bmp: "Imágenes",
  webp: "Imágenes",
  heic: "Imágenes",
  doc: "Office",
  docx: "Office",
  xls: "Office",
  xlsx: "Office",
  xlsm: "Office",
  ppt: "Office",
  pptx: "Office",
  csv: "Office",
};

/** «Planta piso 3.PDF» → "PDF"; without a known extension → "Otros". */
export function tipoArchivo(nombre: string): TipoArchivo {
  const punto = nombre.lastIndexOf(".");
  if (punto < 0) return "Otros";
  return POR_EXTENSION[nombre.slice(punto + 1).toLowerCase()] ?? "Otros";
}

/** The families present among these items' files, in a fixed order. */
export function tiposPresentes(items: { tipo: string; nombre: string }[]): TipoArchivo[] {
  const hay = new Set(items.filter((it) => it.tipo === "archivo").map((it) => tipoArchivo(it.nombre)));
  return ORDEN.filter((t) => hay.has(t));
}

/** The items shown with the filter: every folder, and the files of that family ("" = all). */
export function filtrarPorTipo<T extends { tipo: string; nombre: string }>(items: T[], tipo: TipoArchivo | ""): T[] {
  return tipo ? items.filter((it) => it.tipo !== "archivo" || tipoArchivo(it.nombre) === tipo) : items;
}
