import type { CSSProperties } from "react";
import type { RangoLod } from "../../lib/loin/arbol";
import { conteoPorNdi, nombreNdi } from "../../lib/loin/ndi";
import type { Elemento, NivelNdi, Parametro, Unidad } from "../../lib/loin/types";
import { C } from "../presupuesto/ui";
import { botonIcono, etiqueta, etiquetaNdi, inactivo } from "./estilos";
import IconoClase from "./IconoClase";
import { Icono } from "./iconos";
import MenuAcciones, { AccionMenu } from "./MenuAcciones";

/** One element to model: its picture (or a drawing of its class), what it asks for and where it is modeled. */
export default function TarjetaElemento({
  elemento: e,
  imagen,
  catalogo,
  niveles,
  lod,
  unidades,
  acciones,
  puede,
  busy,
  onAbrir,
}: {
  elemento: Elemento;
  imagen: string | undefined;
  catalogo: Map<string, Parametro>;
  niveles: NivelNdi[];
  lod: RangoLod | null;
  unidades: Unidad[];
  acciones: AccionMenu[];
  puede: boolean;
  busy: boolean;
  onAbrir: () => void;
}) {
  // No levels given: the count has only those the element uses.
  const conteo = [...conteoPorNdi(e.parametros, catalogo, [])];
  const donde = e.unidades.length ? unidades.filter((u) => e.unidades.includes(u.id)).map((u) => `${u.nombre}${u.activo ? "" : " (inactiva)"}`).join(" · ") : "Todas las unidades";
  return (
    <article onClick={onAbrir} style={{ ...tarjeta, opacity: e.activo ? 1 : 0.6 }}>
      <div style={miniatura}>
        {imagen ? (
          <img src={imagen} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : (
          <>
            <IconoClase claseIfc={e.claseIfc} tipo={e.tipoPredefinido} />
            Sin imagen
          </>
        )}
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-start", minHeight: 24 }}>
          <button
            type="button"
            style={titulo}
            onClick={(ev) => {
              ev.stopPropagation();
              onAbrir();
            }}
          >
            {e.nombre} {!e.activo && <span style={inactivo}>Inactivo</span>}
          </button>
          <button
            type="button"
            style={{ ...botonIcono, width: 24, height: 24 }}
            onClick={(ev) => {
              ev.stopPropagation();
              onAbrir();
            }}
            aria-label={`${puede ? "Editar" : "Ver"} ${e.nombre}`}
            title={puede ? "Editar" : "Ver la ficha"}
          >
            <Icono nombre={puede ? "lapiz" : "ojo"} size={15} />
          </button>
          <MenuAcciones nombre={`Más acciones de ${e.nombre}`} acciones={acciones} disabled={busy} style={{ ...botonIcono, width: 24, height: 24 }}>
            <Icono nombre="puntos" size={15} />
          </MenuAcciones>
        </div>
        <div style={codigo} title={`${e.codigo} · ${e.claseIfc || "sin clase IFC"}${e.tipoPredefinido ? ` (${e.tipoPredefinido})` : ""}`}>
          {e.codigo} · {e.claseIfc || "sin clase IFC"}
          {e.tipoPredefinido ? ` (${e.tipoPredefinido})` : ""}
        </div>
        <div style={pills}>
          {conteo.map(([n, c]) => (
            <span key={n} style={{ ...etiquetaNdi(n), ...chica }} title={`${nombreNdi(n, niveles)}: ${c.obligatorios} parámetro(s) obligatorio(s), ${c.opcionales} opcional(es)`}>
              NDI-{n}: {c.obligatorios + c.opcionales}
            </span>
          ))}
          {e.parametros.length === 0 && <span style={{ ...etiqueta("#a5231a", "#fde8e6"), ...chica }}>Sin parámetros exigidos</span>}
        </div>
        <div style={{ ...pills, marginTop: 5 }}>
          {lod ? (
            <span style={{ ...etiqueta("#194b8f", "#d9e7fb"), ...chica }} title={lod.etapas.map((x) => `${x.nombre}: LOD ${x.lod}`).join("\n")}>
              LOD {lod.min === lod.max ? lod.min : `${lod.min}–${lod.max}`}
            </span>
          ) : (
            <span style={{ ...etiqueta("#5b6573", "#f1f3f6"), ...chica }} title="Ninguna etapa de la Matriz LOIN le pide un LOD">
              Sin LOD
            </span>
          )}
        </div>
        <div style={lugar} title={`Se modela en: ${donde}`}>
          <Icono nombre="edificio" size={13} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{donde}</span>
        </div>
      </div>
    </article>
  );
}

const tarjeta: CSSProperties = { display: "grid", gridTemplateColumns: "76px 1fr", gap: "0 11px", alignContent: "start", padding: 10, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 6, cursor: "pointer" };
const miniatura: CSSProperties = {
  width: 76,
  height: 100,
  borderRadius: 4,
  background: "#f0f3f7",
  color: "#7c8998",
  fontSize: 11,
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  gap: 4,
  alignItems: "center",
  justifyContent: "center",
};
const titulo: CSSProperties = { flex: 1, minWidth: 0, padding: "2px 0 0", border: "none", background: "transparent", color: "#252d37", fontFamily: "inherit", fontSize: 14.5, fontWeight: 600, lineHeight: 1.25, textAlign: "left", cursor: "pointer", overflowWrap: "anywhere" };
const codigo: CSSProperties = { fontSize: 12.5, color: "var(--tc-gray-500)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 };
const pills: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 3, marginTop: 7 };
const chica: CSSProperties = { fontSize: 11.5, padding: "1px 6px 2px" };
const lugar: CSSProperties = { display: "flex", alignItems: "center", gap: 5, marginTop: 6, fontSize: 12, color: "var(--tc-gray-500)", whiteSpace: "nowrap" };
