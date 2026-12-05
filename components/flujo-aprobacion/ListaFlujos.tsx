"use client";

import type { CSSProperties } from "react";
import { codigoFlujo, describirCierre, diaVisible } from "../../lib/flujo-aprobacion/flujos";
import { avisoVence } from "../../lib/flujo-aprobacion/lista";
import type { EstadoDocumento, FilaFlujo, FiltroLista, Tarjeta } from "../../lib/flujo-aprobacion/lista";
import type { Flujo } from "../../lib/flujo-aprobacion/types";
import { tonoDocumento } from "../../lib/flujo-aprobacion/tonos";
import type { Vista } from "../../lib/flujo-aprobacion/vistas";
import { C } from "../presupuesto/ui";
import MenuPuntos from "./MenuPuntos";
import { Chip, Marca, Pasos } from "./ui";
import s from "./ui/ui.module.css";

/** Where the flow's documents stand, in words (the color comes from lib/flujo-aprobacion/tonos). */
export const ESTADO_DOCUMENTO: Record<EstadoDocumento, { texto: string }> = {
  "por-revisar": { texto: "Por revisar" },
  "por-aprobar": { texto: "Por aprobar" },
  aprobado: { texto: "Aprobado" },
  rechazado: { texto: "Rechazado" },
  "sin-archivos": { texto: "Sin archivos" },
};

/** "Hover" text of the state: the count in words and, for a closed flow, since when. */
export function ayudaEstado(fila: Pick<FilaFlujo, "detalleEstado" | "cierre">): string {
  return `${fila.detalleEstado}.${fila.cierre ? ` Flujo cerrado desde la última decisión (${describirCierre(fila.cierre)}): todos sus archivos quedaron aprobados; no se puede editar, activar ni desactivar.` : ""}`;
}

export function EtiquetaEstado({ estado, ayuda, desactivado }: { estado: EstadoDocumento; ayuda?: string; desactivado?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <Chip tono={tonoDocumento(estado)} title={ayuda}>
        {ESTADO_DOCUMENTO[estado].texto}
      </Chip>
      {desactivado && <Marca>Desactivado</Marca>}
    </span>
  );
}

const filtroSelect: CSSProperties = {
  border: "none",
  background: "transparent",
  fontSize: 14,
  fontWeight: 600,
  color: "var(--tc-gray-700)",
  fontFamily: "inherit",
  cursor: "pointer",
  padding: "4px 2px",
  maxWidth: 200,
};
/** The empty list after a dashboard card: nothing of the caller's in that state. */
const VACIO_TARJETA: Record<Tarjeta, string> = {
  "por-revisar": "No tienes archivos esperando tu revisión: aquí salen los flujos donde eres responsable del paso que espera.",
  "por-aprobar": "No tienes archivos esperando tu aprobación: aquí salen los flujos donde eres responsable del último paso y ya les toca.",
  aprobado: "No hay flujos aprobados donde hayas sido responsable o hayas decidido.",
};

/** Code, milestone, files and the new-version note (redesign phase 3). */
function Titulo({ f }: { f: FilaFlujo }) {
  return (
    <>
      {f.flujo.codigo ? <span className={s.codigo}>{codigoFlujo(f.flujo.codigo)}</span> : null}
      <span className={s.hito}>{f.flujo.hito}</span>
      <span className={s.subtexto}>
        {f.archivos} {f.archivos === 1 ? "archivo" : "archivos"}
        {f.conVersionNueva > 0 && (
          <span style={{ color: "var(--color-status-warning-text)", fontWeight: 600 }} title="En Trimble hay versiones más nuevas que las que revisa este flujo; el flujo sigue con las suyas">
            {" "}· versión nueva en Trimble{f.conVersionNueva > 1 ? ` (${f.conVersionNueva})` : ""}
          </span>
        )}
      </span>
    </>
  );
}

/** The steps as circles; hovering one says who has it. */
function Avance({ f, soloActivo }: { f: FilaFlujo; soloActivo?: boolean }) {
  if (!f.avance.length) return <span style={{ color: "var(--tc-gray-500)" }}>—</span>;
  return <Pasos soloActivo={soloActivo} pasos={f.avance.map((p) => ({ nombre: p.nombre, estado: p.estado, ayuda: `${p.nombre}: ${p.responsable || "sin responsable"}` }))} />;
}

/** The files waiting for the caller's step. */
function MisTareas({ n, sinRaya }: { n: number; sinRaya?: boolean }) {
  if (!n && sinRaya) return null;
  return n ? (
    <span className={s.insignia} title={`${n} ${n === 1 ? "archivo espera" : "archivos esperan"} tu revisión o aprobación`}>
      {n}
    </span>
  ) : (
    <span style={{ color: "var(--tc-gray-500)" }}>—</span>
  );
}

