// A floor's background plan, in the browser: a top view taken from the 3D viewer (orthographic
// camera looking straight down, the model cut at 1.2 m above the floor), or the first page of a PDF
// or an image, always turned into a JPEG small enough to send. The viewer's camera and section are
// put back as they were. Nothing is written in the models (owner's rule 1).

import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { Limites } from "../../lib/inspeccion-360/mapa";
import { type Calibracion, calibracionDeVista } from "../../lib/inspeccion-360/plano";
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

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A top view of the floor from the 3D viewer: orthographic camera over the floor's points looking
 * straight down (+Y up in the image, pitch 0 per camara.ts), the model cut between 0.6 m below the
 * floor and 1.2 m above it, and a snapshot. Returns it with the calibration it should have (an
 * estimate: the person checks it). The camera and the section are put back as they were.
 */
export async function tomarPlanta(viewer: ViewerAPI, l: Limites, pisoZ: number): Promise<ImagenPlano & { calibracion: Calibracion }> {
  const cx = (l.minX + l.maxX) / 2;
  const cy = (l.minY + l.maxY) / 2;
  const lado = Math.max(l.maxX - l.minX, l.maxY - l.minY) * 1.05;
  const antes = await viewer.getCamera();
  let caja = false;
  let foto: string;
  // What the viewer really used (it may fit the view its own way): the estimate follows it.
  let usada: { x: number; y: number; orthoSize: number } = { x: cx, y: cy, orthoSize: lado };
  try {
    try {
      // Section box in millimetres around the floor's band (position taken as its centre).
      await viewer.addSectionBox({ positionX: cx * 1000, positionY: cy * 1000, positionZ: (pisoZ + 0.3) * 1000, sizeX: lado * 3000, sizeY: lado * 3000, sizeZ: 1800, rotationX: 0, rotationY: 0, rotationZ: 0, rotationW: 1 } as Parameters<ViewerAPI["addSectionBox"]>[0]);
      caja = true;
    } catch {
      // Without a section the top view shows the floor above: the person sees it and can upload a PDF.
    }
    await viewer.setCamera({ position: { x: cx, y: cy, z: pisoZ + 60 }, pitch: 0, yaw: 0, projectionType: "ortho", orthoSize: lado }, { animationTime: 0 });
    await esperar(1800);
    foto = await viewer.getSnapshot();
    const c = await viewer.getCamera().catch(() => null);
    if (c?.position && typeof c.orthoSize === "number" && c.orthoSize > 0) usada = { x: c.position.x, y: c.position.y, orthoSize: c.orthoSize };
  } finally {
    if (caja) await viewer.removeSectionBox().catch(() => {});
    await viewer.setCamera(antes, { animationTime: 0 }).catch(() => {});
  }
  const img = await cargarImagen(foto);
  const jpeg = aJpeg(img, img.naturalWidth, img.naturalHeight);
  return { ...jpeg, calibracion: calibracionDeVista(usada.x, usada.y, usada.orthoSize, jpeg.ancho, jpeg.alto) };
}
