// Capture point codes (PROYECTO-TORRE-PISO-UNIDAD-Cnn), CDE file names and folders (entregable 7).

export const CODIGO = /^([A-Z0-9]{2,6})-([A-Z0-9]{2,6})-([A-Z0-9]{2,6})-([A-Z0-9]{2,10})-C([0-9]{2})$/;
const PROYECTO = /^[A-Z0-9]{2,6}$/;
const TORRE_PISO = /^[A-Z0-9]{2,6}$/;
const UNIDAD = /^[A-Z0-9]{2,10}$/;

export interface PartesCodigo {
  proyecto: string;
  torre: string;
  piso: string;
  unidad: string;
  numero: number;
}

/** "Torre 1" → "TORRE1", "apt 501" → "APT501": capitals, no accents, spaces or dashes. */
export function normalizarSegmento(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** Why a part of the code is not valid ("" when it is). */
export function errorSegmento(parte: keyof PartesCodigo, valor: string | number): string {
  if (parte === "numero") return Number.isInteger(valor) && Number(valor) >= 1 && Number(valor) <= 99 ? "" : "El número del punto va de 1 a 99.";
  const v = String(valor);
  if (parte === "proyecto") return PROYECTO.test(v) ? "" : "El código del proyecto lleva de 2 a 6 letras o números (por ejemplo MAL).";
  if (parte === "unidad") return UNIDAD.test(v) ? "" : "La unidad lleva de 2 a 10 letras o números (APT501, LC03, PAS, ESC1…).";
  return TORRE_PISO.test(v) ? "" : `${parte === "torre" ? "La torre" : "El piso"} lleva de 2 a 6 letras o números (TR1, P05, S1, CUB…).`;
}

export function armarCodigo(p: PartesCodigo): string {
  for (const k of ["proyecto", "torre", "piso", "unidad", "numero"] as const) {
    const e = errorSegmento(k, p[k]);
    if (e) throw new Error(e);
  }
  return `${p.proyecto}-${p.torre}-${p.piso}-${p.unidad}-C${String(p.numero).padStart(2, "0")}`;
}

export function leerCodigo(codigo: string): PartesCodigo | null {
  const m = CODIGO.exec(codigo);
  if (!m || Number(m[5]) < 1) return null;
  return { proyecto: m[1], torre: m[2], piso: m[3], unidad: m[4], numero: Number(m[5]) };
}

/** The next point number of a unit: one more than the highest ever used (codes are never reused). */
export function siguienteNumero(puntos: { torre: string; piso: string; unidad: string; numero: number }[], torre: string, piso: string, unidad: string): number {
  let mayor = 0;
  for (const p of puntos) if (p.torre === torre && p.piso === piso && p.unidad === unidad && p.numero > mayor) mayor = p.numero;
  return mayor + 1;
}

/** The units that already have active points on a floor (APT501, APT502…), in natural order, for the new point's chips. */
export function unidadesDelPiso(puntos: { torre: string; piso: string; unidad: string; estado?: string }[], torre: string, piso: string): string[] {
  const unidades = new Set<string>();
  for (const p of puntos) if (p.torre === torre && p.piso === piso && (p.estado ?? "activo") === "activo" && p.unidad) unidades.add(p.unidad);
  return [...unidades].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

/**
 * File name in the CDE (owner's folder structure of 07-12-2026): 2026-11-28_LAB-TR1-P04-APTO03-C01.jpg, the
 * date first as AAAA-MM-DD only in the name, so the unit's folder sorts by date (screens always show
 * DD-MM-AAAA). `repetido` adds _2, _3… when that point already has a photo that day.
 */
export function nombreArchivo(codigo: string, local: { anio: number; mes: number; dia: number }, repetido = 1): string {
  const d = (n: number, l = 2) => String(n).padStart(l, "0");
  const sufijo = repetido > 1 ? `_${repetido}` : "";
  return `${d(local.anio, 4)}-${d(local.mes)}-${d(local.dia)}_${codigo}${sufijo}.jpg`;
}

/** The folder of the floors' calibrated plans, under the root folder (owner's folder structure of 07-12-2026). */
export const CARPETA_PLANOS = "_Configuracion_y_Planos";

/** File name of a floor's plan in the CDE: TR1-P04_plano-calibrado.jpg (one file per floor; a newer plan is a new version of it). */
export function nombreArchivoPlano(torre: string, piso: string): string {
  return `${torre}-${piso}_plano-calibrado.jpg`;
}

/** Folders of a point's photos under the root folder: Inspección 360 / TR1 / P04 / APTO03 (no folder per point). */
export function rutaCarpetas(carpetaRaiz: string, p: { torre: string; piso: string; unidad: string }): string[] {
  return [carpetaRaiz, p.torre, p.piso, p.unidad];
}
