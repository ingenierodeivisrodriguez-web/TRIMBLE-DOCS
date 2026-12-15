"use client";

// The selected capture point: its data (code, tower, floor, unit, space, zone, coordinates…),
// its photos by date (newest first), the 360° viewer of the chosen date and the before/after
// comparison of two dates. In the photo, the neighbouring points appear on the floor (once the
// point's rumbo is calibrated) and a click walks to them; «← Volver» walks back. The full screen
// tabs choose other dates of the point: this panel downloads them (the tabs have no session).
// «Elementos del modelo» lists the BIM elements the point sees, by IFC GUID (ElementosPunto);
// «Elementos en la foto» draws them numbered on the photo and «Vistas para la IA» shows the marked
// views the AI will get (both need the point's rumbo); «Analizar con IA» asks the model for the
// state of each element and a person accepts or corrects it (AnalisisIA). Since 08-12-2026 the sheet is in
// three tabs (rules in lib/inspeccion-360/ficha.ts): «360° y Mapa», «Elementos (IA)» (the elements and the
// AI's analysis) and «Acciones» (AccionesPunto); every tab stays mounted, hidden. Since 09-12-2026 the 360°
// photo (or the comparison) sits under the tabs, seen from all three: the point opens with its newest photo
// and ‹ › on the photo's sides go to the previous / next date.

