"use client";

import { useEffect, useRef, useState } from "react";
import type * as THREE_NS from "three";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { Cruce, cruceConPresupuesto, NivelModelo, nivelesPorAltura, pasosVisorPropio } from "../../lib/presupuesto/modeloBim";
import type { ModeloBim } from "../../lib/presupuesto/types";
import { EstadoPaso, PasoPrueba, resumenPrueba } from "../../lib/presupuesto/visorIncrustado";
import { PALETA } from "../../lib/ra/herramientas";
import { ArchivoLeido, armarModelo, CLASES_EXCLUIDAS_INICIALES, inventario, LoteRA, ModeloRA } from "../../lib/ra/modelo";
import { controlModelo, ControlModelo } from "../ra/controlModelo";
import { liberar } from "../ra/escena";
import { leerIfc } from "../ra/motorIfc";
import { baseInput, C, message, Notice } from "./ui";

const COLOR_PASO: Record<EstadoPaso, string> = { ok: "#1e6b2e", aviso: "#7a5300", error: "#8a1c14", pendiente: "var(--tc-gray-500)" };
const SIMBOLO: Record<EstadoPaso, string> = { ok: "✓", aviso: "⚠", error: "✗", pendiente: "·" };
/** Level colours: the vivid ones of Realidad aumentada's palette, in fixed order (grey and black stay for the model). */
const COLORES_NIVEL = PALETA.slice(0, 6).map((c) => c.rgb);
const AZUL_PARTIDA: [number, number, number] = [0.15, 0.39, 0.92];
const GRIS_SIN_PARTIDA: [number, number, number] = [0.82, 0.83, 0.85];
const TITULO = "Prueba del visor 3D propio (IFC)";
const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

interface Vista {
  control: ControlModelo;
  mallas: THREE_NS.Mesh[];
  render: () => void;
  foto: () => string;
}

/**
 * Phase 0, second try: the budget's own 3D viewer, clean (only the model). It
 * downloads the IFC with the user's session, reads it in the browser with
 * Realidad aumentada's reader (level, type and IFCGUID of each element) and
 * shows it; the model turns with the mouse and zooms with the wheel, and a
 * click on an element tells what it is and its partidas. Nothing is saved.
 */
