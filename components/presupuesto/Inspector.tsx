"use client";

import { ReactNode } from "react";
import m from "./modus.module.css";

export type PestanaInspector = "apu" | "bim" | "ia" | "historial";

/**
 * The side panel of the budget (redesign, phase 2): what belongs to the chosen
 * partida in four tabs, next to the table so the table stays in view.
 */
export default function Inspector({
  titulo = "Auditoría 3D y Asistente IA",
  subtitulo,
  pestana,
  onPestana,
  elementos,
  onClose,
  children,
  sinPestanas,
}: {
  /** The panel's heading (next to the memoria de cantidades it is the inspection of its elements). */
  titulo?: string;
  subtitulo: string;
  pestana: PestanaInspector;
  onPestana: (p: PestanaInspector) => void;
  /** Model elements linked to the partida (shown in the tab's name). */
  elementos: number;
  onClose: () => void;
  children: ReactNode;
  /** Nothing to show per tab (no partida chosen). */
  sinPestanas?: boolean;
}) {
  const pestanas: { id: PestanaInspector; texto: string }[] = [
    { id: "apu", texto: "APU e Insumos" },
    { id: "bim", texto: `Modelo BIM (${elementos})` },
    { id: "ia", texto: "Especificación IA" },
    { id: "historial", texto: "Historial" },
  ];
  return (
    <aside className={m.inspector} aria-label="Panel de la partida">
      <div className={m.inspCab}>
        <div style={{ minWidth: 0 }}>
          <h3>{titulo}</h3>
          <p className={m.texto} title={subtitulo}>
            {subtitulo}
          </p>
        </div>
        <button type="button" className={m.cerrar} onClick={onClose} aria-label="Cerrar el panel" title="Cerrar el panel (la tabla usa todo el ancho)">
          ×
        </button>
      </div>
      {!sinPestanas && (
        <div className={m.subtabs} role="tablist" aria-label="Información de la partida">
          {pestanas.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={pestana === p.id}
              className={pestana === p.id ? m.subtabActiva : m.subtab}
              onClick={() => onPestana(p.id)}
            >
              {p.texto}
            </button>
          ))}
        </div>
      )}
      <div className={m.inspCuerpo} role={sinPestanas ? undefined : "tabpanel"}>
        {children}
      </div>
    </aside>
  );
}
