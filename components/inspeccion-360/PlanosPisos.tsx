"use client";

// «Planos de los pisos», step 2 of the initial configuration (owner's OK of 01-12-2026): every floor
// of the project (with points, with a plan, or added here) with its plan's thumbnail and state, to
// upload or take each plan and calibrate it before working with the points and photos.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { normalizarSegmento } from "../../lib/inspeccion-360/codigos";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { limitesDe, type PisoConPlano, pisosDelProyecto, puntosParaCalibrar } from "../../lib/inspeccion-360/mapa";
import type { PlanoVista, PuntoVista } from "../../lib/inspeccion-360/types";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";
import PlanoPiso from "./PlanoPiso";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const CODIGO = /^[A-Z0-9]{2,6}$/;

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
  const [cambiando, setCambiando] = useState<{ p: PisoConPlano; modo: "editar" | "quitar"; torre: string; piso: string; motivo: string } | null>(null);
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

  const cargar = useCallback(async () => {
    try {
      setPlanos(await api.planos());
      setError("");
    } catch (err) {
      setError(message(err));
      setPlanos([]);
    }
  }, [api]);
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

  const pisos = useMemo(() => pisosDelProyecto(puntos, planos ?? [], agregados), [puntos, planos, agregados]);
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

  async function aplicarCambio() {
    if (!cambiando) return;
    const { p, modo } = cambiando;
    setTrabajando(true);
    setError("");
    setAviso("");
    try {
      if (modo === "editar") {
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
        if (p.plano) await api.quitarPiso(p.torre, p.piso, cambiando.motivo);
        setAgregados((l) => l.filter((a) => !(a.torre === p.torre && a.piso === p.piso)));
        setAviso(`Se quitó ${p.torre} · ${p.piso}${p.plano ? " (su plano queda en el historial)" : ""}.`);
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

  const delPisoEditado = editando ? puntos.filter((x) => x.estado === "activo" && x.torre === editando.p.torre && x.piso === editando.p.piso) : [];

  return (
    <div style={{ marginTop: 8 }}>
      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "0 0 6px" }}>
        Primero ponga el plano de cada piso y calíbrelo: con él el mapa de las fotos muestra los puntos en su sitio y el radar orientado. Puede cargar un PDF o una imagen del plano arquitectónico, o tomar la vista de planta del modelo 3D.
      </p>
      {planos === null && <p style={{ fontSize: 12 }}>Cargando los planos…</p>}
      {error && <Notice kind="error" style={{ marginBottom: 6 }}>{error}</Notice>}
      {aviso && <Notice kind="info" style={{ marginBottom: 6 }}>{aviso}</Notice>}
      {planos !== null && pisos.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay pisos: agregue el primero abajo.</p>}
      {torres.map((t) => (
        <div key={t} style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "var(--tc-gray-500)", margin: "4px 0" }}>Torre {t}</div>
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
                    {cambiando.modo === "editar" ? (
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
                          <span> No tiene puntos ni plano.</span>
                        )}
                      </>
                    )}
                    <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 6 }}>
                      <button style={boton} onClick={() => setCambiando(null)} disabled={trabajando}>Cancelar</button>
                      <button
                        style={{ ...boton, ...(cambiando.modo === "quitar" ? { borderColor: "#b3261e", color: "#b3261e" } : { background: "#0063a3", color: "#fff", borderColor: "#0063a3" }) }}
                        onClick={aplicarCambio}
                        disabled={trabajando || (cambiando.modo === "quitar" && !!p.plano && cambiando.motivo.trim().length < 3)}
                      >
                        {trabajando ? "Guardando…" : cambiando.modo === "quitar" ? "Quitar piso" : "Guardar"}
                      </button>
                    </div>
                  </div>
                )}
                </div>
              );
            })}
        </div>
      ))}
      {puedeEditar && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 6, fontSize: 12 }}>
          + Agregar piso:
          <input value={torre} onChange={(e) => setTorre(e.target.value)} placeholder="Torre (TR1)" maxLength={12} style={{ ...baseInput, width: 90, fontSize: 12 }} />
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
          alPedirClicModelo={alPedirClicModelo}
          alCancelarClicModelo={alCancelarClicModelo}
          alGuardar={() => {
            setEditando(null);
            cargar();
            alCambiar?.();
          }}
          alCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}
