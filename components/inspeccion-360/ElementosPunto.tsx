"use client";

// The model elements a 360° point sees, linked by IFC GUID (owner's decisions of 30-11-2026).
// Owner's decision of 01-12-2026: the association is manual only, the person decides. A person adds
// or removes elements selected in the 3D viewer. An element is in one point only: one that another
// point already has is offered to the person to move. «Ver en
// el modelo» asks the panel to paint the point's elements green (the panel is the only one that
// paints the model, so this green and «Colores por punto» never undo each other).

import { useCallback, useEffect, useRef, useState } from "react";
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { claveRef, esFisico, nombreClase } from "../../lib/inspeccion-360/elementos";
import { ESTADOS, NOMBRE_ESTADO } from "../../lib/inspeccion-360/estados";
import { elegidoEnModelo } from "../../lib/inspeccion-360/resaltado";
import { type ElementoNuevo, type ElementoPunto, type ElementosPuntoResponse, type ElementoUbicado, type EstadoVigente, MAX_ELEMENTOS_BUSQUEDA, MAX_ELEMENTOS_CAMBIO, type PuntoVista, type RefElemento, type Vec3 } from "../../lib/inspeccion-360/types";
import { C, linkButton, message, Notice } from "../presupuesto/ui";
import { ChipEstado } from "./AnalisisIA";
import { centrarFila } from "./centrarFila";
import HistorialElemento from "./HistorialElemento";
import MiniFamilia from "./MiniFamilia";
import { familiaDe } from "../../lib/inspeccion-360/familias";
import { distanciaSeleccionado, type LectorModelo, leerSeleccion, type Seleccionado, type SeleccionVisor, ubicarElementos } from "./modeloVisor";

export const VERDE = "#2E7D32";
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
/** Selected elements read at most for adding or removing (the server takes this many per change). */
const MAX_SELECCION = MAX_ELEMENTOS_CAMBIO;

const ref = (e: RefElemento): RefElemento => ({ modelId: e.modelId, guid: e.guid });
/** "MAL-TR1-P05-APT501-C01" → "APT501-C01". */
export const codigoCorto = (codigo: string) => codigo.split("-").slice(-2).join("-");
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es-CO")} ${n === 1 ? uno : varios}`;
const lista3 = (codigos: string[]) => {
  const u = [...new Set(codigos)].map(codigoCorto);
  return u.length > 3 ? `${u.slice(0, 3).join(", ")} y ${u.length - 3} más` : u.join(", ");
};

/** Which point sees each of these elements, in batches the server takes. */
async function buscarTodos(api: I360Api, refs: RefElemento[]): Promise<Map<string, ElementoUbicado>> {
  const m = new Map<string, ElementoUbicado>();
  for (let i = 0; i < refs.length; i += MAX_ELEMENTOS_BUSQUEDA) for (const u of await api.buscarElementos(refs.slice(i, i + MAX_ELEMENTOS_BUSQUEDA))) m.set(claveRef(u), u);
  return m;
}

export interface SeleccionLeida {
  elementos: Seleccionado[];
  sinGuid: number;
  omitidos: number;
  /** Where each selected element is (only the ones that are in a point). */
  ubicados: Map<string, ElementoUbicado>;
}

/** The elements selected in the 3D viewer and the point each one is in (read again when `version` changes). */
export function useSeleccionLeida(viewer: WorkspaceAPI.ViewerAPI, api: I360Api, seleccion: SeleccionVisor, version: number) {
  const [leida, setLeida] = useState<SeleccionLeida | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const total = seleccion.reduce((n, g) => n + (g.objectRuntimeIds?.length ?? 0), 0);
    if (!total) {
      setLeida(null);
      setError("");
      return;
    }
    let vivo = true;
    // Selections change in bursts (Ctrl+click): read once they settle.
    const t = setTimeout(async () => {
      setLeyendo(true);
      try {
        const s = await leerSeleccion(viewer, seleccion, MAX_SELECCION);
        const ubicados = s.elementos.length ? await buscarTodos(api, s.elementos.map(ref)) : new Map<string, ElementoUbicado>();
        if (vivo) {
          setLeida({ ...s, ubicados });
          setError("");
        }
      } catch (err) {
        if (vivo) setError(message(err));
      } finally {
        if (vivo) setLeyendo(false);
      }
    }, 350);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [viewer, api, seleccion, version]);
  return { leida, leyendo, error };
}

