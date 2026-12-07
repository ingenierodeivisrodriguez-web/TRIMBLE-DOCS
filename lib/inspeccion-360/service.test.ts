import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClienteTrimble, Respuesta } from "../compras/cde";
import type { Caller } from "../propiedades/service";
import { alinearCaptura, anularCaptura, archivoFoto, asociarElementos, buscarElementos, confirmarSubida, copiarPlanoACde, elementosDelProyecto, crearPunto, Ctx, editarPunto, elementosDePunto, estado, fotosAntiguas, guardarConfig, iniciarSubida, listarCapturas, listarPuntos, reorganizarFoto, subirPlano } from "./service";
import { archivosEnMemoria, memoryStore } from "./store";

const P = "BUJGfcZ3AEI";
const ADMIN: Caller = { id: "admin1", name: "Ana Admin", isAdmin: true };
const LUIS: Caller = { id: "luis2", name: "Luis Inspector", isAdmin: false };
const MARTA: Caller = { id: "marta3", name: "Marta Lectora", isAdmin: false };
const AHORA = new Date("2026-11-26T15:00:00Z");
const MINI = "data:image/jpeg;base64,QUJD";

/** A minimal JPEG (SOI + SOF0 2048 × 1024 + SOS) padded to `tamano` bytes. */
function jpeg(tamano = 4096): Uint8Array {
  const cabeza = [0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0x04, 0x00, 0x08, 0x00, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0];
  const b = new Uint8Array(tamano);
  b.set(cabeza);
  return b;
}

/** A fake Trimble project: folders by name, uploads that finish when the content arrives. */
function trimbleFalso() {
  const carpetas = new Map<string, { id: string; name: string; padre: string | null }>([["raiz", { id: "raiz", name: "Laboratorio", padre: null }]]);
  const archivos = new Map<string, { id: string; versionId: string; name: string; carpeta: string; bytes: number; versiones: number }>();
  // `aplicada`: the content is already in the file (a new file at once; a new version when its status is read).
  const subidas = new Map<string, { carpeta: string; name: string; recibido: number | null; aplicada: boolean }>();
  // Each version's content (to read it back) and each upload's content while it arrives.
  const contenidos = new Map<string, Uint8Array>();
  const datosSubida = new Map<string, Uint8Array>();
  let n = 0;
  const r = (estado: number, cuerpo: unknown): Respuesta => ({ estado, cuerpo });
  const cliente: ClienteTrimble = {
    async pedir(metodo, ruta, opciones = {}) {
      const u = new URL(`https://tc.test${ruta}`);
      let m: RegExpExecArray | null;
      if (metodo === "GET" && (m = /^\/folders\/([^/]+)$/.exec(u.pathname))) {
        const c = carpetas.get(decodeURIComponent(m[1]));
        return c ? r(200, { id: c.id, versionId: c.id, name: c.name, permission: "FULL_ACCESS" }) : r(404, null);
      }
      if (metodo === "GET" && (m = /^\/folders\/([^/]+)\/item$/.exec(u.pathname))) {
        const padre = decodeURIComponent(m[1]);
        const nombre = u.searchParams.get("name");
        if (u.searchParams.get("type") === "FOLDER") {
          const c = [...carpetas.values()].find((x) => x.padre === padre && x.name === nombre);
          return c ? r(200, { id: c.id, versionId: c.id }) : r(404, null);
        }
        const a = [...archivos.values()].find((x) => x.carpeta === padre && x.name === nombre);
        return a ? r(200, { id: a.id, versionId: a.versionId }) : r(404, null);
      }
      if (metodo === "GET" && (m = /^\/files\/fs\/([^/]+)\/downloadurl$/.exec(u.pathname))) {
        const a = archivos.get(decodeURIComponent(m[1]));
        const v = u.searchParams.get("versionId") ?? a?.versionId;
        return a && v && contenidos.has(v) ? r(200, { url: `https://s3.test/descarga/${v}` }) : r(404, null);
      }
      if (metodo === "POST" && u.pathname === "/folders") {
        const { name, parentId } = opciones.cuerpo as { name: string; parentId: string };
        const id = `c${++n}`;
        carpetas.set(id, { id, name, padre: parentId });
        return r(201, { id, versionId: id, name });
      }
      if (metodo === "POST" && u.pathname === "/files/fs/upload") {
        const nombre = (opciones.cuerpo as { name: string }).name;
        const carpeta = u.searchParams.get("parentId")!;
        const actual = [...archivos.values()].find((a) => a.carpeta === carpeta && a.name === nombre);
        if (opciones.encabezados?.["If-None-Match"] === "*" && actual) return r(412, null);
        const siVersion = opciones.encabezados?.["If-Match"];
        if (siVersion && actual?.versionId !== siVersion) return r(412, null);
        const uploadId = `u${++n}`;
        subidas.set(uploadId, { carpeta, name: nombre, recibido: null, aplicada: false });
        return r(200, { uploadId, status: "UPLOADABLE", contents: [{ url: `https://s3.test/${uploadId}` }] });
      }
      if (metodo === "GET" && u.pathname === "/files/fs/upload") {
        const id = u.searchParams.get("uploadId")!;
        const s = subidas.get(id)!;
        if (s.recibido === null) return r(200, { uploadId: id, status: "UPLOADABLE" });
        let a = [...archivos.values()].find((x) => x.carpeta === s.carpeta && x.name === s.name);
        if (!a) {
          a = { id: `f${++n}`, versionId: `v${++n}`, name: s.name, carpeta: s.carpeta, bytes: s.recibido, versiones: 1 };
          archivos.set(a.id, a);
          contenidos.set(a.versionId, datosSubida.get(id)!);
        } else if (!s.aplicada) {
          Object.assign(a, { versionId: `v${++n}`, bytes: s.recibido, versiones: a.versiones + 1 });
          contenidos.set(a.versionId, datosSubida.get(id)!);
        }
        s.aplicada = true;
        return r(200, { uploadId: id, status: "DONE", fileId: a.id, versionId: a.versionId, revision: 1 });
      }
      return r(404, null);
    },
  };
  const enviar = async (url: string, datos: Uint8Array) => {
    const s = subidas.get(url.split("/").pop()!);
    if (!s) return 403;
    s.recibido = datos.length;
    datosSubida.set(url.split("/").pop()!, datos);
    // Trimble registers the file as soon as the content arrives.
    if (![...archivos.values()].some((x) => x.carpeta === s.carpeta && x.name === s.name)) {
      const id = `f${++n}`;
      const versionId = `v${++n}`;
      archivos.set(id, { id, versionId, name: s.name, carpeta: s.carpeta, bytes: datos.length, versiones: 1 });
      contenidos.set(versionId, datos);
      s.aplicada = true;
    }
    return 200;
  };
  const rutaDe = (id: string): string[] => {
    const c = carpetas.get(id)!;
    return c.padre ? [...rutaDe(c.padre), c.name] : [];
  };
  const descargar = async (url: string) => {
    const b = contenidos.get(url.split("/").pop()!);
    if (!b) throw new Error("el almacenamiento no tiene ese archivo");
    return b;
  };
  return { cliente, enviar, descargar, carpetas, archivos, contenidos, rutaDe };
}

