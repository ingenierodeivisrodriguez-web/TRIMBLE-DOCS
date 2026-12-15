"use client";

// Configuration (project administrators): the project's short code and who else, besides the
// administrators, creates points and uploads photos; the floors' plans; old photos; and the model data
// of the elements linked in the Presupuesto with each model's discipline (curva S, fase 2).

import { useEffect, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { normalizarSegmento } from "../../lib/inspeccion-360/codigos";
import type { ConfigI360, PuntoVista } from "../../lib/inspeccion-360/types";
import type { ViewerAPI } from "trimble-connect-workspace-api";
import PlanosPisos from "./PlanosPisos";
import FotosAntiguas from "./FotosAntiguas";
import DatosModelo from "./DatosModelo";
import type { LectorModelo } from "./modeloVisor";

export type PestanaConfig = "proyecto" | "planos" | "fotos" | "modelo";

const ETIQUETA_PESTANA: Record<PestanaConfig, string> = {
  proyecto: "Proyecto, editores e inspectores",
  planos: "Planos de los pisos",
  fotos: "Fotos antiguas",
  modelo: "Datos del modelo",
};
import { acceptButton, baseInput, labelStyle, linkButton, message, Notice } from "../presupuesto/ui";

export default function ConfigInspeccion({
  api,
  config,
  hayPuntos,
  alGuardar,
  alCerrar,
  esAdmin = true,
  pestanaInicial = "proyecto",
  puntos = [],
  viewer,
  lector,
  alPedirClicModelo,
  alCancelarClicModelo,
  alCambiarPlanos,
  alCambiarPisos,
}: {
  api: I360Api;
  config: ConfigI360;
  hayPuntos: boolean;
  alGuardar: (c: ConfigI360) => void;
  alCerrar: () => void;
  /** Only administrators see step 1 (the project); editors see the floors' plans. */
  esAdmin?: boolean;
  pestanaInicial?: PestanaConfig;
  puntos?: PuntoVista[];
  viewer?: ViewerAPI;
  /** The panel's reader of the loaded models (where each GUID is), reused by «Leer datos del modelo». */
  lector?: LectorModelo;
  alPedirClicModelo?: () => Promise<{ x: number; y: number; z: number } | null>;
  alCancelarClicModelo?: () => void;
  alCambiarPlanos?: () => void;
  /** A floor was renamed or removed (the panel reads the points again). */
  alCambiarPisos?: () => void;
}) {
  const [pestana, setPestana] = useState<PestanaConfig>(esAdmin || pestanaInicial === "modelo" ? pestanaInicial : "planos");
  const [codigo, setCodigo] = useState(config.codigoProyecto ?? "");
  const [editores, setEditores] = useState<string[]>(config.editores);
  const [inspectores, setInspectores] = useState<string[]>(config.inspectores ?? []);
  const [miembros, setMiembros] = useState<{ id: string; nombre: string }[] | null>(null);
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const fijo = Boolean(config.codigoProyecto) && hayPuntos;

  useEffect(() => {
    api.miembros().then(setMiembros, (err) => setError(message(err)));
  }, [api]);

  async function guardar() {
    setGuardando(true);
    setError("");
    try {
      alGuardar(await api.guardarConfig({ codigoProyecto: normalizarSegmento(codigo) || null, editores, inspectores, version: config.version }));
    } catch (err) {
      setError(message(err));
      setGuardando(false);
    }
  }

  return (
    <div style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, padding: 10, marginTop: 8, background: "#fbfcfe" }}>
      <b style={{ fontSize: 13 }}>Configuración inicial de Inspección 360°</b>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
        {(esAdmin ? (["proyecto", "planos", "fotos", "modelo"] as const) : (["planos", "modelo"] as const)).map((p, i) => (
          <button
            key={p}
            onClick={() => setPestana(p)}
            style={{ ...linkButton, fontSize: 12, padding: "4px 10px", border: "1px solid var(--tc-gray-300)", ...(pestana === p ? { background: "#263238", color: "#fff", borderColor: "#263238" } : {}) }}
          >
            {esAdmin ? `${i + 1}. ` : ""}{ETIQUETA_PESTANA[p]}
          </button>
        ))}
      </div>
      {pestana === "planos" && (
        <>
          <PlanosPisos api={api} puntos={puntos} viewer={viewer} puedeEditar alPedirClicModelo={alPedirClicModelo} alCancelarClicModelo={alCancelarClicModelo} alCambiar={alCambiarPlanos} alCambiarPisos={alCambiarPisos} />
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button style={linkButton} onClick={alCerrar}>Cerrar</button>
          </div>
        </>
      )}
      {pestana === "fotos" && esAdmin && (
        <>
          <FotosAntiguas api={api} />
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button style={linkButton} onClick={alCerrar}>Cerrar</button>
          </div>
        </>
      )}
      {pestana === "modelo" && (
        <>
          <DatosModelo api={api} viewer={viewer} lector={lector} />
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
            <button style={linkButton} onClick={alCerrar}>Cerrar</button>
          </div>
        </>
      )}
      {pestana === "proyecto" && (<>
      <label style={{ ...labelStyle, marginTop: 8 }}>Código del proyecto (2 a 6 letras o números)</label>
      <input value={codigo} onChange={(e) => setCodigo(e.target.value)} disabled={fijo} placeholder="MAL" maxLength={12} style={{ ...baseInput, width: 120 }} />
      <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "4px 0 0" }}>
        {fijo ? "Ya está en los códigos de los puntos: no se puede cambiar." : "Es el comienzo de todos los códigos de punto: MAL-TR1-P05-APT501-C01."}
      </p>
      <label style={{ ...labelStyle, marginTop: 10 }}>Editores (crean puntos y suben fotos, además de los administradores)</label>
      {!miembros && !error && <p style={{ fontSize: 12 }}>Cargando el equipo del proyecto…</p>}
      {miembros && (
        <div style={{ maxHeight: 180, overflow: "auto", border: "1px solid var(--tc-gray-200)", borderRadius: 4, padding: 6 }}>
          {miembros.map((m) => (
            <label key={m.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, padding: "2px 0" }}>
              <input type="checkbox" checked={editores.includes(m.id)} onChange={(e) => setEditores((l) => (e.target.checked ? [...l, m.id] : l.filter((x) => x !== m.id)))} />
              {m.nombre}
            </label>
          ))}
        </div>
      )}
      <label style={{ ...labelStyle, marginTop: 10 }}>Inspectores (validan las fotos y el estado de los elementos, además de los administradores)</label>
      <p style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "0 0 4px" }}>
        Primero se valida la foto; solo desde una foto validada se acepta o corrige el estado de sus elementos, y solo esos estados cuentan en los cortes de la programación.
      </p>
      {miembros && (
        <div style={{ maxHeight: 180, overflow: "auto", border: "1px solid var(--tc-gray-200)", borderRadius: 4, padding: 6 }}>
          {miembros.map((m) => (
            <label key={m.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5, padding: "2px 0" }}>
              <input type="checkbox" checked={inspectores.includes(m.id)} onChange={(e) => setInspectores((l) => (e.target.checked ? [...l, m.id] : l.filter((x) => x !== m.id)))} />
              {m.nombre}
            </label>
          ))}
        </div>
      )}
      {error && <Notice kind="error" style={{ marginTop: 8 }}>{error}</Notice>}
      <div style={{ display: "flex", gap: 8, marginTop: 10, justifyContent: "flex-end" }}>
        <button style={linkButton} onClick={alCerrar} disabled={guardando}>Cerrar</button>
        <button style={{ ...acceptButton, padding: "6px 14px", fontSize: 13 }} onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar"}</button>
      </div>
      </>)}
    </div>
  );
}
