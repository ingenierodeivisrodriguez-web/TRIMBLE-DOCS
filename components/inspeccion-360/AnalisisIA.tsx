"use client";

// «Analizar con IA» on a 360° photo (Fase B of the AI plan, owner's decisions of 30-11-2026): the
// panel makes the 8 marked views (VistasIA), the server asks the model for the state of each
// numbered element and the evidence rules turn its answer into proposals. Here a person accepts or
// corrects each proposal: the AI never validates anything by itself (owner's rule 6).

import { useEffect, useRef, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { COLOR_ESTADO, ESTADOS, type Estado, NOMBRE_ESTADO } from "../../lib/inspeccion-360/estados";
import { fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import type { AnalisisVista, CapturaVista, EstadoIAResponse, ResultadoIA } from "../../lib/inspeccion-360/types";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { C, linkButton, message, Notice } from "../presupuesto/ui";
import type { MarcaElemento } from "./Visor360";
import { hacerVistas } from "./VistasIA";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const MORADO = "#6A1B9A";

export function ChipEstado({ estado, pequeno }: { estado: Estado; pequeno?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3, background: COLOR_ESTADO[estado], color: "#fff", fontSize: pequeno ? 10 : 11, fontWeight: 600, padding: pequeno ? "0 4px" : "1px 6px", borderRadius: 3, whiteSpace: "nowrap" }}>
      {NOMBRE_ESTADO[estado]}
    </span>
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
  rumboCalibrado,
  hayElementos,
  alValidar,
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
  rumboCalibrado: boolean;
  hayElementos: boolean;
  /** A person validated states (the model's colours by state change). */
  alValidar: () => void;
}) {
  const [ia, setIa] = useState<EstadoIAResponse | null>(null);
  const [lista, setLista] = useState<AnalisisVista[] | null>(null);
  const [elegido, setElegido] = useState(0);
  const [trabajando, setTrabajando] = useState("");
  const [error, setError] = useState("");
  const [corrigiendo, setCorrigiendo] = useState<{ id: string; estado: Estado; nota: string } | null>(null);
  const [confirmarTodas, setConfirmarTodas] = useState(false);
  const [vistaGrande, setVistaGrande] = useState<{ url: string; titulo: string } | null>(null);
  // Views made in this session, by analysis (no need to download them back).
  const vistasHechas = useRef(new Map<string, string[]>());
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
    cargar();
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

  async function analizar() {
    setError("");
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
    try {
      const vistas = await hacerVistas(foto, giro, marcas, setTrabajando);
      setTrabajando("La IA está mirando las 8 vistas (puede tardar hasta un minuto)…");
      const elementos = marcas.map((m) => {
        const [modelId, guid] = m.clave.split("|");
        return { modelId, guid, numero: m.numero };
      });
      const a = await api.analizar(captura.id, { elementos, vistas: vistas.map((v) => v.url) });
      vistasHechas.current.set(a.id, vistas.map((v) => v.url));
      setLista((l) => [a, ...(l ?? [])]);
      setElegido(0);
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

  async function decidir(decisiones: { resultadoId: string; estado: Estado; nota?: string }[]) {
    setError("");
    setTrabajando("Guardando…");
    try {
      const r = await api.validar(decisiones);
      if (r.omitidos) setError(`${r.omitidos} ${r.omitidos === 1 ? "propuesta ya la había decidido" : "propuestas ya las había decidido"} otra persona: se recargó la lista.`);
      setCorrigiendo(null);
      setConfirmarTodas(false);
      const l = await api.analisis(captura.id);
      setLista(l);
      alValidar();
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  async function verVista(a: AnalisisVista, n: number) {
    const propias = vistasHechas.current.get(a.id);
    if (propias?.[n - 1]) return setVistaGrande({ url: propias[n - 1], titulo: `Vista ${n} que vio la IA` });
    try {
      const blob = await api.vistaAnalisis(a.id, n);
      setVistaGrande({ url: URL.createObjectURL(blob), titulo: `Vista ${n} que vio la IA` });
    } catch (err) {
      setError(message(err));
    }
  }

  const actual = lista?.[elegido] ?? null;
  const pendientes = actual?.resultados.filter((r) => !r.decision) ?? [];
  const sePuede = puedeEditar && rumboCalibrado && hayElementos && ia?.habilitada && ia.nivel !== "agotado";
  const motivoNo = !puedeEditar
    ? ""
    : !rumboCalibrado
      ? "Calibre el rumbo del punto para poder analizar."
      : !hayElementos
        ? "El punto no tiene elementos del modelo asociados."
        : ia && (ia.nivel === "deshabilitada" || ia.nivel === "agotado")
          ? ia.mensaje
          : "";

  return (
    <div style={{ marginTop: 8, padding: 8, border: "1px solid #e1bee7", borderRadius: 6, background: "#fcf7fd" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <h3 style={{ fontSize: 13, margin: 0, flex: 1, color: MORADO }}>Estado de los elementos con IA</h3>
        {puedeEditar && (
          <button style={{ ...boton, borderColor: MORADO, color: MORADO }} onClick={analizar} disabled={!sePuede || Boolean(trabajando)} title={motivoNo || "La IA propone el estado de cada elemento marcado; usted acepta o corrige"}>
            Analizar con IA
          </button>
        )}
      </div>
      {ia && (
        <p style={{ fontSize: 11, margin: "3px 0 0", color: "var(--tc-gray-600)" }}>
          {ia.habilitada ? `Cupo de IA de este mes: ${fmtCop(ia.gastoCop)} de ${fmtCop(ia.cupoCop)} · una foto cuesta unos $ 150 a $ 300.` : ia.mensaje}
          {ia.habilitada && ia.mensaje ? ` ${ia.mensaje}` : ""}
        </p>
      )}
      {motivoNo && puedeEditar && ia?.habilitada && <p style={{ fontSize: 11.5, margin: "3px 0 0", color: "#8a6d00" }}>{motivoNo}</p>}
      {trabajando && <p style={{ fontSize: 12, margin: "6px 0 0" }}>⏳ {trabajando}</p>}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}
      {lista && lista.length === 0 && !trabajando && <p style={{ fontSize: 11.5, margin: "6px 0 0", color: "var(--tc-gray-600)" }}>Esta foto todavía no se ha analizado con IA.</p>}

      {lista && lista.length > 1 && (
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

      {actual && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)" }}>
            {fmtFechaHora(actual.creado)} por {actual.creadoPorNombre || actual.creadoPor} · {actual.modelo} · {fmtCop(actual.costoCop)}
          </div>
          {actual.estado !== "ok" && <Notice kind="warning" style={{ marginTop: 4 }}>{actual.detalle || "El análisis no terminó."}</Notice>}
          {actual.estado === "ok" && (
            <>
              <p style={{ fontSize: 11.5, margin: "4px 0", color: "var(--tc-gray-600)" }}>
                La IA propone; usted decide. Nada queda validado hasta que pulse «Aceptar» o corrija el estado.
              </p>
              {puedeEditar && pendientes.length > 1 && (
                <div style={{ marginBottom: 6 }}>
                  {confirmarTodas ? (
                    <span style={{ fontSize: 12 }}>
                      ¿Aceptar las {pendientes.length} propuestas tal como están?{" "}
                      <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={() => decidir(pendientes.map((r) => ({ resultadoId: r.id, estado: r.estadoPropuesto })))} disabled={Boolean(trabajando)}>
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
              <div style={{ background: "#fff", border: "1px solid var(--tc-gray-200)", borderRadius: 4, maxHeight: 420, overflowY: "auto" }}>
                {actual.resultados.map((r) => (
                  <Fila
                    key={r.id}
                    r={r}
                    color={marcas?.find((m) => m.numero === r.numero)?.color}
                    puedeEditar={puedeEditar}
                    ocupado={Boolean(trabajando)}
                    corrigiendo={corrigiendo?.id === r.id ? corrigiendo : null}
                    alAceptar={() => decidir([{ resultadoId: r.id, estado: r.estadoPropuesto }])}
                    alCorregir={(estado) => setCorrigiendo({ id: r.id, estado, nota: "" })}
                    alNota={(nota) => setCorrigiendo((c) => (c ? { ...c, nota } : c))}
                    alGuardar={() => corrigiendo && decidir([{ resultadoId: r.id, estado: corrigiendo.estado, nota: corrigiendo.nota }])}
                    alCancelar={() => setCorrigiendo(null)}
                    alVerVista={r.vista ? () => verVista(actual, r.vista!) : undefined}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {vistaGrande && (
        <div role="dialog" onClick={() => setVistaGrande(null)} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.7)", display: "flex", alignItems: "center", justifyContent: "center", padding: 10, cursor: "zoom-out" }}>
          <div style={{ background: "#fff", borderRadius: 6, padding: 8, maxWidth: 800, width: "100%" }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{vistaGrande.titulo} (clic para cerrar)</div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={vistaGrande.url} alt={vistaGrande.titulo} style={{ width: "100%", display: "block", borderRadius: 4 }} />
          </div>
        </div>
      )}
    </div>
  );
}

function Fila({
  r,
  color,
  puedeEditar,
  ocupado,
  corrigiendo,
  alAceptar,
  alCorregir,
  alNota,
  alGuardar,
  alCancelar,
  alVerVista,
}: {
  r: ResultadoIA;
  color?: string;
  puedeEditar: boolean;
  ocupado: boolean;
  corrigiendo: { estado: Estado; nota: string } | null;
  alAceptar: () => void;
  alCorregir: (e: Estado) => void;
  alNota: (nota: string) => void;
  alGuardar: () => void;
  alCancelar: () => void;
  alVerVista?: () => void;
}) {
  return (
    <div style={{ padding: "6px 8px", borderBottom: "1px solid var(--tc-gray-100)", fontSize: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ minWidth: 20, height: 18, borderRadius: 9, background: color ?? "#eee", border: "1px solid #111", fontSize: 10.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{r.numero}</span>
        <b style={{ flex: 1, minWidth: 120 }}>{r.nombre || r.clase}</b>
        <ChipEstado estado={r.estadoPropuesto} />
        {r.confianza !== null && <span style={{ fontSize: 11, color: "var(--tc-gray-500)" }} title="Seguridad de la IA">{Math.round(r.confianza * 100)} %</span>}
      </div>
      {r.motivo && <div style={{ fontSize: 11.5, color: "#8a6d00", marginTop: 2 }}>{r.motivo}</div>}
      {r.evidencia && (
        <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 2, fontStyle: "italic" }}>
          «{r.evidencia}»
          {alVerVista && (
            <button onClick={alVerVista} style={{ ...linkButton, fontSize: 11, padding: "0 4px", fontStyle: "normal" }}>
              ver vista {r.vista}
            </button>
          )}
        </div>
      )}
      {r.decision ? (
        <div style={{ fontSize: 11.5, marginTop: 4, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span>{r.decision === "aceptado" ? "✔ Aceptado:" : "✎ Corregido a:"}</span>
          <ChipEstado estado={r.estadoFinal!} pequeno />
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
            <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={alAceptar} disabled={ocupado}>
              Aceptar
            </button>
            <select value="" onChange={(e) => e.target.value && alCorregir(e.target.value as Estado)} disabled={ocupado} style={{ fontSize: 11.5 }} aria-label="Corregir el estado">
              <option value="">Corregir a…</option>
              {ESTADOS.filter((e) => e !== r.estadoPropuesto).map((e) => (
                <option key={e} value={e}>
                  {NOMBRE_ESTADO[e]}
                </option>
              ))}
            </select>
          </div>
        )
      ) : (
        <div style={{ fontSize: 11, marginTop: 4, color: "var(--tc-gray-500)" }}>Pendiente: un editor debe aceptarlo o corregirlo.</div>
      )}
    </div>
  );
}
