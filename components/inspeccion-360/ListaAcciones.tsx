"use client";

// The list of the project's actions (Fase 2, owner's OK of 03-12-2026): filters by state, priority,
// type, trade, addressee, tower, floor and point, overdue only and words; a click opens the photo
// looking at the action's pin with its form open; the list shown goes to Excel.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  COLOR_PRIORIDAD,
  ESTADOS_ACCION,
  estaVencida,
  type FiltroAcciones,
  filtrarAcciones,
  type LugarAccion,
  NOMBRE_ESTADO_ACCION,
  NOMBRE_OFICIO,
  NOMBRE_PRIORIDAD,
  NOMBRE_TIPO,
  OFICIOS,
  PRIORIDADES,
  resumenAcciones,
  tablaAcciones,
  TIPOS_ACCION,
} from "../../lib/inspeccion-360/acciones";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { AccionDeLista } from "../../lib/inspeccion-360/service";
import type { PuntoVista } from "../../lib/inspeccion-360/types";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";
import { codigoCorto } from "./ElementosPunto";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };
const sel: React.CSSProperties = { ...baseInput, width: "100%", fontSize: 12, padding: "3px 4px" };
const et: React.CSSProperties = { fontSize: 11, color: "var(--tc-gray-500)" };
export const hoyBogota = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10);
const dma = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");
const colorDe = (a: AccionDeLista) => (a.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[a.prioridad]);

