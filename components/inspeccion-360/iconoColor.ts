// Point icons for «Colores por punto»: the usual icon drawn a little smaller on a disc of the
// point's colour, so the icon shows the colour its elements are painted with. PNG data URIs, as
// addIcon takes them (Fase 0).

const hechos = new Map<string, Promise<string>>();

/** The icon `base` (a PNG data URI) inside a ring of `color`; `base` itself if it cannot be drawn. */
export function iconoConAnillo(base: string, color: string): Promise<string> {
  const clave = `${color}|${base}`;
  let p = hechos.get(clave);
  if (!p) {
    p = new Promise<string>((ok) => {
      const img = new Image();
      img.onload = () => {
        const lienzo = document.createElement("canvas");
        lienzo.width = 64;
        lienzo.height = 64;
        const g = lienzo.getContext("2d");
        if (!g) return ok(base);
        g.beginPath();
        g.arc(32, 32, 31, 0, 2 * Math.PI);
        g.fillStyle = color;
        g.fill();
        g.drawImage(img, 9, 9, 46, 46);
        ok(lienzo.toDataURL("image/png"));
      };
      img.onerror = () => ok(base);
      img.src = base;
    });
    hechos.set(clave, p);
  }
  return p;
}

const pines = new Map<string, Promise<string>>();

/** The pin of an action in a colour, as a PNG data URI for the 3D viewer's icons (tip at the bottom). */
export function iconoPin(color: string): Promise<string> {
  let p = pines.get(color);
  if (!p) {
    p = new Promise<string>((ok) => {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="64" viewBox="0 0 30 40">` +
        `<path d="M15 39C15 39 2 23.5 2 14.5a13 13 0 0 1 26 0C28 23.5 15 39 15 39z" fill="${color}" stroke="#fff" stroke-width="2.5"/>` +
        `<circle cx="15" cy="14.5" r="5" fill="#fff"/></svg>`;
      const img = new Image();
      img.onload = () => {
        const lienzo = document.createElement("canvas");
        lienzo.width = 48;
        lienzo.height = 64;
        const g = lienzo.getContext("2d");
        if (!g) return ok("");
        g.drawImage(img, 0, 0, 48, 64);
        ok(lienzo.toDataURL("image/png"));
      };
      img.onerror = () => ok("");
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
    pines.set(color, p);
  }
  return p;
}
