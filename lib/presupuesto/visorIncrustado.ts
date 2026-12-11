import type { ModeloBim } from "./types";
// Trimble Connect's own 3D viewer embedded in the budget page (Workspace API
// "embed"), with its toolbar and panels hidden: it opens Revit and IFC models
// (Trimble converts them) and lets the app read and colour their elements.
// Tested in the real Trimble Connect on 10-12-2026 (phase 0).

/** Trimble's documented address to embed its viewer in another page. */
export const URL_VISOR_INCRUSTADO = "https://web.connect.trimble.com/?isEmbedded=true";

/** Trimble's toolbar and panels, hidden so only the model shows (the models load from the app's own list). */
export const UI_OCULTA = ["MainToolbar", "SidePanel", "DetailsPanel"] as const;

/** The promise, or an error with `mensaje` if it doesn't settle in `ms` (the embedded viewer may never answer). */
export function conLimite<T>(promesa: Promise<T>, ms: number, mensaje: string): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, reject) => {
    reloj = setTimeout(() => reject(new Error(mensaje)), ms);
  });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(reloj));
}

/** The model most of these elements are in, to open the viewer with it. */
export function modeloMasUsado(elementos: { modelId: string }[]): string | null {
  const cuenta = new Map<string, number>();
  for (const e of elementos) if (e.modelId) cuenta.set(e.modelId, (cuenta.get(e.modelId) ?? 0) + 1);
  let mejor: string | null = null;
  for (const [id, n] of cuenta) if (!mejor || n > cuenta.get(mejor)!) mejor = id;
  return mejor;
}

/**
 * Every model of the project the viewer can open: the ones with elements
 * linked to partidas first (as the server counted them), then the rest by name.
 */
export function unirModelos(asociados: ModeloBim[], delVisor: { id: string; name?: string; versionId?: string }[]): ModeloBim[] {
  const out = [...asociados];
  const vistos = new Set(asociados.map((m) => m.fileId));
  const resto = delVisor
    .filter((m) => m.id && !vistos.has(m.id))
    .map((m) => ({ fileId: m.id, versionId: m.versionId ?? "", nombre: m.name || m.id, elementos: 0, esIfc: /\.ifc$/i.test(m.name ?? "") }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  for (const m of resto) {
    if (vistos.has(m.fileId)) continue;
    vistos.add(m.fileId);
    out.push(m);
  }
  return out;
}