function entorno() {
  const archivos = archivosEnMemoria();
  const store = memoryStore(archivos);
  const tc = trimbleFalso();
  const ctx = (caller: Caller): Ctx => ({
    projectId: P,
    caller,
    store,
    ahora: () => AHORA,
    deps: { cde: async () => ({ cliente: tc.cliente, rootId: "raiz" }), enviar: tc.enviar, descargar: tc.descargar, esperar: async () => {} },
  });
  return { store, archivos, tc, ctx };
}

const nuevoPunto = { torre: "TR1", piso: "P05", unidad: "APT501", espacio: "Sala-comedor", zona: "Zona social", modelId: "h_Bb7AOsKlg", versionId: "L9JWT4xNrAM", piso3d: [-2, 0.24, 0.05] };

async function conCodigo(e: ReturnType<typeof entorno>, editores: string[] = []) {
  await guardarConfig(e.ctx(ADMIN), { codigoProyecto: "mal", editores, version: 0 });
}

describe("configuración y permisos", () => {
  it("solo un administrador fija el código del proyecto; queda en mayúsculas", async () => {
    const e = entorno();
    await assert.rejects(guardarConfig(e.ctx(LUIS), { codigoProyecto: "MAL", version: 0 }), /administradores/);
    const c = await guardarConfig(e.ctx(ADMIN), { codigoProyecto: "mal", editores: ["luis2"], version: 0 });
    assert.equal(c.codigoProyecto, "MAL");
    assert.deepEqual((await estado(e.ctx(LUIS))).puedeEditar, true);
    assert.deepEqual((await estado(e.ctx(MARTA))).puedeEditar, false);
  });

  it("una configuración guardada con versión vieja no pisa la de otra persona", async () => {
    const e = entorno();
    await conCodigo(e);
    await assert.rejects(guardarConfig(e.ctx(ADMIN), { codigoProyecto: "MAL", editores: ["x"], version: 0 }), (err: unknown) => (err as { constructor: { name: string } }).constructor.name === "ConflictoVersion");
  });

  it("el código del proyecto no cambia cuando ya hay puntos", async () => {
    const e = entorno();
    await conCodigo(e);
    await crearPunto(e.ctx(ADMIN), nuevoPunto);
    await assert.rejects(guardarConfig(e.ctx(ADMIN), { codigoProyecto: "OTR", version: 1 }), /no se puede cambiar/);
  });
});

