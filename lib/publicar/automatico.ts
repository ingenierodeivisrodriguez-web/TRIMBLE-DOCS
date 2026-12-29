/**
 * The review of the periodic publications whose date came, without a person:
 * each pair of projects with its connected account. Decisions stay for
 * people, as always. Behind AUTO_SYNC_CRON_ENABLED (see /api/publicar/revisiones).
 */
import { hoyEnColombia } from "./periodo";
import { Ctx, plan, sincronizar, Tecnico } from "./service";
import type { Par, PublicarStore } from "./store";
import type { PasoArchivo, Publicacion } from "./types";

/** Off unless the variable says exactly "true". */
export const revisionAutomatica = (valor: string | undefined) => valor?.trim().toLowerCase() === "true";

const NADIE = { id: "", name: "Revisión automática", isAdmin: false };

export interface ResumenAutomatico {
  revisadas: number;
  copiados: number;
  /** Pairs without a connected account that opens both projects. */
  sinCuenta: number;
  errores: number;
  /** The time ran out: the rest is left for the next review. */
  incompleta: boolean;
}

/** `tecnico(null)` is the general account. Stops starting new copies after `limiteMs`. */
export async function revisarVencidas(
  store: PublicarStore,
  tecnico: (par: Par | null) => Tecnico,
  { ahora = () => new Date(), limiteMs = 200_000, esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), fetch: f }: { ahora?: () => Date; limiteMs?: number; esperar?: (ms: number) => Promise<void>; fetch?: typeof fetch } = {}
): Promise<ResumenAutomatico> {
  const inicio = ahora().getTime();
  const resumen: ResumenAutomatico = { revisadas: 0, copiados: 0, sinCuenta: 0, errores: 0, incompleta: false };
  const porPar = new Map<string, Publicacion[]>();
  for (const p of await store.publicacionesVencidas(hoyEnColombia(ahora()))) {
    const clave = `${p.origenProyecto}>${p.destinoProyecto}`;
    porPar.set(clave, [...(porPar.get(clave) ?? []), p]);
  }
  for (const pubs of porPar.values()) {
    if (ahora().getTime() - inicio > limiteMs) {
      resumen.incompleta = true;
      break;
    }
    const { origenProyecto: origen, destinoProyecto: destino } = pubs[0];
    try {
      const ctx = await contexto(store, tecnico, { origen, destino }, ahora, f);
      if (!ctx) {
        resumen.sinCuenta++;
        continue;
      }
      const r = await plan(ctx, pubs);
      resumen.revisadas += r.revisadas;
      for (const t of r.tareas) {
        // The files left are marked as pending: the next review copies them.
        if (ahora().getTime() - inicio > limiteMs) {
          resumen.incompleta = true;
          break;
        }
        let paso = (await sincronizar(ctx, { paso: "copiar", archivoId: t.archivoId })) as PasoArchivo;
        for (let i = 0; paso.ok && !paso.listo && i < 10; i++) {
          await esperar(2000);
          paso = (await sincronizar(ctx, { paso: "confirmar", archivoId: t.archivoId })) as PasoArchivo;
        }
        if (paso.ok && paso.listo) resumen.copiados++;
        else if (!paso.ok && !paso.diferencia) resumen.errores++;
      }
    } catch (err) {
      console.error(`[publicar] revisión automática de ${origen} → ${destino}:`, err);
      resumen.errores++;
    }
  }
  return resumen;
}

/** The pair opened with its connected account, as if it were who opened the extension in the origin (null: there is none). */
async function contexto(store: PublicarStore, tecnico: (par: Par | null) => Tecnico, par: Par, ahora: () => Date, f?: typeof fetch): Promise<Ctx | null> {
  for (const t of [tecnico(par), tecnico(null)]) {
    try {
      if (!(await t.cuenta())) continue;
      const [aqui] = await Promise.all([t.abrir(par.origen), t.abrir(par.destino)]);
      return {
        projectId: par.origen,
        caller: NADIE,
        store,
        // Nobody is asking: it administers nothing, so it can't decide in anyone's place.
        deps: { aqui, abrir: (id) => t.abrir(id), esAdmin: async () => false, nombreProyecto: (id) => t.nombreProyecto(id), tecnico: t, ahora, fetch: f },
      };
    } catch {
      // its session lapsed or it isn't in both: the next one
    }
  }
  return null;
}
