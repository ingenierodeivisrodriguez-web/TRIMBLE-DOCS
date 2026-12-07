// The 3D viewer panel's minimum width. Trimble Connect sets the panel's width (the person widens it by dragging
// its right edge; the Workspace API has no way to set it from the extension), so below this width the panel
// keeps its layout, scrolls sideways and asks to be widened.

/** The narrowest the panel's content gets, in px. */
export const ANCHO_MINIMO_PANEL = 540;

/** The notice for a panel narrower than the minimum (its width in px), or null when it is wide enough or not measured yet. */
export function avisoAnchoPanel(ancho: number): string | null {
  if (!(ancho > 0) || ancho >= ANCHO_MINIMO_PANEL) return null;
  return `El panel está angosto (${Math.round(ancho)} de ${ANCHO_MINIMO_PANEL} px): arrastre su borde derecho hacia la derecha hasta que desaparezca este aviso.`;
}