describe("puntos de captura", () => {
  it("sin código de proyecto no se crean puntos", async () => {
    const e = entorno();
    await assert.rejects(crearPunto(e.ctx(ADMIN), nuevoPunto), /código del proyecto/);
  });

  it("crea el punto con el siguiente número de la unidad y suma la altura del trípode", async () => {
    const e = entorno();
    await conCodigo(e);
    const p1 = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const p2 = await crearPunto(e.ctx(ADMIN), { ...nuevoPunto, espacio: "Alcoba 1", alturaM: 1.4 });
    assert.equal(p1.codigo, "MAL-TR1-P05-APT501-C01");
    assert.equal(p2.codigo, "MAL-TR1-P05-APT501-C02");
    assert.ok(Math.abs(p1.z - 1.55) < 1e-9);
    assert.ok(Math.abs(p2.z - 1.45) < 1e-9);
    assert.equal(p1.zona, "Zona social");
  });

  it("normaliza lo escrito: 'tr 1', 'p05', 'apt-501'", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), { ...nuevoPunto, torre: "tr 1", piso: "p05", unidad: "apt-501" });
    assert.equal(p.codigo, "MAL-TR1-P05-APT501-C01");
  });

  it("un miembro que no es editor no crea puntos", async () => {
    const e = entorno();
    await conCodigo(e);
    await assert.rejects(crearPunto(e.ctx(MARTA), nuevoPunto), /administradores del proyecto y los editores/);
  });

  it("desactivar pide motivo y no se reutiliza el código", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    await assert.rejects(editarPunto(e.ctx(ADMIN), p.id, { version: p.version, estado: "inactivo" }), /motivo/);
    const inactivo = await editarPunto(e.ctx(ADMIN), p.id, { version: p.version, estado: "inactivo", motivo: "Se movió por un acopio" });
    assert.equal(inactivo.estado, "inactivo");
    const otro = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    assert.equal(otro.codigo, "MAL-TR1-P05-APT501-C02");
    await assert.rejects(crearPunto(e.ctx(ADMIN), { ...nuevoPunto, numero: 1 }), /no se reutilizan/);
  });

  it("cambiar la altura conserva el piso tocado", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const q = await editarPunto(e.ctx(ADMIN), p.id, { version: p.version, alturaM: 1.2 });
    assert.ok(Math.abs(q.z - 1.25) < 1e-9);
  });
});

