import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { OauthConfig, Tokens } from "../manuales/oauth";
import { completarConexion, DepsCuenta, desconectar, iniciarConexion, leerAdministradores, mantenerSesion, mantenerSesiones, olvidarToken, tokenTecnico } from "./cuenta";
import { memoryStore } from "./store";

const OAUTH: OauthConfig = { clientId: "cliente", secret: "secreto-de-prueba", scope: "openid app" };
const YO = { id: "u-deivis", name: "Deivis Rodriguez" };
const OTRO = { id: "u-otro", name: "Otra persona" };

/** `sesion`: whose Trimble session is open in the browser that signs in. */
function escenario(opciones: { administradores?: string[]; oauth?: OauthConfig | null; sesion?: () => string } = {}) {
  const store = memoryStore();
  const llamadas: string[] = [];
  let reloj = Date.now();
  let n = 0;
  const tokens = (refresh: string): Tokens => ({ accessToken: `acceso-${++n}`, refreshToken: refresh, expiresAt: reloj + 3600_000 });
  const deps: DepsCuenta = {
    oauth: opciones.oauth === undefined ? OAUTH : opciones.oauth,
    canjear: async (_c, code) => {
      llamadas.push(`canjear ${code}`);
      return tokens("refresco-1");
    },
    renovar: async (_c, refresh) => {
      llamadas.push(`renovar ${refresh}`);
      return tokens(`refresco-${n + 2}`);
    },
    revocar: async (_c, refresh) => {
      llamadas.push(`revocar ${refresh}`);
    },
    usuario: async () => ({ id: opciones.sesion?.() ?? "u-bot", email: "publicaciones@dyco.co", firstName: "Publicaciones", lastName: "DYCO" }),
    redirectUri: "http://localhost",
    administradores: opciones.administradores ?? [YO.id],
    esperar: async () => undefined,
    ahora: () => reloj,
  };
  const avanzar = (ms: number) => (reloj += ms);
  /** Connects the account as the flow does: sign-in address, then the address Trimble sent the browser to. */
  async function conectar() {
    const { url } = await iniciarConexion(store, deps, YO);
    const state = new URL(url).searchParams.get("state")!;
    return completarConexion(store, deps, YO, `http://localhost/?code=codigo-1&state=${state}`);
  }
  return { store, deps, llamadas, avanzar, conectar };
}

beforeEach(() => olvidarToken());

test("la lista de PUBLICAR_ADMINS se lee con comas, punto y coma o espacios", () => {
  assert.deepEqual(leerAdministradores(" a1, b2;c3  d4 "), ["a1", "b2", "c3", "d4"]);
  assert.deepEqual(leerAdministradores(undefined), []);
});

test("la cuenta general solo la conecta quien está en PUBLICAR_ADMINS, y los avisos no nombran variables del servidor", async () => {
  const sinLista = escenario({ administradores: [] });
  await assert.rejects(() => iniciarConexion(sinLista.store, sinLista.deps, OTRO), /quien la administra/);
  const sinSecreto = escenario({ oauth: null });
  await assert.rejects(
    () => iniciarConexion(sinSecreto.store, sinSecreto.deps, YO),
    (err: Error) => /todavía no está lista en el servidor/.test(err.message) && !/TRIMBLE_|PUBLICAR_|Vercel/.test(err.message)
  );
});

test("cada quien conecta su propia cuenta para una pareja, y no reemplaza la de otra persona que sirve", async () => {
  const par = { origen: "SELVIA", destino: "LAB" };
  let sesion = OTRO.id;
  const e = escenario({ administradores: [], sesion: () => sesion });
  const conectar = async (quien: typeof OTRO, codigo: string) => {
    const { url } = await iniciarConexion(e.store, e.deps, quien, par);
    return `http://localhost/?code=${codigo}&state=${new URL(url).searchParams.get("state")}`;
  };
  // The link of one person doesn't work for another, and neither does signing in as someone else.
  assert.equal((await completarConexion(e.store, e.deps, YO, await conectar(OTRO, "c1"))).titulo, "Ese enlace es de otra persona");
  sesion = "u-ajeno";
  assert.equal((await completarConexion(e.store, e.deps, OTRO, await conectar(OTRO, "c2"))).titulo, "Esa no es tu cuenta");
  assert.ok(e.llamadas.includes("revocar refresco-1"), "la sesión ajena no se guarda");
  assert.equal(await e.store.getCuenta(par), null);
  sesion = OTRO.id;
  assert.equal((await completarConexion(e.store, e.deps, OTRO, await conectar(OTRO, "c3"))).ok, true);
  assert.equal((await e.store.getCuenta(par))?.conectadaPorId, OTRO.id);
  assert.equal(await e.store.getCuenta(), null, "la general no cambia");
  assert.equal(await tokenTecnico(e.store, e.deps), null);
  assert.ok(await tokenTecnico(e.store, e.deps, false, par));
  assert.equal(await tokenTecnico(e.store, e.deps, false, { origen: "LAB", destino: "SELVIA" }), null, "solo sirve para su pareja");
  // Somebody else can't take its place nor disconnect it, unless they administer the project.
  await assert.rejects(() => iniciarConexion(e.store, e.deps, YO, par), /Ya está conectada la cuenta de/);
  await assert.rejects(() => desconectar(e.store, e.deps, YO, par), /Solo quien conectó la cuenta o un administrador/);
  assert.deepEqual(await mantenerSesiones(e.store, e.deps), { general: "sin-cuenta", parejas: { renovadas: 0, alDia: 1, fallidas: 0 } });
  await desconectar(e.store, e.deps, { ...YO, isAdmin: true }, par);
  assert.equal(await e.store.getCuenta(par), null);
  assert.equal(await tokenTecnico(e.store, e.deps, false, par), null);
});

