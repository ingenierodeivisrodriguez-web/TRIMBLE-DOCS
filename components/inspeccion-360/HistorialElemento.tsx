"use client";

// The history of one model element (Fase C of the AI plan): what the AI saw at each date, newest
// first, with its change against the previous photo, what a person validated, and the views of
// before and after side by side.

import { useEffect, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { NOMBRE_ESTADO } from "../../lib/inspeccion-360/estados";
import { fmtFecha, fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import type { HistorialElemento as Historial, RefElemento, ResultadoEnHistorial } from "../../lib/inspeccion-360/types";
import { linkButton, message } from "../presupuesto/ui";
import { ChipCambio, ChipEstado, VistasLadoALado } from "./AnalisisIA";

export default function HistorialElemento({ api, elemento }: { api: I360Api; elemento: RefElemento }) {
  const [h, setH] = useState<Historial | null>(null);
  const [error, setError] = useState("");
  const [vistas, setVistas] = useState<{ titulo: string; antes: string | null; despues: string } | null>(null);

  useEffect(() => {
    let vivo = true;
    api.historial(elemento).then(
      (r) => vivo && setH(r),
      (err) => vivo && setError(message(err)),
    );
    return () => {
      vivo = false;
    };
  }, [api, elemento]);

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
      {h && h.estados.length > 0 && (
        <div style={{ marginTop: 4, color: "var(--tc-gray-600)" }}>
          Estado vigente: <b>{NOMBRE_ESTADO[h.estados[0].estado]}</b> (validado el {fmtFechaHora(h.estados[0].validadoEn)} por {h.estados[0].validadoPorNombre})
          {h.estados.length > 1 ? ` · ${h.estados.length} validaciones en total` : ""}
        </div>
      )}
      {vistas && <VistasLadoALado {...vistas} alCerrar={() => setVistas(null)} />}
    </div>
  );
}
