"use client";

// The Inspección 360° panel of the 3D viewer: the capture points as icons at the tripod's position,
// a click on an icon (or on the list) opens the point with its photos by date, and editors create
// points by clicking the floor where the tripod goes. A person links the model elements to a point
// by hand (owner's decision of 01-12-2026); with no point open, selecting an element in the model says which point has it.
// «Colores por estado» paints the elements by the state a person validated (AI analysis, Fase B).
// «Colores por punto» paints each point's elements in a colour of its own (and rings its icon
// with it). This panel is the only one that paints the model: that, and the green of one point
// asked by its sheet, go through one queue so they never undo each other.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import { camaraTrimble, esCaraDePiso } from "../../lib/inspeccion-360/camara";
import { type I360Api, i360Api } from "../../lib/inspeccion-360/client";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { coloresDePuntos } from "../../lib/inspeccion-360/elementos";
import { COLOR_ESTADO, type Estado, ESTADOS, NOMBRE_ESTADO } from "../../lib/inspeccion-360/estados";
import { ALTURA_INICIAL_M, type EstadoResponse, type PuntoVista, type RefElemento, type Vec3 } from "../../lib/inspeccion-360/types";
import { etiquetaTripode, lenteDelTripode } from "../../lib/inspeccion-360/tripode";
import { borrarTripode, dibujarTripode } from "./tripodeVisor";
import { selector } from "../../lib/presupuesto/viewerMap";
import { modelosDelPiso, porUnidadYEspacio } from "../../lib/inspeccion-360/pisos";
import { leerToque } from "../../lib/ra/anclaje";
import type { ShellContext } from "../trimble/ExtensionShell";
import { baseInput, C, linkButton, message, Notice } from "../presupuesto/ui";
import ConfigInspeccion, { type PestanaConfig } from "./ConfigInspeccion";
import ListaAcciones, { hoyBogota } from "./ListaAcciones";
import { type FiltroAcciones, resumenAcciones } from "../../lib/inspeccion-360/acciones";
import { franjaDelPiso, limitesDe, pisosDelProyecto, pisosPendientes, puntosDelPiso } from "../../lib/inspeccion-360/mapa";
import { etiquetaUnidad, gruposDeUnidad, NOMBRE_TIPO_UNIDAD, nombreDePiso, nombreTorre, type TipoUnidad } from "../../lib/inspeccion-360/unidades";
import type { UnidadesYTorres } from "../../lib/inspeccion-360/service";
import type { PlanoVista } from "../../lib/inspeccion-360/types";
import { codigoCorto, SeleccionEnPuntos, VERDE } from "./ElementosPunto";
import { iconoConAnillo, iconoPin } from "./iconoColor";
import { posicionDeAccion } from "../../lib/inspeccion-360/acciones3d";
import { compararPisos } from "../../lib/inspeccion-360/pisos";
import type { AccionDeLista, ReferenciaPisoVista } from "../../lib/inspeccion-360/service";
import { COLOR_PRIORIDAD } from "../../lib/inspeccion-360/acciones";
import { puntoDeVista } from "../../lib/inspeccion-360/vistas";
import { cargarModelos, LectorModelo, resaltarElementos, type SeleccionVisor, ubicarElementos } from "./modeloVisor";
import FichaPunto, { type Entrada } from "./FichaPunto";
import { ICONOS } from "./iconos";
import NuevoPunto, { type Continuacion, type Toque } from "./NuevoPunto";
import SeguimientoObra, { pesoGuardado } from "./SeguimientoObra";
import { PINTURA_SEMAFORO, type Semaforo, SEMAFORO, SEMAFOROS } from "../../lib/inspeccion-360/seguimiento";

type Modo = "lista" | "tomando" | "nuevo" | "config" | "seguimiento" | "acciones";
/** The four squares of the «Colores por punto» button. */
const PALETA_BOTON = ["#1F77B4", "#FF7F0E", "#2CA02C", "#D62728"];

function seleccionDe(datos: unknown): SeleccionVisor {
  if (Array.isArray(datos)) return datos as SeleccionVisor;
  const dentro = (datos as { data?: unknown } | null)?.data;
  return Array.isArray(dentro) ? (dentro as SeleccionVisor) : [];
}
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
/** The icon of a constructive unit by its type. */
const ICONO_UNIDAD: Record<TipoUnidad, string> = { fase: "◆", etapa: "🏗", tramo: "🛣", sector: "▦", otro: "◇" };

