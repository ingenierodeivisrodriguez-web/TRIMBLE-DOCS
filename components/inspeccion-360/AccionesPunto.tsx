"use client";

// The «Acciones» tab of the point's sheet: this point's actions (open first, closed at the end)
// with a filter by state. «Ver en la foto» goes to «360° y Mapa», opens the action's photo when
// none is open and turns to its pin; «Abrir» also opens its form over the photo. «Nueva acción en
// la foto» goes to the photo and waits for the click where the action goes.

import { useEffect, useRef, useState } from "react";
import { COLOR_PRIORIDAD, type EstadoAccion, estaVencida, NOMBRE_ESTADO_ACCION, NOMBRE_OFICIO, NOMBRE_PRIORIDAD, NOMBRE_TIPO } from "../../lib/inspeccion-360/acciones";
import { accionesDelPunto, contarAcciones } from "../../lib/inspeccion-360/ficha";
import type { AccionVista } from "../../lib/inspeccion-360/service";
import { linkButton } from "../presupuesto/ui";
import { hoyBogota } from "./ListaAcciones";
import { htmlPin } from "./Visor360";

const AZUL = "#0063A3";
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px", background: "#fff" };
const dma = (d: string | null) => (d ? d.split("-").reverse().join("-") : "");
const CHIP_ESTADO: Record<EstadoAccion, { fondo: string; texto: string }> = {
  abierta: { fondo: "#FDECEC", texto: "#B3261E" },
  en_proceso: { fondo: "#FFF3DC", texto: "#8A5A00" },
  cerrada: { fondo: "#E8F5EC", texto: "#1E6B3A" },
};
const chip = (fondo: string, texto: string): React.CSSProperties => ({ fontSize: 11, padding: "1px 7px", borderRadius: 10, fontWeight: 600, whiteSpace: "nowrap", background: fondo, color: texto });

type Filtro = "todas" | EstadoAccion;

