"use client";

import { CSSProperties, Fragment, KeyboardEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { filasPendientes } from "../../lib/presupuesto/revision";
import { FilaPieCalculada, FilaPresupuesto, SubpresupuestoCalculado } from "../../lib/presupuesto/calc";
import { fmt } from "../../lib/presupuesto/format";
import { RUBRO_NOMBRES } from "../../lib/presupuesto/types";
import { chipVinculo, rubrosVisibles } from "../../lib/presupuesto/tablaVista";
import m from "./modus.module.css";
import MemoriaCantidad, { alturaMemoria } from "./MemoriaCantidad";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import type { ColumnaMemoria, ElementoVinculado } from "../../lib/presupuesto/types";
import { NumInput, Salida, TextCommit, useVirtual } from "./ui";

const ROW = 38;
const HEADER = 36;

/** Ítem, partida, unidad, metrado, CU, parcial, the cost columns shown and the 3D link. */
function columnas(rubros: number): { grid: string; min: number } {
  const fijas = [46, 210, 54, 78, 100, 110];
  const rubro = 102;
  // Room for «⬡ 3D 1,317.54 M2 (42 elem.)».
  const vinculo = 196;
  return {
    grid: `${fijas[0]}px minmax(${fijas[1]}px, 1fr) ${fijas.slice(2).map((w) => `${w}px`).join(" ")} ${`${rubro}px `.repeat(rubros)}${vinculo}px`,
    min: fijas.reduce((a, b) => a + b, 0) + rubros * rubro + vinculo,
  };
}

export type CampoEditable = "descripcion" | "unidad" | "metrado";

/** Rows hidden by collapsed titles are left out. */
export function filasVisibles(filas: FilaPresupuesto[], collapsed: Set<string>): FilaPresupuesto[] {
  const out: FilaPresupuesto[] = [];
  let hideBelow: number | null = null;
  for (const f of filas) {
    if (hideBelow !== null) {
      if (f.item.nivel > hideBelow) continue;
      hideBelow = null;
    }
    out.push(f);
    if (f.item.tipo === "titulo" && collapsed.has(f.item.id)) hideBelow = f.item.nivel;
  }
  return out;
}

/**
 * The budget as a table: titles and partidas with their number, quantity,
 * unit cost, amount and its split by kind; the footer rows close it.
 */
export default function BudgetGrid({
  calculado,
  pie,
  selectedId,
  onSelect,
  collapsed,
  onToggle,
  editable,
  onEdit,
  onOpen,
  elementos,
  loadMemoria,
  columnasMemoria,
  onVer3D,
  masColumnas = false,
  vacio,
  onAbrirApu,
  onAbrirModelo,
  memoriaPedida,
  canalVisor,
  pendientes = null,
}: {
  calculado: SubpresupuestoCalculado;
  pie: FilaPieCalculada[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  editable: boolean;
  onEdit: (itemId: string, field: CampoEditable, value: string | number) => void;
  /** Opens the row's dialog (double click on the item number). */
  onOpen: (itemId: string) => void;
  /** Model elements linked to each partida. */
  elementos: Map<string, number>;
  /** The linked elements of a partida (for its memoria de cantidades). */
  loadMemoria: (itemId: string) => Promise<ElementoVinculado[]>;
  /** Columns of the memoria de cantidades. */
  columnasMemoria: ColumnaMemoria[];
  /** Shows linked elements of a partida in the 3D viewer. */
  onVer3D?: (itemId: string, elementos: ElementoVinculado[]) => void;
  /** Shows equipment, subcontracts and sub-partidas too. */
  masColumnas?: boolean;
  /** What to show when the subpresupuesto has no rows. */
  vacio?: ReactNode;
  /** Opens the partida's unit cost analysis (a click on its CU). */
  onAbrirApu?: (itemId: string) => void;
  /** Opens the partida's model elements (a click on its 3D chip); without it the chip opens the memoria. */
  onAbrirModelo?: (itemId: string) => void;
  /** Two-way selection between the open memoria and the panel's 3D viewer. */
  canalVisor?: CanalVisor;
  /** Opens the memoria de cantidades of a partida from outside (a new object each time). */
  memoriaPedida?: { itemId: string } | null;
  /** Shows only these pending partidas (with their chapters), each with its reasons. */
  pendientes?: Map<string, string[]> | null;
}) {
  const rubros = rubrosVisibles(masColumnas);
  const cols = columnas(rubros.length);
  const rowGrid: CSSProperties = { gridTemplateColumns: cols.grid };
  const visibles = useMemo(
    () => (pendientes ? filasPendientes(calculado.filas, pendientes) : filasVisibles(calculado.filas, collapsed)),
    [calculado.filas, collapsed, pendientes]
  );
  const [memoriaId, setMemoriaId] = useState<string | null>(null);
  useEffect(() => {
    if (memoriaPedida) setMemoriaId(memoriaPedida.itemId);
  }, [memoriaPedida]);
  const memoriaIndex = memoriaId ? visibles.findIndex((f) => f.item.id === memoriaId) : -1;
  const alto = memoriaIndex >= 0 ? alturaMemoria(elementos.get(memoriaId!) ?? 0) : 0;
  const { ref, start, end, padTop, padBottom, reveal, bloqueVisible } = useVirtual(
    visibles.length,
    ROW,
    memoriaIndex >= 0 ? { after: memoriaIndex, height: alto } : null
  );
  const [editing, setEditing] = useState<{ id: string; field: CampoEditable } | null>(null);
  const selectedIndex = visibles.findIndex((f) => f.item.id === selectedId);

  useEffect(() => {
    if (selectedIndex >= 0) reveal(selectedIndex, HEADER);
  }, [selectedIndex, reveal]);

  // Opening a list scrolls just enough to see all of it (without losing its partida).
  useEffect(() => {
    const el = ref.current;
    if (!memoriaId || memoriaIndex < 0 || !el) return;
    const filaTop = HEADER + memoriaIndex * ROW;
    const fondo = filaTop + ROW + alto;
    const destino = Math.min(fondo - el.clientHeight + 12, filaTop - HEADER);
    if (destino > el.scrollTop) el.scrollTop = destino;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoriaId]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (editing || (e.target as HTMLElement).tagName === "INPUT") return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.min(visibles.length - 1, Math.max(0, selectedIndex + (e.key === "ArrowDown" ? 1 : -1)));
      if (visibles[next]) onSelect(visibles[next].item.id);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      const f = visibles[selectedIndex];
      if (f?.item.tipo === "titulo" && collapsed.has(f.item.id) === (e.key === "ArrowRight")) onToggle(f.item.id);
    } else if (e.key === "F2" && editable && selectedId) {
      setEditing({ id: selectedId, field: "descripcion" });
    }
  }

  function startEdit(f: FilaPresupuesto, field: CampoEditable) {
    if (!editable) return;
    if (field !== "descripcion" && f.item.tipo === "titulo") return;
    if (field === "metrado" && f.metradoModelo) return;
    setEditing({ id: f.item.id, field });
  }

  const isEditing = (f: FilaPresupuesto, field: CampoEditable) => editing?.id === f.item.id && editing.field === field;
  const finish = (f: FilaPresupuesto, field: CampoEditable, value: string | number | null) => {
    setEditing(null);
    if (value !== null) onEdit(f.item.id, field, value);
  };
  const metradoEditable = (f: FilaPresupuesto) => editable && f.item.tipo === "partida" && !f.metradoModelo;

  /** Like a spreadsheet: Enter in a metrado goes on to the next partida's that can be typed. */
  function salirDeMetrado(f: FilaPresupuesto, how: Salida) {
    setEditing(null);
    if (how !== "enter") return;
    const i = visibles.findIndex((x) => x.item.id === f.item.id);
    const siguiente = visibles.slice(i + 1).find(metradoEditable);
    if (!siguiente) return;
    onSelect(siguiente.item.id);
    setEditing({ id: siguiente.item.id, field: "metrado" });
  }

  return (
    <div ref={ref} tabIndex={0} onKeyDown={onKeyDown} className={m.tabla} aria-label="Partidas del subpresupuesto">
      <div style={{ minWidth: cols.min, position: "relative" }}>
        <div className={m.cabecera} style={{ ...rowGrid, height: HEADER }} role="row">
          <div className={m.celda}>Ítem</div>
          <div className={m.celda}>Partida / Descripción de obra</div>
          <div className={m.celda}>Unidad</div>
          <div className={m.celdaNum}>Metrado</div>
          <div className={m.celdaNum}>CU</div>
          <div className={m.celdaNum}>Parcial (COP)</div>
          {rubros.map((r) => (
            <div key={r} className={m.celdaNum}>
              {RUBRO_NOMBRES[r]}
            </div>
          ))}
          <div className={m.celdaCentro}>Vínculo 3D</div>
        </div>

        <div style={{ height: padTop }} />
        {visibles.slice(start, end).map((f) => {
          const selected = f.item.id === selectedId;
          const titulo = f.item.tipo === "titulo";
          const n = elementos.get(f.item.id) ?? 0;
          const chip = f.item.tipo === "titulo" ? null : chipVinculo(n, f.metrado, f.metradoModelo, f.item.unidad);
          const abierta = memoriaId === f.item.id;
          const panel =
            bloqueVisible && f.item.id === memoriaId && f.item.tipo === "partida" ? (
              <MemoriaCantidad
                itemId={f.item.id}
                titulo={`${f.numero} ${f.item.descripcion}`}
                unidad={f.item.unidad}
                columnas={columnasMemoria}
                cu={f.cu ?? 0}
                metrado={f.metrado ?? 0}
                metradoModelo={!!f.metradoModelo}
                load={loadMemoria}
                onVer={onVer3D ? (els) => onVer3D(f.item.id, els) : undefined}
                onClose={() => setMemoriaId(null)}
                canal={canalVisor}
                onAbrirModelo={onAbrirModelo ? () => onAbrirModelo(f.item.id) : undefined}
              />
            ) : null;
          const clase = titulo ? (selected ? `${m.capitulo} ${m.seleccionada}` : m.capitulo) : selected ? m.seleccionada : m.fila;
          return (
            <Fragment key={f.item.id}>
              <div onMouseDown={() => onSelect(f.item.id)} className={clase} style={{ ...rowGrid, height: ROW }} aria-selected={selected}>
                <div className={m.celda} style={{ cursor: "default" }} onDoubleClick={() => onOpen(f.item.id)} title="Doble clic para abrir">
                  {f.numero}
                  {pendientes?.has(f.item.id) && (
                    <span className={m.marcaPendiente} title={`Pendiente: ${pendientes.get(f.item.id)!.join(" ")}`} aria-label="Pendiente de revisión">
                      !
                    </span>
                  )}
                </div>
                <div className={m.celda} style={{ paddingLeft: 6 + f.item.nivel * 16 }} onDoubleClick={() => startEdit(f, "descripcion")}>
                  {titulo ? (
                    <button
                      type="button"
                      className={m.plegar}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggle(f.item.id);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label={collapsed.has(f.item.id) ? "Desplegar el capítulo" : "Plegar el capítulo"}
                      aria-expanded={!collapsed.has(f.item.id)}
                    >
                      {collapsed.has(f.item.id) ? "▶" : "▼"}
                    </button>
                  ) : null}
                  {isEditing(f, "descripcion") ? (
                    <TextCommit
                      value={f.item.descripcion}
                      autoFocus
                      onCommit={(v) => finish(f, "descripcion", v.trim() || null)}
                      onLeave={() => setEditing(null)}
                      style={{ width: "100%", padding: "2px 6px", fontWeight: titulo ? 700 : 400 }}
                      ariaLabel="Descripción"
                    />
                  ) : (
                    <span className={titulo ? m.texto : m.texto2} title={f.item.descripcion}>
                      {f.item.descripcion}
                    </span>
                  )}
                </div>
                <div className={m.celda} onDoubleClick={() => startEdit(f, "unidad")}>
                  {f.item.tipo === "partida" &&
                    (isEditing(f, "unidad") ? (
                      <TextCommit
                        value={f.item.unidad}
                        autoFocus
                        maxLength={20}
                        onCommit={(v) => finish(f, "unidad", v.trim())}
                        onLeave={() => setEditing(null)}
                        style={{ width: "100%", padding: "2px 4px" }}
                        ariaLabel="Unidad"
                      />
                    ) : (
                      f.item.unidad
                    ))}
                </div>
                <div
                  className={m.celdaNum}
                  style={{ cursor: metradoEditable(f) ? "text" : "default" }}
                  onClick={() => startEdit(f, "metrado")}
                  title={
                    metradoEditable(f)
                      ? "Clic para escribir el metrado (Enter pasa a la partida siguiente)"
                      : f.metradoModelo
                        ? "El metrado sale del modelo 3D. Para escribirlo a mano, abre la partida (✎) y cambia el metrado a manual."
                        : undefined
                  }
                >
                  {f.metrado !== null &&
                    (isEditing(f, "metrado") ? (
                      <NumInput
                        value={f.metrado}
                        decimals={2}
                        autoFocus
                        onCommit={(v) => finish(f, "metrado", v)}
                        onLeave={(how) => salirDeMetrado(f, how)}
                        style={{ width: "100%", padding: "2px 4px" }}
                        ariaLabel="Metrado"
                      />
                    ) : (
                      fmt(f.metrado)
                    ))}
                </div>
                <div className={m.celdaNum}>
                  {f.cu === null ? null : onAbrirApu && !titulo ? (
                    <button
                      type="button"
                      className={m.cu}
                      title="Abrir el análisis de precios unitarios"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onAbrirApu(f.item.id);
                      }}
                    >
                      {fmt(f.cu)}
                    </button>
                  ) : (
                    fmt(f.cu)
                  )}
                </div>
                <div className={m.celdaNum}>{fmt(f.parcial)}</div>
                {rubros.map((r) => (
                  <div key={r} className={m.celdaNum}>
                    {f.rubros[r] ? fmt(f.rubros[r]) : titulo ? "" : <span className={m.vacioGuion}>—</span>}
                  </div>
                ))}
                <div className={m.celdaCentro}>
                  {chip ? (
                    <button
                      type="button"
                      className={`${chip.activo ? m.chipActivo : m.chipVinculo}${abierta ? ` ${m.chipAbierto}` : ""}`}
                      title={chip.title}
                      aria-expanded={abierta}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect(f.item.id);
                        if (onAbrirModelo) onAbrirModelo(f.item.id);
                        else setMemoriaId(abierta ? null : f.item.id);
                      }}
                    >
                      <span aria-hidden>⬡</span>
                      {chip.texto}
                    </button>
                  ) : titulo ? null : (
                    <span className={m.vacioGuion}>—</span>
                  )}
                </div>
              </div>
              {panel}
            </Fragment>
          );
        })}
        <div style={{ height: padBottom }} />

        {visibles.length === 0 &&
          (vacio ?? <div className={m.vacio}>Este subpresupuesto está vacío.</div>)}

        <div className={m.pie}>
          <PieRow grid={rowGrid} label="COSTO DIRECTO" variable="CD" value={calculado.cd} rubros={rubros.map((r) => calculado.rubros[r])} strong />
          {pie.map((p, i) => (
            <PieRow key={i} grid={rowGrid} label={p.fila.descripcion} variable={p.fila.variable} value={p.valor} error={p.error} strong={p.fila.resaltar} />
          ))}
        </div>
      </div>
    </div>
  );
}

function PieRow({
  grid,
  label,
  variable,
  value,
  error,
  strong,
  rubros,
}: {
  grid: CSSProperties;
  label: string;
  variable: string;
  value: number | null;
  error?: string | null;
  strong?: boolean;
  rubros?: number[];
}) {
  return (
    <div className={strong ? m.pieFuerte : m.pieFila} style={{ ...grid, height: 32 }}>
      <div className={m.celda} style={{ color: "var(--texto-3)", fontWeight: 400 }}>
        {variable}
      </div>
      <div className={m.celda}>{label}</div>
      <div />
      <div />
      <div />
      <div className={m.celdaNum} style={{ color: error ? "var(--rojo)" : undefined }} title={error ?? undefined}>
        {error ? "Error" : value !== null ? fmt(value) : ""}
      </div>
      {rubros?.map((v, i) => (
        <div key={i} className={m.celdaNum}>
          {fmt(v)}
        </div>
      ))}
    </div>
  );
}
