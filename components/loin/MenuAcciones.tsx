"use client";

import { CSSProperties, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { C } from "../presupuesto/ui";
import { botonIcono } from "./estilos";
import { Icono, NombreIcono } from "./iconos";

export interface AccionMenu {
  icono: NombreIcono;
  texto: string;
  /** What it implies, under the text. */
  detalle?: string;
  onClick: () => void;
}

const ANCHO = 290;

/** A button ("…" unless it has children) with its menu of actions, drawn over everything so a table's scroll doesn't cut it. */
export default function MenuAcciones({ nombre, acciones, disabled, style, children }: { nombre: string; acciones: AccionMenu[]; disabled?: boolean; style?: CSSProperties; children?: ReactNode }) {
  const [lugar, setLugar] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const abierto = lugar !== null;

  useEffect(() => {
    if (!abierto) return;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const cerrar = () => setLugar(null);
    const fuera = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !boton.current?.contains(t)) cerrar();
    };
    const mover = (e: Event) => !menu.current?.contains(e.target as Node) && cerrar();
    document.addEventListener("mousedown", fuera);
    window.addEventListener("resize", cerrar);
    window.addEventListener("scroll", mover, true);
    return () => {
      document.removeEventListener("mousedown", fuera);
      window.removeEventListener("resize", cerrar);
      window.removeEventListener("scroll", mover, true);
    };
  }, [abierto]);

  function abrir() {
    if (abierto) return setLugar(null);
    const r = boton.current!.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.right - ANCHO, window.innerWidth - ANCHO - 8));
    // Upwards when there is little room below.
    setLugar(window.innerHeight - r.bottom < 220 && r.top > 220 ? { left, bottom: window.innerHeight - r.top + 4 } : { left, top: r.bottom + 4 });
  }

  function tecla(e: KeyboardEvent) {
    if (e.key === "Escape" || e.key === "Tab") {
      e.stopPropagation();
      if (e.key === "Escape") e.preventDefault();
      setLugar(null);
      boton.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...menu.current!.querySelectorAll("button")];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return (
    <>
      <button
        ref={boton}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          abrir();
        }}
        disabled={disabled || acciones.length === 0}
        style={style ?? { ...botonIcono, background: abierto ? "#dfe7f7" : "transparent", color: abierto ? C.header : botonIcono.color }}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-label={nombre}
        title={children ? undefined : nombre}
      >
        {children ?? <Icono nombre="puntos" />}
      </button>
      {lugar &&
        createPortal(
          <div ref={menu} role="menu" aria-label={nombre} onKeyDown={tecla} onClick={(e) => e.stopPropagation()} style={{ ...caja, ...lugar }}>
            {acciones.map((a) => (
              <button
                key={a.texto}
                type="button"
                role="menuitem"
                style={item}
                onClick={() => {
                  setLugar(null);
                  a.onClick();
                }}
                onMouseEnter={(e) => e.currentTarget.focus()}
                onFocus={(e) => (e.currentTarget.style.background = "#eef2f9")}
                onBlur={(e) => (e.currentTarget.style.background = "transparent")}
              >
                <Icono nombre={a.icono} style={{ marginTop: 2, color: "var(--tc-gray-500)" }} />
                <span>
                  {a.texto}
                  {a.detalle && <span style={{ display: "block", fontSize: 12, color: "var(--tc-gray-500)", marginTop: 1 }}>{a.detalle}</span>}
                </span>
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}

const caja: CSSProperties = {
  position: "fixed",
  zIndex: 45,
  width: ANCHO,
  maxHeight: "60vh",
  overflow: "auto",
  background: "#fff",
  border: `1px solid ${C.border}`,
  borderRadius: 6,
  boxShadow: "0 8px 22px rgba(16,24,40,0.18)",
  padding: 5,
};
const item: CSSProperties = {
  display: "flex",
  gap: 10,
  width: "100%",
  padding: "8px 9px",
  border: "none",
  borderRadius: 4,
  background: "transparent",
  color: "var(--tc-gray-700)",
  fontSize: 13.5,
  fontFamily: "inherit",
  textAlign: "left",
  cursor: "pointer",
  outline: "none",
};
