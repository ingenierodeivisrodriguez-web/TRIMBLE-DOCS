import type { PublicarApi } from "../../lib/publicar/client";
import type { PasoArchivo } from "../../lib/publicar/types";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Copies one followed file (over the version a person saw, or again when it
 * is missing in the destination) and waits, up to 3 minutes, for Trimble to
 * confirm an upload.
 */
export async function copiarSeguido(api: PublicarApi, archivoId: string, decision?: { siVersion: string } | "recopiar"): Promise<PasoArchivo> {
  let r = decision === "recopiar" ? await api.pasoArchivo("recopiar", archivoId) : decision ? await api.pasoArchivo("reemplazar", archivoId, decision) : await api.pasoArchivo("copiar", archivoId);
  for (let i = 0; r.ok && !r.listo && r.uploadId && i < 90; i++) {
    await esperar(2000);
    r = await api.pasoArchivo("confirmar", archivoId);
  }
  return r;
}
