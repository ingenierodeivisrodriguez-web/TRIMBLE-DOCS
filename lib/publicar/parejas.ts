/**
 * The pairs of projects this one publishes to or receives from, and the
 * account that copies in each: what the "Configuración" tab shows, and
 * connecting or disconnecting the account of one pair.
 */
import { leerCarpeta } from "../compras/cde";
import { leerArchivo, type Lado } from "./copiar";
import { DepsCuenta, desconectar, iniciarConexion, puedeDesconectar } from "./cuenta";
import { esIdTrimble, PublicarError } from "./errores";
import { ladoDe } from "./permiso";
import { Ctx, nombreDe, Tecnico } from "./service";
import type { Par } from "./store";
import type { Comprobacion, Pareja, Publicacion } from "./types";

/** At most this many published items are read to check a pair. */
const MAX_REVISADOS = 40;

interface DatosPar {
  par: Par;
  origenNombre: string;
  destinoNombre: string;
  publicadas: Publicacion[];
  /** Folder id -> its path in the destination. */
  carpetas: Map<string, string>;
}

/** The pairs of this project: with active publications, an authorized folder or their own account. */
async function paresDe(ctx: Ctx): Promise<DatosPar[]> {
  const [pubs, recibe, publica, paquetes, conCuenta] = await Promise.all([
    ctx.store.publicaciones(ctx.projectId),
    ctx.store.recepciones(ctx.projectId),
    ctx.store.recepcionesDeOrigen(ctx.projectId),
    ctx.store.paquetes(ctx.projectId),
    ctx.store.paresConCuenta(ctx.projectId),
  ]);
  const pares = new Map<string, DatosPar>();
  const de = (origen: string, destino: string, origenNombre = "", destinoNombre = "") => {
    const clave = `${origen}>${destino}`;
    if (!pares.has(clave)) pares.set(clave, { par: { origen, destino }, origenNombre: "", destinoNombre: "", publicadas: [], carpetas: new Map() });
    const d = pares.get(clave)!;
    // A name equal to the id means nobody who saw the project has named it yet.
    if (origenNombre && origenNombre !== origen) d.origenNombre ||= origenNombre;
    if (destinoNombre && destinoNombre !== destino) d.destinoNombre ||= destinoNombre;
    return d;
  };
  for (const p of pubs.filter((x) => x.estado === "activa")) {
    const d = de(p.origenProyecto, p.destinoProyecto, p.origenNombre, p.destinoNombre);
    d.publicadas.push(p);
    if (p.destinoCarpetaId) d.carpetas.set(p.destinoCarpetaId, p.destinoCarpetaRuta);
    else if (p.carpetaDestinoId) d.carpetas.set(p.carpetaDestinoId, p.carpetaDestinoRuta);
  }
  for (const r of [...recibe, ...publica].filter((x) => x.activa)) de(r.origenProyecto, r.destinoProyecto, r.origenNombre, r.destinoNombre).carpetas.set(r.carpetaId, r.carpetaRuta);
  for (const k of paquetes) de(k.origenProyecto, k.destinoProyecto, "", k.destinoNombre).carpetas.set(k.carpetaId, k.carpetaRuta);
  for (const c of conCuenta) de(c.origen, c.destino);
  return [...pares.values()];
}

/** The two projects of a pair through one session (null: it doesn't open both). */
async function abrirAmbos(abrir: (id: string) => Promise<Lado>, par: Par): Promise<{ o: Lado; d: Lado } | null> {
  try {
    const [o, d] = await Promise.all([abrir(par.origen), abrir(par.destino)]);
    return { o, d };
  } catch {
    return null;
  }
}

