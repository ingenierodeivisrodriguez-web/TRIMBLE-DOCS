// A floor's plan taken from the 3D viewer (fase 2 of 04-12-2026: the test that measures the viewer).
// Keeps the person's camera and section planes, puts the cut 1.2 m above the floor and a top
// orthographic camera framing the floor's reference element, takes a snapshot with the cut each
// way (+Z and −Z: which one hides the upper floors is what is measured), reads back the camera the
// viewer really applied, and always puts the person's view back. Nothing is written in the models.
// Fase 2b: the viewer does not keep the orthoSize asked for (2.2 m asked, 21.45 m applied in the
// owner's test), so two marks of pure colour are put in the model as icons at known spots and found
// in the snapshot: their two spots calibrate the image whatever the viewer's zoom.

import type { ViewerAPI } from "trimble-connect-workspace-api";
import { buscarMarca, COLORES_MARCA, corteDePlanta, SENTIDO_CORTE, encuadrePlanta, type EncuadrePlanta, puntosDeMarca } from "../../lib/inspeccion-360/capturaPlanta";
import type { Caja } from "../../lib/inspeccion-360/elementos";
import { type Calibracion, calibrarConDos } from "../../lib/inspeccion-360/plano";

export interface ImagenPrueba {
  sentido: 1 | -1;
  dataUrl: string;
  ancho: number;
  alto: number;
}

export interface ResultadoPrueba {
  encuadre: EncuadrePlanta;
  imagenes: ImagenPrueba[];
  /** The camera as the viewer reports it after being set (what it really applied). */
  camaraLeida: unknown;
  /** Something that went wrong but did not stop the test (shown to the person). */
  avisos: string[];
  /** The two marks: where they were put in the model and where they were found in the +Z image (null: not found). */
  marcas: { modelo: { x: number; y: number }; color: string; imagen: { u: number; v: number; n: number } | null }[];
  /** The +Z image's calibration from the two marks, or why there is none. */
  calibracionMarcas: Calibracion | string;
}

/** Ids of the marks' icons, far from the points' (1, 2, 3…). */
const ID_MARCA = 900001;

/** A disc of pure colour as a PNG data URI, for addIcon. */
function iconoDisco(rgb: readonly [number, number, number]): string {
  const lienzo = document.createElement("canvas");
  lienzo.width = 32;
  lienzo.height = 32;
  const g = lienzo.getContext("2d");
  if (!g) throw new Error("El navegador no pudo preparar las marcas.");
  g.beginPath();
  g.arc(16, 16, 15, 0, 2 * Math.PI);
  g.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
  g.fill();
  return lienzo.toDataURL("image/png");
}

/** The pixels of an image (RGBA). */
function pixelesDe(dataUrl: string): Promise<{ datos: Uint8ClampedArray; ancho: number; alto: number }> {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => {
      const lienzo = document.createElement("canvas");
      lienzo.width = img.naturalWidth;
      lienzo.height = img.naturalHeight;
      const g = lienzo.getContext("2d", { willReadFrequently: true });
      if (!g) return mal(new Error("El navegador no pudo leer la imagen."));
      g.drawImage(img, 0, 0);
      ok({ datos: g.getImageData(0, 0, lienzo.width, lienzo.height).data, ancho: lienzo.width, alto: lienzo.height });
    };
    img.onerror = () => mal(new Error("No se pudo leer la imagen del visor."));
    img.src = dataUrl;
  });
}

/** How long the viewer gets to draw after a change (ms). */
const ESPERA_DIBUJO = 1500;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function tamanoDe(dataUrl: string): Promise<{ ancho: number; alto: number }> {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => ok({ ancho: img.naturalWidth, alto: img.naturalHeight });
    img.onerror = () => mal(new Error("No se pudo leer la imagen del visor."));
    img.src = dataUrl;
  });
}

/** The section planes as addSectionPlane takes them back (without the ids the viewer gave them). */
const sinId = (l: Awaited<ReturnType<ViewerAPI["getSectionPlanes"]>>) => l.map(({ id: _id, ...resto }) => resto);

