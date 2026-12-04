// A floor's plan taken from the 3D viewer (owner's OK of 04-12-2026; measured in Trimble in fase 2).
// Keeps the person's camera, section planes and icons; puts a top orthographic camera over the floor
// and the cut 1.2 m above it; takes one snapshot with two marks of pure colour (to calibrate: the
// viewer picks its own zoom) and one without them (the plan); and always puts the person's view
// back. Visibility is never touched (owner's decision: the elements the person hid stay hidden). The
// plan comes cut to the floor's zone, calibrated, or uncalibrated with the reason when the marks do
// not make sense. Nothing is written in the models.

import type { ViewerAPI } from "trimble-connect-workspace-api";
import { buscarMarca, calibracionConMarcas, calibracionRecortada, COLORES_MARCA, corteDePlanta, encuadrePlanta, puntosDeMarca, recorteEnImagen, zonaDePlanta } from "../../lib/inspeccion-360/capturaPlanta";
import type { Caja } from "../../lib/inspeccion-360/elementos";
import type { Calibracion } from "../../lib/inspeccion-360/plano";
import { type ImagenPlano, recortarImagen } from "./planoVisor";

export interface PlantaDelModelo extends ImagenPlano {
  /** null: the marks did not work out; `nota` says why and the person calibrates with two clicks. */
  calibracion: Calibracion | null;
  nota: string;
  /** Something of the person's view could not be put back (shown, the plan is kept). */
  aviso: string;
}

/** Ids of the marks' icons, far from the points' (1, 2, 3…). */
const ID_MARCA = 900001;
/** How long the viewer gets to draw after a change (ms). */
const ESPERA_DIBUJO = 1500;
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** The section planes as addSectionPlane takes them back (without the ids the viewer gave them). */
const sinId = (l: Awaited<ReturnType<ViewerAPI["getSectionPlanes"]>>) => l.map(({ id: _id, ...resto }) => resto);

/**
 * The plan of the floor whose reference element is `caja`, from the model. `puntos`: the floor's
 * capture points (they give the zone when the reference is small).
 */
export async function plantaDelModelo(viewer: ViewerAPI, caja: Caja, puntos: readonly { x: number; y: number }[], avisar: (texto: string) => void): Promise<PlantaDelModelo> {
  avisar("Guardando su vista del visor…");
  const camara0 = await viewer.getCamera();
  const planos0 = await viewer.getSectionPlanes().catch(() => []);
  const iconos0 = await viewer.getIcon().catch(() => []);
  // The image's proportion is the viewer's: a snapshot of the view as it is now tells it.
  const ahora = await pixelesDe(await viewer.getSnapshot());
  const zona = zonaDePlanta(caja, puntos);
  const encuadre = encuadrePlanta(caja, zona, ahora.ancho / Math.max(ahora.alto, 1));
  const sitios = puntosDeMarca(caja, encuadre);
  const marcas = sitios.map((p, i) => ({ id: ID_MARCA + i, iconPath: iconoDisco(COLORES_MARCA[i]), position: p, size: 24 }));
  let conMarcas = "";
  let planta = "";
  const problemas: string[] = [];
  try {
    avisar("Poniendo la cámara en planta sobre el piso y cortando a 1,20 m…");
    // The points' icons go away for a moment: they would come out in the plan.
    if (iconos0.length) await viewer.removeIcon(iconos0);
    await viewer.setCamera(encuadre.camara, { animationTime: 0 });
    await viewer.removeSectionPlanes();
    await viewer.addSectionPlane({ ...corteDePlanta(caja), controlsVisible: false });
    await viewer.addIcon(marcas);
    await esperar(ESPERA_DIBUJO);
    avisar("Tomando la planta…");
    conMarcas = await viewer.getSnapshot();
    await viewer.removeIcon(marcas);
    await esperar(ESPERA_DIBUJO);
    planta = await viewer.getSnapshot();
  } finally {
    avisar("Devolviendo su vista del visor…");
    await viewer.removeIcon(marcas).catch(() => {});
    await viewer.removeSectionPlanes().catch(() => {});
    if (planos0.length) await viewer.addSectionPlane(sinId(planos0)).catch(() => problemas.push("sus cortes"));
    await viewer.setCamera(camara0, { animationTime: 0 }).catch(() => problemas.push("su cámara"));
    if (iconos0.length) await viewer.addIcon(iconos0).catch(() => problemas.push("los íconos de los puntos"));
  }
  const aviso = problemas.length ? `No se pudieron volver a poner ${problemas.join(", ")} en el visor: recargue el visor.` : "";

  // Calibrated with the two marks; cut to the zone when there is one.
  avisar("Calibrando con las marcas…");
  const px = await pixelesDe(conMarcas);
  const [a, b] = COLORES_MARCA.map((c) => buscarMarca(px.datos, px.ancho, px.alto, c));
  const r = a && b ? calibracionConMarcas([sitios[0], sitios[1]], [a, b], { x: encuadre.cx, y: encuadre.cy }, px.ancho, px.alto) : "No se encontraron en la imagen las dos marcas de color.";
  const entera = { u0: 0, v0: 0, u1: px.ancho, v1: px.alto };
  if (typeof r === "string") {
    const img = await recortarImagen(planta, entera);
    return { ...img, calibracion: null, nota: `${r} Calibre el plano con dos clics.`, aviso };
  }
  const corte = (zona && recorteEnImagen(r.calibracion, zona, px.ancho, px.alto)) || entera;
  const img = await recortarImagen(planta, corte);
  const calibracion = calibracionRecortada(r.calibracion, corte, img.ancho / (corte.u1 - corte.u0));
  return { ...img, calibracion, nota: zona ? "" : "El 📍 es pequeño y el piso no tiene puntos: se dejó la imagen completa.", aviso };
}
