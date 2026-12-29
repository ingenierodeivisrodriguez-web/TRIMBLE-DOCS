"use client";

import { useCallback, useEffect, useState } from "react";
import type { DatosPaquete, PublicarApi } from "../../lib/publicar/client";
import { NOMBRE_PROPOSITO, rutaCorta } from "../../lib/publicar/formato";
import { hoyEnColombia, NOMBRE_FRECUENCIA, sumarPeriodo } from "../../lib/publicar/periodo";
import type { DestinoInfo, Frecuencia, Modo, Paquete, Proposito, PublicacionInfo } from "../../lib/publicar/types";
import { isoToDisplay, parseDisplayDate } from "../../lib/propiedades/values";
import { message } from "../presupuesto/ui";
import DateField from "../propiedades/DateField";
import ElegirCarpeta, { CarpetaElegida } from "./ElegirCarpeta";
import ElegirOrigen, { Elegido } from "./ElegirOrigen";
import ListaPublicaciones from "./ListaPublicaciones";
import { CargarPaquete, GuardarPaquete } from "./Paquetes";
import { Boton, Icono, Nota, Segmentos, Tarjeta } from "./ui/piezas";
import s from "./ui/publicar.module.css";

const MODOS: { id: Modo; texto: string }[] = [
  { id: "mantener", texto: "Mantener al día" },
  { id: "una-vez", texto: "Copiar solo una vez" },
];
const PERIODOS: Frecuencia[] = ["diaria", "semanal", "mensual"];
const PROPOSITOS = Object.keys(NOMBRE_PROPOSITO) as Proposito[];
/** The packages that fit beside "+ Cargar paquete"; the rest are in its box. */
const A_LA_VISTA = 3;

const proxima = (f: Frecuencia) => isoToDisplay(sumarPeriodo(hoyEnColombia(new Date()), f));

type Mensaje = { tipo: "info" | "aviso" | "error"; textos: string[] };

