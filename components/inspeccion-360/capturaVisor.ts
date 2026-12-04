// A floor's plan taken from the 3D viewer (fase 2 of 04-12-2026: the test that measures the viewer).
// Keeps the person's camera and section planes, puts the cut 1.2 m above the floor and a top
// orthographic camera framing the floor's reference element, takes a snapshot with the cut each
// way (+Z and −Z: which one hides the upper floors is what is measured), reads back the camera the
// viewer really applied, and always puts the person's view back. Nothing is written in the models.

import type { ViewerAPI } from "trimble-connect-workspace-api";
import { corteDePlanta, encuadrePlanta, type EncuadrePlanta } from "../../lib/inspeccion-360/capturaPlanta";
import type { Caja } from "../../lib/inspeccion-360/elementos";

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
  try {
    avisar("Poniendo la cámara en planta sobre el piso…");
    await viewer.setCamera(encuadre.camara, { animationTime: 0 });
    for (const sentido of [1, -1] as const) {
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
    await viewer.removeSectionPlanes().catch(() => {});
    if (planos0.length) await viewer.addSectionPlane(sinId(planos0)).catch(() => avisos.push("No se pudieron volver a poner sus cortes del visor."));
    await viewer.setCamera(camara0, { animationTime: 0 }).catch(() => avisos.push("No se pudo volver a poner su cámara del visor."));
  }
  return { encuadre, imagenes, camaraLeida, avisos };
}
