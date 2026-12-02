// A floor's background plan, in the browser: the 3D viewer's view as the person left it, or the
// first page of a PDF or an image, optionally cropped to the area the person marks, always turned
// into a JPEG small enough to send. Nothing is written in the models (owner's rule 1).

import type { ViewerAPI } from "trimble-connect-workspace-api";
import { MAX_BYTES_PLANO } from "../../lib/inspeccion-360/types";

export interface ImagenPlano {
  dataUrl: string;
  ancho: number;
  alto: number;
}

const MAX_LADO = 3000;
const bytesDe = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/** Draws an image into a JPEG of at most MAX_LADO px a side and below the size limit. */
function aJpeg(fuente: CanvasImageSource, ancho: number, alto: number): ImagenPlano {
  let escala = Math.min(1, MAX_LADO / Math.max(ancho, alto));
  for (let intento = 0; intento < 6; intento++) {
    const w = Math.max(1, Math.round(ancho * escala));
    const h = Math.max(1, Math.round(alto * escala));
    const lienzo = document.createElement("canvas");
    lienzo.width = w;
    lienzo.height = h;
    const g = lienzo.getContext("2d");
    if (!g) throw new Error("El navegador no pudo preparar la imagen del plano.");
    // White under transparent PDFs / PNGs (JPEG has no transparency).
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.drawImage(fuente, 0, 0, w, h);
    for (const calidad of [0.9, 0.8, 0.7]) {
      const dataUrl = lienzo.toDataURL("image/jpeg", calidad);
      if (bytesDe(dataUrl) <= MAX_BYTES_PLANO * 0.95) return { dataUrl, ancho: w, alto: h };
    }
    escala *= 0.8;
  }
  throw new Error("El plano es demasiado pesado aun reducido: pruebe con otra imagen.");
}

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => mal(new Error("No se pudo leer la imagen."));
    img.src = url;
  });
}

/** The first page of a PDF, or an image (JPG / PNG / WebP), as a JPEG. */
export async function imagenDeArchivo(archivo: File): Promise<ImagenPlano> {
  if (archivo.type === "application/pdf" || /\.pdf$/i.test(archivo.name)) {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const tarea = pdfjs.getDocument({ data: new Uint8Array(await archivo.arrayBuffer()) });
    try {
      const doc = await tarea.promise;
      const pagina = await doc.getPage(1);
      const base = pagina.getViewport({ scale: 1 });
      const vp = pagina.getViewport({ scale: MAX_LADO / Math.max(base.width, base.height) });
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.round(vp.width);
      lienzo.height = Math.round(vp.height);
      const g = lienzo.getContext("2d");
      if (!g) throw new Error("El navegador no pudo dibujar el PDF.");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, lienzo.width, lienzo.height);
      await pagina.render({ canvasContext: g, viewport: vp, canvas: lienzo } as Parameters<typeof pagina.render>[0]).promise;
      return aJpeg(lienzo, lienzo.width, lienzo.height);
    } finally {
      await tarea.destroy();
    }
  }
  if (!archivo.type.startsWith("image/")) throw new Error("Elija un PDF o una imagen (JPG, PNG).");
  const url = URL.createObjectURL(archivo);
  try {
    const img = await cargarImagen(url);
    return aJpeg(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The 3D viewer's view exactly as the person left it (owner's decision of 02-12-2026): their area,
 * orientation, zoom and sections; the camera is not touched. Calibrated afterwards with two spots.
 */
export async function tomarVistaActual(viewer: ViewerAPI): Promise<ImagenPlano> {
  const foto = await viewer.getSnapshot();
  const img = await cargarImagen(foto);
  return aJpeg(img, img.naturalWidth, img.naturalHeight);
}

/** The part of an image the person marked (image pixels), as a new JPEG. */
export async function recortarImagen(dataUrl: string, r: { u0: number; v0: number; u1: number; v1: number }): Promise<ImagenPlano> {
  const img = await cargarImagen(dataUrl);
  const u0 = Math.max(0, Math.round(Math.min(r.u0, r.u1)));
  const v0 = Math.max(0, Math.round(Math.min(r.v0, r.v1)));
  const w = Math.min(img.naturalWidth, Math.round(Math.max(r.u0, r.u1))) - u0;
  const h = Math.min(img.naturalHeight, Math.round(Math.max(r.v0, r.v1))) - v0;
  if (w < 10 || h < 10) throw new Error("El área marcada es demasiado pequeña.");
  const lienzo = document.createElement("canvas");
  lienzo.width = w;
  lienzo.height = h;
  const g = lienzo.getContext("2d");
  if (!g) throw new Error("El navegador no pudo recortar la imagen.");
  g.drawImage(img, u0, v0, w, h, 0, 0, w, h);
  return aJpeg(lienzo, w, h);
}
