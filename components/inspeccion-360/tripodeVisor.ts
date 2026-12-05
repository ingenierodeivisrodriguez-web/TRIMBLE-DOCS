// Draws and removes the provisional tripod of «Nuevo punto de captura» with the viewer's markup API.
// Only the tripod's own markups are ever removed: removeMarkups(undefined) would erase the user's markups too.
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import { marcasTripode } from "../../lib/inspeccion-360/tripode";
import type { Vec3 } from "../../lib/inspeccion-360/types";

/** Draws the tripod (rod, legs and label) and returns the ids of its markups; throws if the viewer refuses them. */
export async function dibujarTripode(markup: WorkspaceAPI.MarkupAPI, piso: Vec3, alturaM: number, etiqueta: string): Promise<number[]> {
  const { lineas, texto } = marcasTripode(piso, alturaM, etiqueta);
  const ids: number[] = [];
  const guardar = (creadas: { id?: number }[] | undefined) => {
    for (const m of creadas ?? []) if (typeof m.id === "number") ids.push(m.id);
  };
  try {
    guardar(await markup.addLineMarkups(lineas));
    // The label is extra: a viewer that draws lines but not text still shows the tripod.
    guardar(await markup.addTextMarkup([texto]).catch(() => []));
  } catch (err) {
    await borrarTripode(markup, ids);
    throw err;
  }
  return ids;
}

/** Removes only the given markups (never all of them). */
export async function borrarTripode(markup: WorkspaceAPI.MarkupAPI, ids: number[]): Promise<void> {
  if (!ids.length) return;
  await markup.removeMarkups([...ids]).catch(() => {});
}
