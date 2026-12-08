"use client";

// «Planos de los pisos», step 2 of the initial configuration (owner's OK of 01-12-2026): every floor
// of the project (with points, with a plan, or added here) with its plan's thumbnail and state, to
// upload or take each plan and calibrate it before working with the points and photos.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { normalizarSegmento } from "../../lib/inspeccion-360/codigos";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { ALTURA_PISO_M, limitesDe, type PisoConPlano, pisosDelProyecto, puntosParaCalibrar } from "../../lib/inspeccion-360/mapa";
import { type Caja, nombreClase } from "../../lib/inspeccion-360/elementos";
import { cajaConjunta, franjaDeReferencia } from "../../lib/inspeccion-360/pisos";
import type { ReferenciaPisoVista } from "../../lib/inspeccion-360/service";
import { leerSeleccion, type SeleccionVisor } from "./modeloVisor";
import type { PlanoVista, PuntoVista } from "../../lib/inspeccion-360/types";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";
import PlanoPiso from "./PlanoPiso";
import UnidadesConstructivas from "./UnidadesConstructivas";
import type { UnidadesYTorres } from "../../lib/inspeccion-360/service";
import { gruposDeUnidad, NOMBRE_TIPO_UNIDAD, nombreTorre } from "../../lib/inspeccion-360/unidades";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const CODIGO = /^[A-Z0-9]{2,6}$/;
const m2 = (n: number) => n.toLocaleString("es-CO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** What a reference box says about the floor, in words: its level and, for a slab, its size. */
function textoCaja(c: Caja): string {
  const f = franjaDeReferencia(c, ALTURA_PISO_M);
  const tam = f.contorno ? ` · contorno de ${m2(c.max[0] - c.min[0])} × ${m2(c.max[1] - c.min[1])} m` : "";
  return `nivel ${m2(f.z0)} m${tam}`;
}

function Estado({ p }: { p: PisoConPlano }) {
  const [texto, color, fondo] = !p.plano ? ["Sin plano", "#8a1c14", "#fdecea"] : p.plano.calibracion ? ["Calibrado ✓", "#1e6b2e", "#e3f4e6"] : ["Sin calibrar", "#6d4c00", "#fff4d6"];
  return <span style={{ fontSize: 11, fontWeight: 600, color, background: fondo, borderRadius: 10, padding: "1px 7px", whiteSpace: "nowrap" }}>{texto}</span>;
}

export default function PlanosPisos({
  api,
  puntos,
  viewer,
  puedeEditar,
  alPedirClicModelo,
  alCancelarClicModelo,
  alCambiar,
  alCambiarPisos,
}: {
  api: I360Api;
  puntos: PuntoVista[];
  viewer?: ViewerAPI;
  puedeEditar: boolean;
  alPedirClicModelo?: () => Promise<{ x: number; y: number; z: number } | null>;
  alCancelarClicModelo?: () => void;
  /** A plan was saved (the panel reads the plans again). */
  alCambiar?: () => void;
  /** A floor was renamed or removed (the panel reads the points again). */
  alCambiarPisos?: () => void;
}) {
  // Renaming a floor (its points change code) or removing one without points.
  const [cambiando, setCambiando] = useState<{ p: PisoConPlano; modo: "editar" | "quitar" | "elemento"; torre: string; piso: string; motivo: string } | null>(null);
  // The floors' reference elements (bloque 10; none while it is not run) and the one being chosen.
  const [referencias, setReferencias] = useState<ReferenciaPisoVista[]>([]);
  const [elegido, setElegido] = useState<{ refs: { modelId: string; guid: string }[]; nombre: string; caja: Caja } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [planos, setPlanos] = useState<PlanoVista[] | null>(null);
  const [error, setError] = useState("");
  const [agregados, setAgregados] = useState<{ torre: string; piso: string }[]>([]);
  const [torre, setTorre] = useState("");
  const [piso, setPiso] = useState("");
  const [miniaturas, setMiniaturas] = useState<Map<string, string>>(new Map());
  const [editando, setEditando] = useState<{ p: PisoConPlano; url: string | null } | null>(null);
  const [abriendo, setAbriendo] = useState("");
  // Copying to Trimble the plans saved before the copy existed (fase 3a): progress and the result per floor.
  const [copiando, setCopiando] = useState<{ hechos: number; total: number } | null>(null);
  const [copias, setCopias] = useState<{ id: string; lugar: string; ok: boolean; texto: string }[] | null>(null);
  // The constructive units and the towers (bloque 12; null while it is not run, with the reason).
  const [unidades, setUnidades] = useState<UnidadesYTorres | null>({ unidades: [], torres: [] });
  const [errorUnidades, setErrorUnidades] = useState("");
  const leerUnidades = useCallback(
    () =>
      api.unidades().then(
        (l) => {
          setUnidades(l);
          setErrorUnidades("");
        },
        (err) => {
          setUnidades(null);
          setErrorUnidades(message(err));
        },
      ),
    [api],
  );

  const cargar = useCallback(async () => {
    try {
      setPlanos(await api.planos());
      setError("");
      api.referenciasPisos().then(setReferencias, () => setReferencias([]));
      leerUnidades();
    } catch (err) {
      setError(message(err));
      setPlanos([]);
    }
  }, [api, leerUnidades]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  // The thumbnails (one download per plan; a new plan has a new id).
  useEffect(() => {
    let vivo = true;
    for (const p of planos ?? []) {
      if (miniaturas.has(p.id)) continue;
      api.imagenPlano(p.id).then(
        (b) => vivo && setMiniaturas((m) => new Map(m).set(p.id, URL.createObjectURL(b))),
        () => {},
      );
    }
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planos, api]);
  useEffect(() => () => miniaturas.forEach((u) => URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const pisos = useMemo(() => pisosDelProyecto(puntos, planos ?? [], [...agregados, ...referencias.map((r) => ({ torre: r.torre, piso: r.piso }))]), [puntos, planos, agregados, referencias]);
  const torres = [...new Set(pisos.map((p) => p.torre))];

  function agregar() {
    const t = normalizarSegmento(torre);
    const p = normalizarSegmento(piso);
    if (!CODIGO.test(t) || !CODIGO.test(p)) return setError("Torre y piso: de 2 a 6 letras o números (por ejemplo TR1 y P04).");
    setError("");
    if (!pisos.some((x) => x.torre === t && x.piso === p)) setAgregados((l) => [...l, { torre: t, piso: p }]);
    setPiso("");
  }

  async function abrir(p: PisoConPlano) {
    if (!p.plano) return setEditando({ p, url: null });
    setAbriendo(`${p.torre}|${p.piso}`);
    try {
      const url = miniaturas.get(p.plano.id) ?? URL.createObjectURL(await api.imagenPlano(p.plano.id));
      setEditando({ p, url });
    } catch (err) {
      setError(message(err));
    } finally {
      setAbriendo("");
    }
  }

  /** Reads the elements selected in the 3D viewer as the floor's reference. */
  async function usarSeleccion() {
    if (!viewer) return;
    setLeyendo(true);
    setError("");
    try {
      const datos = (await viewer.getSelection()) as unknown;
      const sel = (Array.isArray(datos) ? datos : ((datos as { data?: unknown } | null)?.data ?? [])) as SeleccionVisor;
      if (!sel.some((g) => g.objectRuntimeIds?.length)) throw new Error("No hay nada seleccionado en el visor 3D: seleccione la losa del piso (o una columna, o varios elementos) y vuelva a pulsar.");
      const s = await leerSeleccion(viewer, sel, 50);
      const conCaja = s.elementos.filter((e) => e.caja);
      const caja = cajaConjunta(conCaja.map((e) => e.caja as Caja));
      if (!caja) throw new Error("Los elementos seleccionados no tienen IFC GUID o no se pudo leer dónde están en el modelo.");
      const uno = conCaja[0];
      setElegido({
        refs: conCaja.map((e) => ({ modelId: e.modelId, guid: e.guid })),
        nombre: conCaja.length === 1 ? [uno.nombre, uno.clase ? nombreClase(uno.clase) : ""].filter(Boolean).join(" · ") || "1 elemento" : `${conCaja.length} elementos`,
        caja,
      });
    } catch (err) {
      setError(message(err));
    } finally {
      setLeyendo(false);
    }
  }

  async function aplicarCambio() {
    if (!cambiando) return;
    const { p, modo } = cambiando;
    setTrabajando(true);
    setError("");
    setAviso("");
    try {
      if (modo === "elemento") {
        if (!elegido) return;
        const actual = referencias.find((r) => r.torre === p.torre && r.piso === p.piso);
        const r = await api.asociarPiso({ torre: p.torre, piso: p.piso, ...elegido, version: actual?.version ?? 0 });
        setReferencias((l) => [...l.filter((x) => !(x.torre === p.torre && x.piso === p.piso)), r]);
        setAgregados((l) => (l.some((a) => a.torre === p.torre && a.piso === p.piso) || p.puntos || p.plano ? l : [...l, { torre: p.torre, piso: p.piso }]));
        setAviso(`${p.torre} · ${p.piso} quedó asociado a «${r.nombre}» (${textoCaja(r.caja)}): «Aislar piso» ya sabe dónde está.`);
      } else if (modo === "editar") {
        const t = normalizarSegmento(cambiando.torre);
        const q = normalizarSegmento(cambiando.piso);
        if (!CODIGO.test(t) || !CODIGO.test(q)) throw new Error("Torre y piso: de 2 a 6 letras o números (por ejemplo TR1 y P04).");
        if (t === p.torre && q === p.piso) return setCambiando(null);
        const enLista = agregados.some((a) => a.torre === p.torre && a.piso === p.piso);
        if (p.puntos || p.plano || !enLista) {
          const r = await api.renombrarPiso(p.torre, p.piso, t, q);
          setAviso(`${p.torre} · ${p.piso} ahora es ${r.torre} · ${r.piso}${r.puntos ? ` (${r.puntos} punto${r.puntos === 1 ? "" : "s"} con código nuevo)` : ""}.`);
        }
        setAgregados((l) => {
          const sin = l.filter((a) => !(a.torre === p.torre && a.piso === p.piso));
          return enLista && !sin.some((a) => a.torre === t && a.piso === q) ? [...sin, { torre: t, piso: q }] : sin;
        });
      } else {
        const conRef = referencias.some((r) => r.torre === p.torre && r.piso === p.piso);
        if (p.plano || conRef) await api.quitarPiso(p.torre, p.piso, cambiando.motivo);
        setAgregados((l) => l.filter((a) => !(a.torre === p.torre && a.piso === p.piso)));
        setAviso(`Se quitó ${p.torre} · ${p.piso}${p.plano || conRef ? " (lo que tenía queda en el historial)" : ""}.`);
      }
      setCambiando(null);
      await cargar();
      alCambiar?.();
      alCambiarPisos?.();
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando(false);
    }
  }

  /** Copies to «_Configuracion_y_Planos» each plan of the list whose floor file is not there yet, one after another. */
  async function copiarFaltantes(lista: PlanoVista[]) {
    if (!lista.length) return;
    const resultados = new Map((copias ?? []).map((c) => [c.id, c]));
    setCopiando({ hechos: 0, total: lista.length });
    for (const [i, p] of lista.entries()) {
      const lugar = `${p.torre} · ${p.piso}`;
      try {
        const r = await api.copiarPlanoCde(p.id, true);
        resultados.set(p.id, { id: p.id, lugar, ok: true, texto: r.yaEstaba ? "ya estaba en Trimble" : "copiado" });
      } catch (err) {
        resultados.set(p.id, { id: p.id, lugar, ok: false, texto: message(err).replace(/^El plano quedó guardado, pero no se copió a Trimble Connect: /, "no se copió: ") });
      }
      setCopias([...resultados.values()]);
      setCopiando({ hechos: i + 1, total: lista.length });
    }
    setCopiando(null);
  }

  const delPisoEditado = editando ? puntos.filter((x) => x.estado === "activo" && x.torre === editando.p.torre && x.piso === editando.p.piso) : [];

  return (
    <div style={{ marginTop: 8 }}>
      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "0 0 6px" }}>
        Primero ponga el plano de cada piso y calíbrelo: con él el mapa de las fotos muestra los puntos en su sitio y el radar orientado. Puede cargar un PDF o una imagen del plano arquitectónico, o tomar la vista de planta del modelo 3D.
      </p>
      {planos === null && <p style={{ fontSize: 12 }}>Cargando los planos…</p>}
      {error && <Notice kind="error" style={{ marginBottom: 6 }}>{error}</Notice>}
      {aviso && <Notice kind="info" style={{ marginBottom: 6 }}>{aviso}</Notice>}
      {puedeEditar && planos && planos.length > 0 && (
        <div style={{ margin: "0 0 8px" }}>
          <button
            style={boton}
            disabled={!!copiando}
            onClick={() => copiarFaltantes(planos)}
            title="Copia a «Inspección 360 › _Configuracion_y_Planos» de Trimble Connect el plano de cada piso que todavía no esté allí; los que ya están no se tocan"
          >
            {copiando ? `⏳ Copiando ${copiando.hechos} de ${copiando.total}…` : `⇪ Copiar a Trimble los planos que faltan (${planos.length})`}
          </button>
          {copias && (
            <div style={{ fontSize: 11.5, marginTop: 4, padding: "4px 8px", border: "1px solid var(--tc-gray-200)", borderRadius: 4, background: "#f8fafc" }}>
              <div style={{ color: "var(--tc-gray-500)", marginBottom: 2 }}>
                {copias.filter((c) => c.ok && c.texto === "copiado").length} copiado(s) · {copias.filter((c) => c.ok && c.texto !== "copiado").length} ya estaba(n) · {copias.filter((c) => !c.ok).length} con error — en Inspección 360 › _Configuracion_y_Planos
              </div>
              {copias.map((c) => (
                <div key={c.id} style={{ color: c.ok ? "#1e6b2e" : "#b3261e" }}>
                  {c.ok ? "✓" : "✕"} {c.lugar}: {c.texto}
                </div>
              ))}
              {!copiando && copias.some((c) => !c.ok) && (
                <button style={{ ...boton, marginTop: 4 }} onClick={() => copiarFaltantes(planos.filter((p) => copias.some((c) => c.id === p.id && !c.ok)))}>
                  Reintentar los que fallaron
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {planos !== null && pisos.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay pisos: agregue el primero abajo.</p>}
      {planos !== null && (
        <UnidadesConstructivas
          api={api}
          torres={torres}
          datos={unidades}
          error={errorUnidades}
          puedeEditar={puedeEditar}
          alCambiar={leerUnidades}
          alRenombrarTorre={async (de, a, r) => {
            // The floors added here without points or plan move with the tower too.
            setAgregados((l) => l.map((x) => (x.torre === de ? { ...x, torre: a } : x)));
            setAviso(`La torre ${de} ahora es ${a}${r.puntos ? ` (${r.puntos} punto${r.puntos === 1 ? "" : "s"} con código nuevo)` : ""}.`);
            await cargar();
            alCambiar?.();
            alCambiarPisos?.();
          }}
        />
      )}
      {gruposDeUnidad(torres, unidades?.unidades ?? null, unidades?.torres ?? null).map((g) => (
        <div key={g.clave}>
          {(g.unidad || g.sinUnidad) && (
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: g.sinUnidad ? "#6d4c00" : "#1d2b36", margin: "10px 0 2px" }}>
              {g.unidad ? g.unidad.nombre : "Sin unidad"}
              {g.unidad?.sigla && <span style={{ letterSpacing: 0.3 }}> · {g.unidad.sigla}</span>}
              {g.unidad && <span style={{ fontWeight: 400, letterSpacing: 0, textTransform: "none", color: "var(--tc-gray-500)" }}> · {NOMBRE_TIPO_UNIDAD[g.unidad.tipo]}</span>}
            </div>
          )}
          {g.torres.map((t) => (
        <div key={t} style={{ marginBottom: 8, marginLeft: g.unidad || g.sinUnidad ? 10 : 0 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--tc-gray-500)", margin: "4px 0" }}>
            {nombreTorre(t, unidades?.torres) === t ? t : `${nombreTorre(t, unidades?.torres)} (${t})`}
          </div>
          {pisos
            .filter((p) => p.torre === t)
            .map((p) => {
              const mini = p.plano ? miniaturas.get(p.plano.id) : undefined;
              const k = `${p.torre}|${p.piso}`;
              return (
                <div key={k} style={{ padding: "5px 0", borderBottom: "1px solid var(--tc-gray-100)" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <div style={{ width: 64, height: 48, flex: "0 0 auto", border: "1px solid var(--tc-gray-300)", borderRadius: 3, background: "#f5f7f9", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {mini ? <img src={mini} alt={`Plano ${p.torre} · ${p.piso}`} style={{ maxWidth: "100%", maxHeight: "100%" }} /> : <span style={{ fontSize: 18, color: "#b0bec5" }}>🗺</span>}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <b style={{ fontSize: 12.5 }}>{p.piso}</b>
                      <Estado p={p} />
                    </div>
                    <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>
                      {p.puntos ? `${p.puntos} punto${p.puntos === 1 ? "" : "s"}` : "sin puntos"}
                      {p.plano ? ` · ${p.plano.origen === "visor" ? "vista del visor 3D" : p.plano.nombreOriginal || "archivo"} · ${fmtFecha(p.plano.creado)}` : ""}
                    </div>
                    {(() => {
                      const r = referencias.find((x) => x.torre === p.torre && x.piso === p.piso);
                      return r ? (
                        <div style={{ fontSize: 11, color: "#1e6b2e", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={`Elemento de referencia: ${r.nombre} · ${textoCaja(r.caja)} · ${fmtFecha(r.creado)}`}>
                          📍 {r.nombre} · {textoCaja(r.caja)}
                        </div>
                      ) : null;
                    })()}
                  </div>
                  {puedeEditar && (
                    <button style={boton} disabled={abriendo === k} onClick={() => abrir(p)}>
                      {abriendo === k ? "Abriendo…" : !p.plano ? "Poner plano" : p.plano.calibracion ? "Cambiar / calibrar" : "Calibrar"}
                    </button>
                  )}
                  {puedeEditar && (
                    <>
                      <button
                        style={{ ...boton, padding: "3px 6px" }}
                        title={viewer ? "Asociar el piso a un elemento del visor 3D (su losa, una columna…), para saber dónde está y poder aislarlo" : "Abra la extensión en el visor 3D para asociar un elemento"}
                        aria-label={`Asociar ${p.torre} · ${p.piso} a un elemento del visor 3D`}
                        disabled={!viewer}
                        onClick={() => {
                          setAviso("");
                          setError("");
                          setElegido(null);
                          setCambiando({ p, modo: "elemento", torre: p.torre, piso: p.piso, motivo: "" });
                        }}
                      >
                        📍
                      </button>
                      <button
                        style={{ ...boton, padding: "3px 6px" }}
                        title="Editar el nombre de la torre y del piso"
                        aria-label={`Editar ${p.torre} · ${p.piso}`}
                        onClick={() => {
                          setAviso("");
                          setError("");
                          setCambiando({ p, modo: "editar", torre: p.torre, piso: p.piso, motivo: "" });
                        }}
                      >
                        ✎
                      </button>
                      <button
                        style={{ ...boton, padding: "3px 6px", ...(p.puntos ? { opacity: 0.45, cursor: "not-allowed" } : { color: "#b3261e" }) }}
                        title={p.puntos ? "Tiene puntos activos: edite el piso para pasarlos a otro, o desactive los puntos, antes de quitarlo" : "Quitar este piso"}
                        aria-label={`Quitar ${p.torre} · ${p.piso}`}
                        disabled={p.puntos > 0}
                        onClick={() => {
                          setAviso("");
                          setError("");
                          setCambiando({ p, modo: "quitar", torre: p.torre, piso: p.piso, motivo: "" });
                        }}
                      >
                        🗑
                      </button>
                    </>
                  )}
                </div>
                {cambiando && cambiando.p.torre === p.torre && cambiando.p.piso === p.piso && (
                  <div style={{ margin: "6px 0 2px 72px", padding: 8, background: "#f7f9fa", border: "1px solid var(--tc-gray-300)", borderRadius: 4, fontSize: 12 }}>
                    {cambiando.modo === "elemento" ? (
                      (() => {
                        const actual = referencias.find((r) => r.torre === p.torre && r.piso === p.piso);
                        return (
                          <>
                            <b>Elemento de referencia de {p.torre} · {p.piso}</b>
                            <p style={{ margin: "4px 0 0" }}>
                              Seleccione en el visor 3D la <b>losa de este piso</b> (o una columna, o varios elementos del piso) y pulse «Usar la selección». Con ella el sistema sabe a qué nivel está el piso y su contorno, y «Aislar piso» crea la caja de sección de todo el piso aunque no tenga puntos.
                            </p>
                            {actual && (
                              <p style={{ margin: "4px 0 0", color: "#6d4c00" }}>
                                Ahora: «{actual.nombre}» ({textoCaja(actual.caja)}, {fmtFecha(actual.creado)} por {actual.creadoPor}). Si guarda otro, este queda en el historial.
                              </p>
                            )}
                            <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                              <button style={boton} onClick={usarSeleccion} disabled={leyendo || trabajando}>{leyendo ? "Leyendo…" : "Usar la selección del visor"}</button>
                              {elegido && <span style={{ color: "#1e6b2e" }}>✓ «{elegido.nombre}» · {textoCaja(elegido.caja)}</span>}
                            </div>
                          </>
                        );
                      })()
                    ) : cambiando.modo === "editar" ? (
                      <>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          Torre
                          <input value={cambiando.torre} onChange={(e) => setCambiando({ ...cambiando, torre: e.target.value })} maxLength={12} style={{ ...baseInput, width: 80, fontSize: 12 }} disabled={trabajando} />
                          Piso
                          <input value={cambiando.piso} onChange={(e) => setCambiando({ ...cambiando, piso: e.target.value })} maxLength={12} style={{ ...baseInput, width: 80, fontSize: 12 }} disabled={trabajando} onKeyDown={(e) => e.key === "Enter" && aplicarCambio()} />
                        </div>
                        {p.puntos > 0 && (
                          <p style={{ margin: "6px 0 0", color: "#6d4c00" }}>
                            {p.puntos === 1 ? "El punto de este piso cambia" : `Los ${p.puntos} puntos de este piso cambian`} de código (…-{p.torre}-{p.piso}-… → …-{normalizarSegmento(cambiando.torre) || "?"}-{normalizarSegmento(cambiando.piso) || "?"}-…); el código anterior queda en su historial. Las fotos ya subidas al CDE conservan su nombre de archivo. Si el piso nuevo ya existe, los puntos se unen a él.
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <b>¿Quitar {p.torre} · {p.piso}?</b>
                        {p.plano ? (
                          <div style={{ marginTop: 6 }}>
                            Su plano deja de usarse y queda en el historial. Motivo:
                            <input value={cambiando.motivo} onChange={(e) => setCambiando({ ...cambiando, motivo: e.target.value })} maxLength={200} placeholder="Piso creado por error" style={{ ...baseInput, width: "100%", fontSize: 12, marginTop: 4 }} disabled={trabajando} />
                          </div>
                        ) : (
                          <span> No tiene puntos ni plano{referencias.some((r) => r.torre === p.torre && r.piso === p.piso) ? "; su elemento de referencia queda en el historial" : ""}.</span>
                        )}
                      </>
                    )}
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 6 }}>
                      <button style={boton} onClick={() => setCambiando(null)} disabled={trabajando}>Cancelar</button>
                      <button
                        style={{ ...boton, ...(cambiando.modo === "quitar" ? { borderColor: "#b3261e", color: "#b3261e" } : { background: "#0063a3", color: "#fff", borderColor: "#0063a3" }) }}
                        onClick={aplicarCambio}
                        disabled={trabajando || (cambiando.modo === "quitar" && !!p.plano && cambiando.motivo.trim().length < 3) || (cambiando.modo === "elemento" && !elegido)}
                      >
                        {trabajando ? "Guardando…" : cambiando.modo === "quitar" ? "Quitar piso" : cambiando.modo === "elemento" ? "Guardar elemento" : "Guardar"}
                      </button>
                    </div>
                  </div>
                )}
                </div>
              );
            })}
        </div>
          ))}
        </div>
      ))}
      {puedeEditar && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 6, fontSize: 12 }}>
          + Agregar piso:
          <input value={torre} onChange={(e) => setTorre(e.target.value)} placeholder="Torre (TR1)" maxLength={12} list="i360-codigos-torre" title="Código de la torre: escríbalo o escoja una de la lista" style={{ ...baseInput, width: 90, fontSize: 12 }} />
          {/* The towers already known (with floors, or added in «Torres» without floors yet). */}
          <datalist id="i360-codigos-torre">
            {[...new Set([...torres, ...(unidades?.torres ?? []).map((x) => x.torre)])].map((t) => (
              <option key={t} value={t}>
                {nombreTorre(t, unidades?.torres)}
              </option>
            ))}
          </datalist>
          <input value={piso} onChange={(e) => setPiso(e.target.value)} placeholder="Piso (P04)" maxLength={12} style={{ ...baseInput, width: 90, fontSize: 12 }} onKeyDown={(e) => e.key === "Enter" && agregar()} />
          <button style={boton} onClick={agregar}>Agregar</button>
        </div>
      )}
      {editando && (
        <PlanoPiso
          api={api}
          viewer={viewer}
          torre={editando.p.torre}
          piso={editando.p.piso}
          pisoZ={delPisoEditado.length ? delPisoEditado.reduce((s, x) => s + (x.z - x.alturaM), 0) / delPisoEditado.length : null}
          puntos={puntosParaCalibrar(editando.p, puntos)}
          limites={limitesDe(delPisoEditado, 6)}
          actual={editando.p.plano && editando.url ? { vista: editando.p.plano, url: editando.url } : null}
          referencia={(() => {
            const r = referencias.find((x) => x.torre === editando.p.torre && x.piso === editando.p.piso);
            return r ? { nombre: r.nombre, caja: r.caja } : null;
          })()}
          alPedirClicModelo={alPedirClicModelo}
          alCancelarClicModelo={alCancelarClicModelo}
          alGuardar={(avisoCopia) => {
            setEditando(null);
            setAviso(avisoCopia ?? "");
            cargar();
            alCambiar?.();
          }}
          alCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}
