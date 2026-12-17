"use client";

import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { redondear } from "../../lib/presupuesto/calc";
import { fmt } from "../../lib/presupuesto/format";
import { OrdenMemoria, ordenarMemoria, porUbicacion, siguienteOrden } from "../../lib/presupuesto/memoria";
import type { ColumnaMemoria, ElementoVinculado } from "../../lib/presupuesto/types";
import { C, message } from "./ui";

const HEAD = 36;
const THEAD = 30;
const ROWH = 28;
const FOOT = 40;
const VISIBLES = 12;

/** Height of the open list (fixed, so the budget's rows can be laid out around it). */
export function alturaMemoria(elementos: number): number {
  return HEAD + THEAD + Math.min(Math.max(elementos, 2), VISIBLES) * ROWH + FOOT + 10;
}

/**
 * The "memoria de cantidades" of a partida, open inside the budget between its
 * rows: each linked element with the columns the user chose, its quantity, the
 * partida's unit price and the resulting value.
 */
export default function MemoriaCantidad({
  itemId,
  titulo,
  unidad,
  columnas,
  cu,
  metrado,
  metradoModelo,
  load,
  onVer,
  onClose,
  canal,
  onAbrirModelo,
}: {
  itemId: string;
  titulo: string;
  unidad: string;
  columnas: ColumnaMemoria[];
  /** The partida's unit cost: each element's value is its quantity times this. */
  cu: number;
  /** The quantity the partida uses in the budget. */
  metrado: number;
  /** Whether that quantity comes from these elements (3D) or was typed. */
  metradoModelo: boolean;
  load: (itemId: string) => Promise<ElementoVinculado[]>;
  /** Shows these elements in the 3D viewer. */
  onVer?: (elementos: ElementoVinculado[]) => void;
  onClose: () => void;
  /** Two-way selection with the side panel's 3D viewer. */
  canal?: CanalVisor;
  /** Shows the partida in the panel's «Modelo BIM» tab (when it shows another one). */
  onAbrirModelo?: () => void;
}) {
  // Rows picked here or in the panel's viewer.
  const [marcadas, setMarcadas] = useState<Set<string>>(() => {
    const a = canal?.actual();
    return new Set(a && a.itemId === itemId ? a.guids : []);
  });
  const cuerpo = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!canal) return;
    return canal.suscribir((sel) => {
      if (!sel || sel.itemId !== itemId) return setMarcadas(new Set());
      setMarcadas(new Set(sel.guids));
      if (sel.origen !== "visor" || !sel.guids.length) return;
      // Brings the first picked row into view (only when the pick came from the viewer).
      requestAnimationFrame(() => {
        const fila = cuerpo.current?.querySelector<HTMLElement>(`tr[data-guid="${CSS.escape(sel.guids[0])}"]`);
        fila?.scrollIntoView({ block: "nearest" });
      });
    });
  }, [canal, itemId]);
  const elegir = (guid: string) => {
    if (!canal) return;
    if (!canal.pedir(itemId, [guid])) onAbrirModelo?.();
  };
  const [elementos, setElementos] = useState<ElementoVinculado[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setElementos(null);
    setError("");
    load(itemId).then(
      (list) => !cancelled && setElementos(list),
      (err) => !cancelled && setError(message(err))
    );
    return () => {
      cancelled = true;
    };
  }, [itemId, load]);

  // Sorted by the column the user clicked (a second click reverses it, a third goes back to the default order).
  const [orden, setOrden] = useState<OrdenMemoria | null>(null);
  useEffect(() => setOrden(null), [itemId]);
  const filas = useMemo(() => ordenarMemoria(porUbicacion(elementos ?? [], columnas), columnas, orden), [elementos, columnas, orden]);

  const cabecera = (por: string, texto: string, title?: string) => {
    const activo = orden?.por === por ? orden.dir : null;
    return (
      <th key={por} style={th} title={title} aria-sort={activo === "asc" ? "ascending" : activo === "desc" ? "descending" : "none"}>
        <button
          type="button"
          onClick={() => setOrden((o) => siguienteOrden(o, por))}
          style={sortBtn}
          title={`Ordenar por ${texto}: clic para ascendente, otro para descendente, otro para quitar el orden`}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{texto}</span>
          <span aria-hidden style={{ fontSize: 10, width: 10, flexShrink: 0, color: activo ? "var(--tc-blue-700)" : "#b8bec7" }}>
            {activo === "asc" ? "▲" : activo === "desc" ? "▼" : "↕"}
          </span>
        </button>
      </th>
    );
  };
  const cantidadTotal = filas.reduce((sum, e) => sum + (e.cantidad ?? 0), 0);
  const valorTotal = filas.reduce((sum, e) => sum + redondear((e.cantidad ?? 0) * cu, 2), 0);
  const sinDatos = filas.filter((e) => !e.memoria || !columnas.some((c) => c.fuente !== "ifcguid" && e.memoria?.[c.id])).length;
  const difiere = filas.length > 0 && Math.abs(cantidadTotal - metrado) > 0.005;
  const columnasConDatos = columnas.length;
  const vacias = Math.max(0, columnasConDatos);

  const hayColumnasDelModelo = columnas.some((c) => c.fuente === "modelo");
  const nota = difiere
    ? `La suma de los elementos (${fmt(cantidadTotal)}) difiere del metrado de la partida (${fmt(metrado)}${metradoModelo ? "" : ", manual"}).`
    : hayColumnasDelModelo && filas.length > 0 && sinDatos === filas.length
      ? "Sin datos del modelo en estas columnas: en el visor 3D (panel Presupuesto → ⚙ Columnas) usa «Actualizar la memoria de todas las partidas»."
      : sinDatos > 0
        ? `${sinDatos} elemento(s) sin datos en estas columnas.`
        : "";

  return (
    <div style={{ height: alturaMemoria(Math.max(elementos?.length ?? 0, 0)), padding: "4px 8px 6px 70px", boxSizing: "border-box", background: "#f2f5fa" }}>
      <div role="region" aria-label={`Memoria de cantidades de ${titulo}`} style={box} onMouseDown={(e) => e.stopPropagation()}>
        <div style={{ height: HEAD, display: "flex", alignItems: "center", gap: 8, padding: "0 10px", background: "#e4ebf5", borderBottom: `1px solid ${C.border}`, flexShrink: 0 }}>
          <strong style={{ fontSize: 13.5 }}>Memoria de cantidades</strong>
          <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {titulo} · PU {fmt(cu)}
            {unidad ? ` / ${unidad}` : ""}
          </span>
          {onVer && filas.length > 0 && (
            <button type="button" onClick={() => onVer(filas)} style={verBtn} title="Abre el visor 3D con todos estos elementos seleccionados">
              Ver todos en 3D
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Cerrar la memoria" style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 16, fontFamily: "inherit" }}>
            ✕
          </button>
        </div>
        <div ref={cuerpo} style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13, tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: 44 }} />
              {columnas.map((c) => (
                <col key={c.id} />
              ))}
              <col style={{ width: 118 }} />
              <col style={{ width: 118 }} />
              <col style={{ width: 138 }} />
              {onVer && <col style={{ width: 78 }} />}
            </colgroup>
            <thead>
              <tr style={{ position: "sticky", top: 0, background: "#f3f4f6", height: THEAD }}>
                <th style={th}>#</th>
                {columnas.map((c) => cabecera(c.id, c.label, c.fuente === "propiedad" ? "Atributo de Propiedades" : c.fuente === "ifcguid" ? "IFCGUID del elemento" : "Propiedad del modelo"))}
                {cabecera("@cantidad", `Cantidad${unidad ? ` (${unidad})` : ""}`)}
                <th style={th}>PU</th>
                {cabecera("@valor", "Valor")}
                {onVer && <th style={th}>3D</th>}
              </tr>
            </thead>
            <tbody>
              {filas.map((e, i) => (
                <tr
                  key={e.ifcGuid}
                  data-guid={e.ifcGuid}
                  style={marcadas.has(e.ifcGuid) ? filaMarcada : canal ? filaElegible : { height: ROWH }}
                  aria-selected={canal ? marcadas.has(e.ifcGuid) : undefined}
                  tabIndex={canal ? 0 : undefined}
                  title={canal ? "Clic para seleccionar este elemento en el visor 3D del panel" : undefined}
                  onClick={canal ? (ev) => !(ev.target as HTMLElement).closest("button") && elegir(e.ifcGuid) : undefined}
                  onKeyDown={canal ? (ev) => (ev.key === "Enter" || ev.key === " ") && (ev.target as HTMLElement).tagName === "TR" && (ev.preventDefault(), elegir(e.ifcGuid)) : undefined}
                >
                  <td style={{ ...td, textAlign: "right", color: "var(--tc-gray-500)", ...(marcadas.has(e.ifcGuid) ? { boxShadow: "inset 3px 0 0 #0063A3" } : null) }}>{i + 1}</td>
                  {columnas.map((c) => {
                    const v = c.fuente === "ifcguid" ? e.ifcGuid : e.memoria?.[c.id];
                    return (
                      <td key={c.id} style={{ ...td, ...ellipsis }} title={v || undefined}>
                        {v || <span style={{ color: "#b8bec7" }}>—</span>}
                      </td>
                    );
                  })}
                  <td style={tdNum}>{e.cantidad === null ? "—" : fmt(e.cantidad)}</td>
                  <td style={tdNum}>{fmt(cu)}</td>
                  <td style={{ ...tdNum, fontWeight: 600 }}>{e.cantidad === null ? "—" : fmt(redondear(e.cantidad * cu, 2))}</td>
                  {onVer && (
                    <td style={{ ...td, textAlign: "center" }}>
                      <button type="button" onClick={() => onVer([e])} style={verBtn} title="Ver este elemento en el modelo 3D" aria-label={`Ver el elemento ${i + 1} en 3D`}>
                        Ver 3D
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {elementos === null && !error && (
                <tr>
                  <td colSpan={vacias + 4 + (onVer ? 1 : 0)} style={{ ...td, color: "var(--tc-gray-500)", padding: 12 }}>
                    Cargando...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td colSpan={vacias + 4 + (onVer ? 1 : 0)} style={{ ...td, color: "#8a1c14", padding: 12 }}>
                    {error}
                  </td>
                </tr>
              )}
              {elementos && filas.length === 0 && (
                <tr>
                  <td colSpan={vacias + 4 + (onVer ? 1 : 0)} style={{ ...td, color: "var(--tc-gray-500)", padding: 12 }}>
                    Esta partida no tiene elementos asociados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div style={{ height: FOOT, display: "flex", alignItems: "center", gap: 12, padding: "0 10px", borderTop: `1px solid ${C.border}`, background: "#fafbfc", flexShrink: 0, fontSize: 13 }}>
          <strong>Total · {filas.length.toLocaleString("es")} elemento(s)</strong>
          {nota && <span style={{ color: "#7a5300", fontSize: 12, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={nota}>{nota}</span>}
          {!nota && <span style={{ flex: 1 }} />}
          <strong style={{ fontVariantNumeric: "tabular-nums" }}>
            {fmt(cantidadTotal)}
            {unidad ? ` ${unidad}` : ""}
          </strong>
          <strong style={{ fontVariantNumeric: "tabular-nums", minWidth: 120, textAlign: "right" }}>{fmt(redondear(valorTotal, 2))}</strong>
        </div>
      </div>
    </div>
  );
}

const box: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  height: "100%",
  background: "#fff",
  border: "1px solid #aebbd3",
  borderLeft: "4px solid var(--tc-blue-600)",
  boxSizing: "border-box",
  overflow: "hidden",
};
const th: CSSProperties = { padding: "5px 8px", fontWeight: 600, borderBottom: `1px solid ${C.border}`, borderRight: `1px solid ${C.grid}`, textAlign: "center", background: "#f3f4f6" };
const sortBtn: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", gap: 4, width: "100%", border: "none", background: "transparent", padding: 0, font: "inherit", fontWeight: 600, color: "inherit", cursor: "pointer" };
const td: CSSProperties = { padding: "3px 8px", borderBottom: `1px solid ${C.grid}`, borderRight: `1px solid ${C.grid}` };
const tdNum: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
const verBtn: CSSProperties = { border: "1px solid var(--tc-blue-500)", background: "#fff", color: "var(--tc-blue-700)", borderRadius: 4, padding: "1px 8px", fontSize: 12, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" };
const ellipsis: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const filaElegible: CSSProperties = { height: ROWH, cursor: "pointer" };
const filaMarcada: CSSProperties = { height: ROWH, cursor: "pointer", background: "#EBF5FC" };