export default function PruebaVisorPropio({
  api,
  partidaIds,
  nombrePartida,
}: {
  api: Pick<PresupuestoApi, "modelosBim" | "descargarIfc" | "elementosDe">;
  /** The partidas of the activities in scope, to cross the model with the budget. */
  partidaIds: string[];
  nombrePartida: (id: string) => string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const vista = useRef<Vista | null>(null);
  const [pasos, setPasos] = useState<PasoPrueba[]>(pasosVisorPropio);
  const [modelos, setModelos] = useState<ModeloBim[] | null>(null);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [progreso, setProgreso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [modelo, setModelo] = useState<ModeloRA | null>(null);
  const [niveles, setNiveles] = useState<NivelModelo[]>([]);
  const [cruce, setCruce] = useState<Cruce | null>(null);
  const [tocado, setTocado] = useState<string>("");
  const [foto, setFoto] = useState<string | null>(null);
  const [copia, setCopia] = useState<"" | "ok" | "manual">("");

  const marcar = (clave: string, estado: EstadoPaso, detalle: string) => setPasos((ps) => ps.map((p) => (p.clave === clave ? { ...p, estado, detalle } : p)));

  useEffect(() => {
    api.modelosBim?.().then(
      (ms) => {
        setModelos(ms);
        const ifc = ms.filter((m) => m.esIfc);
        setElegidos(new Set(ifc.slice(0, 1).map((m) => m.fileId)));
        marcar(
          "modelos",
          ifc.length ? "ok" : "aviso",
          ms.length
            ? `${ms.length} modelo(s) con elementos asociados; ${ifc.length} en IFC.${ms.length > ifc.length ? " Los de Revit se ven con «Probar el visor de Trimble limpio» (o exportándolos a IFC)." : ""}`
            : "Ningún modelo tiene elementos asociados a partidas: asócialos en el panel Presupuesto del visor 3D."
        );
      },
      (err) => marcar("modelos", "error", message(err))
    );
  }, [api]);

  /** Downloads and reads the chosen IFC files, then shows them. */
  async function abrir() {
    if (!api.descargarIfc || !modelos) return;
    const lista = modelos.filter((m) => elegidos.has(m.fileId));
    setOcupado(true);
    setTocado("");
    try {
      const archivos: ArchivoLeido[] = [];
      let bytes = 0;
      const t0 = performance.now();
      for (const [i, m] of lista.entries()) {
        const rotulo = lista.length > 1 ? ` (${i + 1} de ${lista.length})` : "";
        let datos: Uint8Array;
        try {
          datos = await api.descargarIfc(m, (c, t) => setProgreso(`Descargando ${m.nombre}${rotulo}: ${mb(c)}${t ? ` de ${mb(t)}` : ""}`));
          bytes += datos.length;
        } catch (err) {
          marcar("descarga", "error", `${m.nombre}: ${message(err)}`);
          return;
        }
        setProgreso(`Leyendo ${m.nombre}${rotulo}...`);
        try {
          archivos.push(await leerIfc(datos, i, archivos[0]?.origen));
        } catch (err) {
          marcar("lectura", "error", `${m.nombre}: ${message(err)}`);
          return;
        }
      }
      const segundos = ((performance.now() - t0) / 1000).toFixed(0);
      marcar("descarga", "ok", `${lista.length} archivo(s), ${mb(bytes)}.`);
      const total = archivos.reduce((s, a) => s + a.elementos.length, 0);
      marcar("lectura", total ? "ok" : "aviso", `${total.toLocaleString("es-CO")} elementos en ${segundos} s.`);

      const nv = nivelesPorAltura(archivos);
      setNiveles(nv);
      marcar("niveles", nv.length ? "ok" : "aviso", nv.map((n) => `${n.nivel} (${n.elementos}, cota ${n.cota.toFixed(2)})`).join(" · ").slice(0, 400) || "Sin niveles.");
      const { clases } = inventario(archivos);
      marcar("clases", clases.length ? "ok" : "aviso", clases.slice(0, 8).map((c) => `${c.nombre} ${c.elementos}`).join(" · "));
      const guids = archivos.flatMap((a) => a.elementos.map((e) => e.guid)).filter(Boolean);
      marcar("guid", guids.length === total ? "ok" : "aviso", `${guids.length} de ${total} con IFCGUID.`);

      try {
        const asociados = partidaIds.length ? await api.elementosDe({ itemIds: partidaIds.slice(0, 500) }) : [];
        const c = cruceConPresupuesto(guids, asociados);
        setCruce(c);
        marcar("cruce", c.coinciden ? "ok" : "aviso", c.coinciden ? `${c.coinciden} elemento(s) del modelo están en ${c.partidas} partida(s) de este alcance.` : "Ningún elemento de este modelo está asociado a las partidas de este alcance.");
      } catch (err) {
        marcar("cruce", "error", message(err));
      }
      setModelo(armarModelo(archivos, { nivelesExcluidos: [], clasesExcluidas: CLASES_EXCLUIDAS_INICIALES }));
    } finally {
      setProgreso("");
      setOcupado(false);
    }
  }

  // The viewer: built for each model read, freed when it changes or closes.
  useEffect(() => {
    if (!modelo) return;
    let cancelado = false;
    let limpiar = () => {};
    (async () => {
      const THREE = await import("three");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const el = caja.current;
      if (cancelado || !el) return;
      const ancho = el.clientWidth || 640;
      const alto = 460;
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(window.devicePixelRatio);
      renderer.setSize(ancho, alto);
      el.appendChild(renderer.domElement);
      const escena = new THREE.Scene();
      escena.background = new THREE.Color(0xf7f8fa);
      escena.add(new THREE.AmbientLight(0xffffff, 1.5));
      const sol = new THREE.DirectionalLight(0xffffff, 1.7);
      sol.position.set(1, 2, 1.5);
      escena.add(sol);
      const control = controlModelo(THREE, modelo);
      escena.add(control.raiz);
      const mallas = (control.raiz.children[0]?.children ?? []) as THREE_NS.Mesh[];

      const centro = new THREE.Vector3((modelo.min[0] + modelo.max[0]) / 2, (modelo.min[1] + modelo.max[1]) / 2, (modelo.min[2] + modelo.max[2]) / 2);
      const radio = Math.max(1, new THREE.Vector3(...modelo.max).sub(new THREE.Vector3(...modelo.min)).length() / 2);
      const camara = new THREE.PerspectiveCamera(40, ancho / alto, radio / 200, radio * 30);
      camara.position.copy(centro).add(new THREE.Vector3(radio * 1.6, radio * 1.1, radio * 1.6));
      const orbita = new OrbitControls(camara, renderer.domElement);
      orbita.target.copy(centro);
      orbita.update();
      const render = () => renderer.render(escena, camara);
      orbita.addEventListener("change", render);

      // A click (not a drag) on an element tells what it is.
      let abajo: { x: number; y: number } | null = null;
      const alBajar = (e: PointerEvent) => (abajo = { x: e.clientX, y: e.clientY });
      const alSubir = (e: PointerEvent) => {
        if (!abajo || Math.hypot(e.clientX - abajo.x, e.clientY - abajo.y) > 4) return;
        const r = renderer.domElement.getBoundingClientRect();
        const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        const rayo = new THREE.Raycaster();
        rayo.setFromCamera(ndc, camara);
        const i = control.tocar(rayo.ray.origin, rayo.ray.direction);
        setTocado(i < 0 ? "" : describir(i));
      };
      renderer.domElement.addEventListener("pointerdown", alBajar);
      renderer.domElement.addEventListener("pointerup", alSubir);
      const alCambiar = new ResizeObserver(() => {
        const w = el.clientWidth || ancho;
        renderer.setSize(w, alto);
        camara.aspect = w / alto;
        camara.updateProjectionMatrix();
        render();
      });
      alCambiar.observe(el);

      vista.current = { control, mallas, render, foto: () => (render(), renderer.domElement.toDataURL("image/png")) };
      render();
      limpiar = () => {
        alCambiar.disconnect();
        renderer.domElement.removeEventListener("pointerdown", alBajar);
        renderer.domElement.removeEventListener("pointerup", alSubir);
        orbita.dispose();
        liberar(control.raiz);
        renderer.dispose();
        renderer.domElement.remove();
        vista.current = null;
      };
      // First checks on screen: colour by level and take a picture.
      colorearPorNivel();
      try {
        const f = vista.current.foto();
        setFoto(f);
        marcar("foto", f.length > 100 ? "ok" : "aviso", "Foto tomada (abajo).");
      } catch (err) {
        marcar("foto", "error", message(err));
      }
    })().catch((err) => marcar("color", "error", message(err)));
    return () => {
      cancelado = true;
      limpiar();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelo]);

  function describir(i: number): string {
    const e = modelo?.elementos[i];
    if (!e) return "";
    const partidas = cruce?.porGuid.get(e.guid) ?? [];
    return `${e.clase} · ${e.nombre || "(sin nombre)"} · ${e.nivel} · ${partidas.length ? `partida(s): ${partidas.map(nombrePartida).join("; ")}` : "sin partida asociada"}`;
  }

  /** Paints every element at once (one pass over each batch), or gives back its own colour (null). */
  function pintarTodo(colorDe: (elemento: number) => [number, number, number] | null) {
    const v = vista.current;
    if (!v) return;
    for (const malla of v.mallas) {
      const lote = malla.userData.lote as LoteRA;
      const base = malla.userData.base as [number, number, number];
      const attr = malla.geometry.getAttribute("color") as THREE_NS.BufferAttribute;
      for (let t = 0; t < lote.tramos.length; t += 3) {
        const c = colorDe(lote.tramos[t]) ?? base;
        const desde = lote.tramos[t + 1];
        const hasta = desde + lote.tramos[t + 2];
        for (let k = desde; k < hasta; k++) attr.setXYZ(lote.indices[k], c[0], c[1], c[2]);
      }
      attr.needsUpdate = true;
    }
    v.render();
  }

  function colorearPorNivel() {
    if (!modelo) return;
    const orden = new Map(niveles.map((n, i) => [n.nivel, i]));
    const actual = niveles.length ? orden : new Map(nivelesDe(modelo).map((n, i) => [n, i]));
    try {
      pintarTodo((i) => COLORES_NIVEL[(actual.get(modelo.elementos[i]?.nivel ?? "") ?? 0) % COLORES_NIVEL.length]);
      marcar("color", "ok", `Cada nivel con su color (${actual.size} niveles).`);
    } catch (err) {
      marcar("color", "error", message(err));
    }
  }

  function colorearPorPartida() {
    if (!modelo || !cruce) return;
    pintarTodo((i) => (cruce.porGuid.has(modelo.elementos[i]?.guid ?? "") ? AZUL_PARTIDA : GRIS_SIN_PARTIDA));
  }

  const texto = resumenPrueba(pasos, [], new Date(), TITULO);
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
        Prueba técnica (fase 0, visor propio): elige el modelo IFC, pulsa <strong>Abrir en el visor</strong>, gira el modelo con el mouse, acerca con la
        rueda y toca un elemento para ver qué es. Luego <strong>Copiar resultado</strong> y pégalo en la conversación. No guarda nada.
      </Notice>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
        {modelos === null && <span style={{ color: "var(--tc-gray-500)" }}>Buscando los modelos del presupuesto...</span>}
        {modelos?.map((m) => (
          <label key={m.fileId} title={m.esIfc ? "" : "Este visor solo lee IFC: para Revit usa «Probar el visor de Trimble limpio»"} style={{ display: "flex", gap: 4, alignItems: "center", opacity: m.esIfc ? 1 : 0.5 }}>
            <input
              type="checkbox"
              disabled={!m.esIfc || ocupado}
              checked={elegidos.has(m.fileId)}
              onChange={(e) =>
                setElegidos((s) => {
                  const x = new Set(s);
                  if (e.target.checked) x.add(m.fileId);
                  else x.delete(m.fileId);
                  return x;
                })
              }
            />
            {m.nombre} <span style={{ color: "var(--tc-gray-500)" }}>({m.elementos} asociados)</span>
          </label>
        ))}
        <button type="button" style={boton} disabled={ocupado || !elegidos.size} onClick={() => void abrir()}>
          {ocupado ? "Abriendo..." : "Abrir en el visor"}
        </button>
        {progreso && <span style={{ color: "var(--tc-gray-700)" }}>{progreso}</span>}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div style={{ flex: "2 1 520px", minWidth: 0 }}>
          <div ref={caja} style={{ width: "100%", height: 460, border: `1px solid ${C.border}`, background: "#f7f8fa", cursor: modelo ? "grab" : "default" }} />
          {tocado && <div style={{ fontSize: 12.5, marginTop: 4 }}>👆 {tocado}</div>}
          {modelo && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
              <button type="button" style={boton} onClick={colorearPorNivel}>
                Colorear por nivel
              </button>
              <button type="button" style={boton} disabled={!cruce?.coinciden} onClick={colorearPorPartida} title="Azul: asociado a una partida de este alcance; gris: sin partida">
                Colorear por partida
              </button>
              <button type="button" style={boton} onClick={() => pintarTodo(() => null)}>
                Quitar colores
              </button>
            </div>
          )}
          {niveles.length > 0 && (
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12, marginTop: 6 }}>
              {niveles.map((n, i) => (
                <span key={n.nivel} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 10, height: 10, background: rgbCss(COLORES_NIVEL[i % COLORES_NIVEL.length]) }} /> {n.nivel}
                </span>
              ))}
            </div>
          )}
        </div>
        <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          {pasos.map((p) => (
            <div key={p.clave} style={{ color: COLOR_PASO[p.estado] }}>
              <strong>
                {SIMBOLO[p.estado]} {p.nombre}
              </strong>
              {p.detalle && <div style={{ color: "var(--tc-gray-700)", fontSize: 12.5 }}>{p.detalle}</div>}
            </div>
          ))}
          <button type="button" style={{ ...boton, alignSelf: "flex-start" }} onClick={() => void copiar()}>
            Copiar resultado
          </button>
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

/** The levels in the order the model lists them (used before the height order is known). */
function nivelesDe(m: ModeloRA): string[] {
  return [...new Set(m.elementos.map((e) => e.nivel))];
}

const rgbCss = (c: [number, number, number]) => `rgb(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)})`;
const boton = { ...baseInput, cursor: "pointer", fontSize: 13 };