/** The "Publicar" tab: the form of the mock-up and, below, what is published. */
export default function PublicarTab({
  api,
  projectId,
  publicaciones,
  yo,
  esAdmin,
  onPublicado,
  onCambio,
  onResolver,
}: {
  api: PublicarApi;
  projectId: string;
  publicaciones: PublicacionInfo[];
  yo: string;
  esAdmin: boolean;
  onPublicado: () => void;
  onCambio: () => void;
  onResolver: (archivos: string[]) => void;
}) {
  const [modo, setModo] = useState<Modo>("mantener");
  const [elegidos, setElegidos] = useState<Elegido[]>([]);
  const [destinos, setDestinos] = useState<DestinoInfo[] | null>(null);
  const [destinoId, setDestinoId] = useState("");
  const [carpeta, setCarpeta] = useState<CarpetaElegida | null>(null);
  const [periodica, setPeriodica] = useState(false);
  const [frecuencia, setFrecuencia] = useState<Frecuencia>("semanal");
  const [fecha, setFecha] = useState(() => proxima("semanal"));
  const [proposito, setProposito] = useState<Proposito | null>(null);
  const [nota, setNota] = useState("");
  const [paquetes, setPaquetes] = useState<Paquete[]>([]);
  const [cargado, setCargado] = useState<string | null>(null);
  const [caja, setCaja] = useState<"carpeta" | "cargar" | "guardar" | null>(null);
  const [publicando, setPublicando] = useState(false);
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);

  const cargarDestinos = useCallback(
    () =>
      api
        .destinos()
        .then((r) => setDestinos(r.destinos))
        .catch((err) => {
          setDestinos([]);
          setMensaje({ tipo: "error", textos: [`No se pudieron leer los proyectos destino: ${message(err)}`] });
        }),
    [api]
  );

  useEffect(() => {
    cargarDestinos();
    api
      .paquetes()
      .then((r) => setPaquetes(r.paquetes))
      .catch((err) => setMensaje({ tipo: "error", textos: [`No se pudieron leer los paquetes: ${message(err)}`] }));
  }, [api, cargarDestinos]);

  const destino = destinos?.find((d) => d.id === destinoId) ?? null;
  const paquete = paquetes.find((p) => p.id === cargado) ?? null;
  const puedeCambiar = (p: Paquete) => p.creadoPorId === yo || esAdmin;
  const conPeriodo = periodica && modo === "mantener";
  const fechaIso = parseDisplayDate(fecha);
  const fechaMala = conPeriodo && (!fechaIso || fechaIso < hoyEnColombia(new Date()));
  const falta = !elegidos.length ? "Marca al menos un archivo o una carpeta." : !destinoId ? "Elige el proyecto destino." : !carpeta ? "Elige la carpeta destino." : fechaMala ? "Escribe una fecha de hoy en adelante (DD-MM-AAAA)." : "";

  function marcar(es: Elegido[], si: boolean) {
    const ids = new Set(es.map((e) => e.id));
    setElegidos((antes) => [...antes.filter((e) => !ids.has(e.id)), ...(si ? es : [])]);
  }

  function elegirDestino(id: string) {
    const d = destinos?.find((x) => x.id === id);
    setDestinoId(id);
    // The only folder they can use there needs no choosing.
    setCarpeta(d && !d.miembro && d.carpetas.length === 1 ? { id: d.carpetas[0].id, ruta: d.carpetas[0].ruta } : null);
  }

  function cambiarFrecuencia(f: Frecuencia) {
    setFrecuencia(f);
    setFecha(proxima(f));
  }

  function usar(p: Paquete) {
    setElegidos(p.elementos.map((e) => ({ ...e, revision: null })));
    setDestinoId(p.destinoProyecto);
    setCarpeta({ id: p.carpetaId, ruta: p.carpetaRuta });
    setProposito(p.proposito);
    setPeriodica(p.frecuencia !== "manual");
    if (p.frecuencia !== "manual") cambiarFrecuencia(p.frecuencia);
    setCargado(p.id);
    setCaja(null);
    setMensaje(null);
  }

  async function guardar(nombre: string, id?: string) {
    const datos: DatosPaquete = { id, nombre, elementos: elegidos.map(({ tipo, id: x, nombre: n, ruta }) => ({ tipo, id: x, nombre: n, ruta })), destino: destinoId, carpetaId: carpeta!.id, proposito, frecuencia: conPeriodo ? frecuencia : "manual" };
    const r = await api.guardarPaquete(datos);
    setPaquetes(r.paquetes);
    setCargado(r.id);
    setCaja(null);
    setMensaje({ tipo: "info", textos: [`Paquete “${nombre}” guardado.`] });
    cargarDestinos();
  }

  async function publicar() {
    if (falta || !carpeta) return;
    setPublicando(true);
    setMensaje(null);
    try {
      const r = await api.publicar({
        destino: destinoId,
        carpetaId: carpeta.id,
        items: elegidos.map(({ tipo, id }) => ({ tipo, id })),
        nota: nota.trim(),
        modo,
        proposito,
        frecuencia: conPeriodo ? frecuencia : "manual",
        proximaRevision: conPeriodo ? fechaIso : null,
      });
      const n = r.publicadas.length;
      const publicado = n ? (n === 1 ? "Se publicó 1 elemento" : `Se publicaron ${n} elementos`) + ` en ${destino?.nombre ?? "el proyecto destino"}.` : "";
      setMensaje({ tipo: r.espera || r.avisos.length ? "aviso" : "info", textos: [r.espera || (publicado && `${publicado} La copia empieza ahora: arriba ves cómo va.`), ...r.avisos].filter(Boolean) });
      if (n) {
        setElegidos([]);
        setNota("");
        setCargado(null);
      }
      onCambio();
      onPublicado();
    } catch (err) {
      setMensaje({ tipo: "error", textos: [message(err)] });
    } finally {
      setPublicando(false);
    }
  }

  return (
    <>
      <Tarjeta titulo="Publicar en otro proyecto" derecha={<Segmentos etiqueta="Cómo se publica" opciones={MODOS} valor={modo} onCambio={setModo} redondo />} sinRelleno>
        <div className={s.dos}>
          <div className={s.mitad}>
            <div className={s.chips}>
              <strong>Paquetes guardados:</strong>
              {paquetes.slice(0, A_LA_VISTA).map((p) => (
                <button key={p.id} type="button" className={s.ficha} aria-pressed={cargado === p.id} title={`Cargar: ${p.elementos.map((e) => e.nombre).join(", ")} → ${p.carpetaRuta}`} onClick={() => usar(p)}>
                  <Icono nombre="paquete" tamano={15} />
                  <span>
                    {p.nombre} ({p.elementos.length})
                  </span>
                </button>
              ))}
              {!paquetes.length && <span className={s.tenue}>ninguno todavía</span>}
              <button type="button" className={s.enlace} style={{ marginLeft: "auto" }} onClick={() => setCaja("cargar")}>
                <Icono nombre="mas" tamano={15} grosor={2.4} /> Cargar paquete
              </button>
            </div>
            <ElegirOrigen api={api} proyecto={projectId} elegidos={elegidos} onMarcar={marcar} />
          </div>

          <div className={s.mitad}>
            <div>
              <span className={s.etiqueta}>Elementos elegidos ({elegidos.length})</span>
              <div className={s.chips} style={{ maxHeight: 132, overflowY: "auto" }}>
                {elegidos.map((e) => (
                  <span key={e.id} className={s.ficha} title={e.ruta}>
                    {e.tipo === "carpeta" && <Icono nombre="carpeta" tamano={15} />}
                    <span>
                      {e.nombre} {e.revision !== null && <span className={s.tenue}>v{e.revision}</span>}
                    </span>
                    <button type="button" aria-label={`Quitar ${e.nombre}`} onClick={() => marcar([e], false)}>
                      <Icono nombre="cerrar" tamano={13} grosor={2.4} />
                    </button>
                  </span>
                ))}
                {!elegidos.length && <span className={s.tenue}>Marca los archivos o carpetas de la lista.</span>}
              </div>
            </div>

            <div>
              <label className={s.etiqueta} htmlFor="pub-destino">
                Proyecto destino
              </label>
              <select id="pub-destino" className={s.campo} value={destinoId} disabled={!destinos} onChange={(e) => elegirDestino(e.target.value)}>
                <option value="">{!destinos ? "Leyendo tus proyectos…" : destinos.length ? "Elige un proyecto…" : "No hay proyectos donde puedas publicar"}</option>
                {destinos?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                    {d.miembro ? "" : " (no perteneces a él)"}
                  </option>
                ))}
                {destinoId && destinos && !destino && <option value={destinoId}>{paquete?.destinoNombre || destinoId}</option>}
              </select>
            </div>

            <div>
              <span className={s.etiqueta} id="pub-carpeta">
                Carpeta destino
              </span>
              <div className={s["carpeta-destino"]} role="group" aria-labelledby="pub-carpeta">
                <span className={s.campo} title={carpeta?.ruta}>
                  <Icono nombre="carpeta" grosor={1.6} />
                  {carpeta ? rutaCorta(carpeta.ruta) : <span className={s.tenue}>Sin elegir</span>}
                </span>
                <Boton disabled={!destino} title={destino ? undefined : "Primero elige el proyecto destino"} onClick={() => setCaja("carpeta")}>
                  Elegir carpeta…
                </Boton>
              </div>
            </div>

            <div>
              <div className={s.linea}>
                <label className={s.revision} title={modo === "una-vez" ? "«Copiar solo una vez» no lleva versiones nuevas." : undefined}>
                  <input type="checkbox" className={s.casilla} checked={conPeriodo} disabled={modo === "una-vez"} onChange={(e) => setPeriodica(e.target.checked)} />
                  Actualización periódica
                </label>
                {conPeriodo && (
                  <>
                    <select className={s.campo} style={{ width: 146 }} aria-label="Cada cuánto se actualiza" value={frecuencia} onChange={(e) => cambiarFrecuencia(e.target.value as Frecuencia)}>
                      {PERIODOS.map((f) => (
                        <option key={f} value={f}>
                          {NOMBRE_FRECUENCIA[f]}
                        </option>
                      ))}
                    </select>
                    <div style={{ width: 146 }}>
                      <label htmlFor="pub-fecha" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}>
                        Próxima actualización
                      </label>
                      <DateField id="pub-fecha" text={fecha} placeholder="DD-MM-AAAA" invalid={fechaMala} onText={setFecha} icono={<Icono nombre="calendario" tamano={17} />} />
                    </div>
                  </>
                )}
              </div>
              <div className={`${s.tenue} ${s.menor}`} style={{ margin: "5px 0 0 24px" }}>
                {modo === "una-vez" ? "Se copia la versión de hoy y no se llevan versiones nuevas." : conPeriodo ? "Solo actualiza si existe una versión nueva en el origen." : "Sin marcar, las versiones nuevas llegan cada vez que abre la extensión alguien que esté en los dos proyectos."}
              </div>
            </div>

            <div>
              <span className={s.etiqueta} id="pub-proposito">
                ¿Para qué sirve? (opcional)
              </span>
              <div className={s.chips} role="group" aria-labelledby="pub-proposito">
                {PROPOSITOS.map((p) => (
                  <button key={p} type="button" className={s.chip} aria-pressed={proposito === p} onClick={() => setProposito(proposito === p ? null : p)}>
                    {proposito === p && <Icono nombre="visto" tamano={14} grosor={2.4} />}
                    {NOMBRE_PROPOSITO[p]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={s.etiqueta} htmlFor="pub-nota">
                Nota (visible en Actividad)
              </label>
              <input id="pub-nota" className={s.campo} maxLength={500} value={nota} placeholder="Por ejemplo: planos para coordinación, emisión para construcción…" onChange={(e) => setNota(e.target.value)} />
            </div>

            {mensaje && (
              <Nota tipo={mensaje.tipo}>
                {mensaje.textos.map((t, i) => (
                  <div key={i}>{t}</div>
                ))}
              </Nota>
            )}

            <div className={s.acciones}>
              <Boton disabled={!!falta || publicando} title={falta || undefined} onClick={() => setCaja("guardar")}>
                Guardar como paquete
              </Boton>
              <Boton tipo="verde" disabled={!!falta || publicando} title={falta || undefined} onClick={publicar}>
                <Icono nombre="enviar" tamano={17} /> {publicando ? "Publicando…" : "Publicar"}
              </Boton>
            </div>
          </div>
        </div>
      </Tarjeta>

      <ListaPublicaciones api={api} projectId={projectId} publicaciones={publicaciones} yo={yo} esAdmin={esAdmin} onCambio={onCambio} onRevisar={onPublicado} onResolver={onResolver} />

      {caja === "carpeta" && destino && (
        <ElegirCarpeta
          api={api}
          destino={destino}
          onCerrar={() => setCaja(null)}
          onElegir={(c) => {
            setCarpeta(c);
            setCaja(null);
          }}
        />
      )}
      {caja === "cargar" && <CargarPaquete paquetes={paquetes} puedeCambiar={puedeCambiar} onUsar={usar} onEliminar={async (p) => setPaquetes((await api.eliminarPaquete(p.id)).paquetes)} onCerrar={() => setCaja(null)} />}
      {caja === "guardar" && <GuardarPaquete cargado={paquete && puedeCambiar(paquete) ? paquete : null} onGuardar={guardar} onCerrar={() => setCaja(null)} />}
    </>
  );
}
