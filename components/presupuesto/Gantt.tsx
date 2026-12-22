"use client";

import { createContext, CSSProperties, ReactNode, RefObject, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { diasEntre, fechaCorta, MESES_CORTOS, sumarDias } from "../../lib/presupuesto/calendario";
import { fmt } from "../../lib/presupuesto/format";
import { SEMAFORO_GANTT, type SemaforoGantt, type SemaforoTarea } from "../../lib/inspeccion-360/seguimiento";
import { FilaGantt, Programado, textoPredecesoras } from "../../lib/presupuesto/programacion";
import { parseDisplayDate, todayIso } from "../../lib/propiedades/values";
import { C, NumInput, TextCommit } from "./ui";
import { fechaEn } from "../../lib/presupuesto/reproductor4d";
import { useDesplazamiento4D, type Linea4D } from "./useReproductor4D";
import m from "./modus.module.css";

const ROW_H = 30;
const HEAD_H = 50;
const OVERSCAN = 12;

const COLUMNAS: { key: string; titulo: string; ancho: number; align?: "left" | "right" | "center"; title?: string }[] = [
  { key: "fila", titulo: "#", ancho: 42, align: "right", title: "Número de fila: así se escriben las predecesoras" },
  { key: "item", titulo: "Item", ancho: 66 },
  { key: "partida", titulo: "Partida", ancho: 300 },
  { key: "duracion", titulo: "Duración", ancho: 80, align: "right", title: "Días hábiles. Vacío: se estima con metrado ÷ (rendimiento × cuadrillas)" },
  { key: "inicio", titulo: "Inicio", ancho: 112, align: "center", title: "Escribir una fecha fija 'no comenzar antes de'; vacío la quita" },
  { key: "v3d", titulo: "3D", ancho: 62, align: "center", title: "Elementos del modelo de la actividad: ligados a ella y de sus partidas en su ubicación (la cuenta del panel «Modelo 3D»). Clic: verlos en el panel" },
  { key: "avance360", titulo: "Avance 360°", ancho: 112, align: "center", title: "Avance validado en las fotos 360° frente a lo planeado en la línea base a hoy (solo para mirar: el avance que se guarda entra por el corte)" },
  { key: "fin", titulo: "Fin", ancho: 96, align: "center" },
  { key: "pred", titulo: "Predecesoras", ancho: 124, title: "Filas, p. ej. 4; 6CC+2; 9FF-1 (FC fin-comienzo, CC, FF, CF; + días de espera, - días de adelanto)" },
  { key: "cuad", titulo: "Cuadrillas", ancho: 80, align: "right" },
  { key: "rend", titulo: "Rendimiento", ancho: 96, align: "right" },
  { key: "metrado", titulo: "Metrado", ancho: 100, align: "right" },
  { key: "holgura", titulo: "Holgura", ancho: 72, align: "right", title: "Días que puede retrasarse sin mover el fin del proyecto" },
];
/** Columns always shown; the others appear with «Más columnas». */
export const COLUMNAS_BASICAS = ["fila", "item", "partida", "duracion", "inicio"];
/** Shown only while the traffic light is on (not in «Más columnas»). */
const COLUMNA_SEMAFORO = "avance360";
/** Always shown where the Gantt gets the activities' element counts (Programación). */
const COLUMNA_3D = "v3d";
export const COLUMNAS_EXTRA = COLUMNAS.filter((c) => !COLUMNAS_BASICAS.includes(c.key) && c.key !== COLUMNA_SEMAFORO && c.key !== COLUMNA_3D).map((c) => ({ key: c.key, titulo: c.titulo }));

/** Colours of the traffic light (Modus): the validated part is always green, the rest by the state. */
const chipBorrador: React.CSSProperties = { flex: "none", marginLeft: 6, padding: "0 6px", borderRadius: 8, background: "#7c3aed", color: "#fff", fontSize: 10.5, fontWeight: 600, lineHeight: "16px" };
const chipSimilar: React.CSSProperties = { flex: "none", marginLeft: 4, padding: "0 6px", borderRadius: 8, background: "#fff3e0", color: "#a4630c", border: "1px solid #f3d39d", fontSize: 10.5, fontWeight: 600, lineHeight: "14px" };
export const COLOR_SEMAFORO: Record<SemaforoGantt, { fondo: string; borde: string; texto: string; chip: string }> = {
  completa: { fondo: "#1e8a44", borde: "#166b34", texto: "#fff", chip: "#e6f4ea" },
  en_tiempo: { fondo: "#f6c47f", borde: "#e49325", texto: "#5c3a00", chip: "#fdf1de" },
  atrasada: { fondo: "#f2a0a4", borde: "#da212c", texto: "#7a0e14", chip: "#fdeaea" },
  por_iniciar: { fondo: "#d7dbe2", borde: "#9aa0a6", texto: "#3c4043", chip: "#f1f3f4" },
  sin_medir: { fondo: "#c9dcef", borde: "#7aa7cf", texto: "#3c4043", chip: "#fff8e1" },
  sin_vinculo: { fondo: "repeating-linear-gradient(135deg, #3d8ccc 0 5px, #cfe3f4 5px 10px)", borde: "#0063a3", texto: "#3c4043", chip: "#fffbe6" },
};
const VERDE_VALIDADO = "#1e8a44";

/** The badge of the «Avance 360°» column. */
function textoSemaforo(s: SemaforoTarea): string {
  const pct = s.pct === null ? "" : `${fmt(s.pct, Number.isInteger(s.pct) ? 0 : 1)} %`;
  if (s.semaforo === "completa") return "✓ 100 %";
  if (s.semaforo === "en_tiempo") return pct;
  if (s.semaforo === "atrasada") return `${pct} Atrasada`;
  if (s.semaforo === "por_iniciar") return `${pct || "0 %"} Por iniciar`;
  return SEMAFORO_GANTT[s.semaforo].texto;
}

function ayudaSemaforo(s: SemaforoTarea): string {
  const partes = [SEMAFORO_GANTT[s.semaforo].ayuda];
  if (s.semaforo !== "sin_vinculo") {
    partes.push(
      `Validado: ${s.pct === null ? "—" : `${fmt(s.pct)} %`} · planeado a hoy: ${fmt(s.pctPlaneado)} %`,
      `${s.medidos} de ${s.total} elementos medidos · cobertura ${fmt(s.cobertura)} % del costo`,
    );
  }
  return partes.join("\n");
}
/** The columns shown, for the cells (a hidden one renders nothing). */
const ColumnasVisibles = createContext<Set<string> | null>(null);

const COLOR = {
  barra: "#3d8ccc",
  barraBorde: "#0063a3",
  critica: "#d93025",
  criticaBorde: "#a52714",
  resumen: "#5b6470",
  enlace: "#7b8794",
  noLaborable: "#f1f1f6",
  festivo: "#fdeeee",
  parcial: "#f6f8fb",
  hoy: "#da212c",
  finObjetivo: "#8e24aa",
  base: "#9aa0a6",
  avance: "#004f82",
  avanceCritica: "#8b1a10",
};

export interface GanttProps {
  res: Programado;
  /** Tasks are the budget's partidas, or the schedule's own activities. */
  modo?: Programado["modo"];
  /** The rows shown (collapsed titles hide theirs). */
  filas: FilaGantt[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  critica: boolean;
  /** Pixels per day. */
  pxDia: number;
  finObjetivo: string | null;
  editable: boolean;
  onDuracion: (id: string, dias: number | null) => void;
  onInicio: (id: string, fecha: string | null) => void;
  /** Answers an error to show, or null. */
  onPredecesoras: (id: string, texto: string) => string | null;
  onCuadrillas: (id: string, n: number | null) => void;
  onOpen: (id: string) => void;
  /** The row whose name is being typed (EDT toolbar «Renombrar»), and what to do when done (null: cancelled). */
  renombrando?: string | null;
  onRenombrado?: (id: string, nombre: string | null) => void;
  /** A bar was dragged onto another: `de` becomes a predecessor of `a`. */
  onEnlazar: (de: string, a: string) => void;
  /** Double click on the arrow from `de` to `a`. */
  onEditarEnlace: (de: string, a: string) => void;
  /** A bar dropped so it starts on `fecha` (before the working-day adjustment). */
  onMover?: (id: string, fecha: string) => void;
  /** A bar's right edge dropped on the day `fin`. */
  onEstirar?: (id: string, fin: string) => void;
  /** The baseline's dates of each row, drawn as a thin bar under it (null: not shown). */
  lineaBase?: Map<string, { inicio: string; fin: string }> | null;
  /** Each partida's % done in the latest progress report, drawn inside its bar. */
  avancePct?: Map<string, number> | null;
  /** Inspección 360°'s traffic light by activity id (only to look at); null: switched off. */
  semaforo?: Map<string, SemaforoTarea> | null;
  /** The AI assistant's pending proposals: where each activity would be (a dashed violet bar under it). */
  fantasmas?: Map<string, { inicio: string; fin: string; texto: string }>;
  /** Keys of the extra columns to show (see COLUMNAS_EXTRA); the basic ones always show. */
  columnasExtra?: Set<string>;
  /** The AI draft's new or changed rows (lavender, «✨ Borrador IA»). */
  borrador?: Map<string, { nuevo: boolean; similar: { numero: string; descripcion: string } | null }> | null;
  /** The 4D player (Simulación 4D): its time line over the chart; a click on the dates picks the day. */
  linea4d?: Linea4D | null;
  /**
   * The 4D player «Por secuencia»: the current step's activities (and the groups that hold them),
   * highlighted instead of a date line; a new `n` (step) brings its first row into view.
   */
  paso4d?: { actividades: Set<string>; grupos: Set<string>; n: number } | null;
  /** A row to bring into view with its bar centred on its dates (a new `n` asks again; waits until the row shows). */
  enfocar?: { id: string; n: number } | null;
  /** The «3D» column: model elements of each activity (null: being read). With onVinculo3d the column shows. */
  vinculo3d?: Map<string, number> | null;
  /** Why the counts could not be read (the column shows «?»). */
  vinculo3dError?: string;
  /** A click on a row's «3D» chip: open its elements in the side panel. */
  onVinculo3d?: (id: string) => void;
}

const NARANJA_4D = "#e67e00";
/** «Por secuencia»: the current step's activity rows, and (lighter) the groups that hold them. */
const FONDO_PASO_4D = "#fff1de";
const FONDO_GRUPO_4D = "#fff8ee";

/**
 * The 4D time line (solid orange, unlike the dashed red «Hoy»): in the header with its date, or
 * across the body. Only this redraws each frame; the body's keeps itself in view while it moves.
 */
function LineaGantt4D({ linea, desde, pxDia, alto, cabecera, seguir }: { linea: Linea4D; desde: string; pxDia: number; alto: number; cabecera?: boolean; seguir?: RefObject<HTMLDivElement | null> }) {
  const d = useDesplazamiento4D(linea);
  const left = linea.rango && d !== null ? (diasEntre(desde, linea.rango.inicio) + d) * pxDia : null;
  useEffect(() => {
    const c = seguir?.current;
    if (!c || left === null) return;
    if (left < c.scrollLeft + 40 || left > c.scrollLeft + c.clientWidth - 40) c.scrollLeft = Math.max(0, left - c.clientWidth * 0.3);
  }, [left, seguir]);
  if (left === null || !linea.rango) return null;
  if (!cabecera) return <div aria-hidden style={{ position: "absolute", top: 0, height: alto, left, borderLeft: `2px solid ${NARANJA_4D}`, zIndex: 2, pointerEvents: "none" }} />;
  return (
    <div aria-hidden style={{ position: "absolute", top: 0, height: alto, left, borderLeft: `2px solid ${NARANJA_4D}`, zIndex: 2, pointerEvents: "none" }}>
      <span style={{ position: "absolute", left: 3, top: 3, background: NARANJA_4D, color: "#fff", fontSize: 10.5, fontWeight: 600, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>
        4D: {fechaCorta(fechaEn(linea.rango, linea.posicion()))}
      </span>
    </div>
  );
}

/**
 * A drag that started on a bar (positions in the chart's body): drawing a link from its dot, moving
 * the bar (its start) or stretching its right edge (its duration).
 */
interface Arrastre {
  modo: "enlace" | "mover" | "estirar";
  de: string;
  /** Pointer x when pressed, to measure how many days it moved. */
  px0: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** Where the press started (screen), to tell a click from a drag. */
  sx: number;
  sy: number;
  activo: boolean;
}

export default function Gantt(props: GanttProps) {
  const { res, filas, selectedId, onSelect, collapsed, onToggle, critica, pxDia, finObjetivo, editable, lineaBase, avancePct, semaforo } = props;
  const izq = useRef<HTMLDivElement>(null);
  const der = useRef<HTMLDivElement>(null);
  const columnasVisibles = useMemo(
    () => new Set([...COLUMNAS_BASICAS, ...(props.onVinculo3d ? [COLUMNA_3D] : []), ...(props.columnasExtra ?? []), ...(semaforo ? [COLUMNA_SEMAFORO] : [])]),
    [props.columnasExtra, semaforo, props.onVinculo3d],
  );
  const ANCHO_TABLA = COLUMNAS.filter((c) => columnasVisibles.has(c.key)).reduce((s, c) => s + c.ancho, 0);
  // null: as wide as the table, up to 790 px (until the divider is dragged).
  const [anchoArrastrado, setAnchoIzq] = useState<number | null>(null);
  // With every column the table would hide the chart: it opens at most 790 px wide (the divider widens it;
  // the basic ones, «3D» and the traffic light's fit).
  const anchoIzq = Math.min(anchoArrastrado ?? Math.min(ANCHO_TABLA + 2, 790), ANCHO_TABLA + 2);
  const [vista, setVista] = useState({ top: 0, alto: 600 });
  const [errores, setErrores] = useState<Map<string, string>>(new Map());
  const cuerpo = useRef<HTMLDivElement>(null);
  const [arrastre, setArrastre] = useState<Arrastre | null>(null);
  const [enlaceSobre, setEnlaceSobre] = useState<string | null>(null);

  useLayoutEffect(() => {
    const r = der.current;
    if (!r) return;
    const actualizar = () => setVista({ top: r.scrollTop, alto: r.clientHeight });
    actualizar();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(actualizar) : null;
    ro?.observe(r);
    return () => ro?.disconnect();
  }, []);

  function alDesplazar() {
    const r = der.current;
    if (!r) return;
    if (izq.current && izq.current.scrollTop !== r.scrollTop) izq.current.scrollTop = r.scrollTop;
    setVista({ top: r.scrollTop, alto: r.clientHeight });
  }

  const start = Math.max(0, Math.floor(vista.top / ROW_H) - OVERSCAN);
  const end = Math.min(filas.length, Math.ceil((vista.top + vista.alto) / ROW_H) + OVERSCAN);
  const altoCuerpo = filas.length * ROW_H + 24;

  // ---- the time scale: a few days before the start to a couple of weeks after the end
  const desde = sumarDias(res.inicio, -3);
  const ultimo = finObjetivo && finObjetivo > res.fin ? finObjetivo : res.fin;
  const dias = Math.max(diasEntre(desde, ultimo) + 15, 45);
  const ancho = dias * pxDia;
  const base = diasEntre(desde, res.cal.inicio);
  const x = (h: number, extremo: "inicio" | "fin") => (base + res.cal.posicion(h, extremo)) * pxDia;
  const diaX = (fecha: string) => diasEntre(desde, fecha) * pxDia;

  const escala = useMemo(() => {
    const meses: { left: number; width: number; label: string }[] = [];
    const marcas: { left: number; width: number; label: string; rojo: boolean }[] = [];
    const noLaborables: { left: number; parcial: boolean; festivo: boolean }[] = [];
    const festivos = new Set(res.cal.cfg.especiales.filter((d) => d.horas === 0).map((d) => d.fecha));
    for (let i = 0; i < dias; i++) {
      const f = sumarDias(desde, i);
      const ultimoMes = meses[meses.length - 1];
      const etiqueta = `${MESES_CORTOS[+f.slice(5, 7) - 1]}-${f.slice(0, 4)}`;
      if (!ultimoMes || ultimoMes.label !== etiqueta) meses.push({ left: i * pxDia, width: pxDia, label: etiqueta });
      else ultimoMes.width += pxDia;
      const horas = res.cal.horasDel(f);
      if (horas === 0) noLaborables.push({ left: i * pxDia, parcial: false, festivo: festivos.has(f) });
      else if (horas < res.cal.cfg.jornada) noLaborables.push({ left: i * pxDia, parcial: true, festivo: false });
      if (pxDia >= 16) marcas.push({ left: i * pxDia, width: pxDia, label: String(+f.slice(8, 10)), rojo: horas === 0 });
      else if (pxDia >= 4 && (new Date(`${f}T00:00:00Z`).getUTCDay() === 1 || i === 0)) marcas.push({ left: i * pxDia, width: pxDia * 7, label: fechaCorta(f).slice(0, 5), rojo: false });
    }
    return { meses, marcas, noLaborables };
  }, [desde, dias, pxDia, res.cal]);

  // ---- links between the rows shown
  const indice = useMemo(() => new Map(filas.map((f, i) => [f.id, i])), [filas]);
  const enlaces = useMemo(() => {
    const out: { de: number; a: number; tipo: string; critico: boolean }[] = [];
    filas.forEach((f, i) => {
      for (const d of f.predecesoras) {
        const j = indice.get(d.id);
        if (j === undefined || res.enCiclo.has(f.id)) continue;
        out.push({ de: j, a: i, tipo: d.tipo, critico: f.critica && filas[j].critica });
      }
    });
    return out;
  }, [filas, indice, res.enCiclo]);
  const filaDe = (id: string) => res.porId.get(id)?.fila;

  function irA(f: FilaGantt) {
    const r = der.current;
    if (!r || f.vacia) return;
    const x0 = x(f.es, "inicio");
    if (x0 < r.scrollLeft + 20 || x0 > r.scrollLeft + r.clientWidth - 80) r.scrollLeft = Math.max(0, x0 - 60);
  }

  // «Por secuencia»: each new step brings its first activity row into view (or, if they are all folded, its group).
  const pasoVisto = useRef(0);
  useEffect(() => {
    const p = props.paso4d;
    const r = der.current;
    if (!p || !r) {
      pasoVisto.current = 0;
      return;
    }
    if (p.n === pasoVisto.current) return;
    pasoVisto.current = p.n;
    let primero = Infinity;
    for (const id of p.actividades) primero = Math.min(primero, indice.get(id) ?? Infinity);
    if (primero === Infinity) for (const id of p.grupos) primero = Math.min(primero, indice.get(id) ?? Infinity);
    if (primero === Infinity) return;
    const visible = r.clientHeight - HEAD_H;
    const y = primero * ROW_H;
    if (y < r.scrollTop || y + ROW_H > r.scrollTop + visible) r.scrollTop = Math.max(0, y - ROW_H * 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.paso4d, indice]);

  // A row picked from elsewhere (an element clicked in the model): scroll to it and centre its bar.
  const enfocado = useRef(0);
  useEffect(() => {
    const e = props.enfocar;
    const r = der.current;
    if (!e || !r || e.n === enfocado.current) return;
    const i = indice.get(e.id);
    if (i === undefined) return;
    enfocado.current = e.n;
    const visible = r.clientHeight - HEAD_H;
    const y = i * ROW_H;
    if (y < r.scrollTop || y + ROW_H > r.scrollTop + visible) r.scrollTop = Math.max(0, y - (visible - ROW_H) / 2);
    const f = filas[i];
    if (!f.vacia) r.scrollLeft = Math.max(0, (x(f.es, "inicio") + x(f.ef, "fin")) / 2 - r.clientWidth / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.enfocar, indice]);

  /** Where the pointer is, in the chart's body. */
  function punto(e: { clientX: number; clientY: number }) {
    const r = cuerpo.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** The partida a link would go to, at a height of the chart's body. */
  function destinoEn(y: number, de: string): FilaGantt | null {
    const f = filas[Math.floor(y / ROW_H)];
    return f && f.tipo === "partida" && f.id !== de ? f : null;
  }

  function empezarEnlace(e: React.PointerEvent, f: FilaGantt, i: number) {
    if (!editable || e.button !== 0 || !cuerpo.current) return;
    const p = punto(e);
    e.stopPropagation();
    const xFin = f.ef > f.es ? x(f.ef, "fin") : x(f.es, "inicio");
    setArrastre({ modo: "enlace", de: f.id, px0: p.x, x0: xFin, y0: i * ROW_H + ROW_H / 2, x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, activo: false });
    try {
      cuerpo.current.setPointerCapture(e.pointerId); // keep receiving the moves outside the bar
    } catch {
      // not an active pointer (e.g. a synthetic event): moves over the chart still arrive
    }
  }

  /** Pressing a bar: its body moves it, its right edge stretches it. */
  function empezarBarra(e: React.PointerEvent, f: FilaGantt, i: number, modo: "mover" | "estirar") {
    if (!editable || e.button !== 0 || !cuerpo.current || (modo === "mover" ? !props.onMover : !props.onEstirar)) return;
    e.stopPropagation();
    const p = punto(e);
    setArrastre({ modo, de: f.id, px0: p.x, x0: p.x, y0: i * ROW_H + ROW_H / 2, x: p.x, y: p.y, sx: e.clientX, sy: e.clientY, activo: false });
    try {
      cuerpo.current.setPointerCapture(e.pointerId);
    } catch {
      // not an active pointer: moves over the chart still arrive
    }
  }

  /** Whole days the pointer moved since the press. */
  const diasMovidos = (a: Arrastre) => Math.round((a.x - a.px0) / pxDia);

  function moverEnlace(e: React.PointerEvent) {
    if (!arrastre) return;
    const activo = arrastre.activo || Math.hypot(e.clientX - arrastre.sx, e.clientY - arrastre.sy) > 5;
    // Near an edge, the chart scrolls to reach rows and days out of view.
    const sc = der.current;
    if (activo && sc) {
      const r = sc.getBoundingClientRect();
      if (e.clientY < r.top + HEAD_H + 24) sc.scrollTop -= 14;
      else if (e.clientY > r.bottom - 28) sc.scrollTop += 14;
      if (e.clientX < r.left + 24) sc.scrollLeft -= 14;
      else if (e.clientX > r.right - 28) sc.scrollLeft += 14;
    }
    const p = punto(e);
    setArrastre({ ...arrastre, x: p.x, y: p.y, activo });
  }

  function soltarEnlace(e: React.PointerEvent) {
    if (!arrastre) return;
    try {
      cuerpo.current?.releasePointerCapture(e.pointerId);
    } catch {
      // it wasn't captured
    }
    setArrastre(null);
    // A quick drag may send no move before the release: the distance decides too.
    if (!arrastre.activo && Math.hypot(e.clientX - arrastre.sx, e.clientY - arrastre.sy) <= 5) return;
    if (arrastre.modo === "enlace") {
      const destino = destinoEn(punto(e).y, arrastre.de);
      if (destino) props.onEnlazar(arrastre.de, destino.id);
      return;
    }
    const f = res.porId.get(arrastre.de);
    const dias = Math.round((punto(e).x - arrastre.px0) / pxDia);
    if (!f || !dias) return;
    if (arrastre.modo === "mover") props.onMover?.(f.id, sumarDias(f.inicio, dias));
    else props.onEstirar?.(f.id, sumarDias(f.fin, dias));
  }

  function arrastrarDivisor(e: React.PointerEvent<HTMLDivElement>) {
    const inicioX = e.clientX;
    const inicioAncho = anchoIzq;
    const mover = (ev: PointerEvent) => setAnchoIzq(Math.min(Math.max(inicioAncho + ev.clientX - inicioX, 220), ANCHO_TABLA + 2));
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
  }

  const hoy = todayIso();
  const visibles = filas.slice(start, end);

  return (
    <ColumnasVisibles.Provider value={columnasVisibles}>
    <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
      {/* ---- the table */}
      <div
        ref={izq}
        style={{ width: anchoIzq, flexShrink: 0, overflowX: "auto", overflowY: "hidden", position: "relative" }}
        onScroll={() => {
          // Moving through the table with the keyboard scrolls it: the chart follows.
          const l = izq.current;
          if (l && der.current && der.current.scrollTop !== l.scrollTop) der.current.scrollTop = l.scrollTop;
        }}
        onWheel={(e) => {
          if (der.current && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) der.current.scrollTop += e.deltaY;
        }}
      >
        <div style={{ width: ANCHO_TABLA, position: "relative" }}>
          <div style={{ position: "sticky", top: 0, zIndex: 3, display: "flex", height: HEAD_H, background: "#fff", borderBottom: "1px solid #cbcdd6" }}>
            {COLUMNAS.filter((c) => columnasVisibles.has(c.key)).map((c) => (
              <div key={c.key} title={c.title} style={{ ...celdaCabecera, width: c.ancho }}>
                {c.key === "partida" && props.modo === "edt" ? "EDT / actividad" : c.key === "metrado" && props.modo === "edt" ? "Cantidad" : c.titulo}
              </div>
            ))}
          </div>
          <div style={{ position: "relative", height: altoCuerpo }}>
            {visibles.map((f, k) => {
              const i = start + k;
              const sel = f.id === selectedId;
              const esPartida = f.tipo === "partida";
              const error = errores.get(f.id);
              return (
                <div
                  key={f.id}
                  onMouseDown={() => {
                    onSelect(f.id);
                    irA(f);
                  }}
                  onDoubleClick={() => esPartida && props.onOpen(f.id)}
                  style={{
                    position: "absolute",
                    top: i * ROW_H,
                    left: 0,
                    width: ANCHO_TABLA,
                    height: ROW_H,
                    display: "flex",
                    background: sel
                      ? "#ebf5fc"
                      : props.paso4d?.actividades.has(f.id)
                        ? FONDO_PASO_4D
                        : props.borrador?.has(f.id)
                          ? "#f5f0ff"
                          : esPartida
                            ? props.paso4d?.grupos.has(f.id) ? FONDO_GRUPO_4D : "#fff"
                            : props.paso4d?.grupos.has(f.id)
                              ? FONDO_GRUPO_4D
                              : "#f3f3f7",
                    boxShadow: sel ? "inset 3px 0 0 #0063a3" : props.paso4d?.actividades.has(f.id) ? `inset 3px 0 0 ${NARANJA_4D}` : undefined,
                    borderBottom: `1px solid ${C.grid}`,
                    fontWeight: esPartida ? 400 : 700,
                    fontSize: 13,
                  }}
                >
                  <Celda c={0} style={{ color: "var(--tc-gray-500)", fontWeight: 400 }}>
                    {f.fila}
                  </Celda>
                  <Celda c={1}>{f.tipo === "sp" ? "SP" : f.numero}</Celda>
                  <Celda c={2} style={{ paddingLeft: 4 + (f.nivel ?? 0) * 14 }} title={f.descripcion}>
                    {!esPartida && (
                      <button type="button" aria-label={collapsed.has(f.id) ? "Desplegar" : "Plegar"} onClick={() => onToggle(f.id)} style={plegar}>
                        {collapsed.has(f.id) ? "▶" : "▼"}
                      </button>
                    )}
                    {props.renombrando === f.id && props.onRenombrado ? (
                      <CampoNombre valor={f.descripcion} onListo={(v) => props.onRenombrado!(f.id, v)} />
                    ) : (
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: critica && f.critica && esPartida ? COLOR.critica : undefined }}>
                        {props.borrador?.has(f.id) && <span aria-hidden>✨ </span>}
                        {f.tipo === "sp" ? `SP: ${f.descripcion}` : f.descripcion}
                      </span>
                    )}
                    {props.borrador?.has(f.id) &&
                      (() => {
                        const b = props.borrador!.get(f.id)!;
                        return (
                          <>
                            <span style={chipBorrador} title={b.nuevo ? "Nueva en el borrador IA" : "Cambiada por el borrador IA"}>
                              {b.nuevo ? "Borrador IA" : "Cambio IA"}
                            </span>
                            {b.similar && (
                              <span style={chipSimilar} title={`Se parece a ${b.similar.numero} ${b.similar.descripcion}: revise que no quede repetido`}>
                                Posible similitud con {b.similar.numero}
                              </span>
                            )}
                          </>
                        );
                      })()}
                  </Celda>
                  <Celda c={3}>
                    {esPartida && editable ? (
                      <NumInput
                        value={f.duracion}
                        decimals={Number.isInteger(f.duracion) ? 0 : 2}
                        allowEmpty
                        ariaLabel={`Duración de la fila ${f.fila}`}
                        onCommit={(v) => props.onDuracion(f.id, v)}
                        style={{ ...celdaInput, fontWeight: f.estimada ? 400 : 700 }}
                      />
                    ) : (
                      !f.vacia && <span style={{ fontWeight: esPartida && !f.estimada ? 700 : undefined }}>{fmt(f.duracion, Number.isInteger(f.duracion) ? 0 : 2)}</span>
                    )}
                  </Celda>
                  <Celda c={4} title={f.restriccion ? `No comenzar antes del ${fechaCorta(f.restriccion)}` : undefined}>
                    {esPartida && editable ? (
                      <CeldaFecha
                        fecha={f.inicio}
                        fija={!!f.restriccion}
                        fila={f.fila}
                        onCommit={(fecha) => props.onInicio(f.id, fecha)}
                      />
                    ) : (
                      !f.vacia && (
                        <>
                          {fechaCorta(f.inicio)}
                          {f.restriccion && " 📌"}
                        </>
                      )
                    )}
                  </Celda>
                  <Celda c={5}>
                    {esPartida &&
                      !f.vacia &&
                      props.onVinculo3d &&
                      (() => {
                        const n = props.vinculo3d?.get(f.id);
                        if (props.vinculo3dError) return <span style={{ color: "#9aa0a6" }} title={`No se pudieron leer los elementos del modelo: ${props.vinculo3dError}`}>?</span>;
                        if (n === undefined) return <span style={{ color: "#9aa0a6" }} title="Leyendo los elementos del modelo de las actividades...">…</span>;
                        return (
                          <button
                            type="button"
                            data-v3d={n}
                            className={n > 0 ? m.chipActivo : m.chipVinculo}
                            title={
                              n > 0
                                ? `${n.toLocaleString("es-CO")} elemento(s) del modelo: ligados a la actividad y de sus partidas en su ubicación. Clic: verlos en el panel`
                                : editable
                                  ? "La actividad no tiene elementos del modelo. Clic: abrir el panel con el modelo para ligarlos"
                                  : "La actividad no tiene elementos del modelo"
                            }
                            onClick={() => props.onVinculo3d!(f.id)}
                          >
                            {n > 0 ? `◎ ${n.toLocaleString("es-CO")}` : editable ? "＋ 3D" : "Sin 3D"}
                          </button>
                        );
                      })()}
                  </Celda>
                  <Celda c={6} title={esPartida && !f.vacia ? (semaforo?.get(f.id) ? ayudaSemaforo(semaforo.get(f.id)!) : "No está en la línea base vigente: guarde una línea base nueva para medirla.") : undefined}>
                    {esPartida &&
                      !f.vacia &&
                      (() => {
                        const s = semaforo?.get(f.id);
                        if (!s) return <span style={{ color: "#9aa0a6" }}>—</span>;
                        const col = COLOR_SEMAFORO[s.semaforo];
                        return (
                          <span
                            data-semaforo={s.semaforo}
                            style={{
                              fontSize: 11,
                              fontWeight: 600,
                              padding: "1px 7px",
                              borderRadius: 10,
                              whiteSpace: "nowrap",
                              fontVariantNumeric: "tabular-nums",
                              background: col.chip,
                              color: s.semaforo === "completa" ? VERDE_VALIDADO : col.borde === "#9aa0a6" ? "#5f6368" : s.semaforo === "sin_vinculo" || s.semaforo === "sin_medir" ? "#7a5c00" : col.borde,
                              border: `1px ${s.semaforo === "sin_vinculo" ? "dashed" : "solid"} ${s.semaforo === "sin_vinculo" || s.semaforo === "sin_medir" ? "#e6c463" : col.borde}`,
                            }}
                          >
                            {textoSemaforo(s)}
                          </span>
                        );
                      })()}
                  </Celda>
                  <Celda c={7}>{!f.vacia && fechaCorta(f.fin)}</Celda>
                  <Celda c={8} title={error ?? (res.enCiclo.has(f.id) ? "Estas predecesoras forman un ciclo: se ignoran" : undefined)}>
                    {esPartida && editable ? (
                      <TextCommit
                        value={textoPredecesoras(f.predecesoras, filaDe)}
                        ariaLabel={`Predecesoras de la fila ${f.fila}`}
                        maxLength={400}
                        onCommit={(texto) => {
                          const err = props.onPredecesoras(f.id, texto);
                          setErrores((m) => {
                            const n = new Map(m);
                            if (err) n.set(f.id, err);
                            else n.delete(f.id);
                            return n;
                          });
                        }}
                        style={{ ...celdaInput, textAlign: "left", borderColor: error ? "#d03b3b" : res.enCiclo.has(f.id) ? "#e8a33d" : undefined }}
                      />
                    ) : (
                      esPartida && textoPredecesoras(f.predecesoras, filaDe)
                    )}
                  </Celda>
                  <Celda c={9}>
                    {esPartida && editable ? (
                      <NumInput value={f.cuadrillas} decimals={Number.isInteger(f.cuadrillas) ? 0 : 2} allowEmpty ariaLabel={`Cuadrillas de la fila ${f.fila}`} onCommit={(v) => props.onCuadrillas(f.id, v)} style={celdaInput} />
                    ) : (
                      esPartida && fmt(f.cuadrillas, 0)
                    )}
                  </Celda>
                  <Celda c={10}>{f.rendimiento !== null && fmt(f.rendimiento)}</Celda>
                  <Celda c={11}>{f.metrado !== null && fmt(f.metrado)}</Celda>
                  <Celda c={12} style={{ color: f.critica ? COLOR.critica : undefined }}>
                    {!f.vacia && esPartida && fmt(f.holgura, Number.isInteger(f.holgura) ? 0 : 2)}
                  </Celda>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ---- the divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Ancho de la tabla"
        onPointerDown={arrastrarDivisor}
        style={{ width: 5, flexShrink: 0, cursor: "col-resize", background: "#e0e1e9", borderLeft: "1px solid #cbcdd6", borderRight: "1px solid #cbcdd6" }}
      />

      {/* ---- the chart */}
      <div ref={der} onScroll={alDesplazar} style={{ flex: 1, minWidth: 0, overflow: "auto", position: "relative" }}>
        <div style={{ width: ancho, position: "relative" }}>
          <div
            style={{ position: "sticky", top: 0, zIndex: 3, height: HEAD_H, background: "#fff", borderBottom: "1px solid #cbcdd6", cursor: props.linea4d ? "pointer" : undefined }}
            title={props.linea4d ? "Clic en una fecha para llevar la simulación 4D a ese día" : undefined}
            onClick={
              props.linea4d
                ? (e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    props.linea4d!.irAFecha(sumarDias(desde, Math.floor((e.clientX - r.left) / pxDia)));
                  }
                : undefined
            }
          >
            {props.linea4d && <LineaGantt4D linea={props.linea4d} desde={desde} pxDia={pxDia} alto={HEAD_H} cabecera />}
            {escala.meses.map((m) => (
              <div key={m.label} style={{ position: "absolute", left: m.left, width: m.width, top: 0, height: 24, borderRight: `1px solid ${C.border}`, ...cabeceraTexto, fontWeight: 700 }}>
                {m.width >= 54 ? m.label : m.label.slice(0, 3)}
              </div>
            ))}
            {escala.marcas.map((m) => (
              <div key={m.left} style={{ position: "absolute", left: m.left, width: m.width, top: 24, height: HEAD_H - 24, borderTop: `1px solid ${C.border}`, borderRight: `1px solid ${C.grid}`, ...cabeceraTexto, fontSize: 11.5, color: m.rojo ? "#c5221f" : undefined }}>
                {m.label}
              </div>
            ))}
            {diasEntre(desde, hoy) >= 0 && diasEntre(desde, hoy) < dias && (
              <div style={{ position: "absolute", left: diaX(hoy), top: 24, height: HEAD_H - 24, borderLeft: `1.5px dashed ${COLOR.hoy}`, zIndex: 1 }}>
                <span style={{ position: "absolute", left: 3, top: 4, background: COLOR.hoy, color: "#fff", fontSize: 10.5, fontWeight: 600, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>Hoy: {fechaCorta(hoy)}</span>
              </div>
            )}
            {finObjetivo && (
              <div style={{ position: "absolute", left: diaX(finObjetivo) + pxDia - 1, top: 24, height: HEAD_H - 24, borderLeft: `2px dashed ${COLOR.finObjetivo}` }} title={`Fecha fin: ${fechaCorta(finObjetivo)}`} />
            )}
          </div>
          <div
            ref={cuerpo}
            style={{ position: "relative", height: altoCuerpo, cursor: arrastre?.activo ? (arrastre.modo === "enlace" ? "crosshair" : arrastre.modo === "mover" ? "grabbing" : "ew-resize") : undefined, touchAction: arrastre ? "none" : undefined }}
            onPointerMove={moverEnlace}
            onPointerUp={soltarEnlace}
            onPointerCancel={() => setArrastre(null)}
            onMouseDown={(e) => {
              const i = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / ROW_H);
              if (filas[i]) onSelect(filas[i].id);
            }}
            onDoubleClick={(e) => {
              const i = Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / ROW_H);
              if (filas[i]?.tipo === "partida") props.onOpen(filas[i].id);
            }}
          >
            {/* non-working days */}
            <svg width={ancho} height={altoCuerpo} style={{ position: "absolute", top: 0, left: 0 }} aria-hidden>
              {escala.noLaborables.map((d) => (
                <rect key={d.left} x={d.left} y={0} width={pxDia} height={altoCuerpo} fill={d.festivo ? COLOR.festivo : d.parcial ? COLOR.parcial : COLOR.noLaborable} />
              ))}
            </svg>
            {/* «Por secuencia»: the current step's rows across the chart */}
            {props.paso4d &&
              [...props.paso4d.actividades].map((id) =>
                indice.has(id) ? <div key={`p4d-${id}`} data-paso4d style={{ position: "absolute", left: 0, width: ancho, top: indice.get(id)! * ROW_H, height: ROW_H, background: "rgba(230,126,0,0.12)", pointerEvents: "none" }} /> : null
              )}
            {/* the selected row */}
            {selectedId && indice.has(selectedId) && (
              <div style={{ position: "absolute", left: 0, width: ancho, top: indice.get(selectedId)! * ROW_H, height: ROW_H, background: "rgba(0,99,163,0.08)" }} />
            )}
            {/* today and the due date */}
            {diasEntre(desde, hoy) >= 0 && diasEntre(desde, hoy) < dias && (
              <div title={`Hoy: ${fechaCorta(hoy)}`} style={{ position: "absolute", top: 0, height: altoCuerpo, left: diaX(hoy), borderLeft: `1.5px dashed ${COLOR.hoy}`, zIndex: 1, pointerEvents: "none" }} />
            )}
            {finObjetivo && (
              <div title={`Fecha fin: ${fechaCorta(finObjetivo)}`} style={{ position: "absolute", top: 0, height: altoCuerpo, left: diaX(finObjetivo) + pxDia - 1, borderLeft: `2px dashed ${COLOR.finObjetivo}` }} />
            )}
            {props.linea4d && <LineaGantt4D linea={props.linea4d} desde={desde} pxDia={pxDia} alto={altoCuerpo} seguir={der} />}
            {/* the baseline: a thin bar under each row */}
            {lineaBase &&
              visibles.map((f, k) => {
                const b = lineaBase.get(f.id);
                if (!b) return null;
                const i = start + k;
                return (
                  <div
                    key={`lb-${f.id}`}
                    title={`Línea base: ${fechaCorta(b.inicio)} → ${fechaCorta(b.fin)}`}
                    style={{ position: "absolute", top: i * ROW_H + 24, left: diaX(b.inicio), width: Math.max(diaX(b.fin) + pxDia - diaX(b.inicio), 2), height: 4, background: COLOR.base, borderRadius: 2 }}
                  />
                );
              })}
            {/* the assistant's pending proposals: dashed violet bars, nothing changes until «Aplicar» */}
            {props.fantasmas &&
              props.fantasmas.size > 0 &&
              visibles.map((f, k) => {
                const g = props.fantasmas!.get(f.id);
                if (!g) return null;
                const i = start + k;
                return (
                  <div
                    key={`ia-${f.id}`}
                    data-propuesta-ia
                    title={`${g.texto}\n${fechaCorta(g.inicio)} → ${fechaCorta(g.fin)}`}
                    style={{ position: "absolute", top: i * ROW_H + 21, left: diaX(g.inicio), width: Math.max(diaX(g.fin) + pxDia - diaX(g.inicio), 3), height: 8, border: "1.5px dashed #7c3aed", borderRadius: 2, background: "rgba(124,58,237,0.14)", boxSizing: "border-box", zIndex: 2, pointerEvents: "none" }}
                  />
                );
              })}
            {/* bars */}
            {visibles.map((f, k) => {
              if (f.vacia) return null;
              const i = start + k;
              const x0 = x(f.es, "inicio");
              const x1 = f.ef > f.es ? x(f.ef, "fin") : x0;
              const luz = f.tipo === "partida" ? semaforo?.get(f.id) : undefined;
              const pct = f.tipo === "partida" && !semaforo ? avancePct?.get(f.id) : undefined;
              const titulo = `${f.numero} ${f.descripcion}\n${fechaCorta(f.inicio)} → ${fechaCorta(f.fin)} · ${fmt(f.duracion, 2)} días${f.tipo === "partida" ? ` · holgura ${fmt(f.holgura, 2)}` : ""}${pct !== undefined ? ` · avance ${fmt(pct)} %` : ""}${luz ? `\n${ayudaSemaforo(luz)}` : ""}`;
              const roja = critica && f.critica;
              if (f.tipo !== "partida") {
                return (
                  <div key={f.id} title={titulo} style={{ position: "absolute", top: i * ROW_H + 10, left: x0, width: Math.max(x1 - x0, 2), height: 9 }}>
                    <div
                      style={{
                        height: "100%",
                        borderRadius: 2,
                        background:
                          f.tipo === "sp"
                            ? `repeating-linear-gradient(135deg, ${roja ? COLOR.critica : "#5f6368"} 0 6px, #e8eaed 6px 12px)`
                            : roja
                              ? COLOR.criticaBorde
                              : COLOR.resumen,
                        border: f.tipo === "sp" ? `1px solid ${roja ? COLOR.critica : "#5f6368"}` : "none",
                        boxSizing: "border-box",
                      }}
                    />
                  </div>
                );
              }
              if (f.duracion === 0) {
                return (
                  <div key={f.id}>
                    <div
                      title={editable ? `${titulo}\nArrastre el hito para moverlo.` : titulo}
                      onPointerDown={(e) => empezarBarra(e, f, i, "mover")}
                      style={{ position: "absolute", top: i * ROW_H + 9, left: x0 - 6, width: 12, height: 12, transform: "rotate(45deg)", background: roja ? COLOR.critica : COLOR.resumen, cursor: editable ? "grab" : undefined, touchAction: editable ? "none" : undefined }}
                    />
                    {editable && <PuntoEnlace left={x0 + 9} top={i * ROW_H + 11} onPointerDown={(e) => empezarEnlace(e, f, i)} />}
                  </div>
                );
              }
              return (
                <div key={f.id}>
                <div
                  title={editable ? `${titulo}\nArrastre la barra para mover su inicio o su borde derecho para cambiar la duración; el punto ● la enlaza con otra actividad.` : titulo}
                  onPointerDown={(e) => empezarBarra(e, f, i, "mover")}
                  data-barra={f.id}
                  style={{
                    position: "absolute",
                    top: i * ROW_H + 8,
                    left: x0,
                    width: Math.max(x1 - x0, 3),
                    height: 14,
                    cursor: editable ? "grab" : undefined,
                    touchAction: editable ? "none" : undefined,
                    borderRadius: 3,
                    background: luz ? COLOR_SEMAFORO[luz.semaforo].fondo : roja ? COLOR.critica : COLOR.barra,
                    border: `${roja && luz ? 2 : 1}px solid ${roja ? COLOR.criticaBorde : luz ? COLOR_SEMAFORO[luz.semaforo].borde : COLOR.barraBorde}`,
                    boxSizing: "border-box",
                    overflow: "hidden",
                  }}
                >
                  {pct !== undefined && pct > 0 && (
                    <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(pct, 100)}%`, background: roja ? COLOR.avanceCritica : COLOR.avance, pointerEvents: "none" }} />
                  )}
                  {luz && luz.pct !== null && luz.pct > 0 && luz.semaforo !== "completa" && (
                    <div data-validado style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.min(luz.pct, 100)}%`, background: VERDE_VALIDADO, pointerEvents: "none" }} />
                  )}
                  {luz && luz.pct !== null && x1 - x0 >= 34 && (
                    <span style={{ position: "absolute", left: 4, top: 0, lineHeight: "12px", fontSize: 9.5, fontWeight: 700, color: luz.pct > 15 || luz.semaforo === "completa" ? "#fff" : COLOR_SEMAFORO[luz.semaforo].texto, fontVariantNumeric: "tabular-nums", pointerEvents: "none" }}>
                      {fmt(luz.pct, 0)}%
                    </span>
                  )}
                  {editable && props.onEstirar && (
                    <div
                      data-borde={f.id}
                      title="Arrastre para cambiar la duración"
                      onPointerDown={(e) => empezarBarra(e, f, i, "estirar")}
                      style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 6, cursor: "ew-resize", background: "rgba(255,255,255,0.35)" }}
                    />
                  )}
                </div>
                {editable && <PuntoEnlace left={Math.max(x1, x0 + 3) + 3} top={i * ROW_H + 11} onPointerDown={(e) => empezarEnlace(e, f, i)} />}
                </div>
              );
            })}
            {/* where a moved or stretched bar would go */}
            {arrastre?.activo &&
              arrastre.modo !== "enlace" &&
              (() => {
                const f = res.porId.get(arrastre.de);
                const i = filas.findIndex((r) => r.id === arrastre.de);
                if (!f || i < 0) return null;
                const dias = diasMovidos(arrastre);
                const x0 = x(f.es, "inicio");
                const x1 = f.ef > f.es ? x(f.ef, "fin") : x0;
                const left = arrastre.modo === "mover" ? x0 + dias * pxDia : x0;
                const width = arrastre.modo === "mover" ? Math.max(x1 - x0, 3) : Math.max(x1 - x0 + dias * pxDia, pxDia / 2);
                const texto = arrastre.modo === "mover" ? `Inicio ≈ ${fechaCorta(sumarDias(f.inicio, dias))}` : `Fin ≈ ${fechaCorta(sumarDias(f.fin, dias))}`;
                return (
                  <div data-fantasma style={{ position: "absolute", top: i * ROW_H + 6, left, width, height: 18, border: "2px dashed #0063a3", borderRadius: 3, background: "rgba(0,99,163,0.08)", pointerEvents: "none", zIndex: 2 }}>
                    <span style={{ position: "absolute", top: -17, left: 0, background: "#0063a3", color: "#fff", fontSize: 10.5, fontWeight: 600, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                      {texto} ({dias > 0 ? "+" : ""}
                      {dias} d)
                    </span>
                  </div>
                );
              })()}
            {/* the activity a dragged link would go to */}
            {arrastre?.activo &&
              arrastre.modo === "enlace" &&
              (() => {
                const destino = destinoEn(arrastre.y, arrastre.de);
                if (!destino) return null;
                return (
                  <div
                    style={{ position: "absolute", left: 0, width: ancho, top: Math.floor(arrastre.y / ROW_H) * ROW_H, height: ROW_H, background: "rgba(46,160,67,0.16)", outline: "1px solid #2ea043", pointerEvents: "none" }}
                  />
                );
              })()}
            {/* links */}
            <svg width={ancho} height={altoCuerpo} style={{ position: "absolute", top: 0, left: 0, pointerEvents: "none", overflow: "visible" }} aria-hidden>
              <defs>
                <marker id="gantt-flecha" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                  <path d="M0,0 L7,3.5 L0,7 z" fill={COLOR.enlace} />
                </marker>
                <marker id="gantt-flecha-critica" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                  <path d="M0,0 L7,3.5 L0,7 z" fill={COLOR.critica} />
                </marker>
                <marker id="gantt-flecha-sobre" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
                  <path d="M0,0 L7,3.5 L0,7 z" fill="#1a73e8" />
                </marker>
                <marker id="gantt-flecha-nueva" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                  <path d="M0,0 L8,4 L0,8 z" fill="#2ea043" />
                </marker>
              </defs>
              {arrastre?.activo && arrastre.modo === "enlace" && (
                <>
                  <circle cx={arrastre.x0} cy={arrastre.y0} r={4} fill="#2ea043" />
                  <line x1={arrastre.x0} y1={arrastre.y0} x2={arrastre.x} y2={arrastre.y} stroke="#2ea043" strokeWidth={2} strokeDasharray="6 4" markerEnd="url(#gantt-flecha-nueva)" />
                </>
              )}
              {enlaces
                .filter((e) => Math.min(e.de, e.a) < end && Math.max(e.de, e.a) >= start)
                .map((e) => {
                  const p = filas[e.de];
                  const s = filas[e.a];
                  const desdeFin = e.tipo === "FC" || e.tipo === "FF";
                  const hastaInicio = e.tipo === "FC" || e.tipo === "CC";
                  const x1 = desdeFin ? (p.ef > p.es ? x(p.ef, "fin") : x(p.es, "inicio")) : x(p.es, "inicio");
                  const x2 = hastaInicio ? x(s.es, "inicio") : s.ef > s.es ? x(s.ef, "fin") : x(s.es, "inicio");
                  const y1 = e.de * ROW_H + ROW_H / 2;
                  const y2 = e.a * ROW_H + ROW_H / 2;
                  const xa = desdeFin ? x1 + 6 : x1 - 6;
                  const xb = hastaInicio ? x2 - 6 : x2 + 6;
                  const ym = y2 > y1 ? y2 - ROW_H / 2 + 2 : y2 + ROW_H / 2 - 2;
                  const roja = critica && e.critico;
                  const clave = `${p.id}>${s.id}`;
                  const sobre = enlaceSobre === clave;
                  const dep = s.predecesoras.find((x) => x.id === p.id);
                  const d =
                    (hastaInicio ? xa <= xb : xa >= xb)
                      ? `M${x1},${y1} H${xa} V${y2} H${x2}`
                      : `M${x1},${y1} H${xa} V${ym} H${xb} V${y2} H${x2}`;
                  return (
                    <g key={clave}>
                      <path
                        d={d}
                        fill="none"
                        stroke={sobre ? "#1a73e8" : roja ? COLOR.critica : COLOR.enlace}
                        strokeWidth={sobre ? 2.4 : roja ? 1.6 : 1.1}
                        markerEnd={`url(#${sobre ? "gantt-flecha-sobre" : roja ? "gantt-flecha-critica" : "gantt-flecha"})`}
                      />
                      {/* a wider invisible line, easier to point at: double click edits the link */}
                      <path
                        d={d}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={10}
                        style={{ pointerEvents: arrastre ? "none" : "stroke", cursor: "pointer" }}
                        onMouseEnter={() => setEnlaceSobre(clave)}
                        onMouseLeave={() => setEnlaceSobre((k) => (k === clave ? null : k))}
                        onMouseDown={(ev) => ev.stopPropagation()}
                        onDoubleClick={(ev) => {
                          ev.stopPropagation();
                          props.onEditarEnlace(p.id, s.id);
                        }}
                      >
                        <title>{`Fila ${p.fila} → fila ${s.fila}: ${dep?.tipo ?? e.tipo}${dep?.desfase ? ` ${dep.desfase > 0 ? "+" : ""}${dep.desfase} d` : ""}\nDoble clic para cambiar o eliminar el enlace.`}</title>
                      </path>
                    </g>
                  );
                })}
            </svg>
          </div>
        </div>
      </div>
    </div>
    </ColumnasVisibles.Provider>
  );
}

/** The dot after a bar: dragging it to another activity makes this one its predecessor. */
function PuntoEnlace({ left, top, onPointerDown }: { left: number; top: number; onPointerDown: (e: React.PointerEvent) => void }) {
  return (
    <div
      data-enlace
      title="Arrastre hasta otra actividad para que esta sea su predecesora"
      onPointerDown={onPointerDown}
      style={{ position: "absolute", left, top, width: 8, height: 8, borderRadius: "50%", background: "#fff", border: "1.5px solid #2ea043", boxSizing: "border-box", cursor: "crosshair", touchAction: "none" }}
    />
  );
}

function Celda({ c, children, style, title }: { c: number; children?: ReactNode; style?: CSSProperties; title?: string }) {
  const col = COLUMNAS[c];
  const visibles = useContext(ColumnasVisibles);
  if (visibles && !visibles.has(col.key)) return null;
  return (
    <div
      title={title}
      style={{
        width: col.ancho,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: col.align === "right" ? "flex-end" : col.align === "center" ? "center" : "flex-start",
        padding: "0 5px",
        borderRight: `1px solid ${C.grid}`,
        boxSizing: "border-box",
        overflow: "hidden",
        whiteSpace: "nowrap",
        fontVariantNumeric: "tabular-nums",
        gap: 4,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** The start date of a partida: typing one fixes "don't start before"; clearing it lets it follow its predecessors. */
function CeldaFecha({ fecha, fija, fila, onCommit }: { fecha: string; fija: boolean; fila: number; onCommit: (fecha: string | null) => void }) {
  const [error, setError] = useState(false);
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 2, width: "100%" }}>
      <TextCommit
        value={fechaCorta(fecha)}
        ariaLabel={`Inicio de la fila ${fila}`}
        placeholder="DD-MM-AAAA"
        maxLength={10}
        onCommit={(texto) => {
          if (texto.trim() === "") {
            setError(false);
            onCommit(null);
            return;
          }
          const iso = parseDisplayDate(texto);
          setError(!iso);
          if (iso) onCommit(iso);
        }}
        style={{ ...celdaInput, textAlign: "center", borderColor: error ? "#d03b3b" : undefined, fontWeight: fija ? 700 : 400 }}
      />
      {fija && (
        <button type="button" title="Quitar la fecha fija: seguirá a sus predecesoras" aria-label={`Quitar la fecha fija de la fila ${fila}`} onClick={() => onCommit(null)} style={plegar}>
          📌
        </button>
      )}
    </span>
  );
}

const celdaCabecera: CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontWeight: 600,
  fontSize: 13,
  borderRight: "1px solid #e0e1e9",
  boxSizing: "border-box",
  textAlign: "center",
  padding: "0 4px",
};
const cabeceraTexto: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, overflow: "hidden", whiteSpace: "nowrap", boxSizing: "border-box" };
const celdaInput: CSSProperties = { width: "100%", padding: "2px 4px", fontSize: 13, background: "#fff", border: "1px solid #e1e5eb" };
const plegar: CSSProperties = { border: "none", background: "transparent", cursor: "pointer", fontSize: 10, padding: "0 2px", color: "var(--tc-gray-500)", fontFamily: "inherit", flexShrink: 0 };

/** The name typed in its own row: Enter or leaving keeps it, Escape cancels. */
function CampoNombre({ valor, onListo }: { valor: string; onListo: (v: string | null) => void }) {
  const [texto, setTexto] = useState(valor);
  const hecho = useRef(false);
  const terminar = (v: string | null) => {
    if (hecho.current) return;
    hecho.current = true;
    onListo(v);
  };
  return (
    <input
      autoFocus
      value={texto}
      maxLength={300}
      aria-label="Nuevo nombre"
      onFocus={(e) => e.currentTarget.select()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => setTexto(e.target.value)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") terminar(texto);
        else if (e.key === "Escape") terminar(null);
      }}
      onBlur={() => terminar(texto)}
      style={{ flex: 1, minWidth: 0, height: 22, padding: "0 5px", border: "1px solid #0063a3", borderRadius: 3, boxShadow: "0 0 0 2px #cfe3f3", font: "inherit", fontWeight: 400 }}
    />
  );
}