export default function AccionesPunto({
  lista,
  seleccionada,
  puedeCrear,
  hayFotos,
  fechaDe,
  alNueva,
  alVer,
  alAbrir,
  alVerTodas,
}: {
  lista: AccionVista[];
  /** The action chosen on the photo, the map or here: its card stands out. */
  seleccionada: string | null;
  puedeCrear: boolean;
  /** The point has a photo where a new action can be marked. */
  hayFotos: boolean;
  /** DD-MM-AAAA of a photo of the point, or "" when it is not in its list. */
  fechaDe: (capturaId: string) => string;
  alNueva: () => void;
  alVer: (id: string) => void;
  alAbrir: (id: string) => void;
  /** The project's list of actions, filtered by this point (Excel, every filter). */
  alVerTodas?: () => void;
}) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const hoy = hoyBogota();
  const c = contarAcciones(lista);
  const visibles = accionesDelPunto(lista, filtro, hoy);
  const tarjetas = useRef(new Map<string, HTMLDivElement>());

  // The action chosen elsewhere is brought into sight (only inside the panel's scroll).
  useEffect(() => {
    if (seleccionada) tarjetas.current.get(seleccionada)?.scrollIntoView({ block: "nearest" });
  }, [seleccionada]);

  const filtros: { id: Filtro; texto: string; n: number }[] = [
    { id: "todas", texto: "Todas", n: c.todas },
    { id: "abierta", texto: "Abiertas", n: c.abierta },
    { id: "en_proceso", texto: "En proceso", n: c.en_proceso },
    { id: "cerrada", texto: "Cerradas", n: c.cerrada },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {puedeCrear && (
        <button
          style={{ border: "none", borderRadius: 6, background: hayFotos ? AZUL : "var(--tc-gray-300)", color: "#fff", fontWeight: 600, fontSize: 13, padding: "8px 10px", cursor: hayFotos ? "pointer" : "default", fontFamily: "inherit" }}
          onClick={alNueva}
          disabled={!hayFotos}
          title={hayFotos ? "Va a la foto 360°: haga clic en el sitio donde va la acción" : "Suba una foto 360 del punto para marcar acciones sobre ella"}
        >
          ＋ Nueva acción en la foto
        </button>
      )}

      {c.todas > 0 && (
        <div role="radiogroup" aria-label="Filtrar por estado" style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
          {filtros.map((f) => {
            const on = filtro === f.id;
            return (
              <button
                key={f.id}
                role="radio"
                aria-checked={on}
                onClick={() => setFiltro(f.id)}
                style={{ border: `1px solid ${on ? AZUL : "var(--tc-gray-300)"}`, background: on ? "#E6F1FB" : "#fff", color: on ? AZUL : "var(--tc-gray-700)", fontWeight: on ? 600 : 400, borderRadius: 14, padding: "2px 10px", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}
              >
                {f.texto} ({f.n})
              </button>
            );
          })}
        </div>
      )}

      {c.todas === 0 && (
        <p style={{ fontSize: 12, color: "var(--tc-gray-600)", margin: 0 }}>
          Este punto no tiene acciones.{puedeCrear ? (hayFotos ? " Use «Nueva acción en la foto» y haga clic en el sitio de la foto donde va." : " Suba una foto 360 para marcar acciones sobre ella.") : ""}
        </p>
      )}
      {c.todas > 0 && visibles.length === 0 && <p style={{ fontSize: 12, color: "var(--tc-gray-600)", margin: 0 }}>No hay acciones con ese estado.</p>}

      {visibles.map((a) => {
        const color = a.estado === "cerrada" ? "#78909C" : COLOR_PRIORIDAD[a.prioridad];
        const elegida = a.id === seleccionada;
        const vencida = estaVencida(a, hoy);
        const fecha = fechaDe(a.capturaId);
        return (
          <div
            key={a.id}
            ref={(el) => {
              if (el) tarjetas.current.set(a.id, el);
              else tarjetas.current.delete(a.id);
            }}
            style={{ display: "flex", gap: 8, background: elegida ? "#F3F8FD" : "#fff", border: `${elegida ? 2 : 1}px solid ${elegida ? AZUL : "var(--tc-gray-200)"}`, borderRadius: 8, padding: elegida ? "7px 9px" : "8px 10px", opacity: a.estado === "cerrada" ? 0.8 : 1 }}
          >
            <span aria-hidden style={{ flex: "none", marginTop: 1 }} dangerouslySetInnerHTML={{ __html: htmlPin(color).replace('width="30" height="40"', 'width="18" height="24"') }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                <b style={{ fontSize: 13, flex: 1, minWidth: 0, wordBreak: "break-word" }}>{a.titulo}</b>
                <span style={chip(CHIP_ESTADO[a.estado].fondo, CHIP_ESTADO[a.estado].texto)}>{NOMBRE_ESTADO_ACCION[a.estado]}</span>
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                <span style={chip("#EEF0F2", "#374151")}>{NOMBRE_TIPO[a.tipo]}</span>
                <span style={{ ...chip("#fff", "#374151"), border: `1px solid ${COLOR_PRIORIDAD[a.prioridad]}` }}>Prioridad {NOMBRE_PRIORIDAD[a.prioridad].toLowerCase()}</span>
              </div>
              <div style={{ fontSize: 11.5, color: "var(--tc-gray-600)", marginTop: 4 }}>
                {[
                  NOMBRE_OFICIO[a.oficio],
                  a.destinatarioNombre ? `Para: ${a.destinatarioNombre}` : "",
                  a.vence ? `Vence ${dma(a.vence)}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {vencida && <b style={{ color: "#B3261E" }}> · vencida</b>}
              </div>
              {fecha && <div style={{ fontSize: 11, color: "var(--tc-gray-500)", marginTop: 2 }}>Marcada en la foto del {fecha}</div>}
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                <button style={{ ...boton, borderColor: AZUL, color: AZUL }} onClick={() => alVer(a.id)} title="Va a la foto 360° y la gira hasta la acción">
                  👁 Ver en la foto
                </button>
                <button style={boton} onClick={() => alAbrir(a.id)} title="Abre la acción sobre la foto para verla o editarla">
                  Abrir
                </button>
              </div>
            </div>
          </div>
        );
      })}

      {alVerTodas && c.todas > 0 && (
        <button style={{ ...linkButton, alignSelf: "flex-end", color: AZUL, fontSize: 12, padding: "2px 0" }} onClick={alVerTodas} title="La lista de acciones del proyecto, filtrada por este punto (con exportar a Excel)">
          Ver en la lista del proyecto →
        </button>
      )}
    </div>
  );
}
