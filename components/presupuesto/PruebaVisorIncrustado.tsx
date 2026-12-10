"use client";

import { useRef, useState } from "react";
import * as WorkspaceAPI from "trimble-connect-workspace-api";
import { PropertySetLike, resolveIfcGuid } from "../../lib/propiedades/ifcGuid";
import { conLimite, EstadoPaso, PasoPrueba, pasosIniciales, resumenPrueba, URL_VISOR_INCRUSTADO } from "../../lib/presupuesto/visorIncrustado";
import { baseInput, C, message, Notice } from "./ui";

type HierarchyKind = Parameters<WorkspaceAPI.ViewerAPI["getHierarchyParents"]>[2];
/** HierarchyType.SpatialContainment: the level (storey) that holds each element. */
const CONTENCION_ESPACIAL = 2 as HierarchyKind;
/** How long a step may take before it counts as not answered. */
const ESPERA = 45_000;

const COLOR_PASO: Record<EstadoPaso, string> = { ok: "#1e6b2e", aviso: "#7a5300", error: "#8a1c14", pendiente: "var(--tc-gray-500)" };
const SIMBOLO: Record<EstadoPaso, string> = { ok: "✓", aviso: "⚠", error: "✗", pendiente: "·" };

/**
 * Phase 0 (technical test): Trimble Connect's 3D viewer embedded here, and a
 * step-by-step check of what the app can do with it (read the models, the
 * elements, their level, color them, take a picture). The result is copied to
 * paste in the conversation, so the next phases are built on what works.
 */
