"use client";

/**
 * The shared pieces of Flujos documentales (design phase 1, 04-12-2026):
 * buttons, state chips, step circles, floating box, side panel and the
 * loading / empty / error view. Pure interface: none of them talks to Trimble
 * or the server.
 */
import { ButtonHTMLAttributes, KeyboardEvent as TeclaReact, ReactNode, useEffect, useId, useRef } from "react";
import type { EstadoPaso, Tono } from "../../../lib/flujo-aprobacion/tonos";
import s from "./ui.module.css";

const unir = (...clases: (string | false | null | undefined)[]) => clases.filter(Boolean).join(" ");

/** Put on the extension's root element: it carries the colors, sizes and spacing. */
export const raiz = s.raiz;

export type VarianteBoton = "primario" | "secundario" | "aprobar" | "peligro" | "enlace";

/** The class of a button, for a plain <button> that keeps its own markup. */
export const claseBoton = (variante: VarianteBoton, pequeno?: boolean) => unir(s.boton, s[variante], pequeno && s.pequeno);

export function Boton({
  variante = "secundario",
  pequeno,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: VarianteBoton; pequeno?: boolean }) {
  return <button type={type} className={unir(s.boton, s[variante], pequeno && s.pequeno, className)} {...props} />;
}

/** A state as a colored chip (the color comes from lib/flujo-aprobacion/tonos). */
export function Chip({ tono, children, title, className }: { tono: Tono; children: ReactNode; title?: string; className?: string }) {
  return (
    <span className={unir(s.chip, s[tono], className)} title={title} style={title ? { cursor: "help" } : undefined}>
      {children}
    </span>
  );
}

/** A small gray mark next to a chip, like «Desactivado». */
export function Marca({ children }: { children: ReactNode }) {
  return <span className={s.marca}>{children}</span>;
}

const CLASE_PASO: Record<EstadoPaso, string> = { completado: s.completado, activo: s.activo, pendiente: "", rechazado: s.pasoRechazado };
const SIGNO: Partial<Record<EstadoPaso, string>> = { completado: "✓", rechazado: "✕" };

/**
 * The flow's steps as circles joined by lines: done (green ✓), current (blue),
 * rejected (red ✕) or pending (gray). `soloActivo` shows the name of the
 * current step only, for narrow places.
 */
