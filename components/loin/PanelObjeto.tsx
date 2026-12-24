"use client";

import { CSSProperties, ReactNode, useState } from "react";
import type { Auditado, RevisionParametro } from "../../lib/loin/auditoria";
import { CLASES_IGNORADAS, claseBase, ResultadoClasificacion, textoRegla } from "../../lib/loin/clasificacion";
import { textoCelda } from "../../lib/loin/matriz";
import { exigidosHasta } from "../../lib/loin/ndi";
import type { CeldaMatriz, ElementosResponse, Etapa, Excepcion, Parametro, Solicitud } from "../../lib/loin/types";
import { LEYENDA, listaVerificacion, objetoSeleccionado, textoExigencia, textoFalla, TipoRevision, valorLegible } from "../../lib/loin/vistaAuditoria";
import { fecha } from "../../lib/presupuesto/format";
import { isoToDisplay } from "../../lib/propiedades/values";
import { C } from "../presupuesto/ui";
import { ayuda, botonIcono, etiquetaNdi, linkBtn } from "./estilos";
import IconoClase from "./IconoClase";
import { Icono } from "./iconos";

type Seccion = "objeto" | "excepciones" | "reglas";

/** Status marks (color plus shape, never color alone). */
export function Marca({ tipo }: { tipo: TipoRevision }) {
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" style={{ flexShrink: 0 }} role="img" aria-label={{ ok: "Cumple", mal: "No cumple", advertencia: "Advertencia", excepcion: "Excepción" }[tipo]}>
      {tipo === "ok" && (
        <>
          <circle cx="9" cy="9" r="8.5" fill="#0ca30c" />
          <path d="M5.2 9.3l2.6 2.6 5-5.4" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {tipo === "mal" && (
        <>
          <circle cx="9" cy="9" r="8.5" fill="#d03b3b" />
          <path d="M6 6l6 6M12 6l-6 6" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {tipo === "advertencia" && (
        <>
          <path d="M9 1.3L17.3 16.2H.7z" fill="#fab219" stroke="#fab219" strokeLinejoin="round" />
          <path d="M9 6.6v4.2M9 13.3v.1" fill="none" stroke="#2b1c00" strokeWidth="1.9" strokeLinecap="round" />
        </>
      )}
      {tipo === "excepcion" && (
        <>
          <circle cx="9" cy="9" r="7.6" fill="#fff" stroke="#4a3aa7" strokeWidth="1.8" />
          <circle cx="9" cy="9" r="3.4" fill="#4a3aa7" />
        </>
      )}
    </svg>
  );
}

/** What the selected object must carry, what it lacks, and its element's reference picture. */
export default function PanelObjeto({
  seleccionado,
  auditado,
  clasificacion,
  etapa,
  celdas,
  elems,
  catalogo,
  excepciones,
  solicitudes,
  puede,
  onSolicitar,
  onJustificar,
  onRetirar,
}: {
  seleccionado: ReturnType<typeof objetoSeleccionado>;
  auditado: Auditado;
  clasificacion: ResultadoClasificacion;
  etapa: Etapa;
  celdas: Map<string, CeldaMatriz>;
  elems: ElementosResponse;
  catalogo: Map<string, Parametro>;
  excepciones: Excepcion[];
  solicitudes: Solicitud[];
  puede: boolean;
  onSolicitar: (r: RevisionParametro) => void;
  onJustificar: (r: RevisionParametro) => void;
  onRetirar: (s: Solicitud) => void;
}) {
  const [seccion, setSeccion] = useState<Seccion>("objeto");
  if (!seleccionado) {
    return <p style={{ ...ayuda, margin: 0, padding: 14, fontSize: 13.5 }}>Selecciona un objeto en el modelo para ver qué le falta, o pulsa un color de la leyenda para seleccionar todos los suyos.</p>;
  }
  const { objeto, clave, total } = seleccionado;
  const o = auditado.detalle.get(clave);
  const clasificado = clasificacion.porObjeto.get(clave);
  const el = clasificado ? elems.elementos.find((e) => e.id === clasificado.elementoId) : undefined;
  const disciplina = el && elems.disciplinas.find((d) => d.id === el.disciplinaId);
  const celda = el ? celdas.get(`${el.id}|${etapa.id}`) : undefined;
  const imagen = el && elems.imagenes.find((i) => i.elementoId === el.id && i.url);
  const guid = objeto.ifcGuid;
  const deEste = <T extends { activa: boolean; etapaId: string; ifcGuid: string }>(l: T[]) => (guid ? l.filter((x) => x.activa && x.etapaId === etapa.id && x.ifcGuid === guid) : []);
  const susExcepciones = deEste(excepciones);
  const susSolicitudes = new Map(deEste(solicitudes).map((s) => [s.parametroId, s]));
  const contenedor = !clasificado && CLASES_IGNORADAS.has(claseBase(objeto.clase));
  const color = contenedor ? null : LEYENDA.find((l) => l.id === (o ? o.estado : clasificado ? "sin_requisito" : "sin_clasificar"))!;

  return (
    <>
      <div style={{ display: "flex", padding: "0 8px", borderBottom: `1px solid ${C.border}`, overflowX: "auto", scrollbarWidth: "none" }} role="tablist" aria-label="Del objeto seleccionado">
        <Subpestana activa={seccion === "objeto"} onClick={() => setSeccion("objeto")}>
          Elemento seleccionado
        </Subpestana>
        <Subpestana activa={seccion === "excepciones"} onClick={() => setSeccion("excepciones")}>
          Excepciones justificadas {susExcepciones.length > 0 && <span style={cuenta(seccion === "excepciones")}>{susExcepciones.length}</span>}
        </Subpestana>
        <Subpestana activa={seccion === "reglas"} onClick={() => setSeccion("reglas")}>
          Reglas LOIN
        </Subpestana>
      </div>

      {seccion === "objeto" && (
        <>
          <div style={{ display: "flex", gap: 12, padding: "12px 14px 11px", borderBottom: `1px solid ${C.grid}` }}>
            <div style={foto}>{imagen ? <img src={imagen.url} alt={`Referencia de ${el!.nombre}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <IconoClase claseIfc={el?.claseIfc ?? objeto.clase} tipo={el?.tipoPredefinido ?? ""} />}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", justifyContent: "space-between", marginBottom: 5 }}>
                <strong style={{ fontSize: 14.5, fontWeight: 600, color: "#252d37", overflowWrap: "anywhere" }}>{objeto.nombre || objeto.tipo || objeto.clase || "Objeto sin nombre"}</strong>
                {color && <span style={{ ...chip, background: color.color, color: color.id === "parcial" || color.id === "sin_requisito" ? "#0b0b0b" : "#fff" }}>{color.nombre}</span>}
              </div>
              <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "82px minmax(0, 1fr)", rowGap: 2, fontSize: 12.5 }}>
                <Dato nombre="IFCGUID">{guid ? <Guid guid={guid} /> : "No tiene"}</Dato>
                <Dato nombre="Categoría">{objeto.clase || "—"}</Dato>
                <Dato nombre="Disciplina">{disciplina ? `${disciplina.codigo} · ${disciplina.nombre}` : "—"}</Dato>
                <Dato nombre="Nivel LOIN">{el ? textoCelda(celda) || "Sin exigencia en esta etapa" : "—"}</Dato>
              </dl>
            </div>
          </div>
          {total > 1 && <p style={{ ...ayuda, margin: 0, padding: "8px 14px 0" }}>{total.toLocaleString("es")} objetos seleccionados; se muestra el primero.</p>}
          {!o && (
            <p style={{ margin: 0, padding: "10px 14px 14px", fontSize: 13.5, lineHeight: 1.45 }}>
              {contenedor
                ? "Es un contenedor del modelo (proyecto, piso, vano…): no se audita."
                : clasificado
                  ? "No se le exige información en esta etapa, o su disciplina quedó fuera de esta auditoría."
                  : "Ninguna regla reconoce este objeto. Se corrige en el visor 3D de Trimble Connect, panel Requisitos BIM: con la regla de su elemento, o asociándolo a mano."}
            </p>
          )}
          {o && (
            <div style={{ padding: "0 14px 10px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "9px 0 6px", fontSize: 12.5, color: "var(--tc-gray-500)" }}>
                <span>
                  <strong style={{ color: "#252d37", fontWeight: 600 }}>
                    {o.cumplidos} de {o.exigidos}
                  </strong>{" "}
                  parámetros obligatorios ({o.pct.toLocaleString("es")} %)
                </span>
                <span style={{ whiteSpace: "nowrap" }}>Primero lo que falla</span>
              </div>
              {!guid && <p style={{ ...ayuda, margin: "0 0 8px", color: "#7a4d00" }}>Este objeto no tiene IFCGUID: no se le puede solicitar una corrección ni aceptar una excepción.</p>}
              {o.revisiones.length === 0 && <p style={{ ...ayuda, margin: 0 }}>Su elemento no tiene parámetros en este nivel.</p>}
              {listaVerificacion(o.revisiones).map(({ tipo, revision: r }) => {
                const s = susSolicitudes.get(r.parametroId);
                const x = tipo === "excepcion" ? susExcepciones.find((y) => y.parametroId === r.parametroId) : undefined;
                const p = catalogo.get(r.parametroId);
                return (
                  <div key={r.parametroId} style={{ display: "flex", gap: 9, padding: "7px 0", borderTop: `1px solid ${C.grid}`, fontSize: 13, lineHeight: 1.35 }}>
                    <span style={{ marginTop: 1 }}>
                      <Marca tipo={tipo} />
                    </span>
                    <div style={{ minWidth: 0, overflowWrap: "anywhere" }} title={tipo === "mal" || tipo === "advertencia" ? r.detalle : undefined}>
                      <strong style={{ fontWeight: 600, color: "#252d37" }}>
                        {r.codigo} · {r.nombre}
                      </strong>
                      {!r.obligatorio && <span style={{ color: "var(--tc-gray-500)" }}> (opcional)</span>}
                      <span style={{ display: "block", fontSize: 12.5, color: "var(--tc-gray-500)" }}>
                        {tipo === "ok" && `${valorLegible(r.valor, p)} · ${r.ruta}`}
                        {tipo === "excepcion" && `Excepción aceptada${x?.creadaPor ? ` por ${x.creadaPor}` : ""}`}
                        {tipo === "mal" && textoFalla(r)}
                        {tipo === "advertencia" && `${textoFalla(r).replace(/\.$/, "")}; no baja el porcentaje`}
                      </span>
                      {tipo === "mal" && s && (
                        <span style={{ display: "block", fontSize: 12.5, color: "#35507f", marginTop: 2 }} title={`${s.texto}\nSolicitada${s.creadaPor ? ` por ${s.creadaPor}` : ""} el ${fecha(s.creada)}`}>
                          Corrección solicitada a {s.responsable.name} para el {isoToDisplay(s.fechaLimite)}
                          {puede && (
                            <button type="button" style={{ ...linkBtn, marginLeft: 10 }} onClick={() => onRetirar(s)} title="Quita la solicitud para hacer otra (queda guardada como retirada)">
                              Retirar
                            </button>
                          )}
                        </span>
                      )}
                      {tipo === "mal" && puede && guid && (
                        <span style={{ display: "flex", gap: "2px 16px", flexWrap: "wrap", fontSize: 12.5, marginTop: 2 }}>
                          {!s && (
                            <button type="button" style={{ ...linkBtn, fontWeight: 600 }} onClick={() => onSolicitar(r)}>
                              Solicitar corrección
                            </button>
                          )}
                          <button type="button" style={{ ...linkBtn, fontWeight: 600 }} onClick={() => onJustificar(r)}>
                            Justificar excepción
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {seccion === "excepciones" && (
        <div style={{ padding: "4px 14px 12px", fontSize: 13 }}>
          {susExcepciones.length === 0 && <p style={{ ...ayuda, fontSize: 13.5 }}>Este objeto no tiene excepciones en esta etapa.</p>}
          {susExcepciones.map((x) => {
            const p = catalogo.get(x.parametroId);
            return (
              <div key={x.id} style={{ display: "flex", gap: 9, padding: "8px 0", borderBottom: `1px solid ${C.grid}`, lineHeight: 1.4 }}>
                <Marca tipo="excepcion" />
                <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                  <strong style={{ fontWeight: 600, color: "#252d37" }}>{p ? `${p.codigo} · ${p.nombre}` : "Parámetro que ya no está en el catálogo"}</strong>
                  <span style={{ display: "block" }}>{x.justificacion}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: "var(--tc-gray-500)" }}>
                    {x.creadaPor ? `${x.creadaPor} · ` : ""}
                    {fecha(x.creada)}
                  </span>
                </div>
              </div>
            );
          })}
          {susExcepciones.length > 0 && <p style={ayuda}>Se revocan arriba, en «Excepciones justificadas» de la auditoría.</p>}
        </div>
      )}

      {seccion === "reglas" && (
        <div style={{ fontSize: 13 }}>
          <p style={{ margin: 0, padding: "10px 14px", borderBottom: `1px solid ${C.grid}`, lineHeight: 1.45, overflowWrap: "anywhere" }}>
            {el && clasificado ? (
              <>
                <strong style={{ fontWeight: 600, color: "#252d37" }}>Se toma como {el.nombre} porque</strong>
                <br />
                {clasificado.origen === "manual" ? "Se asoció a mano en el visor 3D." : textoRegla(el.regla)}
              </>
            ) : (
              "Ninguna regla lo reconoce."
            )}
          </p>
          {el && (celda?.ndi ?? null) === null && <p style={{ ...ayuda, padding: "4px 14px 12px", fontSize: 13.5 }}>En esta etapa no se le exige información.</p>}
          {el && celda && celda.ndi !== null && (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr>
                  <th style={{ ...celdaTabla, ...cabecera, paddingLeft: 14 }}>Parámetro</th>
                  <th style={{ ...celdaTabla, ...cabecera }}>Nivel</th>
                  <th style={{ ...celdaTabla, ...cabecera, paddingRight: 14 }}>Regla</th>
                </tr>
              </thead>
              <tbody>
                {exigidosHasta(el.parametros, catalogo, celda.ndi).map((x) => (
                  <tr key={x.parametro.id}>
                    <td style={{ ...celdaTabla, paddingLeft: 14, color: "#252d37" }}>{x.parametro.nombre}</td>
                    <td style={celdaTabla}>
                      <span style={etiquetaNdi(x.ndi)}>NDI-{x.ndi}</span>
                    </td>
                    <td style={{ ...celdaTabla, paddingRight: 14 }}>
                      {textoExigencia(x.parametro, x.regla)}
                      {!x.obligatorio && <span style={{ color: "var(--tc-gray-500)" }}> (opcional)</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}

function Subpestana({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={activa}
      onClick={onClick}
      style={{
        border: "none",
        borderBottom: `2px solid ${activa ? C.header : "transparent"}`,
        background: "transparent",
        height: 38,
        padding: "3px 8px 0",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        font: "inherit",
        fontSize: 13,
        fontWeight: activa ? 600 : 400,
        color: activa ? C.header : "var(--tc-gray-700)",
        whiteSpace: "nowrap",
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <>
      <dt style={{ color: "var(--tc-gray-500)" }}>{nombre}</dt>
      <dd style={{ margin: 0, color: "#252d37", overflowWrap: "anywhere" }}>{children}</dd>
    </>
  );
}

/** The IFCGUID with a button that copies it (Trimble Connect's iframe may forbid the clipboard: then it can be selected). */
function Guid({ guid }: { guid: string }) {
  const [copiado, setCopiado] = useState("");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span style={{ fontFamily: "Consolas, monospace" }}>{guid}</span>
      <button
        type="button"
        style={{ ...botonIcono, width: 20, height: 20 }}
        onClick={() =>
          (navigator.clipboard ? navigator.clipboard.writeText(guid) : Promise.reject(new Error())).then(
            () => setCopiado(guid),
            () => setCopiado("no")
          )
        }
        aria-label="Copiar el IFCGUID"
        title={copiado === guid ? "Copiado" : copiado === "no" ? "El navegador no dejó copiar: selecciónalo y usa Ctrl + C" : "Copiar el IFCGUID"}
      >
        <Icono nombre={copiado === guid ? "confirmar" : "copiar"} size={13} />
      </button>
      {copiado === "no" && <span style={{ fontSize: 11.5, color: "#7a4d00" }}>Selecciónalo y usa Ctrl + C</span>}
    </span>
  );
}

const cuenta = (activa: boolean): CSSProperties => ({
  minWidth: 20,
  height: 18,
  padding: "0 6px",
  borderRadius: 9,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 11.5,
  fontWeight: 600,
  background: activa ? C.header : "#eceff4",
  color: activa ? "#fff" : "#4a5563",
});
const chip: CSSProperties = { borderRadius: 11, padding: "2px 9px", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 };
const foto: CSSProperties = { width: 84, height: 84, borderRadius: 4, background: "#eef1f5", border: "1px solid #dfe4ea", flexShrink: 0, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", color: "#7c8896" };
const celdaTabla: CSSProperties = { padding: "7px 6px", borderBottom: `1px solid ${C.grid}`, textAlign: "left", verticalAlign: "top" };
const cabecera: CSSProperties = { fontWeight: 600, color: "var(--tc-gray-500)" };
