"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/propiedades/client";
import { todayIso } from "../../lib/propiedades/values";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { programacionVacia } from "../../lib/presupuesto/programacion";
import type { Programacion } from "../../lib/presupuesto/types";
import { message } from "./ui";

/** Sent by the model analysis: the elements of new activities, linked when the schedule is saved. */
export const EVENTO_ELEMENTOS_ACTIVIDAD = "presupuesto:elementos-de-actividades";
/** Sent when draft-only activities are removed (the EDT replaced): their pending links go too. */
export const EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD = "presupuesto:quitar-elementos-de-actividades";
export type ElementosPendientes = Record<string, { ifcGuid: string; modelId: string }[]>;

/**
 * The budget's schedule: loaded the first time it is opened, edited in memory
 * and saved apart from the budget (with its own version).
 */
export function useProgramacion(api: PresupuestoApi, abierta: boolean, usuario: string | null) {
  const [prog, setProgState] = useState<Programacion | null>(null);
  const [meta, setMeta] = useState<{ version: number; updatedAt: string | null; updatedBy: string | null }>({ version: 0, updatedAt: null, updatedBy: null });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState<{ text: string; conflict: boolean } | null>(null);
  /** Nothing saved yet on the server (the screen shows the empty state). */
  const [nueva, setNueva] = useState(false);
  /** The version both started from, to compare when someone else saved meanwhile. */
  const baseRef = useRef<Programacion | null>(null);
  const [conflicto, setConflicto] = useState<{ version: number; updatedAt: string | null; updatedBy: string | null; base: Programacion; suya: Programacion } | null>(null);
  const ref = useRef<Programacion | null>(null);
  ref.current = prog;
  const cargando = useRef(false);
  /** Elements of activities not saved yet (the server only links saved activities). */
  const pendientes = useRef<ElementosPendientes>({});
  /** The same, for the screen: the panel and the 4D count them before saving. */
  const [vinculosPendientes, setVinculosPendientes] = useState<ElementosPendientes>({});
  /** Goes up each time links are written on the server, to read them again. */
  const [vinculosGuardados, setVinculosGuardados] = useState(0);
  const ponerPendientes = useCallback((p: ElementosPendientes) => {
    pendientes.current = p;
    setVinculosPendientes(p);
  }, []);

  useEffect(() => {
    const onPendientes = (e: Event) => {
      const detalle = (e as CustomEvent<ElementosPendientes>).detail;
      if (!detalle) return;
      // Added to what each activity already had (once per IFCGUID); the schedule must be saved to keep them.
      const junto: ElementosPendientes = { ...pendientes.current };
      for (const [actividadId, lista] of Object.entries(detalle)) {
        const ya = new Set((junto[actividadId] ?? []).map((x) => x.ifcGuid));
        junto[actividadId] = [...(junto[actividadId] ?? []), ...lista.filter((x) => !ya.has(x.ifcGuid) && ya.add(x.ifcGuid))];
      }
      ponerPendientes(junto);
      if (ref.current && Object.values(detalle).some((l) => l.length)) setDirty(true);
    };
    const onQuitar = (e: Event) => {
      const ids = (e as CustomEvent<string[]>).detail;
      if (!ids?.some((id) => id in pendientes.current)) return;
      const quedan = { ...pendientes.current };
      for (const id of ids) delete quedan[id];
      ponerPendientes(quedan);
    };
    window.addEventListener(EVENTO_ELEMENTOS_ACTIVIDAD, onPendientes);
    window.addEventListener(EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD, onQuitar);
    return () => {
      window.removeEventListener(EVENTO_ELEMENTOS_ACTIVIDAD, onPendientes);
      window.removeEventListener(EVENTO_QUITAR_ELEMENTOS_ACTIVIDAD, onQuitar);
    };
  }, [ponerPendientes]);

  const cargar = useCallback(async () => {
    cargando.current = true;
    setLoadError("");
    try {
      const r = await api.getProgramacion();
      const p = r.programacion ?? programacionVacia(todayIso());
      ref.current = p;
      baseRef.current = p;
      setNueva(r.programacion === null);
      setConflicto(null);
      setProgState(p);
      setMeta({ version: r.version, updatedAt: r.updatedAt, updatedBy: r.updatedBy });
      setDirty(false);
      setSaveError(null);
    } catch (err) {
      setLoadError(message(err));
    } finally {
      cargando.current = false;
    }
  }, [api]);

  useEffect(() => {
    if (abierta && !ref.current && !cargando.current) cargar();
  }, [abierta, cargar]);

  const setProg = useCallback((change: (p: Programacion) => Programacion) => {
    const actual = ref.current;
    if (!actual) return;
    const next = change(actual);
    if (next === actual) return;
    ref.current = next;
    setProgState(next);
    setDirty(true);
  }, []);

  /** Saves; `encima` saves over the other person's version after a conflict (once it was shown). */
  const save = useCallback(async (encima = false): Promise<boolean> => {
    const actual = ref.current;
    if (!actual) return false;
    setSaving(true);
    setSaveError(null);
    try {
      const r = await api.guardarProgramacion(actual, encima && conflicto ? conflicto.version : meta.version);
      baseRef.current = actual;
      setConflicto(null);
      setNueva(false);
      if (ref.current === actual) setDirty(false);
      setMeta({ version: r.version, updatedAt: new Date().toISOString(), updatedBy: usuario });
      // Now the new activities exist on the server: link their model elements.
      const guardadas = new Set((actual.actividades ?? []).map((a) => a.id));
      let escritos = false;
      try {
        for (const [actividadId, elementos] of Object.entries(pendientes.current)) {
          // Removed before saving: nothing to link. Kept while it is only in an open AI draft
          // (not in the saved schedule yet): it is linked when the draft is authorized and saved.
          if (!guardadas.has(actividadId)) continue;
          try {
            if (elementos.length && api.guardarElementosActividad) await api.guardarElementosActividad(actividadId, elementos, []);
            escritos = true;
            const { [actividadId]: _hecha, ...resto } = pendientes.current;
            ponerPendientes(resto);
          } catch (err) {
            // Still something to save: the button stays on to retry.
            setDirty(true);
            setSaveError({ text: `La programación se guardó, pero faltan elementos del modelo por ligar a sus actividades (${message(err)}). Vuelve a guardar para reintentar.`, conflict: false });
            return false;
          }
        }
      } finally {
        if (escritos) setVinculosGuardados((n) => n + 1);
      }
      return true;
    } catch (err) {
      const choque = err instanceof ApiError && err.code === "version-conflict";
      setSaveError({ text: message(err), conflict: choque });
      if (choque) {
        // Read what the other person saved, to show it task by task.
        try {
          const r = await api.getProgramacion();
          const suya = r.programacion ?? programacionVacia(todayIso());
          setConflicto({ version: r.version, updatedAt: r.updatedAt, updatedBy: r.updatedBy, base: baseRef.current ?? suya, suya });
        } catch {
          setConflicto(null);
        }
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, [api, meta.version, usuario, conflicto, ponerPendientes]);

  /** The activity is in the schedule as saved on the server (its model links can be written now). */
  const actividadGuardada = useCallback((id: string) => !!(baseRef.current?.actividades ?? []).some((a) => a.id === id), []);
  /** Links were written on the server outside «Guardar» (the panel's «＋ Ligar»): read them again. */
  const avisarVinculos = useCallback(() => setVinculosGuardados((n) => n + 1), []);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  return {
    prog,
    setProg,
    meta,
    dirty,
    saving,
    loadError,
    saveError,
    save,
    recargar: cargar,
    nueva,
    conflicto,
    vinculosPendientes,
    vinculosGuardados,
    restaurarVinculos: ponerPendientes,
    actividadGuardada,
    avisarVinculos,
  };
}
