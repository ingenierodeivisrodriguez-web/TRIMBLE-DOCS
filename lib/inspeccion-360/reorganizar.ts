// Fase 3b of the owner's folder structure (07-12-2026): the photos uploaded before it are still in
// «Inspección 360 / torre / piso / unidad / Cnn» with the old name (MAL-TR1-P05-APT501-C01_20261126-0930_360.jpg).
// Each one is copied to «Inspección 360 / torre / piso / unidad» with the new name (2026-11-26_MAL-TR1-P05-APT501-C01.jpg)
// and its record points to the copy; the original stays where it was (nothing is deleted) until a person
// removes it by hand.

import { leerCodigo, nombreArchivo, rutaCarpetas } from "./codigos";
import { enBogota } from "./fechas";

/** Names of the new structure start with the date: 2026-11-26_… */
const NOMBRE_NUEVO = /^\d{4}-\d{2}-\d{2}_/;

export function esNombreAntiguo(nombre: string): boolean {
  return !NOMBRE_NUEVO.test(nombre);
}

interface LugarPunto {
  torre: string;
  piso: string;
  unidad: string;
  numero: number;
}

/**
 * The folder an old photo went to: «Inspección 360 / TR1 / P05 / APT501 / C01», read from the code in its
 * old name (the point's code when it was uploaded, even if the floor was renamed later); the point's
 * current place when the name cannot be read.
 */
export function carpetaAntigua(carpetaRaiz: string, nombreAntiguo: string, punto: LugarPunto): string[] {
  const p = leerCodigo(nombreAntiguo.split("_")[0]) ?? punto;
  return [carpetaRaiz, p.torre, p.piso, p.unidad, `C${String(p.numero).padStart(2, "0")}`];
}

/** An old photo and where it goes. */
export interface FotoAMover {
  fotoId: string;
  codigo: string;
  tomadaEn: string;
  /** The capture was cancelled: its photo is moved too (nothing stays behind) and stays cancelled. */
  anulada: boolean;
  nombreAntiguo: string;
  carpetaAntigua: string[];
  nombreNuevo: string;
  carpetaNueva: string[];
}

/** The result of moving one photo. */
export interface FotoMovida {
  fotoId: string;
  nombreNuevo: string;
  /** «Inspección 360 / TR1 / P05 / APT501 / 2026-11-26_MAL-TR1-P05-APT501-C01.jpg» */
  ruta: string;
  /** Where the original stays: «Inspección 360 / TR1 / P05 / APT501 / C01». */
  carpetaAntigua: string;
  /** It already had the new name (another person moved it): nothing was done. */
  yaEstaba: boolean;
}

interface FotoPlan {
  id: string;
  capturaId: string;
  nombreArchivo: string;
  estado: string;
  cdeFileId: string | null;
}
interface CapturaPlan {
  id: string;
  puntoId: string;
  tomadaEn: string;
  estado: string;
  creado: string;
}
interface PuntoPlan extends LugarPunto {
  id: string;
  codigo: string;
}

/**
 * The project's photos still in the old structure (already in Trimble Connect, old name) and their new
 * name and folder. They are taken in the order they were photographed, so two photos of a point the same
 * day get _2, _3… in that order, after the names already used (also by photos uploaded since). The same
 * list is computed again before moving each photo, so moving one does not change the others' names.
 */
export function planReorganizacion(carpetaRaiz: string, fotos: readonly FotoPlan[], capturas: readonly CapturaPlan[], puntos: readonly PuntoPlan[]): FotoAMover[] {
  const captura = new Map(capturas.map((c) => [c.id, c]));
  const punto = new Map(puntos.map((p) => [p.id, p]));
  const usados = new Set(fotos.map((f) => f.nombreArchivo));
  const pendientes = fotos
    .filter((f) => f.estado === "en_cde" && f.cdeFileId && esNombreAntiguo(f.nombreArchivo))
    .map((f) => ({ f, c: captura.get(f.capturaId) }))
    .map(({ f, c }) => ({ f, c, p: c ? punto.get(c.puntoId) : undefined }))
    .filter((x): x is { f: FotoPlan; c: CapturaPlan; p: PuntoPlan } => Boolean(x.c && x.p))
    .sort((a, b) => Date.parse(a.c.tomadaEn) - Date.parse(b.c.tomadaEn) || a.c.creado.localeCompare(b.c.creado) || a.f.id.localeCompare(b.f.id));
  return pendientes.map(({ f, c, p }) => {
    const local = enBogota(c.tomadaEn);
    let repetido = 1;
    while (usados.has(nombreArchivo(p.codigo, local, repetido))) repetido++;
    const nombreNuevo = nombreArchivo(p.codigo, local, repetido);
    usados.add(nombreNuevo);
    return {
      fotoId: f.id,
      codigo: p.codigo,
      tomadaEn: c.tomadaEn,
      anulada: c.estado === "anulada",
      nombreAntiguo: f.nombreArchivo,
      carpetaAntigua: carpetaAntigua(carpetaRaiz, f.nombreArchivo, p),
      nombreNuevo,
      carpetaNueva: rutaCarpetas(carpetaRaiz, p),
    };
  });
}

/** The old folders that keep the originals, without repeating, in order: «Inspección 360 / TR1 / P05 / APT501 / C01». */
export function carpetasAntiguas(fotos: readonly { carpetaAntigua: string[] | string }[]): string[] {
  const rutas = new Set(fotos.map((f) => (Array.isArray(f.carpetaAntigua) ? f.carpetaAntigua.join(" / ") : f.carpetaAntigua)));
  return [...rutas].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
}

/** Two contents are the same file (a copy left by an earlier attempt), byte by byte. */
export function mismoContenido(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
