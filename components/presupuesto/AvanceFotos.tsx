"use client";

// «Leer el avance de las fotos 360°» (Inspección 360°, Fase 3): what the states validated in the
// 360° photos say of each task at the cut's date, against what the corte has. The person ticks the
// tasks to take and nothing is saved until «Guardar el avance» (owner's rules 2 and 6).

import { useMemo, useState } from "react";
import type { AvanceTareaFotos } from "../../lib/inspeccion-360/seguimiento";
import { fechaCorta } from "../../lib/presupuesto/calendario";
import { fmt } from "../../lib/presupuesto/format";
import type { TareaBase } from "../../lib/presupuesto/types";
import { acceptButton, C, Modal, Notice } from "./ui";

export interface LecturaFotos {
  fecha: string;
  peso: number;
  items: Map<string, AvanceTareaFotos>;
}

/** Tasks whose photo % differs from the corte's. */
export function difierenDeFotos(fotos: LecturaFotos | null, pctCorte: (id: string) => number): AvanceTareaFotos[] {
  if (!fotos) return [];
  return [...fotos.items.values()].filter((t) => t.pct !== null && Math.abs(t.pct - pctCorte(t.tareaId)) > 0.005);
}

const celda: React.CSSProperties = { padding: "4px 8px", borderBottom: `1px solid ${C.grid}`, fontSize: 13 };

export default function AvanceFotosDialog({
  fotos,
  tareas,
  pctCorte,
  editable,
  onUsar,
  onClose,
}: {
  fotos: LecturaFotos;
  tareas: Map<string, TareaBase>;
  pctCorte: (id: string) => number;
  editable: boolean;
  onUsar: (cambios: { id: string; pct: number }[]) => void;
  onClose: () => void;
}) {
  const distintas = useMemo(() => difierenDeFotos(fotos, pctCorte), [fotos, pctCorte]);
  // Ticked at first: those measured on most of their cost; a person may tick the rest.
  const [marcadas, setMarcadas] = useState<Set<string>>(() => new Set(distintas.filter((t) => t.cobertura >= 50).map((t) => t.tareaId)));
  const todas = distintas.length > 0 && distintas.every((t) => marcadas.has(t.tareaId));
  const iguales = fotos.items.size - distintas.length;

  return (
    <Modal
      title={`Avance de las fotos 360° al ${fechaCorta(fotos.fecha)}`}
      onClose={onClose}
      width={980}
      footer={
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
          <span style={{ marginRight: "auto", fontSize: 12, color: "var(--tc-gray-500)" }}>
            Nada se guarda hasta pulsar «Guardar el avance»; puede revisar cada % en la tabla del corte.
          </span>
          <button type="button" onClick={onClose} style={{ border: `1px solid ${C.border}`, background: "#fff", borderRadius: 4, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit" }}>
            Cerrar
          </button>
          {editable && (
            <button
              type="button"
              style={acceptButton}
              disabled={!marcadas.size}
              onClick={() => {
                onUsar(distintas.filter((t) => marcadas.has(t.tareaId)).map((t) => ({ id: t.tareaId, pct: t.pct! })));
                onClose();
              }}
            >
              Usar el % de las fotos en {marcadas.size} tarea(s)
            </button>
          )}
        </div>
      }
    >
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
        <Notice kind="info">
          El % de cada tarea sale de sus elementos que tienen un estado validado en fotos 360° tomadas hasta el {fechaCorta(fotos.fecha)}: Ejecutado visualmente = 100 %,
          En ejecución = {fotos.peso} %, No iniciado = 0 %, ponderados por su costo planeado. Los elementos sin foto o sin estado medible no cuentan: la{" "}
          <b>cobertura</b> dice qué parte del costo de la tarea se midió. Vienen marcadas las tareas medidas en la mitad de su costo o más.
        </Notice>
        {!editable && <Notice kind="warning">Solo los editores del presupuesto cambian el avance.</Notice>}
        {distintas.length === 0 ? (
          <p style={{ margin: 0, color: "#1e6b2e" }}>El avance del corte coincide con el de las fotos en las {fotos.items.size} tarea(s) medidas.</p>
        ) : (
          <div style={{ maxHeight: "55vh", overflow: "auto", border: `1px solid ${C.border}` }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead style={{ position: "sticky", top: 0, background: C.header, color: "#fff" }}>
                <tr>
                  <th style={{ ...celda, width: 34 }}>
                    <input
                      type="checkbox"
                      aria-label="Marcar todas"
                      checked={todas}
                      disabled={!editable}
                      onChange={() => setMarcadas(todas ? new Set() : new Set(distintas.map((t) => t.tareaId)))}
                    />
                  </th>
                  <th style={{ ...celda, width: 70, textAlign: "left" }}>Item</th>
                  <th style={{ ...celda, textAlign: "left" }}>Tarea</th>
                  <th style={{ ...celda, width: 100, textAlign: "right" }}>% en el corte</th>
                  <th style={{ ...celda, width: 100, textAlign: "right" }}>% de las fotos</th>
                  <th style={{ ...celda, width: 120, textAlign: "right" }}>Elementos medidos</th>
                  <th style={{ ...celda, width: 90, textAlign: "right" }}>Cobertura</th>
                </tr>
              </thead>
              <tbody>
                {distintas.map((t) => {
                  const tb = tareas.get(t.tareaId);
                  const antes = pctCorte(t.tareaId);
                  return (
                    <tr key={t.tareaId} style={{ background: marcadas.has(t.tareaId) ? "#eef4ff" : "#fff" }}>
                      <td style={celda}>
                        <input
                          type="checkbox"
                          aria-label={`Usar el % de las fotos en ${tb?.descripcion ?? t.tareaId}`}
                          checked={marcadas.has(t.tareaId)}
                          disabled={!editable}
                          onChange={() =>
                            setMarcadas((m) => {
                              const n = new Set(m);
                              if (n.has(t.tareaId)) n.delete(t.tareaId);
                              else n.add(t.tareaId);
                              return n;
                            })
                          }
                        />
                      </td>
                      <td style={celda}>{tb?.numero ?? ""}</td>
                      <td style={celda}>{tb?.descripcion ?? t.tareaId}</td>
                      <td style={{ ...celda, textAlign: "right" }}>{fmt(antes, 2)} %</td>
                      <td style={{ ...celda, textAlign: "right", fontWeight: 600, color: t.pct! < antes ? "#b3261e" : "#0b57d0" }}>{fmt(t.pct!, 2)} %</td>
                      <td style={{ ...celda, textAlign: "right" }}>
                        {t.medidos} de {t.total}
                      </td>
                      <td style={{ ...celda, textAlign: "right", color: t.cobertura < 50 ? "#8a6d00" : undefined }}>{fmt(t.cobertura, 0)} %</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {iguales > 0 && distintas.length > 0 && <span style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>{iguales} tarea(s) medidas ya tienen en el corte el mismo % de las fotos.</span>}
        {distintas.some((t) => t.pct! < pctCorte(t.tareaId)) && (
          <Notice kind="warning">En rojo, las tareas donde las fotos dan menos de lo que tiene el corte: revise antes de bajar un avance ya registrado.</Notice>
        )}
      </div>
    </Modal>
  );
}