describe("fotos por fecha", () => {
  async function subir(e: ReturnType<typeof entorno>, caller: Caller, puntoId: string, tomadaEn: string, bytes = jpeg()) {
    const s = await iniciarSubida(e.ctx(caller), { puntoId, tomadaEn, nombreOriginal: "IMG_001.jpg", tamano: bytes.length, ancho: 2048, alto: 1024, miniatura: MINI, observaciones: "Pañete en curso" });
    // The browser PUTs to the signed URL; in memory, store the bytes where it points.
    e.archivos.contenido.set(`${P}/${s.captura.foto!.id}.jpg`, bytes);
    return s;
  }

  it("sube la foto al CDE en Inspección 360/TR1/P05/APT501 con nombre fijo y borra la copia temporal", async () => {
    const e = entorno();
    await conCodigo(e, ["luis2"]);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const s = await subir(e, LUIS, p.id, "2026-11-26T09:30:00-05:00");
    assert.equal(s.captura.estado, "subiendo");
    assert.equal(s.captura.foto?.nombreArchivo, "2026-11-26_MAL-TR1-P05-APT501-C01.jpg");
    const lista = await confirmarSubida(e.ctx(LUIS), s.captura.foto!.id);
    assert.equal(lista.estado, "lista");
    assert.equal(lista.foto?.estado, "en_cde");
    const archivo = [...e.tc.archivos.values()][0];
    assert.deepEqual(e.tc.rutaDe(archivo.carpeta), ["Inspección 360", "TR1", "P05", "APT501"]);
    assert.equal(archivo.name, "2026-11-26_MAL-TR1-P05-APT501-C01.jpg");
    assert.equal(e.archivos.contenido.size, 0);
    assert.deepEqual(await archivoFoto(e.ctx(MARTA), lista.foto!.id), { fileId: archivo.id, versionId: archivo.versionId, nombre: archivo.name });
  });

  it("lista las capturas del punto de la más nueva a la más vieja, y el punto cuenta solo las listas", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    for (const fecha of ["2026-11-15T09:00:00-05:00", "2026-11-25T10:00:00-05:00"]) {
      const s = await subir(e, ADMIN, p.id, fecha);
      await confirmarSubida(e.ctx(ADMIN), s.captura.foto!.id);
    }
    await subir(e, ADMIN, p.id, "2026-11-26T08:00:00-05:00"); // still uploading
    const capturas = await listarCapturas(e.ctx(MARTA), p.id);
    assert.deepEqual(capturas.map((c) => c.tomadaEn), ["2026-11-26T08:00:00-05:00", "2026-11-25T10:00:00-05:00", "2026-11-15T09:00:00-05:00"]);
    assert.equal(capturas[0].puedeAnular, false); // Marta only reads
    const [punto] = await listarPuntos(e.ctx(MARTA));
    assert.equal(punto.capturas, 2);
    assert.equal(punto.ultimaCaptura, "2026-11-25T10:00:00-05:00");
  });

  it("dos fotos del mismo punto el mismo día no chocan de nombre", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const a = await subir(e, ADMIN, p.id, "2026-11-26T09:30:10-05:00");
    const b = await subir(e, ADMIN, p.id, "2026-11-26T16:45:00-05:00");
    assert.equal(a.captura.foto?.nombreArchivo, "2026-11-26_MAL-TR1-P05-APT501-C01.jpg");
    assert.equal(b.captura.foto?.nombreArchivo, "2026-11-26_MAL-TR1-P05-APT501-C01_2.jpg");
    assert.notEqual(a.captura.foto?.nombreArchivo, b.captura.foto?.nombreArchivo);
  });

  it("reintentar después de un fallo no crea un segundo archivo en Trimble", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const s = await subir(e, ADMIN, p.id, "2026-11-26T09:30:00-05:00");
    let falla = true;
    const ctx = e.ctx(ADMIN);
    const enviarOriginal = ctx.deps.enviar!;
    ctx.deps.enviar = async (url, datos) => {
      const http = await enviarOriginal(url, datos);
      if (falla) throw new Error("se cortó la conexión");
      return http;
    };
    await assert.rejects(confirmarSubida(ctx, s.captura.foto!.id), /no pasó a Trimble Connect: se cortó la conexión/);
    assert.equal((await e.store.obtenerFoto(P, s.captura.foto!.id))?.estado, "error");
    falla = false;
    // Trimble did get the file before the error: the retry confirms it instead of uploading again.
    const lista = await confirmarSubida(ctx, s.captura.foto!.id);
    assert.equal(lista.foto?.estado, "en_cde");
    assert.equal(e.tc.archivos.size, 1);
  });

  it("una foto incompleta o que no es JPG se rechaza antes de ir al CDE", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const s = await subir(e, ADMIN, p.id, "2026-11-26T09:30:00-05:00");
    e.archivos.contenido.set(`${P}/${s.captura.foto!.id}.jpg`, jpeg(100));
    await assert.rejects(confirmarSubida(e.ctx(ADMIN), s.captura.foto!.id), /incompleta/);
    e.archivos.contenido.set(`${P}/${s.captura.foto!.id}.jpg`, new Uint8Array(4096));
    await assert.rejects(confirmarSubida(e.ctx(ADMIN), s.captura.foto!.id), /no es una imagen JPG/);
    assert.equal(e.tc.archivos.size, 0);
  });

  it("no se suben fotos a un punto inactivo ni con fecha imposible", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    await assert.rejects(subir(e, ADMIN, p.id, "2030-01-01T00:00:00-05:00"), /fuera de rango/);
    await editarPunto(e.ctx(ADMIN), p.id, { version: p.version, estado: "inactivo", motivo: "obra" });
    await assert.rejects(subir(e, ADMIN, p.id, "2026-11-26T09:30:00-05:00"), /inactivo/);
  });

  it("anular pide motivo; la captura anulada queda en la lista", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const s = await subir(e, ADMIN, p.id, "2026-11-26T09:30:00-05:00");
    await confirmarSubida(e.ctx(ADMIN), s.captura.foto!.id);
    await assert.rejects(anularCaptura(e.ctx(ADMIN), s.captura.id, {}), /motivo/);
    await assert.rejects(anularCaptura(e.ctx(MARTA), s.captura.id, { motivo: "x" }), /editores/);
    const a = await anularCaptura(e.ctx(ADMIN), s.captura.id, { motivo: "Foto del punto equivocado" });
    assert.equal(a.estado, "anulada");
    assert.equal((await listarCapturas(e.ctx(ADMIN), p.id))[0].estado, "anulada");
  });
});

