"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { enUnidad } from "../../lib/loin/arbol";
import type { LoinApi } from "../../lib/loin/client";
import { exportarMatrizExcel, exportarMatrizPdf } from "../../lib/loin/exportarMatriz";
import { nivelesCon, nombreNdi } from "../../lib/loin/ndi";
import {
  AvisoCelda,
  avisosElemento,
  clave,
  coberturaMatriz,
  colorCelda,
  COLOR_LOD,
  COLOR_SOLO_NDI,
  DESCRIPCION_LOD,
  etapasOrdenadas,
  exigeAlgo,
  fechaCorta,
  GrupoMatriz,
  gruposMatriz,
  indiceCeldas,
  parametrosExigidos,
  PlanAplicar,
  planCopiarEtapa,
  planDisciplina,
  PROPOSITOS_SUGERIDOS,
  resumenAvisos,
  SIN_REQUERIMIENTO,
  textoCelda,
} from "../../lib/loin/matriz";
import { CeldaMatriz, Disciplina, Elemento, ElementosResponse, Etapa, EstadoResponse, Lod, LODS, MatrizResponse, Ndi, NivelNdi, Parametro, Requerimiento } from "../../lib/loin/types";
import { coincide } from "../../lib/presupuesto/format";
import { baseInput, C, labelStyle, message, Modal, Notice } from "../presupuesto/ui";
import EtapasDialog from "./EtapasDialog";
import ExportarIdsDialog from "./ExportarIdsDialog";
import { acceptButton, ayuda, botonSecundario, campo, linkBtn, select } from "./estilos";
import { Icono } from "./iconos";
import MenuAcciones from "./MenuAcciones";
import { useAngosto } from "./useAngosto";

type Masivo = { tipo: "disciplina"; disciplina: Disciplina; etapa: Etapa } | { tipo: "copiar"; desde: Etapa; hacia: Etapa };

