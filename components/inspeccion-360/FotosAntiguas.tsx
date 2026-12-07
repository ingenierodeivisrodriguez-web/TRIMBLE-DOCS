"use client";

// «Fotos antiguas», step 3 of the configuration (administrators, fase 3b of the owner's folder structure of
// 07-12-2026): the photos uploaded before it, still in «Inspección 360 / torre / piso / unidad / Cnn» with the
// old name, are copied one by one to their unit's folder with the new name. The list shows where each one
// goes before anything is done; the originals are never deleted here (the person removes them by hand).

import { useCallback, useEffect, useState } from "react";
import type { I360Api } from "../../lib/inspeccion-360/client";
import { fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import { carpetasAntiguas, type FotoAMover, type FotoMovida } from "../../lib/inspeccion-360/reorganizar";
import { acceptButton, linkButton, message, Notice } from "../presupuesto/ui";

const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "3px 8px" };
const ruta = (carpeta: string[], nombre: string) => [...carpeta.slice(1), nombre].join(" / ");

type Resultado = { ok: true; movida: FotoMovida } | { ok: false; texto: string };

export default function FotosAntiguas({ api }: { api: I360Api }) {
  const [fotos, setFotos] = useState<FotoAMover[] | null>(null);
  const [error, setError] = useState("");
  const [moviendo, setMoviendo] = useState<{ hechos: number; total: number } | null>(null);
  const [resultados, setResultados] = useState<Map<string, Resultado>>(new Map());

  const cargar = useCallback(() => {
    setError("");
    setResultados(new Map());
    setFotos(null);
    api.fotosAntiguas().then(setFotos, (err) => {
      setFotos([]);
      setError(message(err));
    });
  }, [api]);

  useEffect(cargar, [cargar]);

  /** Copies each photo of the list, one after another (Trimble takes a moment with each one). */
  async function reorganizar(lista: FotoAMover[]) {
    if (!lista.length) return;
    const r = new Map(resultados);
    setMoviendo({ hechos: 0, total: lista.length });
    for (const [i, f] of lista.entries()) {
      try {
        r.set(f.fotoId, { ok: true, movida: await api.reorganizarFoto(f.fotoId) });
      } catch (err) {
        r.set(f.fotoId, { ok: false, texto: message(err).replace(/^La foto sigue en su carpeta antigua y abre igual; no se pudo copiar a la nueva: /, "no se copió: ") });
      }
      setResultados(new Map(r));
      setMoviendo({ hechos: i + 1, total: lista.length });
    }
    setMoviendo(null);
  }

  const lista = fotos ?? [];
  const pendientes = lista.filter((f) => !resultados.get(f.fotoId)?.ok);
  const fallidas = lista.filter((f) => resultados.get(f.fotoId)?.ok === false);
  const sinEmpezar = pendientes.filter((f) => !resultados.has(f.fotoId));
  const movidas = [...resultados.values()].flatMap((r) => (r.ok && !r.movida.yaEstaba ? [r.movida] : []));
  // A folder that still keeps a photo not copied yet is never offered for deletion.
  const ocupadas = new Set(pendientes.map((f) => f.carpetaAntigua.join(" / ")));
  const carpetas = carpetasAntiguas(movidas).filter((c) => !ocupadas.has(c));

  return (
    <div style={{ marginTop: 8 }}>
      <p style={{ fontSize: 12, color: "var(--tc-gray-500)", margin: "0 0 6px" }}>
        Las fotos subidas antes del 07-12-2026 quedaron en una carpeta por punto (Inspección 360 / torre / piso / unidad / C01) con el nombre antiguo. Aquí se copian a la carpeta de su unidad con el nombre nuevo, la fecha primero, y la foto pasa a abrir desde la copia. Las originales no se borran.
      </p>
      {fotos === null && <p style={{ fontSize: 12 }}>Buscando las fotos de la estructura antigua…</p>}
      {error && <Notice kind="error" style={{ marginBottom: 6 }}>{error}</Notice>}
      {fotos !== null && !error && lista.length === 0 && (
        <Notice kind="info">Todas las fotos ya están en la estructura nueva: Inspección 360 / torre / piso / unidad.</Notice>
      )}
      {lista.length > 0 && (
        <>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "0 0 6px" }}>
            {moviendo ? (
              <button style={{ ...acceptButton, padding: "5px 12px", fontSize: 12.5 }} disabled>⏳ Copiando {moviendo.hechos} de {moviendo.total}…</button>
            ) : sinEmpezar.length > 0 && (
              <button
                style={{ ...acceptButton, padding: "5px 12px", fontSize: 12.5 }}
                onClick={() => reorganizar(sinEmpezar)}
                title="Copia cada foto a la carpeta de su unidad con el nombre nuevo; la original se queda donde está"
              >
                {sinEmpezar.length === lista.length ? (lista.length === 1 ? "⇄ Reorganizar la foto" : `⇄ Reorganizar las ${lista.length} fotos`) : sinEmpezar.length === 1 ? "⇄ Reorganizar la que falta" : `⇄ Reorganizar las ${sinEmpezar.length} que faltan`}
              </button>
            )}
            {!moviendo && fallidas.length > 0 && (
              <button style={boton} onClick={() => reorganizar(fallidas)}>Reintentar las que fallaron ({fallidas.length})</button>
            )}
            {!moviendo && resultados.size > 0 && (
              <button style={boton} onClick={cargar}>Volver a revisar</button>
            )}
          </div>
          {moviendo && <p style={{ fontSize: 11.5, color: "#6d4c00", margin: "0 0 6px" }}>No cierre el panel mientras copia: cada foto tarda unos segundos.</p>}
          {resultados.size > 0 && (
            <div style={{ fontSize: 11.5, color: "var(--tc-gray-500)", margin: "0 0 4px" }}>
              {movidas.length} copiada(s) · {fallidas.length} con error{sinEmpezar.length > 0 ? ` · ${sinEmpezar.length} sin empezar` : ""}
            </div>
          )}
          <div style={{ maxHeight: 340, overflow: "auto", border: "1px solid var(--tc-gray-200)", borderRadius: 4 }}>
            {lista.map((f) => {
              const r = resultados.get(f.fotoId);
              return (
                <div key={f.fotoId} style={{ fontSize: 11.5, padding: "5px 8px", borderBottom: "1px solid var(--tc-gray-100, #eef1f4)" }}>
                  <div>
                    <b>{f.codigo}</b> · {fmtFechaHora(f.tomadaEn)}
                    {f.anulada && <span style={{ color: "#8a1c14" }}> · captura anulada (se mueve igual)</span>}
                  </div>
                  <div style={{ color: "var(--tc-gray-500)", wordBreak: "break-all" }}>de: {ruta(f.carpetaAntigua, f.nombreAntiguo)}</div>
                  <div style={{ color: "#1d4f91", wordBreak: "break-all" }}>a: {ruta(f.carpetaNueva, r?.ok ? r.movida.nombreNuevo : f.nombreNuevo)}</div>
                  {r && (
                    <div style={{ color: r.ok ? "#1e6b2e" : "#b3261e" }}>
                      {r.ok ? (r.movida.yaEstaba ? "✓ ya estaba en la estructura nueva" : "✓ copiada") : `✕ ${r.texto}`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {carpetas.length > 0 && !moviendo && (
            <Notice kind="info" style={{ marginTop: 8 }}>
              Las originales siguen en {carpetas.length === 1 ? "esta carpeta" : "estas carpetas"}, y ya no se usan. Cuando compruebe que las fotos abren bien desde el panel, puede borrar a mano en Trimble Connect solo la última carpeta de cada ruta (C01, C02…); la de la unidad guarda las fotos nuevas:
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {carpetas.map((c) => <li key={c}>{c}</li>)}
              </ul>
            </Notice>
          )}
        </>
      )}
    </div>
  );
}