export default function PruebaVisorIncrustado({
  projectId,
  obtenerToken,
  modeloSugerido,
}: {
  projectId: string;
  /** The user's Trimble session; `fresh` asks Trimble Connect for it again. */
  obtenerToken: (fresh?: boolean) => Promise<string>;
  /** The model to open with (the one with most elements linked to partidas), if any. */
  modeloSugerido: string | null;
}) {
  const marco = useRef<HTMLIFrameElement>(null);
  const ws = useRef<WorkspaceAPI.WorkspaceAPI | null>(null);
  const conectando = useRef(false);
  const [pasos, setPasos] = useState<PasoPrueba[]>(pasosIniciales);
  const [eventos, setEventos] = useState<string[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [foto, setFoto] = useState<string | null>(null);
  const [copia, setCopia] = useState<"" | "ok" | "manual">("");

  const marcar = (clave: string, estado: EstadoPaso, detalle: string) => setPasos((ps) => ps.map((p) => (p.clave === clave ? { ...p, estado, detalle } : p)));
  const listo = (clave: string) => pasos.find((p) => p.clave === clave)?.estado === "ok";

  async function renovarSesion() {
    const token = await obtenerToken(true).catch(() => "");
    if (token) await ws.current?.embed.setTokens({ accessToken: token }).catch(() => false);
  }

  /** Runs when the embedded page has loaded: connect, hand over the session, open the project. */
  async function conectar() {
    const el = marco.current;
    if (!el || conectando.current || ws.current) return;
    conectando.current = true;
    try {
      ws.current = await WorkspaceAPI.connect(
        el,
        (evento: string) => {
          setEventos((e) => (e.includes(evento) ? e : [...e, evento].slice(-30)));
          if (/session\.?invalid/i.test(evento)) void renovarSesion();
        },
        30000
      );
      marcar("conectar", "ok", "Conectado.");
    } catch (err) {
      marcar("conectar", "error", message(err) || "No respondió en 30 segundos.");
      return;
    } finally {
      conectando.current = false;
    }
    try {
      const token = await obtenerToken();
      if (!token) {
        marcar("sesion", "error", "No hay una sesión de Trimble disponible: recarga Trimble Connect (F5).");
        return;
      }
      const ok = await conLimite(ws.current.embed.setTokens({ accessToken: token }), ESPERA, "El visor no respondió en 45 segundos al entregarle la sesión.");
      marcar("sesion", ok ? "ok" : "error", ok ? "El visor aceptó tu sesión." : "El visor no aceptó la sesión.");
      if (!ok) return;
    } catch (err) {
      marcar("sesion", "error", message(err));
      return;
    }
    try {
      const ok = await conLimite(ws.current.embed.init3DViewer({ projectId, ...(modeloSugerido ? { modelId: modeloSugerido } : {}) }), ESPERA, "El visor no respondió en 45 segundos al abrir el proyecto.");
      marcar(
        "proyecto",
        ok ? "ok" : "error",
        ok ? (modeloSugerido ? "Abierto con el modelo que más elementos tiene asociados." : "Abierto; abre un modelo en el visor.") : "El visor no abrió el proyecto."
      );
    } catch (err) {
      marcar("proyecto", "error", message(err));
    }
  }

  /** Reads the loaded model the way the next phases will, and paints part of it. */
  async function leerModelo() {
    const v = ws.current?.viewer;
    if (!v) return;
    setOcupado(true);
    try {
      let modelo: string | null = null;
      try {
        const ms = await v.getModels("loaded");
        if (!ms?.length) {
          marcar("modelos", "aviso", "No hay modelos cargados: abre uno en el visor y pulsa otra vez «Leer el modelo».");
          return;
        }
        modelo = ms[0].id;
        marcar("modelos", "ok", `${ms.length} modelo(s): ${ms.map((m) => m.name).join(", ").slice(0, 200)}`);
      } catch (err) {
        marcar("modelos", "error", message(err));
        return;
      }
      let ids: number[] = [];
      try {
        const grupos = (await v.getObjects()) ?? [];
        const total = grupos.reduce((s, g) => s + (g.objects?.length ?? 0), 0);
        const g = grupos.find((x) => x.modelId === modelo) ?? grupos.find((x) => x.objects?.length);
        if (g) modelo = g.modelId;
        ids = (g?.objects ?? []).map((o) => o.id).filter((n): n is number => typeof n === "number");
        marcar("elementos", total ? "ok" : "aviso", `${total.toLocaleString("es-CO")} elemento(s) leídos.`);
      } catch (err) {
        marcar("elementos", "error", message(err));
      }
      if (!modelo || !ids.length) return;
      // Elements in the middle of the list: the first ones are often the project and building containers.
      const muestra = ids.slice(Math.floor(ids.length / 2), Math.floor(ids.length / 2) + 30);
      try {
        const props = (await v.getObjectProperties(modelo, muestra)) ?? [];
        const clases = [...new Set(props.map((p) => p.class).filter(Boolean))];
        const conGuid = props.filter((p) => resolveIfcGuid(null, (p.properties ?? []) as PropertySetLike[]).guid).length;
        const grupos = new Set(props.flatMap((p) => (p.properties ?? []).map((s) => s.name)));
        marcar(
          "propiedades",
          props.length ? "ok" : "aviso",
          `Clases: ${clases.slice(0, 8).join(", ") || "sin clase"} · ${conGuid} de ${props.length} con IFCGUID · ${grupos.size} grupos de propiedades`
        );
      } catch (err) {
        marcar("propiedades", "error", message(err));
      }
      try {
        const padres = (await v.getHierarchyParents(modelo, muestra, CONTENCION_ESPACIAL, true)) ?? [];
        const nombres = [...new Set(padres.map((p) => p.name).filter(Boolean))];
        marcar("nivel", nombres.length ? "ok" : "aviso", nombres.length ? `Contenedores: ${nombres.slice(0, 10).join(", ")}` : "El modelo no entregó sus niveles por esta vía.");
      } catch (err) {
        marcar("nivel", "error", message(err));
      }
      try {
        await v.setObjectState({ modelObjectIds: [{ modelId: modelo, objectRuntimeIds: ids.slice(0, 300) }] }, { color: "#FF6A00" });
        marcar("color", "ok", `Se pintaron de naranja ${Math.min(300, ids.length)} elementos: míralo en el visor.`);
      } catch (err) {
        marcar("color", "error", message(err));
      }
      try {
        const f = await v.getSnapshot();
        setFoto(f || null);
        marcar("foto", f ? "ok" : "aviso", f ? "Foto tomada (abajo)." : "El visor no devolvió la foto.");
      } catch (err) {
        marcar("foto", "error", message(err));
      }
    } finally {
      setOcupado(false);
    }
  }

  async function quitarColores() {
    await ws.current?.viewer.setObjectState(undefined, { color: "reset" }).catch(() => undefined);
  }

  const texto = resumenPrueba(pasos, eventos, new Date());
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopia("ok");
    } catch {
      setCopia("manual"); // the clipboard is often blocked inside Trimble's frame
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, border: `1px solid ${C.border}`, padding: 10, background: "#fff" }}>
      <Notice kind="info">
        Prueba técnica (fase 0): el visor 3D de Trimble dentro de esta ventana. Espera a que abra el proyecto, abre un modelo si no aparece, pulsa{" "}
        <strong>Leer el modelo</strong> y luego <strong>Copiar resultado</strong> para pegarlo en la conversación. No cambia nada del modelo ni del presupuesto.
      </Notice>
      <div style={{ display: "flex", gap: 10, minHeight: 0, flexWrap: "wrap" }}>
        <iframe
          ref={marco}
          src={URL_VISOR_INCRUSTADO}
          onLoad={() => void conectar()}
          title="Visor 3D de Trimble Connect"
          style={{ flex: "2 1 520px", height: 460, border: `1px solid ${C.border}`, background: "#eef1f5" }}
          allow="fullscreen"
        />
        <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          {pasos.map((p) => (
            <div key={p.clave} style={{ color: COLOR_PASO[p.estado] }}>
              <strong>
                {SIMBOLO[p.estado]} {p.nombre}
              </strong>
              {p.detalle && <div style={{ color: "var(--tc-gray-700)", fontSize: 12.5 }}>{p.detalle}</div>}
            </div>
          ))}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <button type="button" style={baseBoton} disabled={!listo("proyecto") || ocupado} onClick={() => void leerModelo()}>
              {ocupado ? "Leyendo..." : "Leer el modelo"}
            </button>
            <button type="button" style={baseBoton} disabled={!listo("color")} onClick={() => void quitarColores()}>
              Quitar colores
            </button>
            <button type="button" style={baseBoton} onClick={() => void copiar()}>
              Copiar resultado
            </button>
          </div>
          {copia === "ok" && <span style={{ color: "#1e6b2e" }}>Copiado: pégalo en la conversación.</span>}
          {copia === "manual" && (
            <textarea readOnly value={texto} onFocus={(e) => e.target.select()} style={{ ...baseInput, width: "100%", minHeight: 120, fontSize: 12 }} aria-label="Resultado de la prueba" />
          )}
        </div>
      </div>
      {foto && <img src={foto} alt="Foto del visor" style={{ maxWidth: 320, border: `1px solid ${C.border}` }} />}
    </div>
  );
}

const baseBoton = { ...baseInput, cursor: "pointer", fontSize: 13 };
