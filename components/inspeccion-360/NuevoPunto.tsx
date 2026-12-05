"use client";

// The form of a new capture point, after the person clicked the floor where the tripod goes (redesign of
// 04-12-2026): the code being created on top, the floor taken from the isolated level (or chosen from the
// floors configured in «Planos de los pisos»), the unit with chips of the floor's units, and the setting-out
// details (height, zone, physical reference) folded away.

import { useEffect, useMemo, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { errorSegmento, normalizarSegmento, siguienteNumero, unidadesDelPiso } from "../../lib/inspeccion-360/codigos";
import { pisosDelProyecto } from "../../lib/inspeccion-360/mapa";
import { alturaValida, codigoCortoNuevo, lenteDelTripode } from "../../lib/inspeccion-360/tripode";
import { ALTURA_INICIAL_M, type PlanoVista, type PuntoVista, type Vec3 } from "../../lib/inspeccion-360/types";
import { nombreDePiso } from "../../lib/inspeccion-360/unidades";
import { baseInput, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";

export interface Toque {
  piso3d: Vec3;
  modelId: string;
  versionId: string | null;
  /** The viewer's runtime id of the touched element, to read its IFC GUID. */
  runtimeId?: number;
}

/** Trimble blue (Modus), the form's accent. */
const AZUL = "#0063A3";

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
  unidadesConstructivas,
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
  /** The constructive units (Torre 1, Tramo 1), to name the floor; null when they could not be read. */
  unidadesConstructivas?: readonly { torre: string; nombre: string }[] | null;
}) {
  const inicial = aislado ?? sugerencia;
  const [torre, setTorre] = useState(inicial?.torre ?? "");
  const [piso, setPiso] = useState(inicial?.piso ?? "");
  const [unidad, setUnidad] = useState(sugerencia?.unidad ?? "");
  const [espacio, setEspacio] = useState("");
  const [zona, setZona] = useState("");
  const [referencia, setReferencia] = useState("");
  const [altura, setAltura] = useState(String(ALTURA_INICIAL_M));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  // With a floor already known (isolated or suggested), the tower and floor fields stay folded behind «Cambiar».
  const [cambiandoNivel, setCambiandoNivel] = useState(!inicial?.torre || !inicial?.piso);
  const [replanteoAbierto, setReplanteoAbierto] = useState(false);

  const partes = { torre: normalizarSegmento(torre), piso: normalizarSegmento(piso), unidad: normalizarSegmento(unidad) };
  // The floors configured with a plan, and every known tower and floor for the suggestions.
  const pisos = useMemo(() => pisosDelProyecto(puntos, planos ?? []), [puntos, planos]);
  const configurados = pisos.filter((p) => p.plano);
  const torres = [...new Set(pisos.map((p) => p.torre))];
  const pisosDeTorre = [...new Set(pisos.filter((p) => !partes.torre || p.torre === partes.torre).map((p) => p.piso))];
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
  const falta = !partes.torre || !partes.piso ? "Falta el nivel (torre y piso)." : !partes.unidad ? "Falta la unidad." : errores[0] || (alturaM === null ? "La altura del trípode va de 0,50 a 2,50 m." : "");

  async function guardar() {
    const h = alturaValida(altura);
    if (h === null) {
      setReplanteoAbierto(true);
      return setError("La altura del trípode va de 0,50 a 2,50 m.");
    }
    setGuardando(true);
    setError("");
    try {
      alGuardar(await api.crearPunto({ ...partes, espacio, zona, referenciaFisica: referencia, alturaM: h, modelId: toque.modelId, versionId: toque.versionId, piso3d: toque.piso3d }));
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

        <div style={{ background: AZUL, color: "#fff", borderRadius: 4, padding: "7px 10px", fontSize: 12.5, fontVariantNumeric: "tabular-nums" }}>
          Código a crear: {codigo ? <b>{codigo}</b> : <span style={{ opacity: 0.85 }}>complete el nivel y la unidad</span>}
        </div>

        {!cambiandoNivel ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, border: "1px solid #CBCDD6", borderRadius: 4, padding: "6px 9px", fontSize: 12 }}>
            <span style={{ flex: 1 }}>
              Nivel: <b>{nombreDePiso(partes.torre, partes.piso, unidadesConstructivas ?? null)}</b>{" "}
              <span style={{ color: elegido?.plano?.calibracion ? "#1E8A44" : "var(--tc-gray-500)" }}>({estadoPlano})</span>
              {aislado && aislado.torre === partes.torre && aislado.piso === partes.piso && <span style={{ color: "var(--tc-gray-500)" }}> · piso aislado</span>}
            </span>
            <button style={{ ...linkButton, fontSize: 11.5 }} onClick={() => setCambiandoNivel(true)} title="Elegir otra torre y piso">
              Cambiar
            </button>
          </div>
        ) : (
          <div>
            {configurados.length > 0 && (
              <div style={{ marginBottom: 6 }}>
                {etiqueta("Piso con plano configurado")}
                <select
                  value={elegido ? `${elegido.torre}|${elegido.piso}` : ""}
                  onChange={(e) => {
                    const [t, p] = e.target.value.split("|");
                    if (!t || !p) return;
                    setTorre(t);
                    setPiso(p);
                  }}
                  style={{ ...baseInput, width: "100%" }}
                >
                  <option value="">— Elegir torre y piso —</option>
                  {configurados.map((p) => (
                    <option key={`${p.torre}|${p.piso}`} value={`${p.torre}|${p.piso}`}>
                      {nombreDePiso(p.torre, p.piso, unidadesConstructivas ?? null)} — {p.plano?.calibracion ? "plano calibrado" : "plano sin calibrar"}
                      {p.puntos ? ` · ${p.puntos} punto${p.puntos === 1 ? "" : "s"}` : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <datalist id="i360-torres">{torres.map((t) => <option key={t} value={t} />)}</datalist>
            <datalist id="i360-pisos">{pisosDeTorre.map((p) => <option key={p} value={p} />)}</datalist>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
              {campo("Torre", torre, setTorre, "TR1", "45%", "i360-torres")}
              {campo("Piso", piso, setPiso, "P05", "45%", "i360-pisos")}
              {partes.torre && partes.piso && (
                <button style={{ ...linkButton, fontSize: 11.5, marginBottom: 6 }} onClick={() => setCambiandoNivel(false)}>
                  Listo
                </button>
              )}
            </div>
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
        {sinPlano && errores.length === 0 && (
          <Notice kind="info">
            {partes.torre} · {partes.piso} no tiene plano configurado: puede crear el punto igual y ponerle el plano después en ⚙ → Planos de los pisos.
          </Notice>
        )}
        {error && <Notice kind="error">{error}</Notice>}
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 10px", borderTop: "1px solid var(--tc-gray-200, #E0E1E9)", background: "#FAFAFC" }}>
        <span style={{ flex: 1, fontSize: 11, color: "var(--tc-gray-500)" }}>{guardando ? "" : falta}</span>
        <button style={{ ...linkButton, fontSize: 12.5 }} onClick={alCancelar} disabled={guardando}>
          ✕ Cancelar
        </button>
        <button
          style={{ background: AZUL, color: "#fff", border: "none", borderRadius: 4, padding: "6px 14px", fontSize: 12.5, fontWeight: 600, cursor: completo && !guardando ? "pointer" : "default", opacity: completo && !guardando ? 1 : 0.5 }}
          onClick={guardar}
          disabled={!completo || guardando}
          title={falta || "Guarda el punto y abre su ficha"}
        >
          {guardando ? "Guardando…" : "Guardar punto"}
        </button>
      </div>
    </div>
  );
}
