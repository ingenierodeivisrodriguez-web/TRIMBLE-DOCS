"use client";

// Inspección 360° in the project's left menu (owner's request of 04-12-2026): the configured levels
// with their points and photos, the actions, the work follow-up and the configuration, without the 3D
// viewer. Placing points, taking photos and isolating floors stay in the viewer panel; from here a
// point (or an action, or a row of the follow-up) opens its model in the 3D viewer.

import { useCallback, useEffect, useMemo, useState } from "react";
import { type I360Api, i360Api } from "../../lib/inspeccion-360/client";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { pisosDelProyecto } from "../../lib/inspeccion-360/mapa";
import { porUnidadYEspacio } from "../../lib/inspeccion-360/pisos";
import type { ReferenciaPisoVista } from "../../lib/inspeccion-360/service";
import { PESO_EN_EJECUCION } from "../../lib/inspeccion-360/seguimiento";
import type { EstadoResponse, PlanoVista, PuntoVista, RefElemento } from "../../lib/inspeccion-360/types";
import type { ShellContext } from "../trimble/ExtensionShell";
import { linkButton, message, Notice } from "../presupuesto/ui";
import ConfigInspeccion from "./ConfigInspeccion";
import ListaAcciones from "./ListaAcciones";
import SeguimientoObra from "./SeguimientoObra";

type Pestana = "niveles" | "acciones" | "seguimiento" | "config";
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 9px" };
const PESTANAS: [Pestana, string][] = [
  ["niveles", "Niveles y puntos"],
  ["acciones", "📍 Acciones"],
  ["seguimiento", "📊 Seguimiento de obra"],
  ["config", "⚙ Configuración"],
];

