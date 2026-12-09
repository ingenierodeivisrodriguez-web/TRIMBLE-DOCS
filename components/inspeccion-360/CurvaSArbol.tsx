"use client";

// «Qué medir» of the Curva S (Fase 3, 09-12-2026): Disciplina › Categoría › Familia › Elemento with
// checkboxes. What is marked is what the curve, the indicators and the table add up; «Agrupar por»
// chooses the bands of the chart and the rows of the table. The logic is in curvaSGrupos.ts.

import { useMemo, useState } from "react";
import { unidadesDe } from "../../lib/inspeccion-360/curvaS";
import { AGRUPACIONES, type Agrupar, buscarEnArbol, estadoMarca, marcar, type NodoArbol } from "../../lib/inspeccion-360/curvaSGrupos";
import { linkButton } from "../presupuesto/ui";
import { cantidadTexto, Casilla, copCorto } from "./curvaSUi";

const MAX_HIJOS = 150;
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 9px", background: "#fff" };

/** A node's main quantity (the unit with most cost), worked out once per node. */
const medidas = new WeakMap<NodoArbol, string>();
function medidaDe(n: NodoArbol): string {
  let m = medidas.get(n);
  if (m === undefined) {
    const u = unidadesDe(n.elementos)[0];
    m = u ? `${cantidadTexto(u.cantidad)} ${u.unidad}` : "";
    medidas.set(n, m);
  }
  return m;
}

function valorNodo(n: NodoArbol): string {
  const el = `${n.elementos.length.toLocaleString("es-CO")} el.`;
  if (n.nivel === 0) return `${copCorto(n.costo)} · ${el}`;
  if (n.nivel === 3) return medidaDe(n) || copCorto(n.costo);
  return `${el} · ${medidaDe(n) || copCorto(n.costo)}`;
}

export interface PropsArbol {
  nodos: NodoArbol[];
  fuera: ReadonlySet<string>;
  onFuera: (fuera: Set<string>) => void;
  agrupar: Agrupar;
  onAgrupar: (a: Agrupar) => void;
  /** Planned cost of every element of the curve (the footer's «de …»). */
  costoTotal: number;
  /** Leaves the marked elements to be highlighted in the 3D viewer; absent: not offered. */
  onResaltar?: () => void;
  resaltando?: boolean;
  nota?: React.ReactNode;
}

