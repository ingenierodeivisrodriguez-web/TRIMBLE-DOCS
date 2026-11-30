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