describe("alineación de las fotos (giro guardado para todos)", () => {
  async function fotoLista(e: ReturnType<typeof entorno>) {
    await conCodigo(e, ["luis2"]);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const bytes = jpeg();
    const s = await iniciarSubida(e.ctx(LUIS), { puntoId: p.id, tomadaEn: "2026-11-26T09:30:00-05:00", nombreOriginal: "IMG_001.jpg", tamano: bytes.length, ancho: 2048, alto: 1024, miniatura: MINI });
    e.archivos.contenido.set(`${P}/${s.captura.foto!.id}.jpg`, bytes);
    await confirmarSubida(e.ctx(LUIS), s.captura.foto!.id);
    return { p, id: s.captura.id };
  }

  it("una foto nueva sale sin giro; un editor lo guarda y cualquier persona lo ve con quién y cuándo", async () => {
    const e = entorno();
    const { p, id } = await fotoLista(e);
    assert.equal((await listarCapturas(e.ctx(MARTA), p.id))[0].giroGrados, 0);
    const a = await alinearCaptura(e.ctx(LUIS), id, { giro: 30.46, anterior: 0 });
    assert.equal(a.giroGrados, 30.5);
    assert.equal(a.foto?.estado, "en_cde");
    const [vista] = await listarCapturas(e.ctx(MARTA), p.id);
    assert.equal(vista.giroGrados, 30.5);
    assert.equal(vista.giroPor, "Luis Inspector");
    assert.ok(vista.giroEn);
  });

  it("el giro queda entre −180° y 180°; un valor que no es número se rechaza", async () => {
    const e = entorno();
    const { id } = await fotoLista(e);
    assert.equal((await alinearCaptura(e.ctx(ADMIN), id, { giro: 200, anterior: 0 })).giroGrados, -160);
    await assert.rejects(alinearCaptura(e.ctx(ADMIN), id, { giro: "30", anterior: -160 }), /grados/);
    await assert.rejects(alinearCaptura(e.ctx(ADMIN), id, { giro: 1000, anterior: -160 }), /grados/);
  });

  it("quien solo mira no puede guardar el giro", async () => {
    const e = entorno();
    const { id } = await fotoLista(e);
    await assert.rejects(alinearCaptura(e.ctx(MARTA), id, { giro: 10, anterior: 0 }), /editores/);
  });

  it("no pisa en silencio el giro que otra persona guardó mientras tanto", async () => {
    const e = entorno();
    const { p, id } = await fotoLista(e);
    await alinearCaptura(e.ctx(ADMIN), id, { giro: 25, anterior: 0 });
    // Luis was still looking at 0°.
    await assert.rejects(alinearCaptura(e.ctx(LUIS), id, { giro: 40, anterior: 0 }), (err: Error & { status?: number; code?: string }) => {
      assert.equal(err.status, 409);
      assert.equal(err.code, "giro-conflicto");
      assert.match(err.message, /25°/);
      assert.match(err.message, /Ana Admin/);
      return true;
    });
    assert.equal((await listarCapturas(e.ctx(MARTA), p.id))[0].giroGrados, 25);
    // Same value as the saved one: nothing to do, no conflict.
    assert.equal((await alinearCaptura(e.ctx(LUIS), id, { giro: 25, anterior: 0 })).giroGrados, 25);
    assert.equal((await alinearCaptura(e.ctx(LUIS), id, { giro: 40, anterior: 25 })).giroGrados, 40);
  });

  it("una captura anulada no se alinea", async () => {
    const e = entorno();
    const { id } = await fotoLista(e);
    await anularCaptura(e.ctx(ADMIN), id, { motivo: "Foto del punto equivocado" });
    await assert.rejects(alinearCaptura(e.ctx(ADMIN), id, { giro: 10, anterior: 0 }), /anulada/);
  });
});

