import type { Metadata } from "next";
import PaginaProyecto from "./PaginaProyecto";

export const metadata: Metadata = {
  title: "Inspección 360° - Trimble Connect",
  description: "Niveles, puntos de captura y fotos 360°, acciones y seguimiento de obra del proyecto.",
};

export default function Page() {
  return <PaginaProyecto />;
}