/** The due date (DD-MM-AAAA) and, when it matters, «Vencido», «Vence hoy» or «Mañana». */
function Vence({ f, hoy, prefijo = "" }: { f: FilaFlujo; hoy: string; prefijo?: string }) {
  if (!f.flujo.vence) return <span style={{ color: "var(--tc-gray-500)" }}>{prefijo ? "Sin fecha" : "—"}</span>;
  const aviso = avisoVence(f.flujo, f.pendientes, hoy);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
      <span>
        {prefijo}
        {diaVisible(f.flujo.vence)}
      </span>
      {aviso && (
        <Chip tono={aviso.tono} title={aviso.texto === "Vencido" ? "Pasó la fecha y hay archivos esperando decisión" : undefined}>
          {aviso.texto}
        </Chip>
      )}
    </span>
  );
}

/** The empty tab (redesign phase 2). */
const VACIO_VISTA: Record<Exclude<Vista, "todos">, string> = {
  pendientes: "Nada te espera: ningún archivo espera tu revisión ni tu aprobación. Los demás flujos están en «Todos los flujos».",
  cerrados: "Todavía no hay flujos cerrados ni desactivados.",
};

const th: CSSProperties = { textAlign: "left", padding: "12px 10px", fontWeight: 400, fontSize: 14, color: "var(--tc-gray-700)", borderBottom: `1px solid ${C.border}`, background: "#fafbfc", whiteSpace: "nowrap" };
const td: CSSProperties = { padding: "12px 10px", fontSize: 14, borderBottom: `1px solid ${C.grid}`, verticalAlign: "middle" };

/**
 * The flows as one table, like Trimble's own lists: code and milestone, the
 * steps as circles (redesign phase 3, 04-12-2026; hovering a step says who has
 * it), what waits for the caller, due date and its warning, state. Below 768 px
 * the table becomes stacked cards. A click opens its details; "⋮" has its
 * actions.
 */