describe("elementos del modelo por punto (IFCGUID)", () => {
  const G1 = "0aB3cD4eF5gH6iJ7kL8mN9";
  const G2 = "1Zy$Xw_Vu2Ts3Rq4Po5Nm6";
  const G3 = "2Hh7Gg6Ff5Ee4Dd3Cc2Bb1";
  const M = "h_Bb7AOsKlg";
  const muro = (guid: string, distancia = 2.4, fuente: "auto" | "manual" = "auto") => ({ modelId: M, guid, clase: "IFCWALL", nombre: "Muro básico: Mampostería 12", distancia, fuente });

  async function dosPuntos(e: ReturnType<typeof entorno>) {
    await conCodigo(e, ["luis2"]);
    const a = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    const b = await crearPunto(e.ctx(ADMIN), { ...nuevoPunto, espacio: "Alcoba 1", piso3d: [3, 0.24, 0.05] });
    return { a, b };
  }

  it("asocia los elementos al punto y no los repite si se vuelven a mandar", async () => {
    const e = entorno();
    const { a } = await dosPuntos(e);
    const r = await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1), muro(G2)] });
    assert.equal(r.agregados, 2);
    assert.equal(r.elementos.length, 2);
    assert.equal(r.elementos[0].creadoPorNombre, "Luis Inspector");
    const otra = await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1)] });
    assert.equal(otra.agregados, 0);
    assert.equal((await elementosDePunto(e.ctx(MARTA), a.id)).elementos.length, 2);
  });

  it("un elemento queda en un solo punto: el otro punto recibe un conflicto y solo lo pasa si la persona confirma", async () => {
    const e = entorno();
    const { a, b } = await dosPuntos(e);
    await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1, 3.1)] });
    const intento = await asociarElementos(e.ctx(LUIS), b.id, { agregar: [muro(G1, 1.2)] });
    assert.equal(intento.agregados, 0);
    assert.deepEqual(intento.conflictos.map((c) => [c.guid, c.codigo, c.fuente]), [[G1, a.codigo, "auto"]]);
    assert.equal((await elementosDePunto(e.ctx(LUIS), a.id)).elementos.length, 1);

    const movido = await asociarElementos(e.ctx(LUIS), b.id, { agregar: [muro(G1, 1.2, "manual")], mover: [{ modelId: M, guid: G1 }] });
    assert.equal(movido.movidos, 1);
    assert.equal((await elementosDePunto(e.ctx(LUIS), a.id)).elementos.length, 0);
    const donde = await buscarElementos(e.ctx(MARTA), { elementos: [{ modelId: M, guid: G1 }, { modelId: M, guid: G2 }] });
    assert.deepEqual(donde.map((d) => [d.guid, d.codigo, d.fuente]), [[G1, b.codigo, "manual"]]);
  });

  it("quitar a mano deja historial y el elemento queda como descartado de ese punto", async () => {
    const e = entorno();
    const { a } = await dosPuntos(e);
    await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1), muro(G2)] });
    const r = await asociarElementos(e.ctx(LUIS), a.id, { quitar: [{ modelId: M, guid: G2 }] });
    assert.equal(r.quitados, 1);
    assert.deepEqual(r.elementos.map((x) => x.guid), [G1]);
    assert.deepEqual(r.descartados, [{ modelId: M, guid: G2 }]);
    // Added back by a person: no longer discarded.
    const otra = await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G2, 2, "manual")] });
    assert.deepEqual(otra.descartados, []);
  });

  it("lista todos los elementos del proyecto con su punto (sin los quitados)", async () => {
    const e = entorno();
    const { a, b } = await dosPuntos(e);
    await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1), muro(G2)] });
    await asociarElementos(e.ctx(LUIS), b.id, { agregar: [muro(G3)] });
    await asociarElementos(e.ctx(LUIS), a.id, { quitar: [{ modelId: M, guid: G2 }] });
    const todos = await elementosDelProyecto(e.ctx(MARTA));
    assert.deepEqual(todos.map((x) => [x.puntoId === a.id ? "a" : "b", x.guid]).sort(), [["a", G1], ["b", G3]]);
  });

  it("solo los editores cambian la asociación; cualquier miembro la consulta", async () => {
    const e = entorno();
    const { a } = await dosPuntos(e);
    await assert.rejects(asociarElementos(e.ctx(MARTA), a.id, { agregar: [muro(G1)] }), /administradores del proyecto y los editores/);
    assert.deepEqual((await elementosDePunto(e.ctx(MARTA), a.id)).elementos, []);
  });

  it("rechaza GUID que no son IFC, listas vacías y puntos que no existen", async () => {
    const e = entorno();
    const { a } = await dosPuntos(e);
    await assert.rejects(asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro("no-es-un-guid")] }), /IFCGUID válido/);
    await assert.rejects(asociarElementos(e.ctx(LUIS), a.id, { agregar: [] }), /No hay elementos/);
    await assert.rejects(asociarElementos(e.ctx(LUIS), a.id, { agregar: [{ ...muro(G1), fuente: "ia" }] }), /origen/);
    await assert.rejects(elementosDePunto(e.ctx(LUIS), "8b0c6a52-2c3e-4d0b-9f0e-6d1f2a3b4c5d"), /no existe/);
  });

  it("al desactivar un punto suelta sus elementos (quedan en el historial) y no recibe nuevos", async () => {
    const e = entorno();
    const { a, b } = await dosPuntos(e);
    await asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G1), muro(G3)] });
    await editarPunto(e.ctx(ADMIN), a.id, { version: a.version, estado: "inactivo", motivo: "Se movió el trípode" });
    assert.deepEqual((await elementosDePunto(e.ctx(LUIS), a.id)).elementos, []);
    await assert.rejects(asociarElementos(e.ctx(LUIS), a.id, { agregar: [muro(G2)] }), /inactivo/);
    // The released elements are free for another point.
    const r = await asociarElementos(e.ctx(LUIS), b.id, { agregar: [muro(G1), muro(G3)] });
    assert.equal(r.agregados, 2);
    assert.deepEqual(r.conflictos, []);
  });
});

