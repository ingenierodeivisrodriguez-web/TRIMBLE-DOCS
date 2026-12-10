// Phase 0 of the BIM-aware sequence: Trimble Connect's own 3D viewer embedded in
// the budget page (Workspace API "embed"), and the checks that tell whether the
// app can read and color the model there. Trimble documents the embedding but not
// whether the viewer API answers inside an extension, so this is tested in the
// real Trimble Connect before building on it.

/** Trimble's documented address to embed its viewer in another page. */
export const URL_VISOR_INCRUSTADO = "https://web.connect.trimble.com/?isEmbedded=true";

export type EstadoPaso = "pendiente" | "ok" | "aviso" | "error";

export interface PasoPrueba {
  clave: string;
  nombre: string;
  estado: EstadoPaso;
  detalle: string;
}

const PASOS: [string, string][] = [
  ["conectar", "Conectar con el visor incrustado"],
  ["sesion", "Entregarle tu sesión"],
  ["proyecto", "Abrir el proyecto (y el modelo)"],
  ["limpiar", "Ocultar las barras y paneles de Trimble"],
  ["modelos", "Ver los modelos cargados"],
  ["elementos", "Leer los elementos"],
  ["propiedades", "Leer las propiedades de los elementos"],
  ["nivel", "Saber en qué nivel está cada elemento"],
  ["color", "Pintar elementos"],
  ["foto", "Tomar una foto del visor"],
];

export function pasosIniciales(): PasoPrueba[] {
  return PASOS.map(([clave, nombre]) => ({ clave, nombre, estado: "pendiente", detalle: "" }));
}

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

const SIMBOLO: Record<EstadoPaso, string> = { ok: "✓", aviso: "⚠", error: "✗", pendiente: "·" };

/**
 * The outcome as text to paste in the conversation: steps and the embedded
 * viewer's event names (only with a `titulo` of the embedded test), never the session.
 */
export function resumenPrueba(pasos: PasoPrueba[], eventos: string[], ahora: Date, titulo = "Prueba del visor 3D incrustado (Presupuesto)"): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const fecha = `${p(ahora.getDate())}-${p(ahora.getMonth() + 1)}-${ahora.getFullYear()} ${p(ahora.getHours())}:${p(ahora.getMinutes())}`;
  const incrustado = titulo.includes("incrustado");
  return [
    `${titulo} — ${fecha}`,
    ...pasos.map((x) => `${SIMBOLO[x.estado]} ${x.nombre}${x.detalle ? `: ${x.detalle}` : ""}`),
    ...(incrustado ? [`Eventos del visor: ${eventos.length ? [...new Set(eventos)].slice(0, 20).join(", ") : "ninguno"}`] : []),
  ].join("\n");
}