export async function probarPlantaDelModelo(viewer: ViewerAPI, caja: Caja, avisar: (texto: string) => void): Promise<ResultadoPrueba> {
  const avisos: string[] = [];
  avisar("Guardando su vista del visor…");
  const camara0 = await viewer.getCamera();
  const planos0 = await viewer.getSectionPlanes().catch(() => []);
  // The image's proportion is the viewer's: a snapshot of the view as it is now tells it.
  const { ancho, alto } = await tamanoDe(await viewer.getSnapshot());
  const encuadre = encuadrePlanta(caja, ancho / Math.max(alto, 1));
  const imagenes: ImagenPrueba[] = [];
  let camaraLeida: unknown = null;
  const sitios = puntosDeMarca(caja);
  const iconos = sitios.map((p, i) => ({ id: ID_MARCA + i, iconPath: iconoDisco(COLORES_MARCA[i]), position: p, size: 24 }));
  let conMarcas = false;
  try {
    avisar("Poniendo la cámara en planta sobre el piso…");
    await viewer.setCamera(encuadre.camara, { animationTime: 0 });
    try {
      await viewer.addIcon(iconos);
      conMarcas = true;
    } catch (err) {
      avisos.push(`El visor no aceptó las marcas de color: ${err instanceof Error ? err.message : String(err)}`);
    }
    // The cut each way was measured on 04-12-2026: +Z (SENTIDO_CORTE) shows the floor's plan.
    for (const sentido of [SENTIDO_CORTE]) {
      avisar(`Cortando a 1,20 m (sentido ${sentido > 0 ? "+Z" : "−Z"}) y tomando la imagen…`);
      await viewer.removeSectionPlanes().catch(() => {});
      try {
        await viewer.addSectionPlane({ ...corteDePlanta(caja, sentido), controlsVisible: false });
      } catch (err) {
        avisos.push(`El visor no aceptó el corte ${sentido > 0 ? "+Z" : "−Z"}: ${err instanceof Error ? err.message : String(err)}`);
      }
      await esperar(ESPERA_DIBUJO);
      if (camaraLeida === null) camaraLeida = await viewer.getCamera().catch(() => null);
      const dataUrl = await viewer.getSnapshot();
      imagenes.push({ sentido, dataUrl, ...(await tamanoDe(dataUrl)) });
    }
  } finally {
    avisar("Devolviendo su vista del visor…");
    if (conMarcas) await viewer.removeIcon(iconos).catch(() => avisos.push("No se pudieron quitar las marcas de color: recargue el visor."));
    await viewer.removeSectionPlanes().catch(() => {});
    if (planos0.length) await viewer.addSectionPlane(sinId(planos0)).catch(() => avisos.push("No se pudieron volver a poner sus cortes del visor."));
    await viewer.setCamera(camara0, { animationTime: 0 }).catch(() => avisos.push("No se pudo volver a poner su cámara del visor."));
  }
  avisar("Buscando las marcas en la imagen…");
  const marcas: ResultadoPrueba["marcas"] = sitios.map((p, i) => ({ modelo: { x: p.x, y: p.y }, color: `rgb(${COLORES_MARCA[i].join(", ")})`, imagen: null }));
  const conCorte = imagenes.find((im) => im.sentido === SENTIDO_CORTE);
  if (conCorte) {
    const px = await pixelesDe(conCorte.dataUrl);
    marcas.forEach((m, i) => (m.imagen = buscarMarca(px.datos, px.ancho, px.alto, COLORES_MARCA[i])));
  }
  const [a, b] = marcas;
  const calibracionMarcas: Calibracion | string = a.imagen && b.imagen ? calibrarConDos(a.modelo, a.imagen, b.modelo, b.imagen) : "No se encontraron las dos marcas de color en la imagen.";
  return { encuadre, imagenes, camaraLeida, avisos, marcas, calibracionMarcas };
}
