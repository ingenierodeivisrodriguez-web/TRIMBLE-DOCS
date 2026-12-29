import { NextRequest, NextResponse } from "next/server";
import { getBearerToken, isValidProjectId } from "../access";
import { clienteTrimble } from "../compras/cde";
import { resolveCaller } from "../propiedades/caller";
import { StoreError } from "../propiedades/store";
import { canjearCodigo, oauthConfig, renovar, revocar } from "../manuales/oauth";
import { getCurrentUser, getFolderDetails, getProjectDetails, listFolderItems, listMyProjects, listRegionProjects, listRegions, resolveProjectBaseUrl, TrimbleApiError } from "../trimbleApi";
import type { DepsCopia, Lado } from "./copiar";
import { DepsCuenta, leerAdministradores, SIN_SERVICIO, tokenTecnico } from "./cuenta";
import { PublicarError } from "./errores";
import type { TcExplorar } from "./explorar";
import type { Ctx, Tecnico } from "./service";
import { Par, PublicarStore, publicarStore } from "./store";

export interface RouteContext extends Ctx {
  tc: TcExplorar;
  copia: DepsCopia;
}

/** Trimble Connect through the user's token. */
function tcCon(token: string): TcExplorar {
  return {
    proyectos: () => listMyProjects(token),
    regiones: () => listRegions(token),
    proyectosDeRegion: (baseUrl) => listRegionProjects(baseUrl, token),
    baseUrl: (projectId) => resolveProjectBaseUrl(token, projectId),
    proyecto: (baseUrl, projectId) => getProjectDetails(baseUrl, token, projectId),
    carpeta: (baseUrl, folderId) => getFolderDetails(baseUrl, token, folderId),
    items: (baseUrl, folderId) => listFolderItems(baseUrl, token, folderId),
  };
}

/** Region-independent identity calls go to the master region. */
const MASTER = "https://app.connect.trimble.com/tc/api/2.0";

/** One project through a token, whatever its region. */
export async function abrirCon(token: string, projectId: string): Promise<Lado> {
  const servidor = await resolveProjectBaseUrl(token, projectId);
  return { projectId, servidor, cliente: clienteTrimble(servidor, token) };
}

/**
 * The account connected for a pair of projects (it only opens those two), or
 * the general one (`par` null). Its token is read once per request.
 */
export function tecnicoCon(store: PublicarStore, par: Par | null): Tecnico {
  let leido: Promise<string | null> | null = null;
  const leer = () => (leido ??= tokenTecnico(store, cuentaDeps(), false, par));
  const token = async (projectId: string) => {
    if (par && projectId !== par.origen && projectId !== par.destino) throw new PublicarError("Esa cuenta solo se usa en su pareja de proyectos.", 403, "otra-pareja");
    const t = await leer();
    if (!t) throw new PublicarError("No hay una cuenta conectada.", 503, "sin-cuenta");
    return t;
  };
  return {
    cuenta: async () => {
      if (!(await leer())) return null;
      const c = await store.getCuenta(par);
      return { email: c?.cuentaEmail || "la cuenta conectada", nombre: c?.cuentaNombre, conectadaEn: c?.conectadaEn, conectadaPorId: c?.conectadaPorId };
    },
    abrir: async (id) => abrirCon(await token(id), id),
    nombreProyecto: async (id) => {
      const t = await token(id);
      return (await getProjectDetails(await resolveProjectBaseUrl(t, id), t, id)).name ?? "";
    },
  };
}

/** The connected accounts' settings: the Trimble app of Manuales, and PUBLICAR_ADMINS. */
export function cuentaDeps(): DepsCuenta {
  return {
    oauth: oauthConfig(),
    renovar,
    canjear: canjearCodigo,
    revocar,
    usuario: (token) => getCurrentUser(MASTER, token),
    // The Trimble app only accepts http://localhost: the administrator pastes the address it lands on.
    redirectUri: process.env.PUBLICAR_REDIRECT_URI?.trim() || "http://localhost",
    administradores: leerAdministradores(process.env.PUBLICAR_ADMINS),
    esperar: (ms) => new Promise((r) => setTimeout(r, ms)),
    ahora: () => Date.now(),
  };
}

/**
 * Runs a request of "Publicar entre proyectos": checks `?projectId=` and the
 * Bearer token, confirms the caller belongs to that project (and whether
 * they administer it) and turns errors into `{ error, code }` JSON.
 * Everything in Trimble happens with the caller's own permissions.
 */
export async function handle(req: NextRequest, run: (ctx: RouteContext) => Promise<NextResponse>): Promise<NextResponse> {
  const projectId = req.nextUrl.searchParams.get("projectId");
  if (!projectId || !isValidProjectId(projectId)) {
    return NextResponse.json({ error: "Falta el parametro projectId o no es válido." }, { status: 400 });
  }
  const token = getBearerToken(req);
  if (!token) {
    return NextResponse.json({ error: "Falta el access token (header Authorization: Bearer <token>)." }, { status: 401 });
  }
  try {
    const [caller, servidor] = await Promise.all([resolveCaller(token, projectId), resolveProjectBaseUrl(token, projectId)]);
    const aqui: Lado = { projectId, servidor, cliente: clienteTrimble(servidor, token) };
    const abrir = (id: string) => abrirCon(token, id);
    const store = publicarStore();
    const deParejas = new Map<string, Tecnico>();
    return await run({
      projectId,
      caller,
      store,
      deps: {
        aqui,
        abrir,
        esAdmin: async (id) => (id === projectId ? caller : await resolveCaller(token, id)).isAdmin,
        nombreProyecto: async (id) => (await getProjectDetails(await resolveProjectBaseUrl(token, id), token, id)).name ?? "",
        tecnico: tecnicoCon(store, null),
        tecnicoDe: (origen, destino) => {
          const clave = `${origen}>${destino}`;
          if (!deParejas.has(clave)) deParejas.set(clave, tecnicoCon(store, { origen, destino }));
          return deParejas.get(clave)!;
        },
      },
      tc: tcCon(token),
      copia: { origen: aqui, destino: abrir },
    });
  } catch (err) {
    if (err instanceof PublicarError) {
      return NextResponse.json({ error: err.message, code: err.code, ...(err.datos === undefined ? {} : { datos: err.datos }) }, { status: err.status });
    }
    if (err instanceof TrimbleApiError && err.status === 401) {
      return NextResponse.json(
        { error: "Trimble Connect no aceptó tu sesión (token vencido o no válido). Recarga Trimble Connect (F5) y vuelve a abrir la extensión.", code: "trimble-session" },
        { status: 401 }
      );
    }
    if (err instanceof TrimbleApiError && (err.status === 403 || err.status === 404)) {
      return NextResponse.json({ error: err.status === 404 ? "No existe o no tienes acceso en Trimble Connect." : "Trimble Connect negó el acceso con tu usuario.", code: "trimble-acceso" }, { status: err.status });
    }
    if (err instanceof StoreError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[publicar]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error inesperado." }, { status: 500 });
  }
}

export async function readJson(req: NextRequest): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new PublicarError("El cuerpo de la solicitud no es JSON válido.");
  }
}
