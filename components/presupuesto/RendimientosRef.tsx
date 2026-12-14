"use client";

import { useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { exportarExcel, leerHojas } from "../../lib/presupuesto/excel";
import { fmt } from "../../lib/presupuesto/format";
import { fmtCop } from "../../lib/presupuesto/ia/cupo";
import { MAX_CANDIDATOS_REND_IA, MAX_PARTIDAS_REND_IA } from "../../lib/presupuesto/ia/rendimientos";
import {
  candidatosRef,
  claveRef,
  compararImportacion,
  diferenciaPct,
  leerTablaRef,
  MAX_FILAS_REF,
  rendimientoParaJornada,
  UMBRAL_DIFERENCIA_REF,
  type ComparacionImportacion,
  type FilaRefGuardada,
  type LecturaTabla,
} from "../../lib/presupuesto/rendimientosRef";
import type { ItemPartida, RendimientoRefPartida } from "../../lib/presupuesto/types";
import { conReintento } from "./AsistenteIAFases";
import { acceptButton, baseInput, C, labelStyle, message, Modal, Notice } from "./ui";

export interface CambioRendimiento {
  itemId: string;
  rendimiento: number;
  ref: RendimientoRefPartida;
}

const ninguno = "";

/**
 * Reference rendimientos (phase 7): the owner loads his table from Excel, and
 * the budget's partidas are compared with it. A row is chosen by hand or by
 * the assistant (descriptions only); the number always comes from the table,
 * and a person ticks which partidas take it.
 */
export default function RendimientosRef({
  api,
  partidas,
  canEdit,
  onAplicar,
  onClose,
}: {
  api: PresupuestoApi;
  /** The partidas of the current subpresupuesto. */
  partidas: ItemPartida[];
  canEdit: boolean;
  onAplicar: (cambios: CambioRendimiento[]) => void;
  onClose: () => void;
}) {
  const [pestana, setPestana] = useState<"comparar" | "tabla">("comparar");
  const [tabla, setTabla] = useState<{ filas: FilaRefGuardada[]; puedeEditar: boolean; nota: string } | null>(null);
  const [error, setError] = useState("");

  async function cargar() {
    if (!api.getRendimientosRef) return setError("Esta versión no tiene la tabla de rendimientos.");
    try {
      setTabla(await api.getRendimientosRef());
      setError("");
    } catch (err) {
      setError(message(err));
    }
  }
  useEffect(() => {
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activas = useMemo(() => (tabla?.filas ?? []).filter((f) => f.activo), [tabla]);

  return (
    <Modal title="Rendimientos de referencia" onClose={onClose} width={1100} height="90vh">
      <div style={{ display: "flex", gap: 4, padding: "8px 12px 0", borderBottom: `1px solid ${C.border}` }}>
        {(
          [
            ["comparar", "Comparar con el presupuesto"],
            ["tabla", `Tabla de referencia (${activas.length} renglones activos)`],
          ] as const
        ).map(([k, t]) => (
          <button
            key={k}
            type="button"
            onClick={() => setPestana(k)}
            style={{
              border: `1px solid ${C.border}`,
              borderBottom: pestana === k ? "1px solid #f7f8fa" : `1px solid ${C.border}`,
              background: pestana === k ? "#f7f8fa" : "#e9edf2",
              padding: "6px 14px",
              marginBottom: -1,
              cursor: "pointer",
              fontWeight: pestana === k ? 600 : 400,
              fontFamily: "inherit",
              fontSize: 14,
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", padding: 12 }}>
        {error && <Notice kind="error">{error}</Notice>}
        {!tabla && !error && <p>Cargando la tabla…</p>}
        {tabla && pestana === "comparar" && (
          <Comparar api={api} partidas={partidas} activas={activas} canEdit={canEdit} onAplicar={onAplicar} irATabla={() => setPestana("tabla")} />
        )}
        {tabla && pestana === "tabla" && <Tabla api={api} tabla={tabla} onCambio={cargar} />}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- compare

interface Eleccion {
  /** Key of the chosen row (fuente|clave), or "" for none. */
  fila: string;
  /** Who chose it. */
  por: "persona" | "ia";
  motivo?: string;
}

const claveFila = (f: FilaRefGuardada) => `${f.fuente}|${f.clave}`;

function Comparar({
  api,
  partidas,
  activas,
  canEdit,
  onAplicar,
  irATabla,
}: {
  api: PresupuestoApi;
  partidas: ItemPartida[];
  activas: FilaRefGuardada[];
  canEdit: boolean;
  onAplicar: (cambios: CambioRendimiento[]) => void;
  irATabla: () => void;
}) {
  const [elecciones, setElecciones] = useState<Record<string, Eleccion>>({});
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [soloDiferencia, setSoloDiferencia] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const porClave = useMemo(() => new Map(activas.map((f) => [claveFila(f), f])), [activas]);
  const candidatos = useMemo(() => new Map(partidas.map((p) => [p.id, candidatosRef(p, activas, MAX_CANDIDATOS_REND_IA)])), [partidas, activas]);

  const filas = partidas.map((p) => {
    const cand = candidatos.get(p.id) ?? [];
    const el = elecciones[p.id];
    const elegida = el?.fila ? porClave.get(el.fila) ?? null : null;
    const valor = elegida ? rendimientoParaJornada(elegida, p.jornada) : null;
    const dif = elegida ? diferenciaPct(p, elegida) : null;
    return { p, cand, el, elegida, valor, dif, igual: valor !== null && Math.abs(valor - p.rendimiento) < 1e-9 };
  });
  const visibles = soloDiferencia ? filas.filter((f) => f.dif !== null && Math.abs(f.dif) > UMBRAL_DIFERENCIA_REF) : filas;
  const pendientesIA = filas.filter((f) => f.cand.length > 0 && !f.el);
  const sinCandidatos = filas.filter((f) => f.cand.length === 0).length;
  const aplicables = filas.filter((f) => marcadas.has(f.p.id) && f.elegida && f.valor !== null && !f.igual);

  function elegir(itemId: string, fila: string, por: Eleccion["por"], motivo?: string) {
    setElecciones((e) => ({ ...e, [itemId]: { fila, por, motivo } }));
    setMarcadas((m) => {
      const n = new Set(m);
      n.delete(itemId);
      return n;
    });
  }

  async function pedirIA() {
    if (!api.emparejarRendimientosIA) return;
    const lote = pendientesIA.slice(0, MAX_PARTIDAS_REND_IA);
    setOcupado(`La IA está buscando el renglón de ${lote.length} partida(s)…`);
    setError("");
    try {
      const r = await conReintento(() =>
        api.emparejarRendimientosIA!({
          partidas: lote.map((f) => ({ descripcion: f.p.descripcion, unidad: f.p.unidad, candidatos: f.cand.map((c) => ({ descripcion: c.descripcion, fuente: c.fuente })) })),
        })
      );
      const nuevas: Record<string, Eleccion> = {};
      for (const e of r.propuestas) {
        const f = lote[e.partida];
        const c = e.candidato === null ? null : f.cand[e.candidato];
        nuevas[f.p.id] = { fila: c ? claveFila(c) : ninguno, por: "ia", motivo: e.motivo };
      }
      setElecciones((x) => ({ ...x, ...nuevas }));
      const n = r.propuestas.filter((e) => e.candidato !== null).length;
      setAviso(
        `La IA emparejó ${n} de ${lote.length} partida(s) (costo ${fmtCop(r.costoCop)}).${pendientesIA.length > lote.length ? ` Quedan ${pendientesIA.length - lote.length}: vuelve a pulsar el botón.` : ""} Revisa cada renglón antes de usarlo.`
      );
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  function aplicar() {
    onAplicar(
      aplicables.map((f) => ({
        itemId: f.p.id,
        rendimiento: f.valor!,
        ref: { fuente: f.elegida!.fuente, descripcion: f.elegida!.descripcion, valor: f.valor! },
      }))
    );
    setAviso(`Se cambió el rendimiento de ${aplicables.length} partida(s). Guarda el presupuesto para conservarlo.`);
    setMarcadas(new Set());
  }

  if (activas.length === 0) {
    return (
      <Notice kind="info">
        Aún no hay una tabla de rendimientos de referencia activa.{" "}
        <button type="button" onClick={irATabla} style={{ border: "none", background: "none", color: C.header, textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}>
          Cárgala desde Excel
        </button>{" "}
        (la de tu empresa o una que tengas permiso de usar).
      </Notice>
    );
  }
  if (partidas.length === 0) return <Notice kind="info">Este subpresupuesto no tiene partidas.</Notice>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <p style={{ margin: 0, fontSize: 14, color: "var(--tc-gray-700)" }}>
        Para cada partida elige el renglón de la tabla que es el mismo trabajo (solo aparecen los de la misma unidad). El rendimiento sale siempre de la tabla, llevado
        a la jornada de la partida; se resalta cuando difiere más de {UMBRAL_DIFERENCIA_REF} % del tuyo. Nada cambia hasta que marcas la partida y pulsas «Usar».
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {canEdit && api.emparejarRendimientosIA && (
          <button type="button" style={{ ...acceptButton, opacity: ocupado || pendientesIA.length === 0 ? 0.6 : 1 }} disabled={!!ocupado || pendientesIA.length === 0} onClick={pedirIA}>
            🤖 La IA busca el renglón ({Math.min(pendientesIA.length, MAX_PARTIDAS_REND_IA)} partida(s) sin elegir)
          </button>
        )}
        <label style={{ fontSize: 14, display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={soloDiferencia} onChange={(e) => setSoloDiferencia(e.target.checked)} />
          Solo las que difieren más de {UMBRAL_DIFERENCIA_REF} %
        </label>
        {sinCandidatos > 0 && <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>{sinCandidatos} partida(s) sin renglones parecidos de la misma unidad.</span>}
      </div>
      {ocupado && <Notice kind="info">{ocupado}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {aviso && <Notice kind="info">{aviso}</Notice>}
      <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
        <thead>
          <tr style={{ background: "#eef1f5", textAlign: "left" }}>
            {["", "Partida", "Und.", "Tu rendimiento", "Renglón de la tabla", "Fuente", "Referencia en tu jornada", "Diferencia"].map((h, i) => (
              <th key={i} style={{ padding: "5px 6px", borderBottom: `1px solid ${C.border}`, fontWeight: 600 }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visibles.map(({ p, cand, el, elegida, valor, dif, igual }) => {
            const alta = dif !== null && Math.abs(dif) > UMBRAL_DIFERENCIA_REF;
            return (
              <tr key={p.id} style={{ borderBottom: `1px solid ${C.grid}`, background: alta ? "#fff4e5" : undefined, verticalAlign: "top" }}>
                <td style={{ padding: "4px 6px" }}>
                  <input
                    type="checkbox"
                    aria-label={`Usar el rendimiento de referencia en ${p.descripcion}`}
                    disabled={!canEdit || !elegida || igual}
                    checked={marcadas.has(p.id)}
                    onChange={(e) =>
                      setMarcadas((m) => {
                        const n = new Set(m);
                        if (e.target.checked) n.add(p.id);
                        else n.delete(p.id);
                        return n;
                      })
                    }
                  />
                </td>
                <td style={{ padding: "4px 6px", maxWidth: 260 }}>{p.descripcion}</td>
                <td style={{ padding: "4px 6px" }}>{p.unidad}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", whiteSpace: "nowrap" }} title={`Jornada ${fmt(p.jornada)} h`}>
                  {fmt(p.rendimiento, 4)}
                </td>
                <td style={{ padding: "4px 6px", minWidth: 240 }}>
                  {cand.length === 0 ? (
                    <span style={{ color: "var(--tc-gray-500)" }}>Sin renglones parecidos</span>
                  ) : (
                    <select
                      value={el?.fila ?? ninguno}
                      onChange={(e) => elegir(p.id, e.target.value, "persona")}
                      style={{ ...baseInput, width: "100%", fontSize: 13 }}
                      aria-label={`Renglón de la tabla para ${p.descripcion}`}
                    >
                      <option value={ninguno}>— ninguno —</option>
                      {cand.map((c) => (
                        <option key={claveFila(c)} value={claveFila(c)}>
                          {c.descripcion} · {fmt(c.rendimiento, 4)} {c.unidad}/día de {fmt(c.jornada)} h
                        </option>
                      ))}
                    </select>
                  )}
                  {el?.por === "ia" && (
                    <div style={{ fontSize: 12, color: "var(--tc-gray-500)", marginTop: 2 }}>
                      🤖 {el.fila ? "Propuesto por la IA" : "La IA no encontró el mismo trabajo"}
                      {el.motivo ? `: ${el.motivo}` : ""}
                    </div>
                  )}
                  {elegida?.cuadrilla && <div style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>Cuadrilla de la tabla: {elegida.cuadrilla}</div>}
                </td>
                <td style={{ padding: "4px 6px" }}>{elegida?.fuente ?? ""}</td>
                <td style={{ padding: "4px 6px", textAlign: "right", whiteSpace: "nowrap" }} title={elegida ? `${fmt(elegida.rendimiento, 4)} en ${fmt(elegida.jornada)} h, llevado a ${fmt(p.jornada)} h` : undefined}>
                  {valor !== null ? fmt(valor, 4) : ""}
                </td>
                <td style={{ padding: "4px 6px", textAlign: "right", whiteSpace: "nowrap", fontWeight: alta ? 700 : 400, color: alta ? "#a15c00" : undefined }}>
                  {dif === null ? "" : igual ? "igual" : `${dif > 0 ? "+" : ""}${fmt(dif, 1)} %${alta ? " ⚠" : ""}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {canEdit && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>
            «Diferencia» es cuánto produce tu partida por hora frente a la tabla: positiva, la tuya es más rápida.
          </span>
          <button type="button" style={{ ...acceptButton, opacity: aplicables.length ? 1 : 0.6 }} disabled={aplicables.length === 0} onClick={aplicar}>
            Usar el rendimiento de la tabla en {aplicables.length} partida(s)
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- the table

interface Carga {
  archivo: string;
  hojas: { nombre: string; filas: unknown[][] }[];
  hoja: number;
  fuente: string;
}

function Tabla({ api, tabla, onCambio }: { api: PresupuestoApi; tabla: { filas: FilaRefGuardada[]; puedeEditar: boolean; nota: string }; onCambio: () => Promise<void> }) {
  const [carga, setCarga] = useState<Carga | null>(null);
  const [actualizar, setActualizar] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState("");
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const fuentes = useMemo(() => {
    const m = new Map<string, { n: number; activo: boolean }>();
    for (const f of tabla.filas) {
      const x = m.get(f.fuente) ?? { n: 0, activo: false };
      x.n++;
      x.activo = x.activo || f.activo;
      m.set(f.fuente, x);
    }
    return [...m];
  }, [tabla.filas]);

  const fuente = carga?.fuente.replace(/\s+/g, " ").trim() ?? "";
  const lectura: LecturaTabla | null = useMemo(() => (carga && fuente ? leerTablaRef(carga.hojas[carga.hoja]?.filas ?? [], fuente) : null), [carga, fuente]);
  const comparacion: ComparacionImportacion | null = useMemo(() => (lectura ? compararImportacion(tabla.filas, lectura.filas) : null), [lectura, tabla.filas]);

  async function abrir(file: File) {
    setError("");
    setAviso("");
    try {
      const hojas = await leerHojas(await file.arrayBuffer());
      if (hojas.length === 0) return setError("El archivo no tiene hojas.");
      const conTabla = hojas.findIndex((h) => !leerTablaRef(h.filas, "x").sinEncabezado);
      setCarga({ archivo: file.name, hojas, hoja: Math.max(0, conTabla), fuente: file.name.replace(/\.xlsx$/i, "").slice(0, 120) });
      setActualizar(new Set());
    } catch (err) {
      setError(`No se pudo leer el archivo: ${message(err)}`);
    }
  }

  async function guardar() {
    if (!comparacion || !api.guardarRendimientosRef) return;
    const filas = [...comparacion.nuevas, ...comparacion.cambian.filter((c) => actualizar.has(claveRef(c.fila))).map((c) => c.fila)];
    if (filas.length === 0) return;
    if (filas.length > MAX_FILAS_REF) return setError(`Máximo ${MAX_FILAS_REF} renglones por carga.`);
    setOcupado("Guardando…");
    setError("");
    try {
      await api.guardarRendimientosRef(filas, (hechos) => setOcupado(`Guardando… ${hechos} de ${filas.length}`));
      await onCambio();
      setAviso(`Se guardaron ${filas.length} renglón(es) en la fuente «${fuente}».`);
      setCarga(null);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  async function activar(f: string, activo: boolean) {
    if (!api.activarFuenteRef) return;
    setOcupado(activo ? "Activando…" : "Desactivando…");
    try {
      await api.activarFuenteRef(f, activo);
      await onCambio();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  function plantilla() {
    void exportarExcel(
      [
        {
          titulo: "Rendimientos de referencia",
          subtitulo: "Un renglón por actividad. Rendimiento = unidades por día de la jornada indicada (8 h si se deja vacía).",
          hoja: "Rendimientos",
          columnas: [
            { header: "Código", width: 14 },
            { header: "Descripción", width: 60 },
            { header: "Unidad", width: 10 },
            { header: "Rendimiento", width: 14, decimales: 4 },
            { header: "Jornada", width: 10, decimales: 1 },
            { header: "Cuadrilla", width: 30 },
          ],
          filas: [
            { celdas: ["", "Formaleta en madera para columnas", "M2", 10, 8, "1 oficial + 2 ayudantes"] },
            { celdas: ["", "Pañete liso sobre muros 1:4", "M2", 15, 8, "1 oficial + 1 ayudante"] },
          ],
        },
      ],
      "plantilla-rendimientos"
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ margin: 0, fontSize: 14, color: "var(--tc-gray-700)" }}>
        Carga la tabla de tu empresa, o una que tengas permiso de usar, desde Excel. Debe tener una fila de encabezados con <b>Descripción</b>, <b>Unidad</b> y{" "}
        <b>Rendimiento</b> (unidades por día); <b>Código</b>, <b>Jornada</b> (horas, 8 si no está) y <b>Cuadrilla</b> son opcionales. La tabla es del proyecto base: la
        usan todos los proyectos que comparten su catálogo.{" "}
        <button type="button" onClick={plantilla} style={{ border: "none", background: "none", color: C.header, textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}>
          Descargar plantilla
        </button>
      </p>
      {error && <Notice kind="error">{error}</Notice>}
      {aviso && <Notice kind="info">{aviso}</Notice>}
      {ocupado && <Notice kind="info">{ocupado}</Notice>}
      {!tabla.puedeEditar && <Notice kind="info">{tabla.nota || "Solo consulta."}</Notice>}

      {fuentes.length > 0 && (
        <table style={{ borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ background: "#eef1f5", textAlign: "left" }}>
              <th style={{ padding: "5px 8px" }}>Fuente</th>
              <th style={{ padding: "5px 8px", textAlign: "right" }}>Renglones</th>
              <th style={{ padding: "5px 8px" }}>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {fuentes.map(([f, x]) => (
              <tr key={f} style={{ borderBottom: `1px solid ${C.grid}` }}>
                <td style={{ padding: "4px 8px" }}>{f}</td>
                <td style={{ padding: "4px 8px", textAlign: "right" }}>{x.n}</td>
                <td style={{ padding: "4px 8px" }}>{x.activo ? "Activa" : "Desactivada"}</td>
                <td style={{ padding: "4px 8px" }}>
                  {tabla.puedeEditar && (
                    <button type="button" disabled={!!ocupado} onClick={() => activar(f, !x.activo)} style={{ ...baseInput, cursor: "pointer", width: "auto" }}>
                      {x.activo ? "Desactivar" : "Activar"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {fuentes.length > 0 && <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>Una fuente no se borra: se desactiva, y deja de aparecer al comparar.</span>}

      {tabla.puedeEditar && (
        <div style={{ border: `1px solid ${C.border}`, background: "#fff", padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          <label style={labelStyle}>
            Archivo de Excel (.xlsx)
            <input
              type="file"
              accept=".xlsx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void abrir(f);
                e.target.value = "";
              }}
              style={{ display: "block", marginTop: 4 }}
            />
          </label>
          {carga && (
            <>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {carga.hojas.length > 1 && (
                  <label style={labelStyle}>
                    Hoja
                    <select value={carga.hoja} onChange={(e) => setCarga({ ...carga, hoja: Number(e.target.value) })} style={{ ...baseInput, display: "block" }}>
                      {carga.hojas.map((h, i) => (
                        <option key={i} value={i}>
                          {h.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label style={{ ...labelStyle, flex: 1, minWidth: 260 }}>
                  Fuente (se muestra junto a cada rendimiento)
                  <input
                    value={carga.fuente}
                    maxLength={120}
                    onChange={(e) => setCarga({ ...carga, fuente: e.target.value })}
                    placeholder="Ej.: Rendimientos de mi empresa 2026"
                    style={{ ...baseInput, display: "block", width: "100%" }}
                  />
                </label>
              </div>
              {!fuente && <Notice kind="warning">Escribe el nombre de la fuente.</Notice>}
              {lectura?.sinEncabezado && <Notice kind="warning">En esta hoja no hay una fila de encabezados con «Descripción» y «Rendimiento».</Notice>}
              {lectura && !lectura.sinEncabezado && comparacion && (
                <>
                  <div style={{ fontSize: 14 }}>
                    <b>{comparacion.nuevas.length}</b> renglón(es) nuevo(s) · <b>{comparacion.cambian.length}</b> ya existen con otros datos · <b>{comparacion.iguales}</b> iguales
                    {lectura.descartadas.length > 0 && (
                      <>
                        {" "}
                        · <b>{lectura.descartadas.length}</b> no se leyeron
                      </>
                    )}
                  </div>
                  {lectura.descartadas.length > 0 && (
                    <details style={{ fontSize: 13 }}>
                      <summary>Filas que no se leyeron</summary>
                      <ul style={{ margin: "4px 0" }}>
                        {lectura.descartadas.slice(0, 50).map((d) => (
                          <li key={d.fila}>
                            Fila {d.fila}: {d.motivo}
                          </li>
                        ))}
                        {lectura.descartadas.length > 50 && <li>… y {lectura.descartadas.length - 50} más</li>}
                      </ul>
                    </details>
                  )}
                  {comparacion.cambian.length > 0 && (
                    <div>
                      <div style={{ fontSize: 14, marginBottom: 4 }}>Estos renglones ya están en «{fuente}» con otros datos. Marca los que quieres actualizar; los demás quedan como están.</div>
                      <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%" }}>
                        <thead>
                          <tr style={{ background: "#eef1f5", textAlign: "left" }}>
                            <th style={{ padding: "4px 6px" }}>
                              <input
                                type="checkbox"
                                aria-label="Marcar todos"
                                checked={actualizar.size === comparacion.cambian.length}
                                onChange={(e) => setActualizar(e.target.checked ? new Set(comparacion.cambian.map((c) => claveRef(c.fila))) : new Set())}
                              />
                            </th>
                            <th style={{ padding: "4px 6px" }}>Descripción</th>
                            <th style={{ padding: "4px 6px" }}>Und.</th>
                            <th style={{ padding: "4px 6px", textAlign: "right" }}>Antes</th>
                            <th style={{ padding: "4px 6px", textAlign: "right" }}>Ahora</th>
                          </tr>
                        </thead>
                        <tbody>
                          {comparacion.cambian.map(({ fila, antes }) => {
                            const k = claveRef(fila);
                            return (
                              <tr key={k} style={{ borderBottom: `1px solid ${C.grid}` }}>
                                <td style={{ padding: "3px 6px" }}>
                                  <input
                                    type="checkbox"
                                    aria-label={`Actualizar ${fila.descripcion}`}
                                    checked={actualizar.has(k)}
                                    onChange={(e) =>
                                      setActualizar((s) => {
                                        const n = new Set(s);
                                        if (e.target.checked) n.add(k);
                                        else n.delete(k);
                                        return n;
                                      })
                                    }
                                  />
                                </td>
                                <td style={{ padding: "3px 6px" }}>{fila.descripcion}</td>
                                <td style={{ padding: "3px 6px" }}>{fila.unidad}</td>
                                <td style={{ padding: "3px 6px", textAlign: "right" }}>
                                  {fmt(antes.rendimiento, 4)} / {fmt(antes.jornada)} h{antes.activo ? "" : " (desactivado)"}
                                </td>
                                <td style={{ padding: "3px 6px", textAlign: "right" }}>
                                  {fmt(fila.rendimiento, 4)} / {fmt(fila.jornada)} h
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                    <button type="button" onClick={() => setCarga(null)} style={{ ...baseInput, width: "auto", cursor: "pointer" }}>
                      Cancelar
                    </button>
                    <button
                      type="button"
                      style={{ ...acceptButton, opacity: comparacion.nuevas.length + actualizar.size && !ocupado ? 1 : 0.6 }}
                      disabled={!!ocupado || comparacion.nuevas.length + actualizar.size === 0}
                      onClick={guardar}
                    >
                      Guardar {comparacion.nuevas.length + actualizar.size} renglón(es) en la tabla
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
