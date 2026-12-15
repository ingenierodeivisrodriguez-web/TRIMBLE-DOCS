"use client";

// «Analizar con IA» on a 360° photo (Fase B of the AI plan, owner's decisions of 30-11-2026): the
// panel makes the 8 marked views (VistasIA), the server asks the model for the state of each
// numbered element and the evidence rules turn its answer into proposals. Here a person accepts or
// corrects each proposal: the AI never validates anything by itself (owner's rule 6). Fase C:
// with the point's previous photo, the views of both dates go together and the AI also says
// whether each element moved forward, stayed or went back; before/after views side by side.
// 09-12-2026 (owner): elements already validated as «Ejecutado visualmente» are not sent again (not
// drawn on the views, not asked, not charged) unless the person ticks «Revisar también los ya ejecutados».
// 09-12-2026 (owner): «Cerrar análisis» folds the analysis shown away (and its violet highlights); a photo
// already reviewed with AI asks before being analysed again; the sheet shows «✦ IA» on the photo.

import { useEffect, useRef, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { type Cambio, COLOR_CAMBIO, COLOR_ESTADO, ESTADOS, type Estado, estadoDePorcentaje, leerPorcentaje, llevaPorcentaje, NOMBRE_CAMBIO, NOMBRE_ESTADO, paraAnalizar, porcentajeFijo, resumenCambios, SIMBOLO_CAMBIO } from "../../lib/inspeccion-360/estados";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import { claveRef } from "../../lib/inspeccion-360/elementos";
import { type RevisionIA, revisionIA } from "../../lib/inspeccion-360/ficha";
import { clavesPendientes, COLOR_ELEGIDO, COLOR_PROPUESTA_IA } from "../../lib/inspeccion-360/resaltado";
import type { AnalisisVista, CapturaVista, EstadoIAResponse, EstadoVigente, ResultadoIA } from "../../lib/inspeccion-360/types";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { C, linkButton, message, Notice } from "../presupuesto/ui";
import type { MarcaElemento } from "./Visor360";
import { hacerVistas } from "./VistasIA";
import { centrarFila } from "./centrarFila";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const MORADO = "#6A1B9A";

/** A state's chip; «En ejecución» also says its % when it has one (bloque 14). */
export function ChipEstado({ estado, pequeno, porcentaje }: { estado: Estado; pequeno?: boolean; porcentaje?: number | null }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, background: COLOR_ESTADO[estado], color: "#fff", fontSize: pequeno ? 10 : 11, fontWeight: 600, padding: pequeno ? "0 4px" : "1px 6px", borderRadius: 3, whiteSpace: "nowrap" }}>
      {NOMBRE_ESTADO[estado]}
      {estado === "en_ejecucion" && porcentaje !== null && porcentaje !== undefined ? ` · ${porcentaje} %` : ""}
    </span>
  );
}

/** What a card saves with the % typed: a % picks the state (0 no iniciado, 100 ejecutado, between en ejecución). */
function decisionConPorcentaje(propuesto: Estado, texto: string): { estado: Estado; porcentaje: number | null } | null {
  const p = leerPorcentaje(texto);
  if (p === undefined) return null;
  if (p === null) return { estado: propuesto, porcentaje: null };
  return { estado: estadoDePorcentaje(p), porcentaje: p };
}

/** «✦ IA»: the photo was already reviewed with AI (its last analysis and the proposals still waiting). */
export function InsigniaIA({ revision, sobreFoto, alClic }: { revision: RevisionIA; sobreFoto?: boolean; alClic?: () => void }) {
  const texto = `Analizada con IA el ${fmtFechaHora(revision.creado)} por ${revision.quien}${revision.analisis > 1 ? ` (${revision.analisis} análisis)` : ""}${revision.pendientes ? ` · ${revision.pendientes} ${revision.pendientes === 1 ? "propuesta" : "propuestas"} por revisar` : " · todo revisado"}`;
  const estilo: React.CSSProperties = {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    background: MORADO,
    color: "#fff",
    fontSize: sobreFoto ? 11.5 : 10.5,
    fontWeight: 700,
    padding: sobreFoto ? "3px 8px" : "1px 6px",
    borderRadius: 10,
    whiteSpace: "nowrap",
    border: sobreFoto ? "1px solid rgba(255,255,255,.85)" : "none",
    boxShadow: sobreFoto ? "0 1px 4px rgba(0,0,0,.4)" : "none",
    fontFamily: "inherit",
    lineHeight: 1.3,
  };
  const contenido = (
    <>
      <span aria-hidden>✦</span>
      {sobreFoto ? "IA" : "Revisada con IA"}
      {revision.pendientes > 0 ? (
        <span style={{ background: "#fff", color: MORADO, borderRadius: 8, padding: "0 5px", fontSize: 10.5 }}>{revision.pendientes}</span>
      ) : (
        <span aria-hidden>✓</span>
      )}
    </>
  );
  if (!alClic)
    return (
      <span title={texto} aria-label={texto} style={estilo}>
        {contenido}
      </span>
    );
  return (
    <button type="button" title={`${texto}. Clic para ver el análisis.`} aria-label={texto} onClick={alClic} style={{ ...estilo, cursor: "pointer" }}>
      {contenido}
    </button>
  );
}

