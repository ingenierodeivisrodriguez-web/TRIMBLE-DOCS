"use client";

// The form of a new capture point, after the person clicked the floor where the tripod goes (redesign of
// 04-12-2026): the code being created on top, the floor found where the tripod was placed (by the floors'
// height bands, 08-12-2026; it follows the tripod when it is moved), else the isolated level (or chosen from two
// lists, 08-12-2026: the configured towers grouped by constructive unit, then that tower's floors with their
// plan; «+ Otra torre…» / «+ Otro piso…» type one not configured yet), the unit with chips of the floor's
// units, and the setting-out details (height, zone, physical reference) folded away.

import { useEffect, useMemo, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { errorSegmento, normalizarSegmento, siguienteNumero, unidadesDelPiso } from "../../lib/inspeccion-360/codigos";
import { type DatosMapa, etiquetaPiso, limitesDe, pisoDelToque, pisosDelProyecto, type PuntoMapa } from "../../lib/inspeccion-360/mapa";
import type { ReferenciaPiso } from "../../lib/inspeccion-360/pisos";
import { alturaValida, codigoCortoNuevo, lenteDelTripode } from "../../lib/inspeccion-360/tripode";
import { ALTURA_INICIAL_M, type PlanoVista, type PuntoVista, type Vec3 } from "../../lib/inspeccion-360/types";
import { etiquetaTorre, etiquetaUnidad, gruposDeUnidad, nombreDePiso, type TorreObra, type UnidadConstructiva } from "../../lib/inspeccion-360/unidades";
import { baseInput, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";
import MapaPiso, { CanalVista } from "./MapaPiso";
import { usePlanoFondo } from "./planoFondo";

export interface Toque {
  piso3d: Vec3;
  modelId: string;
  versionId: string | null;
  /** The viewer's runtime id of the touched element, to read its IFC GUID. */
  runtimeId?: number;
}

/** What «Guardar y otro» keeps for the next point (and the message of the one just saved). */
export interface Continuacion {
  torre: string;
  piso: string;
  unidad: string;
  altura: string;
  zona: string;
  aviso: string;
}

/** Trimble blue (Modus), the form's accent. */
const AZUL = "#0063A3";
/** The option of the tower and floor lists that types one not configured yet. */
const OTRO = "__otro__";

export default function NuevoPunto({
  api,
  codigoProyecto,
  toque,
  puntos,
  sugerencia,
  planos,
  alGuardar,
  alCancelar,
  elementoTocado,
  alCambiarTripode,
  alMoverTripode,
  aislado,
  nombresTorres,
  unidades,
  referencias,
  continuar,
  alGuardarYOtro,
}: {
  api: I360Api;
  codigoProyecto: string;
  toque: Toque;
  puntos: PuntoVista[];
  sugerencia: { torre: string; piso: string; unidad: string } | null;
  /** The floors' plans in force (initial configuration); null when they could not be read. */
  planos?: PlanoVista[] | null;
  alGuardar: (p: PuntoVista) => void;
  alCancelar: () => void;
  /** The touched element (name or IFC GUID), read from the viewer after the click; null while unknown. */
  elementoTocado?: string | null;
  /** Called when the tripod's height or the point's short code change, to redraw the provisional tripod. */
  alCambiarTripode?: (t: { alturaM: number; codigoCorto: string | null }) => void;
  /** Turns the click in the model on again, to move the tripod (if the viewer turned it off). */
  alMoverTripode?: () => void;
  /** The floor isolated in the 3D viewer: the new point goes there unless the person changes it. */
  aislado?: { torre: string; piso: string } | null;
  /** The towers in force (name, unit), to name the floor and list them; null when they could not be read. */
  nombresTorres?: readonly Pick<TorreObra, "torre" | "nombre" | "unidad">[] | null;
  /** The constructive units in force, to group the towers' list; null when they could not be read. */
  unidades?: readonly Pick<UnidadConstructiva, "clave" | "tipo" | "nombre" | "sigla" | "orden">[] | null;
  /** The floors' reference elements: they say where each floor is (to find the tripod's floor) and are in the floors' list too. */
  referencias?: readonly Pick<ReferenciaPiso, "torre" | "piso" | "caja">[];
  /** After «Guardar y otro»: the floor, unit, height and zone of the point just saved, kept for this one. */
  continuar?: Continuacion | null;
  /** «Guardar y otro»: saves and gets ready for the next point (what to keep goes along). */
  alGuardarYOtro?: (p: PuntoVista, sigue: Continuacion) => void;
}) {
  // The floor where the tripod was placed (its height, and the outline of the floor's reference element) comes
  // first; else the one kept by «Guardar y otro», the isolated one or the chosen point's.
  const [detectado, setDetectado] = useState(() => pisoDelToque(toque.piso3d, puntos, referencias ?? []));
  const inicial = detectado ?? continuar ?? aislado ?? sugerencia;
  const mismoPiso = (o: { torre: string; piso: string } | null | undefined) => !!o && o.torre === inicial?.torre && o.piso === inicial?.piso;
  const [torre, setTorre] = useState(inicial?.torre ?? "");
  const [piso, setPiso] = useState(inicial?.piso ?? "");
  // The unit is kept only on the same floor it came from.
  const [unidad, setUnidad] = useState(mismoPiso(continuar) ? (continuar?.unidad ?? "") : mismoPiso(sugerencia) ? (sugerencia?.unidad ?? "") : "");
  const [espacio, setEspacio] = useState("");
  const [zona, setZona] = useState(continuar?.zona ?? "");
  const [referencia, setReferencia] = useState("");
  const [altura, setAltura] = useState(continuar?.altura ?? String(ALTURA_INICIAL_M));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  // With a floor already known (isolated or suggested), the tower and floor fields stay folded behind «Cambiar».
  const [cambiandoNivel, setCambiandoNivel] = useState(!inicial?.torre || !inicial?.piso);
  // «+ Otra torre…» / «+ Otro piso…» chosen: the code is typed (one not configured yet).
  const [torreLibre, setTorreLibre] = useState(false);
  const [pisoLibre, setPisoLibre] = useState(false);
  // Once the person chooses the tower or floor, moving the tripod no longer changes them.
  const [nivelManual, setNivelManual] = useState(false);
  const ponerTorre = (v: string) => {
    setNivelManual(true);
    setTorre(v);
  };
  const ponerPiso = (v: string) => {
    setNivelManual(true);
    setPiso(v);
  };
  // The tripod was moved: its floor is found again and, unless the person chose one, the form follows it.
  useEffect(() => {
    const d = pisoDelToque(toque.piso3d, puntos, referencias ?? []);
    const antes = detectado;
    setDetectado(d);
    if (nivelManual) return;
    if (!d) {
      // It left the floor it had filled for a place of no known floor: never keep that floor silently.
      if (antes && torre === antes.torre && piso === antes.piso) {
        setTorre("");
        setPiso("");
        setCambiandoNivel(true);
      }
      return;
    }
    setTorre(d.torre);
    setPiso(d.piso);
    setTorreLibre(false);
    setPisoLibre(false);
    setCambiandoNivel(false);
    // Only a new tripod position finds the floor again.
  }, [toque.piso3d]);
  const [replanteoAbierto, setReplanteoAbierto] = useState(false);

  const partes = { torre: normalizarSegmento(torre), piso: normalizarSegmento(piso), unidad: normalizarSegmento(unidad) };
  // The configured floors (points, plans, reference elements) and towers (those and the ones added without floors yet).
  const pisos = useMemo(() => pisosDelProyecto(puntos, planos ?? [], referencias ?? []), [puntos, planos, referencias]);
  const configurados = pisos.filter((p) => p.plano);
  const codigosTorre = [...new Set([...pisos.map((p) => p.torre), ...(nombresTorres ?? []).map((t) => t.torre)])];
  const gruposTorre = gruposDeUnidad(codigosTorre, unidades ?? null, nombresTorres ?? null);
  const pisosDeTorre = pisos.filter((p) => p.torre === partes.torre);
  // A typed code (or none to choose from) shows the box to type it; otherwise, the list.
  const escribirTorre = torreLibre || codigosTorre.length === 0 || (partes.torre !== "" && !codigosTorre.includes(partes.torre));
  const escribirPiso = pisoLibre || (partes.torre !== "" && pisosDeTorre.length === 0) || (partes.piso !== "" && !pisosDeTorre.some((p) => p.piso === partes.piso));
  const elegido = configurados.find((p) => p.torre === partes.torre && p.piso === partes.piso);
  const sinPlano = configurados.length > 0 && partes.torre && partes.piso && !elegido;
  const errores = (["torre", "piso", "unidad"] as const).map((k) => (partes[k] ? errorSegmento(k, partes[k]) : "")).filter(Boolean);
  const completo = partes.torre && partes.piso && partes.unidad && errores.length === 0;
  const numero = useMemo(() => siguienteNumero(puntos, partes.torre, partes.piso, partes.unidad), [puntos, partes.torre, partes.piso, partes.unidad]);
  const codigo = completo ? `${codigoProyecto}-${partes.torre}-${partes.piso}-${partes.unidad}-C${String(numero).padStart(2, "0")}` : "";
  const unidadesPiso = useMemo(() => (partes.torre && partes.piso ? unidadesDelPiso(puntos, partes.torre, partes.piso) : []), [puntos, partes.torre, partes.piso]);
  const estadoPlano = elegido ? (elegido.plano?.calibracion ? "plano calibrado ✓" : "plano sin calibrar") : "sin plano";
  // The provisional tripod in the viewer follows a valid height and the point's short code.
  const alturaM = alturaValida(altura);
  const codigoCorto = codigoCortoNuevo(numero, Boolean(completo));
  useEffect(() => {
    if (alturaM !== null) alCambiarTripode?.({ alturaM, codigoCorto });
  }, [alturaM, codigoCorto, alCambiarTripode]);
  // A height that is not valid opens the setting-out details, where it is fixed.
  useEffect(() => {
    if (alturaM === null) setReplanteoAbierto(true);
  }, [alturaM]);
  const lente = lenteDelTripode(toque.piso3d, alturaM ?? ALTURA_INICIAL_M);
  // «Ubicación en plano 2D»: the floor's calibrated plan with its points in grey and the new one in blue.
  const pisoListo = Boolean(partes.torre && partes.piso && !errorSegmento("torre", partes.torre) && !errorSegmento("piso", partes.piso));
  const { fondo } = usePlanoFondo(api, pisoListo ? partes.torre : "", pisoListo ? partes.piso : "", true);
  const canal = useMemo(() => new CanalVista(), []);
  const datosMapa = useMemo<DatosMapa | null>(() => {
    if (!fondo?.vista.calibracion) return null;
    const existentes: PuntoMapa[] = puntos
      .filter((p) => p.estado === "activo" && p.torre === partes.torre && p.piso === partes.piso)
      .map((p) => ({ id: p.id, etiqueta: `C${String(p.numero).padStart(2, "0")}`, codigo: p.codigo, espacio: p.espacio, x: p.x, y: p.y, conFotos: false }));
    const nuevo: PuntoMapa = { id: "nuevo", etiqueta: codigoCorto ?? "Nuevo", codigo: codigo || "Punto nuevo", espacio, x: toque.piso3d[0], y: toque.piso3d[1], conFotos: false };
    const todos = [...existentes, nuevo];
    const limites = limitesDe(todos);
    if (!limites) return null;
    return {
      titulo: nombreDePiso(partes.torre, partes.piso, nombresTorres),
      actualId: "nuevo",
      rumbo: null,
      puntos: todos,
      limites,
      plano: null,
      fondo: { url: fondo.url, blob: fondo.blob, ancho: fondo.vista.ancho, alto: fondo.vista.alto, calibracion: fondo.vista.calibracion },
    };
  }, [fondo, puntos, partes.torre, partes.piso, codigoCorto, codigo, espacio, toque.piso3d, nombresTorres]);
  const falta = !partes.torre || !partes.piso ? "Falta el nivel (torre y piso)." : !partes.unidad ? "Falta la unidad." : errores[0] || (alturaM === null ? "La altura del trípode va de 0,50 a 2,50 m." : "");

  async function guardar(siguiente = false) {
    const h = alturaValida(altura);
    if (h === null) {
      setReplanteoAbierto(true);
      return setError("La altura del trípode va de 0,50 a 2,50 m.");
    }
    setGuardando(true);
    setError("");
    try {
      const p = await api.crearPunto({ ...partes, espacio, zona, referenciaFisica: referencia, alturaM: h, modelId: toque.modelId, versionId: toque.versionId, piso3d: toque.piso3d });
      if (siguiente && alGuardarYOtro) alGuardarYOtro(p, { ...partes, altura, zona, aviso: `Punto ${p.codigo} guardado. Haga clic en la losa para ubicar el siguiente.` });
      else alGuardar(p);
    } catch (err) {
      setError(message(err));
      setGuardando(false);
    }
  }

  const etiqueta = (texto: string, obligatorio = false) => (
    <label style={{ ...labelStyle, fontSize: 12, marginBottom: 2 }}>
      {texto}
      {obligatorio && <span style={{ color: "#DA212C" }}> *</span>}
    </label>
  );
  const campo = (titulo: string, valor: string, cambiar: (v: string) => void, ayuda: string, ancho = "100%", lista?: string) => (
    <div style={{ flex: `1 1 ${ancho}` }}>
      {etiqueta(titulo)}
      <input value={valor} onChange={(e) => cambiar(e.target.value)} placeholder={ayuda} title={ayuda} list={lista} style={{ ...baseInput, width: "100%" }} />
    </div>
  );
  const chip = (activo: boolean): React.CSSProperties => ({
    fontSize: 11,
    padding: "2px 8px",
    borderRadius: 4,
    cursor: "pointer",
    fontVariantNumeric: "tabular-nums",
    border: `1px solid ${activo ? AZUL : "#CBCDD6"}`,
    background: activo ? "#EBF5FC" : "#F3F3F7",
    color: activo ? AZUL : "#252A2E",
    fontWeight: activo ? 600 : 400,
  });

  return (
    <div style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, marginTop: 8, background: "#fff", overflow: "hidden" }}>
      <div style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
        <b style={{ fontSize: 13 }}>Nuevo punto de captura</b>

        {continuar?.aviso && (
          <div style={{ background: "#E8F5EC", border: "1px solid #9BD3AE", color: "#1E6B3A", borderRadius: 4, padding: "6px 9px", fontSize: 12 }}>✓ {continuar.aviso}</div>
        )}

        <div style={{ background: AZUL, color: "#fff", borderRadius: 4, padding: "7px 10px", fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
          Código a crear: {codigo ? <b>{codigo}</b> : <span style={{ opacity: 0.85 }}>complete el nivel y la unidad</span>}
        </div>

        {!cambiandoNivel ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #CBCDD6", borderRadius: 4, padding: "6px 9px", fontSize: 12 }}>
            <span style={{ flex: 1 }}>
              Nivel: <b>{nombreDePiso(partes.torre, partes.piso, nombresTorres)}</b>{" "}
              <span style={{ color: elegido?.plano?.calibracion ? "#1E8A44" : "var(--tc-gray-500)" }}>({estadoPlano})</span>
              {aislado && aislado.torre === partes.torre && aislado.piso === partes.piso ? (
                <span style={{ color: "var(--tc-gray-500)" }}> · piso aislado</span>
              ) : (
                detectado &&
                detectado.torre === partes.torre &&
                detectado.piso === partes.piso && (
                  <span style={{ color: "var(--tc-gray-500)" }} title="La torre y el piso salen de la altura del clic y del sitio de los pisos configurados">
                    {" "}
                    · según el sitio del trípode
                  </span>
                )
              )}
            </span>
            <button style={{ ...linkButton, fontSize: 11.5 }} onClick={() => setCambiandoNivel(true)} title="Elegir otra torre y piso">
              Cambiar
            </button>
          </div>
        ) : (
          <div>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 45%", minWidth: 0 }}>
                {etiqueta("Torre")}
                {escribirTorre ? (
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <input
                      aria-label="Código de la torre"
                      value={torre}
                      onChange={(e) => ponerTorre(normalizarSegmento(e.target.value))}
                      placeholder="Ej.: TR1"
                      title="Código de una torre que aún no está configurada (por ejemplo TR1)"
                      autoFocus={torreLibre}
                      style={{ ...baseInput, width: "100%" }}
                    />
                    {codigosTorre.length > 0 && (
                      <button
                        style={{ ...linkButton, fontSize: 11.5, whiteSpace: "nowrap" }}
                        title="Volver a la lista de torres configuradas"
                        onClick={() => {
                          setTorreLibre(false);
                          setPisoLibre(false);
                          ponerTorre("");
                          ponerPiso("");
                        }}
                      >
                        Lista
                      </button>
                    )}
                  </div>
                ) : (
                  <select
                    aria-label="Torre"
                    value={partes.torre}
                    onChange={(e) => {
                      const t = e.target.value;
                      setPisoLibre(false);
                      if (t === OTRO) {
                        setTorreLibre(true);
                        ponerTorre("");
                        ponerPiso("");
                        return;
                      }
                      ponerTorre(t);
                      // The floor stays only if the chosen tower has it.
                      if (!pisos.some((p) => p.torre === t && p.piso === partes.piso)) ponerPiso("");
                    }}
                    style={{ ...baseInput, width: "100%" }}
                  >
                    <option value="">— Elegir torre —</option>
                    {gruposTorre.map((g) =>
                      g.unidad || (g.sinUnidad && gruposTorre.length > 1) ? (
                        <optgroup key={g.clave} label={g.unidad ? etiquetaUnidad(g.unidad) : "Sin unidad"}>
                          {g.torres.map((t) => (
                            <option key={t} value={t}>
                              {etiquetaTorre(t, nombresTorres)}
                            </option>
                          ))}
                        </optgroup>
                      ) : (
                        g.torres.map((t) => (
                          <option key={t} value={t}>
                            {etiquetaTorre(t, nombresTorres)}
                          </option>
                        ))
                      ),
                    )}
                    <option value={OTRO}>+ Otra torre…</option>
                  </select>
                )}
              </div>
              <div style={{ flex: "1 1 45%", minWidth: 0 }}>
                {etiqueta("Piso")}
                {escribirPiso ? (
                  <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <input
                      aria-label="Código del piso"
                      value={piso}
                      onChange={(e) => ponerPiso(normalizarSegmento(e.target.value))}
                      placeholder="Ej.: P05"
                      title="Código de un piso que aún no está configurado (por ejemplo P05)"
                      autoFocus={pisoLibre}
                      style={{ ...baseInput, width: "100%" }}
                    />
                    {pisosDeTorre.length > 0 && (
                      <button
                        style={{ ...linkButton, fontSize: 11.5, whiteSpace: "nowrap" }}
                        title="Volver a la lista de pisos de la torre"
                        onClick={() => {
                          setPisoLibre(false);
                          ponerPiso("");
                        }}
                      >
                        Lista
                      </button>
                    )}
                  </div>
                ) : (
                  <select
                    aria-label="Piso"
                    value={partes.piso}
                    disabled={!partes.torre}
                    title={partes.torre ? undefined : "Elija primero la torre"}
                    onChange={(e) => {
                      if (e.target.value === OTRO) {
                        setPisoLibre(true);
                        ponerPiso("");
                      } else ponerPiso(e.target.value);
                    }}
                    style={{ ...baseInput, width: "100%" }}
                  >
                    <option value="">{partes.torre ? "— Elegir piso —" : "— Elija la torre —"}</option>
                    {pisosDeTorre.map((p) => (
                      <option key={p.piso} value={p.piso}>
                        {etiquetaPiso(p)}
                      </option>
                    ))}
                    {partes.torre && <option value={OTRO}>+ Otro piso…</option>}
                  </select>
                )}
              </div>
              {partes.torre && partes.piso && (
                <button style={{ ...linkButton, fontSize: 11.5, marginBottom: 6 }} onClick={() => setCambiandoNivel(false)}>
                  Listo
                </button>
              )}
            </div>
          </div>
        )}

        {detectado && partes.torre && partes.piso && (detectado.torre !== partes.torre || detectado.piso !== partes.piso) && (
          <div role="status" style={{ display: "flex", alignItems: "center", gap: 8, background: "#FFF6E0", border: "1px solid #F0CF8A", color: "#7A4F00", borderRadius: 4, padding: "5px 9px", fontSize: 11.5 }}>
            <span style={{ flex: 1 }}>
              ⚠ Por su altura, el trípode está en <b>{nombreDePiso(detectado.torre, detectado.piso, nombresTorres)}</b>, no en {nombreDePiso(partes.torre, partes.piso, nombresTorres)}.
            </span>
            <button
              style={{ ...linkButton, fontSize: 11.5, whiteSpace: "nowrap" }}
              onClick={() => {
                setNivelManual(false);
                setTorreLibre(false);
                setPisoLibre(false);
                setTorre(detectado.torre);
                setPiso(detectado.piso);
                setCambiandoNivel(false);
              }}
            >
              Usar ese piso
            </button>
          </div>
        )}

        <div style={{ border: `1px solid ${AZUL}`, background: "#E6F1FB", color: "#0C447C", borderRadius: 6, padding: "6px 9px", fontSize: 11.5, lineHeight: 1.5 }}>
          <b style={{ fontSize: 12 }}>📍 Trípode provisional ubicado</b>
          <div style={{ fontVariantNumeric: "tabular-nums" }}>
            Losa x {toque.piso3d[0].toFixed(3)} · y {toque.piso3d[1].toFixed(3)} · z {toque.piso3d[2].toFixed(3)} m
          </div>
          <div style={{ fontVariantNumeric: "tabular-nums" }}>
            {alturaM === null ? "Altura no válida: el trípode se queda con la última altura válida." : `Lente a z ${lente[2].toFixed(3)} m (${alturaM.toFixed(2)} m sobre la losa)`}
          </div>
          {elementoTocado && <div title={elementoTocado} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Sobre: {elementoTocado}</div>}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 2, color: "#185FA5" }}>
            <span style={{ flex: 1 }}>Haga clic en otro punto del piso para moverlo; Esc o «Cancelar» lo borran.</span>
            {alMoverTripode && (
              <button onClick={alMoverTripode} title="Vuelve a activar el clic en el modelo para mover el trípode" style={{ ...linkButton, fontSize: 11.5, color: AZUL, whiteSpace: "nowrap" }}>
                ✥ Mover trípode
              </button>
            )}
          </div>
        </div>

        <div>
          {etiqueta("Unidad", true)}
          <input
            value={unidad}
            onChange={(e) => setUnidad(e.target.value)}
            placeholder="APT501, HALL, FACHADA…"
            title="La unidad del código: apartamento, local, hall, fachada…"
            style={{ ...baseInput, width: "100%", borderColor: AZUL, fontVariantNumeric: "tabular-nums" }}
          />
          {unidadesPiso.length > 0 && (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 5 }} title="Unidades que ya tienen puntos en este piso">
              {unidadesPiso.map((u) => (
                <button key={u} type="button" style={chip(partes.unidad === u)} onClick={() => setUnidad(u)}>
                  {u}
                </button>
              ))}
            </div>
          )}
        </div>

        {campo("Espacio", espacio, setEspacio, "Sala - comedor, Alcoba principal, Baño…")}

        <div style={{ border: "1px solid #CBCDD6", borderRadius: 4 }}>
          <button
            type="button"
            onClick={() => setReplanteoAbierto((v) => !v)}
            aria-expanded={replanteoAbierto}
            style={{ display: "flex", width: "100%", alignItems: "center", gap: 6, background: "none", border: "none", padding: "7px 9px", cursor: "pointer", fontSize: 12, fontWeight: 600, color: "#252A2E", textAlign: "left" }}
          >
            <span>{replanteoAbierto ? "▾" : "▸"}</span>
            <span style={{ flex: 1 }}>Detalles de replanteo (altura, zona, referencia)</span>
            <span style={{ fontWeight: 400, fontSize: 11, background: alturaM === null ? "#FDECEC" : "#F3F3F7", color: alturaM === null ? "#DA212C" : "#252A2E", borderRadius: 4, padding: "1px 6px", fontVariantNumeric: "tabular-nums" }}>
              {alturaM === null ? "altura no válida" : `${alturaM.toFixed(2)} m`}
            </span>
          </button>
          {replanteoAbierto && (
            <div style={{ padding: "0 9px 9px", display: "flex", flexDirection: "column", gap: 6 }}>
              {campo("Altura trípode (m)", altura, setAltura, "1.50")}
              {campo("Zona", zona, setZona, "Zona social, Zona húmeda, Eje B-3…")}
              {campo("Referencia física", referencia, setReferencia, "A 1,20 m del muro de fachada y 1,80 m del muro de la alcoba 2")}
            </div>
          )}
        </div>

        {errores.length > 0 && <Notice kind="warning">{errores[0]}</Notice>}
        <div style={{ border: "1px solid #E0E1E9", borderRadius: 4, padding: 8 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
            <b style={{ flex: 1, fontSize: 12 }}>Ubicación en plano 2D</b>
            <span style={{ fontSize: 11, color: "var(--tc-gray-500)", fontVariantNumeric: "tabular-nums" }}>
              X {toque.piso3d[0].toFixed(2)} · Y {toque.piso3d[1].toFixed(2)}
            </span>
          </div>
          {!pisoListo ? (
            <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: 0 }}>Elija el nivel para ver el plano del piso.</p>
          ) : fondo === undefined ? (
            <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: 0 }}>⏳ Cargando el plano de {nombreDePiso(partes.torre, partes.piso, nombresTorres)}…</p>
          ) : datosMapa ? (
            <MapaPiso datos={datosMapa} canal={canal} aspecto={1.6} ancho={380} notaSinRadar="El punto nuevo va en azul: otro clic en la losa del modelo lo mueve." />
          ) : (
            <Notice kind="info">
              {sinPlano || !fondo ? "Este piso aún no tiene plano" : "El plano de este piso aún no está calibrado"}: puede guardar el punto con sus coordenadas 3D y
              ponerle el plano después en ⚙ → Planos de los pisos.
            </Notice>
          )}
        </div>
        {error && <Notice kind="error">{error}</Notice>}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderTop: "1px solid var(--tc-gray-200, #E0E1E9)", background: "#FAFAFC" }}>
        <span style={{ flex: 1, fontSize: 11, color: "var(--tc-gray-500)" }}>{guardando ? "" : falta}</span>
        <button style={{ ...linkButton, fontSize: 12.5 }} onClick={alCancelar} disabled={guardando}>
          ✕ Cancelar
        </button>
        {alGuardarYOtro && (
          <button
            style={{ background: "#fff", color: AZUL, border: `1px solid ${AZUL}`, borderRadius: 4, padding: "5px 10px", fontSize: 12.5, cursor: completo && !guardando ? "pointer" : "default", opacity: completo && !guardando ? 1 : 0.5 }}
            onClick={() => guardar(true)}
            disabled={!completo || guardando}
            title={falta || "Guarda el punto y deja listo el siguiente en el mismo piso y unidad"}
          >
            Guardar y otro
          </button>
        )}
        <button
          style={{ background: AZUL, color: "#fff", border: "none", borderRadius: 4, padding: "6px 14px", fontSize: 12.5, fontWeight: 600, cursor: completo && !guardando ? "pointer" : "default", opacity: completo && !guardando ? 1 : 0.5 }}
          onClick={() => guardar()}
          disabled={!completo || guardando}
          title={falta || "Guarda el punto y abre su ficha"}
        >
          {guardando ? "Guardando…" : "Guardar punto"}
        </button>
      </div>
    </div>
  );
}