export function Pasos({ pasos, soloActivo }: { pasos: { nombre: string; estado: EstadoPaso; ayuda?: string }[]; soloActivo?: boolean }) {
  return (
    <ol className={s.pasos} aria-label="Avance de pasos">
      {pasos.map((p, i) => {
        const conNombre = !soloActivo || p.estado === "activo" || p.estado === "rechazado";
        return (
          <li key={i} style={{ display: "contents" }}>
            {i > 0 && <span className={unir(s.linea, p.estado !== "pendiente" && pasos[i - 1].estado === "completado" && s.lineaHecha)} aria-hidden="true" />}
            <span className={unir(s.paso, CLASE_PASO[p.estado])} title={p.ayuda ?? (conNombre ? undefined : p.nombre)}>
              <span className={s.punto} aria-hidden="true">
                {SIGNO[p.estado] ?? i + 1}
              </span>
              {conNombre ? p.nombre : <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{p.nombre}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const ENFOCABLES = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keeps Tab inside the box and gives Escape to close it (only the top box
 * answers). The focus moves in once, when the box opens: `onCerrar` is read
 * through a ref, so a parent re-rendering (typing in a field) doesn't move it.
 */
function useCaja(onCerrar: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onCerrar);
  useEffect(() => {
    cerrar.current = onCerrar;
  });
  useEffect(() => {
    const caja = ref.current;
    const antes = document.activeElement as HTMLElement | null;
    // The field marked `data-enfocar` (e.g. the form's title), else the first control.
    (caja?.querySelector<HTMLElement>("[data-enfocar]") ?? caja?.querySelector<HTMLElement>(ENFOCABLES))?.focus();
    function tecla(e: KeyboardEvent) {
      if (!caja) return;
      const cajas = document.querySelectorAll("[data-caja-flotante]");
      if (cajas[cajas.length - 1] !== caja) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        cerrar.current();
      } else if (e.key === "Tab") {
        const lista = [...caja.querySelectorAll<HTMLElement>(ENFOCABLES)];
        if (!lista.length) return;
        const primero = lista[0];
        const ultimo = lista[lista.length - 1];
        if (e.shiftKey && document.activeElement === primero) {
          e.preventDefault();
          ultimo.focus();
        } else if (!e.shiftKey && document.activeElement === ultimo) {
          e.preventDefault();
          primero.focus();
        }
      }
    }
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("keydown", tecla);
      antes?.focus?.();
    };
  }, []);
  return ref;
}

/** A floating box over the screen: title, close ✕, body and an optional footer with its buttons. */
export function Modal({
  titulo,
  onCerrar,
  pie,
  ancho = 560,
  alto,
  children,
}: {
  titulo: ReactNode;
  onCerrar: () => void;
  pie?: ReactNode;
  ancho?: number;
  alto?: number;
  children: ReactNode;
}) {
  const ref = useCaja(onCerrar);
  const idTitulo = useId();
  return (
    <div className={s.fondo} role="presentation">
      <div ref={ref} data-caja-flotante="" role="dialog" aria-modal="true" aria-labelledby={idTitulo} className={s.modal} style={{ width: ancho, height: alto }}>
        <header className={s.cabecera}>
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" className={s.cerrar} onClick={onCerrar} aria-label="Cerrar" title="Cerrar">
            ✕
          </button>
        </header>
        <div className={s.cuerpo}>{children}</div>
        {pie && <footer className={s.pie}>{pie}</footer>}
      </div>
    </div>
  );
}

/** The side panel's frame (border and shadow on its left); its content decides the rest. */
export function PanelLateral({ children, ancho, className }: { children: ReactNode; ancho?: number | string; className?: string }) {
  return (
    <section className={unir(s.panel, className)} style={{ width: ancho }}>
      {children}
    </section>
  );
}

/**
 * The same look for "loading", "nothing here" and "something failed"
 * everywhere: gray bars while loading, a line (and a suggested action) when
 * empty, the error with «Reintentar».
 */
export function VistaEstado({
  estado,
  texto,
  accion,
  onReintentar,
  filas = 3,
}: {
  estado: "cargando" | "vacio" | "error";
  texto?: ReactNode;
  accion?: ReactNode;
  onReintentar?: () => void;
  filas?: number;
}) {
  if (estado === "cargando") {
    return (
      <div className={s.esqueleto} role="status" aria-label="Cargando">
        {Array.from({ length: filas }, (_, i) => (
          <div key={i} className={s.barra} style={{ width: `${90 - i * 12}%` }} />
        ))}
      </div>
    );
  }
  return (
    <div className={unir(s.estado, estado === "error" && s.estadoError)} role={estado === "error" ? "alert" : undefined}>
      <div>{texto ?? (estado === "error" ? "No se pudo cargar." : "No hay nada aquí todavía.")}</div>
      {estado === "error" && onReintentar && (
        <Boton variante="secundario" pequeno onClick={onReintentar}>
          Reintentar
        </Boton>
      )}
      {estado === "vacio" && accion}
    </div>
  );
}

/**
 * Tabs like Trimble's: the open one underlined in blue, each with its count
 * (`fuerte`: the count in blue, for what waits for the person). On a narrow
 * panel they scroll sideways instead of breaking the width.
 */
export function Pestanas<T extends string>({
  pestanas,
  activa,
  onCambiar,
  etiqueta,
}: {
  pestanas: { clave: T; texto: string; cuenta?: number; fuerte?: boolean; ayuda?: string }[];
  activa: T;
  onCambiar: (clave: T) => void;
  etiqueta: string;
}) {
  // Phase 7: like any tab list, ← → (and Inicio / Fin) move between tabs; Tab enters only the open one.
  function tecla(e: TeclaReact<HTMLDivElement>) {
    const i = pestanas.findIndex((p) => p.clave === activa);
    const j = e.key === "ArrowRight" ? (i + 1) % pestanas.length : e.key === "ArrowLeft" ? (i - 1 + pestanas.length) % pestanas.length : e.key === "Home" ? 0 : e.key === "End" ? pestanas.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    onCambiar(pestanas[j].clave);
    (e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]")[j] as HTMLButtonElement | undefined)?.focus();
  }
  return (
    <div className={s.pestanas} role="tablist" aria-label={etiqueta} onKeyDown={tecla}>
      {pestanas.map((p) => (
        <button key={p.clave} type="button" role="tab" aria-selected={p.clave === activa} tabIndex={p.clave === activa ? 0 : -1} className={unir(s.pestana, p.clave === activa && s.pestanaActiva)} title={p.ayuda} onClick={() => onCambiar(p.clave)}>
          {p.texto}
          {p.cuenta !== undefined && <span className={unir(s.contador, p.fuerte && p.cuenta > 0 && s.contadorFuerte)}>{p.cuenta}</span>}
        </button>
      ))}
    </div>
  );
}
