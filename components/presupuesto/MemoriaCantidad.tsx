"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { redondear } from "../../lib/presupuesto/calc";
import { fmt } from "../../lib/presupuesto/format";
import { OrdenMemoria, ordenarMemoria, porUbicacion, siguienteOrden } from "../../lib/presupuesto/memoria";
import type { ColumnaMemoria, ElementoVinculado } from "../../lib/presupuesto/types";
import type { EstadoElemento } from "../../lib/presupuesto/miniVisor";
import m from "./modus.module.css";
import { message } from "./ui";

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
  // Bumped when the panel's viewer re-checks this partida (after linking, removing or measuring).
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    setElementos(null);
    setError("");
  }, [itemId]);
  useEffect(() => {
    let cancelled = false;
    load(itemId).then(
      (list) => !cancelled && setElementos(list),
      (err) => !cancelled && setError(message(err))
    );
    return () => {
      cancelled = true;
    };
  }, [itemId, load, recarga]);

  // Sorted by the column the user clicked (a second click reverses it, a third goes back to the default order).
  const [orden, setOrden] = useState<OrdenMemoria | null>(null);
  useEffect(() => setOrden(null), [itemId]);
  const filas = useMemo(() => ordenarMemoria(porUbicacion(elementos ?? [], columnas), columnas, orden), [elementos, columnas, orden]);

  // Each element against the loaded model version (sent by the panel's viewer when it checks the partida).
  const [estados, setEstados] = useState<Map<string, EstadoElemento> | null>(() => canal?.estados(itemId) ?? null);
  useEffect(() => {
    if (!canal) return;
    setEstados(canal.estados(itemId));
    return canal.suscribirEstados((id) => {
      if (id !== itemId) return;
      setEstados(canal.estados(itemId));
      setRecarga((n) => n + 1);
    });
  }, [canal, itemId]);
  const [tip, setTip] = useState<{ texto: string; x: number; y: number } | null>(null);
  const mostrarTip = (texto: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ texto, x: r.left + r.width / 2, y: r.bottom + 6 });
  };
  const conEstado = !!canal;

  const cabecera = (por: string, texto: string, title?: string) => {
    const activo = orden?.por === por ? orden.dir : null;
    return (
      <th key={por} className={m.memTh} title={title} aria-sort={activo === "asc" ? "ascending" : activo === "desc" ? "descending" : "none"}>
        <button
          type="button"
          onClick={() => setOrden((o) => siguienteOrden(o, por))}
          className={m.memOrden}
          title={`Ordenar por ${texto}: clic para ascendente, otro para descendente, otro para quitar el orden`}
        >
          <span className={m.memCorta}>{texto}</span>
          <span aria-hidden className={activo ? m.memFlechaActiva : m.memFlecha}>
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
  const columnasTotal = columnas.length + 4 + (onVer ? 1 : 0) + (conEstado ? 1 : 0);
  // The «Estado» column goes right after the IFCGUID (or after # when there is none).
  const trasGuid = columnas.findIndex((c) => c.fuente === "ifcguid");

  const hayColumnasDelModelo = columnas.some((c) => c.fuente === "modelo");
  const alertas = estados ? filas.filter((e) => { const x = estados.get(e.ifcGuid)?.estado; return x === "falta" || x === "modificado"; }).length : 0;
  const nota = difiere
    ? `La suma de los elementos (${fmt(cantidadTotal)}) difiere del metrado de la partida (${fmt(metrado)}${metradoModelo ? "" : ", manual"}).`
    : alertas > 0
      ? `${alertas} elemento(s) con alerta frente a la versión cargada del modelo.`
      : hayColumnasDelModelo && filas.length > 0 && sinDatos === filas.length
        ? "Sin datos del modelo en estas columnas: en el visor 3D (panel Presupuesto → ⚙ Columnas) usa «Actualizar la memoria de todas las partidas»."
        : sinDatos > 0
          ? `${sinDatos} elemento(s) sin datos en estas columnas.`
          : "";

  const celdaEstado = (e: ElementoVinculado) => {
    const x = estados?.get(e.ifcGuid);
    if (!x) {
      return (
        <td key="@estado" className={m.memTd}>
          <span className={m.memSinRevisar} title="Se revisa al mostrar la partida en «Modelo BIM» del panel.">—</span>
        </td>
      );
    }
    if (x.estado === "ok") {
      return (
        <td key="@estado" className={m.memTd}>
          <span className={m.memOk}>✓ Ok</span>
        </td>
      );
    }
    const texto = x.motivos.join(" ");
    return (
      <td key="@estado" className={m.memTd}>
        <span
          className={m.memAlerta}
          tabIndex={0}
          role="img"
          aria-label={`Alerta: ${texto}`}
          onMouseEnter={(ev) => mostrarTip(texto, ev.currentTarget)}
          onMouseLeave={() => setTip(null)}
          onFocus={(ev) => mostrarTip(texto, ev.currentTarget)}
          onBlur={() => setTip(null)}
        >
          ⚠ {x.estado === "falta" ? "No en modelo" : "Modificado"}
        </span>
      </td>
    );
  };

  return (
    <div className={m.memMarco} style={{ height: alturaMemoria(Math.max(elementos?.length ?? 0, 0)) }}>
      <div role="region" aria-label={`Memoria de cantidades de ${titulo}`} className={m.memCaja} onMouseDown={(e) => e.stopPropagation()}>
        <div className={m.memCabeza}>
          <strong className={m.memTitulo}>Memoria de cantidades</strong>
          <span className={m.memSub}>
            {titulo} · PU {fmt(cu)}
            {unidad ? ` / ${unidad}` : ""}
          </span>
          {onVer && filas.length > 0 && (
            <button type="button" onClick={() => onVer(filas)} className={m.memVer} title="Abre el visor 3D con todos estos elementos seleccionados">
              Ver todos en 3D
            </button>
          )}
          <button type="button" onClick={onClose} aria-label="Cerrar la memoria" className={m.memCerrar}>
            ✕
          </button>
        </div>
        <div ref={cuerpo} className={m.memCuerpo} onScroll={() => setTip(null)}>
          <table className={m.memTabla} style={{ minWidth: 44 + (conEstado ? 128 : 0) + 118 * 2 + 138 + (onVer ? 78 : 0) + columnas.length * 110 }}>
            <colgroup>
              <col className={m.memColN} />
              {columnas.map((c, k) => [<col key={c.id} />, conEstado && k === trasGuid ? <col key="@estado" className={m.memColEstado} /> : null])}
              {conEstado && trasGuid < 0 && <col className={m.memColEstado} />}
              <col className={m.memColCant} />
              <col className={m.memColCant} />
              <col className={m.memColValor} />
              {onVer && <col className={m.memColVer} />}
            </colgroup>
            <thead>
              <tr className={m.memFilaCabeza}>
                <th className={m.memTh}>#</th>
                {conEstado && trasGuid < 0 && <th className={m.memTh}>Estado</th>}
                {columnas.map((c, k) => [
                  cabecera(c.id, c.label, c.fuente === "propiedad" ? "Atributo de Propiedades" : c.fuente === "ifcguid" ? "IFCGUID del elemento" : "Propiedad del modelo"),
                  conEstado && k === trasGuid ? (
                    <th key="@estado" className={m.memTh} title="El elemento frente a la versión del modelo cargada en el visor del panel">
                      Estado
                    </th>
                  ) : null,
                ])}
                {cabecera("@cantidad", `Cantidad${unidad ? ` (${unidad})` : ""}`)}
                <th className={m.memTh}>PU</th>
                {cabecera("@valor", "Valor")}
                {onVer && <th className={m.memTh}>3D</th>}
              </tr>
            </thead>
            <tbody>
              {filas.map((e, i) => (
                <tr
                  key={e.ifcGuid}
                  data-guid={e.ifcGuid}
                  className={marcadas.has(e.ifcGuid) ? m.memFilaMarcada : canal ? m.memFilaElegible : m.memFila}
                  aria-selected={canal ? marcadas.has(e.ifcGuid) : undefined}
                  tabIndex={canal ? 0 : undefined}
                  title={canal ? "Clic para seleccionar este elemento en el visor 3D del panel" : undefined}
                  onClick={canal ? (ev) => !(ev.target as HTMLElement).closest("button") && elegir(e.ifcGuid) : undefined}
                  onKeyDown={canal ? (ev) => (ev.key === "Enter" || ev.key === " ") && (ev.target as HTMLElement).tagName === "TR" && (ev.preventDefault(), elegir(e.ifcGuid)) : undefined}
                >
                  <td className={m.memTdN}>{i + 1}</td>
                  {conEstado && trasGuid < 0 && celdaEstado(e)}
                  {columnas.map((c, k) => {
                    const v = c.fuente === "ifcguid" ? e.ifcGuid : e.memoria?.[c.id];
                    return [
                      <td key={c.id} className={m.memTdTexto} title={v || undefined}>
                        {v || <span className={m.memVacio}>—</span>}
                      </td>,
                      conEstado && k === trasGuid ? celdaEstado(e) : null,
                    ];
                  })}
                  <td className={m.memTdNum}>{e.cantidad === null ? "—" : fmt(e.cantidad)}</td>
                  <td className={m.memTdNum}>{fmt(cu)}</td>
                  <td className={m.memTdValor}>{e.cantidad === null ? "—" : fmt(redondear(e.cantidad * cu, 2))}</td>
                  {onVer && (
                    <td className={m.memTdCentro}>
                      <button type="button" onClick={() => onVer([e])} className={m.memVer} title="Ver este elemento en el modelo 3D" aria-label={`Ver el elemento ${i + 1} en 3D`}>
                        Ver 3D
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {elementos === null && !error && (
                <tr>
                  <td colSpan={columnasTotal} className={m.memMensaje}>
                    Cargando...
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td colSpan={columnasTotal} className={m.memError}>
                    {error}
                  </td>
                </tr>
              )}
              {elementos && filas.length === 0 && (
                <tr>
                  <td colSpan={columnasTotal} className={m.memMensaje}>
                    Esta partida no tiene elementos asociados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className={m.memPie}>
          <strong>Total · {filas.length.toLocaleString("es")} elemento(s)</strong>
          {nota ? (
            <span className={m.memNota} title={nota}>
              {nota}
            </span>
          ) : (
            <span className={m.memEspacio} />
          )}
          <strong className={m.memNum}>
            {fmt(cantidadTotal)}
            {unidad ? ` ${unidad}` : ""}
          </strong>
          <strong className={m.memNumValor}>{fmt(redondear(valorTotal, 2))}</strong>
        </div>
      </div>
      {tip && (
        <div role="tooltip" className={m.memTip} style={{ left: tip.x, top: tip.y }}>
          ⚠ {tip.texto}
        </div>
      )}
    </div>
  );
}