export default function CurvaSArbol({ nodos, fuera, onFuera, agrupar, onAgrupar, costoTotal, onResaltar, resaltando, nota }: PropsArbol) {
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set());
  const [cerrados, setCerrados] = useState<Set<string>>(() => new Set());
  const [buscar, setBuscar] = useState("");
  const busqueda = useMemo(() => buscarEnArbol(nodos, buscar), [nodos, buscar]);
  // Disciplines start open; a search opens what it needs.
  const abierto = (n: NodoArbol) => (n.nivel === 0 ? !cerrados.has(n.clave) : abiertos.has(n.clave) || busqueda.abrir.has(n.clave));
  const alternar = (n: NodoArbol) => {
    const set = n.nivel === 0 ? setCerrados : setAbiertos;
    const abrir = !abierto(n);
    set((s) => {
      const x = new Set(s);
      if ((n.nivel === 0) !== abrir) x.add(n.clave);
      else x.delete(n.clave);
      return x;
    });
  };

  const todos = useMemo(() => nodos.flatMap((n) => n.elementos), [nodos]);
  const marcados = todos.filter((e) => !fuera.has(e.guid));
  const costoMarcado = marcados.reduce((s, e) => s + e.aportes.reduce((x, a) => x + a[0], 0), 0);
  const conMarca = (lista: NodoArbol[]) => lista.filter((n) => estadoMarca(n.elementos, fuera) !== "nada").length;
  const disciplinas = conMarca(nodos);
  const categorias = nodos.reduce((s, d) => s + conMarca(d.hijos.filter((c) => c.nivel === 1)), 0);

  const filas: React.ReactNode[] = [];
  const pintar = (n: NodoArbol, prof: number) => {
    const estado = estadoMarca(n.elementos, fuera);
    const tieneHijos = n.hijos.length > 0;
    const abre = tieneHijos && abierto(n);
    filas.push(
      <div
        key={n.clave}
        onClick={() => tieneHijos && alternar(n)}
        style={{
          display: "flex",
          alignItems: "center",
          gap: 5,
          padding: "2px 4px 2px " + (4 + prof * 14) + "px",
          cursor: tieneHijos ? "pointer" : "default",
          color: estado === "nada" ? "var(--tc-gray-500)" : undefined,
          fontWeight: n.nivel === 0 ? 600 : 400,
          fontSize: 12.5,
        }}
      >
        <span style={{ width: 10, flex: "0 0 10px", fontSize: 9, color: "var(--tc-gray-500)" }}>{tieneHijos ? (abre ? "▾" : "▸") : ""}</span>
        <Casilla estado={estado} onChange={(m) => onFuera(marcar(fuera, n.elementos, m))} titulo={estado === "todo" ? "Quitar de lo que se mide" : "Medir"} />
        {n.color && <span style={{ width: 9, height: 9, borderRadius: 2, background: n.color, flex: "0 0 9px" }} />}
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={n.etiqueta}>
          {n.etiqueta}
        </span>
        <span style={{ fontSize: 11, color: "var(--tc-gray-600)", whiteSpace: "nowrap" }}>{valorNodo(n)}</span>
      </div>,
    );
    if (!abre) return;
    n.hijos.slice(0, MAX_HIJOS).forEach((h) => pintar(h, prof + 1));
    if (n.hijos.length > MAX_HIJOS)
      filas.push(
        <div key={`${n.clave}+`} style={{ fontSize: 11.5, color: "var(--tc-gray-500)", padding: `2px 4px 2px ${4 + (prof + 1) * 14 + 15}px` }}>
          … y {(n.hijos.length - MAX_HIJOS).toLocaleString("es-CO")} más: búsquelos por su nombre.
        </div>,
      );
  };
  busqueda.nodos.forEach((n) => pintar(n, 0));

  return (
    <div style={{ border: "1px solid var(--tc-gray-300)", borderRadius: 6, background: "#fff", padding: 8, display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}>
      <div>
        <b style={{ fontSize: 13 }}>Qué medir</b> <span style={{ fontSize: 11.5, color: "var(--tc-gray-500)" }}>(marque o desmarque)</span>
      </div>
      <div>
        <div style={{ fontSize: 11, color: "var(--tc-gray-500)", marginBottom: 3 }}>Agrupar por</div>
        <div role="group" aria-label="Agrupar por" style={{ display: "flex", border: "1px solid var(--tc-gray-300)", borderRadius: 4, overflow: "hidden" }}>
          {AGRUPACIONES.map(([v, t]) => (
            <button
              key={v}
              type="button"
              aria-pressed={agrupar === v}
              onClick={() => onAgrupar(v)}
              style={{ flex: 1, border: "none", borderLeft: v === "disciplina" ? "none" : "1px solid var(--tc-gray-300)", padding: "4px 2px", cursor: "pointer", fontFamily: "inherit", fontSize: 11.5, background: agrupar === v ? "var(--tc-blue-600)" : "#fff", color: agrupar === v ? "#fff" : "var(--tc-gray-700)" }}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      <input
        type="search"
        value={buscar}
        onChange={(e) => setBuscar(e.target.value)}
        placeholder="🔍 Buscar categoría, familia o elemento…"
        style={{ fontSize: 12.5, padding: "5px 7px", border: "1px solid var(--tc-gray-300)", borderRadius: 4, fontFamily: "inherit" }}
      />
      <div style={{ maxHeight: 460, overflowY: "auto", margin: "0 -4px" }}>
        {filas.length ? filas : <div style={{ fontSize: 12, color: "var(--tc-gray-500)", padding: 6 }}>{buscar ? "Nada coincide con la búsqueda." : "No hay elementos con este filtro."}</div>}
      </div>
      <div style={{ borderTop: "1px solid var(--tc-gray-200, #e8eaed)", paddingTop: 6, fontSize: 12, color: "#0b57d0" }}>
        Marcado: <b>{disciplinas}</b> {disciplinas === 1 ? "disciplina" : "disciplinas"} · <b>{categorias}</b> {categorias === 1 ? "categoría" : "categorías"} · <b>{marcados.length.toLocaleString("es-CO")}</b>{" "}
        {marcados.length === 1 ? "elemento" : "elementos"} · <b>{copCorto(costoMarcado)}</b> de {copCorto(costoTotal)}
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {onResaltar && (
          <button style={{ ...boton, color: "#0063a3", borderColor: "#0063a3" }} onClick={onResaltar} disabled={resaltando || !marcados.length} title="Abre el visor 3D y selecciona allí los elementos marcados">
            {resaltando ? "⏳ Resaltando…" : "Resaltar en el modelo 3D"}
          </button>
        )}
        <button style={boton} onClick={() => onFuera(marcar(fuera, todos, true))} title="Marcar todo lo que muestra el filtro">
          Todo
        </button>
        <button style={boton} onClick={() => onFuera(marcar(fuera, todos, false))} title="Desmarcar todo lo que muestra el filtro">
          Limpiar
        </button>
      </div>
      {nota}
    </div>
  );
}
