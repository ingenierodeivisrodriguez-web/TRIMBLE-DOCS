import type { CSSProperties } from "react";
import type { Unidad } from "../../lib/loin/types";
import { C } from "../presupuesto/ui";
import { Icono } from "./iconos";

/** The structural units as pills: the one chosen filters the tree's counts and the cards. */
export default function BarraUnidades({
  unidades,
  elegida,
  puede,
  onElegir,
  onEditar,
}: {
  unidades: Unidad[];
  elegida: string | null;
  puede: boolean;
  onElegir: (id: string | null) => void;
  onEditar: (u: Unidad | "nueva") => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 7, padding: "9px 12px", borderBottom: `1px solid ${C.grid}` }} role="group" aria-label="Unidad estructural">
      <span style={{ fontSize: 13, color: "var(--tc-gray-500)", marginRight: 3 }}>Unidad estructural</span>
      <button type="button" style={pill(elegida === null)} onClick={() => onElegir(null)} aria-pressed={elegida === null}>
        Todas las unidades
      </button>
      {unidades.map((u) => {
        const activa = u.id === elegida;
        return (
          <span key={u.id} style={{ ...pill(activa), padding: 0, gap: 0, opacity: u.activo ? 1 : 0.6 }}>
            <button type="button" style={{ ...dentro, padding: activa && puede ? "0 4px 0 13px" : "0 13px" }} onClick={() => onElegir(u.id)} aria-pressed={activa} title={`${u.codigo} · ${u.nombre}`}>
              {u.nombre}
              {!u.activo && " (inactiva)"}
            </button>
            {activa && puede && (
              <button type="button" style={{ ...dentro, padding: "0 11px 0 4px" }} onClick={() => onEditar(u)} aria-label={`Editar ${u.nombre}`} title="Editar la unidad">
                <Icono nombre="lapiz" size={13} />
              </button>
            )}
          </span>
        );
      })}
      {puede && (
        <button type="button" style={{ ...pill(false), border: "1px dashed #9db3de", color: C.header, fontWeight: 600 }} onClick={() => onEditar("nueva")} title="Una torre, bloque o sector del proyecto">
          + Unidad
        </button>
      )}
    </div>
  );
}

function pill(activa: boolean): CSSProperties {
  return {
    display: "inline-flex",
    alignItems: "center",
    height: 30,
    padding: "0 13px",
    border: `1px solid ${activa ? C.header : "var(--tc-gray-300)"}`,
    borderRadius: 15,
    background: activa ? C.header : "#fff",
    color: activa ? "#fff" : "var(--tc-gray-700)",
    fontSize: 13.5,
    fontWeight: activa ? 600 : 400,
    fontFamily: "inherit",
    whiteSpace: "nowrap",
    cursor: "pointer",
  };
}
const dentro: CSSProperties = { display: "inline-flex", alignItems: "center", height: "100%", border: "none", background: "transparent", color: "inherit", font: "inherit", cursor: "pointer" };
