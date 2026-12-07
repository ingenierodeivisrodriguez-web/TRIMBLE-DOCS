"use client";

// «Unidades constructivas» in ⚙ › «Planos de los pisos» (owner's correction of 07-12-2026, bloques 12 and
// 13): the project's phases, stages, stretches or sectors, above the towers (unit › tower › floor). Two
// parts: the units (type, name, sigla, order) and the towers (each code's name, sigla and unit). Towers
// without floors yet can be added (and removed if added by mistake). Only editors change them; the rest
// see them. Nothing is deleted.

import { useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import type { TorreVista, UnidadesYTorres, UnidadVista } from "../../lib/inspeccion-360/service";
import {
  type DatosTorre,
  type DatosUnidad,
  etiquetaUnidad,
  MAX_NOMBRE_TORRE,
  MAX_NOMBRE_UNIDAD,
  MAX_ORDEN_UNIDAD,
  MAX_SIGLA,
  NOMBRE_TIPO_UNIDAD,
  normalizarSigla,
  sugerenciaSiglaTorre,
  sugerenciaTorre,
  sugerenciaUnidad,
  TIPOS_UNIDAD,
  type TipoUnidad,
  unidadDeTorre,
} from "../../lib/inspeccion-360/unidades";
import { baseInput, linkButton, message, Notice } from "../presupuesto/ui";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const botonAzul: React.CSSProperties = { ...boton, border: "1px solid #0063A3", color: "#0063A3" };
const botonQuitar: React.CSSProperties = { ...boton, padding: "3px 6px", color: "#b3261e" };
const campo: React.CSSProperties = { ...baseInput, fontSize: 12, padding: "3px 6px", height: 26 };
const subtitulo: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#3b4b57", margin: "10px 0 1px" };
const ayuda: React.CSSProperties = { fontSize: 11.5, color: "var(--tc-gray-500)", margin: "1px 0 4px" };
const titulos: React.CSSProperties = { display: "flex", gap: 5, fontSize: 10.5, fontWeight: 600, color: "var(--tc-gray-500)", textTransform: "uppercase", letterSpacing: 0.3, margin: "4px 0 2px" };
const chipSinUnidad: React.CSSProperties = { fontSize: 10.5, color: "#7a4f00", background: "#fdf1d6", border: "1px solid #f0cf8a", borderRadius: 4, padding: "0 5px", whiteSpace: "nowrap" };
// Column widths shared by the titles and the fields.
const W = { tipo: 80, sigla: 64, orden: 48, codigo: 60, unidad: 130, accion: 62 };
const CODIGO_TORRE = /^[A-Z0-9]{2,6}$/;
const igualUnidad = (a: DatosUnidad, b: DatosUnidad) => a.tipo === b.tipo && a.nombre.trim() === b.nombre && normalizarSigla(a.sigla) === b.sigla && a.orden === b.orden;
const igualTorre = (a: DatosTorre, b: DatosTorre) => a.nombre.trim() === b.nombre && normalizarSigla(a.sigla) === b.sigla && a.unidad === b.unidad;
const porCodigo = (a: string, b: string) => a.localeCompare(b, "es", { numeric: true });

/** Type, name, sigla and order of a unit (the same fields to create and to change one). */
function CamposUnidad({ d, poner, etiqueta }: { d: DatosUnidad; poner: (c: Partial<DatosUnidad>) => void; etiqueta: string }) {
  return (
    <>
      <select aria-label={`Tipo de ${etiqueta}`} value={d.tipo} onChange={(e) => poner({ tipo: e.target.value as TipoUnidad })} style={{ ...campo, width: W.tipo }}>
        {TIPOS_UNIDAD.map((x) => (
          <option key={x} value={x}>
            {NOMBRE_TIPO_UNIDAD[x]}
          </option>
        ))}
      </select>
      <input aria-label={`Nombre de ${etiqueta}`} value={d.nombre} maxLength={MAX_NOMBRE_UNIDAD} onChange={(e) => poner({ nombre: e.target.value })} style={{ ...campo, flex: 1, minWidth: 0 }} />
      <input
        aria-label={`Sigla de ${etiqueta}`}
        title="Sigla de la unidad, escrita a mano (por ejemplo ET1)"
        placeholder="ET1"
        value={d.sigla}
        maxLength={MAX_SIGLA}
        onChange={(e) => poner({ sigla: normalizarSigla(e.target.value) })}
        style={{ ...campo, width: W.sigla, fontWeight: 600 }}
      />
      <input
        aria-label={`Orden de ${etiqueta}`}
        title="Orden en las listas (menor primero)"
        type="number"
        min={0}
        max={MAX_ORDEN_UNIDAD}
        step={1}
        value={d.orden}
        onChange={(e) => poner({ orden: Math.trunc(Number(e.target.value) || 0) })}
        style={{ ...campo, width: W.orden, fontVariantNumeric: "tabular-nums" }}
      />
    </>
  );
}

/** Name, sigla and unit of a tower (the same fields to add and to change one). */
function CamposTorre({ d, poner, codigo, unidades }: { d: DatosTorre; poner: (c: Partial<DatosTorre>) => void; codigo: string; unidades: UnidadVista[] }) {
  return (
    <>
      <input aria-label={`Nombre de la torre ${codigo}`} value={d.nombre} maxLength={MAX_NOMBRE_TORRE} onChange={(e) => poner({ nombre: e.target.value })} style={{ ...campo, flex: "1 1 100px", minWidth: 90 }} />
      <input
        aria-label={`Sigla de la torre ${codigo}`}
        title="Sigla de la torre, escrita a mano (por ejemplo T3); el código no cambia"
        placeholder="T1"
        value={d.sigla}
        maxLength={MAX_SIGLA}
        onChange={(e) => poner({ sigla: normalizarSigla(e.target.value) })}
        style={{ ...campo, width: W.sigla, fontWeight: 600 }}
      />
      <select aria-label={`Unidad constructiva de la torre ${codigo}`} value={d.unidad ?? ""} onChange={(e) => poner({ unidad: e.target.value || null })} style={{ ...campo, flex: `1 1 ${W.unidad}px`, minWidth: 100, width: "auto" }}>
        <option value="">Sin unidad</option>
        {unidades.map((u) => (
          <option key={u.clave} value={u.clave}>
            {etiquetaUnidad(u)}
          </option>
        ))}
      </select>
    </>
  );
}

export default function UnidadesConstructivas({
  api,
  torres,
  datos,
  error,
  puedeEditar,
  alCambiar,
}: {
  api: I360Api;
  /** The tower codes of the project's floors. */
  torres: string[];
  /** null: they could not be read (bloque 12 not run); `error` says why. */
  datos: UnidadesYTorres | null;
  error: string;
  puedeEditar: boolean;
  /** A unit or tower was saved or removed (the parent reads them again). */
  alCambiar: () => Promise<void> | void;
}) {
  const [borradores, setBorradores] = useState<Map<string, DatosUnidad>>(new Map());
  const [borradoresTorre, setBorradoresTorre] = useState<Map<string, DatosTorre>>(new Map());
  const [nueva, setNueva] = useState<DatosUnidad | null>(null);
  const [nuevaTorre, setNuevaTorre] = useState<(DatosTorre & { torre: string }) | null>(null);
  const [guardando, setGuardando] = useState("");
  const [quitando, setQuitando] = useState("");
  const [fallo, setFallo] = useState<{ donde: string; texto: string } | null>(null);

  if (datos === null)
    return (
      <Notice kind="warning" style={{ margin: "6px 0 10px" }}>
        Para agrupar las torres por unidad constructiva (etapa, fase, tramo), ejecute otra vez el SQL de Inspección 360° en Supabase (bloques 12 y 13).{error ? ` (${error})` : ""}
      </Notice>
    );
  const { unidades } = datos;
  const conPisos = new Set(torres);
  const torreDe = (t: string): TorreVista | null => datos.torres.find((x) => x.torre === t) ?? null;
  // Every tower: those of the floors and those added without floors yet.
  const codigos = [...new Set([...torres, ...datos.torres.map((t) => t.torre)])].sort(porCodigo);
  const torresDeUnidad = (clave: string) => codigos.filter((t) => unidadDeTorre(torreDe(t), unidades) === clave);
  if (!codigos.length && !puedeEditar) return null;

  // Only the row just saved drops its draft: the other rows keep what the person changed and has not saved yet.
  const sinBorrador = <K,>(m: Map<K, unknown>, k: K) => {
    const n = new Map(m);
    n.delete(k);
    return n as never;
  };
  async function trabajar(donde: string, accion: () => Promise<unknown>, hecho?: () => void) {
    setGuardando(donde);
    setFallo(null);
    try {
      await accion();
      hecho?.();
      await alCambiar();
      return true;
    } catch (err) {
      setFallo({ donde, texto: message(err) });
      return false;
    } finally {
      setGuardando("");
    }
  }
  const limpioU = (d: DatosUnidad): DatosUnidad => ({ ...d, nombre: d.nombre.trim(), sigla: normalizarSigla(d.sigla) });
  const limpioT = (d: DatosTorre): DatosTorre => ({ nombre: d.nombre.trim(), sigla: normalizarSigla(d.sigla), unidad: d.unidad });
  const crear = (d: DatosUnidad) => trabajar("nueva", () => api.guardarUnidad(null, limpioU(d), 0), () => setNueva(null));
  const guardarUnidad = (u: UnidadVista, d: DatosUnidad) => trabajar(u.clave, () => api.guardarUnidad(u.clave, limpioU(d), u.version), () => setBorradores((m) => sinBorrador(m, u.clave)));
  const quitarUnidad = (u: UnidadVista) =>
    trabajar(u.clave, () => api.quitarUnidad(u.clave, u.version, "Quitada desde la configuración"), () => {
      setBorradores((m) => sinBorrador(m, u.clave));
      setQuitando("");
    });
  const guardarTorre = (t: string, d: DatosTorre) => trabajar(`t:${t}`, () => api.guardarTorre(t, limpioT(d), torreDe(t)?.version ?? 0), () => setBorradoresTorre((m) => sinBorrador(m, t)));
  const quitarTorre = (t: TorreVista) =>
    trabajar(`t:${t.torre}`, () => api.quitarTorre(t.torre, t.version, "Agregada por error (sin pisos)"), () => {
      setBorradoresTorre((m) => sinBorrador(m, t.torre));
      setQuitando("");
    });
  function agregarTorre(n: DatosTorre & { torre: string }) {
    const codigo = normalizarSigla(n.torre);
    if (!CODIGO_TORRE.test(codigo)) return setFallo({ donde: "nueva-torre", texto: "Código de la torre: de 2 a 6 letras o números, sin espacios (por ejemplo TR5)." });
    if (codigos.includes(codigo)) return setFallo({ donde: "nueva-torre", texto: `La torre ${codigo} ya está en la lista.` });
    trabajar("nueva-torre", () => api.guardarTorre(codigo, limpioT(n), 0), () => setNuevaTorre(null));
  }
  const mensaje = (donde: string, margen = 0) =>
    fallo?.donde === donde && (
      <div style={{ fontSize: 11.5, color: "#b3261e", margin: `3px 0 0 ${margen}px` }} role="alert">
        {fallo.texto}
      </div>
    );

  return (
    <div style={{ margin: "6px 0 12px", padding: 8, border: "1px solid var(--tc-gray-300)", borderRadius: 4, background: "#fafbfc" }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1d2b36" }}>Unidades constructivas</div>
      <div style={ayuda}>
        Las fases, etapas, tramos o sectores del proyecto. Cada unidad agrupa una o varias torres, y las listas van <b>Unidad › Torre › Piso</b>.
      </div>

      {/* ------------------------------------------------ the units */}
      {unidades.length === 0 && !nueva && <div style={{ fontSize: 12, color: "var(--tc-gray-500)", padding: "2px 0 4px" }}>Todavía no hay unidades constructivas.</div>}
      {puedeEditar && (unidades.length > 0 || nueva) && (
        <div style={titulos} aria-hidden="true">
          <span style={{ width: W.tipo }}>Tipo</span>
          <span style={{ flex: 1 }}>Nombre</span>
          <span style={{ width: W.sigla }}>Sigla</span>
          <span style={{ width: W.orden }}>Orden</span>
          <span style={{ width: W.accion }} />
        </div>
      )}
      {unidades.map((u) => {
        const base: DatosUnidad = { tipo: u.tipo, nombre: u.nombre, sigla: u.sigla, orden: u.orden };
        const d = borradores.get(u.clave) ?? base;
        const cambiado = !igualUnidad(d, base);
        const suyas = torresDeUnidad(u.clave);
        const nombres = suyas
          .map((t) => {
            const x = torreDe(t);
            return x?.nombre ? `${x.nombre}${x.sigla ? ` · ${x.sigla}` : ""} (${t})` : t;
          })
          .join(", ");
        return (
          <div key={u.clave} style={{ padding: "4px 0", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              {puedeEditar ? (
                <>
                  <CamposUnidad d={d} poner={(c) => setBorradores((m) => new Map(m).set(u.clave, { ...d, ...c }))} etiqueta={`la unidad ${u.nombre}`} />
                  <span style={{ width: W.accion, display: "flex" }}>
                    {cambiado ? (
                      <button style={botonAzul} disabled={guardando === u.clave || !d.nombre.trim()} onClick={() => guardarUnidad(u, d)}>
                        {guardando === u.clave ? "Guardando…" : "Guardar"}
                      </button>
                    ) : (
                      <button style={botonQuitar} title="Quitar la unidad: sus torres quedan sin unidad (queda en el historial)" aria-label={`Quitar la unidad ${u.nombre}`} onClick={() => setQuitando(u.clave)}>
                        ×
                      </button>
                    )}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 12, flex: 1 }}>
                  <b>{u.nombre}</b>
                  {u.sigla ? ` · ${u.sigla}` : ""} · {NOMBRE_TIPO_UNIDAD[u.tipo]}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "2px 0 0 2px" }}>
              {suyas.length ? (
                <>
                  🏢 {suyas.length} torre{suyas.length === 1 ? "" : "s"}: {nombres}
                </>
              ) : (
                "Sin torres todavía: escójala en la torre, abajo."
              )}
            </div>
            {quitando === u.clave && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, margin: "4px 0 0" }}>
                <span style={{ flex: 1 }}>
                  ¿Quitar «{u.nombre}»?{suyas.length ? ` ${suyas.length === 1 ? "Su torre queda" : "Sus torres quedan"} sin unidad.` : ""}
                </span>
                <button style={{ ...boton, color: "#b3261e", border: "1px solid #b3261e" }} disabled={guardando === u.clave} onClick={() => quitarUnidad(u)}>
                  Quitar
                </button>
                <button style={boton} onClick={() => setQuitando("")}>
                  Cancelar
                </button>
              </div>
            )}
            {mensaje(u.clave)}
          </div>
        );
      })}
      {puedeEditar &&
        (nueva ? (
          <div style={{ padding: "5px 0 4px", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <CamposUnidad d={nueva} poner={(c) => setNueva({ ...nueva, ...c })} etiqueta="la nueva unidad" />
              <span style={{ width: W.accion }} />
            </div>
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 4 }}>
              <button style={botonAzul} disabled={guardando === "nueva" || !nueva.nombre.trim()} onClick={() => crear(nueva)}>
                {guardando === "nueva" ? "Creando…" : "Crear unidad"}
              </button>
              <button style={boton} onClick={() => setNueva(null)}>
                Cancelar
              </button>
            </div>
            {mensaje("nueva")}
          </div>
        ) : (
          <button style={{ ...boton, marginTop: 4 }} onClick={() => setNueva(sugerenciaUnidad(unidades))}>
            + Nueva unidad
          </button>
        ))}

      {/* ------------------------------------------------ the towers */}
      <div style={subtitulo}>Torres</div>
      <div style={ayuda}>Cada torre con su código (el de los puntos, no cambia), su nombre, su sigla y la unidad constructiva a la que pertenece.</div>
      {puedeEditar && (codigos.length > 0 || nuevaTorre) && (
        <div style={titulos} aria-hidden="true">
          <span style={{ width: W.codigo }}>Código</span>
          <span style={{ flex: "1 1 100px" }}>Nombre</span>
          <span style={{ width: W.sigla }}>Sigla</span>
          <span style={{ flex: `1 1 ${W.unidad}px` }}>Unidad</span>
          <span style={{ width: W.accion }} />
        </div>
      )}
      {codigos.map((t) => {
        const actual = torreDe(t);
        const base: DatosTorre = actual
          ? { nombre: actual.nombre, sigla: actual.sigla, unidad: unidadDeTorre(actual, unidades) }
          : { nombre: sugerenciaTorre(t), sigla: sugerenciaSiglaTorre(t), unidad: null };
        const d = borradoresTorre.get(t) ?? base;
        const cambiado = !actual || !igualTorre(d, base);
        const unidad = unidades.find((u) => u.clave === base.unidad);
        const sinPisos = !conPisos.has(t);
        return (
          <div key={t} style={{ padding: "4px 0", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, width: W.codigo, color: "#1d2b36" }} title="Código de la torre en los códigos de los puntos (no cambia)">
                {t}
              </span>
              {puedeEditar ? (
                <>
                  <CamposTorre d={d} poner={(c) => setBorradoresTorre((m) => new Map(m).set(t, { ...d, ...c }))} codigo={t} unidades={unidades} />
                  <span style={{ width: W.accion, display: "flex" }}>
                    {cambiado ? (
                      <button style={botonAzul} disabled={guardando === `t:${t}` || !d.nombre.trim()} onClick={() => guardarTorre(t, d)}>
                        {guardando === `t:${t}` ? "Guardando…" : "Guardar"}
                      </button>
                    ) : (
                      sinPisos &&
                      actual && (
                        <button style={botonQuitar} title="Quitar esta torre (agregada sin pisos; queda en el historial)" aria-label={`Quitar la torre ${t}`} onClick={() => setQuitando(`t:${t}`)}>
                          ×
                        </button>
                      )
                    )}
                  </span>
                </>
              ) : (
                <span style={{ fontSize: 12, flex: 1 }}>
                  {actual?.nombre ?? t}
                  {actual?.sigla ? ` · ${actual.sigla}` : ""}
                  {unidad ? ` · ${etiquetaUnidad(unidad)}` : ""}
                </span>
              )}
              {!puedeEditar && !base.unidad && <span style={chipSinUnidad}>sin unidad</span>}
            </div>
            {sinPisos && <div style={{ fontSize: 11, color: "var(--tc-gray-500)", margin: `2px 0 0 ${W.codigo + 5}px` }}>Sin pisos todavía: agréguelos abajo con este código.</div>}
            {quitando === `t:${t}` && actual && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, margin: `4px 0 0 ${W.codigo + 5}px` }}>
                <span style={{ flex: 1 }}>¿Quitar la torre {t}? No tiene pisos.</span>
                <button style={{ ...boton, color: "#b3261e", border: "1px solid #b3261e" }} disabled={guardando === `t:${t}`} onClick={() => quitarTorre(actual)}>
                  Quitar
                </button>
                <button style={boton} onClick={() => setQuitando("")}>
                  Cancelar
                </button>
              </div>
            )}
            {mensaje(`t:${t}`, W.codigo + 5)}
          </div>
        );
      })}
      {puedeEditar &&
        (nuevaTorre ? (
          <div style={{ padding: "5px 0 4px", borderTop: "1px solid var(--tc-gray-100)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <input
                aria-label="Código de la nueva torre"
                title="Código de la torre: el que irá en los códigos de sus puntos (por ejemplo TR5)"
                placeholder="TR5"
                value={nuevaTorre.torre}
                maxLength={6}
                onChange={(e) => {
                  const torre = normalizarSigla(e.target.value).replace(/[^A-Z0-9]/g, "");
                  // While the person has not typed a name or sigla of their own, they follow the code.
                  const sigueNombre = nuevaTorre.nombre === "" || nuevaTorre.nombre === sugerenciaTorre(nuevaTorre.torre);
                  const sigueSigla = nuevaTorre.sigla === "" || nuevaTorre.sigla === sugerenciaSiglaTorre(nuevaTorre.torre);
                  setNuevaTorre({ ...nuevaTorre, torre, ...(sigueNombre ? { nombre: torre ? sugerenciaTorre(torre) : "" } : {}), ...(sigueSigla ? { sigla: sugerenciaSiglaTorre(torre) } : {}) });
                }}
                style={{ ...campo, width: W.codigo, fontWeight: 700 }}
              />
              <CamposTorre d={nuevaTorre} poner={(c) => setNuevaTorre({ ...nuevaTorre, ...c })} codigo="nueva" unidades={unidades} />
              <span style={{ width: W.accion }} />
            </div>
            <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 4 }}>
              <button style={botonAzul} disabled={guardando === "nueva-torre" || !nuevaTorre.torre || !nuevaTorre.nombre.trim()} onClick={() => agregarTorre(nuevaTorre)}>
                {guardando === "nueva-torre" ? "Agregando…" : "Agregar torre"}
              </button>
              <button
                style={boton}
                onClick={() => {
                  setNuevaTorre(null);
                  setFallo(null);
                }}
              >
                Cancelar
              </button>
            </div>
            {mensaje("nueva-torre")}
          </div>
        ) : (
          <button style={{ ...boton, marginTop: 4 }} onClick={() => setNuevaTorre({ torre: "", nombre: "", sigla: "", unidad: null })}>
            + Nueva torre
          </button>
        ))}
    </div>
  );
}