export default function PanelInspeccion({
  viewer,
  markup,
  subscribe,
  projectId,
  projectName,
  tokenSource,
  apiPrueba,
}: ShellContext & { viewer: WorkspaceAPI.ViewerAPI; /** Only for local previews with a fake API. */ apiPrueba?: I360Api }) {
  const api = useMemo(() => apiPrueba ?? i360Api(projectId, tokenSource), [apiPrueba, projectId, tokenSource]);
  const [estado, setEstado] = useState<EstadoResponse | null>(null);
  const [puntos, setPuntos] = useState<PuntoVista[] | null>(null);
  const [cargados, setCargados] = useState<{ id: string; versionId: string | null }[]>([]);
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>("lista");
  const [toque, setToque] = useState<Toque | null>(null);
  /** Where the provisional tripod's lens goes as an icon when the viewer refuses markups (fallback). */
  const [tripodeIcono, setTripodeIcono] = useState<Vec3 | null>(null);
  /** The provisional tripod's height and label, as the new point's form has them. */
  const [tripode, setTripode] = useState<{ alturaM: number; codigoCorto: string | null }>({ alturaM: ALTURA_INICIAL_M, codigoCorto: null });
  /** The element under the click (IFC GUID), shown in the new point's form. */
  const [elementoTocado, setElementoTocado] = useState<string | null>(null);
  /** After «Guardar y otro»: what the next point keeps (floor, unit, height, zone) and the saved message. */
  const [continuar, setContinuar] = useState<Continuacion | null>(null);
  const [verInactivos, setVerInactivos] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  // The floors' plans (initial configuration): for the notice of what is still to configure.
  const [planos, setPlanos] = useState<PlanoVista[] | null>(null);
  // A floor isolated in the 3D viewer (only its elements, inside a section box).
  const [aislado, setAislado] = useState<{ torre: string; piso: string; elementos: number } | null>(null);
  /** The floor of a row's «+ Punto»: the new point's form comes with it chosen. */
  const [pisoNuevo, setPisoNuevo] = useState<{ torre: string; piso: string } | null>(null);
  // The constructive units and towers (bloque 12; null while it is not run: one group per tower code).
  const [unidades, setUnidades] = useState<UnidadesYTorres | null>(null);
  const [filtroUnidad, setFiltroUnidad] = useState("todas");
  const [gruposPlegados, setGruposPlegados] = useState<Set<string>>(() => new Set());
  const [referencias, setReferencias] = useState<ReferenciaPisoVista[]>([]);
  // The floors open in the main list ("torre|piso"); the rest show only their header.
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const [aislando, setAislando] = useState("");
  const [pestanaConfig, setPestanaConfig] = useState<PestanaConfig>("proyecto");
  // The project's actions (Fase 2): how many are open and overdue, and the list's starting filter.
  const [resumenAcc, setResumenAcc] = useState<{ abiertas: number; vencidas: number } | null>(null);
  const [filtroAcciones, setFiltroAcciones] = useState<Partial<FiltroAcciones> | undefined>(undefined);
  // Set when the point was reached walking from another one in the photos.
  const [entrada, setEntrada] = useState<(Entrada & { puntoId: string }) | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionVisor>([]);
  // What was read from the loaded models, kept while the panel is open (one read per model version).
  const [lector] = useState(() => new LectorModelo());
  // One colour per active point, in the order of the list (stable while the points do not change).
  const activosClave = (puntos ?? []).filter((p) => p.estado === "activo").map((p) => p.id).join(",");
  const coloresPunto = useMemo(() => coloresDePuntos(activosClave ? activosClave.split(",") : []), [activosClave]);
  // Waiting for a click in the model to calibrate a point's rumbo.
  const calibrando = useRef<((lugar: { x: number; y: number; z: number } | null) => void) | null>(null);
  const iconos = useRef(new Map<number, string>());
  // The actions of the open list pinned in the 3D model (by priority colour), and their icons.
  const [accionesEnModelo, setAccionesEnModelo] = useState<{ accion: AccionDeLista; posicion: Vec3 }[]>([]);
  const iconosAccion = useRef(new Map<number, AccionDeLista>());
  const generacionAcciones = useRef(0);
  // «Colores por punto», and the green of one point asked by its sheet.
  const [modoColores, setModoColores] = useState<"puntos" | "estados" | "semaforo" | null>(null);
  // «Colores por semáforo»: the weight of «En ejecución» (shared with the cuadro), each point's ring
  // (its latest photo's traffic light) and how many elements are in each light.
  const [peso, setPeso] = useState(pesoGuardado);
  const [anillos, setAnillos] = useState<Map<string, string>>(new Map());
  const [conteoSemaforo, setConteoSemaforo] = useState<Map<Semaforo, number>>(new Map());
  const colores = modoColores === "puntos";
  const [conteoEstados, setConteoEstados] = useState<Map<Estado, number>>(new Map());
  // Changes each time a person validates states (the sheet's list and the colours read them again).
  const [versionEstados, setVersionEstados] = useState(0);
  const [verdeDe, setVerdeDe] = useState<{ puntoId: string; elementos: RefElemento[] } | null>(null);
  const [porPunto, setPorPunto] = useState<Map<string, RefElemento[]>>(new Map());
  const [versionColores, setVersionColores] = useState(0);
  const [pintando, setPintando] = useState("");
  const [notaPintura, setNotaPintura] = useState("");
  const porPuntoRef = useRef(new Map<string, RefElemento[]>());
  const pintados = useRef<WorkspaceAPI.ObjectSelector[]>([]);
  // The colour the painter left on each object ("modelo:runtimeId"), to put it back under a highlight.
  const basePintada = useRef(new Map<string, string>());
  // The element chosen in the point's sheet (two-way selection, fase 1), painted over the other colours.
  const [resaltado, setResaltado] = useState<{ elemento: RefElemento; color: string } | null>(null);
  const resaltadoRef = useRef(resaltado);
  resaltadoRef.current = resaltado;
  const resaltadoPintado = useRef<{ selector: WorkspaceAPI.ObjectSelector; color: string } | null>(null);
  const cola = useRef<Promise<void>>(Promise.resolve());
  const generacion = useRef(0);
  const modoRef = useRef<Modo>("lista");
  modoRef.current = modo;

  const recargar = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([api.estado(), api.puntos()]);
      setEstado(e);
      setPuntos(p);
      // Without block 6 of the SQL there is no list: no notice either.
      api.planos().then(setPlanos, () => setPlanos(null));
      // Without block 10 there are no reference elements: floors are found by their points.
      api.referenciasPisos().then(setReferencias, () => setReferencias([]));
      // Without block 12 there are no units: the floors are grouped by tower code.
      api.unidades().then(setUnidades, () => setUnidades(null));
      // Without block 7 there are no actions: no counts either.
      api.accionesProyecto().then((l) => setResumenAcc(resumenAcciones(l, hoyBogota())), () => setResumenAcc(null));
    } catch (err) {
      setError(message(err));
    }
  }, [api]);

  const leerModelos = useCallback(async () => {
    const modelos = (await viewer.getModels("loaded").catch(() => [])) as { id: string; versionId?: string }[];
    setCargados(modelos.map((m) => ({ id: m.id, versionId: m.versionId ?? null })));
  }, [viewer]);

  useEffect(() => {
    recargar();
    leerModelos();
    viewer.getSelection().then((s) => setSeleccion(seleccionDe(s)), () => setSeleccion([]));
  }, [recargar, leerModelos, viewer]);

  // «Resaltar en el modelo 3D» asked from the curva S on the project's page: taken once when the panel
  // opens (not cancelled on cleanup, so a second run of the effect does not lose it).
  const vistaTomada = useRef(false);
  const [notaVista, setNotaVista] = useState<{ kind: "info" | "warning"; text: string } | null>(null);
  // «Abrir punto en visor 360°» from Programación: the view names a point, opened when the points load.
  const [puntoPedido, setPuntoPedido] = useState<string | null>(null);
  useEffect(() => {
    if (vistaTomada.current) return;
    vistaTomada.current = true;
    (async () => {
      const vista = await api.tomarVista().catch(() => null);
      if (!vista?.elementos.length) return;
      const codigo = puntoDeVista(vista.titulo);
      if (codigo) setPuntoPedido(codigo);
      const titulo = vista.titulo ? `«${vista.titulo}»` : "lo pedido desde la curva S";
      setNotaVista({ kind: "info", text: `Preparando ${titulo}…` });
      try {
        const r = await resaltarElementos(viewer, lector, vista.elementos, (t) => setNotaVista({ kind: "info", text: t }));
        const otros = [r.faltan ? `${r.faltan.toLocaleString("es-CO")} no están en los modelos cargados` : "", r.sinCargar ? `${r.sinCargar.toLocaleString("es-CO")} son de modelos que no se pudieron cargar` : ""].filter(Boolean).join(" y ");
        setNotaVista(
          r.encontrados
            ? { kind: otros ? "warning" : "info", text: `${titulo}: ${r.encontrados.toLocaleString("es-CO")} ${r.encontrados === 1 ? "elemento seleccionado" : "elementos seleccionados"} en el modelo.${otros ? ` ${otros[0].toUpperCase()}${otros.slice(1)}.` : ""}` }
            : { kind: "warning", text: `No se encontraron en el modelo los elementos de ${titulo}: abra el modelo al que pertenecen y vuelva a pedirlo desde la curva S.` },
        );
      } catch (err) {
        setNotaVista({ kind: "warning", text: `No se pudo resaltar ${titulo}: ${message(err)}` });
      }
    })();
  }, [api, viewer, lector]);

  useEffect(() => {
    if (!puntoPedido || !puntos) return;
    setPuntoPedido(null);
    const p = puntos.find((x) => x.codigo === puntoPedido);
    if (!p) {
      setNotaVista({ kind: "warning", text: `El punto ${puntoPedido} no está entre los puntos activos de este proyecto.` });
      return;
    }
    elegir(p.id);
    void irAlPunto(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puntoPedido, puntos]);

  // The icons: one per active point whose model is loaded, at the tripod's position.
  useEffect(() => {
    if (!puntos) return;
    let cancelado = false;
    (async () => {
      const actuales = await viewer.getIcon().catch(() => [] as WorkspaceAPI.PointIcon[]);
      // removeIcon() without arguments fails in the viewer (Fase 0): pass the list back.
      if (actuales.length) await viewer.removeIcon(actuales).catch(() => {});
      if (cancelado) return;
      const modelos = new Set(cargados.map((m) => m.id));
      const mapa = new Map<number, string>();
      const lista: WorkspaceAPI.PointIcon[] = [];
      for (const p of puntos) {
        if (p.estado !== "activo" || !modelos.has(p.modelId)) continue;
        const id = lista.length + 1;
        mapa.set(id, p.id);
        const elegido = p.id === elegidoId;
        const base = elegido ? ICONOS.elegido : p.capturas ? ICONOS.normal : ICONOS.sinFotos;
        // With «Colores por punto», the icon is ringed with the colour of its elements.
        const color = colores ? coloresPunto.get(p.id) : modoColores === "semaforo" ? anillos.get(p.id) : undefined;
        lista.push({ id, iconPath: color ? await iconoConAnillo(base, color) : base, position: { x: p.x, y: p.y, z: p.z }, size: elegido ? 42 : 30 });
      }
      // The actions of the open list, as pins of their colour where they are in the model.
      const deAcciones = new Map<number, AccionDeLista>();
      for (const { accion, posicion } of accionesEnModelo) {
        const id = lista.length + 1;
        const color = accion.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[accion.prioridad];
        const icono = await iconoPin(color);
        if (!icono) continue;
        deAcciones.set(id, accion);
        lista.push({ id, iconPath: icono, position: { x: posicion[0], y: posicion[1], z: posicion[2] }, size: 34 });
      }
      // The provisional tripod, as an icon at its lens, when the viewer does not draw markups.
      if (tripodeIcono) lista.push({ id: lista.length + 1, iconPath: ICONOS.elegido, position: { x: tripodeIcono[0], y: tripodeIcono[1], z: tripodeIcono[2] }, size: 36 });
      if (cancelado) return;
      iconos.current = mapa;
      iconosAccion.current = deAcciones;
      if (lista.length) await viewer.addIcon(lista).catch((err) => setAviso(`El visor no mostró los íconos: ${message(err)}`));
    })();
    return () => {
      cancelado = true;
    };
  }, [viewer, puntos, cargados, elegidoId, colores, coloresPunto, modoColores, anillos, accionesEnModelo, tripodeIcono]);

  // The provisional tripod of the new point: drawn where the floor was touched, removed when the form closes
  // (cancel, save or leaving the panel). Without markups in the viewer, an icon at the lens stands in.
  useEffect(() => {
    if (!toque || modo !== "nuevo") return;
    const { alturaM, codigoCorto } = tripode;
    let vivo = true;
    let ids: number[] = [];
    // A short wait, so typing a height redraws the tripod once and not on every key.
    const espera = setTimeout(async () => {
      try {
        if (!markup) throw new Error("el visor no entregó la herramienta de marcas");
        const creados = await dibujarTripode(markup, toque.piso3d, alturaM, etiquetaTripode(codigoCorto, alturaM));
        if (!vivo) return void borrarTripode(markup, creados);
        ids = creados;
      } catch (err) {
        if (!vivo) return;
        setTripodeIcono(lenteDelTripode(toque.piso3d, alturaM));
        setAviso(`El visor no dibujó el trípode provisional (${message(err)}); queda un ícono a la altura del lente.`);
      }
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(espera);
      if (markup) void borrarTripode(markup, ids);
      setTripodeIcono(null);
    };
  }, [toque, markup, tripode, modo]);

  // Leaving the new point's form any other way (a point icon, another tab) turns the click in the model off.
  const modoAntes = useRef<Modo>("lista");
  useEffect(() => {
    const antes = modoAntes.current;
    modoAntes.current = modo;
    if ((antes === "nuevo" || antes === "tomando") && modo !== "nuevo" && modo !== "tomando") viewer.activateTool("reset").catch(() => {});
  }, [modo, viewer]);

  // Esc closes the new point's form and removes the provisional tripod.
  useEffect(() => {
    if (modo !== "nuevo" && modo !== "tomando") return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelarPunto();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [modo]);

  // The element under the click, read once per click (only for showing it; nothing is written to the model).
  useEffect(() => {
    setElementoTocado(null);
    if (!toque?.runtimeId) return;
    let vivo = true;
    viewer
      .convertToObjectIds(toque.modelId, [toque.runtimeId])
      .then((ids) => vivo && setElementoTocado(ids?.[0] ? `IFC ${ids[0]}` : null))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [toque, viewer]);

  const cambiarTripode = useCallback((t: { alturaM: number; codigoCorto: string | null }) => {
    setTripode((antes) => (antes.alturaM === t.alturaM && antes.codigoCorto === t.codigoCorto ? antes : t));
  }, []);

  /** Where the list's actions are in the model: a ray from each tripod toward its pin (boxes read once). */
  async function ponerAccionesEnModelo(lista: AccionDeLista[]) {
    const gen = ++generacionAcciones.current;
    const modelosCargados = new Set(cargados.map((m) => m.id));
    const porPunto = new Map((puntos ?? []).map((p) => [p.id, p]));
    const cajas = new Map<string, Awaited<ReturnType<typeof lector.cajasCerca>>>();
    const salida: { accion: AccionDeLista; posicion: Vec3 }[] = [];
    for (const a of lista) {
      const p = porPunto.get(a.puntoId);
      if (!p || p.estado !== "activo" || !modelosCargados.has(p.modelId)) continue;
      const tripode: Vec3 = [p.x, p.y, p.z];
      const enMapa = a.plantaX !== null && a.plantaY !== null;
      if (!enMapa && !cajas.has(p.id)) cajas.set(p.id, p.rumboGrados === null ? [] : await lector.cajasCerca(viewer, tripode, 16, () => {}).catch(() => []));
      if (gen !== generacionAcciones.current) return;
      // The same area as the point's floor map: the pin never leaves it.
      const rango = limitesDe(puntosDelPiso(p, puntos ?? []));
      salida.push({ accion: a, posicion: posicionDeAccion(tripode, p.rumboGrados, a, cajas.get(p.id) ?? [], rango) });
    }
    if (gen === generacionAcciones.current) setAccionesEnModelo(salida);
  }

  /** Opens an action on its photo, looking at the pin, with its form open. */
  function abrirAccion(a: AccionDeLista) {
    setModo("lista");
    setVerdeDe(null);
    setEntrada({ fecha: a.tomadaEn ?? new Date().toISOString(), vista: { yaw: a.yaw, pitch: Math.max(Math.min(a.pitch, 1.2), -1.2), zoom: 30 }, accionId: a.id, puntoId: a.puntoId });
    setElegidoId(a.puntoId);
  }

  // Leaving the list of actions takes their pins out of the model.
  useEffect(() => {
    if (modo === "acciones") return;
    generacionAcciones.current++;
    setAccionesEnModelo((l) => (l.length ? [] : l));
  }, [modo]);

  // The one painter of the model. Each change queues a job: it puts back the colours it painted
  // before and paints what is asked now (every point in its colour, or one point in green). A job
  // that a newer one overtook stops without painting.
  const verde = !modoColores && verdeDe && verdeDe.puntoId === elegidoId && modo === "lista" ? verdeDe : null;
  useEffect(() => {
    const gen = ++generacion.current;
    const vigente = () => gen === generacion.current;
    cola.current = cola.current
      .then(async () => {
        if (!vigente()) return;
        const antes = pintados.current;
        pintados.current = [];
        basePintada.current.clear();
        for (const s of antes) await viewer.setObjectState(s, { color: "reset" }).catch(() => {});
        setNotaPintura("");
        const pintarBase = async (s: WorkspaceAPI.ObjectSelector, color: string) => {
          pintados.current.push(s);
          for (const g of s.modelObjectIds ?? []) for (const id of g.objectRuntimeIds ?? []) basePintada.current.set(`${g.modelId}:${id}`, color);
          await viewer.setObjectState(s, { color });
        };
        if (colores) {
          setPintando("Buscando los elementos de cada punto…");
          const todos = await api.elementosDelProyecto();
          if (!vigente()) return;
          const grupos = new Map<string, RefElemento[]>();
          for (const e of todos) grupos.set(e.puntoId, [...(grupos.get(e.puntoId) ?? []), { modelId: e.modelId, guid: e.guid }]);
          porPuntoRef.current = grupos;
          setPorPunto(grupos);
          setPintando("Buscando los elementos en el modelo…");
          const u = await lector.mapa.ubicar(viewer, todos.map((e) => ({ ifcGuid: e.guid, modelId: e.modelId })), (t) => vigente() && setPintando(t));
          if (!vigente()) return;
          setPintando("Pintando…");
          for (const [puntoId, refs] of grupos) {
            const color = coloresPunto.get(puntoId);
            if (!color) continue;
            const ids = new Map<string, number[]>();
            for (const r of refs) {
              const x = u.ubicacion.get(r.guid);
              if (x) ids.set(x.viewerModelId, [...(ids.get(x.viewerModelId) ?? []), x.runtimeId]);
            }
            if (!ids.size) continue;
            await pintarBase(selector(ids), color);
            if (!vigente()) return;
          }
          const faltan = u.noEncontrados + u.sinModelo;
          if (faltan) setNotaPintura(`${faltan.toLocaleString("es-CO")} ${faltan === 1 ? "elemento asociado no está" : "elementos asociados no están"} en los modelos cargados (¿falta cargar un modelo?).`);
        } else if (modoColores === "estados") {
          setPintando("Buscando los estados validados…");
          const estados = await api.estados();
          if (!vigente()) return;
          const conteo = new Map<Estado, number>();
          for (const e of estados) conteo.set(e.estado, (conteo.get(e.estado) ?? 0) + 1);
          setConteoEstados(conteo);
          setPintando("Buscando los elementos en el modelo…");
          const u = await lector.mapa.ubicar(viewer, estados.map((e) => ({ ifcGuid: e.guid, modelId: e.modelId })), (t) => vigente() && setPintando(t));
          if (!vigente()) return;
          setPintando("Pintando…");
          for (const estado of ESTADOS) {
            const ids = new Map<string, number[]>();
            for (const e of estados) {
              const x = e.estado === estado ? u.ubicacion.get(e.guid) : undefined;
              if (x) ids.set(x.viewerModelId, [...(ids.get(x.viewerModelId) ?? []), x.runtimeId]);
            }
            if (!ids.size) continue;
            await pintarBase(selector(ids), COLOR_ESTADO[estado]);
            if (!vigente()) return;
          }
          const faltan = u.noEncontrados + u.sinModelo;
          if (faltan) setNotaPintura(`${faltan.toLocaleString("es-CO")} ${faltan === 1 ? "elemento con estado no está" : "elementos con estado no están"} en los modelos cargados (¿falta cargar un modelo?).`);
        } else if (modoColores === "semaforo") {
          setPintando("Calculando el semáforo de cada punto…");
          const r = await api.seguimientoCon(peso, "modelo");
          if (!vigente()) return;
          // Rows come newest first: the first one of each point is its latest photo.
          const aros = new Map<string, string>();
          for (const fila of r.filas) if (!aros.has(fila.puntoId)) aros.set(fila.puntoId, PINTURA_SEMAFORO[fila.semaforo] ?? "#B0BEC5");
          setAnillos(aros);
          const elementos = r.modelo ?? [];
          const conteo = new Map<Semaforo, number>();
          for (const e of elementos) conteo.set(e.semaforo, (conteo.get(e.semaforo) ?? 0) + 1);
          setConteoSemaforo(conteo);
          if (r.aviso) setNotaPintura(r.aviso);
          const pintables = elementos.filter((e) => PINTURA_SEMAFORO[e.semaforo]);
          setPintando("Buscando los elementos en el modelo…");
          const u = await lector.mapa.ubicar(viewer, pintables.map((e) => ({ ifcGuid: e.guid, modelId: e.modelId })), (t) => vigente() && setPintando(t));
          if (!vigente()) return;
          setPintando("Pintando…");
          for (const sem of SEMAFOROS) {
            const color = PINTURA_SEMAFORO[sem];
            if (!color) continue;
            const ids = new Map<string, number[]>();
            for (const e of pintables) {
              const x = e.semaforo === sem ? u.ubicacion.get(e.guid) : undefined;
              if (x) ids.set(x.viewerModelId, [...(ids.get(x.viewerModelId) ?? []), x.runtimeId]);
            }
            if (!ids.size) continue;
            await pintarBase(selector(ids), color);
            if (!vigente()) return;
          }
          const faltan = u.noEncontrados + u.sinModelo;
          if (faltan && !r.aviso) setNotaPintura(`${faltan.toLocaleString("es-CO")} ${faltan === 1 ? "elemento no está" : "elementos no están"} en los modelos cargados (¿falta cargar un modelo?).`);
        } else if (verde?.elementos.length) {
          const u = await ubicarElementos(viewer, lector, verde.elementos, (t) => vigente() && setPintando(t));
          if (!vigente()) return;
          await pintarBase(u.selector, VERDE);
          if (u.faltan) setNotaPintura(`${u.faltan.toLocaleString("es-CO")} ${u.faltan === 1 ? "elemento del punto no está" : "elementos del punto no están"} en los modelos cargados (¿falta cargar un modelo?).`);
        }
        // The highlighted element stays on top of what was just painted.
        const r = resaltadoPintado.current;
        if (r && vigente()) await viewer.setObjectState(r.selector, { color: r.color }).catch(() => {});
      })
      .catch((err) => {
        if (vigente()) setAviso(`No se pudieron pintar los elementos: ${message(err)}`);
      })
      .finally(() => {
        if (vigente()) setPintando("");
      });
    // coloresPunto changes only when the list of active points does.
  }, [viewer, api, lector, modoColores, verde, versionColores, coloresPunto, modoColores === "semaforo" ? peso : 0]);

  // The element highlighted from the point's sheet: the one before gets back the colour the painter
  // left under it (or the model's own) and the new one is painted on top, in the same queue.
  useEffect(() => {
    const r = resaltado;
    cola.current = cola.current
      .then(async () => {
        const previo = resaltadoPintado.current;
        resaltadoPintado.current = null;
        const vigente = () => r !== null && resaltadoRef.current === r;
        const u = vigente() ? await ubicarElementos(viewer, lector, [r!.elemento]) : null;
        const nuevo = u?.encontrados && vigente() ? u.selector : null;
        if (previo) {
          // What stays highlighted is painted over at once (no flash through its base colour).
          const sigue = new Set((nuevo?.modelObjectIds ?? []).flatMap((g) => (g.objectRuntimeIds ?? []).map((id) => `${g.modelId}:${id}`)));
          const porColor = new Map<string, Map<string, number[]>>();
          for (const g of previo.selector.modelObjectIds ?? []) {
            for (const id of g.objectRuntimeIds ?? []) {
              if (sigue.has(`${g.modelId}:${id}`)) continue;
              const color = basePintada.current.get(`${g.modelId}:${id}`) ?? "reset";
              const ids = porColor.get(color) ?? new Map<string, number[]>();
              ids.set(g.modelId, [...(ids.get(g.modelId) ?? []), id]);
              porColor.set(color, ids);
            }
          }
          for (const [color, ids] of porColor) await viewer.setObjectState(selector(ids), { color }).catch(() => {});
        }
        if (!nuevo || !r) return;
        resaltadoPintado.current = { selector: nuevo, color: r.color };
        await viewer.setObjectState(nuevo, { color: r.color });
      })
      .catch(() => {});
  }, [viewer, lector, resaltado]);

  // Leaving the panel puts the model's colours back.
  useEffect(
    () => () => {
      generacion.current++;
      for (const s of pintados.current) viewer.setObjectState(s, { color: "reset" }).catch(() => {});
      pintados.current = [];
      if (resaltadoPintado.current) viewer.setObjectState(resaltadoPintado.current.selector, { color: "reset" }).catch(() => {});
      resaltadoPintado.current = null;
    },
    [viewer],
  );

  /** A point's elements changed (or were loaded) in its sheet: keep the painting in step. */
  function alCambiarElementos(puntoId: string, elementos: RefElemento[]) {
    const clave = (l: RefElemento[]) => l.map((r) => `${r.modelId}|${r.guid}`).sort().join(",");
    // Only a real change repaints (the same list again keeps the painting as it is).
    setVerdeDe((v) => (v && v.puntoId === puntoId && clave(v.elementos) !== clave(elementos) ? { puntoId, elementos } : v));
    if (colores && clave(porPuntoRef.current.get(puntoId) ?? []) !== clave(elementos)) setVersionColores((n) => n + 1);
  }

  // Leaving the panel takes the icons away.
  useEffect(
    () => () => {
      viewer.getIcon().then((l) => (l.length ? viewer.removeIcon(l) : undefined)).catch(() => {});
    },
    [viewer],
  );

  useEffect(
    () =>
      subscribe((evento, datos) => {
        if (evento === "viewer.onModelStateChanged") leerModelos();
        if (evento === "viewer.onSelectionChanged") setSeleccion(seleccionDe(datos));
        if (evento === "viewer.onIconPicked") {
          const lista = ((datos as { data?: unknown } | null)?.data ?? datos) as { providedId?: number; id?: number }[] | undefined;
          const primero = Array.isArray(lista) ? lista[0] : undefined;
          const accion = iconosAccion.current.get(primero?.providedId ?? primero?.id ?? -1);
          if (accion) {
            if (calibrando.current) cancelarClicModelo();
            abrirAccion(accion);
            return;
          }
          const puntoId = iconos.current.get(primero?.providedId ?? primero?.id ?? -1);
          if (puntoId) {
            if (calibrando.current) cancelarClicModelo();
            setEntrada(null);
            setElegidoId(puntoId);
            setModo("lista");
          }
        }
        if (evento === "viewer.onPicked" && calibrando.current) {
          const t = leerToque(datos);
          if (!t) return setError("Haga clic sobre un elemento del modelo (no en el vacío).");
          setError("");
          const responder = calibrando.current;
          calibrando.current = null;
          viewer.activateTool("reset").catch(() => {});
          responder({ x: t.posicion[0], y: t.posicion[1], z: t.posicion[2] });
          return;
        }
        // With the form open the click stays on: another click on a floor moves the provisional tripod and keeps
        // what was typed (height included); a click elsewhere leaves the tripod where it was.
        if (evento === "viewer.onPicked" && (modoRef.current === "tomando" || modoRef.current === "nuevo")) {
          const moviendo = modoRef.current === "nuevo";
          const quedaDonde = moviendo ? " El trípode se queda donde estaba." : "";
          const t = leerToque(datos);
          if (!t) return setError(`Haga clic sobre el piso del modelo (no en el vacío).${quedaDonde}`);
          if (!esCaraDePiso(t.normal)) return setError(`Ese clic no fue sobre un piso (la cara no mira hacia arriba). Haga clic en la losa o el piso donde va el trípode.${quedaDonde}`);
          setError("");
          if (!moviendo) setTripode({ alturaM: ALTURA_INICIAL_M, codigoCorto: null });
          setToque({ piso3d: t.posicion, modelId: t.modelId, versionId: cargados.find((m) => m.id === t.modelId)?.versionId ?? null, runtimeId: t.runtimeId });
          setModo("nuevo");
        }
      }),
    [subscribe, viewer, leerModelos, cargados],
  );

  /** Shows only that floor's elements in the 3D viewer, inside a section box. */
  async function aislarPiso(torre: string, piso: string) {
    const franja = franjaDelPiso(torre, piso, puntos ?? [], referencias);
    if (!franja) return setError(`${torre} · ${piso} no tiene puntos activos ni elemento de referencia: asócielo a un elemento del visor 3D con 📍 en ⚙ › «Planos de los pisos».`);
    setError("");
    setAislando(`Buscando los elementos de ${torre} · ${piso}…`);
    try {
      // The floor's models (its reference element's and its points') that the viewer has not loaded are loaded first.
      const delPiso = modelosDelPiso(torre, piso, puntos ?? [], referencias);
      if (delPiso.some((id) => !cargados.some((m) => m.id === id || m.versionId === id))) {
        setAislando(`Cargando el modelo de ${torre} · ${piso}…`);
        const versiones = new Map((puntos ?? []).filter((p) => p.versionId).map((p) => [p.modelId, p.versionId as string]));
        const fallidos = await cargarModelos(viewer, delPiso, versiones, setAislando);
        await leerModelos();
        if (fallidos.length === delPiso.length)
          throw new Error(`no se pudo cargar en el visor el modelo de ${torre} · ${piso} (archivo ${fallidos.join(", ")}). Ábralo desde «Modelos» del visor y vuelva a pulsar «Aislar piso»; si el archivo se borró o se movió a otro proyecto, asocie el piso a otro elemento con 📍.`);
        setAislando(`Buscando los elementos de ${torre} · ${piso}…`);
      }
      const n = await lector.aislarPiso(viewer, franja, setAislando);
      if (!n) {
        setAislado(null);
        setAviso(`No se encontraron elementos del modelo en ${torre} · ${piso} (¿falta cargar el modelo de ese piso?).`);
      } else setAislado({ torre, piso, elementos: n });
    } catch (err) {
      setError(`No se pudo aislar el piso: ${message(err)}`);
    } finally {
      setAislando("");
    }
  }

  async function mostrarTodo() {
    setAislando("Mostrando todo el modelo…");
    try {
      await lector.mostrarTodo(viewer);
      setAislado(null);
    } finally {
      setAislando("");
    }
  }

  async function empezarPunto() {
    setError("");
    setContinuar(null);
    setToque(null);
    setModo("tomando");
    try {
      await activarClicTripode();
    } catch (err) {
      setModo("lista");
      setError(`No se pudo activar el clic en el modelo: ${message(err)}`);
    }
  }

  /** Turns on the click in the model for the tripod (again, if the viewer turned it off after a click). */
  function activarClicTripode() {
    return viewer.activateTool("picking", { instruction: { title: "Nuevo punto 360", text: "Haga clic en el piso donde va el trípode; otro clic lo mueve." } });
  }

  function cancelarPunto() {
    viewer.activateTool("reset").catch(() => {});
    setError("");
    setContinuar(null);
    setToque(null);
    setModo("lista");
  }

  /** The point sheet waits for a click in the model (calibrating the rumbo): its position, or null if cancelled. */
  function pedirClicModelo(): Promise<{ x: number; y: number; z: number } | null> {
    calibrando.current?.(null);
    return new Promise((responder) => {
      calibrando.current = responder;
      viewer
        .activateTool("picking", { instruction: { title: "Calibrar rumbo", text: "Haga clic en el mismo elemento que marcó en la foto." } })
        .catch((err) => {
          calibrando.current = null;
          setError(`No se pudo activar el clic en el modelo: ${message(err)}`);
          responder(null);
        });
    });
  }

  function cancelarClicModelo() {
    const responder = calibrando.current;
    calibrando.current = null;
    viewer.activateTool("reset").catch(() => {});
    responder?.(null);
  }

  /** Opens a point chosen from the list or the model (not walking from another photo). */
  function elegir(id: string | null) {
    if (id && modoRef.current === "seguimiento") setModo("lista");
    setVerdeDe(null);
    if (calibrando.current) cancelarClicModelo();
    setEntrada(null);
    setElegidoId(id);
  }

  async function irAlPunto(p: PuntoVista) {
    try {
      await viewer.setCamera({ position: { x: p.x, y: p.y, z: p.z }, ...camaraTrimble(p.rumboGrados ?? 0) }, { animationTime: 600 });
    } catch (err) {
      setError(`No se pudo mover la cámara: ${message(err)}`);
    }
  }

  const elegido = puntos?.find((p) => p.id === elegidoId) ?? null;
  const sinElementos = colores ? (puntos ?? []).filter((p) => p.estado === "activo" && !(porPunto.get(p.id)?.length)).length : 0;
  const modelos = new Set(cargados.map((m) => m.id));
  const visibles = (puntos ?? [])
    .filter((p) => verInactivos || p.estado === "activo")
    .sort((a, b) => a.torre.localeCompare(b.torre, "es", { numeric: true }) || compararPisos(a.piso, b.piso) || a.unidad.localeCompare(b.unidad, "es", { numeric: true }) || a.numero - b.numero);
  // The main list by level: every configured floor (with points or a plan), its points inside.
  const niveles = (() => {
    const m = new Map<string, { torre: string; piso: string; plano: PlanoVista | null; puntos: PuntoVista[] }>();
    for (const f of pisosDelProyecto(puntos ?? [], planos ?? [])) m.set(`${f.torre}|${f.piso}`, { torre: f.torre, piso: f.piso, plano: f.plano, puntos: [] });
    // A floor with only its reference element is configured too.
    for (const r of referencias) if (!m.has(`${r.torre}|${r.piso}`)) m.set(`${r.torre}|${r.piso}`, { torre: r.torre, piso: r.piso, plano: null, puntos: [] });
    for (const p of visibles) {
      const k = `${p.torre}|${p.piso}`;
      if (!m.has(k)) m.set(k, { torre: p.torre, piso: p.piso, plano: null, puntos: [] });
      m.get(k)!.puntos.push(p);
    }
    return [...m.entries()].sort(([, a], [, b]) => a.torre.localeCompare(b.torre, "es", { numeric: true }) || compararPisos(a.piso, b.piso));
  })();
  const pisoElegido = elegido ? `${elegido.torre}|${elegido.piso}` : "";
  const alternarNivel = (k: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });
  const inactivos = (puntos ?? []).filter((p) => p.estado === "inactivo").length;
  const sinCodigo = estado && !estado.config.codigoProyecto;
  const pendientes = planos ? pisosPendientes(pisosDelProyecto(puntos ?? [], planos)) : [];
  const grupos = gruposDeUnidad(niveles.map(([, n]) => n.torre), unidades?.unidades ?? null, unidades?.torres ?? null);
  const sugerencia = elegido ? { torre: elegido.torre, piso: elegido.piso, unidad: elegido.unidad } : pisoNuevo ? { ...pisoNuevo, unidad: "" } : null;

  return (
    <main style={{ fontFamily: "inherit", padding: 10, fontSize: 13, color: "var(--tc-gray-700)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 150px", minWidth: 0 }}>
          <h1 style={{ fontSize: 15, margin: 0, color: C.header }}>Inspección 360°</h1>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{projectName}</div>
        </div>
        <span style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>Colores:</span>
        {([
          ["puntos", "Por punto", PALETA_BOTON, "Pinta en el modelo los elementos de cada punto 360 con un color distinto"],
          ["estados", "Por estado", ESTADOS.slice(0, 4).map((e) => COLOR_ESTADO[e]), "Pinta en el modelo cada elemento con el color de su estado validado"],
          ["semaforo", "Semáforo", (["atrasado", "al_dia", "adelantado", "sin_medir"] as const).map((x) => PINTURA_SEMAFORO[x]!), "Pinta cada elemento, y el aro de cada punto, con su semáforo frente a la línea base del Presupuesto en la última foto del punto"],
        ] as const).map(([m, texto, paleta, ayuda]) => (
          <button
            key={m}
            style={{ ...boton, display: "flex", alignItems: "center", gap: 5, ...(modoColores === m ? { background: "#263238", border: "1px solid #263238", color: "#fff" } : {}) }}
            onClick={() => setModoColores((c) => (c === m ? null : m))}
            aria-pressed={modoColores === m}
            title={modoColores === m ? "Quitar los colores del modelo" : ayuda}
          >
            <span aria-hidden style={{ display: "inline-grid", gridTemplateColumns: "5px 5px", gap: 1 }}>
              {paleta.map((c) => (
                <span key={c} style={{ width: 5, height: 5, background: c, borderRadius: 1 }} />
              ))}
            </span>
            {texto}
          </button>
        ))}
        {estado?.puedeEditar && modo !== "config" && (
          <button
            style={boton}
            onClick={() => {
              setPestanaConfig("proyecto");
              setModo("config");
            }}
            title={estado.esAdmin ? "Configuración inicial: proyecto, editores y planos de los pisos" : "Planos de los pisos"}
          >
            ⚙
          </button>
        )}
      </div>

      {colores && (
        <div style={{ marginTop: 8, padding: 6, border: "1px solid var(--tc-gray-200)", borderRadius: 6, background: "#fff" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {(puntos ?? [])
              .filter((p) => p.estado === "activo" && (porPunto.get(p.id)?.length ?? 0) > 0)
              .map((p) => (
                <button
                  key={p.id}
                  onClick={() => elegir(p.id)}
                  title={`${p.codigo} · ${p.espacio || "sin espacio"}: ${porPunto.get(p.id)!.length} elementos. Clic para abrirlo.`}
                  style={{ display: "flex", alignItems: "center", gap: 4, border: `1px solid ${p.id === elegidoId ? "#263238" : "var(--tc-gray-200)"}`, borderRadius: 4, background: "#fff", padding: "2px 6px", cursor: "pointer", fontFamily: "inherit", fontSize: 11.5 }}
                >
                  <span style={{ width: 11, height: 11, borderRadius: 2, background: coloresPunto.get(p.id) }} />
                  <b>{codigoCorto(p.codigo)}</b> {p.espacio} ({porPunto.get(p.id)!.length})
                </button>
              ))}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 4 }}>
            {pintando
              ? `⏳ ${pintando}`
              : porPunto.size
                ? "Cada punto con sus elementos en un color; el ícono del punto lleva el mismo color alrededor."
                : "Ningún punto tiene elementos del modelo asociados todavía."}
            {sinElementos > 0 && !pintando ? ` ${sinElementos} ${sinElementos === 1 ? "punto activo no tiene" : "puntos activos no tienen"} elementos.` : ""}
          </div>
        </div>
      )}
      {modoColores === "estados" && (
        <div style={{ marginTop: 8, padding: 6, border: "1px solid var(--tc-gray-200)", borderRadius: 6, background: "#fff" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {ESTADOS.filter((e) => conteoEstados.get(e)).map((e) => (
              <span key={e} style={{ display: "flex", alignItems: "center", gap: 4, border: "1px solid var(--tc-gray-200)", borderRadius: 4, padding: "2px 6px", fontSize: 11.5 }}>
                <span style={{ width: 11, height: 11, borderRadius: 2, background: COLOR_ESTADO[e] }} />
                {NOMBRE_ESTADO[e]} ({conteoEstados.get(e)})
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 4 }}>
            {pintando
              ? `⏳ ${pintando}`
              : conteoEstados.size
                ? "Solo se pintan los elementos con un estado validado por una persona; los demás quedan con su color."
                : "Todavía no hay estados validados: analice una foto con IA y acepte o corrija las propuestas."}
          </div>
        </div>
      )}
      {modoColores === "semaforo" && (
        <div style={{ marginTop: 8, padding: 6, border: "1px solid var(--tc-gray-200)", borderRadius: 6, background: "#fff" }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {SEMAFOROS.filter((x) => conteoSemaforo.get(x)).map((x) => (
              <span key={x} title={SEMAFORO[x].ayuda} style={{ display: "flex", alignItems: "center", gap: 4, border: "1px solid var(--tc-gray-200)", borderRadius: 4, padding: "2px 6px", fontSize: 11.5 }}>
                <span style={{ width: 11, height: 11, borderRadius: 2, background: PINTURA_SEMAFORO[x] ?? "transparent", border: PINTURA_SEMAFORO[x] ? "none" : "1px dashed #90a4ae" }} />
                {SEMAFORO[x].texto} ({conteoSemaforo.get(x)})
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 4 }}>
            {pintando
              ? `⏳ ${pintando}`
              : conteoSemaforo.size
                ? `Cada elemento con su semáforo en la última foto de su punto («En ejecución» = ${peso} %); el aro del ícono es el semáforo del punto. «Sin programa» queda con su color.`
                : "Ningún punto con fotos tiene elementos asociados todavía."}
          </div>
        </div>
      )}
      {(aislando || aislado) && (
        <div style={{ marginTop: 8, padding: "5px 8px", border: "1px solid #80deea", borderRadius: 6, background: "#e0f7fa", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ flex: 1 }}>
            {aislando ? `⏳ ${aislando}` : `Piso ${aislado!.torre} · ${aislado!.piso} aislado en el modelo: ${aislado!.elementos.toLocaleString("es-CO")} elementos dentro de una caja de sección.`}
          </span>
          {aislado && !aislando && (
            <button style={{ ...boton, fontSize: 11, padding: "2px 7px" }} onClick={mostrarTodo}>
              Mostrar todo
            </button>
          )}
        </div>
      )}
      {!modoColores && pintando && <p style={{ fontSize: 11.5, margin: "6px 0 0" }}>⏳ {pintando}</p>}
      {notaPintura && <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "#8a6d00" }}>{notaPintura}</p>}
      {notaVista && (
        <Notice kind={notaVista.kind} style={{ marginTop: 8 }}>
          <span style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
            <span style={{ flex: 1 }}>{notaVista.text}</span>
            <button type="button" onClick={() => setNotaVista(null)} style={{ ...linkButton, padding: 0, fontSize: 12 }} aria-label="Cerrar aviso">
              ✕
            </button>
          </span>
        </Notice>
      )}
      {error && <Notice kind="error" style={{ marginTop: 8 }}>{error}</Notice>}
      {aviso && <Notice kind="warning" style={{ marginTop: 8 }}>{aviso}</Notice>}
      {estado && !estado.almacenamiento && <Notice kind="warning" style={{ marginTop: 8 }}>El servidor no tiene la base de datos conectada: lo que se cree se pierde al reiniciar.</Notice>}
      {sinCodigo && modo !== "config" && (
        <Notice kind="info" style={{ marginTop: 8 }}>
          {estado?.esAdmin ? "Antes de crear puntos, fije el código del proyecto (por ejemplo MAL) en ⚙." : "Un administrador del proyecto debe configurar Inspección 360° (código del proyecto) antes de crear puntos."}
        </Notice>
      )}

      {modo === "config" && estado && (
        <ConfigInspeccion
          api={api}
          config={estado.config}
          hayPuntos={(puntos?.length ?? 0) > 0}
          esAdmin={estado.esAdmin}
          pestanaInicial={pestanaConfig}
          puntos={puntos ?? []}
          viewer={viewer}
          lector={lector}
          alPedirClicModelo={pedirClicModelo}
          alCancelarClicModelo={cancelarClicModelo}
          alCambiarPlanos={() => api.planos().then(setPlanos, () => {})}
          alCambiarPisos={recargar}
          alCerrar={() => {
            setModo("lista");
            // The units and towers may have changed in «Planos de los pisos»: the list reads them again.
            api.unidades().then(setUnidades, () => setUnidades(null));
          }}
          alGuardar={() => {
            setModo("lista");
            recargar();
          }}
        />
      )}

      {modo === "acciones" && (
        <ListaAcciones
          api={api}
          puntos={puntos ?? []}
          proyecto={projectName ?? ""}
          filtroInicial={filtroAcciones}
          alVolver={() => {
            setModo("lista");
            recargar();
          }}
          alAbrir={abrirAccion}
          alCambiarVisibles={ponerAccionesEnModelo}
        />
      )}

      {modo === "seguimiento" && (
        <SeguimientoObra
          api={api}
          proyecto={projectName ?? ""}
          peso={peso}
          alCambiarPeso={setPeso}
          alVolver={() => setModo("lista")}
          alAbrirPunto={(id) => {
            setModo("lista");
            elegir(id);
          }}
        />
      )}

      {modo === "tomando" && (
        <div style={{ marginTop: 8 }}>
          {continuar?.aviso ? (
            <div style={{ background: "#E8F5EC", border: "1px solid #9BD3AE", color: "#1E6B3A", borderRadius: 4, padding: "6px 9px", fontSize: 13 }}>✓ {continuar.aviso}</div>
          ) : (
            <Notice kind="info">Haga clic en el piso del modelo donde va el trípode.</Notice>
          )}
          <button style={{ ...boton, marginTop: 6 }} onClick={cancelarPunto}>Cancelar</button>
        </div>
      )}

      {modo === "nuevo" && toque && estado?.config.codigoProyecto && (
        <NuevoPunto
          api={api}
          codigoProyecto={estado.config.codigoProyecto}
          toque={toque}
          puntos={puntos ?? []}
          sugerencia={sugerencia}
          planos={planos}
          alCancelar={cancelarPunto}
          elementoTocado={elementoTocado}
          alCambiarTripode={cambiarTripode}
          aislado={aislado}
          nombresTorres={unidades?.torres ?? null}
          unidades={unidades?.unidades ?? null}
          referencias={referencias}
          continuar={continuar}
          alGuardarYOtro={async (_p, sigue) => {
            // The tripod goes away with the touch; the click stays on for the next point.
            setContinuar(sigue);
            setToque(null);
            setModo("tomando");
            activarClicTripode().catch((err) => setError(`No se pudo activar el clic en el modelo: ${message(err)}`));
            // The next number (C02…) comes from the saved points, read again.
            await recargar();
          }}
          alMoverTripode={() => activarClicTripode().catch((err) => setError(`No se pudo activar el clic en el modelo: ${message(err)}`))}
          alGuardar={async (p) => {
            viewer.activateTool("reset").catch(() => {});
            setContinuar(null);
            setToque(null);
            setModo("lista");
            await recargar();
            elegir(p.id);
          }}
        />
      )}

      {modo === "lista" && elegido && (
        <div style={{ marginTop: 8 }}>
          <FichaPunto
            key={elegido.id}
            api={api}
            punto={elegido}
            puedeEditar={Boolean(estado?.puedeEditar)}
            esInspector={Boolean(estado?.esInspector)}
            modeloCargado={modelos.has(elegido.modelId)}
            alVolver={() => elegir(null)}
            alIrAlPunto={() => irAlPunto(elegido)}
            alCambiar={recargar}
            puntos={puntos ?? []}
            entrada={entrada?.puntoId === elegido.id ? entrada : null}
            alIrAPunto={(id, e) => {
              setEntrada({ ...e, puntoId: id });
              setVerdeDe(null);
              setElegidoId(id);
            }}
            alPedirClicModelo={pedirClicModelo}
            alCancelarClicModelo={cancelarClicModelo}
            viewer={viewer}
            lector={lector}
            seleccion={seleccion}
            alAbrirPunto={elegir}
            verEnModelo={verdeDe?.puntoId === elegido.id}
            alVerEnModelo={(v, l) => setVerdeDe(v ? { puntoId: elegido.id, elementos: l } : null)}
            coloresActivos={modoColores !== null}
            colorPunto={colores ? coloresPunto.get(elegido.id) : undefined}
            versionEstados={versionEstados}
            alCambiarEstados={() => {
              setVersionEstados((n) => n + 1);
              if (modoColores === "estados" || modoColores === "semaforo") setVersionColores((n) => n + 1);
            }}
            alCambiarElementos={alCambiarElementos}
            alResaltar={setResaltado}
            alVerAcciones={(id) => {
              setFiltroAcciones({ estado: "todas", puntoId: id });
              setModo("acciones");
            }}
          />
        </div>
      )}

      {modo === "lista" && !elegido && (
        <div style={{ marginTop: 8 }}>
          {estado?.puedeEditar && estado.config.codigoProyecto && (
            <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={() => { setPisoNuevo(null); empezarPunto(); }}>+ Nuevo punto (clic en el piso)</button>
          )}
          <button
            style={{ ...boton, display: "block", width: "100%", marginTop: 6, borderColor: "#7e57c2", color: "#4a148c", background: "#faf8ff", textAlign: "left" }}
            onClick={() => setModo("seguimiento")}
            title="Valor planeado, % de ejecución, valor ganado y semáforo de cada foto contra la línea base del Presupuesto"
          >
            📊 <b>Seguimiento de obra</b> por foto y fecha
          </button>
          <button
            style={{ ...boton, display: "block", width: "100%", marginTop: 6, borderColor: "#E65100", color: "#BF360C", background: "#fff8f2", textAlign: "left" }}
            onClick={() => {
              setFiltroAcciones(undefined);
              setModo("acciones");
            }}
            title="Las acciones marcadas sobre las fotos: filtros, vencidas y Excel"
          >
            📍 <b>Acciones</b>
            {resumenAcc ? ` · ${resumenAcc.abiertas} abierta${resumenAcc.abiertas === 1 ? "" : "s"}` : ""}
            {resumenAcc && resumenAcc.vencidas > 0 && <b style={{ color: "#b3261e" }}> · {resumenAcc.vencidas} vencida{resumenAcc.vencidas === 1 ? "" : "s"}</b>}
          </button>
          {resumenAcc && resumenAcc.vencidas > 0 && (
            <Notice kind="warning" style={{ marginTop: 6 }}>
              {resumenAcc.vencidas === 1 ? "Hay 1 acción vencida" : `Hay ${resumenAcc.vencidas} acciones vencidas`} (pasó su fecha y no está cerrada).{" "}
              <button
                style={{ ...boton, marginLeft: 4 }}
                onClick={() => {
                  setFiltroAcciones({ estado: "abiertas", soloVencidas: true });
                  setModo("acciones");
                }}
              >
                Ver vencidas
              </button>
            </Notice>
          )}
          {estado?.puedeEditar && planos && pendientes.length > 0 && (
            <Notice kind="warning" style={{ marginTop: 6 }}>
              Configuración pendiente: {pendientes.length === 1 ? "el piso" : `${pendientes.length} pisos`} {pendientes.slice(0, 4).map((p) => nombreDePiso(p.torre, p.piso, unidades?.torres)).join(", ")}
              {pendientes.length > 4 ? "…" : ""} {pendientes.length === 1 ? "tiene" : "tienen"} puntos pero no un plano calibrado.{" "}
              <button
                style={{ ...boton, marginLeft: 4 }}
                onClick={() => {
                  setPestanaConfig("planos");
                  setModo("config");
                }}
              >
                Configurar planos
              </button>
            </Notice>
          )}
          <SeleccionEnPuntos viewer={viewer} api={api} seleccion={seleccion} alAbrirPunto={elegir} />
          {puntos === null && <p style={{ fontSize: 12 }}>Cargando puntos…</p>}
          {puntos?.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay puntos de captura en este proyecto.</p>}
          {cargados.length === 0 && (puntos?.length ?? 0) > 0 && <Notice kind="info" style={{ marginTop: 8 }}>Cargue un modelo en el visor para ver los puntos como íconos.</Notice>}
          {niveles.length > 1 && (
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 8 }}>
              <button
                style={{ ...boton, fontSize: 11, padding: "2px 7px" }}
                onClick={() => {
                  setGruposPlegados(new Set());
                  setAbiertos(new Set(niveles.map(([k]) => k)));
                }}
              >
                Desplegar todos
              </button>
              <button style={{ ...boton, fontSize: 11, padding: "2px 7px" }} onClick={() => setAbiertos(new Set())}>Plegar todos</button>
            </div>
          )}
          {grupos.length > 1 && (
            <select aria-label="Filtrar por unidad constructiva" value={filtroUnidad} onChange={(e) => setFiltroUnidad(e.target.value)} style={{ ...baseInput, fontSize: 12.5, height: 30, padding: "2px 6px", marginTop: 8, width: "auto", minWidth: 180 }}>
              <option value="todas">Todas las unidades</option>
              {grupos.map((g) => (
                <option key={g.clave} value={g.clave}>
                  {g.unidad ? etiquetaUnidad(g.unidad) : g.sinUnidad ? "Sin unidad" : `Torre ${g.torres[0]}`}
                </option>
              ))}
            </select>
          )}
          {grupos
            .filter((g) => filtroUnidad === "todas" || g.clave === filtroUnidad || !grupos.some((x) => x.clave === filtroUnidad))
            .map((g) => {
            const delGrupo = niveles.filter(([, n]) => g.torres.includes(n.torre));
            const plegado = gruposPlegados.has(g.clave) && !delGrupo.some(([k]) => k === pisoElegido);
            const nPuntos = delGrupo.reduce((n, [, x]) => n + x.puntos.length, 0);
            const nFotos = delGrupo.reduce((n, [, x]) => n + x.puntos.reduce((m, p) => m + (p.capturas || 0), 0), 0);
            const titulo = g.unidad ? g.unidad.nombre : g.sinUnidad ? "Sin unidad" : `Torre ${g.torres[0]}`;
            return (
            <div key={g.clave} style={{ marginTop: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 0 3px" }}>
                <button
                  onClick={() => setGruposPlegados((s) => { const n = new Set(s); if (n.has(g.clave)) n.delete(g.clave); else n.add(g.clave); return n; })}
                  aria-expanded={!plegado}
                  title={plegado ? `Desplegar los pisos de ${titulo}` : `Plegar los pisos de ${titulo}`}
                  style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0, border: "none", background: "transparent", padding: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
                >
                  <span style={{ fontSize: 11, width: 12, color: "var(--tc-gray-500)" }}>{plegado ? "▸" : "▾"}</span>
                  <span aria-hidden="true" style={{ fontSize: 13 }}>{g.unidad ? ICONO_UNIDAD[g.unidad.tipo] : g.sinUnidad ? "❔" : "🏢"}</span>
                  <b style={{ fontSize: 13, letterSpacing: 0.3, textTransform: "uppercase", color: g.sinUnidad ? "#6d4c00" : "#1d2b36", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{titulo}</b>
                  {g.unidad?.sigla && <span style={{ fontSize: 10.5, fontWeight: 700, padding: "0 5px", borderRadius: 4, background: "#eef0f2", color: "#33424d", border: "1px solid #cfd6dc", whiteSpace: "nowrap", letterSpacing: 0.3 }} title="Sigla de la unidad">{g.unidad.sigla}</span>}
                  {g.unidad && <span style={{ fontSize: 10.5, padding: "0 6px", borderRadius: 9, background: "#e8f1f8", color: "#0c447c", border: "1px solid #b9d4ea", whiteSpace: "nowrap" }}>{NOMBRE_TIPO_UNIDAD[g.unidad.tipo]}</span>}
                  {(g.unidad || g.sinUnidad) && <span style={{ fontSize: 11, color: "var(--tc-gray-500)", whiteSpace: "nowrap" }} title={g.torres.map((t) => nombreTorre(t, unidades?.torres)).join(", ")}>{g.torres.length} torre{g.torres.length === 1 ? "" : "s"}</span>}
                  <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--tc-gray-500)", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                    {delGrupo.length} piso{delGrupo.length === 1 ? "" : "s"} · {nPuntos ? `${nPuntos} punto${nPuntos === 1 ? "" : "s"} · ${nFotos} foto${nFotos === 1 ? "" : "s"}` : "sin puntos"}
                  </span>
                </button>
                {g.sinUnidad && estado?.puedeEditar && (
                  <button
                    style={{ border: "none", background: "transparent", color: "#0063A3", fontSize: 11.5, cursor: "pointer", fontFamily: "inherit", padding: 0, whiteSpace: "nowrap" }}
                    onClick={() => {
                      setPestanaConfig("planos");
                      setModo("config");
                    }}
                    title="Asignar a estas torres su unidad constructiva en ⚙ › Planos de los pisos"
                  >
                    Asignar unidad…
                  </button>
                )}
              </div>
          {!plegado && delGrupo.map(([k, nivel], j) => {
            const abierto = abiertos.has(k) || k === pisoElegido;
            const lista = nivel.puntos;
            const fotos = lista.reduce((n, p) => n + (p.capturas || 0), 0);
            // Unit › tower › floor: each tower of the group opens with its name.
            const otraTorre = (g.unidad !== null || g.sinUnidad) && (j === 0 || delGrupo[j - 1][1].torre !== nivel.torre);
            const nombreT = nombreTorre(nivel.torre, unidades?.torres);
            return (
            <div key={k}>
              {otraTorre && (
                <div style={{ display: "flex", alignItems: "center", gap: 5, margin: "7px 0 0 18px", fontSize: 12, fontWeight: 700, color: "#3b4b57" }}>
                  <span aria-hidden="true">🏢</span>
                  {nombreT}
                  {nombreT !== nivel.torre && <span style={{ fontSize: 10.5, fontWeight: 700, padding: "0 5px", borderRadius: 4, background: "#eef0f2", color: "#33424d", border: "1px solid #cfd6dc", whiteSpace: "nowrap", letterSpacing: 0.3 }} title="Código (sigla) de la torre">{nivel.torre}</span>}
                </div>
              )}
              <div style={g.unidad !== null || g.sinUnidad ? { marginLeft: 18 } : undefined}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, padding: "5px 6px", background: abierto ? "#eef4f8" : "#fff", border: "1px solid var(--tc-gray-300)", borderRadius: 4 }}>
                <button
                  onClick={() => alternarNivel(k)}
                  aria-expanded={abierto}
                  title={abierto ? "Plegar los puntos de este nivel" : "Desplegar los puntos de este nivel"}
                  style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6, border: "none", background: "transparent", padding: 0, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}
                >
                  <span style={{ fontSize: 11, width: 12, color: "var(--tc-gray-500)" }}>{abierto ? "▾" : "▸"}</span>
                  <b style={{ fontSize: 12.5 }}>{nivel.piso}</b>
                  <span style={{ fontSize: 11, fontWeight: 500, borderRadius: 4, padding: "0 6px", whiteSpace: "nowrap", border: "1px solid", ...(nivel.plano?.calibracion ? { color: "#1e6b2e", background: "#e6f4e8", borderColor: "#a9d5b0" } : { color: "#7a4f00", background: "#fdf1d6", borderColor: "#f0cf8a" }) }}>
                    {nivel.plano?.calibracion ? "Plano ✓" : nivel.plano ? "Sin calibrar" : "Sin plano"}
                  </span>
                  <span style={{ fontSize: 12, color: lista.length ? "var(--tc-gray-700)" : "var(--tc-gray-500)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {lista.length ? `${lista.length} punto${lista.length === 1 ? "" : "s"} · ${fotos} foto${fotos === 1 ? "" : "s"}` : "Sin puntos"}
                  </span>
                </button>
                {lista.length === 0 && estado?.puedeEditar && estado.config.codigoProyecto && modo === "lista" && (
                  <button
                    style={{ border: "none", background: "transparent", color: "#0063A3", fontSize: 12, cursor: "pointer", fontFamily: "inherit", padding: "0 4px", whiteSpace: "nowrap" }}
                    onClick={() => {
                      setPisoNuevo({ torre: nivel.torre, piso: nivel.piso });
                      empezarPunto();
                    }}
                    title={`Nuevo punto en ${nivel.torre} · ${nivel.piso}: haga clic en el piso del modelo donde va el trípode`}
                  >
                    + Punto
                  </button>
                )}
                {(() => {
                  // Ampliar: the floor's model is loaded if it is not, and only the floor stays visible (owner's request of 04-12-2026).
                  const esEste = aislado?.torre === nivel.torre && aislado.piso === nivel.piso;
                  const sinReferencia = lista.length === 0 && !referencias.some((r) => r.torre === nivel.torre && r.piso === nivel.piso);
                  const sinModelo = cargados.length === 0 && modelosDelPiso(nivel.torre, nivel.piso, puntos ?? [], referencias).length === 0;
                  const apagado = !!aislando || sinReferencia || sinModelo;
                  const titulo = sinReferencia
                    ? `${nivel.torre} · ${nivel.piso} no tiene puntos ni elemento de referencia: asócielo a un elemento del visor con 📍 en ⚙ › «Planos de los pisos»`
                    : sinModelo
                      ? "Cargue el modelo en el visor"
                      : esEste
                        ? "Volver a mostrar todo el modelo"
                        : `Ampliar ${nivel.torre} · ${nivel.piso}: carga su modelo si falta y deja visible solo este piso, dentro de una caja de sección`;
                  return (
                    <button
                      aria-label={esEste ? "Mostrar todo el modelo" : `Ampliar el piso ${nivel.torre} · ${nivel.piso}`}
                      aria-pressed={esEste}
                      disabled={apagado}
                      onClick={() => (esEste ? mostrarTodo() : aislarPiso(nivel.torre, nivel.piso))}
                      title={titulo}
                      style={{ flex: "none", width: 26, height: 26, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 4, border: `1px solid ${esEste ? "#0063A3" : "#4b5965"}`, background: esEste ? "#0063A3" : "#fff", color: esEste ? "#fff" : "#1d2b36", cursor: apagado ? "default" : "pointer", opacity: apagado ? 0.4 : 1 }}
                    >
                      <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {esEste ? <path d="M5 1.5V5H1.5M9 1.5V5h3.5M5 12.5V9H1.5M9 12.5V9h3.5" /> : <path d="M1.5 5V1.5H5M9 1.5h3.5V5M1.5 9v3.5H5M12.5 9v3.5H9" />}
                      </svg>
                    </button>
                  );
                })()}
              </div>
              {abierto && lista.length === 0 && <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "4px 0 0 24px" }}>Este nivel todavía no tiene puntos: créelo con «+ Nuevo punto».</p>}
              {/* Floor › unit › space › point, as the information goes (owner's request of 09-12-2026). */}
              {abierto && porUnidadYEspacio(lista).map((u) => {
                const fotosU = u.puntos.reduce((n, p) => n + (p.capturas || 0), 0);
                return (
                  <div key={u.unidad} style={{ marginLeft: 14 }}>
                    <div title="Unidad (apartamento, local, zona común…)" style={{ display: "flex", alignItems: "center", gap: 5, margin: "7px 0 1px", fontSize: 12, fontWeight: 700, color: "#3b4b57" }}>
                      <span aria-hidden="true">🚪</span>
                      {u.unidad || "Sin unidad"}
                      <span style={{ fontSize: 11, fontWeight: 400, color: "var(--tc-gray-500)", whiteSpace: "nowrap" }}>
                        {`${u.puntos.length} ${u.puntos.length === 1 ? "punto" : "puntos"} · ${fotosU} ${fotosU === 1 ? "foto" : "fotos"}`}
                      </span>
                    </div>
                    {u.espacios.map((e) => (
                      <div key={e.espacio || "-"} style={{ marginLeft: 7, paddingLeft: 9, borderLeft: "2px solid #dfe5ea" }}>
                        <div title="Espacio" style={{ fontSize: 11.5, fontWeight: 600, color: e.espacio ? "#5f6b75" : "var(--tc-gray-500)", fontStyle: e.espacio ? "normal" : "italic", padding: "4px 0 0" }}>
                          {e.espacio || "Sin espacio"}
                        </div>
                        {e.puntos.map((p) => (
                          <button
                            key={p.id}
                            onClick={() => elegir(p.id)}
                            title={`${p.codigo}${p.espacio ? ` · ${p.espacio}` : ""}: clic para abrirlo`}
                            style={{ display: "flex", width: "100%", gap: 6, alignItems: "center", textAlign: "left", border: "none", borderBottom: "1px solid var(--tc-gray-100)", background: "transparent", padding: "4px 2px", cursor: "pointer", fontFamily: "inherit", opacity: p.estado === "inactivo" ? 0.55 : 1 }}
                          >
                            <span style={{ width: 10, height: 10, borderRadius: 5, background: p.estado === "inactivo" ? "#bdbdbd" : p.capturas ? "#1565C0" : "#78909C", flex: "0 0 auto" }} />
                            <span style={{ flex: 1, minWidth: 0, fontSize: 12.5 }}>
                              <b>C{String(p.numero).padStart(2, "0")}</b>
                              <span style={{ display: "block", fontSize: 11, color: "var(--tc-gray-500)" }}>
                                {p.capturas ? `${p.capturas} foto${p.capturas === 1 ? "" : "s"} · última ${fmtFecha(p.ultimaCaptura!)}` : "sin fotos"}
                                {!modelos.has(p.modelId) ? " · modelo no cargado" : ""}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                );
              })}
              </div>
            </div>
            );
          })}
            </div>
            );
          })}
          {inactivos > 0 && (
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, marginTop: 10 }}>
              <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} /> Ver puntos inactivos ({inactivos})
            </label>
          )}
        </div>
      )}
    </main>
  );
}