describe("plano del piso en Trimble Connect", () => {
  const imagen = () => `data:image/jpeg;base64,${Buffer.from(jpeg()).toString("base64")}`;
  const plano = (e: ReturnType<typeof entorno>, caller: Caller = ADMIN) => subirPlano(e.ctx(caller), { torre: "TR1", piso: "P04", origen: "archivo", nombreOriginal: "planta.png", imagen: imagen(), calibracion: null });

  it("copia el plano a Inspección 360 / _Configuracion_y_Planos con un archivo por piso", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await plano(e);
    const r = await copiarPlanoACde(e.ctx(ADMIN), p.id);
    assert.equal(r.ruta, "Inspección 360 / _Configuracion_y_Planos / TR1-P04_plano-calibrado.jpg");
    assert.equal(r.nuevaVersion, false);
    const [archivo] = [...e.tc.archivos.values()];
    assert.deepEqual(e.tc.rutaDe(archivo.carpeta), ["Inspección 360", "_Configuracion_y_Planos"]);
    assert.equal(archivo.name, "TR1-P04_plano-calibrado.jpg");
    assert.equal(archivo.id, r.fileId);
  });

  it("un plano nuevo del mismo piso entra como versión nueva del mismo archivo; el reemplazado ya no se copia", async () => {
    const e = entorno();
    await conCodigo(e);
    const p1 = await plano(e);
    const r1 = await copiarPlanoACde(e.ctx(ADMIN), p1.id);
    const p2 = await plano(e);
    const r2 = await copiarPlanoACde(e.ctx(ADMIN), p2.id);
    assert.equal(r2.nuevaVersion, true);
    assert.equal(r2.fileId, r1.fileId);
    assert.notEqual(r2.versionId, r1.versionId);
    assert.equal(e.tc.archivos.size, 1);
    assert.equal([...e.tc.archivos.values()][0].versiones, 2);
    await assert.rejects(copiarPlanoACde(e.ctx(ADMIN), p1.id), /reemplazado/);
  });

  it("copiar los que faltan sube el que no está y deja quieto el que ya está", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await plano(e);
    const r1 = await copiarPlanoACde(e.ctx(ADMIN), p.id, { soloSiFalta: true });
    assert.equal(r1.yaEstaba, false);
    const r2 = await copiarPlanoACde(e.ctx(ADMIN), p.id, { soloSiFalta: true });
    assert.equal(r2.yaEstaba, true);
    assert.equal(r2.fileId, r1.fileId);
    assert.equal(r2.ruta, "Inspección 360 / _Configuracion_y_Planos / TR1-P04_plano-calibrado.jpg");
    assert.equal(e.tc.archivos.size, 1);
    assert.equal([...e.tc.archivos.values()][0].versiones, 1);
  });

  it("solo los editores copian, y si Trimble falla el plano queda guardado con el aviso", async () => {
    const e = entorno();
    await conCodigo(e);
    const p = await plano(e);
    await assert.rejects(copiarPlanoACde(e.ctx(MARTA), p.id), /Solo los administradores/);
    const base = e.ctx(ADMIN);
    const caido: Ctx = { ...base, deps: { ...base.deps, enviar: async () => 500 } };
    await assert.rejects(copiarPlanoACde(caido, p.id), /quedó guardado, pero no se copió a Trimble Connect: el almacenamiento de Trimble rechazó el plano \(HTTP 500\)/);
    assert.equal(e.tc.archivos.size, 0);
  });
});

