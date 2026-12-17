"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cantidadesDelModelo } from "../../lib/presupuesto/cantidadesBim";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fecha, fmt } from "../../lib/presupuesto/format";
import { columnasMemoria, memoriaDe } from "../../lib/presupuesto/memoria";
import { CONTEO, type Actividad, type ColumnaMemoria, type ElementoActividad, type ElementoVinculado, type Medicion, type Memoria } from "../../lib/presupuesto/types";
import { cambiosDeDatosPorPartida, cambiosDeReparto, estadoVersiones, faltantesEnModelo, versionCorta, type RevisionModelo } from "../../lib/presupuesto/versionModelo";
import type { PartidaDelPresupuesto } from "./SecuenciaBim";
import { EVENTO_RESUMEN } from "./usePresupuesto";
import { acceptButton, baseInput, C, message, Notice } from "./ui";
import type { ModeloLeido } from "./VisorBim";

const dia = (iso: string) => fecha(iso).slice(0, 10);

/**
 * Phase 8: what a new version of the models read does to the links. It shows
 * the links whose element is gone, the partidas whose quantity changes and the
 * activities whose share would change; a person removes the dead links,
 * updates the quantities (step 5) and re-splits (step 2). Nothing is
 * recalculated on its own. A version with no changes is recorded as reviewed.
 */
