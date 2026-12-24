import type { CSSProperties } from "react";

// Line icons of the Requisitos BIM screens (16 × 16, they take the text's color).
const TRAZOS = {
  carpeta: "M1.8 12.4V3.9c0-.6.4-1 1-1h3.1l1.5 1.7h5.8c.6 0 1 .4 1 1v6.8c0 .6-.4 1-1 1H2.8c-.6 0-1-.4-1-1z",
  persona: "M5.3 5.4a2.7 2.7 0 1 0 5.4 0 2.7 2.7 0 1 0-5.4 0M2.9 13.6c.5-2.5 2.5-3.9 5.1-3.9s4.6 1.4 5.1 3.9",
  ajustes: "M2 4.5h6.2M11.8 4.5H14M2 11.5h2.2M7.8 11.5H14M8.2 4.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0M4.2 11.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 1 0-3.6 0",
  lupa: "M2.6 7a4.4 4.4 0 1 0 8.8 0 4.4 4.4 0 1 0-8.8 0M10.3 10.3l3.5 3.5",
  lapiz: "M2.6 13.4l.6-2.9 7.4-7.4c.6-.6 1.5-.6 2.1 0l.2.2c.6.6.6 1.5 0 2.1l-7.4 7.4zM9.4 4.3l2.3 2.3",
  ojo: "M1.5 8S4 3.6 8 3.6 14.5 8 14.5 8 12 12.4 8 12.4 1.5 8 1.5 8zM6 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  confirmar: "M2.2 8a5.8 5.8 0 1 0 11.6 0A5.8 5.8 0 1 0 2.2 8M5.5 8.2L7.3 10l3.3-3.7",
  apagar: "M2.2 8a5.8 5.8 0 1 0 11.6 0A5.8 5.8 0 1 0 2.2 8M4 4l8 8",
  abajo: "M4 6.2L8 10l4-3.8",
  derecha: "M6.2 4L10 8l-3.8 4",
  izquierda: "M9.8 4L6 8l3.8 4",
  edificio: "M3 14V3.2c0-.4.3-.7.7-.7h5c.4 0 .7.3.7.7V14M9.4 6.5h3c.4 0 .7.3.7.7V14M1.8 14h12.4M5.3 5.5h1.8M5.3 8.2h1.8M5.3 10.9h1.8",
  aviso: "M8 2.2l6.2 11.2H1.8zM8 6.6v3.2M8 11.6h.01",
  mover: "M2 4h5M2 8h4M2 12h5M9.5 5l3 3-3 3M12.5 8H8",
  lista: "M5.5 4H14M5.5 8H14M5.5 12H14M2 4h.01M2 8h.01M2 12h.01",
  cerrar: "M4 4l8 8M12 4l-8 8",
  copiar: "M6.5 5.5h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM10.5 5.5V3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2",
  imagen: "M2 3.5h12v9H2zM2 11l3.5-3.5L9 11l2-2 3 3M10 6.2h.01",
} as const;

export type NombreIcono = keyof typeof TRAZOS | "puntos";

export function Icono({ nombre, size = 16, style }: { nombre: NombreIcono; size?: number; style?: CSSProperties }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={nombre === "puntos" ? 2.6 : 1.6} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }} aria-hidden="true">
      <path d={nombre === "puntos" ? "M3.5 8h.01M8 8h.01M12.5 8h.01" : TRAZOS[nombre]} />
    </svg>
  );
}
