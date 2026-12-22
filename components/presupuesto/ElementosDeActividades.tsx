"use client";

import { CSSProperties, useMemo, useState } from "react";
import { proponerElementos, type PropuestaElementos } from "../../lib/presupuesto/propuestaElementos";
import { SIN_NIVEL_BIM } from "../../lib/presupuesto/modeloBim";
import type { Actividad, NodoEdt } from "../../lib/presupuesto/types";
import { acceptButton, C } from "./ui";
import type { ModeloLeido } from "./VisorBim";

export type LoteElementos = { actividadId: string; elementos: { ifcGuid: string; modelId: string }[] };

/**
 * Step 2 of the assistant (linking activities to model elements, phase 2): for each activity, the
 * model elements its name and its group's level point to, by family. The person unticks what does
 * not belong and confirms with ✓; nothing is linked without it.
 */
export default function ElementosDeActividades({
  actividades,
  edt,
  leido,
  vinculos,
  rutaDe,
  onSeleccionar,
  onLigar,
}: {
  actividades: Actividad[];
  edt: NodoEdt[];
  leido: ModeloLeido;
  /** Elements already linked to each activity (saved and not saved yet). */
  vinculos: { actividadId: string; ifcGuid: string }[];
  rutaDe: (nodoId: string) => string;
  onSeleccionar: (guids: string[]) => void;
  onLigar: (lote: LoteElementos[]) => void;
}) {
  /** Families the person took out of a proposal: «activity|family». */
  const [fuera, setFuera] = useState<Set<string>>(new Set());
  const nodoDe = useMemo(() => new Map(edt.map((n) => [n.id, n])), [edt]);
  const propuestas = useMemo(() => {
    const grupos = (nodoId: string) => {
      const out: string[] = [];
      for (let n = nodoDe.get(nodoId); n; n = n.padre ? nodoDe.get(n.padre) : undefined) out.unshift(n.nombre, ...n.ubicacion.map((u) => u.valor));
      return out;
    };
    const ligados = new Map<string, Set<string>>();
    for (const v of vinculos) ligados.set(v.actividadId, (ligados.get(v.actividadId) ?? new Set()).add(v.ifcGuid));
    const elementos = leido.elementos.filter((e) => e.guid).map((e) => ({ guid: e.guid!, modelId: e.modelId, clase: e.clase, nombre: e.nombre, nivel: leido.nivelDe.get(e) ?? SIN_NIVEL_BIM }));
    return proponerElementos(
      actividades.map((a) => ({ id: a.id, nombre: a.nombre, grupos: grupos(a.nodo) })),
      elementos,
      ligados,
    );
  }, [actividades, nodoDe, vinculos, leido]);
  const porId = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);

  const elegidos = (p: PropuestaElementos) => p.familias.filter((f) => !fuera.has(`${p.actividadId}|${f.nombre}`)).flatMap((f) => f.elementos);
  const conPropuesta = propuestas.filter((p) => p.familias.length);
  const completas = propuestas.filter((p) => !p.familias.length && p.ligados > 0).length;
  const sinPropuesta = propuestas.filter((p) => !p.familias.length && !p.ligados);
  const lotes = conPropuesta.map((p) => ({ actividadId: p.actividadId, elementos: elegidos(p) })).filter((l) => l.elementos.length);
  const total = lotes.reduce((s, l) => s + l.elementos.length, 0);
  const nombre = (id: string) => {
    const a = porId.get(id);
    return a ? `${rutaDe(a.nodo)} › ${a.nombre}` : id;
  };

  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: 8, marginBottom: 10 }} aria-label="Elementos del modelo de cada actividad">
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", marginBottom: 4 }}>
        <strong>Elementos del modelo de cada actividad</strong>
        <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
          Se proponen por el nombre de la actividad (columnas ↔ las columnas del modelo) y el nivel de su grupo (PISO 1 ↔ el nivel Piso 1). Quite lo que no corresponda y confirme con ✓: los
          elementos quedan ligados a la actividad y sus partidas entran con su % por metrado. Todo se guarda con «Guardar».
        </span>
      </div>
      {!conPropuesta.length && (
        <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>
          {completas ? `${completas} actividad(es) ya tienen todos los elementos que se les proponen. ` : ""}No hay elementos nuevos que proponer.
        </div>
      )}
      {conPropuesta.length > 0 && (
        <div style={{ fontSize: 12.5 }}>
          {conPropuesta.map((p) => {
              const suyos = elegidos(p);
              return (
                <div key={p.actividadId} style={fila}>
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}>
                    <strong>{nombre(p.actividadId)}</strong>
                    <div style={{ color: "var(--tc-gray-500)" }}>
                      {p.nivel ? `en ${p.nivel}` : "en todos los niveles (su grupo no se llama como un nivel del modelo)"}
                      {p.ligados ? ` · ya tiene ${p.ligados.toLocaleString("es-CO")}` : ""}
                    </div>
                  </div>
                  <div style={{ flex: "2 1 260px", minWidth: 0 }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {p.familias.map((f) => {
                        const k = `${p.actividadId}|${f.nombre}`;
                        return (
                          <label key={f.nombre} style={chip} title="Desmarque la familia si no es de esta actividad">
                            <input
                              type="checkbox"
                              aria-label={`Incluir ${f.nombre} en ${porId.get(p.actividadId)?.nombre ?? ""}`}
                              checked={!fuera.has(k)}
                              onChange={(ev) =>
                                setFuera((s) => {
                                  const x = new Set(s);
                                  if (ev.target.checked) x.delete(k);
                                  else x.add(k);
                                  return x;
                                })
                              }
                            />{" "}
                            {f.nombre} · {f.elementos.length.toLocaleString("es-CO")}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div style={{ flex: "0 0 auto", marginLeft: "auto", whiteSpace: "nowrap" }}>
                    <button type="button" style={enlace} disabled={!suyos.length} onClick={() => onSeleccionar(suyos.map((e) => e.ifcGuid))} title="Seleccionarlos en el visor">
                      ver
                    </button>{" "}
                    <button
                      type="button"
                      style={{ ...acceptButton, padding: "3px 10px", opacity: suyos.length ? 1 : 0.5 }}
                      disabled={!suyos.length}
                      onClick={() => onLigar([{ actividadId: p.actividadId, elementos: suyos }])}
                      title="Ligar estos elementos a la actividad y agregar sus partidas con su % por metrado"
                    >
                      ✓ Ligar {suyos.length.toLocaleString("es-CO")}
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}
      {lotes.length > 1 && (
        <button type="button" style={{ ...acceptButton, padding: "5px 12px", marginTop: 6 }} onClick={() => onLigar(lotes)}>
          ✓ Ligar todas las propuestas ({total.toLocaleString("es-CO")} elementos en {lotes.length} actividades)
        </button>
      )}
      {sinPropuesta.length > 0 && (
        <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5, marginTop: 6 }}>
          Sin propuesta: {sinPropuesta.slice(0, 8).map((p) => porId.get(p.actividadId)?.nombre ?? "").join(", ")}
          {sinPropuesta.length > 8 ? ` y ${sinPropuesta.length - 8} más` : ""}. El modelo leído no tiene elementos con ese nombre en su nivel; puede ligarlos seleccionándolos en el visor desde la
          ficha de la actividad (más abajo).
        </div>
      )}
    </div>
  );
}

const fila: CSSProperties = { display: "flex", flexWrap: "wrap", gap: "4px 10px", alignItems: "flex-start", padding: "5px 0", borderTop: `1px solid ${C.border}` };
const chip: CSSProperties = { border: `1px solid ${C.border}`, borderRadius: 4, padding: "2px 6px", background: "#f7f8fa", display: "inline-flex", alignItems: "center", gap: 2 };
const enlace: CSSProperties = { border: "none", background: "none", color: "var(--tc-blue-500)", cursor: "pointer", padding: 0, fontSize: "inherit" };
