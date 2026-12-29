/**
 * The connected accounts of "Publicar entre proyectos": Trimble Connect
 * users who belong to both projects (origin: reading what it publishes;
 * destination: writing where it arrives), so copies don't wait for that
 * person to open the extension. Anyone who belongs to both connects their
 * own account for that pair; the general account (PUBLICAR_ADMINS) serves
 * the pairs without one. They sign in once (Trimble Identity, authorization
 * code with PKCE, the same app as Manuales); the server keeps the rotating
 * refresh token encrypted and renews it (daily keep-alive, see /api/publicar/mantener).
 */
import { leerRetorno } from "../manuales/conexion";
import { authorizeUrl, cifrar, descifrar, nuevoPkce, OauthConfig, TokenError, Tokens } from "../manuales/oauth";
import { PublicarError } from "./errores";
import type { CuentaTecnica, Par, PublicarStore } from "./store";

export interface DepsCuenta {
  oauth: OauthConfig | null;
  renovar(cfg: OauthConfig, refreshToken: string): Promise<Tokens>;
  canjear(cfg: OauthConfig, code: string, redirectUri: string, verifier: string): Promise<Tokens>;
  revocar(cfg: OauthConfig, refreshToken: string): Promise<void>;
  /** Who an access token belongs to (GET /users/me). */
  usuario(accessToken: string): Promise<{ id: string; email?: string; firstName?: string; lastName?: string }>;
  /** Where Trimble Identity sends the browser back after signing in. */
  redirectUri: string;
  /** Trimble user ids allowed to manage the general account (PUBLICAR_ADMINS). */
  administradores: string[];
  esperar(ms: number): Promise<void>;
  ahora(): number;
}

