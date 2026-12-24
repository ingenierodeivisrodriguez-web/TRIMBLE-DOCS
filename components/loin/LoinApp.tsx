"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import type { LoinApi } from "../../lib/loin/client";
import type { CamposModelo, CatalogoResponse, ConteosResponse, EstadoResponse, Parametro } from "../../lib/loin/types";
import { C, message, Notice } from "../presupuesto/ui";
import Auditorias from "./Auditorias";
import Catalogo from "./Catalogo";
import ConfigDialog from "./ConfigDialog";
import Disciplinas from "./Disciplinas";
import { linkBtn } from "./estilos";
import { Icono } from "./iconos";
import Matriz from "./Matriz";
import { useAngosto } from "./useAngosto";

type Pestana = "catalogo" | "elementos" | "matriz" | "auditorias";

/** "Requisitos BIM (LOIN)" in the project menu: the parameter catalog and the elements each discipline models. */
export default function LoinApp({ api, projectId, projectName }: { api: LoinApi; projectId: string; projectName: string }) {
  const [estado, setEstado] = useState<EstadoResponse | null>(null);
  const [catalogo, setCatalogo] = useState<CatalogoResponse | null>(null);
  const [error, setError] = useState("");
  const [pestana, setPestana] = useState<Pestana>("catalogo");
  /** The audits tab stays mounted once opened: its 3D viewer and an unsaved audit take minutes to get back. */
  const [conAuditorias, setConAuditorias] = useState(false);
  const [config, setConfig] = useState(false);
  const [camposModelo, setCamposModelo] = useState<CamposModelo | null>(null);
  const [conteos, setConteos] = useState<ConteosResponse | null>(null);
  const angosto = useAngosto(620);

  /** The numbers beside the tabs: an extra, so a failure just leaves them as they were. */
  const contar = useCallback(() => {
    api.getConteos().then(setConteos, () => {});
  }, [api]);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [e, c] = await Promise.all([api.getEstado(), api.getCatalogo()]);
      setEstado(e);
      setCatalogo(c);
    } catch (err) {
      setError(message(err));
    }
    // Optional: the property names read in the 3D viewer (to pick aliases and rule fields).
    api.getCamposModelo().then(setCamposModelo, () => setCamposModelo(null));
    contar();
  }, [api, contar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  /** Saved parameters replace theirs (or are added) without reading the whole catalog again. */
  const alGuardar = useCallback((guardados: Parametro[]) => {
    setCatalogo((c) => {
      if (!c) return c;
      const porId = new Map(c.parametros.map((p) => [p.id, p]));
      for (const p of guardados) porId.set(p.id, p);
      return { ...c, parametros: [...porId.values()] };
    });
  }, []);

  const activos = useMemo(() => catalogo?.parametros.filter((p) => p.activo).length ?? 0, [catalogo]);
  const c = conteos;
  // Without data a tab has no number (`cuenta` empty).
  const pestanas: { id: Pestana; nombre: string; cuenta: string; detalle: string }[] = [
    { id: "catalogo", nombre: "Catálogo de parámetros", cuenta: activos ? String(activos) : "", detalle: plural(activos, "parámetro activo", "parámetros activos") },
    {
      id: "elementos",
      nombre: "Disciplinas y elementos",
      cuenta: c?.disciplinas ? `${c.disciplinas} · ${c.elementos}` : "",
      detalle: c ? `${plural(c.disciplinas, "disciplina", "disciplinas")} · ${plural(c.elementos, "elemento activo", "elementos activos")}` : "",
    },
    { id: "matriz", nombre: "Matriz LOIN", cuenta: c?.celdas ? String(c.celdas) : "", detalle: c ? plural(c.celdas, "celda con exigencia", "celdas con exigencia") : "" },
    { id: "auditorias", nombre: "Auditorías", cuenta: c?.auditorias ? String(c.auditorias) : "", detalle: c ? plural(c.auditorias, "auditoría guardada", "auditorías guardadas") : "" },
  ];

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", background: "#f7f8fa" }}>
      <header style={{ background: C.header, color: "#fff", display: "flex", alignItems: "center", gap: "8px 14px", minHeight: 52, padding: "8px 16px", flexWrap: "wrap" }}>
        <h1 style={{ margin: 0, fontSize: angosto ? 16 : 18, fontWeight: 600, whiteSpace: "nowrap" }}>Requisitos BIM (LOIN)</h1>
        <span style={{ ...proyecto, order: angosto ? 3 : undefined }} title={`Proyecto: ${projectName || projectId}`}>
          <Icono nombre="carpeta" />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{projectName || projectId}</span>
        </span>
        <span style={{ flex: 1 }} />
        {estado && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13.5, order: angosto ? 4 : undefined, marginLeft: angosto ? "auto" : undefined }}>
            {!angosto && <Icono nombre="persona" />}
            {estado.user.name}
            <span style={rol}>{estado.canEdit ? (estado.isAdmin ? "Administrador" : "Editor") : "Consulta"}</span>
          </span>
        )}
        {estado && !angosto && <span style={{ width: 1, height: 24, background: "rgba(255,255,255,0.3)" }} />}
        {estado && (
          <button
            type="button"
            onClick={() => setConfig(true)}
            style={{ ...botonHeader, padding: angosto ? "0 8px" : "0 12px" }}
            title="Configuración: editores, proyecto base del catálogo, grupos TDI, niveles NDI, valores de relleno y umbral"
            aria-label="Configuración"
          >
            <Icono nombre="ajustes" />
            {!angosto && "Configuración"}
          </button>
        )}
        {angosto && <span style={{ flexBasis: "100%", order: 2 }} />}
      </header>

      {error && (
        <div style={{ padding: 16 }}>
          <Notice kind="error">
            {error}{" "}
            <button type="button" onClick={cargar} style={linkBtn}>
              Reintentar
            </button>
          </Notice>
        </div>
      )}
      {!estado && !error && <p style={{ padding: 16, color: "var(--tc-gray-500)" }}>Cargando los requisitos del proyecto…</p>}

      {estado && catalogo && (
        <>
          <nav style={{ display: "flex", gap: 4, padding: angosto ? "0 4px" : "0 12px", borderBottom: `1px solid ${C.border}`, background: "#fff", overflowX: "auto", scrollbarWidth: "none" }} aria-label="Secciones">
            {pestanas.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={(e) => {
                  setPestana(p.id);
                  if (p.id === "auditorias") setConAuditorias(true);
                  contar();
                  e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
                style={tab(p.id === pestana)}
                aria-current={p.id === pestana ? "page" : undefined}
                title={p.cuenta ? p.detalle : undefined}
              >
                {p.nombre}
                {p.cuenta && <span style={contador(p.id === pestana)}>{p.cuenta}</span>}
              </button>
            ))}
          </nav>
          <main style={{ flex: 1, minHeight: 0, padding: 16, display: "flex", flexDirection: "column" }}>
            {pestana === "catalogo" && <Catalogo api={api} estado={estado} catalogo={catalogo} proyecto={projectName || projectId} camposModelo={camposModelo} onGuardados={alGuardar} />}
            {pestana === "elementos" && <Disciplinas api={api} estado={estado} parametros={catalogo.parametros} tdiGrupos={catalogo.tdiGrupos} camposModelo={camposModelo} onParametros={alGuardar} onCambio={contar} />}
            {pestana === "matriz" && <Matriz api={api} estado={estado} parametros={catalogo.parametros} proyecto={projectName || projectId} onCambio={contar} />}
            {conAuditorias && (
              <div style={{ display: pestana === "auditorias" ? "flex" : "none", flexDirection: "column", flex: "1 1 0px", minHeight: 0 }}>
                <Auditorias api={api} projectId={projectId} proyecto={projectName || projectId} estado={estado} parametros={catalogo.parametros} visible={pestana === "auditorias"} onCambio={contar} />
              </div>
            )}
          </main>
        </>
      )}

      {config && estado && (
        <ConfigDialog
          api={api}
          estado={estado}
          onChanged={(next, baseCambiada) => {
            setEstado(next);
            if (baseCambiada) api.getCatalogo().then(setCatalogo, (err) => setError(message(err)));
            else setCatalogo((c) => (c ? { ...c, tdiGrupos: next.tdiGrupos } : c));
          }}
          onClose={() => setConfig(false)}
        />
      )}
    </div>
  );
}

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es")} ${n === 1 ? uno : varios}`;