export function ChipCambio({ cambio, fecha }: { cambio: Cambio; fecha?: string | null }) {
  return (
    <span
      title={fecha ? `Frente a la foto del ${fmtFecha(fecha)}` : "Frente a la foto anterior"}
      style={{ display: "inline-flex", alignItems: "center", gap: 3, border: `1px solid ${COLOR_CAMBIO[cambio]}`, color: COLOR_CAMBIO[cambio], fontSize: 10.5, fontWeight: 700, padding: "0 5px", borderRadius: 3, whiteSpace: "nowrap", background: "#fff" }}
    >
      {SIMBOLO_CAMBIO[cambio]} {NOMBRE_CAMBIO[cambio]}
    </span>
  );
}

/** A view the AI saw, and the same view of the previous photo beside it (when there is one). */
export function VistasLadoALado({ titulo, antes, despues, alCerrar }: { titulo: string; antes: string | null; despues: string; alCerrar: () => void }) {
  return (
    <div role="dialog" onClick={alCerrar} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.7)", display: "flex", alignItems: "center", justifyContent: "center", padding: 10, cursor: "zoom-out" }}>
      <div style={{ background: "#fff", borderRadius: 6, padding: 8, maxWidth: antes ? 1200 : 800, width: "100%" }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{titulo} (clic para cerrar)</div>
        <div style={{ display: "grid", gridTemplateColumns: antes ? "1fr 1fr" : "1fr", gap: 6 }}>
          {antes && (
            <figure style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={antes} alt="Antes" style={{ width: "100%", display: "block", borderRadius: 4 }} />
              <figcaption style={{ fontSize: 12, textAlign: "center", color: "#455a64", fontWeight: 600 }}>Antes</figcaption>
            </figure>
          )}
          <figure style={{ margin: 0 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={despues} alt="Después" style={{ width: "100%", display: "block", borderRadius: 4 }} />
            {antes && <figcaption style={{ fontSize: 12, textAlign: "center", color: "#EF6C00", fontWeight: 600 }}>Después</figcaption>}
          </figure>
        </div>
      </div>
    </div>
  );
}

export default function AnalisisIA({
  api,
  captura,
  foto,
  giro,
  marcas,
  pedirMarcas,
  puedeEditar,
  esInspector = false,
  rumboCalibrado,
  hayElementos,
  alValidar,
  anterior,
  fechaCaptura,
  activo = null,
  alElegirElemento,
  alCambiarPendientes,
  elementos = [],
  versionEstados = 0,
  alCambiarRevision,
  abrir = 0,
}: {
  api: I360Api;
  captura: CapturaVista;
  /** The photo already downloaded (the views are made from it). */
  foto: Blob;
  /** The photo's saved turn (degrees). */
  giro: number;
  /** The point's elements drawn on the photo (null until worked out). */
  marcas: MarcaElemento[] | null;
  /** Asks the sheet to work out the marks. */
  pedirMarcas: () => void;
  puedeEditar: boolean;
  /** Accepts or corrects proposals (an administrator or an inspector, bloque 17), only once the photo is validated. */
  esInspector?: boolean;
  rumboCalibrado: boolean;
  hayElementos: boolean;
  /** A person validated states (the model's colours by state change). */
  alValidar: () => void;
  /** The point's previous photo (Fase C): its date, its saved turn and how to get it. */
  anterior: { capturaId: string; tomadaEn: string; giro: number; foto: () => Promise<Blob> } | null;
  /** The date of a photo of the point (to say what an analysis compared with). */
  fechaCaptura: (capturaId: string) => string | null;
  /** The element highlighted in the model and the photo (modelId|guid); a click on a card highlights its element. */
  activo?: string | null;
  alElegirElemento?: (clave: string) => void;
  /** The elements whose proposal in the analysis shown waits for a person (they are highlighted in violet). */
  alCambiarPendientes?: (claves: string[]) => void;
  /** The point's elements with their numbers (to say which ones are already executed before analyzing). */
  elementos?: { clave: string; numero: number; nombre: string }[];
  /** Changes when validated states change elsewhere (a change by hand): they are read again. */
  versionEstados?: number;
  /** The photo's AI review (its last finished analysis), each time the list of analyses is read. */
  alCambiarRevision?: (capturaId: string, revision: RevisionIA | null) => void;
  /** Changes when the sheet asks to show the analysis (the «✦ IA» on the photo): it opens and comes into sight. */
  abrir?: number;
}) {
  // Owner's rule (14-12-2026): the states are decided only from a photo the inspector validated.
  const puedeDecidir = esInspector && Boolean(captura.validadaEn) && captura.estado === "lista";
  const [ia, setIa] = useState<EstadoIAResponse | null>(null);
  const [lista, setLista] = useState<AnalisisVista[] | null>(null);
  const [elegido, setElegido] = useState(0);
  const [trabajando, setTrabajando] = useState("");
  const [error, setError] = useState("");
  const [corrigiendo, setCorrigiendo] = useState<{ id: string; estado: Estado; nota: string; pct: string } | null>(null);
  // The % typed on each pending card (by result id); untouched cards use the one their proposal means.
  const [pcts, setPcts] = useState<Record<string, string>>({});
  const [confirmarTodas, setConfirmarTodas] = useState(false);
  const [vistaGrande, setVistaGrande] = useState<{ titulo: string; antes: string | null; despues: string } | null>(null);
  const [comparar, setComparar] = useState(true);
  // «Cerrar análisis»: the analysis shown is folded away (it opens again with «Ver análisis» or a new analysis).
  const [cerrado, setCerrado] = useState(false);
  // The photo was already reviewed with AI: «Analizar con IA» first asks whether to analyse it again.
  const [confirmarOtra, setConfirmarOtra] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  // The validated state of each element (modelId|guid): the executed ones are left out of the analysis.
  const [vigentesTodo, setVigentesTodo] = useState<Map<string, EstadoVigente>>(() => new Map());
  const vigentes = new Map([...vigentesTodo].map(([k, v]) => [k, v.estado]));
  const [revisarEjecutados, setRevisarEjecutados] = useState(false);
  const leerVigentes = () =>
    api.estados().then(
      (l) => setVigentesTodo(new Map(l.map((v) => [claveRef(v), v]))),
      () => {},
    );
  useEffect(() => {
    if (versionEstados) leerVigentes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [versionEstados]);
  /** The % a pending card starts with: 0 / 100 for those states, the % in force for En ejecución, else empty. */
  const pctInicial = (r: ResultadoIA) => {
    const fijo = porcentajeFijo(r.estadoPropuesto);
    if (fijo !== null) return String(fijo);
    const v = vigentesTodo.get(claveRef(r));
    return r.estadoPropuesto === "en_ejecucion" && v?.estado === "en_ejecucion" && typeof v.porcentaje === "number" ? String(v.porcentaje) : "";
  };
  const pctDe = (r: ResultadoIA) => pcts[r.id] ?? pctInicial(r);
  // Views made in this session, by analysis (no need to download them back).
  const vistasHechas = useRef(new Map<string, { actual: string[]; anterior: string[] }>());
  const esperandoMarcas = useRef(false);

  async function cargar() {
    try {
      const [e, l] = await Promise.all([api.estadoIA(), api.analisis(captura.id)]);
      setIa(e);
      setLista(l);
      setElegido(0);
    } catch (err) {
      setError(message(err));
    }
  }

  useEffect(() => {
    setLista(null);
    setError("");
    setCerrado(false);
    setConfirmarOtra(false);
    cargar();
    leerVigentes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, captura.id]);

  // «Analizar» waits for the marks when they were not worked out yet.
  useEffect(() => {
    if (esperandoMarcas.current && marcas) {
      esperandoMarcas.current = false;
      analizar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcas]);

  /** «Analizar con IA»: a photo already reviewed asks first (it spends the AI quota again). */
  function pedirAnalisis() {
    if (revision && !confirmarOtra) {
      setError("");
      setConfirmarOtra(true);
      return;
    }
    analizar();
  }

  async function analizar() {
    setError("");
    setConfirmarOtra(false);
    if (!marcas) {
      esperandoMarcas.current = true;
      setTrabajando("Buscando los elementos en el modelo…");
      pedirMarcas();
      return;
    }
    if (!marcas.length) {
      setTrabajando("");
      return setError("Ningún elemento del punto está en los modelos cargados: cargue el modelo para analizar.");
    }
    const { enviar } = paraAnalizar(marcas, (m) => m.clave, vigentes, revisarEjecutados);
    if (!enviar.length) {
      setTrabajando("");
      return setError("Todos los elementos del punto ya están validados como «Ejecutado visualmente»: marque «Revisar también los ya ejecutados» si quiere que la IA los mire otra vez.");
    }
    try {
      const vistas = await hacerVistas(foto, giro, enviar, setTrabajando);
      // Fase C: the same views of the previous photo, with the same numbers (smaller: they are only to compare).
      let vistasAntes: { url: string }[] = [];
      if (comparar && anterior) {
        setTrabajando(`Descargando la foto anterior (${fmtFecha(anterior.tomadaEn)})…`);
        const fotoAntes = await anterior.foto();
        vistasAntes = await hacerVistas(fotoAntes, anterior.giro, enviar, (t) => setTrabajando(`Foto anterior: ${t}`), 512);
      }
      setTrabajando(`La IA está mirando las ${vistasAntes.length ? "16 vistas (8 de cada fecha)" : "8 vistas"} (puede tardar hasta un minuto)…`);
      const pedidos = enviar.map((m) => {
        const [modelId, guid] = m.clave.split("|");
        return { modelId, guid, numero: m.numero };
      });
      const a = await api.analizar(captura.id, {
        elementos: pedidos,
        ...(revisarEjecutados ? { incluirEjecutados: true } : {}),
        vistas: vistas.map((v) => v.url),
        ...(vistasAntes.length && anterior ? { anterior: { capturaId: anterior.capturaId, vistas: vistasAntes.map((v) => v.url) } } : {}),
      });
      vistasHechas.current.set(a.id, { actual: vistas.map((v) => v.url), anterior: vistasAntes.map((v) => v.url) });
      setLista((l) => [a, ...(l ?? [])]);
      setElegido(0);
      setCerrado(false);
      api.estadoIA().then(setIa, () => {});
    } catch (err) {
      setError(message(err));
      // A failed or refused call is logged too: show it.
      api.analisis(captura.id).then(setLista, () => {});
      api.estadoIA().then(setIa, () => {});
    } finally {
      setTrabajando("");
    }
  }

  async function decidir(decisiones: { resultadoId: string; estado: Estado; porcentaje?: number | null; nota?: string }[]) {
    setError("");
    setTrabajando("Guardando…");
    try {
      const r = await api.validar(decisiones);
      if (r.omitidos) setError(`${r.omitidos} ${r.omitidos === 1 ? "propuesta ya la había decidido" : "propuestas ya las había decidido"} otra persona: se recargó la lista.`);
      else if (r.sinPorcentaje) setError("Se guardaron los estados, pero no el % escrito: falta correr el bloque 14 de supabase/inspeccion-360.sql en Supabase.");
      setCorrigiendo(null);
      setConfirmarTodas(false);
      const l = await api.analisis(captura.id);
      setLista(l);
      leerVigentes();
      alValidar();
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  /** View n that the AI saw, beside the same view of the previous photo when it compared. */
  async function verVista(a: AnalisisVista, n: number) {
    const propias = vistasHechas.current.get(a.id);
    const conAntes = (a.vistasAnteriores ?? 0) >= n;
    const fechaAntes = a.capturaAnteriorId ? fechaCaptura(a.capturaAnteriorId) : null;
    const titulo = `Vista ${n} que vio la IA${conAntes && fechaAntes ? ` · ${fmtFecha(fechaAntes)} → ${fmtFecha(captura.tomadaEn)}` : ""}`;
    try {
      const despues = propias?.actual[n - 1] ?? URL.createObjectURL(await api.vistaAnalisis(a.id, n));
      const antes = conAntes ? (propias?.anterior[n - 1] ?? URL.createObjectURL(await api.vistaAnalisis(a.id, n, "anterior"))) : null;
      setVistaGrande({ titulo, antes, despues });
    } catch (err) {
      setError(message(err));
    }
  }

  const actual = lista?.[elegido] ?? null;
  const pendientes = actual?.resultados.filter((r) => !r.decision) ?? [];
  // The sheet learns which proposals of the analysis shown are still pending (nothing while none is open).
  const avisarPendientes = useRef(alCambiarPendientes);
  avisarPendientes.current = alCambiarPendientes;
  useEffect(() => {
    avisarPendientes.current?.(actual?.estado === "ok" && !cerrado ? clavesPendientes(actual.resultados) : []);
  }, [actual, cerrado]);
  // The sheet learns whether the photo was already reviewed with AI (the «✦ IA» on the photo).
  const revision = lista ? revisionIA(lista) : null;
  const avisarRevision = useRef(alCambiarRevision);
  avisarRevision.current = alCambiarRevision;
  useEffect(() => {
    if (lista) avisarRevision.current?.(captura.id, revisionIA(lista));
  }, [lista, captura.id]);
  // The sheet asks to show the analysis: it opens and comes into sight.
  useEffect(() => {
    if (!abrir) return;
    setCerrado(false);
    // The tab is already shown when this runs (same commit as the tab change).
    raiz.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [abrir]);
  useEffect(() => () => avisarPendientes.current?.([]), []);
  // The highlighted element's card is brought into sight in the list of cards (centred inside it).
  const tarjetasRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (activo) centrarFila(tarjetasRef.current, activo);
  }, [activo, actual]);
  const { ejecutados } = paraAnalizar(elementos, (e) => e.clave, vigentes);
  const todosEjecutados = elementos.length > 0 && ejecutados.length === elementos.length && !revisarEjecutados;
  const sePuede = puedeEditar && rumboCalibrado && hayElementos && !todosEjecutados && ia?.habilitada && ia.nivel !== "agotado";
  const motivoNo = !puedeEditar
    ? ""
    : !rumboCalibrado
      ? "Calibre el rumbo del punto para poder analizar."
      : !hayElementos
        ? "El punto no tiene elementos del modelo asociados."
        : todosEjecutados
          ? "Todos los elementos del punto ya están ejecutados: no hay nada nuevo que analizar."
          : ia && (ia.nivel === "deshabilitada" || ia.nivel === "agotado")
            ? ia.mensaje
            : "";

  return (
    <div ref={raiz} style={{ marginTop: 8, padding: 8, border: "1px solid #e1bee7", borderRadius: 6, background: "#fcf7fd", scrollMarginTop: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 13, margin: 0, flex: 1, color: MORADO, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          Estado de los elementos con IA
          {revision && <InsigniaIA revision={revision} />}
        </h3>
        {actual &&
          (cerrado ? (
            <button style={boton} onClick={() => setCerrado(false)} title="Vuelve a mostrar el análisis de esta foto con sus propuestas">
              Ver análisis
            </button>
          ) : (
            <button style={boton} onClick={() => setCerrado(true)} title="Oculta el análisis de esta foto (no borra nada: se vuelve a abrir con «Ver análisis»)">
              ✕ Cerrar análisis
            </button>
          ))}
        {puedeEditar && (
          <button
            style={{ ...boton, borderColor: MORADO, color: MORADO }}
            onClick={pedirAnalisis}
            disabled={!sePuede || Boolean(trabajando) || confirmarOtra}
            title={motivoNo || (revision ? "Esta foto ya fue revisada con IA: antes de analizarla otra vez se le pide confirmar" : "La IA propone el estado de cada elemento marcado; usted acepta o corrige")}
          >
            Analizar con IA
          </button>
        )}
      </div>
      {confirmarOtra && revision && (
        <div role="alertdialog" aria-label="Foto ya revisada con IA" style={{ marginTop: 6, padding: "8px 10px", background: "#fff8e1", border: "2px solid #F9A825", borderRadius: 6, fontSize: 12.5 }}>
          <div style={{ fontWeight: 700, color: "#8a5a00" }}>⚠ Esta foto ya fue revisada con IA</div>
          <p style={{ margin: "4px 0" }}>
            {revision.analisis === 1 ? "La analizó" : `Tiene ${revision.analisis} análisis; el último lo hizo`} {revision.quien} el {fmtFechaHora(revision.creado)}.
            {revision.pendientes > 0 && (
              <>
                {" "}
                Ese análisis todavía tiene <b>{revision.pendientes} {revision.pendientes === 1 ? "propuesta sin revisar" : "propuestas sin revisar"}</b>: revíselas antes de pedir otro.
              </>
            )}{" "}
            Analizarla otra vez gasta de nuevo cupo de IA (unos $ 150 a $ 300).
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={{ ...boton, borderColor: MORADO, background: MORADO, color: "#fff", fontWeight: 600 }} onClick={analizar} disabled={!sePuede || Boolean(trabajando)}>
              Sí, analizar otra vez
            </button>
            <button style={boton} onClick={() => setConfirmarOtra(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {ia && (
        <p style={{ fontSize: 11, margin: "3px 0 0", color: "var(--tc-gray-600)" }}>
          {ia.habilitada ? `Cupo de IA de este mes: ${fmtCop(ia.gastoCop)} de ${fmtCop(ia.cupoCop)} · una foto cuesta unos $ 150 a $ 300.` : ia.mensaje}
          {ia.habilitada && ia.mensaje ? ` ${ia.mensaje}` : ""}
        </p>
      )}
      {motivoNo && puedeEditar && ia?.habilitada && <p style={{ fontSize: 11.5, margin: "3px 0 0", color: "#8a6d00" }}>{motivoNo}</p>}
      {puedeEditar && ejecutados.length > 0 && (
        <div style={{ fontSize: 11.5, marginTop: 4, padding: "4px 6px", background: "#f1f8e9", border: "1px solid #c5e1a5", borderRadius: 4 }}>
          <div>
            ✔ <b>{ejecutados.length}</b>{" "}
            {ejecutados.length === 1 ? "elemento ya ejecutado (validado antes)" : "elementos ya ejecutados (validados antes)"}
            {revisarEjecutados ? (ejecutados.length === 1 ? ": se vuelve a analizar" : ": se vuelven a analizar") : ejecutados.length === 1 ? ": no se analiza" : ": no se analizan"}
            <span style={{ color: "var(--tc-gray-600)" }}> · {ejecutados.map((e) => `${e.numero}. ${e.nombre}`).join(" · ")}</span>
          </div>
          <label style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 3 }} title="La IA mira otra vez los elementos ya ejecutados, por ejemplo para ver daños o retrocesos (cuesta un poco más)">
            <input type="checkbox" checked={revisarEjecutados} onChange={(e) => setRevisarEjecutados(e.target.checked)} />
            Revisar también los ya ejecutados (daños o retrocesos)
          </label>
        </div>
      )}
      {puedeEditar && anterior && (
        <label style={{ display: "flex", gap: 5, alignItems: "center", fontSize: 11.5, marginTop: 4 }} title="La IA recibe también las 8 vistas de la foto anterior y dice si cada elemento avanzó, siguió igual o retrocedió (cuesta un poco más)">
          <input type="checkbox" checked={comparar} onChange={(e) => setComparar(e.target.checked)} />
          Comparar con la foto anterior ({fmtFecha(anterior.tomadaEn)})
        </label>
      )}
      {trabajando && <p style={{ fontSize: 12, margin: "6px 0 0" }}>⏳ {trabajando}</p>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      {lista && lista.length === 0 && !trabajando && <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>Esta foto todavía no se ha analizado con IA.</p>}

      {actual && cerrado && (
        <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>
          Análisis cerrado ({fmtFechaHora(actual.creado)}).
          {pendientes.length > 0 && actual.estado === "ok" && (
            <b style={{ color: MORADO }}> {pendientes.length} {pendientes.length === 1 ? "propuesta espera" : "propuestas esperan"} su revisión.</b>
          )}
        </p>
      )}

      {lista && lista.length > 1 && !cerrado && (
        <label style={{ display: "block", fontSize: 11.5, marginTop: 6 }}>
          Análisis:{" "}
          <select value={elegido} onChange={(e) => setElegido(Number(e.target.value))} style={{ fontSize: 11.5 }}>
            {lista.map((a, i) => (
              <option key={a.id} value={i}>
                {fmtFechaHora(a.creado)} · {a.creadoPorNombre || a.creadoPor}
                {a.estado !== "ok" ? ` (${a.estado === "error" ? "falló" : "rechazado"})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}

      {actual && !cerrado && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)" }}>
            {fmtFechaHora(actual.creado)} por {actual.creadoPorNombre || actual.creadoPor} · {actual.modelo} · {fmtCop(actual.costoCop)}
          </div>
          {actual.estado !== "ok" && <Notice kind="warning" style={{ marginTop: 4 }}>{actual.detalle || "El análisis no terminó."}</Notice>}
          {actual.estado === "ok" && actual.capturaAnteriorId && (
            <div style={{ fontSize: 12, marginTop: 4, padding: "4px 6px", background: "#fff", border: "1px solid #e1bee7", borderRadius: 4 }}>
              <b>Frente a la foto del {fechaCaptura(actual.capturaAnteriorId) ? fmtFecha(fechaCaptura(actual.capturaAnteriorId)!) : "día anterior"}:</b>{" "}
              {resumenCambios(actual.resultados.map((r) => r.cambio)) || "sin elementos comparados"}
            </div>
          )}
          {actual.estado === "ok" && (
            <>
              <p style={{ fontSize: 11.5, margin: "4px 0", color: "var(--tc-gray-600)" }}>
                La IA propone; usted decide. Nada queda validado hasta que pulse «Aceptar» o corrija el estado.
              </p>
              {esInspector && !captura.validadaEn && pendientes.length > 0 && (
                <Notice kind="warning" style={{ margin: "4px 0" }}>
                  Primero valide esta foto (botón «✓ Validar foto» en la lista de fotos): solo desde una foto validada se aceptan o corrigen los estados.
                </Notice>
              )}
              {puedeDecidir && pendientes.length > 1 && (
                <div style={{ marginBottom: 6 }}>
                  {confirmarTodas ? (
                    <span style={{ fontSize: 12 }}>
                      ¿Aceptar las {pendientes.length} propuestas tal como están?{" "}
                      <button
                        style={{ ...boton, borderColor: C.accept, color: C.accept }}
                        onClick={() => {
                          const decisiones = pendientes.map((r) => ({ r, d: decisionConPorcentaje(r.estadoPropuesto, pctDe(r)) }));
                          const mala = decisiones.find((x) => !x.d);
                          if (mala) return setError(`El % de «${mala.r.numero}. ${mala.r.nombre || mala.r.clase}» no es válido: escriba un número entero de 0 a 100.`);
                          decidir(decisiones.map(({ r, d }) => ({ resultadoId: r.id, estado: d!.estado, porcentaje: d!.porcentaje })));
                        }}
                        disabled={Boolean(trabajando)}
                      >
                        Sí, aceptar
                      </button>{" "}
                      <button style={boton} onClick={() => setConfirmarTodas(false)}>
                        No
                      </button>
                    </span>
                  ) : (
                    <button style={boton} onClick={() => setConfirmarTodas(true)} disabled={Boolean(trabajando)}>
                      Aceptar todas las pendientes ({pendientes.length})
                    </button>
                  )}
                </div>
              )}
              <div ref={tarjetasRef} style={{ background: "#fff", border: "1px solid var(--tc-gray-200)", borderRadius: 4, maxHeight: 420, overflowY: "auto" }}>
                {actual.resultados.map((r) => (
                  <Fila
                    key={r.id}
                    r={r}
                    color={marcas?.find((m) => m.numero === r.numero)?.color}
                    puedeEditar={puedeDecidir}
                    ocupado={Boolean(trabajando)}
                    corrigiendo={corrigiendo?.id === r.id ? corrigiendo : null}
                    pct={pctDe(r)}
                    alPct={(t) => setPcts((p) => ({ ...p, [r.id]: t }))}
                    alAceptar={() => {
                      const d = decisionConPorcentaje(r.estadoPropuesto, pctDe(r));
                      if (!d) return setError("El % ejecutado debe ser un número entero de 0 a 100.");
                      decidir([{ resultadoId: r.id, estado: d.estado, porcentaje: d.porcentaje }]);
                    }}
                    alCorregir={(estado) => setCorrigiendo({ id: r.id, estado, nota: "", pct: porcentajeFijo(estado)?.toString() ?? "" })}
                    alNota={(nota) => setCorrigiendo((c) => (c ? { ...c, nota } : c))}
                    alPctCorregido={(pct) => setCorrigiendo((c) => (c ? { ...c, pct } : c))}
                    alGuardar={() => {
                      if (!corrigiendo) return;
                      const p = corrigiendo.estado === "en_ejecucion" ? leerPorcentaje(corrigiendo.pct) : porcentajeFijo(corrigiendo.estado);
                      if (p === undefined || (corrigiendo.estado === "en_ejecucion" && (p === 0 || p === 100)))
                        return setError("«En ejecución» va de 1 a 99 % (o déjelo vacío si no lo midió).");
                      decidir([{ resultadoId: r.id, estado: corrigiendo.estado, porcentaje: p, nota: corrigiendo.nota }]);
                    }}
                    alCancelar={() => setCorrigiendo(null)}
                    alVerVista={r.vista ? () => verVista(actual, r.vista!) : undefined}
                    conAntes={Boolean(r.vista && (actual.vistasAnteriores ?? 0) >= r.vista)}
                    fechaAntes={actual.capturaAnteriorId ? fechaCaptura(actual.capturaAnteriorId) : null}
                    activo={activo === claveRef(r)}
                    alElegir={alElegirElemento ? () => alElegirElemento(claveRef(r)) : undefined}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {vistaGrande && <VistasLadoALado {...vistaGrande} alCerrar={() => setVistaGrande(null)} />}
    </div>
  );
}

function Fila({
  r,
  color,
  puedeEditar,
  ocupado,
  corrigiendo,
  pct,
  alPct,
  alAceptar,
  alCorregir,
  alNota,
  alPctCorregido,
  alGuardar,
  alCancelar,
  alVerVista,
  conAntes,
  fechaAntes,
  activo = false,
  alElegir,
}: {
  r: ResultadoIA;
  color?: string;
  puedeEditar: boolean;
  ocupado: boolean;
  corrigiendo: { estado: Estado; nota: string; pct: string } | null;
  /** The % typed on the card (fase 2): a % picks the state. */
  pct: string;
  alPct: (texto: string) => void;
  alAceptar: () => void;
  alCorregir: (e: Estado) => void;
  alNota: (nota: string) => void;
  alPctCorregido: (texto: string) => void;
  alGuardar: () => void;
  alCancelar: () => void;
  alVerVista?: () => void;
  conAntes?: boolean;
  fechaAntes?: string | null;
  /** Its element is the one highlighted in the model and the photo. */
  activo?: boolean;
  alElegir?: () => void;
}) {
  const colorActivo = r.decision ? COLOR_ELEGIDO : COLOR_PROPUESTA_IA;
  const conPct = decisionConPorcentaje(r.estadoPropuesto, pct);
  const cambiaEstado = conPct !== null && conPct.estado !== r.estadoPropuesto;
  const cajaPct = (valor: string, cambiar: (t: string) => void, titulo: string) => (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11.5 }} title={titulo}>
      % ejecutado
      <input
        value={valor}
        onChange={(e) => cambiar(e.target.value)}
        inputMode="numeric"
        placeholder="—"
        aria-label="% ejecutado"
        style={{ width: 42, fontSize: 11.5, padding: "1px 4px", textAlign: "right", borderColor: leerPorcentaje(valor) === undefined ? "#b3261e" : undefined }}
      />
    </label>
  );
  const numero = (
    <span style={{ minWidth: 20, height: 18, borderRadius: 9, background: color ?? "#eee", border: "1px solid #111", fontSize: 10.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{r.numero}</span>
  );
  return (
    <div data-clave={claveRef(r)} style={{ padding: "6px 8px", borderBottom: "1px solid var(--tc-gray-100)", fontSize: 12, ...(activo ? { background: `${colorActivo}14`, boxShadow: `inset 3px 0 0 ${colorActivo}` } : {}) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {alElegir ? (
          <button
            onClick={alElegir}
            aria-pressed={activo}
            title="Resaltarlo en el modelo 3D y en la foto"
            style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 120, border: "none", background: "transparent", padding: 0, cursor: "pointer", textAlign: "left", fontFamily: "inherit", fontSize: 12, color: "inherit" }}
          >
            {numero}
            <b>{r.nombre || r.clase}</b>
          </button>
        ) : (
          <>
            {numero}
            <b style={{ flex: 1, minWidth: 120 }}>{r.nombre || r.clase}</b>
          </>
        )}
        {r.cambio && <ChipCambio cambio={r.cambio} fecha={fechaAntes} />}
        <ChipEstado estado={r.estadoPropuesto} />
        {r.confianza !== null && (
          <span style={{ fontSize: 11, color: "var(--tc-gray-500)", whiteSpace: "nowrap" }} title="Qué tan segura está la IA de lo que vio. No es el porcentaje ejecutado del elemento.">
            Seguridad de la IA: {Math.round(r.confianza * 100)} %
          </span>
        )}
      </div>
      {r.motivo && <div style={{ fontSize: 11.5, color: "#8a6d00", marginTop: 2 }}>{r.motivo}</div>}
      {r.evidencia && (
        <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 2, fontStyle: "italic" }}>
          «{r.evidencia}»
          {alVerVista && (
            <button onClick={alVerVista} style={{ ...linkButton, fontSize: 11, padding: "0 4px", fontStyle: "normal" }}>
              {conAntes ? "ver antes / después" : `ver vista ${r.vista}`}
            </button>
          )}
        </div>
      )}
      {r.decision ? (
        <div style={{ fontSize: 11.5, marginTop: 4, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span>{r.decision === "aceptado" ? "✔ Aceptado:" : "✎ Corregido a:"}</span>
          <ChipEstado estado={r.estadoFinal!} pequeno porcentaje={r.porcentajeFinal} />
          <span style={{ color: "var(--tc-gray-500)" }}>
            por {r.decididoPorNombre || r.decididoPor} el {fmtFechaHora(r.decididoEn!)}
          </span>
          {r.nota && <span style={{ color: "var(--tc-gray-600)" }}>· {r.nota}</span>}
        </div>
      ) : puedeEditar ? (
        corrigiendo ? (
          <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 11.5 }}>Corregir a</span>
            <ChipEstado estado={corrigiendo.estado} pequeno />
            {corrigiendo.estado === "en_ejecucion" && cajaPct(corrigiendo.pct, alPctCorregido, "De 1 a 99 %; vacío si no lo midió")}
            <input value={corrigiendo.nota} onChange={(e) => alNota(e.target.value)} placeholder="Nota (opcional)" maxLength={1000} style={{ flex: "1 1 120px", fontSize: 11.5, padding: "2px 4px" }} />
            <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={alGuardar} disabled={ocupado}>
              Guardar
            </button>
            <button style={boton} onClick={alCancelar}>
              Cancelar
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap", alignItems: "center" }}>
            <button
              style={{ ...boton, borderColor: C.accept, color: C.accept }}
              onClick={alAceptar}
              disabled={ocupado || conPct === null}
              title={cambiaEstado && conPct ? `El % escrito lo deja en «${NOMBRE_ESTADO[conPct.estado]}»` : "Aceptar la propuesta de la IA con este %"}
            >
              {cambiaEstado ? "Guardar" : "Aceptar"}
            </button>
            <select value="" onChange={(e) => e.target.value && alCorregir(e.target.value as Estado)} disabled={ocupado} style={{ fontSize: 11.5 }} aria-label="Corregir el estado">
              <option value="">Corregir a…</option>
              {ESTADOS.filter((e) => e !== r.estadoPropuesto).map((e) => (
                <option key={e} value={e}>
                  {NOMBRE_ESTADO[e]}
                </option>
              ))}
            </select>
            {(llevaPorcentaje(r.estadoPropuesto) || pct.trim() !== "") && cajaPct(pct, alPct, "0 % = No iniciado · 1 a 99 % = En ejecución · 100 % = Ejecutado visualmente")}
            {cambiaEstado && conPct && (
              <span style={{ fontSize: 11 }}>
                → <ChipEstado estado={conPct.estado} pequeno porcentaje={conPct.porcentaje} />
              </span>
            )}
          </div>
        )
      ) : (
        <div style={{ fontSize: 11, marginTop: 4, color: "var(--tc-gray-500)" }}>Pendiente: un inspector debe aceptarlo o corregirlo (con la foto validada).</div>
      )}
    </div>
  );
}
