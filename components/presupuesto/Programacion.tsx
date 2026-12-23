"use client";

import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { Resolver, SubpresupuestoCalculado } from "../../lib/presupuesto/calc";
import { fechaCorta } from "../../lib/presupuesto/calendario";
import { exportarExcel, nombreSeguro } from "../../lib/presupuesto/excel";
import { fecha, fmt } from "../../lib/presupuesto/format";
import { calendarioInsumos, calendarioValorizado, cambiarEnlace, conTareas, curvaS, enlazar, leerPredecesoras, programar, reglaDel100, tareasDe, textoPredecesoras } from "../../lib/presupuesto/programacion";
import { anularPaquete, aplicarPaquete, partidasQuitadas, reactivarPaquete, repartoActividad } from "../../lib/presupuesto/paquete";
import { AnuladosDialog, EditorPaquete, HistorialPaquete, ifcDe, ResumenPaquete, TablaImpacto, useElementosPartidas, type BorradorPaquete } from "./PaqueteEdt";
import type { Actividad, Programacion as ProgramacionDoc } from "../../lib/presupuesto/types";
import { marcasBorrador } from "../../lib/presupuesto/borradorIA";
import { tablaCalendarioInsumos, tablaCalendarioValorizado, tablaCurvaS, tablaProgramacion } from "../../lib/presupuesto/reportes";
import { ColumnaMemoria, MAX_DURACION_DIAS, PresupuestoDoc, TareaProgramada } from "../../lib/presupuesto/types";
import { actividadesCandidatas, actividadesDeElementos, asignacionesDe, cuentaElementosPorActividad, cumpleUbicacion, indicadores, Medidor, tareaBaseDe, unirVinculos, type ElementoPropio } from "../../lib/presupuesto/avance";
import { adelantoDias, metradoValidado, type Estados360Response, type VistaActividad } from "../../lib/presupuesto/visorActividad";
import type { ElementoVinculado } from "../../lib/presupuesto/types";
import { sumarDias } from "../../lib/presupuesto/calendario";
import VisorActividad, { type LigarEnVisor, type Simulacion4DProyecto } from "./VisorActividad";
import PartidasDeLoLigado from "./PartidasDeLoLigado";
import { aplicarPartes, claveParte } from "../../lib/presupuesto/partidasActividad";
import type { PartidaPropuesta } from "../../lib/presupuesto/ligarActividad";
import { EVENTO_ELEMENTOS_ACTIVIDAD } from "./useProgramacion";
import BarraReproductor4D from "./BarraReproductor4D";
import { useModo4D, useReproductor4D } from "./useReproductor4D";
import { rangoDeActividades, rangoDePasos } from "../../lib/presupuesto/reproductor4d";
import { esProvisional, filasPorPaso, nombresDePasos, pasosDeSecuencia } from "../../lib/presupuesto/secuencia4d";
import { actividadesEnCurso, estadosEn, fechasDeVinculados, type Estado4D } from "../../lib/presupuesto/simulacion4d";
import { ListaCapturas, TarjetaSincronizada, useCapturas360 } from "./Avance360";
import IaPredecesoras, { tipoPropuesta, type ItemPropuesta } from "./IaPredecesoras";
import ConflictoGuardado, { TEXTOS_PROGRAMACION } from "./ConflictoGuardado";
import { compararProgramacion } from "../../lib/presupuesto/conflictoProgramacion";
import { edtDesdePresupuesto } from "../../lib/presupuesto/edtProgramacion";
import { aplicarSugerencia, textoEnlace, vistaPrevia, type SugerenciaSecuencia } from "../../lib/presupuesto/ia/secuencia";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { AvanceDialog, LineaBaseDialog, ValorGanadoDialog } from "./Avance";
import { CrearEdtDialog, DividirVentana, GrupoPanel, partidasDelPresupuesto, ProgramaIAVentana, ReglaDialog } from "./Edt";
import BarraEdt from "./BarraEdt";
import { renombrar as renombrarEdt } from "../../lib/presupuesto/barraEdt";
import CandidatosBim from "./CandidatosBim";
import { entradaDesdePantalla, vincularPartidasChat, type EstadoModeloCtx } from "../../lib/presupuesto/ia/chatProgramacion";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import { LineaBalanceDialog } from "./LineaBalance";
import Gantt, { COLUMNAS_EXTRA } from "./Gantt";
import MenuDesplegable from "./MenuDesplegable";
import m from "./modus.module.css";
import { CalendarioDialog, CurvaSDialog, DependenciaDialog, EstimarDialog, FechaCampo, InsumosPeriodoDialog, TareaDialog, ValorizadoDialog } from "./ProgramacionDialogs";
import { ConfirmDialog } from "./SimpleDialogs";
import { message, Notice } from "./ui";
import { estirarFin, moverInicio, type ResultadoArrastre } from "../../lib/presupuesto/arrastre";
import { pesoGuardado, type SemaforoProgramacionResponse, type SemaforoTarea } from "../../lib/inspeccion-360/seguimiento";
import { todayIso } from "../../lib/propiedades/values";
import type { useAvance } from "./useAvance";
import type { ElementosPendientes, useProgramacion } from "./useProgramacion";

/** A window of the schedule that the budget screen can open directly (its module tabs). */
export type VentanaProgramacion = "calendario" | "valorizado" | "insumos" | "curva" | "lineaBase" | "avance" | "valorGanado";

type Dialogo =
  | { tipo: "calendario" | "estimar" | "curva" | "valorizado" | "insumos" | "recargar" | "encima" | "lineaBase" | "avance" | "valorGanado" | "balance" }
  | { tipo: "crearEdt" | "regla" | "dividir" }
  | { tipo: "iaEdt"; actividad?: string | null; modelo?: boolean }
  | { tipo: "tarea"; id: string }
  | { tipo: "enlace"; de: string; a: string };

/**
 * The schedule (Gantt) of the budget: its outline gives the tasks, the
 * partidas' metrado and rendimiento their durations, and the user links them
 * and sets the calendar.
 */