import { useEffect, useMemo, useRef, useState } from "react";
import type * as WorkspaceAPI from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { capturasComparables, miradaHacia, opcionesFecha, type Pareja, parejaInicial, puedeSer } from "../../lib/inspeccion-360/comparar";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import { claveRef, nombreClase } from "../../lib/inspeccion-360/elementos";
import { aristas, colorMarca, direccion, puntoEtiqueta } from "../../lib/inspeccion-360/proyeccion";
import type { CapturaVista, ElementoPunto, PuntoVista, RefElemento, Vec3 } from "../../lib/inspeccion-360/types";
import { acceptButton, baseInput, C, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";
import Comparador360, { type VistaCamara } from "./Comparador360";
import ElementosPunto from "./ElementosPunto";
import { type LectorModelo, type SeleccionVisor } from "./modeloVisor";
import { camaraHacia, colorResaltado, limitarMirada, miradaAElemento, objetivoDe } from "../../lib/inspeccion-360/resaltado";
import VistasIA from "./VistasIA";
import AnalisisIA, { InsigniaIA } from "./AnalisisIA";
import { megas, urlParaVisor } from "./imagen";
import SubirFoto from "./SubirFoto";
import { azimutEntre, capturaMasCercana, distanciaHorizontal, rumboDesdeCalibracion, vecinos, yawEquivalente } from "../../lib/inspeccion-360/recorrido";
import { abrirPantallaFoto, alElegirElementoDesdePantalla, alPedirAccionDesdePantalla, alPedirFechaDesdePantalla, alPedirPuntoDesdePantalla, avisarPantallaFoto, enviarAPantallaFoto, pantallaFotoAbierta } from "./enlacePantalla";
import { type FuenteAcciones, useAccionesFoto } from "./AccionesFoto";
import AccionesPunto from "./AccionesPunto";
import { contarAcciones, cuentaAcciones, fotoMasReciente, fotoVecina, haySeleccion, type PestanaFicha, PESTANAS_FICHA, pestanaInicial, posicionFoto, type RevisionIA } from "../../lib/inspeccion-360/ficha";
import type { CambiosAccion, NuevaAccion } from "../../lib/inspeccion-360/acciones";
import Visor360, { type MarcaElemento, type MarcadorPunto, type VistaFoto } from "./Visor360";
import MapaPiso, { CanalVista } from "./MapaPiso";
import PlanoPiso from "./PlanoPiso";
import { usePlanoFondo } from "./planoFondo";
import { type AccionMapa, conEstados, type DatosMapa, type EstadoPuntoMapa, estadosDePuntos, fondoNoCubre, limitesDe, type Plano, puntosDelPiso, puntosParaCalibrar } from "../../lib/inspeccion-360/mapa";
import { COLOR_PRIORIDAD, NOMBRE_ESTADO_ACCION } from "../../lib/inspeccion-360/acciones";
import { distanciaAlTripode, plantaDesdeFoto, posicionDeAccion, sitioDesdeMapa } from "../../lib/inspeccion-360/acciones3d";

/** How a point is reached by walking from another one in the photos. */
export interface Entrada {
  /** Date of the photo it came from: the closest date of this point opens. */
  fecha: string;
  /** Where to look on arrival. */
  vista?: VistaFoto;
  /** The point it came from, for «← Volver». */
  volver?: { puntoId: string; codigo: string };
  /** An action to open on arrival (from the list of actions). */
  accionId?: string;
}

type Calibracion = { paso: "foto" } | { paso: "modelo"; yaw: number; pitch: number } | { paso: "confirmar"; yaw: number; pitch: number; rumbo: number; distancia: number };

/** A downloaded photo, ready for the viewer (kept for a while so switching dates does not download again). */
interface FotoLista {
  capturaId: string;
  url: string;
  blob: Blob;
  ancho: number | null;
  tomadaEn: string;
  /** DD-MM-AAAA HH:MM */
  fecha: string;
  titulo: string;
}

/** Downloaded photos kept in memory at most (each can weigh up to 60 MB). */
const MAX_EN_MEMORIA = 3;
const COLOR_ANTES = "#455a64";
const COLOR_DESPUES = "#EF6C00";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const fila: React.CSSProperties = { display: "flex", gap: 6, fontSize: 12, padding: "2px 0", borderBottom: "1px solid var(--tc-gray-100)" };
const AZUL = "#0063A3";
const VIOLETA = "#6A3FD1";
// The tab last used: the next point opens on it (moving between points keeps what the person was looking at).
let ultimaPestana: PestanaFicha | null = null;

export default function FichaPunto({
  api,
  punto,
  puedeEditar,
  esInspector = false,
  modeloCargado,
  alVolver,
  alIrAlPunto,
  alCambiar,
  puntos,
  entrada,
  alIrAPunto,
  alPedirClicModelo,
  alCancelarClicModelo,
  viewer,
  lector,
  seleccion,
  alAbrirPunto,
  verEnModelo,
  alVerEnModelo,
  coloresActivos,
  colorPunto,
  alCambiarElementos,
  alVerAcciones,
  versionEstados,
  alCambiarEstados,
  alResaltar,
}: {
  api: I360Api;
  punto: PuntoVista;
  puedeEditar: boolean;
  /** Validates photos and the state of elements (an administrator or an inspector, bloque 17). */
  esInspector?: boolean;
  modeloCargado: boolean;
  alVolver: () => void;
  alIrAlPunto: () => void;
  /** The point or its photos changed: reload the list of points. */
  alCambiar: () => void;
  /** Every point of the project (its neighbours appear in the photo). */
  puntos: PuntoVista[];
  /** Set when this point was reached walking from another one. */
  entrada?: Entrada | null;
  /** Walks to another point (the panel selects it). */
  alIrAPunto: (puntoId: string, entrada: Entrada) => void;
  /** Waits for a click in the 3D model (to calibrate the rumbo); null when cancelled. */
  alPedirClicModelo?: () => Promise<{ x: number; y: number; z: number } | null>;
  alCancelarClicModelo?: () => void;
  /** The 3D viewer and the panel's model reader: without them the model elements are not shown. */
  viewer?: WorkspaceAPI.ViewerAPI;
  lector?: LectorModelo;
  /** What is selected in the 3D viewer now. */
  seleccion?: SeleccionVisor;
  /** The point was just created: associate its model elements by itself. */
  /** Opens another point (not walking from a photo). */
  alAbrirPunto?: (puntoId: string) => void;
  /** The panel paints the model: this point's elements in green, or every point in its colour. */
  verEnModelo?: boolean;
  alVerEnModelo?: (ver: boolean, elementos: RefElemento[]) => void;
  coloresActivos?: boolean;
  colorPunto?: string;
  alCambiarElementos?: (puntoId: string, elementos: RefElemento[]) => void;
  /** Opens the list of actions on this point. */
  alVerAcciones?: (puntoId: string) => void;
  /** Changes when validated states change (the list shows them). */
  versionEstados?: number;
  /** A person validated states from the AI's proposals. */
  alCambiarEstados?: () => void;
  /** The panel paints the highlighted element over the other colours (null: none). */
  alResaltar?: (r: { elemento: RefElemento; color: string } | null) => void;
}) {
  const [capturas, setCapturas] = useState<CapturaVista[] | null>(null);
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [vista, setVista] = useState<FotoLista | null>(null);
  const [cargando, setCargando] = useState<{ id: string; texto: string } | null>(null);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  const [pareja, setPareja] = useState<Pareja | null>(null);
  const [comparadas, setComparadas] = useState<{ antes: FotoLista; despues: FotoLista } | null>(null);
  const [progreso, setProgreso] = useState("");
  // Where the photo opens looking (arriving from another point); undefined keeps the camera.
  const [vistaAbrir, setVistaAbrir] = useState<VistaFoto | undefined>(undefined);
  const [calib, setCalib] = useState<Calibracion | null>(null);
  const [guardandoRumbo, setGuardandoRumbo] = useState(false);
  const camaraFoto = useRef<VistaFoto | undefined>(undefined);
  const entradaUsada = useRef(false);
  const enMemoria = useRef(new Map<string, FotoLista>());
  const activas = useRef<string[]>([]);
  activas.current = [vista?.capturaId, comparadas?.antes.capturaId, comparadas?.despues.capturaId, pareja?.antesId, pareja?.despuesId].filter((x): x is string => !!x);
  const division = useRef(50);
  const camara = useRef<VistaCamara | undefined>(undefined);
  // The turn each photo shows right now (saved or not yet), to open full screen as it is.
  const girosVistos = useRef<Record<string, number>>({});
  // Full screen tabs still open (to stop listening when the panel closes).
  const pantallas = useRef(new Set<() => void>());
  // The comparison tabs open (they get the floor map when it is read).
  const ventanasComparar = useRef(new Set<Window>());
  // The floor map: where the photo looks (only the map redraws), and the plan read from the model
  // (undefined: not read yet; null: no model loaded).
  const canal = useMemo(() => new CanalVista(), []);
  const [plano, setPlano] = useState<Plano | null | undefined>(undefined);
  const [leyendoPlano, setLeyendoPlano] = useState("");
  // The floor's background plan (bloque 6): undefined while it is looked up, null when there is none.
  // The floor's background plan and its image: read the first time a photo or a comparison opens, then kept
  // for the sheet (and read again after saving a new one).
  const [pedirFondo, setPedirFondo] = useState(false);
  useEffect(() => {
    if (vista || pareja) setPedirFondo(true);
  }, [vista, pareja]);
  const { fondo, recargar: recargarFondo } = usePlanoFondo(api, punto.torre, punto.piso, pedirFondo);
  const [editandoPlano, setEditandoPlano] = useState(false);
  // Actions pinned on the photos (bloque 7): read again when the full screen tab changes one.
  const [versionAcciones, setVersionAcciones] = useState(0);
  // The action chosen on the map, the list or the photo (its pin is drawn bigger on both), where the
  // cameras were last asked to look («Mirar aquí») and whether the comparison shows its floor map.
  const [accionSel, setAccionSel] = useState<string | null>(null);
  const [mirar, setMirar] = useState<{ yaw: number; pitch: number; n: number } | null>(null);
  // Fase 3: where the full screen tabs turn to look at the highlighted element (only element turns travel there).
  const [mirarPantalla, setMirarPantalla] = useState<{ yaw: number; pitch: number; n: number } | null>(null);
  const [verMapa, setVerMapa] = useState(true);
  // The sheet in three tabs (08-12-2026): «360° y Mapa», «Elementos (IA)» and «Acciones». Every tab stays
  // mounted (hidden), so the photo, the AI's analysis and the lists keep their state when switching.
  const [pestana, setPestana] = useState<PestanaFicha>(() => pestanaInicial(entrada, ultimaPestana));
  const irAPestana = (p: PestanaFicha) => {
    ultimaPestana = p;
    setPestana(p);
  };
  // The point's data rows (coordinates, rumbo, creation…), folded under «ⓘ Datos».
  const [verDatos, setVerDatos] = useState(false);
  useEffect(() => setAccionSel(null), [punto.id]);
  // The tab's requests run with this render's functions (the point may have changed since it opened).
  const acciones = useRef<{ guardarDesdePantalla: typeof guardarDesdePantalla; irA: typeof irA; fotoParaPantalla: typeof fotoParaPantalla; verDesdePantalla: typeof verDesdePantalla; atenderAccion: typeof atenderAccion; ubicarDesdeMapa: typeof ubicarDesdeMapa; moverEnFoto: typeof moverEnFoto; elegirElemento: typeof elegirElemento } | null>(null);

  const comparables = useMemo(() => capturasComparables(capturas ?? []), [capturas]);
  const capturaDe = (id: string) => capturas?.find((c) => c.id === id);
  const giroGuardado = (id: string) => capturaDe(id)?.giroGrados ?? 0;

  // ------------------------------------------------ the point's model elements on the photo
  const [elementosPunto, setElementosPunto] = useState<ElementoPunto[]>([]);
  const [verMarcas, setVerMarcas] = useState(false);
  const [verVistasIA, setVerVistasIA] = useState(false);
  // «Analizar con IA» needs the marks too.
  const [quiereMarcasIA, setQuiereMarcasIA] = useState(false);
  const [marcas, setMarcas] = useState<MarcaElemento[] | null>(null);
  const [notaMarcas, setNotaMarcas] = useState("");
  const rumbo = punto.rumboGrados;
  // Two-way selection, fase 1: the element touched in the list, on the photo or in the AI's cards (modelId|guid),
  // and the elements whose AI proposal in the open photo waits for a person (they are highlighted in violet).
  const [activo, setActivo] = useState<string | null>(null);
  const [pendientesIA, setPendientesIA] = useState<string[]>([]);
  // The photos already reviewed with AI (by capture id), for the «✦ IA» on the photo; a click on it opens the analysis.
  const [revisionesIA, setRevisionesIA] = useState<Record<string, RevisionIA | null>>({});
  const [abrirIA, setAbrirIA] = useState(0);
  const hayActivo = activo !== null;
  useEffect(() => {
    if (!(verMarcas || verVistasIA || quiereMarcasIA || hayActivo) || rumbo === null || !viewer || !lector) {
      setMarcas(null);
      setNotaMarcas("");
      return;
    }
    if (!elementosPunto.length) {
      setMarcas([]);
      setNotaMarcas("Este punto no tiene elementos del modelo asociados.");
      return;
    }
    let vivo = true;
    setNotaMarcas("Buscando los elementos en el modelo…");
    lector.cajas(viewer, elementosPunto).then(
      (cajas) => {
        if (!vivo) return;
        const ojo: Vec3 = [punto.x, punto.y, punto.z];
        const lista: MarcaElemento[] = [];
        elementosPunto.forEach((e, i) => {
          const c = cajas.get(claveRef(e));
          if (!c) return;
          lista.push({
            clave: claveRef(e),
            numero: i + 1,
            nombre: `${e.nombre || nombreClase(e.clase)} · ${nombreClase(e.clase)}`,
            color: colorMarca(i + 1),
            contorno: aristas(c).map((p) => direccion(ojo, rumbo, p)),
            etiqueta: direccion(ojo, rumbo, puntoEtiqueta(ojo, c)),
          });
        });
        setMarcas(lista);
        const faltan = elementosPunto.length - lista.length;
        setNotaMarcas(faltan ? `${faltan} ${faltan === 1 ? "elemento no está" : "elementos no están"} en los modelos cargados y no se dibuja${faltan === 1 ? "" : "n"}.` : "");
      },
      (err) => vivo && setNotaMarcas(`No se pudieron leer los elementos del modelo: ${message(err)}`),
    );
    return () => {
      vivo = false;
    };
  }, [verMarcas, verVistasIA, quiereMarcasIA, hayActivo, elementosPunto, rumbo, punto.x, punto.y, punto.z, viewer, lector]);

  const elementoActivo = activo ? elementosPunto.find((x) => claveRef(x) === activo) : undefined;
  const numeroActivo = elementoActivo ? elementosPunto.indexOf(elementoActivo) + 1 : 0;
  const pendienteActivo = activo !== null && pendientesIA.includes(activo);
  const colorActivo = colorResaltado(pendienteActivo);
  // What the photo draws: every element with «Elementos en la foto», else only the highlighted one.
  const marcasVisibles = useMemo(() => (marcas ? (verMarcas ? marcas : marcas.filter((m) => m.clave === activo)) : undefined), [marcas, verMarcas, activo]);
  const marcaActiva = activo ? marcas?.find((m) => m.clave === activo) : undefined;
  // The panel paints it (violet while its proposal waits, blue otherwise); an element taken out of the point
  // stops being highlighted.
  const resaltar = useRef(alResaltar);
  resaltar.current = alResaltar;
  const hayElementoActivo = Boolean(elementoActivo);
  useEffect(() => {
    if (activo && !hayElementoActivo && elementosPunto.length) {
      setActivo(null);
      return;
    }
    resaltar.current?.(elementoActivo ? { elemento: { modelId: elementoActivo.modelId, guid: elementoActivo.guid }, color: colorActivo } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, hayElementoActivo, colorActivo]);
  useEffect(() => () => resaltar.current?.(null), []);

  /**
   * An element touched in the list, as its number on the photo, as its AI card («lista») or clicked in the 3D
   * model («modelo», fase 2) is highlighted everywhere. The 3D camera stands on the tripod and turns to look at
   * it (not when it was clicked in the model: the person is moving there), and the open photo turns to it (not
   * when it was touched on the photo). `elemento` comes with a click in the model: the sheet may have just opened
   * and not know its elements yet.
   */
  async function elegirElemento(clave: string, origen: "lista" | "foto" | "modelo" | "pantalla" = "lista", elemento?: ElementoPunto) {
    const e = elemento ?? elementosPunto.find((x) => claveRef(x) === clave);
    if (!e || !viewer || !lector) return;
    setActivo(clave);
    // Clicked in the model: its tab shows it (not while the rumbo or the floor's plan is calibrated with clicks there).
    if (origen === "modelo" && !calib && !editandoPlano) irAPestana("elementos");
    const moverCamara = origen !== "modelo";
    // The photo open here, or both photos of the comparison (fase 3), and the full screen tabs (not the one
    // where the number was clicked).
    const girarFoto = origen !== "foto" && (vista !== null || comparadas !== null) && rumbo !== null;
    const girarPantallas = origen !== "pantalla" && rumbo !== null && (pantallaFotoAbierta() || [...ventanasComparar.current].some((w) => !w.closed));
    if (!moverCamara && !girarFoto && !girarPantallas) return;
    try {
      const caja = (await lector.cajas(viewer, [e])).get(clave);
      if (!caja) return setError("Ese elemento no está en los modelos cargados en el visor: cargue su modelo para verlo.");
      const ojo: Vec3 = [punto.x, punto.y, punto.z];
      if (moverCamara) await viewer.setCamera(camaraHacia(ojo, objetivoDe(ojo, caja)), { animationTime: 600 }).catch(() => {});
      if (rumbo === null) return;
      const d = miradaAElemento(ojo, rumbo, caja);
      if (girarFoto) setMirar((m) => ({ ...d, n: (m?.n ?? 0) + 1 }));
      if (girarPantallas) setMirarPantalla((m) => ({ ...d, n: (m?.n ?? 0) + 1 }));
    } catch (err) {
      setError(message(err));
    }
  }

  /** The point's photo just before this one (Fase C: the AI compares with it), or null. */
  function anteriorDe(capturaId: string) {
    const actual = capturaDe(capturaId);
    if (!actual) return null;
    const previa = comparables
      .filter((c) => Date.parse(c.tomadaEn) < Date.parse(actual.tomadaEn))
      .sort((a, b) => Date.parse(b.tomadaEn) - Date.parse(a.tomadaEn))[0];
    if (!previa) return null;
    return { capturaId: previa.id, tomadaEn: previa.tomadaEn, giro: giroGuardado(previa.id), foto: async () => (await obtener(previa, () => {})).blob };
  }

  // Neighbours drawn in the photo; while confirming a calibration, with the new rumbo to check it.
  const rumboVigente = calib?.paso === "confirmar" ? calib.rumbo : punto.rumboGrados;
  const listaVecinos = useMemo(() => vecinos({ ...punto, rumboGrados: rumboVigente }, puntos), [punto, puntos, rumboVigente]);
  const marcadores = useMemo<MarcadorPunto[]>(
    () => listaVecinos.map((v) => ({ puntoId: v.puntoId, yaw: v.yaw, pitch: v.pitch, etiqueta: v.etiqueta, detalle: `${v.codigo} · ${v.espacio || "sin espacio"} · a ${v.distancia.toLocaleString("es-CO")} m — clic para ir` })),
    [listaVecinos],
  );
  const volver = entrada?.volver;
  const fuenteAcciones = useMemo<FuenteAcciones>(
    () => ({
      listar: () => api.acciones(punto.id),
      crear: (d) => api.crearAccion(punto.id, d),
      editar: (id, c) => api.editarAccion(id, c),
      anular: (id, v, m) => api.anularAccion(id, v, m),
      mover: (id, v, p) => acciones.current!.moverEnFoto(id, v, p),
      miembros: () => api.miembros(),
    }),
    [api, punto.id],
  );
  const acc = useAccionesFoto({ fuente: fuenteAcciones, capturaId: vista?.capturaId ?? comparadas?.despues.capturaId ?? null, puedeCrear: puedeEditar, version: versionAcciones, abrirAccion: entrada?.accionId ?? null });
  const accionesAbiertas = acc.lista.filter((a) => !a.anulada && a.estado !== "cerrada");
  const { marcasEn } = acc;
  const accionesComparadas = useMemo(
    () => (comparadas ? { antes: marcasEn(comparadas.antes.capturaId), despues: marcasEn(comparadas.despues.capturaId) } : undefined),
    [marcasEn, comparadas],
  );
  /** An action chosen on the map or the list: its pin stands out and the photo(s) turn to look at it. */
  function mirarAccion(id: string) {
    setAccionSel(id);
    const marca = (comparadas ? accionesComparadas?.antes : acc.marcas)?.find((m) => m.id === id);
    if (marca) setMirar((m) => ({ ...miradaHacia(marca), n: (m?.n ?? 0) + 1 }));
  }
  /** An action's pin clicked on the photo: it stands out on the map too and its form opens. */
  function elegirEnFoto(id: string) {
    if (id !== "__nueva") setAccionSel(id);
    acc.alElegirAccion(id);
  }
  // Arriving from the list of actions: the photo turns to look at it once its pin is there.
  const miradaEntrada = useRef<string | null>(null);
  const pinesEnFoto = comparadas ? accionesComparadas?.antes : acc.marcas;
  useEffect(() => {
    const id = entrada?.accionId;
    if (!id || miradaEntrada.current === id || !pinesEnFoto?.some((m) => m.id === id)) return;
    miradaEntrada.current = id;
    mirarAccion(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrada?.accionId, pinesEnFoto]);
  // The floor map: the points of this tower and floor, around them, with this point's rumbo.
  // Each point's colour on the map comes from its actions (every action of the project, read again
  // when this point's actions change).
  const [estadosPuntos, setEstadosPuntos] = useState<Map<string, EstadoPuntoMapa>>(() => new Map());
  const [errorEstados, setErrorEstados] = useState("");
  const [leerEstados, setLeerEstados] = useState(0);
  useEffect(() => {
    let vigente = true;
    api.accionesProyecto().then(
      (l) => {
        if (!vigente) return;
        setEstadosPuntos(estadosDePuntos(l));
        setErrorEstados("");
      },
      (err) => {
        if (vigente) setErrorEstados(`No se pudo leer el estado de los puntos: ${message(err)}`);
      },
    );
    return () => {
      vigente = false;
    };
  }, [api, punto.torre, punto.piso, acc.lista, leerEstados]);
  const delPiso = useMemo(() => conEstados(puntosDelPiso(punto, puntos), estadosPuntos), [punto, puntos, estadosPuntos]);
  const limitesMapa = useMemo(() => limitesDe(delPiso), [delPiso]);
  // The floor's calibrated plan covers this point; when it misses it, the map reads the plan from the model instead.
  const fondoCubre = useMemo(() => {
    if (!fondo?.vista.calibracion) return false;
    return !fondoNoCubre({ ancho: fondo.vista.ancho, alto: fondo.vista.alto, calibracion: fondo.vista.calibracion }, delPiso, punto.id);
  }, [fondo, delPiso, punto.id]);
  // The point's actions on the floor map: where the person placed them, else worked out from the photo
  // against the loaded model (the same spot the 3D viewer gives them), never outside the map.
  const [accionesMapa, setAccionesMapa] = useState<AccionMapa[]>([]);
  const posiciones = useRef(new Map<string, Vec3>());
  const listaAcciones = acc.lista;
  useEffect(() => {
    const vigentes = listaAcciones.filter((a) => !a.anulada);
    let vivo = true;
    (async () => {
      const tripode: Vec3 = [punto.x, punto.y, punto.z];
      const faltan = rumboVigente !== null && vigentes.some((a) => a.plantaX === null || a.plantaY === null);
      const cajas = faltan && viewer && lector ? await lector.cajasCerca(viewer, tripode, 16, () => {}).catch(() => []) : [];
      if (!vivo) return;
      const nuevas = new Map<string, Vec3>();
      setAccionesMapa(
        vigentes.map((a) => {
          const pos = posicionDeAccion(tripode, rumboVigente, a, cajas, limitesMapa);
          nuevas.set(a.id, pos);
          const [x, y] = pos;
          return {
            id: a.id,
            version: a.version,
            x,
            y,
            color: a.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[a.prioridad],
            detalle: `${a.titulo} · ${NOMBRE_ESTADO_ACCION[a.estado]}`,
            ubicada: a.plantaX !== null && a.plantaY !== null,
            movible: puedeEditar && a.permiso === "todo",
          };
        }),
      );
      posiciones.current = nuevas;
    })();
    return () => {
      vivo = false;
    };
  }, [listaAcciones, rumboVigente, punto.x, punto.y, punto.z, viewer, lector, puedeEditar, limitesMapa]);
  /**
   * An action's pin dropped on the floor map: that spot (inside the map) and the photo's pin turned to
   * look at it at the same height, saved together; then the actions are read again.
   */
  async function ubicarDesdeMapa(id: string, version: number, planta: { x: number; y: number }) {
    const tripode: Vec3 = [punto.x, punto.y, punto.z];
    const s = sitioDesdeMapa(tripode, rumboVigente, planta, posiciones.current.get(id)?.[2] ?? punto.z, limitesMapa);
    const r = await api.ubicarAccion(id, version, { planta: s.planta, ...(s.yaw !== null && s.pitch !== null ? { yaw: s.yaw, pitch: s.pitch } : {}) });
    setVersionAcciones((v) => v + 1);
    return r;
  }
  /** The photo's pin moved: the map's spot follows (same distance in the new direction, inside the map). */
  async function moverEnFoto(id: string, version: number, p: { yaw: number; pitch: number }) {
    const a = listaAcciones.find((x) => x.id === id);
    const actual = a && a.plantaX !== null && a.plantaY !== null ? { x: a.plantaX, y: a.plantaY } : null;
    const planta = plantaDesdeFoto([punto.x, punto.y, punto.z], rumboVigente, p.yaw, actual, limitesMapa);
    const r = await api.ubicarAccion(id, version, { yaw: p.yaw, pitch: p.pitch, ...(actual ? { planta } : {}) });
    setVersionAcciones((v) => v + 1);
    return r;
  }
  /** An action's pin dropped on the floor map here: saved, or the error text. */
  async function moverAccion(id: string, version: number, planta: { x: number; y: number }): Promise<string | null> {
    try {
      await ubicarDesdeMapa(id, version, planta);
      return null;
    } catch (err) {
      if ((err as { code?: string } | null)?.code === "version-conflict") setVersionAcciones((v) => v + 1);
      return message(err);
    }
  }
  const datosMapa = useMemo<DatosMapa | null>(
    () =>
      limitesMapa
        ? {
            titulo: `${punto.torre} · ${punto.piso}`,
            actualId: punto.id,
            rumbo: rumboVigente,
            puntos: delPiso,
            limites: limitesMapa,
            plano: plano ?? null,
            fondo: fondo?.vista.calibracion ? { url: fondo.url, blob: fondo.blob, ancho: fondo.vista.ancho, alto: fondo.vista.alto, calibracion: fondo.vista.calibracion } : null,
            acciones: accionesMapa,
          }
        : null,
    [limitesMapa, punto.torre, punto.piso, punto.id, rumboVigente, delPiso, plano, fondo, accionesMapa],
  );
  const paraComparar = (f: FotoLista) => {
    const c = capturaDe(f.capturaId);
    return { id: f.capturaId, url: f.url, fecha: f.fecha, giro: c?.giroGrados ?? 0, giroPor: c?.giroPor ?? null, giroEn: c?.giroEn ?? null };
  };

  async function recargar(): Promise<CapturaVista[] | null> {
    try {
      const lista = await api.capturas(punto.id);
      setCapturas(lista);
      return lista;
    } catch (err) {
      setError(message(err));
      return null;
    }
  }

  function soltarMemoria() {
    for (const f of enMemoria.current.values()) URL.revokeObjectURL(f.url);
    enMemoria.current.clear();
  }

  useEffect(() => {
    setCapturas(null);
    setVista(null);
    setPareja(null);
    setComparadas(null);
    setError("");
    soltarMemoria();
    recargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punto.id]);

  // Opening the point: arriving from another point, the date closest to the photo it came from, looking the same
  // way; otherwise its newest photo (09-12-2026: the photo is always there, under the tabs).
  useEffect(() => {
    if (!capturas || entradaUsada.current) return;
    entradaUsada.current = true;
    const c = entrada ? capturaMasCercana(capturas, entrada.fecha) : fotoMasReciente(capturas);
    if (c) ver(c, entrada?.vista);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturas]);

  // Actions asked from the full screen tab (it has no Trimble session): done here, then this list follows.
  useEffect(() => {
    alPedirAccionDesdePantalla((op, datos) => atenderAccion(op, datos));
    return () => alPedirAccionDesdePantalla(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, punto.id]);

  /** An action asked from a full screen tab (single photo or comparison): done here; this list follows. */
  async function atenderAccion(op: string, datos: unknown): Promise<{ resultado?: unknown; error?: string; codigo?: string }> {
      try {
        const o = (datos ?? {}) as { id?: string; cambios?: CambiosAccion; version?: number; motivo?: string; planta?: { x: number; y: number } | null; yaw?: number; pitch?: number };
        let resultado: unknown;
        if (op === "listar") resultado = await api.acciones(punto.id);
        else if (op === "miembros") resultado = await api.miembros();
        else if (op === "crear") resultado = await api.crearAccion(punto.id, datos as NuevaAccion);
        else if (op === "editar" && o.id && o.cambios) resultado = await api.editarAccion(o.id, o.cambios);
        else if (op === "anular" && o.id && typeof o.version === "number") resultado = await api.anularAccion(o.id, o.version, o.motivo ?? "");
        else if (op === "ubicar" && o.id && typeof o.version === "number" && o.planta) resultado = await acciones.current!.ubicarDesdeMapa(o.id, o.version, o.planta);
        else if (op === "mover" && o.id && typeof o.version === "number" && typeof o.yaw === "number" && typeof o.pitch === "number") resultado = await acciones.current!.moverEnFoto(o.id, o.version, { yaw: o.yaw, pitch: o.pitch });
        else return { error: "Pedido no válido." };
        if (op !== "listar" && op !== "miembros" && op !== "ubicar" && op !== "mover") setVersionAcciones((v) => v + 1);
        return { resultado };
      } catch (err) {
        return { error: message(err), codigo: (err as { code?: string } | null)?.code };
      }
  }

  // A neighbour clicked in the full screen tab walks from this point; a date chosen there opens.
  useEffect(() => {
    alPedirPuntoDesdePantalla((id, v) => acciones.current?.irA(id, v));
    alPedirFechaDesdePantalla((id, v) => acciones.current?.verDesdePantalla(id, v));
    alElegirElementoDesdePantalla((clave) => acciones.current?.elegirElemento(clave, "pantalla"));
    return () => {
      alPedirPuntoDesdePantalla(null);
      alPedirFechaDesdePantalla(null);
      alElegirElementoDesdePantalla(null);
    };
  }, []);

  useEffect(
    () => () => {
      soltarMemoria();
      for (const limpiar of [...pantallas.current]) limpiar();
    },
    [],
  );

  /** The photo of a capture, from memory or downloaded from the CDE (through the server). */
  async function obtener(c: CapturaVista, avisar: (texto: string) => void): Promise<FotoLista> {
    const guardada = enMemoria.current.get(c.id);
    if (guardada) {
      enMemoria.current.delete(c.id);
      enMemoria.current.set(c.id, guardada);
      return guardada;
    }
    if (!c.foto || c.foto.estado !== "en_cde") throw new Error("La foto todavía no está en Trimble Connect.");
    avisar("Descargando…");
    const blob = await api.foto(c.foto.id, (n, t) => avisar(t ? `Descargando ${Math.round((100 * n) / t)} % de ${megas(t)}…` : `Descargando ${megas(n)}…`));
    avisar("Preparando la foto…");
    const url = await urlParaVisor(blob, c.foto.ancho);
    const fecha = fmtFechaHora(c.tomadaEn);
    const foto: FotoLista = { capturaId: c.id, url, blob, ancho: c.foto.ancho, tomadaEn: c.tomadaEn, fecha, titulo: `${punto.codigo} · ${fecha}` };
    enMemoria.current.set(c.id, foto);
    // Drop the oldest photos nobody is looking at.
    for (const [id, f] of enMemoria.current) {
      if (enMemoria.current.size <= MAX_EN_MEMORIA) break;
      if (id === c.id || activas.current.includes(id)) continue;
      URL.revokeObjectURL(f.url);
      enMemoria.current.delete(id);
    }
    return foto;
  }

  /** Opens a date's photo; `llegada` = where to look when arriving from another point. */
  async function ver(c: CapturaVista, llegada?: VistaFoto) {
    if (!c.foto || c.foto.estado !== "en_cde" || cargando) return;
    setError("");
    setPareja(null);
    setComparadas(null);
    cancelarCalibracion();
    setCargando({ id: c.id, texto: "Descargando…" });
    try {
      const foto = await obtener(c, (texto) => setCargando({ id: c.id, texto }));
      // A highlighted element: the photo opens looking at it (arriving from another point keeps that view).
      const marca = !llegada && activo ? marcas?.find((m) => m.clave === activo) : undefined;
      setVistaAbrir(llegada ?? (marca ? { ...limitarMirada(marca.etiqueta), zoom: 0 } : undefined));
      setVista(foto);
    } catch (err) {
      setError(message(err));
    } finally {
      setCargando(null);
    }
  }

  // The two photos of the comparison, each time the pair changes.
  useEffect(() => {
    if (!pareja || !capturas) return;
    const a = capturas.find((c) => c.id === pareja.antesId);
    const d = capturas.find((c) => c.id === pareja.despuesId);
    if (!a || !d) return;
    let cancelado = false;
    setError("");
    (async () => {
      try {
        const antes = await obtener(a, (t) => !cancelado && setProgreso(`Foto «antes»: ${t}`));
        const despues = await obtener(d, (t) => !cancelado && setProgreso(`Foto «después»: ${t}`));
        if (!cancelado) setComparadas({ antes, despues });
      } catch (err) {
        if (!cancelado) setError(message(err));
      } finally {
        if (!cancelado) setProgreso("");
      }
    })();
    return () => {
      cancelado = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pareja?.antesId, pareja?.despuesId]);

  function comparar() {
    const p = capturas ? parejaInicial(capturas) : null;
    if (!p) return;
    cancelarCalibracion();
    setVista(null);
    division.current = 50;
    camara.current = undefined;
    setPareja(p);
  }

  function cerrarComparacion() {
    setPareja(null);
    setComparadas(null);
    setProgreso("");
  }

  /**
   * Opens a tab of its own and hands it the photos already downloaded. The tab has no Trimble
   * session, so it asks this panel to save an alignment; the panel listens until the tab closes.
   */
  function abrirPantalla(datos: Record<string, unknown>) {
    const ventana = window.open("/inspeccion-360/pantalla", "_blank");
    if (!ventana) return setError("El navegador bloqueó la ventana nueva: permita ventanas emergentes para trimble-docs.vercel.app.");
    const origen = window.location.origin;
    let entregado = false;
    const alMensaje = async (ev: MessageEvent) => {
      if (ev.source !== ventana || ev.origin !== origen) return;
      const d = ev.data as { tipo?: string; pedido?: unknown; capturaId?: unknown; giro?: unknown; anterior?: unknown; enPantalla?: unknown } | null;
      if (d?.tipo === "i360-listo" && !entregado) {
        entregado = true;
        ventana.postMessage(datos, origen);
      } else if (d?.tipo === "i360-accion" && typeof d.pedido === "number" && typeof (d as { op?: unknown }).op === "string") {
        // An action asked from the comparison tab: done here, the answer goes back.
        const r = (await acciones.current?.atenderAccion((d as { op: string }).op, (d as { datos?: unknown }).datos)) ?? { error: "El panel ya no muestra este punto." };
        if (!ventana.closed) ventana.postMessage({ tipo: "i360-accion-hecha", pedido: d.pedido, ...r }, origen);
      } else if (d?.tipo === "i360-ir-a-punto" && typeof (d as { puntoId?: unknown }).puntoId === "string") {
        // A point clicked on the comparison tab's map: the panel walks there.
        acciones.current?.irA((d as { puntoId: string }).puntoId);
      } else if (d?.tipo === "i360-guardar-giro" && typeof d.pedido === "number" && typeof d.capturaId === "string" && typeof d.giro === "number" && typeof d.anterior === "number") {
        const r = await acciones.current?.guardarDesdePantalla(d.capturaId, d.giro, d.anterior);
        if (r && !ventana.closed) ventana.postMessage({ tipo: "i360-giro-guardado", pedido: d.pedido, ...r }, origen);
      } else if (d?.tipo === "i360-pedir-foto" && typeof d.pedido === "number" && typeof d.capturaId === "string") {
        // Another date chosen in the comparison tab: download it here and hand it over.
        const pedido = d.pedido;
        const enPantalla = Array.isArray(d.enPantalla) ? d.enPantalla.filter((x): x is string => typeof x === "string").slice(0, 2) : [];
        const avance = (texto: string) => !ventana.closed && ventana.postMessage({ tipo: "i360-avance", pedido, texto }, origen);
        const r = await acciones.current?.fotoParaPantalla(d.capturaId, enPantalla, avance);
        if (r && !ventana.closed) ventana.postMessage({ tipo: "i360-foto-pedida", pedido, ...r }, origen);
      }
    };
    window.addEventListener("message", alMensaje);
    ventanasComparar.current.add(ventana);
    const limpiar = () => {
      window.removeEventListener("message", alMensaje);
      clearInterval(revisar);
      pantallas.current.delete(limpiar);
      ventanasComparar.current.delete(ventana);
    };
    const revisar = setInterval(() => ventana.closed && limpiar(), 5000);
    pantallas.current.add(limpiar);
  }

  /** An alignment saved from the full screen tab: the server's answer and the turn now saved. */
  async function guardarDesdePantalla(capturaId: string, giro: number, anterior: number) {
    let error = "";
    let codigo: string | undefined;
    let guardada: CapturaVista | undefined;
    try {
      guardada = await api.alinear(capturaId, giro, anterior);
    } catch (err) {
      error = message(err);
      codigo = (err as { code?: string } | null)?.code;
    }
    const actual = (await recargar())?.find((c) => c.id === capturaId) ?? guardada;
    return { error, codigo, guardado: actual ? { giro: actual.giroGrados, giroPor: actual.giroPor, giroEn: actual.giroEn } : null };
  }
  /** Walks to a neighbouring point (or back): its closest date opens looking the same way in the model. */
  function irA(puntoId: string, desde?: VistaFoto) {
    const destino = puntos.find((p) => p.id === puntoId);
    // From the photo, or from the comparison (the «después» date, looking where the comparison looks).
    const desdeFoto = vista ?? comparadas?.despues ?? null;
    if (!destino || !desdeFoto) return;
    const v = desde ?? (vista ? camaraFoto.current : camara.current);
    cancelarCalibracion();
    alIrAPunto(puntoId, {
      fecha: desdeFoto.tomadaEn,
      vista: v ? { yaw: yawEquivalente(v.yaw, punto.rumboGrados, destino.rumboGrados), pitch: 0, zoom: v.zoom } : undefined,
      volver: { puntoId: punto.id, codigo: punto.codigo },
    });
  }
  /** A date chosen in the comparison tab: its photo (downloaded here) and the point's dates now. */
  async function fotoParaPantalla(capturaId: string, enPantalla: string[], avance: (texto: string) => void) {
    const c = capturaDe(capturaId);
    if (!c) return { error: "Esa foto ya no está en la lista del punto en el panel: abra de nuevo la comparación desde el panel." };
    try {
      const f = await obtener(c, avance);
      return { lado: ladoParaPantalla(f), fechas: opcionesFecha(capturas ?? [], [capturaId, ...enPantalla]) };
    } catch (err) {
      return { error: message(err) };
    }
  }

  /**
   * A date chosen in the single photo tab: it opens here too and the tab follows, as with any photo
   * opened here; with a comparison open here, it only goes to the tab.
   */
  async function verDesdePantalla(capturaId: string, vistaTab?: VistaFoto) {
    const c = capturaDe(capturaId);
    if (!c?.foto || c.foto.estado !== "en_cde") return avisarPantallaFoto("Esa fecha ya no tiene la foto disponible en el panel.", true);
    const avisar = (texto: string) => {
      setCargando({ id: c.id, texto });
      avisarPantallaFoto(texto, false);
    };
    try {
      const foto = await obtener(c, avisar);
      if (pareja || vista?.capturaId === foto.capturaId) enviarAPantallaFoto(datosPantallaFoto(foto, vistaTab));
      else {
        cancelarCalibracion();
        setVistaAbrir(vistaTab);
        setVista(foto);
      }
    } catch (err) {
      avisarPantallaFoto(message(err), true);
    } finally {
      setCargando(null);
    }
  }
  acciones.current = { guardarDesdePantalla, irA, fotoParaPantalla, verDesdePantalla, atenderAccion, ubicarDesdeMapa, moverEnFoto, elegirElemento };

  // A click on an element in the 3D model shows «Elementos (IA)», where the selection is read: not for the
  // selection the sheet opened with, nor while the rumbo or the floor's plan is calibrated with clicks there.
  const ocupado3D = useRef(false);
  ocupado3D.current = Boolean(calib) || editandoPlano;
  const seleccionAlAbrir = useRef(seleccion);
  useEffect(() => {
    if (seleccion === seleccionAlAbrir.current || !haySeleccion(seleccion) || ocupado3D.current) return;
    irAPestana("elementos");
  }, [seleccion]);

  // ------------------------------------------------ the «Acciones» tab
  // An action asked from the tab before its photo was open: the photo turns to it once its pin is there.
  const porMirar = useRef<string | null>(null);
  useEffect(() => {
    const id = porMirar.current;
    if (!id || !(vista || comparadas) || !pinesEnFoto?.some((m) => m.id === id)) return;
    porMirar.current = null;
    mirarAccion(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, comparadas, pinesEnFoto]);
  // The photo is above the tabs: bring it into view when an action is asked from a long list.
  const fotoRef = useRef<HTMLDivElement>(null);
  const verFoto = () => fotoRef.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  /** The newest photo of the point that opens (not cancelled), or undefined. */
  const fotoAbrible = fotoMasReciente(capturas ?? []) ?? undefined;
  /** «Ver en la foto» / «Abrir» of an action: to the photo (the action's date when none is open), turned to its pin. */
  function verAccionEnFoto(id: string, abrir: boolean) {
    const a = acc.lista.find((x) => x.id === id);
    if (!a) return;
    verFoto();
    setAccionSel(id);
    if (abrir) acc.alElegirAccion(id);
    if (vista || comparadas) return mirarAccion(id);
    const propia = capturaDe(a.capturaId);
    const destino = propia?.foto?.estado === "en_cde" && propia.estado !== "subiendo" ? propia : fotoAbrible;
    if (!destino) return setError("La foto de esa acción no está disponible.");
    porMirar.current = id;
    ver(destino);
  }
  /** «Nueva acción en la foto»: to the photo (the newest date when none is open), waiting for the click. */
  function nuevaAccion() {
    verFoto();
    acc.ubicar();
    if (!vista && !comparadas && fotoAbrible) ver(fotoAbrible);
  }

  // The action chosen, under the photo: what it is, how far from the tripod, and its buttons.
  const accionElegida = accionSel ? acc.lista.find((a) => a.id === accionSel && !a.anulada) ?? null : null;
  const sitioElegida = accionElegida ? posiciones.current.get(accionElegida.id) : undefined;
  const colorElegida = accionElegida ? (accionElegida.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[accionElegida.prioridad]) : "";
  const tiraAccion = accionElegida && (
    <div role="status" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4, padding: "5px 8px", border: `1px solid ${colorElegida}`, borderRadius: 6, fontSize: 12, background: "#fff" }}>
      <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: colorElegida, flex: "none" }} />
      <span style={{ flex: "1 1 160px", minWidth: 0 }}>
        <b>{accionElegida.titulo}</b> · {NOMBRE_ESTADO_ACCION[accionElegida.estado]}
        {sitioElegida ? ` · a ${distanciaAlTripode([punto.x, punto.y, punto.z], sitioElegida).toLocaleString("es-CO")} m del trípode` : ""}
      </span>
      <button style={boton} onClick={() => mirarAccion(accionElegida.id)} title="Girar la foto hasta la acción">
        👁 Mirar aquí
      </button>
      <button style={boton} onClick={() => acc.alElegirAccion(accionElegida.id)} title="Abrir la acción para verla o editarla">
        Abrir
      </button>
      <button style={boton} onClick={() => setAccionSel(null)} aria-label="Quitar la selección" title="Quitar la selección">
        ×
      </button>
    </div>
  );

  /** What the single photo full screen tab shows: the photo, its turn, the neighbours and «Volver». */
  function datosPantallaFoto(f: FotoLista, vistaTab: VistaFoto | undefined) {
    return {
      tipo: "i360-foto",
      capturaId: f.capturaId,
      blob: f.blob,
      ancho: f.ancho,
      titulo: f.titulo,
      giro: giroGuardado(f.capturaId),
      marcadores,
      vista: vistaTab,
      volver: volver ? { puntoId: volver.puntoId, etiqueta: `Volver a ${volver.codigo}` } : null,
      fechas: opcionesFecha(capturas ?? [], [f.capturaId]),
      mapa: datosMapa,
      acciones: { puedeCrear: puedeEditar, version: versionAcciones },
      // Fase 3: the elements drawn on the photo, the highlighted one and the last turn toward it.
      elementos: marcasVisibles ?? [],
      resaltado: marcaActiva ? { clave: marcaActiva.clave, color: colorActivo } : null,
      mirar: mirarPantalla,
    };
  }

  function pantallaCompleta() {
    if (!vista) return;
    const e = abrirPantallaFoto(datosPantallaFoto(vista, camaraFoto.current));
    if (e) setError(e);
  }

  // The full screen tab follows the photo open here (another date, another point, new neighbours).
  useEffect(() => {
    if (vista && pantallaFotoAbierta()) enviarAPantallaFoto(datosPantallaFoto(vista, vistaAbrir));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vista, vistaAbrir, marcadores, capturas, datosMapa, versionAcciones, marcasVisibles, marcaActiva, colorActivo, mirarPantalla]);

  // Fase 3: the comparison tabs show the highlighted element on both photos and turn to it with the panel.
  useEffect(() => {
    const datos = { tipo: "i360-elemento", elemento: marcaActiva ? { marca: marcaActiva, color: colorActivo } : null, mirar: mirarPantalla };
    for (const w of ventanasComparar.current) if (!w.closed) w.postMessage(datos, window.location.origin);
  }, [marcaActiva, colorActivo, mirarPantalla]);

  // The plan of the floor, read from the loaded models when a photo or a comparison is open.
  const mostrarMapa = Boolean(vista || pareja);

  useEffect(() => {
    // The plan read from the model only when the floor has no calibrated background plan (or it misses the point).
    if (fondo === undefined || fondoCubre) return;
    if (!mostrarMapa || !viewer || !lector || !limitesMapa || plano !== undefined) return;
    let vivo = true;
    setLeyendoPlano("Leyendo el plano del piso…");
    lector
      .planta(viewer, punto.z - punto.alturaM, limitesMapa, (t) => vivo && setLeyendoPlano(t))
      .then(
        (p) => vivo && setPlano(p),
        () => vivo && setPlano(null),
      )
      .finally(() => vivo && setLeyendoPlano(""));
    return () => {
      vivo = false;
    };
  }, [mostrarMapa, viewer, lector, limitesMapa, plano, punto.z, punto.alturaM, fondo, fondoCubre]);

  // The comparison tabs follow the map (the plan arrives after they open).
  useEffect(() => {
    if (!datosMapa) return;
    for (const w of ventanasComparar.current) if (!w.closed) w.postMessage({ tipo: "i360-mapa", mapa: datosMapa }, window.location.origin);
  }, [datosMapa]);

  function empezarCalibracion() {
    setError("");
    setCalib({ paso: "foto" });
  }

  function cancelarCalibracion() {
    if (calib?.paso === "modelo") alCancelarClicModelo?.();
    setCalib(null);
  }

  /** Step 1 done (the element clicked in the photo): wait for the same element in the model. */
  async function clicCalibracion(p: { yaw: number; pitch: number }) {
    if (!alPedirClicModelo) return;
    setCalib({ paso: "modelo", ...p });
    const lugar = await alPedirClicModelo();
    if (!lugar) return setCalib((c) => (c?.paso === "modelo" ? null : c));
    const distancia = distanciaHorizontal(punto, lugar);
    if (distancia < 0.5) {
      setError("Ese elemento del modelo está a menos de 0,5 m del trípode: elija uno más lejano (puerta, columna, esquina de un muro).");
      return setCalib({ paso: "foto" });
    }
    setError("");
    setCalib({ paso: "confirmar", ...p, rumbo: rumboDesdeCalibracion(p.yaw, azimutEntre(punto, lugar)), distancia: Math.round(distancia * 10) / 10 });
  }

  async function guardarRumbo() {
    if (calib?.paso !== "confirmar") return;
    setGuardandoRumbo(true);
    try {
      await api.editarPunto(punto.id, { version: punto.version, rumboGrados: calib.rumbo });
      setCalib(null);
      alCambiar();
    } catch (err) {
      setError(message(err));
    } finally {
      setGuardandoRumbo(false);
    }
  }

  /** One side of the comparison as the tab gets it: the photo, its saved turn and the turn shown here. */
  function ladoParaPantalla(f: FotoLista) {
    const c = capturaDe(f.capturaId);
    const giro = c?.giroGrados ?? 0;
    return { id: f.capturaId, blob: f.blob, ancho: f.ancho, fecha: f.fecha, giro, giroPor: c?.giroPor ?? null, giroEn: c?.giroEn ?? null, giroVisto: girosVistos.current[f.capturaId] ?? giro };
  }

  function pantallaCompletaComparar() {
    if (!comparadas) return;
    abrirPantalla({
      tipo: "i360-comparar",
      titulo: `${punto.codigo} · ${comparadas.antes.fecha} → ${comparadas.despues.fecha}`,
      codigo: punto.codigo,
      fechas: opcionesFecha(capturas ?? [], [comparadas.antes.capturaId, comparadas.despues.capturaId]),
      antes: ladoParaPantalla(comparadas.antes),
      despues: ladoParaPantalla(comparadas.despues),
      division: division.current,
      vista: camara.current,
      puedeAlinear: puedeEditar,
      mapa: datosMapa,
      acciones: { puedeCrear: puedeEditar, version: versionAcciones },
      elemento: marcaActiva ? { marca: marcaActiva, color: colorActivo } : null,
      mirar: mirarPantalla,
    });
  }

  /** Saves a photo's turn for everyone and reloads the dates (also after a refusal, to show the saved turn). */
  async function guardarGiro(capturaId: string, giro: number, anterior: number) {
    try {
      await api.alinear(capturaId, giro, anterior);
    } finally {
      await recargar();
    }
  }

  // «Validar foto» (bloque 17): the photo being confirmed, and its optional note.
  const [validando, setValidando] = useState<string | null>(null);
  const [notaValidacion, setNotaValidacion] = useState("");
  async function validarFoto(c: CapturaVista) {
    setCargando({ id: c.id, texto: "Validando la foto…" });
    try {
      await api.validarFoto(c.id, notaValidacion.trim());
      setValidando(null);
      setNotaValidacion("");
      await recargar();
      alCambiar();
    } catch (err) {
      setError(message(err));
    } finally {
      setCargando(null);
    }
  }

  async function reintentar(c: CapturaVista) {
    if (!c.foto) return;
    setCargando({ id: c.id, texto: "Reintentando el paso a Trimble Connect…" });
    try {
      await api.confirmar(c.foto.id);
      await recargar();
      alCambiar();
    } catch (err) {
      setError(message(err));
    } finally {
      setCargando(null);
    }
  }

  async function anular(c: CapturaVista) {
    try {
      await api.anular(c.id, motivo);
      setAnulando(null);
      setMotivo("");
      if (pareja && (pareja.antesId === c.id || pareja.despuesId === c.id)) cerrarComparacion();
      await recargar();
      alCambiar();
    } catch (err) {
      setError(message(err));
    }
  }

  const dato = (etiqueta: string, valor: string) => (
    <div style={fila}>
      <span style={{ color: "var(--tc-gray-500)", minWidth: 92 }}>{etiqueta}</span>
      <span style={{ wordBreak: "break-word" }}>{valor || "—"}</span>
    </div>
  );

  const elegir = (lado: "antes" | "despues") => (
    <label style={{ flex: "1 1 140px", fontSize: 12 }}>
      <span style={{ display: "block", fontWeight: 600, color: lado === "antes" ? COLOR_ANTES : COLOR_DESPUES, marginBottom: 2 }}>{lado === "antes" ? "Antes" : "Después"}</span>
      <select
        value={pareja ? (lado === "antes" ? pareja.antesId : pareja.despuesId) : ""}
        onChange={(e) => pareja && setPareja(lado === "antes" ? { ...pareja, antesId: e.target.value } : { ...pareja, despuesId: e.target.value })}
        style={{ ...baseInput, width: "100%", fontSize: 12 }}
      >
        {comparables.map((c) => {
          const actual = pareja && (lado === "antes" ? pareja.antesId : pareja.despuesId) === c.id;
          return (
            <option key={c.id} value={c.id} disabled={!actual && !!pareja && !puedeSer(lado, c, pareja, comparables)}>
              {fmtFechaHora(c.tomadaEn)}
            </option>
          );
        })}
      </select>
    </label>
  );

  // ‹ › on the photo's sides: the point's previous / next date; on top, the date and «N de M» (09-12-2026).
  const fotoAntes = vista ? fotoVecina(capturas ?? [], vista.capturaId, -1) : null;
  const fotoDespues = vista ? fotoVecina(capturas ?? [], vista.capturaId, 1) : null;
  const flecha = (lado: "antes" | "despues") => {
    const c = lado === "antes" ? fotoAntes : fotoDespues;
    const activa = Boolean(c) && !cargando && !calib;
    const texto = c ? `${lado === "antes" ? "Foto anterior" : "Foto siguiente"}: ${fmtFechaHora(c.tomadaEn)}` : lado === "antes" ? "No hay fotos anteriores" : "Es la foto más reciente";
    return (
      <button
        type="button"
        onClick={() => c && ver(c)}
        disabled={!activa}
        aria-label={texto}
        title={texto}
        style={{ position: "absolute", top: "50%", ...(lado === "antes" ? { left: 6 } : { right: 6 }), transform: "translateY(-50%)", zIndex: 35, width: 30, height: 46, padding: 0, borderRadius: 6, border: "1px solid rgba(255,255,255,.75)", background: "rgba(38,50,56,.72)", color: "#fff", fontSize: 24, lineHeight: "40px", cursor: activa ? "pointer" : "default", opacity: c ? 1 : 0.3, fontFamily: "inherit" }}
      >
        {lado === "antes" ? "‹" : "›"}
      </button>
    );
  };
  const posicion = vista ? posicionFoto(capturas ?? [], vista.capturaId) : null;
  const rotuloFecha = vista && (
    <span style={{ position: "absolute", top: 6, left: "50%", transform: "translateX(-50%)", zIndex: 35, maxWidth: "70%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", background: "rgba(38,50,56,.8)", color: "#fff", fontSize: 11.5, padding: "2px 9px", borderRadius: 10, pointerEvents: "none" }}>
      {cargando ? `${fmtFechaHora(capturaDe(cargando.id)?.tomadaEn ?? "")} · ${cargando.texto}` : `${vista.fecha}${posicion ? ` · ${posicion.numero} de ${posicion.total}` : ""}`}
    </span>
  );
  // «✦ IA» on the photo's top left corner: the photo was already reviewed with AI (09-12-2026, the owner's request).
  const revisionFoto = vista && !cargando ? (revisionesIA[vista.capturaId] ?? null) : null;
  const insigniaIA = revisionFoto && (
    <span style={{ position: "absolute", top: 6, left: 6, zIndex: 36 }}>
      <InsigniaIA
        revision={revisionFoto}
        sobreFoto
        alClic={() => {
          irAPestana("elementos");
          setAbrirIA((n) => n + 1);
        }}
      />
    </span>
  );
  const cuentaAcc = cuentaAcciones(contarAcciones(acc.lista));
  const nPendientesIA = pendientesIA.length;
  const pestanas: { id: PestanaFicha; texto: string; cuenta: number | null; color: string; titulo: string }[] = [
    { id: "foto", texto: "360° y Mapa", cuenta: null, color: "", titulo: "La foto 360° de cada fecha, la comparación de fechas y el mapa del piso" },
    {
      id: "elementos",
      texto: "Elementos (IA)",
      cuenta: elementosPunto.length || null,
      color: nPendientesIA ? VIOLETA : pestana === "elementos" ? AZUL : "#9AA0A6",
      titulo: nPendientesIA ? `${nPendientesIA} ${nPendientesIA === 1 ? "propuesta" : "propuestas"} de la IA por revisar` : "Los elementos del modelo que ve este punto y el análisis con IA",
    },
    {
      id: "acciones",
      texto: "Acciones",
      cuenta: cuentaAcc?.numero ?? null,
      color: cuentaAcc?.alerta ? "#EF6C00" : "#9AA0A6",
      titulo: cuentaAcc?.alerta ? `${cuentaAcc.numero} ${cuentaAcc.numero === 1 ? "acción abierta o en proceso" : "acciones abiertas o en proceso"}` : "Las acciones marcadas en las fotos de este punto",
    },
  ];
  /** Left and right arrows move between the tabs (the tab list's keyboard). */
  const teclaPestana = (ev: React.KeyboardEvent) => {
    if (ev.key !== "ArrowRight" && ev.key !== "ArrowLeft") return;
    const i = PESTANAS_FICHA.indexOf(pestana);
    const p = PESTANAS_FICHA[(i + (ev.key === "ArrowRight" ? 1 : PESTANAS_FICHA.length - 1)) % PESTANAS_FICHA.length];
    irAPestana(p);
    document.getElementById(`tab-${p}`)?.focus();
  };

  return (
    <div>
      <button style={{ ...linkButton, padding: "4px 0", fontSize: 12 }} onClick={alVolver}>← Todos los puntos</button>
      <h2 style={{ fontSize: 15, margin: "2px 0 2px", color: C.header }}>{punto.codigo}</h2>
      <div style={{ fontSize: 12, color: "var(--tc-gray-600)", marginBottom: 6 }}>
        {[`${punto.torre} · ${punto.piso}`, punto.unidad, punto.espacio, `trípode ${punto.alturaM.toFixed(2)} m`].filter(Boolean).join(" · ")}
      </div>
      {punto.estado === "inactivo" && <Notice kind="warning" style={{ marginBottom: 6 }}>Punto inactivo: {punto.motivo}</Notice>}
      {!modeloCargado && <Notice kind="info" style={{ marginBottom: 6 }}>El modelo de este punto no está cargado en el visor: cárguelo para ver el ícono.</Notice>}

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button style={boton} onClick={alIrAlPunto} title="Pone la cámara del visor en el punto, a la altura del trípode">Ir al punto</button>
        {puedeEditar && punto.estado === "activo" && !subiendo && <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={() => setSubiendo(true)}>Subir foto 360</button>}
        {puedeEditar && !editando && <button style={boton} onClick={() => setEditando(true)}>✎ Editar</button>}
        {!editando && (
          <button
            style={verDatos ? { ...boton, borderColor: AZUL, color: AZUL, background: "#E6F1FB" } : boton}
            onClick={() => setVerDatos((v) => !v)}
            aria-pressed={verDatos}
            aria-expanded={verDatos}
            title="Coordenadas, altura del trípode, rumbo y quién creó el punto"
          >
            ⓘ Datos
          </button>
        )}
      </div>

      {verDatos && !editando && (
        <div style={{ marginTop: 6 }}>
          {dato("Torre / piso", `${punto.torre} · ${punto.piso}`)}
          {dato("Unidad", punto.unidad)}
          {dato("Espacio", punto.espacio)}
          {dato("Zona", punto.zona)}
          {dato("Referencia", punto.referenciaFisica)}
          {dato("Coordenadas", `x ${punto.x.toFixed(3)} · y ${punto.y.toFixed(3)} · z ${punto.z.toFixed(3)} m`)}
          {dato("Altura trípode", `${punto.alturaM.toFixed(2)} m`)}
          {dato("Rumbo", punto.rumboGrados === null ? "sin calibrar" : `${punto.rumboGrados.toFixed(1)}°`)}
          {dato("Creado", `${fmtFecha(punto.creado)} por ${punto.creadoPorNombre || punto.creadoPor}`)}
        </div>
      )}
      {editando && (
        <div style={{ marginTop: 6 }}>
          <EditarPunto api={api} punto={punto} alGuardar={() => { setEditando(false); alCambiar(); }} alCancelar={() => setEditando(false)} />
        </div>
      )}

      {subiendo && (
        <SubirFoto
          api={api}
          punto={punto}
          alCancelar={() => setSubiendo(false)}
          alTerminar={async () => {
            setSubiendo(false);
            const l = await recargar();
            alCambiar();
            // The photo just uploaded (the newest) opens under the tabs.
            const nueva = l ? fotoMasReciente(l) : null;
            if (nueva) ver(nueva);
          }}
        />
      )}

      {elementoActivo && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10, padding: "4px 8px", border: `1px solid ${colorActivo}`, borderRadius: 4, background: `${colorActivo}0F`, fontSize: 12 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: colorActivo, flex: "none" }} />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={`IFCGUID ${elementoActivo.guid}`}>
            Resaltado: <b>{numeroActivo}. {elementoActivo.nombre || nombreClase(elementoActivo.clase)}</b>
            {pendienteActivo ? " · propuesta de la IA sin validar" : ""}
          </span>
          <button style={boton} onClick={() => elegirElemento(elementoActivo ? claveRef(elementoActivo) : "")} title="Volver a mirarlo en el modelo 3D y en la foto">
            Mirar
          </button>
          <button style={boton} onClick={() => setActivo(null)} title="Quitar el resaltado: el elemento vuelve a su color">
            ✕
          </button>
        </div>
      )}

      {error && <Notice kind="error" style={{ marginTop: 8 }}>{error}</Notice>}

      <div role="tablist" aria-label="Partes del punto" onKeyDown={teclaPestana} style={{ display: "flex", gap: 2, marginTop: 10, borderBottom: "1px solid var(--tc-gray-200)", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "thin" }}>
        {pestanas.map((t) => {
          const on = pestana === t.id;
          return (
            <button
              key={t.id}
              id={`tab-${t.id}`}
              role="tab"
              aria-selected={on}
              aria-controls={`ficha-${t.id}`}
              tabIndex={on ? 0 : -1}
              title={t.titulo}
              onClick={() => irAPestana(t.id)}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 10px 6px", border: "none", borderBottom: `3px solid ${on ? AZUL : "transparent"}`, background: "transparent", color: on ? AZUL : "var(--tc-gray-700)", fontWeight: on ? 600 : 400, fontSize: 13, whiteSpace: "nowrap", cursor: "pointer", fontFamily: "inherit" }}
            >
              {t.texto}
              {t.cuenta !== null && (
                <span style={{ minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: t.color, color: "#fff", fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                  {t.cuenta.toLocaleString("es-CO")}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* The 360° photo (or the comparison) under the tabs: seen from all three (09-12-2026). */}
      <div ref={fotoRef} style={{ marginTop: 8, scrollMarginTop: 8 }}>
        {vista && !pareja && (
          <>
          {volver && (
            <button style={{ ...boton, marginBottom: 4, borderColor: "#EF6C00", color: "#EF6C00" }} onClick={() => irA(volver.puntoId)} title="Volver al punto de donde vino, en la fecha más cercana">
              ← Volver a {volver.codigo}
            </button>
          )}
          <Visor360
            url={vista.url}
            titulo={vista.titulo}
            giro={giroGuardado(vista.capturaId)}
            vista={vistaAbrir}
            marcadores={marcadores}
            alElegirMarcador={(id) => irA(id)}
            alClicFoto={calib?.paso === "foto" ? clicCalibracion : acc.alClicFoto}
            marcaCalibracion={calib && calib.paso !== "foto" ? { yaw: calib.yaw, pitch: calib.pitch } : null}
            alMoverCamara={(v) => {
              camaraFoto.current = v;
              canal.emitir(v);
            }}
            elementos={marcasVisibles}
            alElegirElemento={(clave) => elegirElemento(clave, "foto")}
            elementoResaltado={activo ? { clave: activo, color: colorActivo } : null}
            acciones={acc.marcas}
            alElegirAccion={elegirEnFoto}
            accionResaltada={accionSel}
            mirar={mirar}
            pinCursor={acc.pinCursor && calib?.paso !== "foto"}
          >
            {!calib && acc.capa}
            {flecha("antes")}
            {flecha("despues")}
            {rotuloFecha}
            {insigniaIA}
          </Visor360>
          {tiraAccion}
          {calib && (
            <div style={{ marginTop: 6, padding: 8, border: "1px solid #ff8a80", borderRadius: 6, background: "#fff5f5", fontSize: 12 }}>
              <b>Calibrar rumbo</b>
              {calib.paso === "foto" && (
                <p style={{ margin: "4px 0" }}>
                  1 de 2 · Haga clic en la foto sobre un elemento que también esté en el modelo 3D: el canto de una puerta, una columna, la esquina de un muro. Puede girar la foto antes de hacer clic.
                </p>
              )}
              {calib.paso === "modelo" && <p style={{ margin: "4px 0" }}>2 de 2 · Ahora haga clic en el modelo 3D, a la derecha, sobre ese mismo elemento.</p>}
              {calib.paso === "confirmar" && (
                <>
                  <p style={{ margin: "4px 0" }}>
                    Rumbo calculado: <b>{calib.rumbo.toLocaleString("es-CO")}°</b> {punto.rumboGrados === null ? "(el punto no tenía rumbo)" : `(antes: ${punto.rumboGrados.toLocaleString("es-CO")}°)`}. Elemento a {calib.distancia.toLocaleString("es-CO")} m del trípode.
                  </p>
                  <p style={{ margin: "4px 0" }}>
                    {marcadores.length
                      ? "Antes de guardar, revise en la foto que los puntos vecinos (círculos naranjas) queden donde estuvieron sus trípodes."
                      : "No hay puntos vecinos con fotos para revisarlo: después de guardar, compruebe con «Ir al punto» que el modelo mire hacia el mismo lado que la foto."}
                  </p>
                </>
              )}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                {calib.paso === "confirmar" && (
                  <button style={{ ...boton, borderColor: C.accept, background: C.accept, color: "#fff", fontWeight: 600 }} onClick={guardarRumbo} disabled={guardandoRumbo}>
                    {guardandoRumbo ? "Guardando…" : "Guardar rumbo"}
                  </button>
                )}
                {calib.paso === "confirmar" && (
                  <button style={boton} onClick={() => setCalib({ paso: "foto" })}>
                    Repetir
                  </button>
                )}
                <button style={boton} onClick={cancelarCalibracion}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
          </>
        )}
        {pareja && (
          <div style={{ border: "1px solid var(--tc-gray-200)", borderRadius: 6, padding: 6, background: "#fbfcfe" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
              {elegir("antes")}
              {elegir("despues")}
            </div>
            {comparadas ? (
              <Comparador360
                antes={paraComparar(comparadas.antes)}
                despues={paraComparar(comparadas.despues)}
                puedeAlinear={puedeEditar}
                alGuardarGiro={guardarGiro}
                alCambiarGiro={(id, g) => (girosVistos.current[id] = g)}
                division={division.current}
                alCambiarDivision={(v) => (division.current = v)}
                acciones={accionesComparadas}
                alElegirAccion={elegirEnFoto}
                accionResaltada={accionSel}
                mirar={mirar}
                elemento={marcaActiva ? { marca: marcaActiva, color: colorActivo } : null}
                alPantallaCompleta={pantallaCompletaComparar}
                mapaVisible={!!datosMapa && verMapa}
                alMapa={datosMapa ? () => setVerMapa((v) => !v) : undefined}
                pinCursor={acc.pinCursor}
                alClicFoto={acc.alClicFoto ? (lado, p) => acc.alClicFoto?.(p, lado === "antes" ? comparadas.antes.capturaId : comparadas.despues.capturaId) : undefined}
                capa={acc.capa}
                alMoverCamara={(v) => {
                  camara.current = v;
                  canal.emitir(v);
                }}
              />
            ) : (
              <div style={{ height: 300, background: "#111", color: "#fff", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, padding: 12, textAlign: "center" }}>
                {progreso || "Preparando la comparación…"}
              </div>
            )}
            {comparadas && progreso && <p style={{ fontSize: 11.5, margin: "4px 0 0" }}>{progreso}</p>}
            {comparadas && tiraAccion}
          </div>
        )}
        {!vista && !pareja && (capturas === null || cargando) && (
          <div style={{ height: 240, background: "#111", color: "#fff", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, padding: 12, textAlign: "center" }}>
            {cargando ? `Foto del ${fmtFechaHora(capturaDe(cargando.id)?.tomadaEn ?? "")} · ${cargando.texto}` : "Buscando las fotos del punto…"}
          </div>
        )}
        {!vista && !pareja && capturas !== null && !cargando && (
          <div style={{ padding: "8px 10px", border: "1px dashed var(--tc-gray-300)", borderRadius: 6, fontSize: 12, color: "var(--tc-gray-600)", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 180px" }}>
              {fotoAbrible
                ? "La foto 360° está cerrada."
                : `Este punto todavía no tiene fotos 360${puedeEditar && punto.estado === "activo" ? ": use «Subir foto 360»." : "."}`}
            </span>
            {fotoAbrible && (
              <button style={boton} onClick={() => ver(fotoAbrible)}>
                Ver la foto del {fmtFecha(fotoAbrible.tomadaEn)}
              </button>
            )}
          </div>
        )}
      </div>

      <div role="tabpanel" id="ficha-foto" aria-labelledby="tab-foto" hidden={pestana !== "foto"}>
        {editandoPlano && (
          <PlanoPiso
            api={api}
            viewer={viewer}
            torre={punto.torre}
            piso={punto.piso}
            pisoZ={punto.z - punto.alturaM}
            puntos={puntosParaCalibrar(punto, puntos)}
            limites={limitesMapa}
            alPedirClicModelo={alPedirClicModelo}
            alCancelarClicModelo={alCancelarClicModelo}
            actual={fondo ? { vista: fondo.vista, url: fondo.url } : null}
            alGuardar={() => {
              setEditandoPlano(false);
              recargarFondo();
            }}
            alCerrar={() => setEditandoPlano(false)}
          />
        )}

        {vista && !pareja && (
          <div style={{ marginTop: 6 }}>
            {datosMapa && (
              <MapaPiso
                datos={datosMapa}
                canal={canal}
                aspecto={1.5}
                alIr={(id) => irA(id)}
                ancho={230}
                estilo={{ marginTop: 4 }}
                cargando={leyendoPlano}
                alMoverAccion={puedeEditar ? moverAccion : undefined}
                alElegirAccion={mirarAccion}
                accionResaltada={accionSel}
                soloLectura={!puedeEditar}
                aviso={errorEstados}
                alReintentar={() => setLeerEstados((n) => n + 1)}
              />
            )}
            {datosMapa && puedeEditar && (
              <button style={{ ...boton, marginTop: 4 }} onClick={() => setEditandoPlano(true)} title="Poner o calibrar el plano de fondo del mapa de este piso">
                🗺 Plano del piso…
              </button>
            )}
            <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
              <button style={boton} onClick={pantallaCompleta}>Pantalla completa ↗</button>
              <button
                style={boton}
                onClick={() => {
                  cancelarCalibracion();
                  setVista(null);
                }}
              >
                Cerrar foto
              </button>
              {puedeEditar && !calib && alPedirClicModelo && (
                <button style={boton} onClick={empezarCalibracion} title="Un clic en la foto y otro en el modelo 3D sobre el mismo elemento">
                  {punto.rumboGrados === null ? "Calibrar rumbo" : "Recalibrar rumbo"}
                </button>
              )}
              {viewer && lector && (
                <button
                  style={verMarcas ? { ...boton, background: "#263238", border: "1px solid #263238", color: "#fff" } : boton}
                  onClick={() => setVerMarcas((v) => !v)}
                  disabled={rumbo === null || Boolean(calib)}
                  aria-pressed={verMarcas}
                  title={rumbo === null ? "Calibre el rumbo del punto para dibujar sus elementos sobre la foto" : "Dibuja sobre la foto los elementos del modelo de este punto, numerados (clic en un número: lo resalta en el modelo 3D y en las listas)"}
                >
                  Elementos en la foto
                </button>
              )}
              {viewer && lector && (
                <button
                  style={boton}
                  onClick={() => setVerVistasIA(true)}
                  disabled={rumbo === null}
                  title={rumbo === null ? "Calibre el rumbo del punto primero" : "Las 8 vistas marcadas que recibirá la IA de esta foto (todavía no se envía nada)"}
                >
                  Vistas para la IA
                </button>
              )}
              {viewer && lector && (
                <button style={boton} onClick={() => irAPestana("elementos")} disabled={Boolean(calib)} title="El análisis con IA de esta foto está en la pestaña «Elementos (IA)»">
                  🤖 Analizar con IA →
                </button>
              )}
            </div>
            {(verMarcas || verVistasIA) && notaMarcas && <p style={{ fontSize: 11.5, margin: "4px 0 0", color: "#8a6d00" }}>{notaMarcas}</p>}
            {verMarcas && !notaMarcas && marcas && marcas.length > 0 && (
              <p style={{ fontSize: 11.5, margin: "4px 0 0", color: "var(--tc-gray-600)" }}>
                Cada elemento del punto se ve con el contorno de su caja y su número (el mismo de la lista de elementos). Toque un número para resaltarlo en el modelo 3D. Si no caen sobre los elementos reales, recalibre el rumbo.
              </p>
            )}
            {verVistasIA && marcas !== null && (
              <VistasIA foto={vista.blob} giro={giroGuardado(vista.capturaId)} marcas={marcas} titulo={vista.titulo} alCerrar={() => setVerVistasIA(false)} />
            )}
            {!calib && (
              <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>
                {punto.rumboGrados === null
                  ? puedeEditar
                    ? "Calibre el rumbo (un clic en la foto y otro en el modelo) para ver en la foto los puntos vecinos y pasar de uno a otro."
                    : "Este punto no tiene el rumbo calibrado: cuando un editor lo calibre, en la foto se verán los puntos vecinos para pasar de uno a otro."
                  : marcadores.length
                    ? "Los círculos naranjas son los puntos vecinos de este piso: haga clic en uno para ir a sus fotos."
                    : "No hay otros puntos con fotos en este piso a menos de 20 m."}
              </p>
            )}
          </div>
        )}

        {pareja && (
          <div style={{ marginTop: 6 }}>
            {comparadas && datosMapa && verMapa && (
              <MapaPiso
                datos={datosMapa}
                canal={canal}
                aspecto={1.5}
                alIr={(id) => irA(id)}
                ancho={230}
                estilo={{ marginTop: 6 }}
                cargando={leyendoPlano}
                alMoverAccion={puedeEditar ? moverAccion : undefined}
                alElegirAccion={mirarAccion}
                accionResaltada={accionSel}
                soloLectura={!puedeEditar}
                aviso={errorEstados}
                alReintentar={() => setLeerEstados((n) => n + 1)}
              />
            )}
            {comparadas && datosMapa && puedeEditar && (
              <button style={{ ...boton, marginTop: 4 }} onClick={() => setEditandoPlano(true)} title="Poner o calibrar el plano de fondo del mapa de este piso">
                🗺 Plano del piso…
              </button>
            )}
            <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>
              Arrastre la barra blanca hacia los lados para ver antes y después. Al mover una foto, la otra gira con ella.
              {puedeEditar
                ? " Si no miran hacia el mismo lado, gire una con «Alinear» y pulse «Guardar alineación»: todas las personas del proyecto las verán alineadas."
                : " Las fotos se ven con la alineación que guardó un editor."}
            </p>
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <button style={boton} onClick={pantallaCompletaComparar} disabled={!comparadas}>Pantalla completa ↗</button>
              <button style={boton} onClick={cerrarComparacion}>Cerrar comparación</button>
            </div>
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "12px 0 4px" }}>
          <h3 style={{ fontSize: 13, margin: 0, flex: 1 }}>Fotos por fecha</h3>
          {comparables.length >= 2 && !pareja && (
            <button style={{ ...boton, borderColor: COLOR_DESPUES, color: COLOR_DESPUES }} onClick={comparar} title="Comparar dos fechas con una barra que se mueve hacia los lados">
              Comparar fechas ⇆
            </button>
          )}
        </div>
        {capturas === null && <p style={{ fontSize: 12 }}>Cargando…</p>}
        {capturas?.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Este punto todavía no tiene fotos.</p>}
        {capturas?.map((c) => {
          const lado = pareja?.antesId === c.id ? "antes" : pareja?.despuesId === c.id ? "despues" : null;
          const elegida = !pareja && vista?.capturaId === c.id;
          const borde = lado === "antes" ? COLOR_ANTES : lado === "despues" ? COLOR_DESPUES : elegida ? "#EF6C00" : "var(--tc-gray-200)";
          const lista = c.foto?.estado === "en_cde" && c.estado !== "subiendo";
          return (
            <div key={c.id} style={{ border: `${lado ? 2 : 1}px solid ${borde}`, borderRadius: 6, padding: 6, marginBottom: 6, background: c.estado === "anulada" ? "#f5f5f5" : "#fff" }}>
              <button onClick={() => ver(c)} disabled={!lista} title={lista ? "Ver la foto 360" : undefined} style={{ display: "flex", gap: 8, width: "100%", border: "none", background: "transparent", padding: 0, cursor: lista ? "pointer" : "default", textAlign: "left", fontFamily: "inherit" }}>
                {c.foto?.miniatura ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.foto.miniatura} alt="" style={{ width: 96, height: 48, objectFit: "cover", borderRadius: 3, opacity: c.estado === "anulada" ? 0.5 : 1 }} />
                ) : (
                  <div style={{ width: 96, height: 48, background: "var(--tc-gray-100)", borderRadius: 3 }} />
                )}
                <div style={{ fontSize: 12, minWidth: 0 }}>
                  <b style={{ fontSize: 13 }}>{fmtFechaHora(c.tomadaEn)}</b>
                  {lado && (
                    <span style={{ marginLeft: 6, background: lado === "antes" ? COLOR_ANTES : COLOR_DESPUES, color: "#fff", fontSize: 10.5, fontWeight: 600, padding: "1px 6px", borderRadius: 3 }}>
                      {lado === "antes" ? "Antes" : "Después"}
                    </span>
                  )}
                  <div style={{ color: "var(--tc-gray-500)" }}>{c.inspectorNombre}</div>
                  {c.estado === "subiendo" && <div style={{ color: "#8a6d00" }}>Subiendo…</div>}
                  {c.estado === "error" && <div style={{ color: "#b3261e" }}>No pasó a Trimble Connect{c.foto?.error ? `: ${c.foto.error}` : ""}</div>}
                  {c.estado === "anulada" && <div style={{ color: "#b3261e" }}>Anulada: {c.motivo}</div>}
                  {c.estado === "lista" &&
                    (c.validadaEn ? (
                      <div style={{ color: "#1e8a44", fontWeight: 600 }} title={c.validacionNota || undefined}>
                        ✓ Validada por {c.validadaPorNombre} el {fmtFechaHora(c.validadaEn)}
                      </div>
                    ) : (
                      <div style={{ color: "#8a6d00" }}>Sin validar: sus estados no cuentan en el avance</div>
                    ))}
                </div>
              </button>
              {c.validadaEn && c.validacionNota && <p style={{ fontSize: 11.5, margin: "4px 0 0", color: "var(--tc-gray-600)" }}>Validación: {c.validacionNota}</p>}
              {c.puedeValidar && (
                <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap", alignItems: "center" }}>
                  {validando === c.id ? (
                    <>
                      <input value={notaValidacion} onChange={(e) => setNotaValidacion(e.target.value)} placeholder="Nota (opcional)" maxLength={1000} style={{ ...baseInput, flex: "1 1 140px", fontSize: 12 }} />
                      <button style={{ ...boton, borderColor: "#1e8a44", color: "#1e8a44" }} onClick={() => validarFoto(c)} disabled={cargando?.id === c.id}>
                        Sí, validar
                      </button>
                      <button style={boton} onClick={() => setValidando(null)}>No</button>
                      <span style={{ fontSize: 11, color: "var(--tc-gray-500)", flexBasis: "100%" }}>La validación no se deshace (la foto se puede anular con su motivo).</span>
                    </>
                  ) : (
                    <button
                      style={{ ...boton, borderColor: "#1e8a44", color: "#1e8a44" }}
                      onClick={() => { setValidando(c.id); setNotaValidacion(""); }}
                      title="Confirmar que la foto es del punto, de la fecha y sirve como evidencia: después se validan los estados de sus elementos"
                    >
                      ✓ Validar foto
                    </button>
                  )}
                </div>
              )}
              {c.observaciones && <p style={{ fontSize: 11.5, margin: "4px 0 0", color: "var(--tc-gray-600)" }}>{c.observaciones}</p>}
              {cargando?.id === c.id && <p style={{ fontSize: 11.5, margin: "4px 0 0" }}>{cargando.texto}</p>}
              {c.puedeAnular && (
                <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                  {c.estado === "error" && <button style={boton} onClick={() => reintentar(c)}>Reintentar</button>}
                  {anulando === c.id ? (
                    <>
                      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo para anular" style={{ ...baseInput, flex: "1 1 140px", fontSize: 12 }} />
                      <button style={boton} onClick={() => anular(c)} disabled={!motivo.trim()}>Anular</button>
                      <button style={boton} onClick={() => setAnulando(null)}>No</button>
                    </>
                  ) : (
                    <button style={{ ...boton, color: "#b3261e" }} onClick={() => { setAnulando(c.id); setMotivo(""); }}>Anular…</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div role="tabpanel" id="ficha-elementos" aria-labelledby="tab-elementos" hidden={pestana !== "elementos"}>
        {!(viewer && lector) && <p style={{ fontSize: 12, color: "var(--tc-gray-600)" }}>Los elementos del modelo se ven con el visor 3D cargado.</p>}
        {viewer && lector && (
          <ElementosPunto
            api={api}
            viewer={viewer}
            lector={lector}
            punto={punto}
            listaAbierta
            puedeEditar={puedeEditar}
            puedeCambiarEstado={esInspector}
            modeloCargado={modeloCargado}
            seleccion={seleccion ?? []}
            alAbrirPunto={(id) => alAbrirPunto?.(id)}
            verEnModelo={Boolean(verEnModelo)}
            alVerEnModelo={(v, l) => alVerEnModelo?.(v, l)}
            coloresActivos={Boolean(coloresActivos)}
            colorPunto={colorPunto}
            versionEstados={versionEstados ?? 0}
            alCambiarEstados={() => alCambiarEstados?.()}
            activo={activo}
            colorActivo={colorActivo}
            alElegir={(e) => elegirElemento(claveRef(e))}
            alSeleccionarEnModelo={(e) => elegirElemento(claveRef(e), "modelo", e)}
            alCambiarElementos={(id, l) => {
              setElementosPunto(l);
              alCambiarElementos?.(id, l);
            }}
          />
        )}

        {vista && !pareja && !calib && viewer && lector && capturaDe(vista.capturaId) && (
          <AnalisisIA
            api={api}
            captura={capturaDe(vista.capturaId)!}
            foto={vista.blob}
            giro={giroGuardado(vista.capturaId)}
            marcas={marcas}
            pedirMarcas={() => setQuiereMarcasIA(true)}
            puedeEditar={puedeEditar}
            esInspector={esInspector}
            rumboCalibrado={rumbo !== null}
            hayElementos={elementosPunto.length > 0}
            alValidar={() => alCambiarEstados?.()}
            anterior={anteriorDe(vista.capturaId)}
            fechaCaptura={(id) => capturaDe(id)?.tomadaEn ?? null}
            activo={activo}
            alElegirElemento={(clave) => elegirElemento(clave)}
            alCambiarPendientes={setPendientesIA}
            elementos={elementosPunto.map((e, i) => ({ clave: claveRef(e), numero: i + 1, nombre: e.nombre || nombreClase(e.clase) }))}
            versionEstados={versionEstados ?? 0}
            alCambiarRevision={(id, r) => setRevisionesIA((m) => (m[id] === r || (m[id] && r && JSON.stringify(m[id]) === JSON.stringify(r)) ? m : { ...m, [id]: r }))}
            abrir={abrirIA}
          />
        )}
        {viewer && lector && !(vista && !pareja && !calib) && (
          <div style={{ marginTop: 10, padding: 8, border: "1px dashed var(--tc-gray-300)", borderRadius: 6, background: "#fff", fontSize: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 180px" }}>
              🤖 <b>Análisis con IA:</b>{" "}
              {calib
                ? "termine la calibración del rumbo para analizar la foto."
                : pareja
                  ? "cierre la comparación y abra una sola fecha para analizarla."
                  : fotoAbrible
                    ? "abra una foto 360° (arriba) para pedir a la IA el estado de los elementos."
                    : "suba una foto 360 del punto para pedir a la IA el estado de los elementos."}
            </span>
            {!calib && !pareja && fotoAbrible && (
              <button style={boton} onClick={() => ver(fotoAbrible)}>
                Ver la foto del {fmtFecha(fotoAbrible.tomadaEn)}
              </button>
            )}
          </div>
        )}
      </div>

      <div role="tabpanel" id="ficha-acciones" aria-labelledby="tab-acciones" hidden={pestana !== "acciones"} style={{ marginTop: 10 }}>
        <AccionesPunto
          lista={acc.lista}
          seleccionada={accionSel}
          puedeCrear={puedeEditar}
          hayFotos={Boolean(fotoAbrible)}
          fechaDe={(id) => {
            const c = capturaDe(id);
            return c ? fmtFecha(c.tomadaEn) : "";
          }}
          alNueva={nuevaAccion}
          alVer={(id) => verAccionEnFoto(id, false)}
          alAbrir={(id) => verAccionEnFoto(id, true)}
          alVerTodas={alVerAcciones ? () => alVerAcciones(punto.id) : undefined}
        />
      </div>
    </div>
  );
}

function EditarPunto({ api, punto, alGuardar, alCancelar }: { api: I360Api; punto: PuntoVista; alGuardar: () => void; alCancelar: () => void }) {
  const [espacio, setEspacio] = useState(punto.espacio);
  const [zona, setZona] = useState(punto.zona);
  const [referencia, setReferencia] = useState(punto.referenciaFisica);
  const [altura, setAltura] = useState(punto.alturaM.toFixed(2));
  const [rumbo, setRumbo] = useState(punto.rumboGrados === null ? "" : String(punto.rumboGrados));
  const [desactivar, setDesactivar] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");

  async function guardar(estado?: "activo" | "inactivo") {
    const h = Number(altura.replace(",", "."));
    const r = rumbo.trim() === "" ? null : Number(rumbo.replace(",", "."));
    if (!Number.isFinite(h) || h < 0.5 || h > 2.5) return setError("La altura del trípode va de 0,50 a 2,50 m.");
    if (r !== null && (!Number.isFinite(r) || r < 0 || r >= 360)) return setError("El rumbo va de 0 a 359,9°.");
    try {
      await api.editarPunto(punto.id, { version: punto.version, espacio, zona, referenciaFisica: referencia, alturaM: h, rumboGrados: r, ...(estado ? { estado, motivo } : {}) });
      alGuardar();
    } catch (err) {
      setError(message(err));
    }
  }

  const campo = (etiqueta: string, valor: string, cambiar: (v: string) => void) => (
    <div style={{ marginTop: 6 }}>
      <label style={{ ...labelStyle, fontSize: 12, marginBottom: 2 }}>{etiqueta}</label>
      <input value={valor} onChange={(e) => cambiar(e.target.value)} style={{ ...baseInput, width: "100%" }} />
    </div>
  );

  return (
    <div style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: 8, background: "#fbfcfe" }}>
      {campo("Espacio", espacio, setEspacio)}
      {campo("Zona", zona, setZona)}
      {campo("Referencia física", referencia, setReferencia)}
      {campo("Altura trípode (m)", altura, setAltura)}
      {campo("Rumbo (°, antihorario desde el eje X; vacío si no se ha calibrado)", rumbo, setRumbo)}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      {desactivar && (
        <div style={{ marginTop: 6 }}>
          <label style={{ ...labelStyle, fontSize: 12 }}>Motivo para desactivar (el código no se vuelve a usar)</label>
          <input value={motivo} onChange={(e) => setMotivo(e.target.value)} style={{ ...baseInput, width: "100%" }} />
        </div>
      )}
      <div style={{ display: "flex", gap: 6, marginTop: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        {punto.estado === "activo" ? (
          desactivar ? (
            <button style={{ ...boton, color: "#b3261e" }} onClick={() => guardar("inactivo")} disabled={!motivo.trim()}>Desactivar</button>
          ) : (
            <button style={{ ...boton, color: "#b3261e" }} onClick={() => setDesactivar(true)}>Desactivar…</button>
          )
        ) : (
          <button style={boton} onClick={() => guardar("activo")}>Activar</button>
        )}
        <button style={linkButton} onClick={alCancelar}>Cancelar</button>
        <button style={{ ...acceptButton, padding: "5px 12px", fontSize: 13 }} onClick={() => guardar()}>Guardar</button>
      </div>
    </div>
  );
}
