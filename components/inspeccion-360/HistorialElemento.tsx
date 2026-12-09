"use client";

// The history of one model element (Fase C of the AI plan): what the AI saw at each date, newest
// first, with its change against the previous photo, what a person validated, and the views of
// before and after side by side. Fase 2 of the % (09-12-2026): the changes made by hand, and a form
// for editors to change the state and the % executed (with a note; it never overwrites a change made
// by someone else meanwhile).

import { useEffect, useRef, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { ESTADOS, type Estado, estadoDePorcentaje, leerPorcentaje, llevaPorcentaje, NOMBRE_ESTADO, porcentajeDe, porcentajeFijo } from "../../lib/inspeccion-360/estados";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import type { HistorialElemento as Historial, RefElemento, ResultadoEnHistorial } from "../../lib/inspeccion-360/types";
import { C, linkButton, message } from "../presupuesto/ui";
import { ChipCambio, ChipEstado, VistasLadoALado } from "./AnalisisIA";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 11.5, padding: "2px 7px" };

export default function HistorialElemento({
  api,
  elemento,
  puntoId,
  puedeEditar = false,
  editarAlAbrir = false,
  alCambiar,
}: {
  api: I360Api;
  elemento: RefElemento;
  /** The point the element is seen from (a change by hand is saved with it). */
  puntoId?: string;
  puedeEditar?: boolean;
  /** Opened from the state chip: the form to change it opens as soon as the history is read. */
  editarAlAbrir?: boolean;
  /** A state and % were changed by hand. */
  alCambiar?: () => void;
}) {
  const [h, setH] = useState<Historial | null>(null);
  const [error, setError] = useState("");
  const [vistas, setVistas] = useState<{ titulo: string; antes: string | null; despues: string } | null>(null);
  const [lecturas, setLecturas] = useState(0);
  const [editando, setEditando] = useState<{ estado: Estado; pct: string; nota: string } | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    api.historial(elemento).then(
      (r) => vivo && setH(r),
      (err) => vivo && setError(message(err)),
    );
    return () => {
      vivo = false;
    };
  }, [api, elemento, lecturas]);

  const vigente = h?.estados[0] ?? null;
  const formAbierto = useRef(false);
  useEffect(() => {
    if (!h || formAbierto.current || !editarAlAbrir || !puedeEditar || !puntoId) return;
    formAbierto.current = true;
    empezar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h]);
  function empezar() {
    setError("");
    const estado = vigente?.estado ?? "en_ejecucion";
    const p = vigente ? porcentajeDe(vigente) : null;
    setEditando({ estado, pct: p === null ? "" : String(p), nota: "" });
  }
  /** A % typed picks the state among the three that carry one. */
  function cambiarPct(t: string) {
    setEditando((e) => {
      if (!e) return e;
      const p = leerPorcentaje(t);
      return { ...e, pct: t, estado: typeof p === "number" ? estadoDePorcentaje(p) : e.estado };
    });
  }
  function cambiarEstado(estado: Estado) {
    setEditando((e) => (e ? { ...e, estado, pct: porcentajeFijo(estado)?.toString() ?? (estado === "en_ejecucion" && e.estado === "en_ejecucion" ? e.pct : "") } : e));
  }
  async function guardar() {
    if (!editando || !puntoId) return;
    const p = llevaPorcentaje(editando.estado) ? leerPorcentaje(editando.pct) : null;
    if (p === undefined) return setError("El % ejecutado debe ser un número entero de 0 a 100.");
    if (editando.nota.trim().length < 3) return setError("Escriba una nota que explique el cambio (queda en el historial).");
    setGuardando(true);
    setError("");
    try {
      await api.cambiarEstado({ modelId: elemento.modelId, guid: elemento.guid, puntoId, estado: editando.estado, porcentaje: p ?? porcentajeFijo(editando.estado), nota: editando.nota.trim(), vistoEn: vigente?.validadoEn ?? null });
      setEditando(null);
      setLecturas((n) => n + 1);
      alCambiar?.();
    } catch (err) {
      setError(message(err));
      // Someone else changed it: show what it is now (the form stays open with what was typed).
      setLecturas((n) => n + 1);
    } finally {
      setGuardando(false);
    }
  }

  async function verVistas(r: ResultadoEnHistorial) {
    if (!r.vista) return;
    try {
      const despues = URL.createObjectURL(await api.vistaAnalisis(r.analisisId, r.vista));
      const antes = r.vistasAnteriores >= r.vista ? URL.createObjectURL(await api.vistaAnalisis(r.analisisId, r.vista, "anterior")) : null;
      setVistas({
        titulo: `Vista ${r.vista}${antes && r.tomadaEnAnterior ? ` · ${fmtFecha(r.tomadaEnAnterior)} → ${fmtFecha(r.tomadaEn)}` : ` · ${fmtFecha(r.tomadaEn)}`}`,
        antes,
        despues,
      });
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <div style={{ margin: "4px 0 6px 18px", padding: 6, borderLeft: "3px solid #e1bee7", background: "#fcf7fd", fontSize: 11.5 }}>
      {error && <div style={{ color: "#b3261e" }}>{error}</div>}
      {!h && !error && <div>Cargando el historial…</div>}
      {h && h.resultados.length === 0 && h.estados.length === 0 && <div style={{ color: "var(--tc-gray-600)" }}>Este elemento todavía no se ha analizado con IA.</div>}
      {h?.resultados.map((r) => (
        <div key={r.id} style={{ padding: "4px 0", borderBottom: "1px solid #f0e4f3" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <b>{r.tomadaEn ? fmtFechaHora(r.tomadaEn) : "Foto"}</b>
            <span style={{ color: "var(--tc-gray-500)" }}>IA:</span>
            <ChipEstado estado={r.estadoPropuesto} pequeno />
            {r.cambio && <ChipCambio cambio={r.cambio} fecha={r.tomadaEnAnterior} />}
            {r.estadoFinal && (
              <>
                <span style={{ color: "var(--tc-gray-500)" }}>{r.decision === "aceptado" ? "aceptado:" : "corregido a:"}</span>
                <ChipEstado estado={r.estadoFinal} pequeno />
              </>
            )}
            {!r.decision && <span style={{ color: "#8a6d00" }}>sin decidir</span>}
            {r.vista && (
              <button onClick={() => verVistas(r)} style={{ ...linkButton, fontSize: 11, padding: 0 }}>
                {r.vistasAnteriores >= r.vista ? "ver antes / después" : `ver vista ${r.vista}`}
              </button>
            )}
          </div>
          {r.motivo && <div style={{ color: "#8a6d00" }}>{r.motivo}</div>}
          {r.evidencia && <div style={{ color: "var(--tc-gray-600)", fontStyle: "italic" }}>«{r.evidencia}»</div>}
          {r.decision && (
            <div style={{ color: "var(--tc-gray-500)" }}>
              Decidió {r.decididoPorNombre || r.decididoPor} el {fmtFechaHora(r.decididoEn!)}
              {r.nota ? ` · ${r.nota}` : ""}
            </div>
          )}
        </div>
      ))}
      {h?.estados
        .filter((x) => x.fuente === "manual")
        .map((x) => (
          <div key={`${x.validadoEn}-${x.estado}`} style={{ padding: "4px 0", borderBottom: "1px solid #f0e4f3", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <b>{fmtFechaHora(x.validadoEn)}</b>
            <span style={{ color: "var(--tc-gray-500)" }}>✎ a mano:</span>
            <ChipEstado estado={x.estado} porcentaje={porcentajeDe(x)} pequeno />
            <span style={{ color: "var(--tc-gray-500)" }}>por {x.validadoPorNombre}</span>
            {x.nota && <span style={{ color: "var(--tc-gray-600)" }}>· {x.nota}</span>}
          </div>
        ))}
      {h && h.estados.length > 0 && (
        <div style={{ marginTop: 4, color: "var(--tc-gray-600)", display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
          Estado vigente: <ChipEstado estado={h.estados[0].estado} porcentaje={porcentajeDe(h.estados[0])} pequeno />
          <span>
            (validado el {fmtFechaHora(h.estados[0].validadoEn)} por {h.estados[0].validadoPorNombre})
            {h.estados.length > 1 ? ` · ${h.estados.length} validaciones en total` : ""}
          </span>
        </div>
      )}
      {h && puedeEditar && puntoId && !editando && (
        <button style={{ ...boton, marginTop: 5 }} onClick={empezar} title="Cambiar a mano el estado y el % ejecutado de este elemento (queda en el historial, con su nota)">
          ✎ Cambiar estado y %
        </button>
      )}
      {editando && (
        <div style={{ marginTop: 6, padding: 6, background: "#fff", border: "1px solid #e1bee7", borderRadius: 4, display: "grid", gap: 5 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
              Estado
              <select value={editando.estado} onChange={(e) => cambiarEstado(e.target.value as Estado)} style={{ fontSize: 11.5 }}>
                {ESTADOS.map((e) => (
                  <option key={e} value={e}>
                    {NOMBRE_ESTADO[e]}
                  </option>
                ))}
              </select>
            </label>
            {llevaPorcentaje(editando.estado) && (
              <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }} title="0 % = No iniciado · 1 a 99 % = En ejecución · 100 % = Ejecutado visualmente">
                % ejecutado
                <input
                  value={editando.pct}
                  onChange={(e) => cambiarPct(e.target.value)}
                  inputMode="numeric"
                  placeholder="—"
                  aria-label="% ejecutado"
                  style={{ width: 46, fontSize: 11.5, padding: "1px 4px", textAlign: "right", borderColor: leerPorcentaje(editando.pct) === undefined ? "#b3261e" : undefined }}
                />
              </label>
            )}
          </div>
          <input
            value={editando.nota}
            onChange={(e) => setEditando((x) => (x ? { ...x, nota: e.target.value } : x))}
            placeholder="Nota: por qué cambia (obligatoria)"
            maxLength={1000}
            aria-label="Nota del cambio"
            style={{ fontSize: 11.5, padding: "2px 5px" }}
          />
          <div style={{ color: "var(--tc-gray-600)" }}>
            {vigente ? (
              <>
                Ahora: <ChipEstado estado={vigente.estado} porcentaje={porcentajeDe(vigente)} pequeno /> → queda:{" "}
              </>
            ) : (
              "Sin estado → queda: "
            )}
            <ChipEstado estado={editando.estado} porcentaje={llevaPorcentaje(editando.estado) ? (leerPorcentaje(editando.pct) ?? null) : null} pequeno />
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button style={{ ...boton, borderColor: C.accept, color: C.accept }} onClick={guardar} disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </button>
            <button
              style={boton}
              onClick={() => {
                setEditando(null);
                setError("");
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
      {vistas && <VistasLadoALado {...vistas} alCerrar={() => setVistas(null)} />}
    </div>
  );
}