export default function Programacion({
  p,
  av,
  api,
  projectId,
  abrirVisor,
  columnas,
  usuario = "",
  doc,
  calculados,
  resolver,
  canEdit,
  projectName,
  presupuestoSinGuardar,
  onVolver,
  onCatalogo,
  abrir,
}: {
  p: ReturnType<typeof useProgramacion>;
  /** The baselines and progress reports (valor ganado). */
  av: ReturnType<typeof useAvance>;
  api: PresupuestoApi;
  projectId: string;
  /** Opens Trimble's 3D viewer (only inside Trimble Connect). */
  abrirVisor?: (params: { modelId?: string; versionId?: string }) => Promise<boolean>;
  /** The columns of the memoria de cantidades (where the elements are: the locations). */
  columnas: ColumnaMemoria[];
  /** Who is using the screen (the server stamps the saved name anyway). */
  usuario?: string;
  doc: PresupuestoDoc;
  calculados: Map<string, SubpresupuestoCalculado>;
  resolver: Resolver;
  canEdit: boolean;
  projectName: string;
  presupuestoSinGuardar: boolean;
  onVolver: () => void;
  /** Opens the project's base partida catalog (with its unit price analyses). */
  onCatalogo?: () => void;
  /** Opens this window on arrival (from the module tabs of the budget screen). */
  abrir?: VentanaProgramacion | null;
}) {
  const { prog, setProg } = p;
  // The AI draft (21-12-2026): the assistant works on a copy; the Gantt shows it until «Autorizar cambios» or «Descartar».
  const [borradorIA, setBorradorIA] = useState<ProgramacionDoc | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [critica, setCritica] = useState(false);
  const [pxDia, setPxDia] = useState(24);
  const [dialogo, setDialogo] = useState<Dialogo | null>(abrir ? { tipo: abrir } : null);
  const [aviso, setAviso] = useState("");
  // What the last dragged bar changed (not saved until «Guardar»).
  const [arrastrado, setArrastrado] = useState("");
  function aplicarArrastre(r: ResultadoArrastre) {
    if (r.ok) {
      const nuevo = r.prog;
      setProg(() => nuevo);
      setAviso("");
      setArrastrado(`${r.texto} Falta guardar.`);
    } else if (r.aviso) {
      setArrastrado("");
      setAviso(r.aviso);
    }
  }
  const [exportando, setExportando] = useState(false);
  const [verBase, setVerBase] = useState(true);
  // Inspección 360°'s traffic light: on unless switched off in this browser (remembered per project).
  const semaforoKey = `programacion.semaforo360.${projectId}`;
  const [verSemaforo, setVerSemaforoState] = useState(() => {
    try {
      return localStorage.getItem(semaforoKey) !== "0";
    } catch {
      return true;
    }
  });
  const setVerSemaforo = (v: boolean) => {
    setVerSemaforoState(v);
    try {
      localStorage.setItem(semaforoKey, v ? "1" : "0");
    } catch {
      /* private mode: just this session */
    }
  };
  // Bumped after the assistant links model elements: the traffic light is read again.
  const [recargaSemaforo, setRecargaSemaforo] = useState(0);
  const [semaforo, setSemaforo] = useState<SemaforoProgramacionResponse | null>(null);
  const [errorSemaforo, setErrorSemaforo] = useState("");
  const lineaBaseId = av.lineaBase?.id ?? null;
  useEffect(() => {
    if (!verSemaforo) return;
    let vivo = true;
    setErrorSemaforo("");
    api
      .semaforoProgramacion(todayIso(), pesoGuardado())
      .then((r) => vivo && setSemaforo(r))
      .catch((e) => vivo && setErrorSemaforo(message(e)));
    return () => {
      vivo = false;
    };
  }, [verSemaforo, api, lineaBaseId, recargaSemaforo]);
  const semaforoMapa = useMemo(
    () => (verSemaforo && semaforo && semaforo.tareas.length ? new Map<string, SemaforoTarea>(semaforo.tareas.map((t) => [t.tareaId, t])) : null),
    [verSemaforo, semaforo],
  );
  // The side panel «Auditoría 3D y Avance 360°» (phase 5): the chosen activity in the 3D viewer.
  const panelKey = `programacion.panel3d.${projectId}`;
  const [panelAbierto, setPanelAbiertoState] = useState(() => {
    try {
      return typeof localStorage === "undefined" || localStorage.getItem(panelKey) !== "0";
    } catch {
      return true;
    }
  });
  const setPanelAbierto = (v: boolean) => {
    setPanelAbiertoState(v);
    try {
      localStorage.setItem(panelKey, v ? "1" : "0");
    } catch {
      // private mode: not remembered
    }
  };
  const [datos360, setDatos360] = useState<Estados360Response | null>(null);
  const [total3d, setTotal3d] = useState<number | null>(null);
  const [pestana3d, setPestana3d] = useState<"modelo" | "capturas" | "historial">("modelo");
  const [verAnulados, setVerAnulados] = useState(false);
  const [nuevoPaq, setNuevoPaq] = useState(false);
  const [previa3d, setPrevia3d] = useState(false);
  // The AI assistant: only «Asistente IA» at the top opens it (in the side panel, instead of its tabs).
  const [asistente, setAsistente] = useState(false);
  const [propuestas, setPropuestas] = useState<ItemPropuesta[]>([]);
  // «Sin vínculo 3D · Filtrar»: only the activities without model elements (and their groups).
  const [soloSinVinculo, setSoloSinVinculo] = useState(false);
  const [vistaSel, setVistaSel] = useState<{ vista: VistaActividad; elementos: ElementoVinculado[]; propios: ElementoPropio[] } | null>(null);
  const capturas = useCapturas360(api, vistaSel?.vista ?? null);
  // The viewer opens with the first chosen activity and then stays (switching activities doesn't reload it).
  const [visorVisto, setVisorVisto] = useState(false);
  // The panel's viewer (the assistant reads the model in it) and a counter to reload after linking.
  const [visorPanel, setVisorPanel] = useState<ViewerAPI | null>(null);
  const [recarga3d, setRecarga3d] = useState(0);
  // What the chat reads of the panel's viewer: closed, empty or the models loaded in it.
  const [modeloChat, setModeloChat] = useState<EstadoModeloCtx>({ estado: "cerrado" });
  // What the assistant just linked (its card goes away once the activity has elements).
  const [notaVinculo, setNotaVinculo] = useState<{ id: string; texto: string } | null>(null);
  useEffect(() => {
    if (!panelAbierto || !api.estados360) return;
    let vivo = true;
    api
      .estados360(todayIso())
      .then((r) => vivo && setDatos360(r))
      .catch((e) => vivo && setDatos360({ fecha: todayIso(), estados: [], puntos: [], aviso: `No se pudieron leer los estados de Inspección 360°: ${message(e)}` }));
    return () => {
      vivo = false;
    };
  }, [panelAbierto, api]);
  // «Más columnas»: end, predecessors, crews, rendimiento, metrado and float (remembered per project).
  const masKey = `programacion.masColumnas.${projectId}`;
  const [masColumnas, setMasColumnasState] = useState(() => {
    try {
      return localStorage.getItem(masKey) === "1";
    } catch {
      return false;
    }
  });
  const setMasColumnas = (v: boolean) => {
    setMasColumnasState(v);
    try {
      localStorage.setItem(masKey, v ? "1" : "0");
    } catch {
      // storage unavailable
    }
  };
  const columnasExtra = useMemo(() => new Set(masColumnas ? COLUMNAS_EXTRA.map((c) => c.key) : []), [masColumnas]);

  const progVista = borradorIA ?? prog;
  const calculo = useMemo(() => {
    if (!progVista) return null;
    try {
      return { res: programar(doc, calculados, progVista), error: "" };
    } catch (err) {
      return { res: null, error: message(err) };
    }
  }, [doc, calculados, progVista]);
  const res = calculo?.res ?? null;
  const marcas = useMemo(() => {
    if (!borradorIA || !prog || !res) return null;
    try {
      return marcasBorrador(programar(doc, calculados, prog).filas, res.filas);
    } catch {
      return null;
    }
  }, [borradorIA, prog, res, doc, calculados]);
  const enBorrador = !!borradorIA;
  const editaGantt = canEdit && !enBorrador;
  /** The model links not saved yet when the AI draft started: «Descartar» goes back to them. */
  const vinculosAlEmpezar = useRef<ElementosPendientes>({});
  function cambiarBorrador(cambio: (x: ProgramacionDoc) => ProgramacionDoc) {
    if (!borradorIA) vinculosAlEmpezar.current = p.vinculosPendientes;
    setBorradorIA((b) => (b ?? prog ? cambio((b ?? prog)!) : b));
  }
  /** The packages of the schedule outside the AI draft («Reemplazar» annuls these and removes the draft's own). */
  const existentesEdt = useMemo(() => new Set((prog?.actividades ?? []).map((a) => a.id)), [prog?.actividades]);
  function descartarBorrador() {
    p.restaurarVinculos(vinculosAlEmpezar.current);
    setBorradorIA(null);
  }
  function cerrarAsistenteEdt() {
    // Nothing changed: no draft left behind.
    setBorradorIA((b) => (b && prog && JSON.stringify(b) === JSON.stringify(prog) ? null : b));
    setDialogo(null);
  }
  function autorizarBorrador() {
    if (!borradorIA) return;
    const b = borradorIA;
    setProg(() => b);
    setBorradorIA(null);
    setAvisoEdt("Cambios del borrador IA autorizados: revise el Gantt y pulse «Guardar» para dejarlos definitivos.");
  }
  const sinVinculo = useMemo(() => new Set(semaforo && verSemaforo ? semaforo.tareas.filter((t) => t.semaforo === "sin_vinculo").map((t) => t.tareaId) : []), [semaforo, verSemaforo]);
  const filtroSinVinculo = soloSinVinculo && sinVinculo.size > 0;
  const visibles = useMemo(() => {
    if (!res) return [];
    let filas = res.filas.filter((f) => !f.ancestros.some((a) => collapsed.has(a)));
    if (filtroSinVinculo) {
      const grupos = new Set(res.filas.filter((f) => sinVinculo.has(f.id)).flatMap((f) => f.ancestros));
      filas = filas.filter((f) => sinVinculo.has(f.id) || grupos.has(f.id));
    }
    return filas;
  }, [res, collapsed, filtroSinVinculo, sinVinculo]);

  // «▶ Simulación 4D» (21-12-2026): the official schedule day by day with the assistant's player;
  // the side panel's viewer shows the whole project (by IFCGUID) while it is on.
  const [sim4d, setSim4d] = useState(false);
  const [pendiente4d, setPendiente4d] = useState<Simulacion4DProyecto["pendiente"]>("transparente");
  const [vinculados4d, setVinculados4d] = useState<ElementoVinculado[] | null>(null);
  /** Elements linked straight to the activities (by IFCGUID), saved on the server. */
  const [propios4d, setPropios4d] = useState<{ actividadId: string; ifcGuid: string; modelId: string }[]>([]);
  const [error4d, setError4d] = useState("");
  /** Every activity of the table (the «3D» column counts their elements). */
  const tareasProy = useMemo(() => (res ? res.filas.filter((f) => f.tipo === "partida" && !f.vacia).map(tareaBaseDe) : []), [res]);
  // «Por secuencia» (22-12-2026): while some activity's duration is provisional (the schedule's 1 day),
  // the player walks steps from the links instead of dates; the Gantt keeps its dates and highlights
  // the step's rows instead of drawing the date line. See secuencia4d.ts.
  const filasProy = useMemo(() => (res ? res.filas.filter((f) => f.tipo === "partida" && !f.vacia) : []), [res]);
  const provisionales4d = useMemo(() => filasProy.filter(esProvisional).length, [filasProy]);
  const modo4d = useModo4D(provisionales4d);
  const porPasos = sim4d && modo4d.modo === "secuencia";
  const pasos4d = useMemo(() => (porPasos ? pasosDeSecuencia(filasProy) : null), [porPasos, filasProy]);
  const nombresPasos4d = useMemo(() => {
    if (!pasos4d || !res) return [];
    const nodos = new Map((prog?.edt ?? []).map((n) => [n.id, n]));
    // A schedule that follows the budget has no EDT: its titles name the steps.
    return nombresDePasos(filasProy, pasos4d, (id) => nodos.get(id) ?? (res.porId.get(id) ? { nombre: res.porId.get(id)!.descripcion } : undefined));
  }, [pasos4d, filasProy, prog?.edt, res]);
  const tareas4d = useMemo(
    () =>
      !sim4d || !res
        ? []
        : pasos4d
          ? filasPorPaso(tareasProy, pasos4d)
          : res.filas.filter((f) => f.tipo === "partida" && !f.vacia && f.inicio && f.fin).map(tareaBaseDe),
    [sim4d, res, pasos4d, tareasProy]
  );
  const rango4d = useMemo(
    () => (!sim4d || !res ? null : pasos4d ? rangoDePasos(nombresPasos4d) : rangoDeActividades(tareas4d, (d) => res.cal.horasDel(d))),
    [sim4d, res, pasos4d, nombresPasos4d, tareas4d]
  );
  const rep4d = useReproductor4D(rango4d);
  // The model elements of the activities — of their partidas, and linked to them by IFCGUID —, read
  // once when the tab opens, for the «3D» column and the 4D (and again if the activities or their
  // partidas change, or links were saved).
  const partidas4d = useMemo(() => [...new Set(tareasProy.flatMap((t) => asignacionesDe(t).map((a) => a.partida)))].sort().join("|"), [tareasProy]);
  const actividades4d = useMemo(() => tareasProy.map((t) => t.id).sort().join("|"), [tareasProy]);
  useEffect(() => {
    setError4d("");
    const ids = partidas4d ? partidas4d.split("|") : [];
    const actividades = actividades4d ? actividades4d.split("|") : [];
    let vivo = true;
    setVinculados4d(null);
    Promise.all([
      ids.length ? api.elementosDe({ itemIds: ids }) : Promise.resolve([]),
      actividades.length && api.elementosDeActividades ? api.elementosDeActividades({ actividadIds: actividades }) : Promise.resolve([]),
    ])
      .then(([l, propios]) => {
        if (!vivo) return;
        setPropios4d(propios);
        setVinculados4d(l);
      })
      .catch((err) => {
        if (!vivo) return;
        setError4d(message(err));
        setPropios4d([]);
        setVinculados4d([]);
      });
    return () => {
      vivo = false;
    };
  }, [partidas4d, actividades4d, api, recarga3d, p.vinculosGuardados]);
  const vinculos4d = useMemo(() => unirVinculos(propios4d, p.vinculosPendientes), [propios4d, p.vinculosPendientes]);
  /** The «3D» column: each activity's elements, by the panel's rule (null while they are read). */
  const cuentas3d = useMemo(
    () => (vinculados4d ? cuentaElementosPorActividad(tareasProy, vinculados4d, vinculos4d) : null),
    [vinculados4d, tareasProy, vinculos4d]
  );
  /** A row's «3D» chip: the side panel on its model (with nothing yet, the panel opens the model to link it). */
  function abrir3d(id: string) {
    setSelectedId(id);
    setPestana3d("modelo");
    setPanelAbierto(true);
  }
  const fechas4d = useMemo(() => fechasDeVinculados(tareas4d, vinculados4d ?? [], vinculos4d), [tareas4d, vinculados4d, vinculos4d]);
  // The elements with dates, one per IFCGUID; kept while the same ones (the viewer loads their models once).
  const lista4d = useMemo(
    () => [...fechas4d].map(([ifcGuid, r]) => ({ ifcGuid, modelId: r.modelId })).sort((a, b) => (a.ifcGuid < b.ifcGuid ? -1 : a.ifcGuid > b.ifcGuid ? 1 : 0)),
    [fechas4d]
  );
  const clave4d = lista4d.map((e) => e.ifcGuid).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const elementos4d = useMemo(() => lista4d, [clave4d]);
  const { estados: estados4d, cuenta: cuenta4d } = useMemo(
    () => (rep4d.fecha && fechas4d.size ? estadosEn(rep4d.fecha, fechas4d) : { estados: new Map<string, Estado4D>(), cuenta: { hecho: 0, curso: 0, pendiente: 0 } }),
    [rep4d.fecha, fechas4d]
  );
  const simulacionPanel = useMemo<Simulacion4DProyecto | null>(
    () => (sim4d && vinculados4d ? { elementos: elementos4d, estados: estados4d, pendiente: pendiente4d } : null),
    [sim4d, vinculados4d, elementos4d, estados4d, pendiente4d]
  );
  const enCurso4d = useMemo(() => actividadesEnCurso(rep4d.fecha, tareas4d, fechas4d), [rep4d.fecha, tareas4d, fechas4d]);
  // By dates the Gantt draws the time line; by sequence it highlights the current step's rows (and their groups).
  const linea4d = useMemo(
    () => (sim4d && !pasos4d ? { rango: rep4d.rango, escuchar: rep4d.escuchar, posicion: rep4d.posicion, irAFecha: rep4d.irAFecha } : null),
    [sim4d, pasos4d, rep4d.rango, rep4d.escuchar, rep4d.posicion, rep4d.irAFecha]
  );
  const paso4dGantt = useMemo(() => {
    if (!pasos4d || !rep4d.rango) return null;
    const n = rep4d.indice + 1;
    const delPaso = filasProy.filter((f) => pasos4d.get(f.id) === n);
    return { actividades: new Set(delPaso.map((f) => f.id)), grupos: new Set(delPaso.flatMap((f) => f.ancestros)), n };
  }, [pasos4d, rep4d.rango, rep4d.indice, filasProy]);
  const notaModo4d = !sim4d
    ? ""
    : pasos4d
      ? provisionales4d > 0
        ? "Las duraciones actuales son provisionales (1 paso por bloque) para validar únicamente el orden constructivo en 3D. El Gantt conserva sus fechas: se resaltan las filas del paso."
        : "Por secuencia cada actividad ocupa un paso, tenga la duración que tenga: sirve para revisar el orden constructivo en 3D. El Gantt conserva sus fechas: se resaltan las filas del paso."
      : provisionales4d > 0
        ? `${provisionales4d.toLocaleString("es-CO")} actividad${provisionales4d === 1 ? "" : "es"} sin duración real cuenta${provisionales4d === 1 ? "" : "n"} 1 día: estas fechas todavía no son reales.`
        : "";
  const aviso4d = error4d
    ? `No se pudieron leer los elementos del modelo: ${error4d}. La línea recorre solo el Gantt.`
    : vinculados4d === null
      ? "Leyendo los elementos del modelo vinculados a las actividades..."
      : !fechas4d.size
        ? "La vista 3D se activará en cuanto se vinculen elementos del modelo a las actividades."
        : `Construidos ${cuenta4d.hecho.toLocaleString("es-CO")} · en ejecución ${cuenta4d.curso.toLocaleString("es-CO")} · por construir ${cuenta4d.pendiente.toLocaleString("es-CO")}${
            enCurso4d.length ? ` · ahora: ${enCurso4d.slice(0, 3).map((t) => `${t.numero} ${t.descripcion}`).join(", ")}${enCurso4d.length > 3 ? "…" : ""}` : ""
          }`;
  const partidas = res ? res.filas.filter((f) => f.tipo === "partida").length : 0;
  // The 100 % rule applies when the schedule has its own activities (EDT).
  const regla = useMemo(() => (prog?.actividades ? reglaDel100(doc, calculados, prog) : null), [doc, calculados, prog]);
  const pendientesRegla = regla ? regla.faltan.length + regla.sobran.length : 0;
  const avisos = (res?.avisos ?? []).filter((a) => !a.startsWith("Regla del 100 %"));
  const escala = pxDia >= 16 ? "dias" : pxDia >= 5 ? "semanas" : "meses";

  // The baseline under the bars and the latest progress report inside them.
  const cortes = av.avance?.cortes ?? [];
  const ultimo = cortes.length ? cortes[cortes.length - 1] : null;
  const fechasBase = useMemo(() => (av.lineaBase ? new Map(av.lineaBase.datos.tareas.map((t) => [t.id, { inicio: t.inicio, fin: t.fin }])) : null), [av.lineaBase]);
  const avancePct = useMemo(() => (ultimo ? new Map(Object.entries(ultimo.partidas).map(([id, a]) => [id, a.pct])) : null), [ultimo]);
  const resumenAvance = useMemo(() => {
    if (!av.lineaBase || !ultimo) return null;
    try {
      return indicadores(new Medidor(av.lineaBase.datos), ultimo);
    } catch {
      return null;
    }
  }, [av.lineaBase, ultimo]);
  /** Why the schedule can't be frozen as a baseline now. */
  const pendienteBase = presupuestoSinGuardar
    ? "Guarda primero el presupuesto: la línea base debe corresponder a lo aprobado y guardado."
    : p.dirty
      ? "Guarda primero la programación: la línea base debe corresponder a lo aprobado y guardado."
      : "";

  // Ctrl+S saves the schedule.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        // Not during the AI draft, like the Guardar button: it would save without the draft.
        if (canEdit && p.dirty && !p.saving && !enBorrador) p.save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, p, enBorrador]);

  /** Changes a task's settings (a partida's, or an activity's); empty settings are dropped. */
  function setTarea(id: string, cambio: (t: TareaProgramada) => TareaProgramada) {
    setProg((x) => {
      const actuales = tareasDe(x);
      const t = cambio({ ...(actuales[id] ?? {}) });
      const tareas = { ...actuales };
      if (Object.keys(t).length) tareas[id] = t;
      else delete tareas[id];
      return conTareas(x, tareas);
    });
  }

  async function exportar() {
    if (!res) return;
    setExportando(true);
    setAviso("");
    try {
      await exportarExcel(
        [
          tablaProgramacion(res, projectName),
          tablaCalendarioValorizado(calendarioValorizado(res, null, "mes"), "Todos los subpresupuestos"),
          tablaCalendarioInsumos(calendarioInsumos(res, resolver, null, "mes"), "Todos los subpresupuestos", "costo"),
          tablaCurvaS(curvaS(res, "mes"), "Todos los subpresupuestos", "mes"),
        ],
        `${nombreSeguro(`Programación ${projectName}`)}.xlsx`
      );
    } catch (err) {
      setAviso(`No se pudo exportar: ${message(err)}`);
    } finally {
      setExportando(false);
    }
  }

  const dis = !canEdit;
  const avisoSemaforo = verSemaforo ? errorSemaforo || semaforo?.aviso || "" : "";
  const filaSel = res && selectedId ? res.porId.get(selectedId) : undefined;
  const actividadSel = useMemo(() => (filaSel && filaSel.tipo === "partida" && !filaSel.vacia ? tareaBaseDe(filaSel) : null), [filaSel]);
  // Phase 4 of the assistant: the chosen activity has no model elements → look for them in the model.
  const infoPartidas = useMemo(() => new Map(partidasDelPresupuesto(doc, calculados).map((p) => [p.id, p])), [doc, calculados]);
  // The chat's «what is on screen» (no prices): the chosen row, the schedule, the free partidas, the calendar and the model.
  async function leerModeloChat(): Promise<EstadoModeloCtx> {
    if (!visorPanel) return { estado: "cerrado" };
    const specs = ((await visorPanel.getModels("loaded").catch(() => [])) ?? []) as { id: string; name?: string }[];
    const r: EstadoModeloCtx = specs.length ? { estado: "cargados", modelos: specs.map((x) => x.name || x.id) } : { estado: "sin-modelos" };
    setModeloChat(r);
    return r;
  }
  useEffect(() => {
    if (!asistente) return;
    if (!visorPanel) {
      setModeloChat({ estado: "cerrado" });
      return;
    }
    let vivo = true;
    const leer = () => {
      void visorPanel
        .getModels("loaded")
        .then((specs) => {
          if (!vivo) return;
          const l = (specs ?? []) as { id: string; name?: string }[];
          setModeloChat((prev) => {
            const nuevo: EstadoModeloCtx = l.length ? { estado: "cargados", modelos: l.map((x) => x.name || x.id) } : { estado: "sin-modelos" };
            return JSON.stringify(prev) === JSON.stringify(nuevo) ? prev : nuevo;
          });
        })
        .catch(() => {});
    };
    leer();
    const t = window.setInterval(leer, 5000);
    return () => {
      vivo = false;
      window.clearInterval(t);
    };
  }, [asistente, visorPanel]);
  const partidasChat = useMemo(() => [...infoPartidas.values()].map((p) => ({ id: p.id, numero: p.numero, descripcion: p.descripcion, unidad: p.unidad, capitulo: p.capitulo })), [infoPartidas]);
  const pantallaChat = useMemo(() => {
    if (!res || !prog) return null;
    // The analysis' crew: its labour resources with a crew count ("1 OFICIAL + 2 AYUDANTE").
    const cuadrillaDe = (item: { componentes: { tipo: string; id: string; cuadrilla: number | null }[] }) =>
      item.componentes
        .filter((c) => c.tipo === "insumo" && c.cuadrilla !== null && c.cuadrilla > 0 && doc.insumos[c.id]?.tipo === "MO")
        .map((c) => `${Math.round(c.cuadrilla! * 100) / 100} ${doc.insumos[c.id].descripcion}`)
        .join(" + ");
    return entradaDesdePantalla({ res, actividades: res.modo === "edt" ? prog.actividades : undefined, partidas: partidasChat, seleccion: filaSel, calendario: prog.calendario, modelo: modeloChat, hoy: todayIso(), cuadrillaDe });
  }, [res, prog, partidasChat, filaSel, modeloChat, doc]);
  // «✓ Vincular partidas» of the chat: into the activity on screen (saved with «Guardar»).
  function vincularDesdeChat(actividadId: string, elegidas: { partida: string; pct: number }[]): string | null {
    if (!prog) return "La programación no está cargada.";
    const r = vincularPartidasChat(prog, actividadId, elegidas, usuario, todayIso());
    if ("error" in r) return r.error;
    setProg(() => r.prog);
    return null;
  }
  const candidatosDe = useMemo(() => {
    if (!res || !filaSel || !actividadSel || !sinVinculo.has(filaSel.id)) return null;
    const padre = filaSel.ancestros[filaSel.ancestros.length - 1];
    const hermanas = res.filas.filter((f) => f.tipo === "partida" && !f.vacia && f.id !== filaSel.id && f.ancestros[f.ancestros.length - 1] === padre && !sinVinculo.has(f.id)).map(tareaBaseDe);
    const ids = [...new Set(asignacionesDe(actividadSel).map((a) => a.partida))];
    const partidas = ids.flatMap((id) => {
      const p = infoPartidas.get(id);
      return p ? [{ id, numero: p.numero, descripcion: p.descripcion, unidad: p.unidad }] : [];
    });
    return partidas.length ? { hermanas, partidas } : null;
  }, [res, filaSel, actividadSel, sinVinculo, infoPartidas]);
  useEffect(() => {
    setTotal3d(null);
    setVistaSel(null);
    if ((actividadSel || sim4d) && panelAbierto) setVisorVisto(true);
  }, [actividadSel, panelAbierto, sim4d]);

  // «Paquete EDT»: the chosen EDT activity (the drawing's package), its budget impact and its editor.
  const [editor, setEditor] = useState<{ original: Actividad; b: BorradorPaquete } | null>(null);
  const [errorEditor, setErrorEditor] = useState("");
  const [guardandoPaq, setGuardandoPaq] = useState(false);
  const [renombrando, setRenombrando] = useState<string | null>(null);
  const [avisoEdt, setAvisoEdt] = useState("");
  // The chosen group (or the chosen package's group): where new packages, splits and the AI proposal start.
  const grupoSel = res?.modo === "edt" && selectedId ? (prog?.edt ?? []).find((n) => n.id === selectedId) ?? null : null;
  const grupoElegido = grupoSel?.id ?? (res?.modo === "edt" && selectedId ? (prog?.actividades ?? []).find((a) => a.id === selectedId)?.nodo ?? null : null);
  const actividadEdt = useMemo(() => (res?.modo === "edt" && selectedId ? (prog?.actividades ?? []).find((a) => a.id === selectedId) ?? null : null), [res, prog, selectedId]);
  const filaDe = useMemo(() => (id: string) => res?.porId.get(id)?.fila, [res]);
  const previaEditor = useMemo(() => {
    if (!editor || !prog || !res) return null;
    const leido = editor.b.predecesoras.trim() ? leerPredecesoras(editor.b.predecesoras, res, editor.original.id, tareasDe(prog)) : { deps: [] };
    const act: Actividad = { ...editor.b.actividad };
    if (!("error" in leido)) {
      if (leido.deps.length) act.predecesoras = leido.deps;
      else delete act.predecesoras;
    }
    let fin: string | null = null;
    let estimacion: number | null = null;
    try {
      const r = programar(doc, calculados, { ...prog, actividades: (prog.actividades ?? []).some((a) => a.id === act.id) ? (prog.actividades ?? []).map((a) => (a.id === act.id ? act : a)) : [...(prog.actividades ?? []), act] });
      const fila = r.porId.get(act.id);
      fin = fila?.fin ?? null;
      estimacion = fila?.estimacion ?? null;
    } catch {
      fin = null;
    }
    return { act, error: "error" in leido ? leido.error : "", fin, estimacion };
  }, [editor, prog, res, doc, calculados]);
  const paqueteVisto = editor ? previaEditor?.act ?? editor.b.actividad : actividadEdt;
  const repartoVisto = useMemo(() => (paqueteVisto && prog ? repartoActividad(paqueteVisto, prog.actividades ?? [], infoPartidas) : null), [paqueteVisto, prog, infoPartidas]);
  const quitadasVistas = editor && paqueteVisto ? partidasQuitadas(editor.original, paqueteVisto).map((q) => ({ ...q, info: infoPartidas.get(q.partida) ?? null })) : [];
  const idsIfc = useMemo(
    () => [...new Set([...(paqueteVisto?.asignaciones ?? []), ...(editor?.original.asignaciones ?? [])].map((x) => x.partida))],
    [paqueteVisto, editor]
  );
  const elementosPaq = useElementosPartidas(api, idsIfc);
  const ubicacionPaq = paqueteVisto ? res?.porId.get(paqueteVisto.id)?.ubicacion : undefined;
  // The package's elements linked to it by hand (saved and not yet): they mark its share of each partida.
  const [propiosPaq, setPropiosPaq] = useState<string[]>([]);
  const idPaq = paqueteVisto?.id ?? null;
  useEffect(() => {
    let vivo = true;
    setPropiosPaq([]);
    if (!idPaq || !api.elementosDeActividades) return;
    api
      .elementosDeActividades({ actividadIds: [idPaq] })
      .then((l) => vivo && setPropiosPaq(l.map((e) => e.ifcGuid)))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [api, idPaq, recarga3d, p.vinculosGuardados]);
  const miosPaq = useMemo(() => new Set([...propiosPaq, ...(idPaq ? p.vinculosPendientes[idPaq] ?? [] : []).map((e) => e.ifcGuid)]), [propiosPaq, idPaq, p.vinculosPendientes]);
  const ifcPaq = (partida: string) => ifcDe(elementosPaq, partida, ubicacionPaq, miosPaq);
  // What the editor's 3D preview shows: the draft package's partidas in its place.
  const tareaPrevia = useMemo(() => {
    if (!editor || !repartoVisto) return null;
    const asignaciones = repartoVisto.filas.map((x) => ({ partida: x.partida, pct: x.pct, costo: x.monto }));
    return { id: editor.original.id, tipo: "partida" as const, costo: repartoVisto.total, asignaciones, ...(ubicacionPaq?.length ? { ubicacion: ubicacionPaq } : {}) };
  }, [editor, repartoVisto, ubicacionPaq]);
  const ifcPrevia = useMemo(() => {
    if (!tareaPrevia) return null;
    if (!tareaPrevia.asignaciones.length) return 0;
    if (!elementosPaq) return null;
    const guids = new Set<string>();
    for (const a of tareaPrevia.asignaciones) for (const e of elementosPaq.get(a.partida) ?? []) if (cumpleUbicacion(e.memoria, ubicacionPaq)) guids.add(e.ifcGuid);
    return guids.size;
  }, [tareaPrevia, elementosPaq, ubicacionPaq]);
  function abrirEditor(a: Actividad, nuevo = false) {
    setErrorEditor("");
    setNuevoPaq(nuevo);
    setAsistente(false);
    setPanelAbierto(true);
    setEditor({ original: a, b: { actividad: structuredClone(a), motivos: {}, predecesoras: textoPredecesoras(a.predecesoras ?? [], filaDe) } });
  }
  /** «+ Paquete EDT»: a new, empty package in the chosen group (or the chosen package's group). */
  function nuevoPaquete() {
    if (!prog || !res) return;
    const nodos = prog.edt ?? [];
    if (res.modo !== "edt" || !nodos.length) {
      setDialogo({ tipo: "crearEdt" });
      return;
    }
    const nodo = nodos.find((n) => n.id === selectedId)?.id ?? actividadEdt?.nodo ?? nodos[0].id;
    abrirEditor({ id: globalThis.crypto.randomUUID(), nodo, nombre: "", asignaciones: [] }, true);
  }
  /** The toolbar's «Anular paquete…»: the chosen package, saved at once. */
  async function anularDe(motivo: string): Promise<string | null> {
    return anularActual(motivo);
  }
  /** Annuls the chosen package with a reason and saves at once; returns an error text or null. */
  async function anularActual(motivo: string): Promise<string | null> {
    if (!prog || !actividadEdt) return "Elija un paquete.";
    const r = anularPaquete(prog, actividadEdt.id, motivo, usuario, todayIso());
    if ("error" in r) return r.error;
    setProg(() => r.prog);
    const ok = await p.save();
    return ok ? null : "No se guardó: lea el aviso de arriba. El paquete sigue anulado en pantalla hasta que guarde o recargue.";
  }
  async function reactivar(id: string): Promise<string | null> {
    if (!prog) return "La programación no está cargada.";
    const r = reactivarPaquete(prog, id, usuario, todayIso());
    if ("error" in r) return r.error;
    setProg(() => r.prog);
    const ok = await p.save();
    if (ok) setSelectedId(id);
    return ok ? null : "No se guardó: lea el aviso de arriba.";
  }
  async function aplicarEditor() {
    if (!editor || !prog || !previaEditor) return;
    if (previaEditor.error) {
      setErrorEditor(previaEditor.error);
      return;
    }
    const r = aplicarPaquete(prog, { ...previaEditor.act, nombre: previaEditor.act.nombre.trim() }, editor.b.motivos, usuario, todayIso());
    if ("error" in r) {
      setErrorEditor(r.error);
      return;
    }
    setErrorEditor("");
    setProg(() => r.prog);
    setGuardandoPaq(true);
    const ok = await p.save();
    setGuardandoPaq(false);
    if (ok) {
      setSelectedId(editor.original.id);
      setEditor(null);
    } else setErrorEditor("No se guardó: lea el aviso de arriba. Sus cambios siguen en pantalla.");
  }
  const alVista = useMemo(() => (vista: VistaActividad, elementos: ElementoVinculado[], propios: ElementoPropio[]) => setVistaSel({ vista, elementos, propios }), []);
  /** The chosen activity's elements linked to it and not saved yet (the panel counts them). */
  const pendientesSel = actividadSel ? p.vinculosPendientes[actividadSel.id] : undefined;

  // «＋ Ligar» / «− Quitar» in the panel's viewer (22-12-2026, phase 1): written at once, like
  // «＋ Vincular» in the budget, when the activity is saved; a new one keeps them until «Guardar».
  const sinLigarEnBorrador = "Autorice o descarte el borrador IA antes de ligar elementos del modelo.";
  async function ligarEnActividad(actividadId: string, nombre: string, anadir: ElementoPropio[]): Promise<string> {
    const n = anadir.length.toLocaleString("es-CO");
    if (p.actividadGuardada(actividadId) && api.guardarElementosActividad) {
      await api.guardarElementosActividad(actividadId, anadir, []);
      p.avisarVinculos();
      return `Se ligaron ${n} elemento(s) a «${nombre}» y quedaron guardados.`;
    }
    window.dispatchEvent(new CustomEvent<ElementosPendientes>(EVENTO_ELEMENTOS_ACTIVIDAD, { detail: { [actividadId]: anadir } }));
    return `Se ligaron ${n} elemento(s) a «${nombre}». La actividad todavía no está guardada: quedan ligados al pulsar «Guardar».`;
  }
  async function quitarDeActividad(actividadId: string, nombre: string, guids: string[]): Promise<string> {
    const fuera = new Set(guids);
    const pend = p.vinculosPendientes[actividadId] ?? [];
    if (pend.some((e) => fuera.has(e.ifcGuid))) p.restaurarVinculos({ ...p.vinculosPendientes, [actividadId]: pend.filter((e) => !fuera.has(e.ifcGuid)) });
    if (p.actividadGuardada(actividadId) && api.guardarElementosActividad) {
      await api.guardarElementosActividad(actividadId, [], guids);
      p.avisarVinculos();
    }
    return `Se quitaron ${guids.length.toLocaleString("es-CO")} elemento(s) de «${nombre}».`;
  }
  const ligarPanel: LigarEnVisor | undefined =
    actividadEdt && canEdit
      ? {
          onLigar: (anadir) => ligarEnActividad(actividadEdt.id, actividadEdt.nombre, anadir),
          onQuitar: (guids) => quitarDeActividad(actividadEdt.id, actividadEdt.nombre, guids),
          bloqueado: enBorrador ? sinLigarEnBorrador : null,
        }
      : undefined;
  /** The partidas the person ticked under the viewer, with the % their linked elements make up. */
  function agregarPartidas(actividadId: string, elegidas: PartidaPropuesta[]) {
    const partes = elegidas.map((x) => ({ actividadId, partida: x.partida, pct: x.pct, actual: x.actual }));
    setProg((x) => aplicarPartes(x, partes, new Set(partes.map(claveParte))).prog);
  }

  // From the model to the Gantt (22-12-2026, phase 3): an element picked in the panel's viewer
  // selects its activity, opens its groups and brings its row and bar into view.
  const [enfoque, setEnfoque] = useState<{ id: string; n: number } | null>(null);
  const [delModelo, setDelModelo] = useState<{ ids: string[]; seleccionados: number; texto?: string } | null>(null);
  const seqModelo = useRef(0);
  function enfocarFila(id: string) {
    const f = res?.porId.get(id);
    if (!f) return;
    setCollapsed((c) => {
      if (!f.ancestros.some((a) => c.has(a))) return c;
      const n = new Set(c);
      for (const a of f.ancestros) n.delete(a);
      return n;
    });
    if (filtroSinVinculo && !sinVinculo.has(id)) setSoloSinVinculo(false);
    setSelectedId(id);
    setEnfoque((e) => ({ id, n: (e?.n ?? 0) + 1 }));
  }
  async function alSeleccionarModelo({ guids, seleccionados }: { guids: string[]; seleccionados: number }) {
    // The assistant selects its own candidates in the viewer: those clicks are not for the Gantt.
    if (asistente || !res) return;
    const turno = ++seqModelo.current;
    if (!guids.length) {
      setDelModelo({ ids: [], seleccionados, texto: "No se pudo leer el IFCGUID de lo seleccionado en el modelo: no se puede buscar su actividad." });
      return;
    }
    try {
      const [partidas, propios] = await Promise.all([
        api.elementosDe({ ifcGuids: guids }),
        api.elementosDeActividades ? api.elementosDeActividades({ ifcGuids: guids }) : Promise.resolve([]),
      ]);
      if (turno !== seqModelo.current) return;
      const tareas = res.filas.filter((f) => f.tipo === "partida" && !f.vacia).map(tareaBaseDe);
      // An activity without a place takes only its linked elements of a partida once it has some:
      // it needs all its links and all those partidas' elements to decide.
      const itemIds = [...new Set(partidas.map((e) => e.itemId))];
      const candidatas = actividadesCandidatas(tareas, itemIds);
      const [todos, deCandidatas] = candidatas.length
        ? await Promise.all([
            api.elementosDe({ itemIds }),
            api.elementosDeActividades ? api.elementosDeActividades({ actividadIds: candidatas }) : Promise.resolve([]),
          ])
        : [partidas, []];
      if (turno !== seqModelo.current) return;
      const ids = actividadesDeElementos(tareas, guids, todos, unirVinculos([...propios, ...deCandidatas], p.vinculosPendientes));
      setDelModelo({ ids, seleccionados });
      // The activity on screen already has it: stay there (to «− Quitar» it, or see the others in the strip).
      if (ids.length && !(selectedId && ids.includes(selectedId))) enfocarFila(ids[0]);
    } catch (err) {
      if (turno === seqModelo.current) setDelModelo({ ids: [], seleccionados, texto: `No se pudo buscar la actividad de lo seleccionado: ${message(err)}` });
    }
  }
  // The synced card's figures: ahead/behind today against the schedule, and the validated quantity.
  const sinc = useMemo(() => {
    if (!vistaSel || !filaSel || !actividadSel || !res || !prog) return null;
    const horaFinHoy = res.cal.horaDe(sumarDias(todayIso(), 1));
    return {
      adelanto: adelantoDias(filaSel, vistaSel.vista.pct, horaFinHoy, prog.calendario.jornada || 8),
      metrado: metradoValidado(actividadSel, vistaSel.elementos, datos360?.estados ?? [], 50, vistaSel.propios),
    };
  }, [vistaSel, filaSel, actividadSel, res, prog, datos360]);
  // Someone else saved meanwhile: what they changed, task by task, against what is on screen.
  const comparacion = useMemo(() => {
    if (!p.conflicto || !prog) return null;
    const nombre = (id: string) => {
      const f = res?.porId.get(id);
      return f ? `${f.numero} ${f.descripcion}`.trim() : null;
    };
    return compararProgramacion(p.conflicto.base, prog, p.conflicto.suya, nombre, (id) => res?.porId.get(id)?.numero || "?");
  }, [p.conflicto, prog, res]);
  // Nothing saved yet: the empty state until the person chooses how to start.
  const [seguirPresupuesto, setSeguirPresupuesto] = useState(false);
  const vacia = p.nueva && !p.dirty && !seguirPresupuesto && !prog?.edt;
  function primerPaquete() {
    const id = globalThis.crypto.randomUUID();
    setProg((x) => ({ ...x, edt: [{ id, padre: null, nombre: "GRUPO 1", responsable: "", ubicacion: [] }], actividades: [] }));
    setSelectedId(id);
  }
  // % done of an activity: the last progress report, or what is validated in 360° photos.
  const avanceDe = useMemo(
    () => (id: string): number | null => {
      const a = avancePct?.get(id) ?? null;
      const v = semaforo?.tareas.find((t) => t.tareaId === id)?.pct ?? null;
      return a === null && v === null ? null : Math.max(a ?? 0, v ?? 0);
    },
    [avancePct, semaforo],
  );
  // What each pending suggestion would do to its activity (the card and the dashed bar on the Gantt).
  const previas = useMemo(() => {
    const out = new Map<number, ReturnType<typeof vistaPrevia>>();
    if (!prog || !res) return out;
    const tareas = tareasDe(prog);
    const recalcular = (t: Record<string, TareaProgramada>) => programar(doc, calculados, conTareas(prog, t));
    propuestas.forEach((x, i) => {
      if (x.estado === "pendiente") out.set(i, vistaPrevia(tareas, res, x.s, recalcular, avanceDe(x.s.actividad)));
    });
    return out;
  }, [propuestas, prog, res, doc, calculados, avanceDe]);
  const pendientesIa = propuestas.filter((x) => x.estado === "pendiente" && x.s.accion !== "aviso").length;
  const fantasmas = useMemo(() => {
    const out = new Map<string, { inicio: string; fin: string; texto: string }>();
    if (!asistente) return out;
    propuestas.forEach((x, i) => {
      const v = previas.get(i);
      if (!v || !("antes" in v) || out.has(x.s.actividad)) return;
      const que = x.s.accion === "cuadrillas" ? `${x.s.cuadrillas} cuadrillas` : `${tipoPropuesta(x.s)} ${textoEnlace(x.s)}`;
      out.set(x.s.actividad, { inicio: v.despues.inicio, fin: v.despues.fin, texto: `Propuesta ${i + 1} de la IA (sin aplicar): ${que}` });
    });
    return out;
  }, [asistente, propuestas, previas]);
  // The assistant: an applied suggestion changes the schedule on screen (then «Guardar»); a started activity keeps its start.
  function aplicarSugerenciaIA(s: SugerenciaSecuencia): string | null {
    if (!prog || !res) return "La programación todavía no está lista.";
    const previa = vistaPrevia(tareasDe(prog), res, s, (t) => programar(doc, calculados, conTareas(prog, t)), avanceDe(s.actividad));
    if (previa && "error" in previa) return previa.error;
    const r = aplicarSugerencia(tareasDe(prog), res, s);
    if ("error" in r) return r.error;
    setProg((x) => conTareas(x, r.tareas));
    setSelectedId(s.actividad);
    return null;
  }
  async function abrirPunto360(titulo: string, elementos: { modelId: string; guid: string }[], modelId: string) {
    if (!api.pedirPunto360 || !abrirVisor) throw new Error("Esto solo funciona dentro de Trimble Connect.");
    await api.pedirPunto360({ titulo, elementos });
    if (!(await abrirVisor({ modelId }))) throw new Error("No se pudo abrir el visor 3D: ábralo y abra el panel Inspección 360°, el punto queda pedido por 30 minutos.");
  }
  const hayAvisos = !!(p.saveError || presupuestoSinGuardar || avisos.length || aviso || av.loadError || (critica && res) || avisoSemaforo || (arrastrado && p.dirty));

  return (
    <div className={m.raiz}>
      {/* Module tabs, the same as on the budget screen */}
      <nav className={m.modulos} aria-label="Módulos del presupuesto">
        <button type="button" className={m.modulo} onClick={onVolver}>
          Presupuesto
        </button>
        <button type="button" className={m.moduloActivo} aria-current="page">
          Programación (Gantt)
        </button>
        <MenuDesplegable
          etiqueta="Calendarios y Recursos"
          className={m.modulo}
          alinear="izq"
          opciones={[
            { texto: "Calendario laboral", detalle: "Días y horas de trabajo, festivos", onClick: () => setDialogo({ tipo: "calendario" }), disabled: !prog },
            { texto: "Calendario valorizado", detalle: "Costo de la obra por periodo", onClick: () => setDialogo({ tipo: "valorizado" }), disabled: !res },
            { texto: "Calendario de insumos", detalle: "Cantidades de insumos por periodo", onClick: () => setDialogo({ tipo: "insumos" }), disabled: !res },
          ]}
        />
        <MenuDesplegable
          etiqueta="Control y Valor Ganado (EVM)"
          className={m.modulo}
          alinear="izq"
          opciones={[
            { texto: "Línea base", detalle: "Congelar el plan para medir contra él", onClick: () => setDialogo({ tipo: "lineaBase" }), disabled: !res || !!av.loadError },
            { texto: `Avance${av.dirty ? " •" : ""}`, detalle: "Cortes de avance de obra", onClick: () => setDialogo({ tipo: "avance" }), disabled: !res || !av.avance },
            { texto: "Valor ganado", detalle: "CPI, SPI y proyección", onClick: () => setDialogo({ tipo: "valorGanado" }), disabled: !av.avance },
            { texto: "Curva S", onClick: () => setDialogo({ tipo: "curva" }), disabled: !res },
          ]}
        />
        <div className={m.modulosDer}>
          <span className={m.proyecto} title={projectName}>
            {projectName}
          </span>
          <MenuDesplegable
            etiqueta="⚙ Catálogos y Ajustes"
            opciones={[
              { texto: "Jornada y festivos", detalle: "Calendario laboral: horas por día y festivos de Colombia", onClick: () => setDialogo({ tipo: "calendario" }), disabled: !prog },
              { texto: "Duraciones desde rendimientos", detalle: "Metrado ÷ (rendimiento × cuadrillas)", onClick: () => setDialogo({ tipo: "estimar" }), disabled: !res },
              { texto: "Línea de balance", detalle: "Avance por ubicación (con EDT)", onClick: () => setDialogo({ tipo: "balance" }), disabled: !res || res.modo !== "edt" },
              { texto: "Exportar a Excel", detalle: "Programación, calendarios y curva S", onClick: exportar, disabled: !res || exportando, separar: true },
            ]}
          />
        </div>
      </nav>

      {/* Status and actions */}
      <div className={m.estado}>
        <div className={`${m.chipEstado} ${m.num}`}>
          {p.dirty ? (
            <span className={m.sinGuardar}>Cambios sin guardar</span>
          ) : p.meta.updatedAt ? (
            <span>
              Guardada el {fecha(p.meta.updatedAt)}
              {p.meta.updatedBy ? ` por ${p.meta.updatedBy}` : ""}
            </span>
          ) : prog ? (
            <span>Sin guardar todavía</span>
          ) : null}
          {!canEdit && <span>· Solo consulta</span>}
          {res && (
            <>
              <span aria-hidden>•</span>
              <span>
                Fin: <b>{fechaCorta(res.fin)}</b> ({fmt(res.dias, Number.isInteger(res.dias) ? 0 : 2)} días hábiles)
              </span>
            </>
          )}
        </div>
        {regla && (
          <button
            type="button"
            className={m.chipRegla}
            data-estado={pendientesRegla ? "pendiente" : "completo"}
            onClick={() => setDialogo({ tipo: "regla" })}
            disabled={!res}
            title={pendientesRegla ? "Abre la regla del 100 %: lo que le falta o le sobra a cada partida, y crear paquetes con lo que falta" : "Cada partida del presupuesto está asignada completa a las actividades"}
          >
            {pendientesRegla ? (
              <>
                ⚠ <b>Regla del 100 %:</b>{" "}
                {[regla.faltan.length && `${regla.faltan.length} partida(s) sin asignar`, regla.sobran.length && `${regla.sobran.length} asignada(s) de más`].filter(Boolean).join(" · ")}
                <span className={m.chipReglaAccion}>Revisar</span>
              </>
            ) : (
              <>✓ Regla del 100 %: completa</>
            )}
          </button>
        )}
        <button
          type="button"
          className={m.chipSemaforo}
          data-activo={verSemaforo ? "si" : "no"}
          aria-pressed={verSemaforo}
          onClick={() => setVerSemaforo(!verSemaforo)}
          title={`${verSemaforo ? "Apagar" : "Encender"} los colores del avance validado en las fotos 360° (verde completa, ámbar en ejecución a tiempo, rojo atrasada frente a la línea base a hoy). Solo para mirar: el avance que se guarda entra por el corte.${verSemaforo && semaforo?.aviso ? `\n${semaforo.aviso}` : ""}`}
        >
          <span className={m.puntoSemaforo} aria-hidden="true" />
          Semáforo Inspección 360°: <b>{verSemaforo ? (semaforo?.aviso && !semaforoMapa ? "sin datos" : "Activo") : "Apagado"}</b>
        </button>
        {sinVinculo.size > 0 && (
          <button
            type="button"
            className={m.chipSinVinculo}
            data-activo={filtroSinVinculo ? "si" : "no"}
            aria-pressed={filtroSinVinculo}
            onClick={() => setSoloSinVinculo(!filtroSinVinculo)}
            title={filtroSinVinculo ? "Ver todas las actividades" : "Ver solo las actividades sin elementos del modelo vinculados a sus partidas (aparte de la regla del 100 %, que cuenta partidas sin actividad)"}
          >
            Sin vínculo 3D: <b>{sinVinculo.size} actividad{sinVinculo.size === 1 ? "" : "es"}</b>
            <span className={m.chipReglaAccion}>{filtroSinVinculo ? "Ver todas ✕" : "Filtrar"}</span>
          </button>
        )}
        <div className={m.acciones}>
          <MenuDesplegable
            etiqueta="Más"
            title="Línea base, último corte de avance y paquetes anulados"
            opciones={[
              {
                texto: av.lineaBase ? `Línea base: ${av.lineaBase.nombre}` : "Línea base",
                detalle: av.lineaBase
                  ? resumenAvance && ultimo
                    ? `Corte del ${fechaCorta(ultimo.fecha)}: ${fmt(resumenAvance.pctReal)} % ejecutado de ${fmt(resumenAvance.pctPlaneado)} % planeado${
                        resumenAvance.terminada ? "" : resumenAvance.svDias !== null && resumenAvance.svDias < -0.5 ? `, ${fmt(-resumenAvance.svDias, 1)} días de atraso` : resumenAvance.svDias !== null && resumenAvance.svDias > 0.5 ? `, ${fmt(resumenAvance.svDias, 1)} días adelantada` : ", al día"
                      }`
                    : "Sin cortes de avance todavía"
                  : "Congelar el plan para medir contra él",
                onClick: () => setDialogo({ tipo: av.lineaBase && av.avance ? "avance" : "lineaBase" }),
                disabled: !res || !!av.loadError,
              },
              {
                texto: `Anulados (${prog?.anuladas?.length ?? 0})`,
                detalle: "Paquetes anulados con su motivo; se pueden reactivar",
                onClick: () => setVerAnulados(true),
                disabled: !(prog?.anuladas?.length ?? 0),
                separar: true,
              },
            ]}
          />
          {canEdit && (
            <>
            <button
              type="button"
              className={m.btn}
              onClick={nuevoPaquete}
              disabled={!res || !!editor || enBorrador}
              title="Crea un paquete en el grupo elegido de la EDT (torre, piso…): nombre, duración, inicio y el % de cada partida, en el panel derecho"
            >
              + Paquete EDT
            </button>
            </>
          )}
          <button
            type="button"
            className={`${m.btn} ${m.btnSim4d}`}
            aria-pressed={sim4d}
            onClick={() => {
              if (sim4d) return setSim4d(false);
              setSim4d(true);
              setAsistente(false);
              setPestana3d("modelo");
              setPanelAbierto(true);
            }}
            disabled={!res || (!!editor && !sim4d)}
            title={
              editor && !sim4d
                ? "Primero aplique o cierre el editor del paquete"
                : sim4d
                  ? "Salir de la simulación 4D (el panel vuelve a la actividad elegida)"
                  : "Recorre el cronograma día por día con una línea de tiempo sobre el Gantt; el modelo 3D del panel muestra lo construido, lo que está en ejecución y lo que falta"
            }
          >
            {sim4d ? "■ Simulación 4D" : "▶ Simulación 4D"}
          </button>
          {canEdit && (
            <button
              type="button"
              className={asistente ? m.iaOn : m.ia}
              aria-pressed={asistente}
              onClick={() => {
                if (enBorrador) setDialogo({ tipo: "iaEdt", modelo: true });
                else if (asistente) setAsistente(false);
                else {
                  setSim4d(false);
                  setPanelAbierto(true);
                  setAsistente(true);
                }
              }}
              disabled={!res}
              title={asistente ? "Cerrar el asistente (el panel vuelve al modelo 3D y las capturas 360°)" : "El asistente revisa la secuencia constructiva y propone enlaces, traslapes y cuadrillas; usted aplica o descarta cada propuesta"}
            >
              ✦ Asistente IA{pendientesIa ? ` · ${pendientesIa}` : ""}
            </button>
          )}
          {canEdit && !editor && (
            <button type="button" className={m.primario} onClick={() => p.save()} disabled={dis || !p.dirty || p.saving || enBorrador} title={enBorrador ? "Primero autorice o descarte el borrador IA" : "Guardar la programación (Ctrl+S)"}>
              {p.saving ? "Guardando..." : "Guardar"}
            </button>
          )}
        </div>
      </div>

      {comparacion && p.conflicto && (
        <ConflictoGuardado
          conflicto={comparacion}
          quien={p.conflicto.updatedBy}
          cuando={p.conflicto.updatedAt}
          canEdit={canEdit}
          saving={p.saving}
          textos={TEXTOS_PROGRAMACION}
          onRecargar={() => setDialogo({ tipo: "recargar" })}
          onGuardarEncima={() => setDialogo({ tipo: "encima" })}
        />
      )}

      {hayAvisos && (
        <div className={m.avisos} role="status">
          {p.saveError && !comparacion && (
            <span className={m.error}>
              {p.saveError.text}{" "}
              {p.saveError.conflict && (
                <button type="button" className={m.enlace} onClick={() => setDialogo({ tipo: "recargar" })}>
                  Recargar la programación guardada
                </button>
              )}
            </span>
          )}
          {presupuestoSinGuardar && <span>El presupuesto tiene cambios sin guardar: aquí se usa lo que ves en pantalla.</span>}
          {avisos.map((a) => (
            <span key={a}>{a}</span>
          ))}
          {aviso && <span className={m.error}>{aviso}</span>}
          {arrastrado && p.dirty && <span>{arrastrado}</span>}
          {av.loadError && <span className={m.error}>No se pudo cargar el avance: {av.loadError}</span>}
          {avisoSemaforo && <span className={errorSemaforo ? m.error : undefined}>Semáforo Inspección 360°: {avisoSemaforo}</span>}
          {critica && res && <span className={m.error}>Ruta crítica: {res.filas.filter((f) => f.tipo === "partida" && f.critica).length} tarea(s) sin holgura.</span>}
        </div>
      )}

      <main className={m.cuerpo}>
        <div className={m.columnaIzq}>
        <section className={m.tarjeta} aria-label="EDT (WBS) y Gantt">
          {enBorrador && dialogo?.tipo !== "iaEdt" && (
            <div className={m.borradorIA} role="status">
              <span className={m.borradorTexto}>
                <b>✨ Vista previa borrador IA activa</b>
                {marcas && (
                  <span className={m.num}>
                    {" "}
                    · {[...marcas.values()].filter((x) => x.nuevo).length} nueva(s) · {[...marcas.values()].filter((x) => !x.nuevo).length} cambiada(s)
                    {[...marcas.values()].some((x) => x.similar) ? ` · ${[...marcas.values()].filter((x) => x.similar).length} posible(s) duplicado(s)` : ""}
                  </span>
                )}
                <span className={m.borradorNota}> Nada cambia en la programación hasta autorizar; luego se guarda con «Guardar».</span>
              </span>
              <button type="button" className={m.borradorAutorizar} onClick={autorizarBorrador}>
                Autorizar cambios
              </button>
              <button type="button" className={m.borradorEditar} onClick={() => setDialogo({ tipo: "iaEdt", modelo: true })}>
                Volver a editar en IA
              </button>
              <button type="button" className={m.btn} onClick={descartarBorrador} title="Descarta los cambios del borrador y los elementos del modelo que se ligaron en él">
                Descartar
              </button>
            </div>
          )}
          <div className={m.tarjetaCab}>
            <h2>{res?.modo === "edt" ? "EDT (WBS) y Gantt" : "Partidas y Gantt"}</h2>
            <span className={m.campoFecha}>
              Inicio
              {prog && (canEdit ? <FechaCampo id="prog-inicio" value={prog.inicio} onChange={(f) => f && setProg((x) => ({ ...x, inicio: f }))} width={124} /> : <b>{fechaCorta(prog.inicio)}</b>)}
            </span>
            <span className={m.campoFecha} title="La fecha en que el proyecto debería terminar: se marca en el diagrama y avisa si se pasa">
              Fecha fin
              {prog &&
                (canEdit ? (
                  <FechaCampo id="prog-fin" value={prog.finObjetivo} allowEmpty placeholder="(opcional)" onChange={(f) => setProg((x) => ({ ...x, finObjetivo: f }))} width={124} />
                ) : (
                  <b>{prog.finObjetivo ? fechaCorta(prog.finObjetivo) : "—"}</b>
                ))}
            </span>
            <div className={m.cabDer}>
              {onCatalogo && (
                <button type="button" className={m.btn} onClick={onCatalogo} title="Abre el catálogo de partidas base del proyecto, con su análisis de precios unitarios">
                  Catálogos
                </button>
              )}
              <span className={m.segmento} role="group" aria-label="Escala del diagrama">
                <button type="button" aria-pressed={escala === "dias"} onClick={() => setPxDia(24)}>
                  Días
                </button>
                <button type="button" aria-pressed={escala === "semanas"} onClick={() => setPxDia(8)}>
                  Semanas
                </button>
                <button type="button" aria-pressed={escala === "meses"} onClick={() => setPxDia(3)}>
                  Meses
                </button>
              </span>
              <span className={m.herramientas}>
                <button type="button" className={m.icono} onClick={() => setPxDia((z) => Math.max(3, Math.round(z / 1.4)))} title="Alejar" aria-label="Alejar">
                  −
                </button>
                <button type="button" className={m.icono} onClick={() => setPxDia((z) => Math.min(80, Math.round(z * 1.4)))} title="Acercar" aria-label="Acercar">
                  +
                </button>
              </span>
              {!panelAbierto && (
                <button type="button" className={m.btn} onClick={() => setPanelAbierto(true)} title="Abrir el panel con la actividad elegida en el modelo 3D">
                  ◨ Panel 3D
                </button>
              )}
              <button type="button" className={critica ? m.activoRojo : m.btn} aria-pressed={critica} onClick={() => setCritica((v) => !v)} disabled={!res} title="Colorear en rojo la ruta crítica">
                Ruta crítica
              </button>
              {av.lineaBase && (
                <button type="button" className={verBase ? m.activo : m.btn} aria-pressed={verBase} onClick={() => setVerBase((v) => !v)} title="Dibujar bajo cada barra la de la línea base (gris)">
                  Línea base
                </button>
              )}
              <button
                type="button"
                className={masColumnas ? m.activo : m.btn}
                aria-pressed={masColumnas}
                onClick={() => setMasColumnas(!masColumnas)}
                title={`Mostrar también ${COLUMNAS_EXTRA.map((c) => c.titulo).join(", ")}`}
              >
                {masColumnas ? "Menos columnas" : "Más columnas"}
              </button>
            </div>
          </div>
          {editaGantt && prog && res && (res.modo === "edt" && prog.edt ? (
            <BarraEdt
              prog={prog}
              setProg={setProg}
              elegido={selectedId}
              numeroDe={(id) => res.porId.get(id)?.numero ?? ""}
              onElegir={setSelectedId}
              onNuevoPaquete={nuevoPaquete}
              onRenombrar={setRenombrando}
              onAnular={anularDe}
              onDividir={() => setDialogo({ tipo: "dividir" })}
            />
          ) : !vacia ? (
            <div className={m.barraEdt}>
              <span className={m.texto}>La programación sigue el esquema del presupuesto.</span>
              <button type="button" className={m.btn} onClick={() => setDialogo({ tipo: "crearEdt" })} title="Crea la EDT propia de la programación desde el presupuesto: grupos y paquetes que luego se reorganizan con esta barra">
                Crear la EDT de la programación…
              </button>
            </div>
          ) : null)}
          {sim4d && res && (
            <div className={m.barra4dGantt}>
              <BarraReproductor4D
                rep={rep4d}
                modo={{ valor: modo4d.modo, elegir: modo4d.elegir }}
                aviso={
                  <>
                    {notaModo4d && <div className={m.rp4dNota}>{notaModo4d}</div>}
                    <div>{aviso4d}</div>
                  </>
                }
                onSalir={() => setSim4d(false)}
                extra={
                  fechas4d.size > 0 && (
                    <select className={m.rp4dVelocidad} value={pendiente4d} onChange={(e) => setPendiente4d(e.target.value as Simulacion4DProyecto["pendiente"])} aria-label="Lo que falta por construir" title="Cómo se ve en el modelo lo que falta por construir">
                      <option value="transparente">Por construir: transparente</option>
                      <option value="oculto">Por construir: oculto</option>
                    </select>
                  )
                }
              />
            </div>
          )}
          {delModelo && res && (
            <div className={m.barraEdt} role="status" aria-label="Actividades de lo seleccionado en el modelo">
              <span className={m.texto}>
                {delModelo.texto ??
                  (delModelo.ids.length === 0
                    ? `${delModelo.seleccionados === 1 ? "El elemento seleccionado" : `Los ${delModelo.seleccionados.toLocaleString("es-CO")} elementos seleccionados`} en el modelo no ${delModelo.seleccionados === 1 ? "pertenece" : "pertenecen"} a ninguna actividad de la programación.`
                    : `${delModelo.seleccionados === 1 ? "El elemento seleccionado" : `Los ${delModelo.seleccionados.toLocaleString("es-CO")} elementos seleccionados`} en el modelo ${delModelo.ids.length === 1 ? (delModelo.seleccionados === 1 ? "es de" : "son de") : `${delModelo.seleccionados === 1 ? "está" : "están"} en ${delModelo.ids.length} actividades:`}`)}
              </span>
              {delModelo.ids.map((id) => {
                const f = res.porId.get(id);
                if (!f) return null;
                const actual = id === selectedId;
                return (
                  <button
                    key={id}
                    type="button"
                    className={m.btn}
                    aria-pressed={actual}
                    style={actual ? { borderColor: "var(--tc-blue-500)", background: "#e8f1fb", fontWeight: 600 } : undefined}
                    onClick={() => enfocarFila(id)}
                    title={`Ir a esta actividad en el Gantt (${fechaCorta(f.inicio)} a ${fechaCorta(f.fin)})`}
                  >
                    {f.numero} {f.descripcion} · {fechaCorta(f.inicio)}
                  </button>
                );
              })}
              <button type="button" className={m.icono} onClick={() => setDelModelo(null)} aria-label="Cerrar el aviso">
                ×
              </button>
            </div>
          )}
          {avisoEdt && (
            <div className={m.barraEdt} role="status">
              <span className={m.texto}>{avisoEdt}</span>
              <button type="button" className={m.icono} onClick={() => setAvisoEdt("")} aria-label="Cerrar el aviso">
                ×
              </button>
            </div>
          )}
      {p.loadError ? (
        <div style={{ padding: 20 }}>
          <Notice kind="error">No se pudo cargar la programación: {p.loadError}</Notice>
        </div>
      ) : !prog || !calculo ? (
        <CargandoGantt />
      ) : calculo.error || !res ? (
        <div style={{ padding: 20 }}>
          <Notice kind="error">{calculo.error}</Notice>
        </div>
      ) : vacia && partidas > 0 ? (
        <div className={`${m.vacio} ${m.vacioProg}`}>
          <svg viewBox="0 0 88 64" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <rect x="6" y="6" width="76" height="52" rx="3" />
            <path d="M6 18h76M30 18v40" />
            <path d="M36 26h18M44 34h22M52 42h16M60 50h14" strokeWidth="4" strokeLinecap="round" />
          </svg>
          <strong>Este proyecto todavía no tiene programación</strong>
          {canEdit ? (
            <>
              <span>
                Genere la EDT desde el presupuesto (cada título será un paquete y cada partida una actividad del 100 %), o empiece con un paquete vacío y arme sus actividades.
              </span>
              <span className={m.vacioBotones}>
                <button
                  type="button"
                  className={m.primario}
                  onClick={() => {
                    setProg((x) => edtDesdePresupuesto(doc, x));
                  }}
                >
                  Generar EDT desde Presupuesto
                </button>
                <button type="button" className={m.btn} onClick={primerPaquete}>
                  Crear primer paquete manual
                </button>
              </span>
              <button type="button" className={m.enlace} onClick={() => setSeguirPresupuesto(true)} title="Programar cada partida del presupuesto como una tarea, sin EDT propia">
                O programar siguiendo el esquema del presupuesto
              </button>
            </>
          ) : (
            <>
              <span>Quien edita el presupuesto todavía no ha guardado la programación.</span>
              <button type="button" className={m.btn} onClick={() => setSeguirPresupuesto(true)}>
                Ver el presupuesto como programación
              </button>
            </>
          )}
        </div>
      ) : partidas === 0 ? (
        <div style={{ padding: 20 }}>
          <Notice kind="info">
            {res.modo === "edt"
              ? "La EDT todavía no tiene paquetes: cree uno con «+ Paquete», arme los grupos con «+ Grupo» o pida la propuesta al Asistente IA."
              : "El presupuesto no tiene partidas todavía: agrégalas en el presupuesto y vuelve aquí para programarlas."}
          </Notice>
        </div>
      ) : (
        <Gantt
          res={res}
          modo={res.modo}
          filas={visibles}
          selectedId={selectedId}
          onSelect={setSelectedId}
          renombrando={renombrando}
          onRenombrado={(id, nombre) => {
            setRenombrando(null);
            if (nombre === null || !prog) return;
            const r = renombrarEdt(prog, id, nombre);
            if ("error" in r) setAvisoEdt(r.error);
            else setProg(() => r.prog);
          }}
          collapsed={collapsed}
          onToggle={(id) =>
            setCollapsed((c) => {
              const n = new Set(c);
              if (n.has(id)) n.delete(id);
              else n.add(id);
              return n;
            })
          }
          critica={critica}
          pxDia={pxDia}
          finObjetivo={prog.finObjetivo}
          editable={editaGantt}
          borrador={marcas}
          linea4d={linea4d}
          paso4d={paso4dGantt}
          enfocar={enfoque}
          vinculo3d={cuentas3d}
          vinculo3dError={error4d || undefined}
          onVinculo3d={abrir3d}
          onDuracion={(id, v) =>
            setTarea(id, (t) => {
              if (v === null) delete t.duracion;
              else t.duracion = Math.min(Math.round(v * 100) / 100, MAX_DURACION_DIAS);
              return t;
            })
          }
          onMover={editaGantt && prog ? (id, fecha) => aplicarArrastre(moverInicio(doc, calculados, prog, id, fecha)) : undefined}
          onEstirar={editaGantt && prog ? (id, fin) => aplicarArrastre(estirarFin(doc, calculados, prog, id, fin)) : undefined}
          onInicio={(id, f) =>
            setTarea(id, (t) => {
              if (f) t.inicio = f;
              else delete t.inicio;
              return t;
            })
          }
          onCuadrillas={(id, n) =>
            setTarea(id, (t) => {
              if (!n || n <= 0 || n === 1) delete t.cuadrillas;
              else t.cuadrillas = Math.min(n, 1000);
              return t;
            })
          }
          onPredecesoras={(id, texto) => {
            const r = leerPredecesoras(texto, res, id, tareasDe(prog));
            const fila = res.porId.get(id)?.fila;
            if ("error" in r) {
              setAviso(`Predecesoras de la fila ${fila}: ${r.error}`);
              return r.error;
            }
            setAviso("");
            setTarea(id, (t) => {
              if (r.deps.length) t.predecesoras = r.deps;
              else delete t.predecesoras;
              return t;
            });
            return null;
          }}
          onOpen={(id) => setDialogo({ tipo: "tarea", id })}
          onEnlazar={(de, a) => {
            const r = enlazar(tareasDe(prog), res, de, a);
            if ("error" in r) {
              setAviso(r.error);
              return;
            }
            setProg((x) => conTareas(x, r.tareas));
            setAviso("");
            setSelectedId(a);
          }}
          onEditarEnlace={(de, a) => setDialogo({ tipo: "enlace", de, a })}
          lineaBase={verBase ? fechasBase : null}
          avancePct={avancePct}
          semaforo={semaforoMapa}
          fantasmas={marcas && res ? new Map([...marcas.keys()].flatMap((id) => { const g = res.porId.get(id); return g && g.inicio ? [[id, { inicio: g.inicio, fin: g.fin, texto: "✨ Borrador IA (pendiente): se aplica con «Autorizar cambios»" }] as const] : []; })) : fantasmas}
          columnasExtra={columnasExtra}
        />
      )}
          <div className={m.leyenda} aria-label="Leyenda">
            <span><i className={m.leyBarra} />Actividad</span>
            {semaforoMapa ? (
              <>
                <span><i className={m.leyValidado} />Avance validado 360°</span>
                <span><i className={m.leyEnTiempo} />En ejecución a tiempo</span>
                <span><i className={m.leyAtrasada} />Atrasada</span>
                <span><i className={m.leySinVinculo} />Sin vínculo 3D</span>
              </>
            ) : (
              <span><i className={m.leyAvance} />Avance del último corte</span>
            )}
            {critica && <span><i className={m.leyCritica} />Ruta crítica</span>}
            {av.lineaBase && verBase && <span><i className={m.leyBase} />Línea base</span>}
            {marcas && marcas.size > 0 ? <span><i className={m.leyIa} />Borrador IA (pendiente)</span> : fantasmas.size > 0 && <span><i className={m.leyIa} />Propuesta de la IA sin aplicar</span>}
            <span><i className={m.leyNoLaborable} />No laborable</span>
            <span><i className={m.leyFestivo} />Festivo</span>
            <span><i className={m.leyHoy} />Hoy: {fechaCorta(todayIso())}</span>
            <span className={m.leyendaNota}>Doble clic en una fila abre su ficha · arrastre una barra para mover su inicio, su borde derecho para la duración y su punto ● para enlazarla</span>
          </div>
        </section>
        {res?.modo === "edt" && !paqueteVisto && (
          <section className={m.impacto} aria-label="Impacto en el presupuesto">
            <div className={m.impactoCab}>
              <h3>Impacto en el presupuesto</h3>
              <span className={m.impactoSub}>Elija un paquete de la EDT para ver qué % de cada partida hace, su cantidad y su monto.{canEdit ? " Para crear uno, pulse «+ Paquete EDT»." : ""}</span>
            </div>
          </section>
        )}
        {paqueteVisto && repartoVisto && res && (
          <TablaImpacto
            numero={res.porId.get(paqueteVisto.id)?.numero ?? ""}
            filas={repartoVisto.filas}
            total={repartoVisto.total}
            antes={editor ? { pct: new Map(editor.original.asignaciones.map((x) => [x.partida, x.pct])), total: repartoActividad(editor.original, prog?.actividades ?? [], infoPartidas).total } : undefined}
            quitadas={quitadasVistas}
            ifc={ifcPaq}
          />
        )}
        </div>
        {panelAbierto && res && (
          <aside className={m.inspector} aria-label={editor ? "Editar paquete EDT" : asistente ? "Asistente IA" : sim4d ? "Simulación 4D" : "Auditoría 3D y Avance 360°"}>
            {editor && previaEditor ? (
              <>
                <div className={m.inspCab}>
                  <div style={{ minWidth: 0 }}>
                    <h3>{nuevoPaq ? `Nuevo paquete en «${(prog?.edt ?? []).find((n) => n.id === editor.original.nodo)?.nombre ?? ""}»` : `Editar paquete EDT ${res.porId.get(editor.original.id)?.numero ?? ""}`}</h3>
                    <p className={m.texto}>{res.porId.get(editor.original.id)?.ancestros.map((id) => res.porId.get(id)?.descripcion).filter(Boolean).join(" · ")}</p>
                  </div>
                  <button type="button" className={m.cerrar} onClick={() => setEditor(null)} aria-label="Cerrar el editor sin aplicar" title="Cerrar sin aplicar" disabled={guardandoPaq}>
                    ×
                  </button>
                </div>
                <div className={m.inspCuerpo}>
                  <EditorPaquete
                    original={editor.original}
                    borrador={editor.b}
                    setBorrador={(c) => setEditor((e) => (e ? { ...e, b: c(e.b) } : e))}
                    actividades={prog?.actividades ?? []}
                    partidas={infoPartidas}
                    ifc={ifcPaq}
                    fin={previaEditor.fin}
                    estimacion={previaEditor.estimacion}
                    errorPredecesoras={previaEditor.error}
                    error={errorEditor}
                    guardando={guardandoPaq}
                    pendientesAntes={p.dirty}
                    vistaPrevia={
                      tareaPrevia && (
                        <details className={m.paqVistaPrevia} open={previa3d} onToggle={(e) => setPrevia3d((e.target as HTMLDetailsElement).open)}>
                          <summary>Vista previa 3D ({ifcPrevia === null ? "…" : ifcPrevia.toLocaleString("es-CO")} elementos IFC)</summary>
                          {previa3d && (
                            <VisorActividad
                              api={api}
                              projectId={projectId}
                              tarea={tareaPrevia}
                              nombre={`Paquete ${editor.b.actividad.nombre}`}
                              datos360={datos360}
                              colorUnico
                              aisladoInicial
                            />
                          )}
                        </details>
                      )
                    }
                    onAplicar={aplicarEditor}
                    onCancelar={() => setEditor(null)}
                  />
                </div>
              </>
            ) : (
            <>
            <div className={m.inspCab}>
              <div style={{ minWidth: 0 }}>
                <h3 className={asistente ? m.iaTitulo : undefined}>{asistente ? "✦ Asistente IA" : sim4d ? "▶ Simulación 4D" : "Auditoría 3D y Avance 360°"}</h3>
                {sim4d && !asistente ? (
                  <p className={m.texto}>{pasos4d ? "El modelo de todo el proyecto, paso por paso según el orden de las actividades" : "El modelo de todo el proyecto, día por día según la programación"}</p>
                ) : (
                <p className={m.texto} title={filaSel ? `${filaSel.numero} ${filaSel.descripcion}` : undefined}>
                  {filaSel ? `${actividadSel ? "Actividad" : "Grupo"} ${filaSel.numero}: ${filaSel.descripcion}` : "Ninguna actividad elegida"}
                </p>
                )}
              </div>
              <button
                type="button"
                className={m.cerrar}
                onClick={() => {
                  setPanelAbierto(false);
                  setAsistente(false);
                }}
                aria-label="Cerrar el panel"
                title="Cerrar el panel (el Gantt usa todo el ancho)"
              >
                ×
              </button>
            </div>
            {!asistente && !sim4d && (
            <div className={m.subtabs} role="tablist" aria-label="Información de la actividad">
                <button type="button" role="tab" aria-selected={pestana3d === "modelo"} className={pestana3d === "modelo" ? m.subtabActiva : m.subtab} onClick={() => setPestana3d("modelo")}>
                  Modelo 3D{total3d !== null ? ` (${total3d.toLocaleString("es-CO")})` : ""}
                </button>
                <button type="button" role="tab" aria-selected={pestana3d === "capturas"} className={pestana3d === "capturas" ? m.subtabActiva : m.subtab} onClick={() => setPestana3d("capturas")}>
                  Capturas 360°{capturas && !capturas.cargando ? ` (${capturas.capturas.length})` : ""}
                </button>
                {actividadEdt && (
                  <button type="button" role="tab" aria-selected={pestana3d === "historial"} className={pestana3d === "historial" ? m.subtabActiva : m.subtab} onClick={() => setPestana3d("historial")}>
                    Historial
                  </button>
                )}
              </div>
            )}
            <div className={m.inspCuerpo}>
              {!asistente && !sim4d && grupoSel && prog && res && <GrupoPanel key={grupoSel.id} nodo={grupoSel} prog={prog} setProg={setProg} res={res} columnas={columnas} canEdit={canEdit} />}
              {visorVisto && ((actividadSel && filaSel) || sim4d) && (
                <div hidden={!asistente && pestana3d !== "modelo"}>
                  <VisorActividad
                    api={api}
                    projectId={projectId}
                    tarea={sim4d && !asistente ? null : actividadSel}
                    nombre={sim4d && !asistente ? "la simulación 4D" : filaSel ? `${filaSel.numero} ${filaSel.descripcion}` : ""}
                    simulacion4d={asistente ? null : simulacionPanel}
                    datos360={datos360}
                    onTotal={setTotal3d}
                    onVista={alVista}
                    onVisor={setVisorPanel}
                    recarga={recarga3d + p.vinculosGuardados}
                    propiosPendientes={pendientesSel}
                    colorUnico={!!actividadEdt && !verSemaforo}
                    rayosXInicial
                    onSeleccionModelo={alSeleccionarModelo}
                    abrirModelosSiVacia={!asistente && !sim4d}
                    ligar={!asistente && !sim4d ? ligarPanel : undefined}
                  />
                </div>
              )}
              {!asistente && !sim4d && canEdit && actividadEdt && pestana3d === "modelo" && (
                <PartidasDeLoLigado
                  api={api}
                  actividad={actividadEdt}
                  pendientes={p.vinculosPendientes[actividadEdt.id] ?? []}
                  recarga={recarga3d + p.vinculosGuardados}
                  infoPartidas={infoPartidas}
                  bloqueado={enBorrador ? sinLigarEnBorrador : null}
                  onAgregar={(l) => agregarPartidas(actividadEdt.id, l)}
                />
              )}
              {asistente && (
                <IaPredecesoras
                  api={api}
                  projectId={projectId}
                  res={res}
                  canEdit={canEdit}
                  seleccion={filaSel}
                  lista={propuestas}
                  setLista={setPropuestas}
                  previas={previas}
                  avanceDe={avanceDe}
                  onElegir={setSelectedId}
                  onAplicar={aplicarSugerenciaIA}
                  onEdt={(modelo) => setDialogo({ tipo: "iaEdt", actividad: modelo ? actividadEdt?.id ?? null : null, modelo: !!modelo })}
                  pantalla={pantallaChat}
                  refrescarModelo={leerModeloChat}
                  partidasPresupuesto={partidasChat}
                  actividadesEdt={res.modo === "edt" ? prog?.actividades ?? [] : null}
                  onVincularPartidas={canEdit ? vincularDesdeChat : undefined}
                  redondeo={prog?.redondeo ?? "dia"}
                  visor={visorPanel}
                  onRestablecerVisor={() => setRecarga3d((n) => n + 1)}
                  extra={
                    notaVinculo && notaVinculo.id === actividadSel?.id && !candidatosDe ? (
                      <div className={m.visorNota}>✓ {notaVinculo.texto}</div>
                    ) : actividadSel && candidatosDe ? (
                      <CandidatosBim
                        api={api}
                        visor={visorPanel}
                        actividad={actividadSel}
                        hermanas={candidatosDe.hermanas}
                        partidas={candidatosDe.partidas}
                        canEdit={canEdit}
                        onVinculado={(texto) => {
                          setNotaVinculo({ id: actividadSel.id, texto });
                          setRecarga3d((n) => n + 1);
                          setRecargaSemaforo((n) => n + 1);
                        }}
                      />
                    ) : null
                  }
                />
              )}
              {!asistente && !sim4d && pestana3d === "modelo" && actividadEdt && repartoVisto && filaSel && (
                <ResumenPaquete
                  filas={repartoVisto.filas}
                  total={repartoVisto.total}
                  avance360={semaforoMapa?.get(actividadEdt.id)?.pct}
                  duracion={filaSel.duracion}
                  inicio={filaSel.inicio}
                  fin={filaSel.fin}
                  predecesoras={textoPredecesoras(filaSel.predecesoras, filaDe)}
                  canEdit={canEdit}
                  onEditar={() => abrirEditor(actividadEdt)}
                  onAnular={anularActual}
                  bloqueoAnular={(semaforoMapa?.get(actividadEdt.id)?.pct ?? 0) > 0 ? "Tiene avance validado en Inspección 360°: no se puede anular. Quite sus partidas con el editor si ya no van en este paquete." : undefined}
                />
              )}
              {!asistente && !sim4d && pestana3d === "historial" && actividadEdt && <HistorialPaquete actividad={actividadEdt} partidas={infoPartidas} />}
              {!asistente && !sim4d && pestana3d === "historial" && !actividadEdt && <div className={m.inspNota}>El historial es de los paquetes de la EDT: elija uno.</div>}
              {!asistente && !sim4d && actividadSel && pestana3d === "capturas" && (vistaSel && capturas ? <ListaCapturas vista={vistaSel.vista} datos={capturas} /> : <div className={m.inspNota}>Leyendo los elementos de la actividad...</div>)}
              {!actividadSel && !asistente && !sim4d && (
                <div className={m.inspNota}>
                  {filaSel
                    ? "Es un grupo: elija una de sus actividades para verla en el modelo 3D con el avance validado en Inspección 360°."
                    : "Elija una actividad en la tabla o en el Gantt para verla en el modelo 3D: en verde lo ejecutado, en ámbar lo que está en ejecución y en blanco lo que no ha empezado, según lo validado en Inspección 360°."}
                </div>
              )}
            </div>
            {!asistente && !sim4d && actividadSel && filaSel && vistaSel && capturas && sinc && (
              <TarjetaSincronizada
                vista={vistaSel.vista}
                datos={capturas}
                adelanto={sinc.adelanto}
                holgura={filaSel.holgura}
                metrado={sinc.metrado}
                unidad={actividadSel.unidad}
                nombre={`${filaSel.numero} ${filaSel.descripcion}`}
                onAbrirPunto={api.pedirPunto360 && abrirVisor ? abrirPunto360 : null}
              />
            )}
            </>
            )}
          </aside>
        )}
      </main>

      {renderDialogo()}
      {verAnulados && prog && (
        <AnuladosDialog anuladas={prog.anuladas ?? []} partidas={infoPartidas} canEdit={canEdit} onReactivar={reactivar} onClose={() => setVerAnulados(false)} />
      )}
    </div>
  );

  function renderDialogo(): ReactNode {
    if (!dialogo || !prog) return null;
    const close = () => setDialogo(null);
    switch (dialogo.tipo) {
      case "calendario":
        return (
          <CalendarioDialog
            calendario={prog.calendario}
            inicio={prog.inicio}
            fin={res?.fin ?? prog.inicio}
            editable={canEdit}
            onClose={close}
            onAccept={(calendario) => {
              setProg((x) => ({ ...x, calendario }));
              close();
            }}
          />
        );
      case "estimar":
        return res ? (
          <EstimarDialog
            res={res}
            prog={prog}
            editable={canEdit}
            onClose={close}
            onAccept={(redondeo, reemplazar) => {
              setProg((x) => {
                const tareas = { ...tareasDe(x) };
                if (reemplazar) {
                  for (const f of res.filas) {
                    if (f.tipo !== "partida" || f.estimacion === null || tareas[f.id]?.duracion === undefined) continue;
                    const { duracion: _d, ...resto } = tareas[f.id] ?? {};
                    if (Object.keys(resto).length) tareas[f.id] = resto;
                    else delete tareas[f.id];
                  }
                }
                return { ...conTareas(x, tareas), redondeo };
              });
              close();
            }}
          />
        ) : null;
      case "tarea": {
        const fila = res?.porId.get(dialogo.id);
        return fila && res ? (
          <TareaDialog
            fila={fila}
            res={res}
            prog={prog}
            editable={canEdit}
            onClose={close}
            onAccept={(t) => {
              setTarea(fila.id, () => t);
              close();
            }}
          />
        ) : null;
      }
      case "enlace": {
        const de = res?.porId.get(dialogo.de);
        const a = res?.porId.get(dialogo.a);
        const dep = a?.predecesoras.find((d) => d.id === dialogo.de);
        if (!de || !a || !dep) return null;
        return (
          <DependenciaDialog
            de={de}
            a={a}
            dep={dep}
            editable={canEdit}
            onClose={close}
            onAccept={(cambio) => {
              setProg((x) => conTareas(x, cambiarEnlace(tareasDe(x), de.id, a.id, cambio)));
              close();
            }}
            onEliminar={() => {
              setProg((x) => conTareas(x, cambiarEnlace(tareasDe(x), de.id, a.id, null)));
              close();
            }}
          />
        );
      }
      case "curva":
        return res ? <CurvaSDialog res={res} doc={doc} proyecto={projectName} onClose={close} /> : null;
      case "valorizado":
        return res ? <ValorizadoDialog res={res} doc={doc} proyecto={projectName} onClose={close} /> : null;
      case "insumos":
        return res ? <InsumosPeriodoDialog res={res} doc={doc} resolver={resolver} proyecto={projectName} onClose={close} /> : null;
      case "lineaBase":
        return res ? <LineaBaseDialog av={av} res={res} prog={prog} canEdit={canEdit} pendiente={pendienteBase} onClose={close} /> : null;
      case "avance":
        return res ? <AvanceDialog av={av} res={res} canEdit={canEdit} onClose={close} /> : null;
      case "valorGanado":
        return <ValorGanadoDialog av={av} proyecto={projectName} doc={doc} calculados={calculados} onClose={close} />;
      case "crearEdt":
        return <CrearEdtDialog doc={doc} setProg={setProg} canEdit={canEdit} onClose={close} />;
      case "regla":
        return (
          <ReglaDialog
            doc={doc}
            calculados={calculados}
            prog={prog}
            setProg={setProg}
            canEdit={canEdit}
            onVer={(id) => {
              setSelectedId(id);
              setPanelAbierto(true);
            }}
            onClose={close}
          />
        );
      case "dividir":
        return (
          <DividirVentana
            prog={prog}
            setProg={setProg}
            doc={doc}
            calculados={calculados}
            api={api}
            columnas={columnas}
            grupo={grupoElegido}
            onListo={(texto) => {
              setAvisoEdt(texto);
              close();
            }}
            onClose={close}
          />
        );
      case "iaEdt":
        return res ? (
          <ProgramaIAVentana prog={borradorIA ?? prog} setProg={cambiarBorrador} res={res} doc={doc} calculados={calculados} api={api} projectId={projectId} alcance={grupoElegido} actividad={dialogo.actividad} conModelo={dialogo.modelo} vinculosPendientes={p.vinculosPendientes} vinculosGuardados={p.vinculosGuardados} existentes={existentesEdt} onClose={cerrarAsistenteEdt} />
        ) : null;
      case "balance":
        return res ? <LineaBalanceDialog res={res} avancePct={avancePct} onClose={close} /> : null;
      case "encima":
        return (
          <ConfirmDialog
            title="Guardar su versión encima"
            danger
            confirmLabel="Guardar la mía"
            onClose={close}
            onConfirm={() => {
              close();
              void p.save(true);
            }}
          >
            {comparacion && comparacion.partidas.length + comparacion.otros.length > 0
              ? `Se pierden los cambios de ${p.conflicto?.updatedBy ?? "la otra persona"}: ${comparacion.partidas.length} actividad(es)${comparacion.otros.length ? ` y ${comparacion.otros.length} cambio(s) más (calendario, inicio o EDT)` : ""}. Queda la programación que usted ve en pantalla.`
              : "Queda la programación que usted ve en pantalla; la otra persona no cambió actividades, fechas ni el calendario."}
          </ConfirmDialog>
        );
      case "recargar":
        return (
          <ConfirmDialog
            title="Recargar la programación"
            danger
            confirmLabel="Recargar"
            onClose={close}
            onConfirm={() => {
              p.recargar();
              close();
            }}
          >
            Se cargará la versión guardada por la otra persona y se perderán tus cambios sin guardar en la programación.
          </ConfirmDialog>
        );
    }
  }
}

/** While the schedule loads: grey rows in the table and bars in the Gantt, at their final height, so nothing jumps. */
function CargandoGantt() {
  const filas = [[58, 6, 30], [46, 14, 22], [64, 30, 26], [52, 44, 18], [40, 52, 24], [60, 62, 20], [48, 70, 16], [56, 76, 14]];
  return (
    <div className={m.cargandoGantt} aria-busy="true" aria-label="Cargando la programación">
      <div>
        {filas.map(([w], i) => (
          <div key={i} className={m.cargandoFila}>
            <span className={m.esqueleto} style={{ width: 22 }} />
            <span className={m.esqueleto} style={{ width: `${w}%` }} />
            <span className={m.esqueleto} style={{ width: 34, marginLeft: "auto" }} />
            <span className={m.esqueleto} style={{ width: 70 }} />
          </div>
        ))}
      </div>
      <div>
        {filas.map(([, x, w], i) => (
          <div key={i} className={m.cargandoFila}>
            <span className={m.esqueleto} style={{ marginLeft: `${x}%`, width: `${w}%`, height: 14 }} />
          </div>
        ))}
      </div>
    </div>
  );
}
