"use client";

import * as WorkspaceAPI from "trimble-connect-workspace-api";
import { conLimite, UI_OCULTA } from "../../lib/presupuesto/visorIncrustado";

/** For the browser test page only: a stand-in for Trimble's viewer (the real one only opens inside Trimble Connect). */
export const visorDePrueba: { conectar: null | ((alEvento: (evento: string) => void) => Promise<WorkspaceAPI.WorkspaceAPI>) } = { conectar: null };

/** Hides Trimble's toolbar and panels, so only the model shows (they come back when models load). */
export async function ocultarBarras(ws: WorkspaceAPI.WorkspaceAPI) {
  for (const name of UI_OCULTA) await conLimite(ws.ui.setUI({ name, state: "hidden" }), 10_000, "sin respuesta").catch(() => undefined);
}

/**
 * Opens Trimble's viewer embedded in `marco` (the same steps for the budget's and the schedule's
 * side panels): connects, hands over the user's session (and a fresh one when it expires), opens
 * the project and hides Trimble's bars. `alEvento` gets the viewer's events (the selection…).
 */
export async function abrirVisorIncrustado(
  marco: HTMLIFrameElement,
  projectId: string,
  tokenTrimble: (fresh?: boolean) => Promise<string>,
  alEvento: (evento: string) => void,
): Promise<WorkspaceAPI.WorkspaceAPI> {
  let ws: WorkspaceAPI.WorkspaceAPI | null = null;
  const conectar = visorDePrueba.conectar ?? ((cb: (evento: string) => void) => WorkspaceAPI.connect(marco, cb, 30000));
  ws = await conectar((evento: string) => {
    if (/session\.?invalid/i.test(evento)) void tokenTrimble(true).then((t) => (t ? ws?.embed.setTokens({ accessToken: t }) : undefined));
    alEvento(evento);
  });
  const token = await tokenTrimble();
  if (!token) throw new Error("No hay una sesión de Trimble disponible: recargue Trimble Connect (F5).");
  if (!(await conLimite(ws.embed.setTokens({ accessToken: token }), 45_000, "El visor no respondió al entregarle la sesión."))) throw new Error("El visor no aceptó la sesión.");
  if (!(await conLimite(ws.embed.init3DViewer({ projectId }), 45_000, "El visor no respondió al abrir el proyecto."))) throw new Error("El visor no abrió el proyecto.");
  await ocultarBarras(ws);
  return ws;
}