export default function ElementosPunto({
  api,
  viewer,
  lector,
  punto,
  puedeEditar,
  puedeCambiarEstado = false,
  modeloCargado,
  seleccion,
  alAbrirPunto,
  verEnModelo,
  alVerEnModelo,
  coloresActivos,
  colorPunto,
  alCambiarElementos,
  versionEstados = 0,
  alCambiarEstados,
  activo = null,
  colorActivo,
  alElegir,
  alSeleccionarEnModelo,
  listaAbierta,
}: {
  api: I360Api;
  viewer: WorkspaceAPI.ViewerAPI;
  lector: LectorModelo;
  punto: PuntoVista;
  puedeEditar: boolean;
  /** Changes a state by hand (an inspector, bloque 17); the server checks the point has a validated photo. */
  puedeCambiarEstado?: boolean;
  modeloCargado: boolean;
  /** What is selected in the 3D viewer now. */
  seleccion: SeleccionVisor;
  /** The point was just created: associate its elements by itself. */
  /** Opens another point (an element of the selection is there). */
  alAbrirPunto: (puntoId: string) => void;
  /** The panel paints this point's elements green. */
  verEnModelo: boolean;
  alVerEnModelo: (ver: boolean, elementos: RefElemento[]) => void;
  /** «Colores por punto» is on: every point's elements are in its colour (this one in `colorPunto`). */
  coloresActivos: boolean;
  colorPunto?: string;
  /** The point's elements as they are now (after loading or any change), in the order of their numbers. */
  alCambiarElementos: (puntoId: string, elementos: ElementoPunto[]) => void;
  /** Changes when validated states change: they are read again. */
  versionEstados?: number;
  /** A state and % were changed by hand from an element's history (the model's colours follow). */
  alCambiarEstados?: () => void;
  /** The element highlighted in the model and the photo (modelId|guid), and its colour. */
  activo?: string | null;
  colorActivo?: string;
  /** A click on an element of the list highlights it (without it, the element is selected in the model). */
  alElegir?: (e: ElementoPunto) => void;
  /** Fase 2: one element of this point was clicked in the 3D model (it is highlighted like a click in the list). */
  alSeleccionarEnModelo?: (e: ElementoPunto) => void;
  /** The list starts open (the sheet's «Elementos (IA)» tab). */
  listaAbierta?: boolean;
}) {
  const [datos, setDatos] = useState<ElementosPuntoResponse | null>(null);
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState("");
  const [aviso, setAviso] = useState("");
  const [porPasar, setPorPasar] = useState<{ titulo: string; elementos: ElementoNuevo[] } | null>(null);
  const [verLista, setVerLista] = useState(Boolean(listaAbierta));
  // The element whose history (AI by date, validations) is open in the list.
  const [historialDe, setHistorialDe] = useState<string | null>(null);
  // The history was opened from the state chip: its form to change the state and % opens too.
  const [editarAlAbrir, setEditarAlAbrir] = useState(false);
  const [version, setVersion] = useState(0);
  const listaRef = useRef<HTMLDivElement>(null);
  const ojo: Vec3 = [punto.x, punto.y, punto.z];
  const pisoZ = punto.z - punto.alturaM;
  const editable = puedeEditar && punto.estado === "activo";
  const sel = useSeleccionLeida(viewer, api, seleccion, version);
  const ocupado = Boolean(trabajando);

  const cargar = useCallback(() => api.elementos(punto.id), [api, punto.id]);

  // The validated state of each element (none until block 4 of the SQL is run: then no chips).
  const [estados, setEstados] = useState<Map<string, EstadoVigente>>(new Map());
  const [leidos, setLeidos] = useState(0);
  useEffect(() => {
    let vivo = true;
    api.estados().then(
      (l) => vivo && setEstados(new Map(l.map((e) => [claveRef(e), e]))),
      () => {},
    );
    return () => {
      vivo = false;
    };
  }, [api, versionEstados, leidos]);

  useEffect(() => {
    let vivo = true;
    cargar().then(
      (d) => {
        if (!vivo) return;
        setDatos(d);
      },
      (err) => vivo && setError(message(err)),
    );
    return () => {
      vivo = false;
    };
  }, [cargar]);

  // The panel paints the model: it needs the point's elements whenever they change.
  useEffect(() => {
    if (datos) alCambiarElementos(punto.id, datos.elementos);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datos]);

  function empezar() {
    setError("");
    setAviso("");
    setPorPasar(null);
  }

  async function pasar() {
    if (!porPasar) return;
    const elementos = porPasar.elementos;
    empezar();
    setTrabajando("Pasando los elementos a este punto…");
    try {
      const r = await api.asociar(punto.id, { agregar: elementos, quitar: [], mover: elementos.map(ref) });
      setDatos(r);
      setAviso(`Se ${r.movidos === 1 ? "pasó 1 elemento" : `pasaron ${r.movidos.toLocaleString("es-CO")} elementos`} a este punto.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  async function agregarSeleccion(lista: Seleccionado[]) {
    empezar();
    setTrabajando("Agregando la selección…");
    try {
      const agregar: ElementoNuevo[] = lista.map((e) => ({ ...ref(e), clase: e.clase, nombre: e.nombre || nombreClase(e.clase), distancia: distanciaSeleccionado(ojo, e), fuente: "manual" }));
      const r = await api.asociar(punto.id, { agregar, quitar: [], mover: [] });
      setDatos(r);
      setAviso(r.agregados ? `Se ${r.agregados === 1 ? "agregó 1 elemento" : `agregaron ${r.agregados.toLocaleString("es-CO")} elementos`} a este punto.` : "");
      if (r.conflictos.length) {
        const choque = new Set(r.conflictos.map(claveRef));
        setPorPasar({
          titulo: `${plural(r.conflictos.length, "elemento de la selección ya está", "elementos de la selección ya están")} en ${lista3(r.conflictos.map((c) => c.codigo))}. Un elemento solo puede estar en un punto.`,
          elementos: agregar.filter((a) => choque.has(claveRef(a))),
        });
      }
      if (r.elementos.length) alVerEnModelo(true, r.elementos.map(ref));
      setVersion((v) => v + 1);
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  async function quitar(refs: RefElemento[]) {
    empezar();
    setTrabajando("Quitando…");
    try {
      const r = await api.asociar(punto.id, { agregar: [], quitar: refs.map(ref), mover: [] });
      setDatos(r);
      setAviso(`Se ${r.quitados === 1 ? "quitó 1 elemento" : `quitaron ${r.quitados.toLocaleString("es-CO")} elementos`} de este punto.`);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  async function elegirEnModelo(e: ElementoPunto) {
    setError("");
    try {
      const u = await ubicarElementos(viewer, lector, [ref(e)]);
      if (!u.encontrados) return setError("Ese elemento no está en los modelos cargados en el visor.");
      await viewer.setSelection(u.selector, "set");
      await viewer.setCamera(u.selector, { animationTime: 500 }).catch(() => {});
    } catch (err) {
      setError(message(err));
    }
  }

  // The highlighted element's row is brought into sight in the open list (centred inside it; the page stays).
  useEffect(() => {
    if (activo && verLista) centrarFila(listaRef.current, activo);
  }, [activo, verLista]);

  // Fase 2: one element of this point clicked in the 3D model is highlighted (once per selection).
  const avisarModelo = useRef(alSeleccionarEnModelo);
  avisarModelo.current = alSeleccionarEnModelo;
  const ultimaDelModelo = useRef<string | null>(null);
  useEffect(() => {
    const l = sel.leida;
    if (!l) {
      if (!sel.leyendo) ultimaDelModelo.current = null;
      return;
    }
    if (!datos) return;
    const clave = elegidoEnModelo(l.elementos, l.sinGuid, datos.elementos, ultimaDelModelo.current);
    ultimaDelModelo.current = l.elementos.length === 1 ? claveRef(l.elementos[0]) : null;
    const e = clave ? datos.elementos.find((x) => claveRef(x) === clave) : undefined;
    if (e) avisarModelo.current?.(e);
  }, [sel.leida, sel.leyendo, datos]);

  // ------------------------------------------------------------------ what the selection holds
  const leida = sel.leida;
  // A floor, a space or an opening selected by mistake is not an element of the point.
  const noFisicos = leida?.elementos.filter((e) => !esFisico(e.clase)).length ?? 0;
  const enEste = leida?.elementos.filter((e) => leida.ubicados.get(claveRef(e))?.puntoId === punto.id) ?? [];
  const enOtros = leida?.elementos.filter((e) => {
    const u = leida.ubicados.get(claveRef(e));
    return u && u.puntoId !== punto.id;
  }) ?? [];
  const libres = leida?.elementos.filter((e) => !leida.ubicados.has(claveRef(e)) && esFisico(e.clase)) ?? [];
  const otrosPuntos = [...new Map(enOtros.map((e) => {
    const u = leida!.ubicados.get(claveRef(e))!;
    return [u.puntoId, u.codigo] as const;
  })).entries()];

  // The number of each element: the same one it has on the photo («Elementos en la foto»).
  const numeroDe = new Map((datos?.elementos ?? []).map((e, i) => [e.id, i + 1]));
  const grupos = new Map<string, ElementoPunto[]>();
  for (const e of datos?.elementos ?? []) {
    const g = nombreClase(e.clase);
    grupos.set(g, [...(grupos.get(g) ?? []), e]);
  }
  // How many of the point's elements are in each validated state.
  const conEstado = (datos?.elementos ?? []).map((e) => estados.get(claveRef(e))?.estado).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const resumenEstados = conEstado.length
    ? [
        ...ESTADOS.map((s) => [s, conEstado.filter((x) => x === s).length] as const)
          .filter(([, n]) => n > 0)
          .map(([s, n]) => `${NOMBRE_ESTADO[s]}: ${n}`),
        (datos?.elementos.length ?? 0) > conEstado.length ? `sin validar: ${(datos?.elementos.length ?? 0) - conEstado.length}` : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const resumen = [...grupos.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([g, l]) => `${g}: ${l.length.toLocaleString("es-CO")}`)
    .join(" · ");

  return (
    <div style={{ marginTop: 10, border: "1px solid #c8e6c9", borderRadius: 6, padding: 8, background: "#f6fbf6" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <h3 style={{ fontSize: 13, margin: 0, flex: 1 }}>Elementos del modelo{datos ? ` (${datos.elementos.length.toLocaleString("es-CO")})` : ""}</h3>
        {coloresActivos ? (
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12 }} title="Colores por punto: los elementos de este punto están pintados de este color en el modelo">
            {colorPunto ? (
              <>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: colorPunto }} /> Color del punto
              </>
            ) : (
              "Colores por estado"
            )}
          </span>
        ) : (
          <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, cursor: datos?.elementos.length ? "pointer" : "default", opacity: datos?.elementos.length ? 1 : 0.5 }} title="Pinta de verde en el modelo los elementos de este punto">
            <input type="checkbox" checked={verEnModelo} disabled={!datos?.elementos.length} onChange={(e) => alVerEnModelo(e.target.checked, (datos?.elementos ?? []).map(ref))} />
            <span style={{ width: 10, height: 10, borderRadius: 2, background: VERDE }} /> Ver en el modelo
          </label>
        )}
      </div>
      <p style={{ fontSize: 11.5, margin: "3px 0 0", color: "var(--tc-gray-600)" }}>
        {datos === null ? "Cargando…" : datos.elementos.length ? resumen : "Este punto todavía no tiene elementos del modelo asociados."}
      </p>
      {resumenEstados && <p style={{ fontSize: 11.5, margin: "2px 0 0", color: "var(--tc-gray-600)" }}>Estados validados: {resumenEstados}</p>}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
        {(datos?.elementos.length ?? 0) > 0 && (
          <button style={boton} onClick={() => setVerLista((v) => !v)}>
            {verLista ? "Ocultar lista ▴" : "Ver lista ▾"}
          </button>
        )}
      </div>

      {trabajando && <p style={{ fontSize: 12, margin: "6px 0 0" }}>⏳ {trabajando}</p>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      {aviso && <Notice kind="info" style={{ marginTop: 6 }}>{aviso}</Notice>}
      {porPasar && (
        <Notice kind="warning" style={{ marginTop: 6 }}>
          {porPasar.titulo}
          {editable ? (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              <button style={{ ...boton, borderColor: C.accept, color: C.accept, background: "#fff" }} onClick={pasar} disabled={ocupado}>
                Pasarlos a este punto
              </button>
              <button style={{ ...boton, background: "#fff" }} onClick={() => setPorPasar(null)} disabled={ocupado}>
                Dejarlos donde están
              </button>
            </div>
          ) : null}
        </Notice>
      )}

      {(leida || sel.leyendo || sel.error) && (
        <div style={{ marginTop: 8, padding: 6, border: "1px dashed var(--tc-gray-300)", borderRadius: 4, background: "#fff", fontSize: 12 }}>
          {sel.leyendo && !leida && <span>Leyendo la selección del 3D…</span>}
          {sel.error && <span style={{ color: "#b3261e" }}>No se pudo leer la selección: {sel.error}</span>}
          {leida && (
            <>
              <b>Selección en el 3D:</b> {plural(leida.elementos.length + leida.sinGuid, "elemento", "elementos")}
              {[
                enEste.length ? `${enEste.length} en este punto` : "",
                enOtros.length ? `${enOtros.length} en ${lista3(otrosPuntos.map(([, c]) => c))}` : "",
                libres.length ? `${libres.length} sin punto` : "",
                noFisicos ? `${noFisicos} no ${noFisicos === 1 ? "es elemento" : "son elementos"} (piso, espacio, vano…)` : "",
                leida.sinGuid ? `${leida.sinGuid} sin IFCGUID` : "",
              ]
                .filter(Boolean)
                .map((t) => ` · ${t}`)
                .join("")}
              {leida.omitidos > 0 && <div style={{ color: "#8a6d00" }}>Se leyeron los primeros {MAX_SELECCION.toLocaleString("es-CO")}; el resto se dejó fuera.</div>}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                {editable && libres.length + enOtros.length > 0 && (
                  <button style={{ ...boton, borderColor: VERDE, color: VERDE }} onClick={() => agregarSeleccion([...libres, ...enOtros])} disabled={ocupado}>
                    Agregar al punto ({(libres.length + enOtros.length).toLocaleString("es-CO")})
                  </button>
                )}
                {editable && enEste.length > 0 && (
                  <button style={{ ...boton, color: "#b3261e" }} onClick={() => quitar(enEste)} disabled={ocupado}>
                    Quitar del punto ({enEste.length.toLocaleString("es-CO")})
                  </button>
                )}
                {otrosPuntos.slice(0, 3).map(([id, codigo]) => (
                  <button key={id} style={boton} onClick={() => alAbrirPunto(id)} title="Abrir el punto que tiene esos elementos">
                    Abrir {codigoCorto(codigo)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {!leida && !sel.leyendo && (
        <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>
          {(datos?.elementos.length ?? 0) > 0 && alSeleccionarEnModelo ? "Un clic sobre un elemento de este punto en el modelo 3D lo resalta en la foto y en las listas. " : ""}
          {editable ? "Para corregir a mano, seleccione elementos en el modelo (clic, o Ctrl + clic para varios) y use «Agregar al punto» o «Quitar del punto»." : ""}
        </p>
      )}

      {verLista && datos && datos.elementos.length > 0 && (
        <div ref={listaRef} style={{ marginTop: 8, maxHeight: listaAbierta ? 460 : 320, overflowY: "auto", background: "#fff", border: "1px solid var(--tc-gray-200)", borderRadius: 4 }}>
          {[...grupos.entries()].map(([g, l]) => (
            <div key={g}>
              <div style={{ fontSize: 11.5, fontWeight: 600, padding: "4px 6px", background: "var(--tc-gray-100)", color: "var(--tc-gray-700)" }}>
                {g === "Muro" ? "Muros y particiones" : g} ({l.length})
              </div>
              {l.map((e) => (
                <div key={e.id} data-clave={claveRef(e)}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "4px 6px",
                    borderBottom: "1px solid var(--tc-gray-100)",
                    fontSize: 12,
                    ...(activo === claveRef(e) && colorActivo ? { background: `${colorActivo}14`, boxShadow: `inset 3px 0 0 ${colorActivo}` } : {}),
                  }}
                >
                  <MiniFamilia familia={familiaDe(e.clase, e.nombre)} />
                  <button
                    onClick={() => (alElegir ? alElegir(e) : elegirEnModelo(e))}
                    aria-pressed={alElegir ? activo === claveRef(e) : undefined}
                    title={alElegir ? `Resaltarlo en el modelo 3D y en la foto · IFCGUID ${e.guid}` : `Seleccionarlo en el modelo · IFCGUID ${e.guid}`}
                    style={{ flex: 1, minWidth: 0, textAlign: "left", border: "none", background: "transparent", padding: 0, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}
                  >
                    <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <b style={{ color: "var(--tc-gray-500)", marginRight: 4 }}>{numeroDe.get(e.id)}.</b>
                      {e.nombre || nombreClase(e.clase)}
                    </span>
                    <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--tc-gray-500)", fontSize: 11 }}>
                      {tipoElemento(e)}
                      {e.distanciaM !== null ? ` · a ${e.distanciaM.toLocaleString("es-CO", { maximumFractionDigits: 1 })} m del trípode` : ""}
                    </span>
                  </button>
                  {estados.get(claveRef(e)) && (
                    <button
                      onClick={() => {
                        setEditarAlAbrir(puedeCambiarEstado);
                        setHistorialDe(e.id);
                      }}
                      title={puedeCambiarEstado ? "Cambiar el estado y el % ejecutado (queda en el historial, con la última foto validada del punto)" : "Ver el historial de este elemento"}
                      style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", lineHeight: 1 }}
                    >
                      <ChipEstado estado={estados.get(claveRef(e))!.estado} porcentaje={estados.get(claveRef(e))!.porcentaje} pequeno />
                    </button>
                  )}
                  <span
                    title={e.fuente === "auto" ? "Asociado automáticamente" : `Agregado a mano por ${e.creadoPorNombre || e.creadoPor}`}
                    style={{ fontSize: 10, padding: "0 4px", borderRadius: 3, background: e.fuente === "auto" ? "#e8f5e9" : "#e3f2fd", color: e.fuente === "auto" ? VERDE : "#1565C0" }}
                  >
                    {e.fuente === "auto" ? "auto" : "manual"}
                  </span>
                  <button
                    onClick={() => {
                      setEditarAlAbrir(false);
                      setHistorialDe((h) => (h === e.id ? null : e.id));
                    }}
                    title={puedeEditar ? "Historial: lo que vio la IA en cada fecha y lo que se validó; allí se cambia el estado y el %" : "Historial: lo que vio la IA en cada fecha y lo que se validó"}
                    aria-pressed={historialDe === e.id}
                    style={{ border: "none", background: historialDe === e.id ? "#f3e5f5" : "transparent", cursor: "pointer", padding: "0 3px", fontSize: 12, borderRadius: 3 }}
                  >
                    🕘
                  </button>
                  {editable && (
                    <button onClick={() => quitar([e])} disabled={ocupado} title="Quitar de este punto" style={{ border: "none", background: "transparent", color: "#b3261e", cursor: "pointer", padding: "0 2px", fontSize: 14 }}>
                      ×
                    </button>
                  )}
                </div>
                {historialDe === e.id && (
                  <HistorialElemento
                    key={`${e.id}-${editarAlAbrir}`}
                    api={api}
                    elemento={e}
                    editarAlAbrir={editarAlAbrir}
                    puntoId={punto.id}
                    puedeEditar={puedeCambiarEstado}
                    alCambiar={() => {
                      setLeidos((n) => n + 1);
                      alCambiarEstados?.();
                    }}
                  />
                )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The element's type under its name: the class in construction words, or its family when the name tells more (a drywall partition is an IFCWALL). */
function tipoElemento(e: ElementoPunto): string {
  const f = familiaDe(e.clase, e.nombre);
  return f === "particion" ? "Partición liviana" : f === "fachada" ? "Fachada de vidrio" : nombreClase(e.clase);
}

/**
 * With no point open: which point has the elements selected in the 3D viewer, with a button to
 * open it.
 */
export function SeleccionEnPuntos({ viewer, api, seleccion, alAbrirPunto }: { viewer: WorkspaceAPI.ViewerAPI; api: I360Api; seleccion: SeleccionVisor; alAbrirPunto: (puntoId: string) => void }) {
  const { leida, leyendo, error } = useSeleccionLeida(viewer, api, seleccion, 0);
  if (!leida && !leyendo && !error) return null;
  const ubicados = leida ? leida.elementos.map((e) => ({ e, u: leida.ubicados.get(claveRef(e)) })) : [];
  const conPunto = ubicados.filter((x) => x.u);
  const sinPunto = ubicados.length - conPunto.length;
  return (
    <div style={{ marginTop: 8, padding: 8, border: "1px solid #c8e6c9", borderRadius: 6, background: "#f6fbf6", fontSize: 12 }}>
      <b>Selección en el 3D</b>
      {leyendo && !leida && <div>Buscando en qué punto está…</div>}
      {error && <div style={{ color: "#b3261e" }}>{error}</div>}
      {leida && (
        <>
          {conPunto.slice(0, 6).map(({ e, u }) => (
            <div key={claveRef(e)} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={`IFCGUID ${e.guid}`}>
                {e.nombre || nombreClase(e.clase)}
              </span>
              <button style={boton} onClick={() => alAbrirPunto(u!.puntoId)} title="Abrir el punto que ve este elemento">
                Lo ve {codigoCorto(u!.codigo)} →
              </button>
            </div>
          ))}
          {conPunto.length > 6 && <div style={{ marginTop: 4 }}>…y {conPunto.length - 6} más en puntos.</div>}
          {sinPunto > 0 && <div style={{ marginTop: 4, color: "var(--tc-gray-600)" }}>{plural(sinPunto, "elemento no está", "elementos no están")} en ningún punto.</div>}
          {leida.sinGuid > 0 && <div style={{ marginTop: 4, color: "var(--tc-gray-600)" }}>{plural(leida.sinGuid, "elemento no tiene", "elementos no tienen")} IFCGUID.</div>}
        </>
      )}
    </div>
  );
}
