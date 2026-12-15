"use client";

import { useState } from "react";
import { conflictoVacio, type Conflicto } from "../../lib/presupuesto/conflicto";
import { fecha } from "../../lib/presupuesto/format";
import m from "./modus.module.css";

const TIPOS = { cambiada: "Cambiada", creada: "Nueva", eliminada: "Eliminada" } as const;

export interface TextosConflicto {
  /** "el presupuesto" */
  documento: string;
  /** "partida(s)" */
  filas: string;
  /** When the other person changed nothing of the rows. */
  vacio: string;
}
const TEXTOS_PRESUPUESTO: TextosConflicto = {
  documento: "el presupuesto",
  filas: "partida(s)",
  vacio: "No cambió partidas, precios ni capítulos: puede guardar su versión encima sin perder nada de lo suyo.",
};
export const TEXTOS_PROGRAMACION: TextosConflicto = {
  documento: "la programación",
  filas: "actividad(es)",
  vacio: "No cambió actividades, fechas ni el calendario: puede guardar su versión encima sin perder nada de lo suyo.",
};

/**
 * Red banner when someone else saved the budget while this person was editing:
 * what the other person changed, partida by partida, next to what this person
 * has, before choosing to reload theirs or save this one over it.
 */
export default function ConflictoGuardado({
  conflicto,
  quien,
  cuando,
  canEdit,
  saving,
  onRecargar,
  onGuardarEncima,
  textos = TEXTOS_PRESUPUESTO,
}: {
  conflicto: Conflicto;
  quien: string | null;
  cuando: string | null;
  canEdit: boolean;
  saving: boolean;
  onRecargar: () => void;
  onGuardarEncima: () => void;
  /** What was saved and what its rows are (the budget's by default; the schedule uses its own). */
  textos?: TextosConflicto;
}) {
  const [abierto, setAbierto] = useState(true);
  const vacio = conflictoVacio(conflicto);
  const n = conflicto.partidas.length;
  return (
    <section className={m.conflicto} role="alert" aria-label={`Otra persona guardó ${textos.documento}`}>
      <div className={m.conflictoCab}>
        <div>
          <strong>{quien ?? "Otra persona"} guardó {textos.documento}{cuando ? ` el ${fecha(cuando)}` : ""} mientras usted editaba.</strong>{" "}
          {vacio
            ? textos.vacio
            : `Cambió ${n} ${textos.filas}${conflicto.precios.length ? `, ${conflicto.precios.length} precio(s)` : ""}${conflicto.otros.length ? " y otras partes" : ""}.${
                conflicto.choques ? ` ${conflicto.choques} cambio(s) chocan con los suyos (en rojo).` : " Ninguno choca con lo que usted cambió."
              }`}
        </div>
        <div className={m.conflictoBotones}>
          {!vacio && (
            <button type="button" className={m.btn} onClick={() => setAbierto((a) => !a)} aria-expanded={abierto}>
              {abierto ? "Ocultar diferencias" : "Ver diferencias"}
            </button>
          )}
          <button type="button" className={m.btn} onClick={onRecargar} disabled={saving} title="Carga la versión guardada por la otra persona; se pierden sus cambios sin guardar">
            Recargar la suya
          </button>
          {canEdit && (
            <button type="button" className={m.peligro} onClick={onGuardarEncima} disabled={saving} title="Guarda su versión y reemplaza la de la otra persona">
              Guardar la mía encima
            </button>
          )}
        </div>
      </div>
      {abierto && !vacio && (
        <div className={m.conflictoCuerpo}>
          {conflicto.partidas.map((p) => (
            <div key={p.itemId} className={m.conflictoPartida} data-choque={p.choque || undefined}>
              <div className={m.conflictoNombre}>
                <span className={m.conflictoTipo} data-tipo={p.tipo}>{TIPOS[p.tipo]}</span>
                <strong>{p.nombre}</strong>
                <span className={m.conflictoSp}>{p.subpresupuesto}</span>
                {p.tipo === "eliminada" && p.choque && <span className={m.conflictoAviso}>usted la había cambiado</span>}
              </div>
              {p.campos.length > 0 && (
                <table className={m.conflictoTabla}>
                  <thead>
                    <tr>
                      <th>Dato</th>
                      <th>Antes</th>
                      <th>{quien ?? "Otra persona"}</th>
                      <th>Usted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {p.campos.map((c) => (
                      <tr key={c.campo} data-choque={c.choque || undefined}>
                        <td>{c.campo}</td>
                        <td>{c.base}</td>
                        <td>{c.suya}</td>
                        <td>{c.mia}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
          {conflicto.precios.length > 0 && (
            <div className={m.conflictoPartida}>
              <div className={m.conflictoNombre}>
                <strong>Precios de insumos</strong>
              </div>
              <table className={m.conflictoTabla}>
                <thead>
                  <tr>
                    <th>Insumo</th>
                    <th>Antes</th>
                    <th>{quien ?? "Otra persona"}</th>
                    <th>Usted</th>
                  </tr>
                </thead>
                <tbody>
                  {conflicto.precios.map((p) => (
                    <tr key={p.insumoId} data-choque={p.choque || undefined}>
                      <td>{p.descripcion}</td>
                      <td>{p.base}</td>
                      <td>{p.suya}</td>
                      <td>{p.mia}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {conflicto.otros.length > 0 && (
            <div className={m.conflictoPartida}>
              <div className={m.conflictoNombre}>
                <strong>También cambió</strong>
              </div>
              <ul className={m.conflictoOtros}>
                {conflicto.otros.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
