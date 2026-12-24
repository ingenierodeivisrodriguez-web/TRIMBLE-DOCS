"use client";

import { CSSProperties } from "react";
import { ColorAuditoria, LEYENDA } from "../../lib/loin/vistaAuditoria";
import { botonIcono } from "./estilos";
import { Icono } from "./iconos";

const n = (x: number) => x.toLocaleString("es");

/** The floating legend over the 3D model: how many objects has each color, a click selects them; it closes to a small button. */
export default function LeyendaAuditoria({
  cantidades,
  abierta,
  onAbrir,
  mostrar,
  onMostrar,
  onElegir,
}: {
  cantidades: Record<ColorAuditoria, number>;
  abierta: boolean;
  onAbrir: (abierta: boolean) => void;
  /** Whether the objects nothing is asked of are shown. */
  mostrar: boolean;
  onMostrar: (mostrar: boolean) => void;
  onElegir: (color: ColorAuditoria) => void;
}) {
  if (!abierta) {
    return (
      <button type="button" style={cerrada} onClick={() => onAbrir(true)}>
        <span style={{ display: "inline-flex", gap: 2 }} aria-hidden>
          {LEYENDA.slice(0, 3).map((l) => (
            <span key={l.id} style={{ width: 8, height: 14, borderRadius: 2, background: l.color }} />
          ))}
        </span>
        Leyenda
      </button>
    );
  }
  return (
    <section style={caja} aria-label="Leyenda de auditoría">
      <div style={{ display: "flex", alignItems: "center", gap: "4px 10px", flexWrap: "wrap", fontSize: 13, marginBottom: 6 }}>
        <strong style={{ fontWeight: 600, color: "#252d37" }}>Leyenda de auditoría</strong>
        <span style={{ color: "#6b7684", flex: 1, minWidth: 170 }}>Clic en un color: selecciona esos objetos</span>
        <button type="button" role="switch" aria-checked={mostrar} onClick={() => onMostrar(!mostrar)} style={interruptor} title="Los objetos a los que no se les exige información en esta etapa: en gris claro, o escondidos">
          <span style={{ ...riel, background: mostrar ? "#2f55b0" : "#aeb8c4" }} aria-hidden>
            <span style={{ ...perilla, left: mostrar ? 16 : 2 }} />
          </span>
          Mostrar no requeridos
        </button>
        <button type="button" style={{ ...botonIcono, width: 24, height: 24 }} onClick={() => onAbrir(false)} aria-label="Cerrar la leyenda" title="Cerrar la leyenda">
          <Icono nombre="cerrar" />
        </button>
      </div>
      <div style={{ display: "flex", gap: "2px 4px", flexWrap: "wrap", justifyContent: "space-between", margin: "0 -6px" }}>
        {LEYENDA.map((l) => {
          const escondido = l.id === "sin_requisito" && !mostrar;
          return (
            <button key={l.id} type="button" style={{ ...color, opacity: escondido || cantidades[l.id] === 0 ? 0.55 : 1 }} disabled={escondido || cantidades[l.id] === 0} onClick={() => onElegir(l.id)} title={l.ayuda}>
              <span style={{ width: 14, height: 14, borderRadius: 3, background: l.color, flexShrink: 0 }} aria-hidden />
              {l.nombre} <strong style={{ fontWeight: 600, color: "#252d37" }}>{n(cantidades[l.id])}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

const base: CSSProperties = { font: "inherit", fontSize: 13, color: "var(--tc-gray-700)", background: "transparent", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 7, whiteSpace: "nowrap" };
const caja: CSSProperties = { position: "absolute", left: 14, right: 14, bottom: 14, background: "#fff", borderRadius: 6, boxShadow: "0 2px 10px rgba(25,35,50,.22)", padding: "7px 12px 8px", fontVariantNumeric: "tabular-nums" };
const cerrada: CSSProperties = { ...base, position: "absolute", left: 14, bottom: 14, height: 34, padding: "0 13px", background: "#fff", borderRadius: 4, border: "1px solid #d7dee6", boxShadow: "0 2px 8px rgba(25,35,50,.2)" };
const interruptor: CSSProperties = { ...base, padding: 0 };
const riel: CSSProperties = { width: 32, height: 18, borderRadius: 9, position: "relative", display: "inline-block", flexShrink: 0 };
const perilla: CSSProperties = { position: "absolute", top: 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", transition: "left .12s" };
const color: CSSProperties = { ...base, padding: "4px 6px", borderRadius: 4 };
