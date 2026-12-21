"use client";

import type { ReactNode } from "react";
import { etiqueta4D, VELOCIDADES_4D, type Velocidad4D } from "../../lib/presupuesto/reproductor4d";
import m from "./modus.module.css";
import type { Reproductor4D } from "./useReproductor4D";

/**
 * The 4D player's controls, the same in the assistant's step 3 and in
 * Programación: Play/Pausa, back to day 1, the day slider, «Día 3 de 7 ·
 * 15-10-2026» and the speed. `aviso`: a quiet note under the bar (no model
 * elements linked yet); `extra`: more controls at the end; `onSalir`: ✕.
 */
export default function BarraReproductor4D({ rep, aviso, extra, onSalir }: { rep: Reproductor4D; aviso?: ReactNode; extra?: ReactNode; onSalir?: () => void }) {
  const { rango } = rep;
  if (!rango) return <div className={m.rp4dAviso}>Simulación 4D: las actividades todavía no tienen fechas.</div>;
  const n = rango.habiles.length;
  return (
    <div className={m.rp4d}>
      <div className={m.rp4dFila} role="group" aria-label="Simulación 4D">
        <button type="button" className={m.rp4dPlay} onClick={rep.alternar} aria-pressed={rep.reproduciendo} title={rep.reproduciendo ? "Pausar la simulación 4D" : "Reproducir la simulación 4D día por día"}>
          {rep.reproduciendo ? "⏸ Pausa" : "▶ Play"}
        </button>
        <button type="button" className={m.rp4dBoton} onClick={rep.reiniciar} aria-label="Volver al día 1" title="Volver al día 1 del cronograma">
          ⏮
        </button>
        <input
          type="range"
          className={m.rp4dBarra}
          aria-label="Día de la simulación 4D"
          aria-valuetext={etiqueta4D(rango, rep.indice)}
          min={0}
          max={Math.max(0, n - 1)}
          step={1}
          value={rep.indice}
          onChange={(e) => rep.irA(Number(e.target.value))}
        />
        <span className={`${m.rp4dDia} ${m.num}`} aria-live="off">
          {etiqueta4D(rango, rep.indice)}
        </span>
        <select className={m.rp4dVelocidad} value={rep.velocidad} onChange={(e) => rep.setVelocidad(Number(e.target.value) as Velocidad4D)} aria-label="Velocidad de la simulación" title="Velocidad de la simulación">
          {VELOCIDADES_4D.map((v) => (
            <option key={v} value={v}>
              {v}x
            </option>
          ))}
        </select>
        {extra}
        {onSalir && (
          <button type="button" className={m.rp4dBoton} onClick={onSalir} aria-label="Salir de la simulación 4D" title="Salir de la simulación 4D">
            ✕
          </button>
        )}
      </div>
      {aviso && <div className={m.rp4dAviso}>{aviso}</div>}
    </div>
  );
}