/** "id1, id2" -> ["id1", "id2"]. */
export function leerAdministradores(lista: string | undefined): string[] {
  return (lista ?? "")
    .split(/[,;\s]+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** Renew the session when less than this is left. */
const MARGEN_MS = 5 * 60 * 1000;
/** The daily keep-alive renews when the last renewal is older than this (Trimble asks for at most 9 days). */
const RENOVAR_CADA_MS = 20 * 60 * 60 * 1000;

/** Access tokens by account: "general" or "origen>destino". */
const enMemoria = new Map<string, { access: string; expira: number; secret: string }>();
const claveDe = (par: Par | null) => (par ? `${par.origen}>${par.destino}` : "general");

/** Forgets the tokens cached in this instance (after connecting or disconnecting, and in tests). */
export function olvidarToken() {
  enMemoria.clear();
}

/** What is missing is a setting of the server (TRIMBLE_CLIENT_SECRET, see .env.example): nothing the person can fix here. */
export const SIN_SERVICIO = "La conexión de cuentas todavía no está lista en el servidor. Avisa a quien administra esta herramienta.";

function exigirOauth(deps: DepsCuenta): OauthConfig {
  if (!deps.oauth) throw new PublicarError(SIN_SERVICIO, 503, "sin-oauth");
  return deps.oauth;
}

function exigirAdministrador(deps: DepsCuenta, quien: { id: string }) {
  if (!deps.administradores.includes(quien.id)) {
    throw new PublicarError("La cuenta general de la herramienta solo la cambia quien la administra. Puedes conectar tu propia cuenta para una pareja de proyectos.", 403, "no-administra");
  }
}

/** The person asking: their Trimble id and whether they administer the open project. */
type Quien = { id: string; name: string; isAdmin?: boolean };

const VENCIDA = () => new PublicarError("La sesión de la cuenta conectada venció: hay que volver a conectarla en la pestaña «Configuración».", 503, "cuenta-vencida");

/** Whether this person may disconnect an account: who connected it, whoever administers the open project, or the tool. */
export function puedeDesconectar(deps: DepsCuenta, quien: Quien, par: Par | null, conectadaPorId: string | null | undefined): boolean {
  return deps.administradores.includes(quien.id) || (!!par && (quien.isAdmin === true || (!!conectadaPorId && conectadaPorId === quien.id)));
}

/** An account of somebody else that still works isn't replaced: it has to be disconnected first. */
async function exigirLibre(store: PublicarStore, deps: DepsCuenta, quien: Quien, par: Par): Promise<void> {
  const c = await store.getCuenta(par);
  if (!c || c.conectadaPorId === quien.id) return;
  const sirve = await tokenTecnico(store, deps, false, par).then(
    (tk) => !!tk,
    () => false
  );
  if (sirve) throw new PublicarError(`Ya está conectada la cuenta de ${c.cuentaNombre || c.cuentaEmail}. Para cambiarla, primero hay que desconectarla.`, 409, "ya-conectada");
}

/**
 * Starts connecting: the Trimble sign-in address (valid 10 minutes). With
 * `par`, the caller's own account for that pair (whoever calls checks that
 * they belong to both projects); without it, the general account.
 */
export async function iniciarConexion(store: PublicarStore, deps: DepsCuenta, quien: Quien, par: Par | null = null): Promise<{ url: string }> {
  if (!par) exigirAdministrador(deps, quien);
  const oauth = exigirOauth(deps);
  if (par) await exigirLibre(store, deps, quien, par);
  const { verifier, challenge, state } = nuevoPkce();
  await store.crearEstado({ state, verifier, redirectUri: deps.redirectUri, creadoPor: quien.name, creadoPorId: quien.id, par, expira: new Date(deps.ahora() + 10 * 60 * 1000).toISOString() });
  return { url: authorizeUrl(oauth, deps.redirectUri, state, challenge) };
}

/** Finishes connecting with the address Trimble sent the browser to (http://localhost/?code=…&state=…). */
export async function completarConexion(store: PublicarStore, deps: DepsCuenta, quien: Quien, enlace: string): Promise<{ ok: boolean; titulo: string; texto: string }> {
  const oauth = exigirOauth(deps);
  if (typeof enlace !== "string" || !enlace.trim() || enlace.length > 8000) throw new PublicarError("Pega la dirección completa a la que te llevó Trimble después de iniciar sesión.");
  const retorno = leerRetorno(enlace);
  if (retorno.error) return { ok: false, titulo: "No se conectó la cuenta", texto: retorno.error };
  if (!retorno.code || !retorno.state) return { ok: false, titulo: "Dirección incompleta", texto: "La dirección no trae el código de Trimble: copia la dirección completa de la barra (empieza por http://localhost/?code=...)." };
  const estado = await store.consumirEstado(retorno.state);
  if (!estado) return { ok: false, titulo: "El enlace venció", texto: 'Pasaron más de 10 minutos o ese enlace ya se usó. Pulsa otra vez "Conectar cuenta".' };
  const { par } = estado;
  if (!par) exigirAdministrador(deps, quien);
  else if (estado.creadoPorId !== quien.id) return { ok: false, titulo: "Ese enlace es de otra persona", texto: 'Pulsa "Conectar cuenta" con tu usuario para conectar la tuya.' };
  if (par) await exigirLibre(store, deps, quien, par);
  const tokens = await deps.canjear(oauth, retorno.code, estado.redirectUri, estado.verifier);
  const me = await deps.usuario(tokens.accessToken);
  if (par && me.id !== quien.id) {
    // Someone else's session was open in that browser: it isn't kept.
    await deps.revocar(oauth, tokens.refreshToken).catch(() => undefined);
    return { ok: false, titulo: "Esa no es tu cuenta", texto: `Iniciaste sesión como ${me.email ?? "otra persona"}. Para esta pareja de proyectos conecta tu propio usuario de Trimble: cierra esa sesión o usa una ventana privada.` };
  }
  await store.guardarCuenta({
    refreshCifrado: cifrar(tokens.refreshToken, oauth.secret),
    accessCifrado: cifrar(tokens.accessToken, oauth.secret),
    accessExpira: new Date(tokens.expiresAt).toISOString(),
    cuentaId: me.id,
    cuentaNombre: [me.firstName, me.lastName].filter(Boolean).join(" ").trim(),
    cuentaEmail: me.email ?? "",
    conectadaPor: quien.name,
    conectadaPorId: quien.id,
  }, par);
  olvidarToken();
  return {
    ok: true,
    titulo: "Cuenta conectada",
    texto: par
      ? `Las versiones nuevas de esta pareja de proyectos se copiarán con la cuenta ${me.email ?? me.id}, aunque esa persona no abra la extensión.`
      : `Las copias entre proyectos donde ${me.email ?? me.id} sea miembro de los dos se harán con su cuenta, aunque no abra la extensión.`,
  };
}

/** Disconnects an account: the session stops working at Trimble and its row is deleted. */
export async function desconectar(store: PublicarStore, deps: DepsCuenta, quien: Quien, par: Par | null = null): Promise<void> {
  const c: CuentaTecnica | null = await store.getCuenta(par);
  if (!par) exigirAdministrador(deps, quien);
  else if (c && !puedeDesconectar(deps, quien, par, c.conectadaPorId)) throw new PublicarError("Solo quien conectó la cuenta o un administrador del proyecto puede desconectarla.", 403, "no-autorizado");
  if (c && deps.oauth) {
    try {
      await deps.revocar(deps.oauth, descifrar(c.refreshCifrado, deps.oauth.secret));
    } catch {
      // the secret changed or Trimble didn't answer: the row goes anyway
    }
  }
  await store.borrarCuenta(par);
  olvidarToken();
}

/**
 * A valid access token of the general account (or of a pair's), or null when it isn't connected.
 * Renews it when it is about to expire; refresh tokens are single-use, so
 * only the instance holding the turn renews and the others wait for it.
 */
export async function tokenTecnico(store: PublicarStore, deps: DepsCuenta, forzar = false, par: Par | null = null): Promise<string | null> {
  if (!deps.oauth) return null;
  const cfg = deps.oauth;
  const guardado = enMemoria.get(claveDe(par));
  if (!forzar && guardado && guardado.secret === cfg.secret && guardado.expira - deps.ahora() > MARGEN_MS) return guardado.access;
  for (let intento = 0; intento < 30; intento++) {
    const c = await store.getCuenta(par);
    if (!c) return null;
    const vigente = c.accessCifrado && c.accessExpira && Date.parse(c.accessExpira) - deps.ahora() > MARGEN_MS;
    if (vigente && !(forzar && intento === 0)) {
      let access: string;
      try {
        access = descifrar(c.accessCifrado!, cfg.secret);
      } catch {
        throw VENCIDA(); // the secret changed: the stored tokens can't be read
      }
      enMemoria.set(claveDe(par), { access, expira: Date.parse(c.accessExpira!), secret: cfg.secret });
      return access;
    }
    if (await store.tomarTurno(30, par)) {
      try {
        let refresh: string;
        try {
          refresh = descifrar(c.refreshCifrado, cfg.secret);
        } catch {
          throw VENCIDA();
        }
        const t = await deps.renovar(cfg, refresh);
        await store.guardarTokens({
          refreshCifrado: cifrar(t.refreshToken, cfg.secret),
          accessCifrado: cifrar(t.accessToken, cfg.secret),
          accessExpira: new Date(t.expiresAt).toISOString(),
        }, par);
        enMemoria.set(claveDe(par), { access: t.accessToken, expira: t.expiresAt, secret: cfg.secret });
        return t.accessToken;
      } catch (err) {
        await store.soltarTurno(par).catch(() => undefined);
        if (err instanceof TokenError && err.vencido) throw VENCIDA();
        throw err;
      }
    }
    await deps.esperar(500); // someone else is renewing it
  }
  throw new PublicarError("La sesión de la cuenta conectada se está renovando; inténtalo de nuevo en unos segundos.", 503, "cuenta-ocupada");
}

/** The daily keep-alive: renews the session if the last renewal is old, so it never lapses. */
export async function mantenerSesion(store: PublicarStore, deps: DepsCuenta, par: Par | null = null): Promise<"renovada" | "al-dia" | "sin-cuenta"> {
  const c = await store.getCuenta(par);
  if (!c || !deps.oauth) return "sin-cuenta";
  if (deps.ahora() - Date.parse(c.renovadaEn) < RENOVAR_CADA_MS) return "al-dia";
  await tokenTecnico(store, deps, true, par);
  return "renovada";
}

/** Keeps every connected account alive; one that fails doesn't stop the others. */
export async function mantenerSesiones(store: PublicarStore, deps: DepsCuenta): Promise<{ general: string; parejas: { renovadas: number; alDia: number; fallidas: number } }> {
  const parejas = { renovadas: 0, alDia: 0, fallidas: 0 };
  const general = await mantenerSesion(store, deps).catch((err) => {
    console.error("[publicar] mantener la cuenta general:", err);
    return "fallida";
  });
  for (const par of await store.paresConCuenta()) {
    try {
      if ((await mantenerSesion(store, deps, par)) === "renovada") parejas.renovadas++;
      else parejas.alDia++;
    } catch (err) {
      console.error(`[publicar] mantener la cuenta de ${claveDe(par)}:`, err);
      parejas.fallidas++;
    }
  }
  return { general, parejas };
}
