"use client";

// ⚙ › Datos del modelo (curva S, fase 2, 09-12-2026): the 3D viewer reads, in batches, what each element
// linked to partidas in the Presupuesto is (IFC class, name, type, height) and the server gives it its
// floor from the floors' reference elements; each model gets its discipline (suggested by the file name,
// chosen by a person). Nothing is written in the models.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ModelSpec, ViewerAPI } from "trimble-connect-workspace-api";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { DISCIPLINAS, type DatosModeloResponse, type Disciplina, MAX_TANDA, NOMBRE_DISCIPLINA, type ResultadoLectura, sugerirDisciplina } from "../../lib/inspeccion-360/datosModelo";
import { fmtFecha } from "../../lib/inspeccion-360/fechas";
import { acceptButton, baseInput, linkButton, message, Notice } from "../presupuesto/ui";
import { cargarModelos, LectorModelo, leerDatosDeElementos } from "./modeloVisor";

const n0 = (x: number) => x.toLocaleString("es-CO");

interface ResultadoVista extends ResultadoLectura {
  noEncontrados: number;
  sinCargar: Map<string, number>;
}

export default function DatosModelo({ api, viewer, lector }: { api: I360Api; viewer?: ViewerAPI; lector?: LectorModelo }) {
  const [propio] = useState(() => lector ?? new LectorModelo());
  const [datos, setDatos] = useState<DatosModeloResponse | null>(null);
  const [error, setError] = useState("");
  const [trabajando, setTrabajando] = useState("");
  const [resultado, setResultado] = useState<ResultadoVista | null>(null);
  const [aviso, setAviso] = useState("");
  // The discipline chosen on screen for each model (not saved yet).
  const [elegidas, setElegidas] = useState<Record<string, Disciplina | "">>({});
  // The models' file names as the viewer's file tree knows them (for those never read).
  const [nombresVisor, setNombresVisor] = useState<Map<string, string>>(new Map());

  const recargar = useCallback(async () => {
    setError("");
    try {
      setDatos(await api.datosModelo());
    } catch (err) {
      setError(message(err));
    }
  }, [api]);

  useEffect(() => {
    recargar();
  }, [recargar]);

  useEffect(() => {
    if (!viewer) return;
    viewer
      .getModels()
      .then((specs) => {
        const m = new Map<string, string>();
        for (const s of (specs ?? []) as ModelSpec[]) if (s.name) m.set(s.id, s.name);
        setNombresVisor(m);
      })
      .catch(() => {});
  }, [viewer]);

  const nombreDe = useCallback((modelId: string, guardado = "") => guardado || nombresVisor.get(modelId) || "", [nombresVisor]);

  // Each model with the name, the discipline in force and what the screen shows.
  const filas = useMemo(
    () =>
      (datos?.modelos ?? []).map((m) => {
        const nombre = nombreDe(m.modelId, m.nombre);
        const sugerida = m.sugerida ?? (nombre ? sugerirDisciplina(nombre) : null);
        const enPantalla = m.modelId in elegidas ? elegidas[m.modelId] : (m.disciplina ?? sugerida ?? "");
        return { ...m, nombre, sugerida, enPantalla, cambia: !!enPantalla && enPantalla !== m.disciplina };
      }),
    [datos, elegidas, nombreDe],
  );
  const porGuardar = filas.filter((f) => f.cambia);

  async function guardarDisciplinas() {
    setTrabajando("Guardando las disciplinas…");
    setError("");
    setAviso("");
    setResultado(null);
    try {
      const r = await api.guardarDisciplinas(porGuardar.map((f) => ({ modelId: f.modelId, nombre: f.nombre, disciplina: f.enPantalla as Disciplina, version: f.version })));
      setElegidas({});
      setAviso(r.guardados === 1 ? "Se guardó la disciplina de 1 modelo." : `Se guardó la disciplina de ${r.guardados} modelos.`);
      await recargar();
    } catch (err) {
      setError(message(err));
      await recargar();
    } finally {
      setTrabajando("");
    }
  }

  /** Reads the linked elements from the loaded models (or only those of `soloModelos`, after loading them) and saves them in batches. */
  async function leer(soloModelos?: string[]) {
    if (!viewer || !datos) return;
    setError("");
    setAviso("");
    setResultado(null);
    try {
      if (soloModelos?.length) {
        const fallidos = await cargarModelos(viewer, soloModelos, new Map(), setTrabajando);
        if (fallidos.length) setAviso(`No se pudieron cargar ${fallidos.length} modelo(s) en el visor: ${fallidos.map((id) => nombreDe(id) || id).join(", ")}.`);
      }
      const refs = soloModelos?.length ? datos.vinculados.filter((r) => soloModelos.includes(r.modelId)) : datos.vinculados;
      setTrabajando("Buscando los elementos vinculados en el modelo…");
      const l = await leerDatosDeElementos(viewer, propio, refs, setTrabajando);
      const total: ResultadoVista = { guardados: 0, nuevos: 0, cambiados: 0, cambiosPiso: 0, iguales: 0, sinPiso: 0, noEncontrados: l.noEncontrados, sinCargar: l.sinCargar };
      for (let i = 0; i < l.datos.length; i += MAX_TANDA) {
        setTrabajando(`Guardando los datos: ${Math.round((i / l.datos.length) * 100)} %`);
        const r = await api.guardarDatosModelo(l.datos.slice(i, i + MAX_TANDA));
        for (const k of ["guardados", "nuevos", "cambiados", "cambiosPiso", "iguales", "sinPiso"] as const) total[k] += r[k];
      }
      setResultado(total);
      await recargar();
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  async function actualizarPisos() {
    setTrabajando("Actualizando los pisos…");
    setError("");
    setAviso("");
    setResultado(null);
    try {
      const r = await api.actualizarPisosModelo();
      setAviso(`Se actualizó el piso de ${n0(r.actualizados)} elemento(s).`);
      await recargar();
    } catch (err) {
      setError(message(err));
    } finally {
      setTrabajando("");
    }
  }

  const ocupado = !!trabajando;
  const celda = { padding: "4px 6px", borderBottom: "1px solid var(--tc-gray-200)", fontSize: 12 } as const;

  return (
    <div style={{ marginTop: 8 }}>
      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "0 0 8px" }}>
        Para la curva S por disciplina, piso, categoría y familia. El visor lee de cada elemento vinculado a partidas del Presupuesto su clase IFC, nombre, tipo (familia) y altura; el piso sale de los
        elementos de referencia de los pisos. Nada se escribe en el modelo.
      </p>
      {!datos && !error && <p style={{ fontSize: 12 }}>Cargando…</p>}
      {datos && (
        <>
          {datos.aviso && <Notice kind="info">{datos.aviso}</Notice>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", fontSize: 12.5, margin: "6px 0" }}>
            <span>
              <b>{n0(datos.vinculados.length)}</b> elementos vinculados
            </span>
            <span>
              <b>{n0(datos.leidos)}</b> leídos
            </span>
            {datos.faltan > 0 && (
              <span style={{ color: "#b26a00" }}>
                <b>{n0(datos.faltan)}</b> por leer
              </span>
            )}
            {datos.sinPiso > 0 && (
              <span title="Ningún piso de referencia los contiene: quedan «Sin piso» en la curva S.">
                <b>{n0(datos.sinPiso)}</b> sin piso
              </span>
            )}
            <button style={{ ...linkButton, marginLeft: "auto" }} onClick={recargar} disabled={ocupado} title="Leer otra vez el resumen">
              ↻
            </button>
          </div>
          {datos.pisosConReferencia === 0 && datos.vinculados.length > 0 && (
            <Notice kind="warning" style={{ marginBottom: 6 }}>
              Ningún piso tiene elemento de referencia: todos los elementos quedarán «Sin piso». Elíjalo en «Planos de los pisos» (🎯 Elemento del piso) y vuelva a leer.
            </Notice>
          )}
          {datos.desactualizados > 0 && (
            <Notice kind="warning" style={{ marginBottom: 6 }}>
              {n0(datos.desactualizados)} elemento(s) tienen un piso distinto al que dan hoy los pisos de referencia (se renombró o quitó un piso, o cambió su elemento de referencia).{" "}
              {datos.puedeEditar && (
                <button style={{ ...linkButton, fontWeight: 600 }} onClick={actualizarPisos} disabled={ocupado}>
                  Actualizar pisos
                </button>
              )}
            </Notice>
          )}
          {datos.puedeEditar && viewer && datos.vinculados.length > 0 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
              <button
                style={{ ...acceptButton, padding: "6px 12px", fontSize: 12.5 }}
                onClick={() => leer()}
                disabled={ocupado}
                title="Lee de los modelos cargados en el visor la clase, el nombre, el tipo y la altura de cada elemento vinculado, y los guarda por tandas. Leer otra vez actualiza lo que cambió en el modelo."
              >
                Leer datos del modelo
              </button>
              {trabajando && <span style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>{trabajando}</span>}
            </div>
          )}
          {datos.puedeEditar && !viewer && datos.vinculados.length > 0 && (
            <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>El botón «Leer datos del modelo» está en el panel de Inspección 360° dentro del visor 3D.</p>
          )}
          {!viewer && trabajando && <p style={{ fontSize: 12, color: "var(--tc-gray-500)" }}>{trabajando}</p>}
          {resultado && (
            <Notice kind={resultado.guardados ? "info" : "warning"} style={{ marginBottom: 6 }}>
              {resultado.guardados ? (
                <>
                  Se leyeron <b>{n0(resultado.guardados)}</b> elementos: {n0(resultado.nuevos)} nuevos, {n0(resultado.cambiados)} cambiaron en el modelo
                  {resultado.cambiosPiso ? ` (${n0(resultado.cambiosPiso)} de piso)` : ""} y {n0(resultado.iguales)} siguen iguales.
                  {resultado.sinPiso ? ` ${n0(resultado.sinPiso)} quedaron sin piso.` : ""}
                </>
              ) : (
                "No se leyó ningún elemento."
              )}
              {resultado.noEncontrados > 0 && ` ${n0(resultado.noEncontrados)} no se encontraron en los modelos cargados (¿otra versión del modelo?).`}
              {resultado.sinCargar.size > 0 && (
                <div style={{ marginTop: 4 }}>
                  Faltan por cargar en el visor:{" "}
                  {[...resultado.sinCargar].map(([id, n]) => `${nombreDe(id) || `modelo ${id.slice(0, 8)}…`} (${n0(n)})`).join(", ")}.{" "}
                  <button style={{ ...linkButton, fontWeight: 600 }} onClick={() => leer([...resultado.sinCargar.keys()])} disabled={ocupado}>
                    Cargarlos y leer
                  </button>
                </div>
              )}
            </Notice>
          )}
          {datos.modelos.length > 0 && (
            <>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 6 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--tc-gray-500)" }}>
                    <th style={celda}>Modelo</th>
                    <th style={celda}>Disciplina</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.modelId}>
                      <td style={{ ...celda, wordBreak: "break-word" }} title={f.nombre || f.modelId}>
                        {f.nombre || <span style={{ color: "var(--tc-gray-500)" }}>Modelo {f.modelId.slice(0, 8)}… (sin leer)</span>}
                        <div style={{ fontSize: 11, color: "var(--tc-gray-500)" }} title="Elementos del modelo vinculados a partidas del Presupuesto y cuántos se leyeron">
                          {n0(f.leidos)} de {n0(f.vinculados)} leídos
                          {f.leidos > 0 && ` · ${n0(f.sinPiso)} sin piso`}
                          {f.leido && ` · ${fmtFecha(f.leido)}`}
                        </div>
                      </td>
                      <td style={celda}>
                        <select
                          value={f.enPantalla}
                          disabled={!datos.puedeEditar || ocupado}
                          onChange={(e) => setElegidas((x) => ({ ...x, [f.modelId]: e.target.value as Disciplina | "" }))}
                          style={{ ...baseInput, padding: "2px 4px", fontSize: 12, width: "auto", background: f.cambia ? "#fff8e1" : undefined }}
                        >
                          <option value="">— Elija —</option>
                          {DISCIPLINAS.map((d) => (
                            <option key={d} value={d}>
                              {d} · {NOMBRE_DISCIPLINA[d]}
                            </option>
                          ))}
                        </select>
                        {!f.disciplina && f.sugerida && f.enPantalla === f.sugerida && <span style={{ fontSize: 11, color: "#b26a00", marginLeft: 4 }} title="Sugerida por el nombre del archivo: guárdela si es correcta.">sugerida</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {datos.puedeEditar && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", marginTop: 8 }}>
                  {porGuardar.length > 0 && <span style={{ fontSize: 12, color: "#b26a00" }}>{porGuardar.length === 1 ? "1 modelo con disciplina sin guardar" : `${porGuardar.length} modelos con disciplina sin guardar`}</span>}
                  <button style={{ ...acceptButton, padding: "6px 12px", fontSize: 12.5 }} onClick={guardarDisciplinas} disabled={ocupado || !porGuardar.length}>
                    Guardar disciplinas
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {aviso && <Notice kind="info" style={{ marginTop: 8 }}>{aviso}</Notice>}
      {error && <Notice kind="error" style={{ marginTop: 8 }}>{error}</Notice>}
    </div>
  );
}
