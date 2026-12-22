"use client";

import { useEffect, useMemo, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { unirVinculos, type ElementoPropio } from "../../lib/presupuesto/avance";
import { partidasDeLoLigado, type PartidaPropuesta } from "../../lib/presupuesto/ligarActividad";
import type { EnlacePartida } from "../../lib/presupuesto/partidasActividad";
import { CONTEO, type Actividad } from "../../lib/presupuesto/types";
import { fmt } from "../../lib/presupuesto/format";
import type { PartidaInfo } from "./Edt";
import { acceptButton, C, linkButton, message } from "./ui";

/**
 * Under the viewer of Programación's side panel (22-12-2026, phase 1): the budget's partidas that
 * measure the elements linked to the activity, each with the % its elements make up of the partida.
 * The person ticks the ones the activity does; nothing changes without «✓ Agregar».
 */
export default function PartidasDeLoLigado({
  api,
  actividad,
  pendientes,
  recarga,
  infoPartidas,
  bloqueado,
  onAgregar,
}: {
  api: Pick<PresupuestoApi, "elementosDe" | "elementosDeActividades" | "getResumen">;
  actividad: Actividad;
  /** Elements linked to it and not saved yet. */
  pendientes: readonly ElementoPropio[];
  /** Changes when links were saved: read again. */
  recarga: number;
  infoPartidas: ReadonlyMap<string, PartidaInfo>;
  /** Why it can't be applied now (the AI draft is open…). */
  bloqueado?: string | null;
  onAgregar: (elegidas: PartidaPropuesta[]) => void;
}) {
  const [datos, setDatos] = useState<{ propios: ElementoPropio[]; enlaces: EnlacePartida[]; porConteo: Set<string> } | null>(null);
  const [error, setError] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string> | null>(null);
  const [oculta, setOculta] = useState(false);
  const [hecho, setHecho] = useState("");
  const clavePendientes = pendientes.map((e) => e.ifcGuid).sort().join("|");

  // The links (saved and not yet), the partidas that measure those elements, and all their elements (for the %).
  useEffect(() => {
    let vivo = true;
    setError("");
    setOculta(false);
    setMarcadas(null);
    (async () => {
      const guardados = api.elementosDeActividades ? await api.elementosDeActividades({ actividadIds: [actividad.id] }) : [];
      const propios = unirVinculos(guardados, { [actividad.id]: pendientes }).map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId }));
      if (!propios.length) return { propios, enlaces: [], porConteo: new Set<string>() };
      const deLosLigados = await api.elementosDe({ ifcGuids: propios.map((e) => e.ifcGuid) });
      const partidas = [...new Set([...deLosLigados.map((e) => e.itemId), ...actividad.asignaciones.map((a) => a.partida)])].filter((id) => infoPartidas.has(id));
      const [todos, resumen] = await Promise.all([partidas.length ? api.elementosDe({ itemIds: partidas }) : Promise.resolve([]), api.getResumen()]);
      const enlaces = todos.map((e) => ({ itemId: e.itemId, ifcGuid: e.ifcGuid, cantidad: e.cantidad ?? null }));
      return { propios, enlaces, porConteo: new Set(resumen.mediciones.filter((x) => x.campo === CONTEO).map((x) => x.itemId)) };
    })()
      .then((d) => vivo && setDatos(d))
      .catch((err) => {
        if (!vivo) return;
        setDatos(null);
        setError(message(err));
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, actividad.id, clavePendientes, recarga]);

  const propuesta = useMemo(
    () => (datos ? partidasDeLoLigado(actividad, datos.propios, datos.enlaces, (id) => datos.porConteo.has(id)) : []),
    [datos, actividad],
  );
  // A new one is ticked; a typed % that would change is not (the person ticks it).
  const elegidas = marcadas ?? new Set(propuesta.filter((p) => p.cambio === "nueva").map((p) => p.partida));

  useEffect(() => setHecho(""), [actividad.id]);

  if (error) return <div style={{ color: C.close, fontSize: 12.5, margin: "6px 0" }}>No se pudieron leer las partidas de los elementos ligados: {error}</div>;
  if (hecho && !propuesta.length) return <div style={{ color: "var(--tc-gray-500)", fontSize: 12.5, margin: "6px 0" }}>{hecho}</div>;
  if (oculta || !propuesta.length) return null;

  const lista = propuesta.filter((p) => elegidas.has(p.partida));
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: 8, margin: "8px 0", fontSize: 12.5 }} aria-label="Partidas que miden los elementos ligados">
      <b>Partidas que miden los elementos ligados</b>
      <div style={{ color: "var(--tc-gray-500)", margin: "2px 0 6px" }}>
        Marque las que hace esta actividad: entran con el % del metrado de la partida que son sus elementos ligados.
      </div>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4 }}>
        {propuesta.map((p) => {
          const info = infoPartidas.get(p.partida);
          return (
            <li key={p.partida}>
              <label style={{ display: "flex", gap: 6, alignItems: "baseline", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={elegidas.has(p.partida)}
                  onChange={(e) => {
                    const n = new Set(elegidas);
                    if (e.target.checked) n.add(p.partida);
                    else n.delete(p.partida);
                    setMarcadas(n);
                  }}
                />
                <span style={{ minWidth: 0 }}>
                  {info ? `${info.numero} ${info.descripcion}` : p.partida}
                  <span style={{ color: "var(--tc-gray-500)" }}>
                    {" "}
                    · {p.ligados.toLocaleString("es-CO")} de {p.total.toLocaleString("es-CO")} elementos →{" "}
                  </span>
                  <b>{fmt(p.pct)} %</b>
                  {p.cambio === "cambia" && <span style={{ color: "#8a5a00" }}> (hoy tiene {fmt(p.actual ?? 0)} %: se cambia solo si la marca)</span>}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
        <button
          type="button"
          style={{ ...acceptButton, padding: "4px 12px", opacity: lista.length && !bloqueado ? 1 : 0.5 }}
          disabled={!lista.length || !!bloqueado}
          title={bloqueado ?? "Agregar a la actividad las partidas marcadas, con su %"}
          onClick={() => {
            onAgregar(lista);
            setMarcadas(null);
            setHecho(`Se agregaron ${lista.length} partida(s) a «${actividad.nombre}». Falta pulsar «Guardar».`);
          }}
        >
          ✓ Agregar a la actividad ({lista.length})
        </button>
        <button type="button" style={linkButton} onClick={() => setOculta(true)}>
          Ahora no
        </button>
      </div>
    </div>
  );
}