const proyecto: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 7, height: 28, maxWidth: 320, padding: "0 11px", borderRadius: 14, background: "rgba(255,255,255,0.14)", fontSize: 13.5, whiteSpace: "nowrap" };
const rol: CSSProperties = { background: "#fff", color: C.header, borderRadius: 10, padding: "1px 9px 2px", fontSize: 12, fontWeight: 600 };
const botonHeader: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  height: 32,
  border: "1px solid rgba(255,255,255,0.55)",
  background: "transparent",
  color: "#fff",
  borderRadius: 4,
  fontSize: 13.5,
  fontWeight: 600,
  cursor: "pointer",
  fontFamily: "inherit",
};

function contador(activa: boolean): CSSProperties {
  return {
    minWidth: 24,
    height: 20,
    padding: "0 7px",
    borderRadius: 10,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    background: activa ? C.header : "#eceff4",
    color: activa ? "#fff" : "#4a5563",
    fontSize: 12,
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  };
}

function tab(activa: boolean): CSSProperties {
  return {
    border: "none",
    borderBottom: `3px solid ${activa ? C.header : "transparent"}`,
    background: "transparent",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
    height: 44,
    padding: "3px 12px 0",
    whiteSpace: "nowrap",
    flexShrink: 0,
    fontSize: 14,
    fontWeight: activa ? 600 : 400,
    color: activa ? C.header : "var(--tc-gray-700)",
    cursor: "pointer",
    fontFamily: "inherit",
  };
}
