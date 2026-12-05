"use client";

// The floor's background plan (bloque 6 of the SQL) and its image, read for a tower and floor. Shared by the
// point sheet's map and the new point's «Ubicación en plano 2D».
import { useEffect, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { PlanoVista } from "../../lib/inspeccion-360/types";

export interface FondoPiso {
  vista: PlanoVista;
  url: string;
  blob: Blob;
}

/**
 * The background plan of a floor: undefined while it is read (or while `activo` is false), null when the floor
 * has none (or it could not be read; the map then keeps the plan read from the model). `recargar` reads it
 * again, e.g. after saving a new plan.
 */
export function usePlanoFondo(api: I360Api, torre: string, piso: string, activo: boolean): { fondo: FondoPiso | null | undefined; recargar: () => void } {
  const [leido, setLeido] = useState<{ clave: string; fondo: FondoPiso | null } | null>(null);
  const [version, setVersion] = useState(0);
  const clave = `${torre}|${piso}|${version}`;

  useEffect(() => {
    if (!activo || !torre || !piso) return;
    let vivo = true;
    let url = "";
    (async () => {
      try {
        const vista = await api.plano(torre, piso);
        if (!vista) return vivo && setLeido({ clave, fondo: null });
        const blob = await api.imagenPlano(vista.id);
        url = URL.createObjectURL(blob);
        if (vivo) setLeido({ clave, fondo: { vista, url, blob } });
        else URL.revokeObjectURL(url);
      } catch (err) {
        console.warn("[inspeccion-360] plano del piso:", err);
        if (vivo) setLeido({ clave, fondo: null });
      }
    })();
    return () => {
      vivo = false;
      // The full screen tab may still be showing the image: let it go a little later.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 10_000);
    };
  }, [activo, api, torre, piso, clave]);

  const fondo = activo && torre && piso && leido?.clave === clave ? leido.fondo : activo && (!torre || !piso) ? null : undefined;
  return { fondo, recargar: () => setVersion((v) => v + 1) };
}