test("la cuenta de una pareja con la sesión vencida la puede reemplazar otra persona", async () => {
  const par = { origen: "SELVIA", destino: "LAB" };
  const e = escenario({ administradores: [], sesion: () => OTRO.id });
  const { url } = await iniciarConexion(e.store, e.deps, OTRO, par);
  await completarConexion(e.store, e.deps, OTRO, `http://localhost/?code=c&state=${new URL(url).searchParams.get("state")}`);
  olvidarToken();
  e.avanzar(3 * 3600_000);
  e.deps.renovar = async () => {
    throw new Error("la sesión ya no sirve");
  };
  assert.match((await iniciarConexion(e.store, e.deps, YO, par)).url, /state=/);
});

test("conectar guarda la cuenta con la sesión cifrada, y desconectar la revoca y la borra", async () => {
  const e = escenario();
  const r = await e.conectar();
  assert.equal(r.ok, true, r.texto);
  assert.match(r.texto, /publicaciones@dyco\.co/);
  const c = await e.store.getCuenta();
  assert.equal(c?.cuentaEmail, "publicaciones@dyco.co");
  assert.equal(c?.conectadaPor, "Deivis Rodriguez");
  assert.ok(c && !c.refreshCifrado.includes("refresco-1"), "nunca en claro");
  assert.equal(await tokenTecnico(e.store, e.deps), "acceso-1");
  await assert.rejects(() => desconectar(e.store, e.deps, OTRO), /quien la administra/);
  await desconectar(e.store, e.deps, YO);
  assert.ok(e.llamadas.includes("revocar refresco-1"));
  assert.equal(await e.store.getCuenta(), null);
  assert.equal(await tokenTecnico(e.store, e.deps), null);
});

test("un enlace ya usado, vencido o sin código no conecta", async () => {
  const e = escenario();
  const { url } = await iniciarConexion(e.store, e.deps, YO);
  const state = new URL(url).searchParams.get("state")!;
  assert.equal((await completarConexion(e.store, e.deps, YO, "http://localhost/?state=x")).titulo, "Dirección incompleta");
  assert.equal((await completarConexion(e.store, e.deps, YO, `http://localhost/?code=c&state=${state}`)).ok, true);
  assert.equal((await completarConexion(e.store, e.deps, YO, `http://localhost/?code=c&state=${state}`)).titulo, "El enlace venció");
  assert.equal((await completarConexion(e.store, e.deps, YO, "http://localhost/?error=access_denied")).ok, false);
});

test("la sesión se renueva sola al vencerse y el refresh token nuevo reemplaza al anterior", async () => {
  const e = escenario();
  await e.conectar();
  e.avanzar(58 * 60_000); // less than 5 minutes left
  olvidarToken();
  const nuevo = await tokenTecnico(e.store, e.deps);
  assert.equal(nuevo, "acceso-2");
  assert.ok(e.llamadas.includes("renovar refresco-1"));
  olvidarToken();
  e.avanzar(58 * 60_000);
  await tokenTecnico(e.store, e.deps);
  assert.equal(e.llamadas.filter((l) => l.startsWith("renovar")).length, 2);
  assert.notEqual(e.llamadas.at(-1), "renovar refresco-1", "cada renovación usa el último refresh token");
});

test("el mantenimiento diario renueva solo cuando la última renovación es vieja", async () => {
  const e = escenario();
  assert.equal(await mantenerSesion(e.store, e.deps), "sin-cuenta");
  await e.conectar();
  assert.equal(await mantenerSesion(e.store, e.deps), "al-dia");
});
