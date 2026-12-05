"use client";

// The form of a new capture point, after the person clicked the floor where the tripod goes. The
// floors configured in «Planos de los pisos» are offered to choose from (owner's request of
// 02-12-2026), and the tower and floor fields suggest the known ones.

import { useEffect, useMemo, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { errorSegmento, normalizarSegmento, siguienteNumero } from "../../lib/inspeccion-360/codigos";
import { pisosDelProyecto } from "../../lib/inspeccion-360/mapa";
import { alturaValida, codigoCortoNuevo, lenteDelTripode } from "../../lib/inspeccion-360/tripode";
import { ALTURA_INICIAL_M, type PlanoVista, type PuntoVista, type Vec3 } from "../../lib/inspeccion-360/types";
import { acceptButton, baseInput, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";

export interface Toque {
  piso3d: Vec3;
  modelId: string;
  versionId: string | null;
  /** The viewer's runtime id of the touched element, to read its IFC GUID. */
  runtimeId?: number;
}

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
}) {
  const [torre, setTorre] = useState(sugerencia?.torre ?? "");
  const [piso, setPiso] = useState(sugerencia?.piso ?? "");
  const [unidad, setUnidad] = useState(sugerencia?.unidad ?? "");
  const [espacio, setEspacio] = useState("");
  const [zona, setZona] = useState("");
  const [referencia, setReferencia] = useState("");
  const [altura, setAltura] = useState(String(ALTURA_INICIAL_M));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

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
  // The provisional tripod in the viewer follows a valid height and the point's short code.
  const alturaM = alturaValida(altura);
  const codigoCorto = codigoCortoNuevo(numero, Boolean(completo));
  useEffect(() => {
    if (alturaM !== null) alCambiarTripode?.({ alturaM, codigoCorto });
  }, [alturaM, codigoCorto, alCambiarTripode]);
  const lente = lenteDelTripode(toque.piso3d, alturaM ?? ALTURA_INICIAL_M);

  async function guardar() {
    const h = alturaValida(altura);
    if (h === null) return setError("La altura del trípode va de 0,50 a 2,50 m.");
    setGuardando(true);
    setError("");
    try {
      alGuardar(await api.crearPunto({ ...partes, espacio, zona, referenciaFisica: referencia, alturaM: h, modelId: toque.modelId, versionId: toque.versionId, piso3d: toque.piso3d }));
    } catch (err) {
      setError(message(err));
      setGuardando(false);
    }
  }

  const campo = (etiqueta: string, valor: string, cambiar: (v: string) => void, ayuda: string, ancho = "100%", lista?: string) => (
    <div style={{ flex: `1 1 ${ancho}` }}>
      <label style={{ ...labelStyle, fontSize: 12, marginBottom: 2 }}>{etiqueta}</label>
      <input value={valor} onChange={(e) => cambiar(e.target.value)} placeholder={ayuda} title={ayuda} list={lista} style={{ ...baseInput, width: "100%" }} />
    </div>
  );

  return (
    <div style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: 10, marginTop: 8, background: "#fbfcfe" }}>
      <b style={{ fontSize: 13 }}>Nuevo punto de captura</b>
      <div style={{ border: "1px solid #0063A3", background: "#E6F1FB", color: "#0C447C", borderRadius: 6, padding: "6px 9px", margin: "6px 0 8px", fontSize: 11.5, lineHeight: 1.5 }}>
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
            <button onClick={alMoverTripode} title="Vuelve a activar el clic en el modelo para mover el trípode" style={{ ...linkButton, fontSize: 11.5, color: "#0063A3", whiteSpace: "nowrap" }}>
              ✥ Mover trípode
            </button>
          )}
        </div>
      </div>
      {configurados.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <label style={{ ...labelStyle, fontSize: 12, marginBottom: 2 }}>Piso con plano configurado</label>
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
                {p.torre} · {p.piso} — {p.plano?.calibracion ? "plano calibrado" : "plano sin calibrar"}
                {p.puntos ? ` · ${p.puntos} punto${p.puntos === 1 ? "" : "s"}` : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <datalist id="i360-torres">{torres.map((t) => <option key={t} value={t} />)}</datalist>
      <datalist id="i360-pisos">{pisosDeTorre.map((p) => <option key={p} value={p} />)}</datalist>
      <div style={{ display: "flex", gap: 6 }}>
        {campo("Torre", torre, setTorre, "TR1", "30%", "i360-torres")}
        {campo("Piso", piso, setPiso, "P05", "30%", "i360-pisos")}
        {campo("Unidad", unidad, setUnidad, "APT501, LC03, PAS…", "40%")}
      </div>
      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
        {campo("Espacio", espacio, setEspacio, "Sala-comedor, Alcoba 1…", "60%")}
        {campo("Altura trípode (m)", altura, setAltura, "1.50", "40%")}
      </div>
      <div style={{ marginTop: 6 }}>{campo("Zona", zona, setZona, "Zona social, Zona húmeda, Zona común…")}</div>
      <div style={{ marginTop: 6 }}>{campo("Referencia física", referencia, setReferencia, "A 1,20 m del muro de fachada y 1,80 m del muro de la alcoba 2")}</div>
      {codigo && (
        <p style={{ fontSize: 13, margin: "8px 0 0" }}>
          Código: <b>{codigo}</b>
        </p>
      )}
      {errores.length > 0 && <Notice kind="warning" style={{ marginTop: 6 }}>{errores[0]}</Notice>}
      {sinPlano && errores.length === 0 && (
        <Notice kind="info" style={{ marginTop: 6 }}>
          {partes.torre} · {partes.piso} no tiene plano configurado: puede crear el punto igual y ponerle el plano después en ⚙ → Planos de los pisos.
        </Notice>
      )}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
        <button style={linkButton} onClick={alCancelar} disabled={guardando}>Cancelar</button>
        <button style={{ ...acceptButton, padding: "6px 14px", fontSize: 13, opacity: completo && !guardando ? 1 : 0.5 }} onClick={guardar} disabled={!completo || guardando}>
          {guardando ? "Guardando…" : "Guardar punto"}
        </button>
      </div>
    </div>
  );
}
