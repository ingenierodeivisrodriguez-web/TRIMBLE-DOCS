"use client";

import { ReactNode, useEffect, useId, useRef, useState } from "react";
import m from "./modus.module.css";

export interface OpcionMenu {
  texto: string;
  detalle?: string;
  onClick: () => void;
  disabled?: boolean;
  /** Draws a line above this option. */
  separar?: boolean;
}

/** A button that opens a short list of options; Escape or a click outside closes it. */
export default function MenuDesplegable({
  etiqueta,
  opciones,
  className,
  alinear = "der",
  title,
}: {
  etiqueta: ReactNode;
  opciones: OpcionMenu[];
  className?: string;
  alinear?: "der" | "izq";
  title?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    function fuera(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false);
    }
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") setAbierto(false);
    }
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", tecla);
    // Focus the first option so the keyboard can go on from there.
    ref.current?.querySelector<HTMLButtonElement>("[role=menuitem]:not(:disabled)")?.focus();
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", tecla);
    };
  }, [abierto]);

  function flechas(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:not(:disabled)") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length];
    next?.focus();
  }

  return (
    <div className={m.menu} ref={ref}>
      <button
        type="button"
        className={className ?? m.btn}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={id}
        title={title}
        onClick={() => setAbierto((a) => !a)}
      >
        {etiqueta} <span aria-hidden>▾</span>
      </button>
      {abierto && (
        <div id={id} role="menu" className={alinear === "izq" ? m.menuIzq : m.menuLista} onKeyDown={flechas}>
          {opciones.map((o, i) => (
            <div key={i}>
              {o.separar && <div className={m.menuSep} role="separator" />}
              <button
                type="button"
                role="menuitem"
                className={m.menuItem}
                disabled={o.disabled}
                onClick={() => {
                  setAbierto(false);
                  o.onClick();
                }}
              >
                {o.texto}
                {o.detalle && <small>{o.detalle}</small>}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
