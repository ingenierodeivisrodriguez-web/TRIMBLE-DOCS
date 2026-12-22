"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { avanzar, desplazamientoDias, indiceDe, type Rango4D, type Velocidad4D } from "../../lib/presupuesto/reproductor4d";
import { modoAutomatico, type Modo4D } from "../../lib/presupuesto/secuencia4d";

export interface Reproductor4D {
  rango: Rango4D | null;
  /** Working day on screen (changes once per day: the model repaints from it). */
  indice: number;
  /** That day, YYYY-MM-DD ("" without a range). */
  fecha: string;
  reproduciendo: boolean;
  velocidad: Velocidad4D;
  setVelocidad: (v: Velocidad4D) => void;
  /** Play / pause (Play on the last day starts over). */
  alternar: () => void;
  /** Back to day 1, paused. */
  reiniciar: () => void;
  /** Jump to a working day (slider), paused. */
  irA: (indice: number) => void;
  /** Jump to a date (a click on the Gantt), paused: a non-working day shows the working day before. */
  irAFecha: (fecha: string) => void;
  /** Subscribes to the smooth position (every frame while playing); returns the unsubscribe. */
  escuchar: (fn: (posicion: number) => void) => () => void;
  posicion: () => number;
}

/**
 * The shared 4D clock (the assistant's step 3 and Programación). React state
 * only changes once per working day; the gliding time line reads the smooth
 * position through `useDesplazamiento4D`, so only the line redraws each frame.
 */
export function useReproductor4D(rango: Rango4D | null): Reproductor4D {
  const [indice, setIndice] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [velocidad, setVelocidad] = useState<Velocidad4D>(1);
  const pos = useRef(0);
  const oyentes = useRef(new Set<(p: number) => void>());
  const marco = useRef<number | null>(null);
  const rangoRef = useRef(rango);
  rangoRef.current = rango;
  const velRef = useRef(velocidad);
  velRef.current = velocidad;

  // Only a new day re-renders the screen that owns the player (a big window): every frame
  // would block it. The frames reach only the time line, through `escuchar`.
  const dia = useRef(0);
  const mover = useCallback((p: number) => {
    pos.current = p;
    if (Math.floor(p) !== dia.current) {
      dia.current = Math.floor(p);
      setIndice(dia.current);
    }
    for (const fn of oyentes.current) fn(p);
  }, []);

  const parar = useCallback(() => {
    if (marco.current !== null) cancelAnimationFrame(marco.current);
    marco.current = null;
    setReproduciendo(false);
  }, []);

  // A new range (other activities, other dates): keep the day when it still fits. Between
  // steps and dates («Por secuencia» / «Por fechas») a day is not a step: back to the start.
  const modo = rango ? (rango.pasos ? "pasos" : "dias") : "";
  const modoAntes = useRef(modo);
  const clave = rango ? `${modo}|${rango.inicio}|${rango.fin}|${rango.habiles.length}` : "";
  useEffect(() => {
    const cambio = modoAntes.current !== modo;
    modoAntes.current = modo;
    if (!rango || cambio) {
      parar();
      mover(0);
      return;
    }
    const ultimo = rango.habiles.length - 1;
    if (pos.current > ultimo) mover(ultimo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);
  useEffect(() => parar, [parar]);

  const alternar = useCallback(() => {
    const r = rangoRef.current;
    if (!r) return;
    if (marco.current !== null) return parar();
    if (pos.current >= r.habiles.length - 1) mover(0);
    setReproduciendo(true);
    let antes = performance.now();
    const paso = (ahora: number) => {
      const rr = rangoRef.current;
      if (!rr) return parar();
      // Up to 250 ms per frame: a busy 3D viewer makes frames slow and the clock keeps time; a longer gap (a hidden tab) doesn't jump ahead.
      const { posicion, terminado } = avanzar(rr, pos.current, Math.min(Math.max(0, ahora - antes), 250), velRef.current);
      antes = ahora;
      mover(posicion);
      if (terminado) return parar();
      marco.current = requestAnimationFrame(paso);
    };
    marco.current = requestAnimationFrame(paso);
  }, [mover, parar]);

  const irA = useCallback(
    (i: number) => {
      const r = rangoRef.current;
      if (!r) return;
      parar();
      mover(Math.min(r.habiles.length - 1, Math.max(0, Math.round(i))));
    },
    [mover, parar]
  );
  const irAFecha = useCallback((f: string) => rangoRef.current && irA(indiceDe(rangoRef.current, f)), [irA]);
  const reiniciar = useCallback(() => irA(0), [irA]);
  const escuchar = useCallback((fn: (p: number) => void) => {
    oyentes.current.add(fn);
    return () => void oyentes.current.delete(fn);
  }, []);
  const posicion = useCallback(() => pos.current, []);

  const i = rango ? Math.min(indice, rango.habiles.length - 1) : 0;
  return useMemo(
    () => ({ rango, indice: i, fecha: rango ? rango.habiles[i] : "", reproduciendo, velocidad, setVelocidad, alternar, reiniciar, irA, irAFecha, escuchar, posicion }),
    [rango, i, reproduciendo, velocidad, alternar, reiniciar, irA, irAFecha, escuchar, posicion]
  );
}

/**
 * How the 4D player walks: by sequence while some activity's duration is
 * provisional, by dates once none is; when the person picks one, it stays
 * while this screen is open.
 */
export function useModo4D(provisionales: number): { modo: Modo4D; elegir: (m: Modo4D) => void } {
  const [elegido, setElegido] = useState<Modo4D | null>(null);
  return { modo: elegido ?? modoAutomatico(provisionales), elegir: setElegido };
}

/** What a Gantt needs of the player to draw its time line (stable while the schedule doesn't change). */
export type Linea4D = Pick<Reproductor4D, "rango" | "escuchar" | "posicion" | "irAFecha">;

/** The time line's place, in calendar days from the range's start (null without a range); redraws its own component every frame. */
export function useDesplazamiento4D(rep: Linea4D): number | null {
  const { rango, escuchar, posicion } = rep;
  const [d, setD] = useState(() => (rango ? desplazamientoDias(rango, posicion()) : null));
  useEffect(() => {
    if (!rango) return setD(null);
    setD(desplazamientoDias(rango, posicion()));
    return escuchar((p) => setD(desplazamientoDias(rango, p)));
  }, [rango, escuchar, posicion]);
  return d;
}