export default function ListaAcciones({
  api,
  puntos,
  proyecto,
  filtroInicial,
  alVolver,
  alAbrir,
  alCambiarVisibles,
}: {
  api: I360Api;
  puntos: PuntoVista[];
  proyecto: string;
  filtroInicial?: Partial<FiltroAcciones>;
  alVolver: () => void;
  alAbrir: (a: AccionDeLista) => void;
  /** The actions shown (with the filters): the panel pins them in the 3D model. */
  alCambiarVisibles?: (acciones: AccionDeLista[]) => void;
}) {
  const [lista, setLista] = useState<AccionDeLista[] | null>(null);
  const [error, setError] = useState("");
  const [f, setF] = useState<FiltroAcciones>({ estado: "abiertas", ...filtroInicial });
  const [exportando, setExportando] = useState(false);
  const hoy = hoyBogota();

  const cargar = useCallback(async () => {
    setError("");
    try {
      setLista(await api.accionesProyecto());
    } catch (err) {
      setError(message(err));
      setLista([]);
    }
  }, [api]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const lugares = useMemo(() => new Map<string, LugarAccion>(puntos.map((p) => [p.id, { codigo: p.codigo, torre: p.torre, piso: p.piso, espacio: p.espacio }])), [puntos]);
  const visibles = useMemo(() => filtrarAcciones(lista ?? [], f, lugares, hoy), [lista, f, lugares, hoy]);
  const resumen = useMemo(() => resumenAcciones(lista ?? [], hoy), [lista, hoy]);
  useEffect(() => {
    alCambiarVisibles?.(visibles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibles]);
  const destinatarios = useMemo(() => [...new Map((lista ?? []).filter((a) => a.destinatarioId).map((a) => [a.destinatarioId!, a.destinatarioNombre || a.destinatarioId!])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [lista]);
  const torres = [...new Set(puntos.map((p) => p.torre))].sort();
  const pisos = [...new Set(puntos.filter((p) => !f.torre || p.torre === f.torre).map((p) => p.piso))].sort();
  const puntoFiltro = f.puntoId ? puntos.find((p) => p.id === f.puntoId) : null;
  const cambia = <K extends keyof FiltroAcciones>(k: K, v: FiltroAcciones[K]) => setF((x) => ({ ...x, [k]: v }));

  async function exportar() {
    setExportando(true);
    setError("");
    try {
      const { exportarExcel, nombreSeguro } = await import("../../lib/presupuesto/excel");
      await exportarExcel([tablaAcciones(visibles, lugares, hoy, proyecto)], `${nombreSeguro(`Acciones ${proyecto}`)} ${dma(hoy)}.xlsx`);
    } catch (err) {
      setError(`No se pudo exportar: ${message(err)}`);
    } finally {
      setExportando(false);
    }
  }

  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <b style={{ fontSize: 14, color: "#BF360C" }}>📍 Acciones</b>
        <span style={{ display: "flex", gap: 4 }}>
          <button style={boton} onClick={exportar} disabled={exportando || !visibles.length} title="Descarga en Excel las acciones que se ven (con los filtros)">
            {exportando ? "⏳ Excel" : "⬇ Excel"}
          </button>
          <button style={boton} onClick={cargar} title="Volver a leer las acciones">↻</button>
          <button style={boton} onClick={alVolver}>← Volver</button>
        </span>
      </div>
      {lista && (
        <p style={{ fontSize: 12, margin: "4px 0 0" }}>
          <b>{resumen.abiertas}</b> abierta{resumen.abiertas === 1 ? "" : "s"} o en proceso
          {resumen.vencidas > 0 && (
            <>
              {" · "}
              <button style={{ ...linkButton, color: "#b3261e", fontWeight: 700, padding: 0, fontSize: 12 }} onClick={() => setF({ estado: "abiertas", soloVencidas: true })}>
                {resumen.vencidas} vencida{resumen.vencidas === 1 ? "" : "s"}
              </button>
            </>
          )}
        </p>
      )}
      {error && <Notice kind="error" style={{ marginTop: 6 }}>{error}</Notice>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginTop: 8 }}>
        <label style={et}>
          Estado
          <select style={sel} value={f.estado} onChange={(e) => cambia("estado", e.target.value as FiltroAcciones["estado"])}>
            <option value="abiertas">Abiertas y en proceso</option>
            <option value="todas">Todas</option>
            {ESTADOS_ACCION.map((s) => <option key={s} value={s}>{NOMBRE_ESTADO_ACCION[s]}</option>)}
          </select>
        </label>
        <label style={et}>
          Prioridad
          <select style={sel} value={f.prioridad ?? ""} onChange={(e) => cambia("prioridad", e.target.value as FiltroAcciones["prioridad"])}>
            <option value="">Todas</option>
            {PRIORIDADES.map((p) => <option key={p} value={p}>{NOMBRE_PRIORIDAD[p]}</option>)}
          </select>
        </label>
        <label style={et}>
          Tipo
          <select style={sel} value={f.tipo ?? ""} onChange={(e) => cambia("tipo", e.target.value as FiltroAcciones["tipo"])}>
            <option value="">Todos</option>
            {TIPOS_ACCION.map((t) => <option key={t} value={t}>{NOMBRE_TIPO[t]}</option>)}
          </select>
        </label>
        <label style={et}>
          Oficio
          <select style={sel} value={f.oficio ?? ""} onChange={(e) => cambia("oficio", e.target.value as FiltroAcciones["oficio"])}>
            <option value="">Todos</option>
            {OFICIOS.map((o) => <option key={o} value={o}>{NOMBRE_OFICIO[o]}</option>)}
          </select>
        </label>
        <label style={et}>
          Destinatario
          <select style={sel} value={f.destinatarioId ?? ""} onChange={(e) => cambia("destinatarioId", e.target.value || undefined)}>
            <option value="">Todos</option>
            {destinatarios.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select>
        </label>
        <label style={et}>
          Torre / piso
          <span style={{ display: "flex", gap: 3 }}>
            <select style={sel} value={f.torre ?? ""} onChange={(e) => setF((x) => ({ ...x, torre: e.target.value || undefined, piso: undefined }))}>
              <option value="">Torre</option>
              {torres.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select style={sel} value={f.piso ?? ""} onChange={(e) => cambia("piso", e.target.value || undefined)}>
              <option value="">Piso</option>
              {pisos.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </span>
        </label>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 6, fontSize: 12 }}>
        <input value={f.texto ?? ""} onChange={(e) => cambia("texto", e.target.value)} placeholder="Buscar en título o descripción" style={{ ...baseInput, flex: "1 1 160px", fontSize: 12 }} />
        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={!!f.soloVencidas} onChange={(e) => cambia("soloVencidas", e.target.checked)} /> Solo vencidas
        </label>
        <label style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input type="checkbox" checked={!!f.incluirAnuladas} onChange={(e) => cambia("incluirAnuladas", e.target.checked)} /> Ver anuladas
        </label>
      </div>
      {puntoFiltro && (
        <div style={{ marginTop: 6, fontSize: 12 }}>
          Punto: <b>{codigoCorto(puntoFiltro.codigo)}</b> {puntoFiltro.espacio}{" "}
          <button style={{ ...linkButton, fontSize: 12, padding: "0 4px" }} onClick={() => cambia("puntoId", undefined)} title="Quitar el filtro del punto">× todos los puntos</button>
        </div>
      )}

      {lista === null && <p style={{ fontSize: 12 }}>Cargando las acciones…</p>}
      {lista && lista.length === 0 && !error && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Todavía no hay acciones: márquelas sobre las fotos con «📍 Nueva acción».</p>}
      {lista && lista.length > 0 && visibles.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Ninguna acción cumple los filtros.</p>}
      {visibles.length > 0 && <p style={{ fontSize: 11, color: "var(--tc-gray-500)", margin: "6px 0 0" }}>{visibles.length} acci{visibles.length === 1 ? "ón" : "ones"} · clic para abrir la foto en el pin</p>}

      {visibles.map((a) => {
        const l = lugares.get(a.puntoId);
        const vencida = estaVencida(a, hoy);
        return (
          <button
            key={a.id}
            onClick={() => alAbrir(a)}
            disabled={!a.tomadaEn}
            title={a.tomadaEn ? "Abrir la foto mirando hacia esta acción" : "La foto de esta acción ya no está disponible"}
            style={{ display: "block", width: "100%", textAlign: "left", marginTop: 6, padding: "6px 8px", borderWidth: "1px 1px 1px 4px", borderStyle: "solid", borderColor: `var(--tc-gray-300) var(--tc-gray-300) var(--tc-gray-300) ${colorDe(a)}`, borderRadius: 6, background: a.anulada ? "#f5f5f5" : "#fff", cursor: a.tomadaEn ? "pointer" : "default", fontFamily: "inherit", opacity: a.anulada ? 0.7 : 1 }}
          >
            <div style={{ display: "flex", gap: 6, alignItems: "baseline" }}>
              <b style={{ flex: 1, minWidth: 0, fontSize: 12.5, textDecoration: a.anulada ? "line-through" : undefined }}>{a.titulo}</b>
              <span style={{ fontSize: 10.5, fontWeight: 600, color: "#fff", background: colorDe(a), borderRadius: 9, padding: "1px 7px", whiteSpace: "nowrap" }}>{NOMBRE_ESTADO_ACCION[a.estado]}</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>
              {NOMBRE_TIPO[a.tipo]} · {NOMBRE_OFICIO[a.oficio]} · prioridad {NOMBRE_PRIORIDAD[a.prioridad].toLowerCase()}
              {a.destinatarioNombre ? ` · para ${a.destinatarioNombre}` : ""}
            </div>
            <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }}>
              {l ? `${codigoCorto(l.codigo)} ${l.espacio} · ${l.torre} · ${l.piso}` : "Punto no disponible"}
              {a.vence && (
                <span style={{ color: vencida ? "#b3261e" : undefined, fontWeight: vencida ? 700 : undefined }}>
                  {" "}· vence {dma(a.vence)}
                  {vencida ? " (vencida)" : ""}
                </span>
              )}
              {a.anulada ? ` · anulada: ${a.motivo}` : ""}
            </div>
          </button>
        );
      })}
    </div>
  );
}
