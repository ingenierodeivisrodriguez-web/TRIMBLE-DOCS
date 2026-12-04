"use client";

import PanelInspeccion from "../../components/inspeccion-360/PanelInspeccion";
import ProyectoInspeccion from "../../components/inspeccion-360/ProyectoInspeccion";
import ExtensionShell, { type ShellTexts } from "../../components/trimble/ExtensionShell";

const TEXTOS: ShellTexts = {
  menuTitle: "Inspección 360°",
  menuIcon: "/icon-inspeccion-360.svg",
  menuCommand: "inspeccion360_proyecto",
  notEmbedded: "Esta página debe abrirse dentro de Trimble Connect, desde el menú del proyecto (extensión «Inspección 360°»).",
  consent: "Trimble Connect está pidiendo tu autorización para que Inspección 360° pueda identificarte y leer el proyecto. Acepta el mensaje para continuar.",
};

/** The project's left menu: levels, points, actions, follow-up and configuration (the 3D viewer panel when opened there). */
export default function PaginaProyecto() {
  return (
    <ExtensionShell texts={TEXTOS}>
      {(shell) => (shell.viewer ? <PanelInspeccion {...shell} viewer={shell.viewer} /> : <ProyectoInspeccion {...shell} />)}
    </ExtensionShell>
  );
}