export default function ListaFlujos({
  filas,
  total,
  filtro,
  onFiltro,
  opciones,
  seleccionado,
  onSeleccionar,
  puedeEditar,
  onEditar,
  onActivar,
  onDesactivar,
  onReactivar,
  onPdf,
  esAdmin,
  vista = "todos",
  hoy = new Date().toISOString().slice(0, 10),
}: {
  filas: FilaFlujo[];
  /** Flows of the open tab before filtering. */
  total: number;
  /** The open tab (redesign phase 2), for the empty-list text. */
  vista?: Vista;
  /** Today (Colombia), for the due-date warning. */
  hoy?: string;
  filtro: FiltroLista;
  onFiltro: (f: FiltroLista) => void;
  opciones: { propietarios: string[]; personas: { id: string; nombre: string }[] };
  seleccionado: string | null;
  onSeleccionar: (id: string) => void;
  /** Whoever created the flow, or a project administrator. */
  puedeEditar: (f: Flujo) => boolean;
  onEditar: (f: Flujo) => void;
  onActivar: (f: Flujo) => void;
  onDesactivar: (f: Flujo) => void;
  /** Opens its details asking to confirm "Reactivar el flujo". */
  onReactivar: (f: Flujo) => void;
  onPdf: (f: Flujo) => void;
  /** Administrators see every flow; anyone else only theirs (26-11-2026). */
  esAdmin: boolean;
}) {
  const cambiar = (c: Partial<FiltroLista>) => onFiltro({ ...filtro, ...c });
  // Closed by its last decision: nobody edits, activates or deactivates it.
  const menu = (f: FilaFlujo) => {
    const editable = puedeEditar(f.flujo) && !f.cierre;
    return [
      { texto: "Ver detalles", onClick: () => onSeleccionar(f.flujo.id) },
      { texto: "PDF de trazabilidad", onClick: () => onPdf(f.flujo) },
      { texto: "Editar", onClick: () => onEditar(f.flujo), oculto: !editable },
      { texto: "Activar", onClick: () => onActivar(f.flujo), oculto: !editable || f.flujo.activo },
      { texto: "Desactivar…", onClick: () => onDesactivar(f.flujo), oculto: !editable || !f.flujo.activo, peligro: true },
      { texto: "Reactivar el flujo…", onClick: () => onReactivar(f.flujo), oculto: !puedeEditar(f.flujo) || f.conVersionNueva === 0 },
    ];
  };
  const hayFiltro = !!(filtro.propietario || filtro.quien || filtro.estado || filtro.vence || filtro.porRevisar || filtro.texto || filtro.tarjeta);
  return (
    <div>
      <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center", margin: "4px 0 12px" }}>
        <select value={filtro.propietario ?? ""} onChange={(e) => cambiar({ propietario: e.target.value })} style={filtroSelect} aria-label="Propietario">
          <option value="">Propietario</option>
          {opciones.propietarios.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select value={filtro.quien?.startsWith("persona:") ? filtro.quien : ""} onChange={(e) => cambiar({ quien: e.target.value })} style={filtroSelect} aria-label="Usuarios">
          <option value="">Usuarios</option>
          {opciones.personas.map((p) => (
            <option key={p.id} value={`persona:${p.id}`}>
              {p.nombre}
            </option>
          ))}
        </select>
        <select value={filtro.estado ?? ""} onChange={(e) => cambiar({ estado: e.target.value as FiltroLista["estado"] })} style={filtroSelect} aria-label="Estado">
          <option value="">Estado</option>
          <option value="por-revisar">Por revisar</option>
          <option value="por-aprobar">Por aprobar</option>
          <option value="aprobado">Aprobado</option>
          <option value="rechazado">Rechazado</option>
          <option value="desactivado">Desactivado</option>
        </select>
        <select value={filtro.vence ?? ""} onChange={(e) => cambiar({ vence: e.target.value as FiltroLista["vence"] })} style={filtroSelect} aria-label="Fecha de vencimiento">
          <option value="">Fecha de vencimiento</option>
          <option value="vencidos">Vencidos</option>
          <option value="7dias">Vencen en los próximos 7 días</option>
          <option value="sin-fecha">Sin fecha</option>
        </select>
        {hayFiltro && (
          <button type="button" onClick={() => onFiltro({})} style={{ border: "none", background: "transparent", color: "var(--tc-blue-700)", textDecoration: "underline", cursor: "pointer", fontSize: 13.5, fontFamily: "inherit" }}>
            Quitar filtros
          </button>
        )}
      </div>

      {filas.length === 0 ? (
        <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, padding: "14px 12px", fontSize: 14, color: "var(--tc-gray-500)" }}>
          {total === 0 && vista !== "todos"
            ? VACIO_VISTA[vista]
            : total === 0
              ? esAdmin
                ? "Todavía no hay flujos en este proyecto. Crea el primero con «+ Nuevo flujo»."
                : "No tienes flujos todavía: aquí aparecen los que creas, aquellos donde eres responsable de un paso y aquellos donde subiste archivos. Crea uno con «+ Nuevo flujo»."
              : filtro.tarjeta
                ? VACIO_TARJETA[filtro.tarjeta]
                : "Ningún flujo cumple estos filtros."}
        </div>
      ) : (
        <>
          <div className={s.soloTabla} style={{ overflowX: "auto", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4 }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={th}>Código / Hito</th>
                  <th style={th}>Avance de pasos</th>
                  <th style={{ ...th, textAlign: "center" }}>Mis tareas</th>
                  <th style={th}>Vencimiento</th>
                  <th style={th}>Estado</th>
                  <th style={{ ...th, width: 40 }} />
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr
                    key={f.flujo.id}
                    onClick={() => onSeleccionar(f.flujo.id)}
                    // Phase 7: the row opens with Enter or Space too.
                    tabIndex={0}
                    aria-selected={seleccionado === f.flujo.id}
                    aria-label={`Abrir ${[codigoFlujo(f.flujo.codigo), f.flujo.hito].filter(Boolean).join(" ")}`}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && e.target === e.currentTarget && (e.preventDefault(), onSeleccionar(f.flujo.id))}
                    className={[s.filaFlujo, seleccionado === f.flujo.id && s.filaActiva].filter(Boolean).join(" ")}>
                    <td style={{ ...td, minWidth: 220 }}>
                      <Titulo f={f} />
                    </td>
                    <td style={td}>
                      <Avance f={f} />
                    </td>
                    <td style={{ ...td, textAlign: "center" }}>
                      <MisTareas n={f.porRevisar} />
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      <Vence f={f} hoy={hoy} />
                    </td>
                    <td style={td}>
                      <EtiquetaEstado estado={f.estado} ayuda={ayudaEstado(f)} desactivado={!f.flujo.activo} />
                    </td>
                    <td style={{ ...td, textAlign: "right" }}>
                      <MenuPuntos opciones={menu(f)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.soloTarjetas}>
            {filas.map((f) => (
              <div
                key={f.flujo.id}
                role="button"
                tabIndex={0}
                onClick={() => onSeleccionar(f.flujo.id)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSeleccionar(f.flujo.id))}
                className={[s.tarjetaFlujo, seleccionado === f.flujo.id && s.tarjetaFlujoActiva].filter(Boolean).join(" ")}
              >
                <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Titulo f={f} />
                  </div>
                  <MisTareas n={f.porRevisar} sinRaya />
                  <MenuPuntos opciones={menu(f)} />
                </div>
                <Avance f={f} soloActivo />
                <div className={s.tarjetaFila}>
                  <EtiquetaEstado estado={f.estado} ayuda={ayudaEstado(f)} desactivado={!f.flujo.activo} />
                  <span style={{ marginLeft: "auto", fontSize: 12.5, color: "var(--tc-gray-500)" }}>
                    <Vence f={f} hoy={hoy} prefijo="Vence " />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {filas.length > 0 && (
        <p style={{ fontSize: 12.5, color: "var(--tc-gray-500)", margin: "6px 0 0" }}>
          {filas.length === total ? `${total} ${total === 1 ? "flujo" : "flujos"}` : `${filas.length} de ${total} flujos`}
          {!esAdmin && " · Ves los flujos donde participas (los creaste, eres responsable de un paso o subiste archivos); los administradores del proyecto ven todos."}
        </p>
      )}
    </div>
  );
}