export default function VersionModelo({
  api,
  leido,
  actividades,
  partidasPresupuesto,
  rutaDe,
  onSeleccionar,
}: {
  api: PresupuestoApi;
  leido: ModeloLeido;
  actividades: Actividad[];
  partidasPresupuesto: PartidaDelPresupuesto[];
  rutaDe: (nodoId: string) => string;
  onSeleccionar: (guids: string[]) => void;
}) {
  const versiones = useMemo(() => leido.versiones ?? [], [leido.versiones]);
  const clave = versiones.map((v) => `${v.fileId}@${v.versionId}`).join(",");
  const [datos, setDatos] = useState<{
    revisiones: RevisionModelo[];
    elementos: ElementoVinculado[];
    actividades: ElementoActividad[];
    mediciones: Medicion[];
    columnas: ColumnaMemoria[];
  } | null>(null);
  const [quitar, setQuitar] = useState<Set<string>>(new Set());
  const [confirmar, setConfirmar] = useState(false);
  const [ocupado, setOcupado] = useState("");
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  const autoMarcado = useRef("");

  async function cargar() {
    if (!api.revisionModelos || !versiones.length) return;
    try {
      const [r, resumen, estado] = await Promise.all([api.revisionModelos(versiones.map((v) => v.fileId)), api.getResumen(), api.getEstado()]);
      setDatos({ ...r, mediciones: resumen.mediciones, columnas: columnasMemoria(estado.config.memoriaColumnas) });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    }
  }
  useEffect(() => {
    setDatos(null);
    setQuitar(new Set());
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const calculo = useMemo(() => {
    if (!datos) return null;
    const estados = estadoVersiones(versiones, datos.revisiones);
    const faltan = faltantesEnModelo(new Set(versiones.map((v) => v.fileId)), new Set(leido.registros.keys()), datos.elementos, datos.actividades);
    // Only partidas already measured from the model: a suggested property is not a change of version.
    const cantidades = cantidadesDelModelo(leido.asociados, leido.registros, leido.datasets, partidasPresupuesto, datos.mediciones).filter((c) => c.origen === "guardada");
    const cambianCantidad = cantidades.filter((c) => c.cambian > 0);
    const nuevas = new Map<string, number | null>();
    for (const c of cantidades) for (const v of c.valores) nuevas.set(`${c.itemId}|${v.ifcGuid}`, v.cantidad);
    const porConteo = new Set(datos.mediciones.filter((m) => m.campo === CONTEO).map((m) => m.itemId));
    const reparto = cambiosDeReparto(actividades, datos.actividades, datos.elementos, faltan, nuevas, (id) => porConteo.has(id));
    // Same IFCGUID, other data (a wall exported now as a column): the memoria saved at linking vs. this version.
    const datasetDe = new Map(leido.datasets.flatMap((ds) => ds.records.map((rec) => [rec, ds] as const)));
    const ahora = new Map<string, Memoria | null>();
    for (const e of datos.elementos) {
      const rec = leido.registros.get(e.ifcGuid);
      const ds = rec && datasetDe.get(rec);
      if (rec && ds) ahora.set(e.ifcGuid, memoriaDe(ds, rec, datos.columnas));
    }
    const cambianDatos = cambiosDeDatosPorPartida(datos.elementos, ahora, datos.columnas);
    const porRevisar = estados.filter((e) => e.cambio === "nueva" || e.cambio === "primera");
    const hayCambios = faltan.elementos > 0 || cambianCantidad.length > 0 || reparto.length > 0 || cambianDatos.length > 0;
    return { estados, faltan, cambianCantidad, reparto, cambianDatos, porRevisar, hayCambios };
  }, [datos, versiones, leido, partidasPresupuesto, actividades]);

  const partida = useMemo(() => new Map(partidasPresupuesto.map((p) => [p.id, p])), [partidasPresupuesto]);
  const actividad = useMemo(() => new Map(actividades.map((a) => [a.id, a])), [actividades]);
  const nombrePartida = (id: string) => {
    const p = partida.get(id);
    return p ? `${p.numero} ${p.descripcion}` : "Partida que ya no está en el presupuesto";
  };
  const nombreActividad = (id: string) => {
    const a = actividad.get(id);
    return a ? `${rutaDe(a.nodo)} › ${a.nombre}` : "Actividad que ya no está en la programación";
  };

  async function marcar(silencioso: boolean) {
    if (!calculo || !api.marcarModeloRevisado) return;
    const resumen = {
      faltanPartidas: calculo.faltan.partidas.reduce((s, f) => s + f.guids.length + f.conAvance.length, 0),
      faltanActividades: calculo.faltan.actividades.reduce((s, f) => s + f.guids.length, 0),
      cantidades: calculo.cambianCantidad.length,
      reparto: calculo.reparto.length,
      datos: calculo.cambianDatos.length,
    };
    setOcupado("Guardando…");
    try {
      for (const e of calculo.porRevisar) await api.marcarModeloRevisado({ modelId: e.fileId, versionId: e.versionId, resumen });
      await cargar();
      setNota({
        kind: "info",
        texto: silencioso
          ? "Los vínculos con el modelo están al día con esta versión: quedó registrada como revisada."
          : "Versión registrada como revisada. Si el modelo vuelve a cambiar, aquí se mostrará qué cambia.",
      });
    } catch (err) {
      // Who only reads can't record it: the automatic record just doesn't happen.
      if (!silencioso) setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado("");
    }
  }

  // Quantities saved in step 5 change the stored links: compare again.
  const primeraCarga = useRef(true);
  useEffect(() => {
    if (primeraCarga.current) {
      primeraCarga.current = false;
      return;
    }
    void cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leido.asociados]);

  // A version that changes nothing is recorded as reviewed on its own (nothing is overwritten).
  useEffect(() => {
    if (!calculo || calculo.hayCambios || !calculo.porRevisar.length || autoMarcado.current === clave) return;
    autoMarcado.current = clave;
    void marcar(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calculo, clave]);

  const grupos = useMemo(() => {
    if (!calculo) return [];
    return [
      ...calculo.faltan.partidas.filter((f) => f.guids.length).map((f) => ({ k: `p:${f.itemId}`, tipo: "partida" as const, id: f.itemId, guids: f.guids })),
      ...calculo.faltan.actividades.map((f) => ({ k: `a:${f.actividadId}`, tipo: "actividad" as const, id: f.actividadId, guids: f.guids })),
    ];
  }, [calculo]);

  async function quitarVinculos() {
    setConfirmar(false);
    const elegidos = grupos.filter((g) => quitar.has(g.k));
    const errores: string[] = [];
    let n = 0;
    for (const [i, g] of elegidos.entries()) {
      setOcupado(`Quitando vínculos… ${i + 1} de ${elegidos.length}`);
      try {
        if (g.tipo === "partida") await api.guardarElementos(g.id, [], g.guids);
        else if (api.guardarElementosActividad) await api.guardarElementosActividad(g.id, [], g.guids);
        n += g.guids.length;
      } catch (err) {
        errores.push(`${g.tipo === "partida" ? nombrePartida(g.id) : nombreActividad(g.id)}: ${message(err)}`);
      }
    }
    if (elegidos.some((g) => g.tipo === "partida")) window.dispatchEvent(new Event(EVENTO_RESUMEN));
    setQuitar(new Set());
    await cargar();
    setOcupado("");
    setNota(
      errores.length
        ? { kind: "warning", texto: `Se quitaron ${n} vínculo(s). No se pudieron quitar: ${errores.join(" · ")}` }
        : { kind: "info", texto: `Se quitaron ${n} vínculo(s) de elementos que ya no están en el modelo.` }
    );
  }

  if (!versiones.length || !api.revisionModelos) return null;

  const titulo = <div style={{ fontWeight: 600, marginBottom: 4 }}>Versión del modelo</div>;
  if (!calculo) {
    return (
      <div>
        {titulo}
        {nota ? <Notice kind={nota.kind}>{nota.texto}</Notice> : <span style={{ color: "var(--tc-gray-500)" }}>Comparando con la versión revisada…</span>}
      </div>
    );
  }

  const { estados, faltan, cambianCantidad, reparto, cambianDatos, porRevisar, hayCambios } = calculo;
  const conAvance = faltan.partidas.reduce((s, f) => s + f.conAvance.length, 0);
  const marcadosQuitar = grupos.filter((g) => quitar.has(g.k)).reduce((s, g) => s + g.guids.length, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {titulo}
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>
        {estados.map((e) => (
          <li key={e.fileId}>
            <b>{e.nombre}</b>:{" "}
            {e.cambio === "igual" && (
              <span>
                ✓ en la versión revisada el {dia(e.revisada!.revisadoAt)}
                {e.revisada!.revisadoPor ? ` por ${e.revisada!.revisadoPor}` : ""}.
              </span>
            )}
            {e.cambio === "nueva" && (
              <span style={{ color: "#a15c00", fontWeight: 600 }}>
                versión nueva ({versionCorta(e.versionId)}); la revisada fue {versionCorta(e.revisada!.versionId)} el {dia(e.revisada!.revisadoAt)}.
              </span>
            )}
            {e.cambio === "primera" && <span>primera revisión de este modelo ({versionCorta(e.versionId)}).</span>}
            {e.cambio === "desconocida" && <span style={{ color: "var(--tc-gray-500)" }}>Trimble no dio la versión: no se puede comparar.</span>}
          </li>
        ))}
      </ul>

      {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
      {ocupado && <Notice kind="info">{ocupado}</Notice>}

      {porRevisar.length > 0 && hayCambios && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, border: `1px solid #f0c27a`, background: "#fffaf0", padding: 10 }}>
          <span style={{ fontSize: 14 }}>
            Con esta versión cambian los vínculos del presupuesto y de la programación. <b>Nada se recalcula solo</b>: revisa cada punto y decide.
          </span>

          {faltan.elementos > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>1. {faltan.elementos} elemento(s) vinculados ya no están en el modelo</div>
              {grupos.length > 0 && (
                <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%", marginTop: 4 }}>
                  <tbody>
                    {grupos.map((g) => (
                      <tr key={g.k} style={{ borderBottom: `1px solid ${C.grid}` }}>
                        <td style={{ padding: "3px 6px", width: 24 }}>
                          <input
                            type="checkbox"
                            aria-label={`Quitar los vínculos de ${g.tipo === "partida" ? nombrePartida(g.id) : nombreActividad(g.id)}`}
                            checked={quitar.has(g.k)}
                            onChange={(e) =>
                              setQuitar((s) => {
                                const n = new Set(s);
                                if (e.target.checked) n.add(g.k);
                                else n.delete(g.k);
                                return n;
                              })
                            }
                          />
                        </td>
                        <td style={{ padding: "3px 6px", color: "var(--tc-gray-500)", whiteSpace: "nowrap" }}>{g.tipo === "partida" ? "Partida" : "Actividad"}</td>
                        <td style={{ padding: "3px 6px" }}>{g.tipo === "partida" ? nombrePartida(g.id) : nombreActividad(g.id)}</td>
                        <td style={{ padding: "3px 6px", textAlign: "right", whiteSpace: "nowrap" }}>{g.guids.length} elemento(s)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {conAvance > 0 && (
                <div style={{ fontSize: 13, color: "var(--tc-gray-500)", marginTop: 4 }}>
                  {conAvance} vínculo(s) tienen avance marcado (elemento ejecutado): se conservan para no perder el avance.
                </div>
              )}
              {grupos.length > 0 &&
                (confirmar ? (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14 }}>
                      ¿Quitar {marcadosQuitar} vínculo(s)? Las partidas pierden esa cantidad del modelo y las actividades esos elementos.
                    </span>
                    <button type="button" style={acceptButton} onClick={() => void quitarVinculos()}>
                      Sí, quitar
                    </button>
                    <button type="button" style={{ ...baseInput, width: "auto", cursor: "pointer" }} onClick={() => setConfirmar(false)}>
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    style={{ ...acceptButton, marginTop: 6, opacity: marcadosQuitar && !ocupado ? 1 : 0.6 }}
                    disabled={!marcadosQuitar || !!ocupado}
                    onClick={() => setConfirmar(true)}
                  >
                    Quitar los vínculos marcados ({marcadosQuitar})
                  </button>
                ))}
            </div>
          )}

          {cambianCantidad.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>2. {cambianCantidad.length} partida(s) cambian de cantidad con esta versión</div>
              <ul style={{ margin: "2px 0", paddingLeft: 18, fontSize: 13 }}>
                {cambianCantidad.slice(0, 15).map((c) => (
                  <li key={c.itemId}>
                    <button
                      type="button"
                      onClick={() => onSeleccionar(c.valores.map((v) => v.ifcGuid))}
                      style={{ border: "none", background: "none", color: C.header, cursor: "pointer", padding: 0, font: "inherit", textAlign: "left" }}
                      title="Ver sus elementos en el visor"
                    >
                      {nombrePartida(c.itemId)}
                    </button>
                    : {fmt(c.actual ?? 0)} → {fmt(c.total ?? 0)} {c.unidad} ({c.cambian} elemento(s))
                  </li>
                ))}
                {cambianCantidad.length > 15 && <li>… y {cambianCantidad.length - 15} más</li>}
              </ul>
              <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>Se actualizan en el paso 5 «Cantidades», marcando las que aceptas.</span>
            </div>
          )}

          {reparto.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>3. El reparto de {new Set(reparto.map((r) => r.actividadId)).size} actividad(es) cambiaría</div>
              <table style={{ borderCollapse: "collapse", fontSize: 13, width: "100%", marginTop: 4 }}>
                <thead>
                  <tr style={{ background: "#f3efe6", textAlign: "left" }}>
                    <th style={{ padding: "3px 6px" }}>Actividad</th>
                    <th style={{ padding: "3px 6px" }}>Partida</th>
                    <th style={{ padding: "3px 6px", textAlign: "right" }}>Antes</th>
                    <th style={{ padding: "3px 6px", textAlign: "right" }}>Con esta versión</th>
                  </tr>
                </thead>
                <tbody>
                  {reparto.slice(0, 30).map((r) => (
                    <tr key={`${r.actividadId}|${r.partida}`} style={{ borderBottom: `1px solid ${C.grid}` }}>
                      <td style={{ padding: "3px 6px" }}>{nombreActividad(r.actividadId)}</td>
                      <td style={{ padding: "3px 6px" }}>{nombrePartida(r.partida)}</td>
                      <td style={{ padding: "3px 6px", textAlign: "right" }}>{fmt(r.antes)} %</td>
                      <td style={{ padding: "3px 6px", textAlign: "right", fontWeight: 600 }}>{fmt(r.despues)} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {reparto.length > 30 && <div style={{ fontSize: 13 }}>… y {reparto.length - 30} más</div>}
              <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>
                Se aplica en el paso 2 «Partidas de las actividades» (o en la ficha, «Repartir esta partida por sus elementos»), después de quitar los vínculos y actualizar las cantidades.
              </span>
            </div>
          )}

          {cambianDatos.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                4. {cambianDatos.length} partida(s) tienen elementos que cambiaron de datos con el mismo IFCGUID
              </div>
              <ul style={{ margin: "2px 0", paddingLeft: 18, fontSize: 13 }}>
                {cambianDatos.slice(0, 15).map((d) => (
                  <li key={d.itemId}>
                    <button
                      type="button"
                      onClick={() => onSeleccionar(d.guids)}
                      style={{ border: "none", background: "none", color: C.header, cursor: "pointer", padding: 0, font: "inherit", textAlign: "left" }}
                      title="Ver esos elementos en el visor"
                    >
                      {nombrePartida(d.itemId)}
                    </button>
                    : {d.cambios.map((c) => `${c.elementos} elemento(s) ${c.columna}: ${c.antes} → ${c.ahora}`).join(" · ")}
                  </li>
                ))}
                {cambianDatos.length > 15 && <li>… y {cambianDatos.length - 15} más</li>}
              </ul>
              <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>
                Por ejemplo, muros que ahora son columnas: revise si siguen siendo de esa partida. En el Presupuesto, «Modelo BIM» del panel → «⚖ Actualizar cantidades y datos» guarda los datos nuevos, o
                desvincúlelos y vincule los correctos.
              </span>
            </div>
          )}

          {api.marcarModeloRevisado && (
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" style={{ ...acceptButton, opacity: ocupado ? 0.6 : 1 }} disabled={!!ocupado} onClick={() => void marcar(false)} title="Registra esta versión como revisada; lo que no hayas cambiado queda como está.">
                Dar por revisada esta versión
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
