"use client";

import { ButtonHTMLAttributes, ReactNode, useEffect, useRef } from "react";
import s from "./publicar.module.css";

/** The small drawings of the mock-ups (stroke icons, 24 × 24). */
const TRAZOS = {
  aviso: "M12 3 2.5 20h19L12 3Zm0 6.5v5M12 17.2v.3",
  error: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5v5.5M12 16.2v.3",
  listo: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-4 9.3 2.8 2.8L16.2 9.5",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v5.5M12 7.6v.3",
  visto: "m5 12.5 4.5 4.5L19 7.5",
  cerrar: "M6 6l12 12M18 6 6 18",
  abajo: "m6 9.5 6 6 6-6",
  derecha: "m9.5 6 6 6-6 6",
  buscar: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm5 11.5L20.5 20.5",
  carpeta: "M3 6.5h6.5l2 2.5H21v10H3v-12.5Z",
  archivo: "M6 3h8l4 4.5V21H6V3Zm8 0v5h4",
  calendario: "M4 5.5h16V20H4V5.5Zm0 5h16M8 3v4M16 3v4",
  bajar: "M12 4v11m-4.5-4.5L12 15l4.5-4.5M4.5 19.5h15",
  reloj: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5V12l3.2 2",
  mas: "M12 5v14M5 12h14",
  enviar: "M4 4.5 20.5 12 4 19.5 7 12 4 4.5Zm3 7.5h6",
  paquete: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm-8 4 8 4 8-4M12 11v10",
  publicar: "M4 6.5h7v5H4v-5Zm9 6h7v5h-7v-5Zm.5-4.500H18V11M10.5 16H6v-3",
  historia: "M4.5 12a7.5 7.5 0 1 0 2.3-5.400M4 4.500V8.500h4M12 8v4.300l3 1.8",
  ajustes: "M12 8.800a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.400ZM12 3v2.500M12 18.500V21M3 12h2.500M18.5 12H21M5.6 5.600l1.8 1.800M16.6 16.600l1.8 1.800M18.4 5.600l-1.8 1.800M7.4 16.600l-1.8 1.8",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre, tamano = 18, color, grosor = 1.8 }: { nombre: NombreIcono; tamano?: number; color?: string; grosor?: number }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" fill="none" stroke={color ?? "currentColor"} strokeWidth={grosor} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: "none" }}>
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}

type Tipo = "primario" | "secundario" | "contorno" | "verde";

export function Boton({ tipo = "secundario", pequeno, className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: Tipo; pequeno?: boolean }) {
  return <button type="button" {...resto} className={[s.boton, s[tipo], pequeno ? s.pequeno : "", className ?? ""].filter(Boolean).join(" ")} />;
}

export type Tono = "verde" | "ambar" | "azul" | "gris" | "rojo";

export function Pastilla({ tono, icono, children, title }: { tono: Tono; icono?: NombreIcono; children: ReactNode; title?: string }) {
  return (
    <span className={`${s.pastilla} ${s[`t-${tono}`]}`} title={title}>
      {icono && <Icono nombre={icono} tamano={13} grosor={2.4} />}
      {children}
    </span>
  );
}

/** A floating box: Escape and the ✕ close it, and the focus stays inside and goes back when it closes. */
export function Caja({ titulo, detalle, ancho, onCerrar, children, pie }: { titulo: string; detalle?: ReactNode; ancho?: number; onCerrar: () => void; children: ReactNode; pie?: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null;
    caja.current?.focus();
    function tecla(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        cerrar.current();
      } else if (e.key === "Tab" && caja.current) {
        const enfocables = [...caja.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href]")];
        if (!enfocables.length) return;
        const [primero, ultimo] = [enfocables[0], enfocables[enfocables.length - 1]];
        if (e.shiftKey && (document.activeElement === primero || document.activeElement === caja.current)) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primero.focus();
        }
      }
    }
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("keydown", tecla);
      antes?.focus?.();
    };
  }, []);
  return (
    <div className={s.velo} onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div ref={caja} className={s.caja} style={ancho ? { width: `min(${ancho}px, 100%)` } : undefined} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1}>
        <div className={s["caja-titulo"]}>
          <button type="button" className={s.cerrar} onClick={onCerrar} aria-label="Cerrar">
            <Icono nombre="cerrar" tamano={20} />
          </button>
          <div style={{ minWidth: 0 }}>
            <h2>{titulo}</h2>
            {detalle && <p>{detalle}</p>}
          </div>
        </div>
        <div className={s["caja-cuerpo"]}>{children}</div>
        {pie && <div className={s["caja-pie"]}>{pie}</div>}
      </div>
    </div>
  );
}

export function Nota({ tipo = "info", children }: { tipo?: "info" | "aviso" | "error"; children: ReactNode }) {
  return (
    <div className={`${s.nota} ${tipo === "aviso" ? s["nota-aviso"] : tipo === "error" ? s["nota-error"] : ""}`} role={tipo === "info" ? undefined : "alert"}>
      <Icono nombre={tipo === "info" ? "info" : tipo === "aviso" ? "aviso" : "error"} color={tipo === "info" ? "var(--azul)" : undefined} />
      <div>{children}</div>
    </div>
  );
}