export default function ProyectoInspeccion({ projectId, projectName, tokenSource, abrirVisor, apiPrueba }: ShellContext & { /** Only for local previews with a fake API. */ apiPrueba?: I360Api }) {
  const api = useMemo(() => apiPrueba ?? i360Api(projectId, tokenSource), [apiPrueba, projectId, tokenSource]);
  const [pestana, setPestana] = useState<Pestana>("niveles");
  const [estado, setEstado] = useState<EstadoResponse | null>(null);
  const [puntos, setPuntos] = useState<PuntoVista[] | null>(null);
  const [planos, setPlanos] = useState<PlanoVista[]>([]);
  const [referencias, setReferencias] = useState<ReferenciaPisoVista[]>([]);
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const [peso, setPeso] = useState(PESO_EN_EJECUCION);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  const recargar = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([api.estado(), api.puntos()]);
      setEstado(e);
      setPuntos(p);
      setError("");
      api.planos().then(setPlanos, () => setPlanos([]));
      api.referenciasPisos().then(setReferencias, () => setReferencias([]));
    } catch (err) {
      setError(message(err));
    }
  }, [api]);
  useEffect(() => {
    recargar();
  }, [recargar]);

  /** Leaves for the 3D viewer with this point's model loaded. */
  async function verEnVisor(p: { modelId: string; versionId: string | null } | undefined) {
    setAviso("");
    const ok = await abrirVisor(p ? { modelId: p.modelId, ...(p.versionId ? { versionId: p.versionId } : {}) } : {}).catch(() => false);
    if (!ok) setError("Trimble Connect no abrió el visor 3D. Ábralo desde «Explorador» con el modelo del proyecto.");
    else setAviso("En el visor 3D, abra el panel «Inspección 360°» para ver los puntos y sus fotos.");
  }
  const puntoDe = (id: string) => (puntos ?? []).find((p) => p.id === id);

  /** «Resaltar en el modelo 3D» of the curva S: leaves the elements for this person's viewer panel and opens the viewer with the model that has most of them. */
  async function resaltarEnVisor(titulo: string, elementos: RefElemento[]): Promise<string> {
    const r = await api.pedirVista({ titulo, elementos });
    const ok = await abrirVisor(r.modelos[0] ? { modelId: r.modelos[0] } : {}).catch(() => false);
    const cuantos = `${r.elementos.toLocaleString("es-CO")} ${r.elementos === 1 ? "elemento" : "elementos"}`;
    const otros = r.modelos.length > 1 ? ` El panel carga también los otros ${r.modelos.length - 1} modelos.` : "";
    if (!ok) throw new Error(`Los ${cuantos} quedaron listos, pero Trimble Connect no abrió el visor 3D: ábralo desde «Explorador» y abra el panel «Inspección 360°» (antes de 30 minutos).`);
    return `Visor 3D abierto: abra el panel «Inspección 360°» y ahí se seleccionan los ${cuantos}.${otros}`;
  }
  // The model most points were placed on: «Abrir en el visor 3D» loads it.
  const modeloPrincipal = useMemo(() => {
    const cuenta = new Map<string, { n: number; p: PuntoVista }>();
    for (const p of puntos ?? []) if (p.estado === "activo") cuenta.set(p.modelId, { n: (cuenta.get(p.modelId)?.n ?? 0) + 1, p });
    return [...cuenta.values()].sort((a, b) => b.n - a.n)[0]?.p;
  }, [puntos]);

  const niveles = useMemo(() => {
    const activos = (puntos ?? []).filter((p) => p.estado === "activo");
    const pisos = pisosDelProyecto(activos, planos, referencias.map((r) => ({ torre: r.torre, piso: r.piso })));
    return pisos.map((f) => ({
      ...f,
      lista: activos.filter((p) => p.torre === f.torre && p.piso === f.piso).sort((a, b) => a.codigo.localeCompare(b.codigo, "es", { numeric: true })),
      referencia: referencias.find((r) => r.torre === f.torre && r.piso === f.piso) ?? null,
    }));
  }, [puntos, planos, referencias]);

  const alternar = (k: string) =>
    setAbiertos((s) => {
      const n = new Set(s);
      if (n.has(k)) n.delete(k);
      else n.add(k);
      return n;
    });

  if (error && !estado) return <div style={{ padding: 16 }}><Notice kind="error">{error}</Notice></div>;
  if (!estado || !puntos) return <p style={{ padding: 16, color: "var(--tc-gray-500)" }}>Cargando Inspección 360°…</p>;

  const totalFotos = puntos.reduce((n, p) => n + (p.estado === "activo" ? p.capturas : 0), 0);

  return (
    <div style={{ padding: "14px 18px", maxWidth: 1100, fontSize: 13 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <h1 style={{ margin: 0, fontSize: 20, color: "#0063a3" }}>Inspección 360°</h1>
          <div style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>
            {projectName} · {niveles.length} nivel{niveles.length === 1 ? "" : "es"} · {puntos.filter((p) => p.estado === "activo").length} puntos · {totalFotos} fotos
          </div>
        </div>
        <button style={{ ...boton, background: "#0063a3", color: "#fff", borderColor: "#0063a3" }} onClick={() => verEnVisor(modeloPrincipal)}>
          🧊 Abrir en el visor 3D
        </button>
      </div>
      <div role="tablist" style={{ display: "flex", gap: 4, marginTop: 12, borderBottom: "1px solid var(--tc-gray-300)" }}>
        {PESTANAS.filter(([p]) => p !== "config" || estado.puedeEditar).map(([p, texto]) => (
          <button
            key={p}
            role="tab"
            aria-selected={pestana === p}
            onClick={() => setPestana(p)}
            style={{ border: "none", borderBottom: pestana === p ? "3px solid #0063a3" : "3px solid transparent", background: "transparent", padding: "7px 12px", fontSize: 13, fontWeight: pestana === p ? 700 : 500, color: pestana === p ? "#0063a3" : "var(--tc-gray-600)", cursor: "pointer", fontFamily: "inherit" }}
          >
            {texto}
          </button>
        ))}
      </div>
      {error && <div style={{ marginTop: 10 }}><Notice kind="error">{error}</Notice></div>}
      {aviso && <div style={{ marginTop: 10 }}><Notice kind="info">{aviso}</Notice></div>}

      {pestana === "niveles" && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--tc-gray-500)" }}>
            Los puntos se crean, se fotografían y los pisos se aíslan desde el panel «Inspección 360°» del visor 3D. Aquí se revisan por nivel; «Ver en el visor» abre el modelo del punto.
          </p>
          {niveles.length > 1 && (
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
              <button style={{ ...boton, fontSize: 11 }} onClick={() => setAbiertos(new Set(niveles.map((n) => `${n.torre}|${n.piso}`)))}>Desplegar todos</button>
              <button style={{ ...boton, fontSize: 11 }} onClick={() => setAbiertos(new Set())}>Plegar todos</button>
            </div>
          )}
          {niveles.length === 0 && <p style={{ color: "var(--tc-gray-500)" }}>Todavía no hay niveles ni puntos: configure los pisos en ⚙ o cree los puntos desde el visor 3D.</p>}
          {niveles.map((n, i) => {
            const k = `${n.torre}|${n.piso}`;
            const abierto = abiertos.has(k);
            const conFotos = n.lista.filter((p) => p.capturas).length;
            const ultima = n.lista.map((p) => p.ultimaCaptura).filter((x): x is string => !!x).sort().pop();
            return (
              <div key={k}>
                {(i === 0 || niveles[i - 1].torre !== n.torre) && (
                  <div style={{ marginTop: 14, fontSize: 11, fontWeight: 700, color: "var(--tc-gray-500)", textTransform: "uppercase", letterSpacing: 0.4 }}>Torre {n.torre}</div>
                )}
                <button
                  onClick={() => alternar(k)}
                  aria-expanded={abierto}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, marginTop: 4, padding: "7px 9px", background: abierto ? "#eef4f8" : "#fff", border: "1px solid var(--tc-gray-300)", borderRadius: 4, cursor: "pointer", fontFamily: "inherit", textAlign: "left", fontSize: 12.5 }}
                >
                  <span style={{ width: 12, color: "var(--tc-gray-500)" }}>{abierto ? "▾" : "▸"}</span>
                  <b>{n.piso}</b>
                  <span style={{ fontSize: 10.5, fontWeight: 600, borderRadius: 9, padding: "0 6px", ...(n.plano?.calibracion ? { color: "#1e6b2e", background: "#e3f4e6" } : n.plano ? { color: "#6d4c00", background: "#fff4d6" } : { color: "#8a1c14", background: "#fdecea" }) }}>
                    {n.plano?.calibracion ? "plano ✓" : n.plano ? "sin calibrar" : "sin plano"}
                  </span>
                  {n.referencia && <span style={{ fontSize: 11, color: "#1e6b2e" }} title={`Elemento de referencia: ${n.referencia.nombre}`}>📍 {n.referencia.nombre}</span>}
                  <span style={{ flex: 1 }} />
                  <span style={{ fontSize: 11.5, color: "var(--tc-gray-500)" }}>
                    {n.lista.length ? `${n.lista.length} punto${n.lista.length === 1 ? "" : "s"} · ${conFotos} con fotos${ultima ? ` · última ${fmtFecha(ultima)}` : ""}` : "sin puntos"}
                  </span>
                </button>
                {abierto && n.lista.length === 0 && <p style={{ margin: "4px 0 0 26px", fontSize: 12, color: "var(--tc-gray-500)" }}>Este nivel todavía no tiene puntos.</p>}
                {abierto && n.lista.length > 0 && (
                  <table style={{ width: "calc(100% - 22px)", marginLeft: 22, marginTop: 4, borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ color: "var(--tc-gray-500)", textAlign: "left" }}>
                        <th style={{ padding: "4px 6px", fontWeight: 600 }}>Código</th>
                        <th style={{ padding: "4px 6px", fontWeight: 600 }}>Fotos</th>
                        <th style={{ padding: "4px 6px", fontWeight: 600 }}>Última foto</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {/* Floor › unit › space › point, as the information goes (owner's request of 09-12-2026). */}
                      {porUnidadYEspacio(n.lista).flatMap((u) => [
                        <tr key={`u-${u.unidad}`} style={{ borderTop: "1px solid var(--tc-gray-200)" }}>
                          <td colSpan={4} style={{ padding: "6px 6px 2px", fontWeight: 700, color: "#3b4b57" }} title="Unidad (apartamento, local, zona común…)">
                            🚪 {u.unidad || "Sin unidad"}{" "}
                            <span style={{ fontWeight: 400, fontSize: 11, color: "var(--tc-gray-500)" }}>{`${u.puntos.length} ${u.puntos.length === 1 ? "punto" : "puntos"}`}</span>
                          </td>
                        </tr>,
                        ...u.espacios.flatMap((e) => [
                          <tr key={`e-${u.unidad}-${e.espacio}`}>
                            <td colSpan={4} style={{ padding: "3px 6px 1px 22px", fontSize: 11.5, fontWeight: 600, color: e.espacio ? "#5f6b75" : "var(--tc-gray-500)", fontStyle: e.espacio ? "normal" : "italic" }} title="Espacio">
                              {e.espacio || "Sin espacio"}
                            </td>
                          </tr>,
                          ...e.puntos.map((p) => (
                        <tr key={p.id} style={{ borderTop: "1px solid var(--tc-gray-100)" }}>
                          <td style={{ padding: "4px 6px 4px 34px", fontFamily: "monospace" }}>{p.codigo}</td>
                          <td style={{ padding: "4px 6px" }}>{p.capturas}</td>
                          <td style={{ padding: "4px 6px" }}>{p.ultimaCaptura ? fmtFecha(p.ultimaCaptura) : "—"}</td>
                          <td style={{ padding: "4px 6px", textAlign: "right" }}>
                            <button style={{ ...boton, fontSize: 11, padding: "2px 7px" }} onClick={() => verEnVisor(p)}>Ver en el visor</button>
                          </td>
                        </tr>
                          )),
                        ]),
                      ])}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pestana === "acciones" && (
        <div style={{ marginTop: 10 }}>
          <ListaAcciones api={api} puntos={puntos} proyecto={projectName ?? ""} alVolver={() => setPestana("niveles")} alAbrir={(a) => verEnVisor(puntoDe(a.puntoId))} />
        </div>
      )}

      {pestana === "seguimiento" && (
        <div style={{ marginTop: 10 }}>
          <SeguimientoObra curva api={api} proyecto={projectName ?? ""} peso={peso} alCambiarPeso={setPeso} alVolver={() => setPestana("niveles")} alAbrirPunto={(id) => verEnVisor(puntoDe(id))} alResaltar={resaltarEnVisor} />
        </div>
      )}

      {pestana === "config" && estado.puedeEditar && (
        <div style={{ marginTop: 10 }}>
          <ConfigInspeccion
            api={api}
            config={estado.config}
            hayPuntos={puntos.length > 0}
            esAdmin={estado.esAdmin}
            puntos={puntos}
            alCambiarPlanos={() => api.planos().then(setPlanos, () => {})}
            alCambiarPisos={recargar}
            alCerrar={() => setPestana("niveles")}
            alGuardar={() => {
              setPestana("niveles");
              recargar();
            }}
          />
        </div>
      )}
    </div>
  );
}