describe("fotos de la estructura antigua (fase 3b)", () => {
  const ANTIGUO = "MAL-TR1-P05-APT501-C01_20261126-0930_360.jpg";
  const NUEVO = "2026-11-26_MAL-TR1-P05-APT501-C01.jpg";

  /** A photo as it was uploaded before 07-12-2026: in the point's folder C01, with the old name. */
  async function fotoAntigua(e: ReturnType<typeof entorno>, puntoId: string, tomadaEn: string, nombre: string, bytes = jpeg()) {
    const s = await iniciarSubida(e.ctx(ADMIN), { puntoId, tomadaEn, nombreOriginal: "IMG_001.jpg", tamano: bytes.length, ancho: 2048, alto: 1024, miniatura: MINI });
    e.archivos.contenido.set(`${P}/${s.captura.foto!.id}.jpg`, bytes);
    const lista = await confirmarSubida(e.ctx(ADMIN), s.captura.foto!.id);
    const archivo = e.tc.archivos.get(lista.foto!.cdeFileId!)!;
    const unidad = archivo.carpeta;
    const vieja = `vieja-${unidad}`;
    if (!e.tc.carpetas.has(vieja)) e.tc.carpetas.set(vieja, { id: vieja, name: "C01", padre: unidad });
    Object.assign(archivo, { carpeta: vieja, name: nombre });
    await e.store.actualizarFoto(P, lista.foto!.id, { nombreArchivo: nombre, cdeCarpetaId: vieja });
    return { fotoId: lista.foto!.id, original: archivo, unidad };
  }

  async function preparar() {
    const e = entorno();
    await conCodigo(e, ["luis2"]);
    const p = await crearPunto(e.ctx(ADMIN), nuevoPunto);
    return { e, p };
  }

  it("lista las fotos antiguas con su destino y solo un administrador las ve", async () => {
    const { e, p } = await preparar();
    await fotoAntigua(e, p.id, "2026-11-26T09:30:00-05:00", ANTIGUO);
    const lista = await fotosAntiguas(e.ctx(ADMIN));
    assert.equal(lista.length, 1);
    assert.equal(lista[0].nombreNuevo, NUEVO);
    assert.deepEqual(lista[0].carpetaAntigua, ["Inspección 360", "TR1", "P05", "APT501", "C01"]);
    await assert.rejects(fotosAntiguas(e.ctx(LUIS)), /Solo los administradores/);
    await assert.rejects(reorganizarFoto(e.ctx(LUIS), lista[0].fotoId), /Solo los administradores/);
  });

  it("copia la foto a torre / piso / unidad con el nombre nuevo, la ficha apunta a la copia y el original se queda", async () => {
    const { e, p } = await preparar();
    const bytes = jpeg(5000);
    bytes[4999] = 7;
    const { fotoId, original } = await fotoAntigua(e, p.id, "2026-11-26T09:30:00-05:00", ANTIGUO, bytes);
    const r = await reorganizarFoto(e.ctx(ADMIN), fotoId);
    assert.equal(r.ruta, `Inspección 360 / TR1 / P05 / APT501 / ${NUEVO}`);
    assert.equal(r.carpetaAntigua, "Inspección 360 / TR1 / P05 / APT501 / C01");
    assert.equal(e.tc.archivos.size, 2);
    const copia = [...e.tc.archivos.values()].find((a) => a.name === NUEVO)!;
    assert.deepEqual(e.tc.rutaDe(copia.carpeta), ["Inspección 360", "TR1", "P05", "APT501"]);
    assert.deepEqual(e.tc.contenidos.get(copia.versionId), bytes);
    assert.equal(e.tc.archivos.get(original.id)?.name, ANTIGUO);
    assert.deepEqual(await archivoFoto(e.ctx(MARTA), fotoId), { fileId: copia.id, versionId: copia.versionId, nombre: NUEVO });
    assert.deepEqual(await fotosAntiguas(e.ctx(ADMIN)), []);
    const otraVez = await reorganizarFoto(e.ctx(ADMIN), fotoId);
    assert.equal(otraVez.yaEstaba, true);
    assert.equal(e.tc.archivos.size, 2);
  });

  it("si la copia quedó en Trimble pero no se registró, el reintento la registra sin subir otra", async () => {
    const { e, p } = await preparar();
    const { fotoId } = await fotoAntigua(e, p.id, "2026-11-26T09:30:00-05:00", ANTIGUO);
    const base = e.ctx(ADMIN);
    const caida: Ctx = { ...base, store: { ...e.store, actualizarFoto: async () => { throw new Error("se cayó la base de datos"); } } };
    await assert.rejects(reorganizarFoto(caida, fotoId), /sigue en su carpeta antigua y abre igual; no se pudo copiar a la nueva: se cayó la base de datos/);
    assert.equal(e.tc.archivos.size, 2);
    const r = await reorganizarFoto(base, fotoId);
    assert.equal(r.nombreNuevo, NUEVO);
    assert.equal(e.tc.archivos.size, 2);
    assert.equal((await e.store.obtenerFoto(P, fotoId))?.nombreArchivo, NUEVO);
  });

  it("no toca otro archivo que ya tenga ese nombre en la carpeta nueva", async () => {
    const { e, p } = await preparar();
    const { fotoId, unidad } = await fotoAntigua(e, p.id, "2026-11-26T09:30:00-05:00", ANTIGUO);
    e.tc.archivos.set("ajeno", { id: "ajeno", versionId: "v-ajeno", name: NUEVO, carpeta: unidad, bytes: 100, versiones: 1 });
    e.tc.contenidos.set("v-ajeno", jpeg(100));
    await assert.rejects(reorganizarFoto(e.ctx(ADMIN), fotoId), /ya hay otro archivo llamado 2026-11-26_MAL-TR1-P05-APT501-C01\.jpg que no es esta foto: no se tocó/);
    assert.equal(e.tc.archivos.get("ajeno")?.versiones, 1);
    assert.equal((await e.store.obtenerFoto(P, fotoId))?.nombreArchivo, ANTIGUO);
  });

  it("si Trimble no entrega la foto, sigue en su carpeta antigua y se puede reintentar", async () => {
    const { e, p } = await preparar();
    const { fotoId } = await fotoAntigua(e, p.id, "2026-11-26T09:30:00-05:00", ANTIGUO);
    const base = e.ctx(ADMIN);
    const sinDescarga: Ctx = { ...base, deps: { ...base.deps, descargar: async () => { throw new Error("el almacenamiento de Trimble no entregó la foto (HTTP 403)"); } } };
    await assert.rejects(reorganizarFoto(sinDescarga, fotoId), /sigue en su carpeta antigua y abre igual; no se pudo copiar a la nueva: el almacenamiento de Trimble no entregó la foto \(HTTP 403\)\. Puede reintentar/);
    assert.equal(e.tc.archivos.size, 1);
    assert.equal((await e.store.obtenerFoto(P, fotoId))?.nombreArchivo, ANTIGUO);
  });
});
