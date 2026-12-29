// Test helper: two projects of the fake Trimble with a published plan (not used by the app).
import type { Caller } from "../../propiedades/service";
import { Ctx, guardarRecepcion, PasoArchivo, sincronizar, type Tecnico } from "../service";
import { memoryStore } from "../store";
import type { PlanSincronizacion } from "../types";
import { conPermisos, nubeFalsa } from "./trimbleFalso";

export const ADMIN_LAB: Caller = { id: "u-admin", name: "Admin Laboratorio", isAdmin: true };
export const ANA: Caller = { id: "u-ana", name: "Ana Ruiz", isAdmin: false };
export const LUIS: Caller = { id: "u-luis", name: "Luis Pérez", isAdmin: false };
const NOMBRES: Record<string, string> = { SELVIA: "Selvia", LAB: "Laboratorio" };

/** Origin SELVIA (Planos/EST-001.pdf and Planos/Detalles/DET-01.pdf); destination LAB with a "Recibidos" folder. */
export function escenario(opciones: { sinCopiaTrimble?: boolean } = {}) {
  const nube = nubeFalsa(opciones);
  const proyectos = { SELVIA: nube.proyecto("SELVIA"), LAB: nube.proyecto("LAB") };
  const lado = (id: string) => ({ projectId: id, ...proyectos[id as keyof typeof proyectos] });
  const store = memoryStore();
  const planos = nube.sembrarCarpeta(proyectos.SELVIA.raiz, "Planos");
  const plano = nube.sembrarArchivo(planos, "EST-001.pdf", "plano versión 1");
  const detalles = nube.sembrarCarpeta(planos, "Detalles");
  nube.sembrarArchivo(detalles, "DET-01.pdf", "detalle 1");
  const recibidos = nube.sembrarCarpeta(proyectos.LAB.raiz, "Recibidos");
  const sinAcceso = () => new Error("El proyecto no fue encontrado, o el usuario actual no tiene acceso a el.");
  /**
   * `tecnica`: the projects the connected account was invited to (none: not
   * connected). `permisos` narrows what this person can do with their own
   * session (never what the connected account can). `pareja`: the projects
   * the account connected for the pair belongs to.
   */
  const ctx = (projectId: string, caller: Caller, miembroDe = ["SELVIA", "LAB"], tecnica: string[] | null = null, permisos: { soloLectura?: string[]; ocultas?: string[]; adminDe?: string[] } = {}, pareja: string[] | null = null): Ctx => {
    const propio = (id: string) => ({ ...lado(id), cliente: conPermisos(lado(id).cliente, permisos.soloLectura ?? [], permisos.ocultas ?? []) });
    return {
    projectId,
    caller,
    store,
    deps: {
      aqui: propio(projectId),
      abrir: async (id) => {
        if (!miembroDe.includes(id) || !(id in proyectos)) throw sinAcceso();
        return propio(id);
      },
      esAdmin: async (id) => (id === projectId ? caller.isAdmin : !!permisos.adminDe?.includes(id)),
      nombreProyecto: async (id) => {
        if (!miembroDe.includes(id)) throw new Error("sin acceso");
        return NOMBRES[id] ?? id;
      },
      tecnico: conectada("publicaciones@dyco.co", tecnica),
      tecnicoDe: () => conectada("miembro2@dyco.co", pareja),
      fetch: nube.fetchFalso,
    },
  };
  };
  /** A connected account invited to those projects (null: not connected). */
  const conectada = (email: string, miembroDe: string[] | null): Tecnico => ({
    cuenta: async () => (miembroDe ? { email, nombre: email.split("@")[0], conectadaPorId: "u-m2" } : null),
    abrir: async (id) => {
      if (!miembroDe?.includes(id)) throw sinAcceso();
      return lado(id);
    },
    nombreProyecto: async (id) => {
      if (!miembroDe?.includes(id)) throw sinAcceso();
      return NOMBRES[id] ?? id;
    },
  });
  /** Reviews and copies everything pending, as the screen does when it opens. */
  async function alDia(c: Ctx): Promise<{ plan: PlanSincronizacion; pasos: PasoArchivo[] }> {
    const plan = (await sincronizar(c, { paso: "plan" })) as PlanSincronizacion;
    const pasos: PasoArchivo[] = [];
    for (const t of plan.tareas) {
      let r = (await sincronizar(c, { paso: "copiar", archivoId: t.archivoId })) as PasoArchivo;
      for (let i = 0; r.ok && !r.listo && i < 5; i++) r = (await sincronizar(c, { paso: "confirmar", archivoId: t.archivoId })) as PasoArchivo;
      pasos.push(r);
    }
    return { plan, pasos };
  }
  const enCarpeta = (carpeta: string) => [...nube.archivos.values()].filter((a) => a.parent === carpeta);
  const subcarpeta = (padre: string, nombre: string) => [...nube.carpetas.values()].find((c) => c.parent === padre && c.name === nombre);
  return { nube, store, proyectos, ctx, conectada, alDia, plano, planos, detalles, recibidos, enCarpeta, subcarpeta };
}

export const recibir = (e: ReturnType<typeof escenario>) => guardarRecepcion(e.ctx("LAB", ADMIN_LAB), { origen: "SELVIA", carpetaId: e.recibidos });
