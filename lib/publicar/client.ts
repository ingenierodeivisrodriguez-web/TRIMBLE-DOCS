import { createRequester, TokenSource } from "../propiedades/client";
import type { CarpetaInfo, Comparacion, DestinoInfo, ElementoPaquete, EntradaActividad, Frecuencia, Modo, Paquete, Pareja, PasoArchivo, PlanSincronizacion, Proposito, PublicacionInfo } from "./types";

/** What the "Publicar" form sends. */
export interface DatosPublicar {
  destino: string;
  carpetaId: string;
  items: { tipo: "archivo" | "carpeta"; id: string }[];
  nota: string;
  modo: Modo;
  proposito: Proposito | null;
  frecuencia: Frecuencia;
  /** "AAAA-MM-DD" when it's periodic. */
  proximaRevision: string | null;
}

export interface DatosPaquete {
  id?: string;
  nombre: string;
  elementos: ElementoPaquete[];
  destino: string;
  carpetaId: string;
  proposito: Proposito | null;
  frecuencia: Frecuencia;
}

type Parejas = { disponible: boolean; parejas: Pareja[] };

export interface PublicarApi {
  /** A folder of one of those projects (its root when no folder is given). */
  carpeta(proyecto: string, folderId?: string | null): Promise<CarpetaInfo>;
  publicaciones(): Promise<{ esAdmin: boolean; yo: string; publicaciones: PublicacionInfo[] }>;
  /** `espera`: why nothing is copied yet, if so. */
  publicar(datos: DatosPublicar): Promise<{ publicadas: string[]; avisos: string[]; espera: string }>;
  cambiarEstado(id: string, accion: "detener" | "reanudar"): Promise<{ esAdmin: boolean; yo: string; publicaciones: PublicacionInfo[] }>;
  /** Reviews the publications from or to this project and leaves what to copy. */
  plan(): Promise<PlanSincronizacion>;
  /**
   * Copies one followed file or confirms its upload; or what a person decides:
   * replace or keep what the destination has (with the versions seen), or
   * copy again what is missing there. A 409 carries the fresh comparison.
   */
  pasoArchivo(paso: "copiar" | "confirmar" | "reemplazar" | "conservar" | "recopiar", archivoId: string, visto?: { siVersion?: string; origenVisto?: string }): Promise<PasoArchivo>;
  /** Both versions of a file as they are now, and whether this person may decide. */
  comparar(archivoId: string): Promise<Comparacion>;
  actividad(desde?: string, hasta?: string): Promise<{ entradas: EntradaActividad[] }>;
  /** Where this project can publish (own projects, and those with a folder authorized for it). */
  destinos(): Promise<{ destinos: DestinoInfo[] }>;
  /** The packages saved in this project. */
  paquetes(): Promise<{ paquetes: Paquete[] }>;
  guardarPaquete(datos: DatosPaquete): Promise<{ paquetes: Paquete[]; id: string }>;
  eliminarPaquete(id: string): Promise<{ paquetes: Paquete[] }>;
  /** The pairs of projects of this one and the account that copies in each (or only one of them). */
  parejas(solo?: { origen: string; destino: string }): Promise<Parejas>;
  /** The Trimble sign-in address to connect one's own account for a pair. */
  conectarCuenta(origen: string, destino: string): Promise<{ url: string }>;
  completarCuenta(enlace: string): Promise<{ ok: boolean; titulo: string; texto: string }>;
  desconectarCuenta(origen: string, destino: string, general: boolean): Promise<Parejas>;
}

/** The HTTP client for /api/publicar, authenticated with the user's Trimble token. */
export function publicarApi(projectId: string, auth: TokenSource): PublicarApi {
  const request = createRequester("/api/publicar", projectId, auth);
  const post = <T>(ruta: string, cuerpo: unknown, method = "POST") => request<T>(ruta, { method, body: JSON.stringify(cuerpo) });
  return {
    carpeta: (proyecto, folderId) => {
      const q = new URLSearchParams({ proyecto });
      if (folderId) q.set("folderId", folderId);
      return request(`/carpeta?${q.toString()}`);
    },
    publicaciones: () => request("/publicaciones"),
    publicar: (datos) => post("/publicaciones", datos),
    cambiarEstado: (id, accion) => post("/publicaciones/estado", { id, accion }),
    plan: () => post("/sincronizar", { paso: "plan" }),
    pasoArchivo: (paso, archivoId, visto) => post("/sincronizar", { paso, archivoId, ...visto }),
    comparar: (archivoId) => post("/sincronizar", { paso: "comparar", archivoId }),
    actividad: (desde, hasta) => {
      const q = new URLSearchParams();
      if (desde) q.set("desde", desde);
      if (hasta) q.set("hasta", hasta);
      const s = q.toString();
      return request(`/actividad${s ? `?${s}` : ""}`);
    },
    destinos: () => request("/destinos"),
    paquetes: () => request("/paquetes"),
    guardarPaquete: (datos) => post("/paquetes", datos, "PUT"),
    eliminarPaquete: (id) => post("/paquetes/eliminar", { id }),
    parejas: (solo) => request(`/cuenta${solo ? `?${new URLSearchParams(solo).toString()}` : ""}`),
    conectarCuenta: (origen, destino) => post("/cuenta/conectar", { origen, destino }),
    completarCuenta: (enlace) => post("/cuenta/completar", { enlace }),
    desconectarCuenta: (origen, destino, general) => post("/cuenta/desconectar", { origen, destino, general }),
  };
}