async function revisarPareja(ctx: Ctx, deps: DepsCuenta, datos: DatosPar): Promise<Pareja> {
  const { par, publicadas, carpetas } = datos;
  const [origenNombre, destinoNombre, propio] = await Promise.all([
    datos.origenNombre || nombreDe(ctx, par.origen),
    datos.destinoNombre || nombreDe(ctx, par.destino),
    abrirAmbos((id) => ladoDe(ctx, id), par),
  ]);
  const pareja: Pareja = {
    origenProyecto: par.origen,
    origenNombre,
    destinoProyecto: par.destino,
    destinoNombre,
    cuenta: null,
    problema: "",
    enAmbos: false,
    yoEnAmbos: !!propio,
    lectura: null,
    escritura: null,
    comprobaciones: [],
  };
  const candidatas: { t: Tecnico | null | undefined; general: boolean }[] = [
    { t: ctx.deps.tecnicoDe?.(par.origen, par.destino), general: false },
    { t: ctx.deps.tecnico, general: true },
  ];
  let lados: { o: Lado; d: Lado } | null = null;
  for (const { t, general } of candidatas) {
    if (!t || lados) continue;
    try {
      const cuenta = await t.cuenta();
      if (!cuenta) continue;
      lados = await abrirAmbos((id) => t.abrir(id), par);
      // The general account that isn't in both says nothing about this pair.
      if (!lados && general) continue;
      pareja.cuenta = {
        nombre: cuenta.nombre || cuenta.email,
        email: cuenta.email,
        general,
        conectadaEn: cuenta.conectadaEn ?? null,
        puedeDesconectar: puedeDesconectar(deps, ctx.caller, general ? null : par, cuenta.conectadaPorId),
      };
      pareja.enAmbos = !!lados;
      pareja.problema = lados ? "" : `${cuenta.email} ya no pertenece a los dos proyectos: hay que invitarla otra vez en el que falte.`;
    } catch (err) {
      pareja.problema ||= err instanceof Error ? err.message : String(err);
    }
  }
  if (!lados) return pareja;
  const { o, d } = lados;
  const quien = pareja.cuenta!.email;
  const lee: Comprobacion[] = await Promise.all(
    publicadas.slice(0, MAX_REVISADOS).map(async (p) => {
      const ok = p.tipo === "archivo" ? !!(await leerArchivo(o.cliente, p.itemId)).archivo : !!(await leerCarpeta(o.cliente, p.itemId)).carpeta;
      return { que: p.nombre, ok, mensaje: ok ? "Lo puede leer." : `No lo ve: en ${origenNombre}, dale a ${quien} permiso de lectura en «${p.ruta}».` };
    })
  );
  const escribe: Comprobacion[] = await Promise.all(
    [...carpetas].map(async ([id, ruta]) => {
      const permiso = (await leerCarpeta(d.cliente, id)).carpeta?.permiso;
      const ok = permiso === "FULL_ACCESS";
      return { que: ruta, ok, mensaje: ok ? "Puede subir archivos." : permiso ? `Solo puede leer: en ${destinoNombre}, dale a ${quien} acceso completo en esa carpeta.` : `No la ve: en ${destinoNombre}, dale a ${quien} acceso completo en esa carpeta.` };
    })
  );
  return { ...pareja, lectura: lee.length ? lee.every((c) => c.ok) : null, escritura: escribe.length ? escribe.every((c) => c.ok) : null, comprobaciones: [...lee, ...escribe] };
}

const leerPar = (o: { origen?: unknown; destino?: unknown } | null): Par => {
  if (!esIdTrimble(o?.origen) || !esIdTrimble(o?.destino)) throw new PublicarError("Falta la pareja de proyectos o no es válida.");
  return { origen: o.origen, destino: o.destino };
};

const mismo = (a: Par, b: Par) => a.origen === b.origen && a.destino === b.destino;

/** Every pair of this project (or only one), as it is now in Trimble. */
export async function getParejas(ctx: Ctx, deps: DepsCuenta, solo?: { origen: string | null; destino: string | null }): Promise<{ disponible: boolean; parejas: Pareja[] }> {
  let pares = await paresDe(ctx);
  if (solo?.origen && solo.destino) pares = pares.filter((x) => mismo(x.par, { origen: solo.origen!, destino: solo.destino! }));
  const parejas = await Promise.all(pares.map((x) => revisarPareja(ctx, deps, x)));
  parejas.sort((a, b) => a.destinoNombre.localeCompare(b.destinoNombre, "es") || a.origenNombre.localeCompare(b.origenNombre, "es"));
  return { disponible: !!deps.oauth, parejas };
}

/** { origen, destino }: the sign-in address to connect the caller's own account for that pair. */
export async function conectarPareja(ctx: Ctx, deps: DepsCuenta, body: unknown): Promise<{ url: string }> {
  const par = leerPar(body as Record<string, unknown> | null);
  if (par.origen === par.destino || (par.origen !== ctx.projectId && par.destino !== ctx.projectId)) throw new PublicarError("Esa pareja no es de este proyecto.", 403, "otra-pareja");
  if (!(await abrirAmbos((id) => ladoDe(ctx, id), par))) throw new PublicarError("Para conectar tu cuenta debes pertenecer a los dos proyectos.", 403, "no-en-ambos");
  return iniciarConexion(ctx.store, deps, ctx.caller, par);
}

/** { origen, destino, general? }: disconnects the account of a pair, or the general one. */
export async function desconectarPareja(ctx: Ctx, deps: DepsCuenta, body: unknown): Promise<{ disponible: boolean; parejas: Pareja[] }> {
  const o = (body ?? {}) as Record<string, unknown>;
  const par = leerPar(o);
  if (par.origen !== ctx.projectId && par.destino !== ctx.projectId) throw new PublicarError("Esa pareja no es de este proyecto.", 403, "otra-pareja");
  await desconectar(ctx.store, deps, ctx.caller, o.general === true ? null : par);
  return getParejas(ctx, deps);
}
