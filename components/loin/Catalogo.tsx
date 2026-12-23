"use client";

import { CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import { resumenAlias, textoAlias } from "../../lib/loin/alias";
import type { LoinApi } from "../../lib/loin/client";
import { exportarCatalogo, leerLibroParametros } from "../../lib/loin/excel";
import { entradasDyco, leerHojaParametros, planificarImportacion, PlanImportacion } from "../../lib/loin/importar";
import { nivelesCon, nombreNdi } from "../../lib/loin/ndi";
import { FILAS_POR_PAGINA, paginar } from "../../lib/loin/paginas";
import { CamposModelo, CatalogoResponse, EstadoResponse, ORIGENES, OrigenDato, Parametro, TIPOS_DATO } from "../../lib/loin/types";
import { nombreSeguro } from "../../lib/presupuesto/excel";
import { coincide } from "../../lib/presupuesto/format";
import { baseInput, C, message, Notice } from "../presupuesto/ui";
import { botonIcono, botonPrincipal, botonSecundario, etiquetaNdi, etiquetaTdi, inactivo, linkBtn, select, sugerida, td as celda, th as cabecera } from "./estilos";
import { Icono } from "./iconos";
import ImportarDialog from "./ImportarDialog";
import MenuAcciones, { AccionMenu } from "./MenuAcciones";
import ParametroDialog from "./ParametroDialog";
import { useAngosto } from "./useAngosto";

/** The data dictionary: every parameter that can be required, with its TDI group, NDI and where it is read from. */
export default function Catalogo({
  api,
  estado,
  catalogo,
  proyecto,
  camposModelo,
  onGuardados,
}: {
  api: LoinApi;
  estado: EstadoResponse;
  catalogo: CatalogoResponse;
  proyecto: string;
  camposModelo: CamposModelo | null;
  onGuardados: (p: Parametro[]) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [tdi, setTdi] = useState("");
  const [ndi, setNdi] = useState(0);
  const [origen, setOrigen] = useState<OrigenDato | "">("");
  const [porConfirmar, setPorConfirmar] = useState(false);
  const [inactivos, setInactivos] = useState(false);
  const [verFiltros, setVerFiltros] = useState(false);
  const [porPagina, setPorPagina] = useState(25);
  const [pedida, setPedida] = useState(1);
  const [seleccion, setSeleccion] = useState<ReadonlySet<string>>(new Set());
  const angosto = useAngosto(860);
  const tabla = useRef<HTMLDivElement>(null);
  const [editando, setEditando] = useState<Parametro | "nuevo" | null>(null);
  const [plan, setPlan] = useState<{ titulo: string; plan: PlanImportacion } | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const archivo = useRef<HTMLInputElement>(null);
  const puede = estado.canEditBase;
  const { parametros, tdiGrupos } = catalogo;
  const nombreTdi = useMemo(() => new Map(tdiGrupos.map((g) => [g.codigo, g.nombre])), [tdiGrupos]);

  const visibles = useMemo(
    () =>
      parametros.filter(
        (p) =>
          (inactivos || p.activo) &&
          (!tdi || p.tdi === tdi) &&
          (!ndi || p.ndi === ndi) &&
          (!origen || p.origen === origen) &&
          (!porConfirmar || p.alias.some((a) => a.sugerida)) &&
          coincide(`${p.codigo} ${p.numero ?? ""} ${p.nombre} ${p.descripcion}`, busqueda)
      ),
    [parametros, inactivos, tdi, ndi, origen, porConfirmar, busqueda]
  );
  const sugeridas = parametros.filter((p) => p.activo && p.alias.some((a) => a.sugerida)).length;
  const enCatalogo = parametros.filter((p) => inactivos || p.activo).length;
  const filtrando = !!(tdi || ndi || origen || porConfirmar || busqueda.trim());
  const filtros = [tdi, ndi, origen, porConfirmar, inactivos].filter(Boolean).length;
  const pagina = paginar(visibles.length, porPagina, pedida);
  const filas = visibles.slice(pagina.desde, pagina.hasta);
  const marcadas = filas.filter((p) => seleccion.has(p.id)).length;

  useEffect(() => setPedida(1), [busqueda, tdi, ndi, origen, porConfirmar, inactivos, porPagina]);
  useEffect(() => {
    if (tabla.current) tabla.current.scrollTop = 0;
  }, [pagina.pagina]);

  function quitarFiltros() {
    setBusqueda("");
    setTdi("");
    setNdi(0);
    setOrigen("");
    setPorConfirmar(false);
  }

  function marcar(ids: string[], si: boolean) {
    setSeleccion((s) => {
      const n = new Set(s);
      for (const id of ids) if (si) n.add(id); else n.delete(id);
      return n;
    });
  }

  /** One change to one parameter, from its row's menu. */
  async function cambiar(p: Parametro, patch: Partial<Parametro>, listo: string) {
    setError("");
    setAviso("");
    setOcupado("Guardando…");
    try {
      onGuardados(await api.guardarParametros([{ ...p, ...patch }]));
      setAviso(listo);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  function accionesDe(p: Parametro): AccionMenu[] {
    const n = p.alias.filter((a) => a.sugerida).length;
    return [
      ...(n
        ? [
            {
              icono: "confirmar" as const,
              texto: n === 1 ? "Confirmar la sugerida" : `Confirmar las ${n} sugeridas`,
              detalle: p.alias.filter((a) => a.sugerida).map(textoAlias).join(" · "),
              onClick: () => cambiar(p, { alias: p.alias.map((a) => ({ ...a, sugerida: false })) }, `${p.codigo}: ${n === 1 ? "equivalencia confirmada" : `${n} equivalencias confirmadas`}.`),
            },
          ]
        : []),
      p.activo
        ? {
            icono: "apagar" as const,
            texto: "Desactivar",
            detalle: "No se borra: deja de exigirse en los elementos",
            onClick: () => cambiar(p, { activo: false }, `${p.codigo} quedó inactivo. Para volver a activarlo, marca "Ver inactivos" y usa su menú "…".`),
          }
        : { icono: "confirmar" as const, texto: "Activar", detalle: "Vuelve a exigirse en los elementos que lo tienen", onClick: () => cambiar(p, { activo: true }, `${p.codigo} está activo otra vez.`) },
    ];
  }

  function abrirPlan(titulo: string, p: PlanImportacion) {
    setAviso("");
    if (p.filas.length === 0 && p.errores.length === 0) {
      setAviso(`${titulo}: no hay nada nuevo ni distinto (${p.iguales} parámetro(s) iguales a los del catálogo).`);
      return;
    }
    setPlan({ titulo, plan: p });
  }

  async function importarExcel(file: File) {
    setError("");
    setOcupado("Leyendo el archivo…");
    try {
      const hoja = await leerLibroParametros(await file.arrayBuffer());
      if (!hoja) throw new Error("El archivo no tiene una hoja con la columna \"Parámetro\".");
      const { entradas, errores } = leerHojaParametros(hoja);
      const p = planificarImportacion(entradas, parametros);
      abrirPlan(`Importar "${file.name}"`, { ...p, errores: [...errores, ...p.errores] });
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  async function exportar() {
    setOcupado("Preparando el Excel…");
    try {
      await exportarCatalogo(parametros, tdiGrupos, estado.ndiNiveles, `${nombreSeguro(`Parámetros LOIN - ${proyecto}`)}.xlsx`);
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado("");
    }
  }

  const secundarias: { texto: string; ayuda: string; onClick: () => void; editor: boolean }[] = [
    {
      texto: "Cargar listado DYCO",
      ayuda: "Compara el listado DYCO (89 parámetros) con el catálogo: los nuevos se agregan y lo distinto se te muestra para que decidas",
      onClick: () => abrirPlan("Listado DYCO", planificarImportacion(entradasDyco(), parametros)),
      editor: true,
    },
    { texto: "Importar Excel", ayuda: "Muestra lo nuevo y lo distinto antes de guardar", onClick: () => archivo.current?.click(), editor: true },
    { texto: "Exportar Excel", ayuda: "El catálogo completo, con las columnas del listado DYCO y las que agrega la app (sirve de plantilla para importar)", onClick: exportar, editor: false },
  ].filter((a) => puede || !a.editor);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minHeight: 0, flex: 1 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <label style={{ ...buscador, ...(angosto ? { flex: "1 1 100%" } : {}) }}>
          <Icono nombre="lupa" style={{ color: "var(--tc-gray-500)" }} />
          <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por código, N°, nombre o descripción" aria-label="Buscar parámetros" style={entradaBusca} />
        </label>
        <span style={{ flex: 1 }} />
        {ocupado && <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>{ocupado}</span>}
        {puede && (
          <button type="button" style={botonPrincipal} onClick={() => setEditando("nuevo")}>
            + Parámetro
          </button>
        )}
        {angosto && puede ? (
          <>
            <MenuAcciones
              nombre="Más acciones"
              acciones={secundarias.map((a) => ({ icono: "lista", texto: a.texto, detalle: a.ayuda, onClick: a.onClick }))}
              disabled={!!ocupado}
              style={{ ...botonSecundario, display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              Más acciones <Icono nombre="abajo" size={13} />
            </MenuAcciones>
            <button type="button" style={{ ...botonSecundario, ...(verFiltros ? activo : {}) }} onClick={() => setVerFiltros(!verFiltros)} aria-expanded={verFiltros}>
              Filtros{filtros > 0 ? ` (${filtros})` : ""}
            </button>
          </>
        ) : (
          secundarias.map((a) => (
            <button key={a.texto} type="button" style={botonSecundario} onClick={a.onClick} disabled={!!ocupado} title={a.ayuda}>
              {a.texto}
            </button>
          ))
        )}
        <input
          ref={archivo}
          type="file"
          accept=".xlsx"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) importarExcel(f);
          }}
        />
      </div>

      {(!angosto || !puede || verFiltros) && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <select value={tdi} onChange={(e) => setTdi(e.target.value)} style={{ ...select, ...(tdi ? activo : {}), maxWidth: tdi ? 260 : 140 }} aria-label="Grupo TDI">
            <option value="">Todos los TDI</option>
            {tdiGrupos.map((g) => (
              <option key={g.codigo} value={g.codigo}>
                TDI-{g.codigo} · {g.nombre}
              </option>
            ))}
          </select>
          <select value={ndi} onChange={(e) => setNdi(Number(e.target.value))} style={{ ...select, ...(ndi ? activo : {}), maxWidth: ndi ? 260 : 140 }} aria-label="NDI">
            <option value={0}>Todos los NDI</option>
            {nivelesCon(estado.ndiNiveles, ...parametros.map((p) => p.ndi)).map((n) => (
              <option key={n} value={n}>
                {nombreNdi(n, estado.ndiNiveles)}
              </option>
            ))}
          </select>
          <select value={origen} onChange={(e) => setOrigen(e.target.value as OrigenDato | "")} style={{ ...select, ...(origen ? activo : {}) }} aria-label="Origen del dato">
            <option value="">Todo origen</option>
            {(Object.entries(ORIGENES) as [OrigenDato, string][]).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <label style={chk}>
            <input type="checkbox" checked={porConfirmar} onChange={(e) => setPorConfirmar(e.target.checked)} /> Equivalencias por confirmar
            {sugeridas > 0 && (
              <span style={pendientes} title={`${sugeridas} parámetro(s) con equivalencias IFC que propuso la app y nadie ha confirmado`}>
                {sugeridas}
              </span>
            )}
          </label>
          <label style={chk}>
            <input type="checkbox" checked={inactivos} onChange={(e) => setInactivos(e.target.checked)} /> Ver inactivos
          </label>
          {filtrando && (
            <button type="button" style={{ ...linkBtn, marginLeft: "auto", fontSize: 13.5 }} onClick={quitarFiltros}>
              Quitar filtros
            </button>
          )}
        </div>
      )}

      {!puede && <Notice kind="info">{estado.baseNote}</Notice>}
      {error && <Notice kind="error">{error}</Notice>}
      {aviso && <Notice kind="info">{aviso}</Notice>}
      {parametros.length === 0 && (
        <Notice kind="info">
          El catálogo está vacío. {puede ? "Pulsa \"Cargar listado DYCO\" para traer los 89 parámetros del listado, o importa tu propio Excel." : "Lo llenan los administradores y editores del catálogo."}
        </Notice>
      )}

      <div style={{ flex: 1, minHeight: 260, display: "flex", flexDirection: "column", background: "#fff", border: `1px solid ${C.border}`, borderRadius: 6, overflow: "hidden" }}>
        {seleccion.size > 0 && (
          <div style={barraSeleccion}>
            <strong style={{ color: C.header, fontWeight: 600 }}>{seleccion.size === 1 ? "1 seleccionado" : `${seleccion.size} seleccionados`}</strong>
            <button type="button" style={{ ...linkBtn, fontSize: 13.5 }} onClick={() => setSeleccion(new Set())}>
              Quitar selección
            </button>
          </div>
        )}
        <div ref={tabla} style={{ flex: 1, minHeight: 0, overflow: "auto", maxHeight: "calc(100vh - 268px)" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0 }}>
            <thead>
              <tr>
                {puede && (
                  <th style={{ ...th, width: 38, paddingLeft: 14 }}>
                    <input
                      type="checkbox"
                      checked={filas.length > 0 && marcadas === filas.length}
                      ref={(el) => {
                        if (el) el.indeterminate = marcadas > 0 && marcadas < filas.length;
                      }}
                      onChange={(e) => marcar(filas.map((p) => p.id), e.target.checked)}
                      disabled={filas.length === 0}
                      aria-label="Seleccionar los parámetros de esta página"
                    />
                  </th>
                )}
                <th style={th}>Código</th>
                <th style={{ ...th, textAlign: "right" }}>N°</th>
                <th style={th}>TDI</th>
                <th style={th}>NDI</th>
                <th style={th}>Dato</th>
                <th style={th}>Parámetro</th>
                <th style={th}>Tipo</th>
                <th style={th}>Equivalencias de lectura (IFC)</th>
                <th style={{ ...th, ...fija, zIndex: 2 }}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => {
                const alias = resumenAlias(p.alias);
                const marcada = seleccion.has(p.id);
                const fondo = marcada ? "#eaf0fb" : "#fff";
                return (
                  <tr key={p.id} onClick={() => setEditando(p)} style={{ cursor: "pointer", background: fondo, color: p.activo ? undefined : "var(--tc-gray-500)" }} title={p.descripcion}>
                    {puede && (
                      <td style={{ ...td, paddingLeft: 14 }} onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" checked={marcada} onChange={(e) => marcar([p.id], e.target.checked)} aria-label={`Seleccionar ${p.codigo}`} />
                      </td>
                    )}
                    <td style={{ ...td, whiteSpace: "nowrap" }}>{p.codigo}</td>
                    <td style={{ ...td, textAlign: "right" }}>{p.numero ?? ""}</td>
                    <td style={td}>
                      <span style={etiquetaTdi} title={nombreTdi.get(p.tdi) ?? "Grupo sin nombre"}>
                        TDI-{p.tdi}
                      </span>
                    </td>
                    <td style={td}>
                      <span style={etiquetaNdi(p.ndi)} title={nombreNdi(p.ndi, estado.ndiNiveles)}>
                        NDI-{p.ndi}
                      </span>
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap", color: p.origen === "por_definir" ? "var(--tc-gray-500)" : undefined }}>{ORIGENES[p.origen]}</td>
                    <td style={{ ...td, minWidth: 190 }}>
                      {p.nombre} {!p.activo && <span style={inactivo}>Inactivo</span>}
                    </td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      {TIPOS_DATO[p.tipoDato]}
                      {p.unidad ? ` (${p.unidad})` : ""}
                    </td>
                    <td style={{ ...td, fontSize: 13 }} title={p.alias.map((a) => `${textoAlias(a)}${a.sugerida ? " (sugerida)" : ""}`).join("\n") || "Sin equivalencias: la auditoría no sabría dónde leerlo"}>
                      <span style={{ display: "flex", flexWrap: "wrap", gap: "2px 12px", alignItems: "center" }}>
                        {alias.visibles.map((a, i) => (
                          <span key={i} style={{ whiteSpace: "nowrap", color: a.grupo === "*" && !a.sugerida ? "var(--tc-gray-500)" : undefined }}>
                            {textoAlias(a)}
                            {a.sugerida && <span style={{ ...sugerida, marginLeft: 5 }}>Sugerida</span>}
                          </span>
                        ))}
                        {alias.mas > 0 && <span style={{ color: "var(--tc-gray-500)", fontSize: 12.5 }}>+{alias.mas}</span>}
                      </span>
                    </td>
                    <td style={{ ...td, ...fija, background: fondo, whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" style={botonIcono} onClick={() => setEditando(p)} aria-label={`${puede ? "Editar" : "Ver"} ${p.codigo}`} title={puede ? "Editar" : "Ver la ficha"}>
                        <Icono nombre={puede ? "lapiz" : "ojo"} />
                      </button>
                      {puede && (
                        <span style={{ marginLeft: 6 }}>
                          <MenuAcciones nombre={`Más acciones de ${p.codigo}`} acciones={accionesDe(p)} disabled={!!ocupado} />
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {parametros.length > 0 && visibles.length === 0 && (
            <p style={{ margin: 0, padding: 20, fontSize: 14, color: "var(--tc-gray-500)" }}>
              Ningún parámetro coincide.{" "}
              <button type="button" style={linkBtn} onClick={quitarFiltros}>
                Quitar filtros
              </button>
            </p>
          )}
        </div>
        <div style={pie}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            Filas por página
            <select value={porPagina} onChange={(e) => setPorPagina(Number(e.target.value))} style={select} aria-label="Filas por página">
              {FILAS_POR_PAGINA.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <span style={{ marginLeft: "auto" }} aria-live="polite">
            {visibles.length ? `${pagina.desde + 1}–${pagina.hasta} de ${visibles.length}` : "0"} {visibles.length === 1 ? "parámetro" : "parámetros"}
            {filtrando && ` (${enCatalogo} en el catálogo)`}
          </span>
          <nav style={{ display: "inline-flex", gap: 2, alignItems: "center" }} aria-label="Páginas">
            <button type="button" style={botonPagina(false)} disabled={pagina.pagina === 1} onClick={() => setPedida(pagina.pagina - 1)} aria-label="Página anterior">
              <Icono nombre="izquierda" size={14} style={{ opacity: pagina.pagina === 1 ? 0.35 : 1 }} />
            </button>
            {pagina.botones.map((n, i) =>
              n === null ? (
                <span key={`salto-${i}`} style={{ minWidth: 20, textAlign: "center" }}>
                  …
                </span>
              ) : (
                <button key={n} type="button" style={botonPagina(n === pagina.pagina)} onClick={() => setPedida(n)} aria-current={n === pagina.pagina ? "page" : undefined} aria-label={`Página ${n}`}>
                  {n}
                </button>
              )
            )}
            <button type="button" style={botonPagina(false)} disabled={pagina.pagina === pagina.paginas} onClick={() => setPedida(pagina.pagina + 1)} aria-label="Página siguiente">
              <Icono nombre="derecha" size={14} style={{ opacity: pagina.pagina === pagina.paginas ? 0.35 : 1 }} />
            </button>
          </nav>
        </div>
      </div>

      {editando && (
        <ParametroDialog
          api={api}
          estado={estado}
          tdiGrupos={tdiGrupos}
          parametros={parametros}
          parametro={editando === "nuevo" ? null : editando}
          puedeEditar={puede}
          camposModelo={camposModelo}
          onGuardado={(p) => {
            onGuardados([p]);
            setEditando(null);
          }}
          onClose={() => setEditando(null)}
        />
      )}
      {plan && (
        <ImportarDialog
          api={api}
          titulo={plan.titulo}
          plan={plan.plan}
          onGuardados={(guardados) => {
            onGuardados(guardados);
            setAviso(`Listo: ${guardados.length} parámetro(s) guardado(s) en el catálogo.`);
          }}
          onClose={() => setPlan(null)}
        />
      )}
    </div>
  );
}

const chk: CSSProperties = { fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6, marginLeft: 6 };
const th: CSSProperties = { ...cabecera, padding: "9px 8px" };
const td: CSSProperties = { ...celda, padding: "5px 8px", verticalAlign: "middle" };
/** The actions stay in sight when the table is wider than the screen. */
const fija: CSSProperties = { position: "sticky", right: 0, width: 92, background: "#fff", borderLeft: `1px solid ${C.grid}`, paddingLeft: 12 };
/** A filter in use. */
const activo: CSSProperties = { borderColor: C.header, background: "#eaf0fb", color: C.header, fontWeight: 600 };
const buscador: CSSProperties = { ...baseInput, flex: "0 1 440px", minWidth: 240, display: "inline-flex", alignItems: "center", gap: 8, height: 34, padding: "0 10px" };
const entradaBusca: CSSProperties = { flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", font: "inherit", color: "inherit" };
const pendientes: CSSProperties = { minWidth: 24, height: 19, padding: "0 7px", borderRadius: 10, background: "#f8d56b", color: "#4a3200", fontSize: 12, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" };
const barraSeleccion: CSSProperties = { display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", background: "#eaf0fb", borderBottom: "1px solid #cbd8f0", fontSize: 13.5 };
const pie: CSSProperties = { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px 12px", padding: "8px 14px", borderTop: `1px solid ${C.border}`, fontSize: 13.5 };
const botonPagina = (activa: boolean): CSSProperties => ({ ...botonIcono, width: undefined, minWidth: 28, padding: "0 6px", fontFamily: "inherit", fontSize: 13.5, background: activa ? C.header : "transparent", color: activa ? "#fff" : "var(--tc-gray-700)", fontWeight: activa ? 600 : 400 });