/** Elements × stages: the geometric level (LOD), the information level (NDI), the purpose and who delivers it. */
export default function Matriz({
  api,
  estado,
  parametros,
  proyecto,
  onCambio,
}: {
  api: LoinApi;
  estado: EstadoResponse;
  parametros: Parametro[];
  proyecto: string;
  /** After saving here: the numbers beside the tabs may have changed. */
  onCambio: () => void;
}) {
  const [elems, setElems] = useState<ElementosResponse | null>(null);
  const [matriz, setMatriz] = useState<MatrizResponse | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [disciplinaId, setDisciplinaId] = useState("");
  const [unidadId, setUnidadId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [cerradas, setCerradas] = useState<ReadonlySet<string>>(new Set());
  const [soloAvisos, setSoloAvisos] = useState(false);
  const angosto = useAngosto(860);
  const [editar, setEditar] = useState<{ elemento: Elemento; etapa: Etapa } | null>(null);
  const [masivo, setMasivo] = useState<Masivo | null>(null);
  const [etapasDlg, setEtapasDlg] = useState(false);
  const [exportando, setExportando] = useState("");
  const [idsDlg, setIdsDlg] = useState(false);
  const puede = estado.canEdit;
  const catalogo = useMemo(() => new Map(parametros.map((p) => [p.id, p])), [parametros]);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [e, m] = await Promise.all([api.getElementos(), api.getMatriz()]);
      setElems(e);
      setMatriz(m);
    } catch (err) {
      setError(message(err));
    }
  }, [api]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  /** Saved cells replace theirs without reading everything again. */
  const alGuardar = useCallback((guardadas: CeldaMatriz[]) => {
    setMatriz((m) => {
      if (!m) return m;
      const porId = new Map(m.celdas.map((c) => [c.id, c]));
      for (const c of guardadas) porId.set(c.id, c);
      return { ...m, celdas: [...porId.values()] };
    });
    onCambio();
  }, [onCambio]);

  const etapas = useMemo(() => (matriz ? etapasOrdenadas(matriz.etapas) : []), [matriz]);
  const celdas = useMemo(() => indiceCeldas(matriz?.celdas ?? []), [matriz]);
  const grupos = useMemo(() => {
    if (!elems) return [];
    return gruposMatriz(elems.disciplinas, elems.elementos, disciplinaId || null)
      .map((g) => ({ ...g, elementos: g.elementos.filter((e) => enUnidad(e, unidadId || null) && coincide(`${e.codigo} ${e.nombre} ${e.claseIfc}`, busqueda)) }))
      .filter((g) => g.elementos.length > 0);
  }, [elems, disciplinaId, unidadId, busqueda]);
  const avisos = useMemo(() => {
    const out = new Map<string, Map<string, AvisoCelda[]>>();
    for (const g of grupos) for (const e of g.elementos) out.set(e.id, avisosElemento(e, etapas, celdas, catalogo));
    return out;
  }, [grupos, etapas, celdas, catalogo]);
  const porRevisar = useMemo(() => resumenAvisos(avisos.values()), [avisos]);

  // Nothing left to review: back to the whole matrix.
  useEffect(() => {
    if (!soloAvisos || porRevisar || !matriz) return;
    setSoloAvisos(false);
    setAviso("Listo: no quedan celdas por revisar.");
  }, [soloAvisos, porRevisar, matriz]);

  if (!elems || !matriz) {
    return error ? (
      <Notice kind="error">
        {error}{" "}
        <button type="button" style={linkBtn} onClick={cargar}>
          Reintentar
        </button>
      </Notice>
    ) : (
      <p style={{ color: "var(--tc-gray-500)" }}>Cargando la matriz…</p>
    );
  }

  const unidades = elems.unidades.filter((u) => u.activo);
  const unidad = unidades.find((u) => u.id === unidadId) ?? null;
  const enVista = grupos.flatMap((g) => g.elementos);
  const cobertura = coberturaMatriz(enVista, etapas, celdas);
  const conAviso = (e: Elemento) => (avisos.get(e.id)?.size ?? 0) > 0;
  const mostrados = soloAvisos ? grupos.map((g) => ({ ...g, elementos: g.elementos.filter(conAviso) })).filter((g) => g.elementos.length > 0) : grupos;
  // Searching or reviewing, a closed discipline would hide what is being looked for.
  const abiertos = soloAvisos || !!busqueda.trim();
  const todasCerradas = grupos.every((g) => cerradas.has(g.disciplina.id));
  const filtro = [elems.disciplinas.find((d) => d.id === disciplinaId)?.nombre, unidad?.nombre, busqueda.trim() && `"${busqueda.trim()}"`].filter((x): x is string => !!x);
  // A file made with a filter says so in its title and in its name.
  const datosExportar = () => ({ proyecto: [proyecto, ...filtro].join(" · "), grupos, etapas, celdas, catalogo });
  const alternar = (id: string) =>
    setCerradas((c) => {
      const n = new Set(c);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  async function exportar(tipo: "excel" | "pdf") {
    setExportando(tipo === "excel" ? "Preparando el Excel…" : "Preparando el PDF…");
    setError("");
    try {
      if (tipo === "excel") await exportarMatrizExcel(datosExportar());
      else await exportarMatrizPdf(datosExportar());
    } catch (err) {
      setError(message(err));
    } finally {
      setExportando("");
    }
  }

  const exportaciones = [
    { texto: "Excel", ayuda: "Matriz con colores, detalle por celda, información exigida (parámetros) y etapas: para anexar al BEP", onClick: () => exportar("excel") },
    { texto: "PDF", ayuda: "La matriz con sus colores y la leyenda, en hojas horizontales", onClick: () => exportar("pdf") },
    { texto: "IDS 1.0", ayuda: "Archivo IDS (buildingSMART) con la información que pide una etapa, para que el diseñador revise su IFC antes de subirlo", onClick: () => setIdsDlg(true) },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ ...buscador, flex: angosto ? "1 1 100%" : "0 1 210px" }}>
          <Icono nombre="lupa" style={{ color: "var(--tc-gray-500)" }} />
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar elemento" aria-label="Buscar elemento" style={entradaBusca} />
        </label>
        <select value={disciplinaId} onChange={(e) => setDisciplinaId(e.target.value)} style={{ ...filtroSelect, ...(disciplinaId ? enUso : {}) }} aria-label="Disciplina">
          <option value="">Todas las disciplinas</option>
          {elems.disciplinas
            .filter((d) => d.activo)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.codigo} · {d.nombre}
              </option>
            ))}
        </select>
        {unidades.length > 0 && (
          <select value={unidad?.id ?? ""} onChange={(e) => setUnidadId(e.target.value)} style={{ ...filtroSelect, ...(unidad ? enUso : {}) }} aria-label="Unidad estructural" title="Muestra los elementos que se modelan en esa unidad; lo que se exige es lo mismo en todas">
            <option value="">Todas las unidades</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </select>
        )}
        <span style={{ flex: 1 }} />
        {exportando && <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>{exportando}</span>}
        <button type="button" style={botonSecundario} onClick={() => setEtapasDlg(true)}>
          Etapas…
        </button>
        {angosto ? (
          <MenuAcciones
            nombre="Exportar"
            acciones={exportaciones.map((x) => ({ icono: "lista", texto: x.texto, detalle: x.ayuda, onClick: x.onClick }))}
            disabled={!!exportando || etapas.length === 0}
            style={{ ...botonSecundario, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            Exportar <Icono nombre="abajo" size={13} />
          </MenuAcciones>
        ) : (
          exportaciones.map((x) => (
            <button key={x.texto} type="button" style={botonSecundario} onClick={x.onClick} disabled={!!exportando || etapas.length === 0} title={x.ayuda}>
              Exportar {x.texto}
            </button>
          ))
        )}
      </div>

      <div style={{ display: "flex", gap: "8px 16px", flexWrap: "wrap", alignItems: "center" }}>
        <Leyenda />
        <span style={{ marginLeft: "auto", display: cobertura.celdas ? "inline-flex" : "none", alignItems: "center", flexWrap: "wrap", gap: "2px 10px", fontSize: 13.5, color: "var(--tc-gray-500)" }} aria-live="polite">
          {plural(cobertura.elementos, "elemento", "elementos")} × {plural(etapas.length, "etapa", "etapas")}
          <span style={{ width: 92, height: 7, borderRadius: 4, background: "#dce2ea", overflow: "hidden" }} aria-hidden="true">
            <span style={{ display: "block", width: `${cobertura.pct}%`, height: "100%", background: C.header }} />
          </span>
          <span>
            <strong style={{ color: "#252d37", fontWeight: 600 }}>
              {cobertura.exigidas.toLocaleString("es")} de {cobertura.celdas.toLocaleString("es")}
            </strong>{" "}
            celdas con exigencia ({cobertura.pct} %)
          </span>
        </span>
      </div>
      {porRevisar && (
        <div style={alerta} role="status">
          <Icono nombre="aviso" style={{ color: "#a86a00" }} />
          {soloAvisos ? (
            <span style={{ flex: 1 }}>
              <strong style={{ fontWeight: 600 }}>Mostrando {plural(porRevisar.celdas, "celda", "celdas")} por revisar</strong> en {plural(mostrados.length, "disciplina", "disciplinas")}
            </span>
          ) : (
            <span style={{ flex: angosto ? 1 : undefined }}>
              <strong style={{ fontWeight: 600 }}>
                {plural(porRevisar.celdas, "celda", "celdas")} por revisar{angosto ? "" : ":"}
              </strong>
              {!angosto && ` ${porRevisar.motivo}`}
            </span>
          )}
          <button type="button" style={{ ...linkBtn, color: "#5c3d00", fontWeight: 600 }} onClick={() => setSoloAvisos(!soloAvisos)}>
            {soloAvisos ? "Ver toda la matriz" : "Revisar"}
          </button>
        </div>
      )}
      {error && <Notice kind="error">{error}</Notice>}
      {aviso && <Notice kind="info">{aviso}</Notice>}
      {etapas.length === 0 && (
        <Notice kind="info">
          No hay etapas activas. {puede ? "Pulsa \"Etapas…\" para crearlas o cargar las sugeridas (Anteproyecto, Proyecto, Licencia, Construcción, As-built)." : "Las crean los editores."}
        </Notice>
      )}
      {etapas.length > 0 && grupos.length === 0 && <Notice kind="info">No hay elementos activos {filtro.length ? "con ese filtro" : "todavía: créalos en la pestaña Disciplinas y elementos"}.</Notice>}

      {etapas.length > 0 && grupos.length > 0 && (
        <div style={{ flex: "0 1 auto", minHeight: 240, overflow: "auto", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 6, maxHeight: `calc(100vh - ${porRevisar ? 262 : 218}px)` }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", width: "100%", minWidth: ancho.elemento(angosto) + etapas.length * ancho.etapa }}>
            <thead>
              <tr>
                <th style={{ ...cabecera, left: 0, zIndex: 3, width: ancho.elemento(angosto), textAlign: "left", borderRight: `1px solid ${C.grid}` }}>
                  Elemento
                  {!abiertos && grupos.length > 1 && (
                    <button type="button" style={{ ...linkBtn, display: "block", fontSize: 12, fontWeight: 400, marginTop: 2 }} onClick={() => setCerradas(todasCerradas ? new Set() : new Set(grupos.map((g) => g.disciplina.id)))}>
                      {todasCerradas ? "Abrir todas" : "Cerrar todas"}
                    </button>
                  )}
                </th>
                {etapas.map((et, i) => (
                  <th key={et.id} style={cabecera}>
                    <span style={{ display: "block" }}>{et.nombre}</span>
                    <span style={{ display: "block", fontWeight: 400, fontSize: 12, color: "var(--tc-gray-500)" }}>{fechaCorta(et.fecha) || "sin fecha"}</span>
                    {puede && i > 0 && !soloAvisos && (
                      <button type="button" style={{ ...linkBtn, fontSize: 12, fontWeight: 400 }} onClick={() => setMasivo({ tipo: "copiar", desde: etapas[i - 1], hacia: et })} title={`Cada elemento a la vista toma lo que pide en ${etapas[i - 1].nombre}`}>
                        Copiar de la anterior
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mostrados.map((g) => (
                <GrupoFilas
                  key={g.disciplina.id}
                  grupo={g}
                  abierto={abiertos || !cerradas.has(g.disciplina.id)}
                  fijo={abiertos}
                  etapas={etapas}
                  celdas={celdas}
                  avisos={avisos}
                  catalogo={catalogo}
                  angosto={angosto}
                  puede={puede && !soloAvisos}
                  onAlternar={() => alternar(g.disciplina.id)}
                  onCelda={(elemento, etapa) => setEditar({ elemento, etapa })}
                  onDisciplina={(etapa) => setMasivo({ tipo: "disciplina", disciplina: g.disciplina, etapa })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editar && (
        <CeldaDialog
          api={api}
          niveles={estado.ndiNiveles}
          elemento={editar.elemento}
          etapa={editar.etapa}
          disciplina={elems.disciplinas.find((d) => d.id === editar.elemento.disciplinaId) ?? null}
          celda={celdas.get(clave(editar.elemento.id, editar.etapa.id)) ?? null}
          catalogo={catalogo}
          puedeEditar={puede}
          onGuardada={(c) => {
            alGuardar([c]);
            setEditar(null);
          }}
          onClose={() => setEditar(null)}
        />
      )}
      {masivo && (
        <MasivoDialog
          api={api}
          niveles={estado.ndiNiveles}
          masivo={masivo}
          elementos={enVista}
          filtro={filtro.join(" · ")}
          celdas={celdas}
          onGuardadas={(guardadas) => {
            alGuardar(guardadas);
            setAviso(`Listo: ${guardadas.length} celda(s) guardada(s).`);
            setMasivo(null);
          }}
          onClose={() => setMasivo(null)}
        />
      )}
      {idsDlg && (
        <ExportarIdsDialog
          proyecto={unidad ? `${proyecto} · ${unidad.nombre}` : proyecto}
          unidad={unidad?.nombre}
          etapas={etapas}
          disciplinas={elems.disciplinas}
          elementos={elems.elementos.filter((e) => enUnidad(e, unidad?.id ?? null))}
          celdas={celdas}
          catalogo={catalogo}
          onClose={() => setIdsDlg(false)}
        />
      )}
      {etapasDlg && <EtapasDialog api={api} etapas={matriz.etapas} puedeEditar={puede} onCambio={() => cargar().then(onCambio)} onClose={() => setEtapasDlg(false)} />}
    </div>
  );
}

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("es")} ${n === 1 ? uno : varios}`;

function Leyenda() {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12.5 }} role="group" aria-label="Leyenda de colores">
      <span style={{ color: "var(--tc-gray-500)" }}>LOD</span>
      <span style={{ display: "inline-flex", borderRadius: 13, overflow: "hidden" }}>
        {LODS.map((l) => (
          <span key={l} title={`LOD ${l}. ${DESCRIPCION_LOD[l]}`} style={{ ...muestra, minWidth: 48, borderRadius: 0, background: COLOR_LOD[l].fondo, color: COLOR_LOD[l].texto }}>
            {l}
          </span>
        ))}
      </span>
      <span title="Se pide información (NDI) pero no un nivel de detalle geométrico. El NDI es acumulativo: NDI-2 exige los parámetros del elemento de nivel 2 o menor" style={{ ...muestra, background: COLOR_SOLO_NDI.fondo, color: COLOR_SOLO_NDI.texto }}>
        Solo NDI
      </span>
      <span title="No se exige en esa etapa" style={{ ...muestra, border: "1px dashed #c3ccd6", background: "#fff", color: "var(--tc-gray-500)", fontWeight: 400 }}>
        — No se exige
      </span>
    </div>
  );
}

function GrupoFilas({
  grupo: { disciplina, elementos },
  abierto,
  fijo,
  etapas,
  celdas,
  avisos,
  catalogo,
  angosto,
  puede,
  onAlternar,
  onCelda,
  onDisciplina,
}: {
  grupo: GrupoMatriz;
  abierto: boolean;
  /** It can't be closed now (searching or reviewing). */
  fijo: boolean;
  etapas: Etapa[];
  celdas: Map<string, CeldaMatriz>;
  avisos: Map<string, Map<string, AvisoCelda[]>>;
  catalogo: Map<string, Parametro>;
  angosto: boolean;
  /** Shows "Asignar a todos". */
  puede: boolean;
  onAlternar: () => void;
  onCelda: (e: Elemento, et: Etapa) => void;
  onDisciplina: (et: Etapa) => void;
}) {
  const porRevisar = elementos.reduce((n, e) => n + (avisos.get(e.id)?.size ?? 0), 0);
  return (
    <>
      <tr>
        <td style={{ ...grupoTd, ...fija, zIndex: 2 }}>
          <button type="button" style={{ ...cabezaGrupo, cursor: fijo ? "default" : "pointer" }} onClick={fijo ? undefined : onAlternar} aria-expanded={abierto} title={`${disciplina.codigo} · ${disciplina.nombre}`}>
            {!fijo && <Icono nombre={abierto ? "abajo" : "derecha"} size={13} style={{ color: "var(--tc-gray-500)" }} />}
            <span style={{ width: 11, height: 11, borderRadius: 3, background: disciplina.color, flexShrink: 0 }} />
            <span style={corte}>
              <strong style={{ fontWeight: 600, color: "#252d37" }}>{disciplina.codigo}</strong>
              {!angosto && ` · ${disciplina.nombre}`}
            </span>
            <span style={{ flex: 1 }} />
            {!abierto && porRevisar > 0 && (
              <span title={`${plural(porRevisar, "celda", "celdas")} por revisar`} style={{ display: "inline-flex", color: "#a86a00" }}>
                <Icono nombre="aviso" size={15} />
              </span>
            )}
            <span style={cuantos}>{elementos.length}</span>
          </button>
        </td>
        {etapas.map((et) => {
          const llenas = elementos.filter((e) => exigeAlgo(celdas.get(clave(e.id, et.id)))).length;
          return (
            <td key={et.id} style={grupoTd}>
              <span style={{ display: "flex", alignItems: "center", justifyContent: puede ? "space-between" : "center", gap: 6, padding: angosto ? "0 6px" : "0 14px", fontSize: 12 }}>
                <span style={{ color: llenas ? "var(--tc-gray-500)" : "#98a3b0", whiteSpace: "nowrap" }} title={`${llenas} de ${plural(elementos.length, "elemento", "elementos")} con exigencia en ${et.nombre}`}>
                  {llenas} de {elementos.length}
                </span>
                {puede && (
                  <button type="button" style={asignar} onClick={() => onDisciplina(et)} title={`Dar el mismo LOD / NDI a los elementos a la vista de ${disciplina.nombre} en ${et.nombre}`}>
                    Asignar a todos
                  </button>
                )}
              </span>
            </td>
          );
        })}
      </tr>
      {abierto &&
        elementos.map((e) => (
          <tr key={e.id}>
            <td style={{ ...nombreTd, ...fija, paddingLeft: angosto ? 10 : 34 }} title={`${e.nombre} · ${e.codigo} · ${e.claseIfc || "sin clase IFC"}`}>
              <span style={{ ...corte, display: "block", fontWeight: 600, color: "#252d37" }}>{e.nombre}</span>
              <span style={{ ...corte, display: "block", fontSize: 12, color: "var(--tc-gray-500)" }}>
                {e.codigo} · {e.claseIfc || "sin clase IFC"}
              </span>
            </td>
            {etapas.map((et) => {
              const c = celdas.get(clave(e.id, et.id)) ?? null;
              const color = colorCelda(c);
              const lista = avisos.get(e.id)?.get(et.id) ?? [];
              const params = parametrosExigidos(e, c?.ndi ?? null, catalogo);
              const titulo = [
                `${e.nombre} · ${et.nombre}`,
                ...lista.map((a) => `⚠ ${a.texto}`),
                exigeAlgo(c) ? textoCelda(c) : "No se exige en esta etapa",
                c?.lod != null ? DESCRIPCION_LOD[c.lod] : "",
                c?.ndi != null ? `Información: ${params.obligatorios + params.opcionales} parámetro(s), ${params.obligatorios} obligatorio(s)` : "",
                c?.propositos.length ? `Propósito: ${c.propositos.join(", ")}` : "",
                c?.actor ? `Entrega: ${c.actor}` : "",
                c?.nota ? `Nota: ${c.nota}` : "",
              ]
                .filter(Boolean)
                .join("\n");
              return (
                <td key={et.id} style={{ padding: "4px 5px", borderBottom: `1px solid ${C.grid}` }}>
                  <button
                    type="button"
                    onClick={() => onCelda(e, et)}
                    title={titulo}
                    aria-label={titulo}
                    style={{
                      ...pildora,
                      background: color?.fondo ?? "#fff",
                      color: color?.texto ?? "#7c8998",
                      ...(color ? {} : { border: "1px dashed #d3dae2", fontWeight: 400 }),
                      ...(lista.length ? { width: "calc(100% - 8px)", margin: "0 4px", boxShadow: "0 0 0 2px #fff, 0 0 0 4px #e2a400" } : {}),
                    }}
                  >
                    {textoCelda(c) || "—"}
                    {lista.length > 0 && (
                      <span style={marca} aria-hidden="true">
                        !
                      </span>
                    )}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
    </>
  );
}

/** LOD, NDI, purposes, actor and note: shared by one cell and many. */
function RequerimientoForm({
  valores,
  onChange,
  ro,
  disciplina,
  niveles,
  conteo,
}: {
  valores: Requerimiento;
  onChange: (r: Requerimiento) => void;
  ro: boolean;
  disciplina: Disciplina | null;
  niveles: NivelNdi[];
  /** Parameters an element would require at each NDI (one cell only). */
  conteo?: (ndi: Ndi) => { obligatorios: number; opcionales: number };
}) {
  const [otro, setOtro] = useState("");
  const set = (patch: Partial<Requerimiento>) => onChange({ ...valores, ...patch });
  const propositos = [...PROPOSITOS_SUGERIDOS, ...valores.propositos.filter((p) => !PROPOSITOS_SUGERIDOS.includes(p))];
  const alternar = (p: string) => set({ propositos: valores.propositos.includes(p) ? valores.propositos.filter((x) => x !== p) : [...valores.propositos, p] });
  const actores = [disciplina ? `Diseñador de ${disciplina.nombre.toLowerCase()}` : "", "Coordinador BIM", "Constructor", "Interventoría", "Fabricante / proveedor"].filter(Boolean);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <span style={labelStyle}>LOD — detalle geométrico</span>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          <button type="button" disabled={ro} onClick={() => set({ lod: null })} style={opcion(valores.lod === null, VACIA, "var(--tc-gray-700)")}>
            Sin LOD
          </button>
          {LODS.map((l) => (
            <button key={l} type="button" disabled={ro} onClick={() => set({ lod: l as Lod })} style={opcion(valores.lod === l, COLOR_LOD[l].fondo, COLOR_LOD[l].texto)} title={DESCRIPCION_LOD[l]}>
              {l}
            </button>
          ))}
        </div>
        <p style={ayuda}>{valores.lod !== null ? `LOD ${valores.lod}: ${DESCRIPCION_LOD[valores.lod]}` : "Sin nivel de detalle geométrico en esta etapa."}</p>
      </div>
      <div>
        <span style={labelStyle}>NDI — nivel de información (acumulativo)</span>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          <button type="button" disabled={ro} onClick={() => set({ ndi: null })} style={opcion(valores.ndi === null, VACIA, "var(--tc-gray-700)")}>
            Sin NDI
          </button>
          {nivelesCon(niveles, valores.ndi).map((n) => {
            const c = conteo?.(n);
            return (
              <button key={n} type="button" disabled={ro} onClick={() => set({ ndi: n })} style={opcion(valores.ndi === n, "#e3edfb", "#1f4f9c")} title={nombreNdi(n, niveles)}>
                NDI-{n}
                {c && <span style={{ fontWeight: 400 }}> · {c.obligatorios + c.opcionales} parám.</span>}
              </button>
            );
          })}
        </div>
        {conteo && valores.ndi !== null && (
          <p style={ayuda}>
            Exige {conteo(valores.ndi).obligatorios} parámetro(s) obligatorio(s) y {conteo(valores.ndi).opcionales} opcional(es): los de NDI ≤ {valores.ndi} asignados al elemento.
          </p>
        )}
      </div>
      <div>
        <span style={labelStyle}>Propósito</span>
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {propositos.map((p) => (
            <button key={p} type="button" disabled={ro} onClick={() => alternar(p)} style={opcion(valores.propositos.includes(p), "#e4f3df", "#2e6b22")}>
              {p}
            </button>
          ))}
        </div>
        {!ro && (
          <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
            <input value={otro} onChange={(e) => setOtro(e.target.value)} maxLength={60} placeholder="Otro propósito" style={{ ...campo, width: 220 }} aria-label="Otro propósito" />
            <button
              type="button"
              style={botonSecundario}
              disabled={!otro.trim()}
              onClick={() => {
                if (!valores.propositos.includes(otro.trim())) set({ propositos: [...valores.propositos, otro.trim()] });
                setOtro("");
              }}
            >
              Agregar
            </button>
          </div>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label>
          <span style={labelStyle}>Actor responsable (quién entrega)</span>
          <input value={valores.actor} onChange={(e) => set({ actor: e.target.value })} readOnly={ro} maxLength={120} list="loin-actores" placeholder={actores[0] ?? ""} style={campo} aria-label="Actor responsable" />
          <datalist id="loin-actores">
            {actores.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label>
          <span style={labelStyle}>Nota (opcional)</span>
          <input value={valores.nota} onChange={(e) => set({ nota: e.target.value })} readOnly={ro} maxLength={500} placeholder="Ubicación, apariencia, comportamiento paramétrico…" style={campo} aria-label="Nota" />
        </label>
      </div>
    </div>
  );
}

function CeldaDialog({
  api,
  niveles,
  elemento,
  etapa,
  disciplina,
  celda,
  catalogo,
  puedeEditar,
  onGuardada,
  onClose,
}: {
  api: LoinApi;
  niveles: NivelNdi[];
  elemento: Elemento;
  etapa: Etapa;
  disciplina: Disciplina | null;
  celda: CeldaMatriz | null;
  catalogo: Map<string, Parametro>;
  puedeEditar: boolean;
  onGuardada: (c: CeldaMatriz) => void;
  onClose: () => void;
}) {
  const [valores, setValores] = useState<Requerimiento>(() =>
    celda ? { lod: celda.lod, ndi: celda.ndi, propositos: [...celda.propositos], actor: celda.actor, nota: celda.nota } : { ...SIN_REQUERIMIENTO }
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function guardar(v: Requerimiento) {
    setBusy(true);
    setError("");
    try {
      const [c] = await api.guardarMatriz([{ ...v, elementoId: elemento.id, etapaId: etapa.id, id: celda?.id ?? crypto.randomUUID(), version: celda?.version ?? 0 }]);
      onGuardada(c);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${elemento.nombre} · ${etapa.nombre}`}
      onClose={() => !busy && onClose()}
      width={720}
      footer={
        <>
          {puedeEditar && exigeAlgo(celda) && (
            <button type="button" style={{ ...botonSecundario, marginRight: "auto" }} disabled={busy} onClick={() => guardar({ ...valores, lod: null, ndi: null })} title="La celda queda sin LOD ni NDI (no se borra)">
              No se exige en esta etapa
            </button>
          )}
          <button type="button" style={botonSecundario} onClick={onClose} disabled={busy}>
            {puedeEditar ? "Cancelar" : "Cerrar"}
          </button>
          {puedeEditar && (
            <button type="button" style={acceptButton} onClick={() => guardar(valores)} disabled={busy}>
              {busy ? "Guardando…" : "Guardar"}
            </button>
          )}
        </>
      }
    >
      <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
        <p style={{ ...ayuda, margin: 0 }}>
          {disciplina ? `${disciplina.codigo} · ${disciplina.nombre} · ` : ""}
          {elemento.codigo} · {elemento.claseIfc || "sin clase IFC"} · {fechaCorta(etapa.fecha) || "etapa sin fecha"}
        </p>
        {error && <Notice kind="error">{error}</Notice>}
        <RequerimientoForm valores={valores} onChange={setValores} ro={!puedeEditar} disciplina={disciplina} niveles={niveles} conteo={(n) => parametrosExigidos(elemento, n, catalogo)} />
      </div>
    </Modal>
  );
}

/** The same values for a whole discipline at one stage, or a stage copied from the one before. */
function MasivoDialog({
  api,
  niveles,
  masivo,
  elementos,
  filtro,
  celdas,
  onGuardadas,
  onClose,
}: {
  api: LoinApi;
  niveles: NivelNdi[];
  masivo: Masivo;
  /** The ones in sight: with a filter on, the others aren't touched. */
  elementos: Elemento[];
  /** The filters in use, in words ("" without any). */
  filtro: string;
  celdas: Map<string, CeldaMatriz>;
  onGuardadas: (c: CeldaMatriz[]) => void;
  onClose: () => void;
}) {
  const [valores, setValores] = useState<Requerimiento>({ ...SIN_REQUERIMIENTO, lod: 200, ndi: niveles[0]?.numero ?? null });
  const [sobrescribir, setSobrescribir] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const nuevoId = () => crypto.randomUUID();
  const plan: PlanAplicar =
    masivo.tipo === "disciplina"
      ? planDisciplina(elementos, masivo.disciplina.id, masivo.etapa.id, valores, celdas, sobrescribir, nuevoId)
      : planCopiarEtapa(elementos, masivo.desde.id, masivo.hacia.id, celdas, sobrescribir, nuevoId);
  const alcance = masivo.tipo === "disciplina" ? elementos.filter((e) => e.disciplinaId === masivo.disciplina.id).length : elementos.length;

  async function guardar() {
    setBusy("Guardando…");
    setError("");
    try {
      onGuardadas(await api.guardarMatriz(plan.guardar, (hechas) => setBusy(`Guardando ${hechas} de ${plan.guardar.length}…`)));
    } catch (err) {
      setError(message(err));
      setBusy("");
    }
  }

  return (
    <Modal
      title={masivo.tipo === "disciplina" ? `${masivo.disciplina.nombre} · ${masivo.etapa.nombre}: asignar a todos` : `${masivo.hacia.nombre}: copiar de ${masivo.desde.nombre}`}
      onClose={() => !busy && onClose()}
      width={720}
      footer={
        <>
          <span style={{ marginRight: "auto", fontSize: 13, color: "var(--tc-gray-500)" }}>{busy}</span>
          <button type="button" style={botonSecundario} onClick={onClose} disabled={!!busy}>
            Cancelar
          </button>
          <button type="button" style={acceptButton} onClick={guardar} disabled={!!busy || plan.guardar.length === 0}>
            Guardar {plan.guardar.length} celda(s)
          </button>
        </>
      }
    >
      <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        {error && <Notice kind="error">{error}</Notice>}
        {filtro && (
          <Notice kind="info">
            Filtro puesto: {filtro}. Se cambia solo {alcance === 1 ? "el elemento que se ve" : `lo de los ${alcance} elementos que se ven`}, no {masivo.tipo === "disciplina" ? "toda la disciplina" : "toda la matriz"}.
          </Notice>
        )}
        {masivo.tipo === "disciplina" ? (
          <RequerimientoForm valores={valores} onChange={setValores} ro={false} disciplina={masivo.disciplina} niveles={niveles} />
        ) : (
          <p style={{ margin: 0, fontSize: 14 }}>Cada elemento toma en {masivo.hacia.nombre} el LOD, el NDI, el propósito, el actor y la nota que tiene en {masivo.desde.nombre}. Los elementos sin exigencia en {masivo.desde.nombre} no se tocan.</p>
        )}
        <Notice kind={plan.distintas > 0 ? "warning" : "info"}>
          Se llenan <strong>{plan.nuevas}</strong> celda(s) vacía(s) · <strong>{plan.iguales}</strong> ya tienen esos valores ·{" "}
          <strong>{plan.distintas}</strong> ya piden otra cosa{plan.distintas > 0 && !sobrescribir ? " y no se tocan" : plan.distintas > 0 ? " y se cambiarán" : ""}.
        </Notice>
        {plan.distintas > 0 && (
          <label style={{ fontSize: 14, display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={sobrescribir} onChange={(e) => setSobrescribir(e.target.checked)} />
            Cambiar también las {plan.distintas} celda(s) que ya piden otra cosa
          </label>
        )}
      </div>
    </Modal>
  );
}

const VACIA = "#f1f3f5";
const cabecera: CSSProperties = {
  position: "sticky",
  top: 0,
  zIndex: 2,
  background: "#fff",
  borderBottom: `1px solid ${C.border}`,
  padding: "8px",
  fontSize: 13,
  lineHeight: 1.35,
  fontWeight: 600,
  color: "#252d37",
  textAlign: "center",
  verticalAlign: "top",
};
const ancho = { elemento: (angosto: boolean) => (angosto ? 146 : 274), etapa: 146 };
/** The first column stays in sight while the stages slide. */
const fija: CSSProperties = { position: "sticky", left: 0, zIndex: 1, borderRight: `1px solid ${C.grid}` };
const grupoTd: CSSProperties = { background: "#f4f6f9", height: 38, padding: 0, fontSize: 13.5, borderBottom: `1px solid ${C.border}` };
const cabezaGrupo: CSSProperties = { display: "flex", alignItems: "center", gap: 8, width: "100%", height: "100%", padding: "0 10px 0 8px", border: "none", background: "transparent", color: "var(--tc-gray-700)", fontFamily: "inherit", fontSize: 13.5, textAlign: "left" };
const corte: CSSProperties = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const cuantos: CSSProperties = { minWidth: 24, height: 19, padding: "0 7px", borderRadius: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#e6eaf0", color: "#4a5563", fontSize: 12, fontWeight: 600 };
const asignar: CSSProperties = { ...linkBtn, color: C.header, textDecoration: "none", fontSize: 12, fontWeight: 600, padding: "4px 0", whiteSpace: "nowrap" };
const nombreTd: CSSProperties = { background: "#fff", padding: "2px 10px", fontSize: 13.5, lineHeight: 1.3, borderBottom: `1px solid ${C.grid}` };
const pildora: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", gap: 7, width: "100%", height: 31, border: "none", borderRadius: 16, padding: "0 6px", fontSize: 13, fontWeight: 600, fontFamily: "inherit", whiteSpace: "nowrap", cursor: "pointer" };
const marca: CSSProperties = { width: 18, height: 18, flexShrink: 0, borderRadius: "50%", background: "#ffd34d", color: "#4a3200", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 800 };
const muestra: CSSProperties = { height: 26, padding: "0 11px", borderRadius: 13, display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 600, whiteSpace: "nowrap" };
const alerta: CSSProperties = { alignSelf: "flex-start", maxWidth: "100%", display: "flex", alignItems: "center", gap: 9, minHeight: 34, padding: "5px 13px", border: "1px solid #ecc95c", borderRadius: 4, background: "#fef6da", color: "#5c3d00", fontSize: 13.5 };
const buscador: CSSProperties = { ...baseInput, minWidth: 180, display: "inline-flex", alignItems: "center", gap: 8, height: 34, padding: "0 10px" };
const entradaBusca: CSSProperties = { flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", font: "inherit", color: "inherit" };
const filtroSelect: CSSProperties = { ...select, height: 34, maxWidth: 230 };
/** A filter in use. */
const enUso: CSSProperties = { borderColor: C.header, background: "#eaf0fb", color: C.header, fontWeight: 600 };

function opcion(activa: boolean, fondo: string, texto: string): CSSProperties {
  return {
    border: activa ? "2px solid var(--tc-gray-700)" : `1px solid ${C.border}`,
    background: activa ? fondo : "#fff",
    color: activa ? texto : "var(--tc-gray-700)",
    borderRadius: 4,
    padding: activa ? "4px 10px" : "5px 11px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    fontFamily: "inherit",
  };
}
