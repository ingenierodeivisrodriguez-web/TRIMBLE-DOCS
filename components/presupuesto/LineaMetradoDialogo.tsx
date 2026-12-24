"use client";

import { useState } from "react";
import { nuevoId } from "../../lib/presupuesto/doc";
import { editable, fmt, fmtCantidad } from "../../lib/presupuesto/format";
import { formulaLinea, parcialLinea } from "../../lib/presupuesto/metradoManual";
import type { LineaMetrado } from "../../lib/presupuesto/types";
import { parseNumberInput } from "../../lib/propiedades/values";
import { acceptButton, Modal } from "./ui";
import m from "./modus.module.css";

type Forma = "medidas" | "cantidad";

/** What was typed in a number field: empty, a number, or something that isn't one. */
function leer(texto: string): { vacio: boolean; valor: number | null } {
  const t = texto.trim().replace(/[−–]/g, "-");
  if (!t) return { vacio: true, valor: null };
  return { vacio: false, valor: parseNumberInput(t) };
}

const comoTexto = (n: number | null | undefined) => (n === null || n === undefined ? "" : editable(n, 4));

/**
 * Adds or edits a line of the partida's manual metrado: what it is and where, and its
 * N.º de veces × largo × ancho × alto, or a quantity written directly.
 */
export default function LineaMetradoDialogo({
  linea,
  unidad,
  metrado,
  onAceptar,
  onClose,
}: {
  /** The line to edit (null: a new one). */
  linea: LineaMetrado | null;
  unidad: string;
  /** The partida's metrado now and whether the line adds to it (not while it is typed by hand). */
  metrado: { valor: number; suma: boolean };
  onAceptar: (linea: LineaMetrado) => void;
  onClose: () => void;
}) {
  const und = unidad.trim();
  const [descripcion, setDescripcion] = useState(linea?.descripcion ?? "");
  const [ubicacion, setUbicacion] = useState(linea?.ubicacion ?? "");
  const [forma, setForma] = useState<Forma>(linea && linea.cantidad !== null ? "cantidad" : "medidas");
  const [veces, setVeces] = useState(comoTexto(linea?.veces));
  const [largo, setLargo] = useState(comoTexto(linea?.largo));
  const [ancho, setAncho] = useState(comoTexto(linea?.ancho));
  const [alto, setAlto] = useState(comoTexto(linea?.alto));
  const [cantidad, setCantidad] = useState(comoTexto(linea?.cantidad));
  const [intento, setIntento] = useState(false);

  // ---- what was typed, field by field
  const errores: Record<string, string> = {};
  if (!descripcion.trim()) errores.descripcion = "Escriba qué es (por ejemplo, «Losa de escalera»).";
  const v = leer(veces);
  if (!v.vacio && v.valor === null) errores.veces = "No es un número.";
  else if (v.valor === 0) errores.veces = "No puede ser 0: déjelo vacío para contar una vez.";
  const dims = { largo: leer(largo), ancho: leer(ancho), alto: leer(alto) };
  const c = leer(cantidad);
  if (forma === "medidas") {
    for (const [k, d] of Object.entries(dims)) {
      if (!d.vacio && d.valor === null) errores[k] = "No es un número.";
      else if (d.valor !== null && d.valor < 0) errores[k] = "Las medidas no van en negativo: para descontar, use el N.º de veces en negativo.";
    }
    if (Object.values(dims).every((d) => d.vacio)) errores.medidas = "Escriba al menos una medida.";
  } else if (c.vacio) errores.cantidad = "Escriba la cantidad.";
  else if (c.valor === null) errores.cantidad = "No es un número.";
  const valida = Object.keys(errores).length === 0;

  const nueva: LineaMetrado = {
    id: linea?.id ?? nuevoId(),
    descripcion: descripcion.trim(),
    ubicacion: ubicacion.trim(),
    veces: v.valor,
    largo: forma === "medidas" ? dims.largo.valor : null,
    ancho: forma === "medidas" ? dims.ancho.valor : null,
    alto: forma === "medidas" ? dims.alto.valor : null,
    cantidad: forma === "cantidad" ? c.valor : null,
  };
  const parcial = parcialLinea(nueva);
  const antes = linea && metrado.suma ? parcialLinea(linea) : 0;
  const despues = metrado.suma ? Math.round((metrado.valor - antes + parcial) * 100) / 100 : metrado.valor;

  const aceptar = () => {
    setIntento(true);
    if (valida) onAceptar(nueva);
  };
  // A wrong number shows while typing; a missing one only after trying to accept.
  const vacioDe: Record<string, boolean> = { veces: v.vacio, largo: dims.largo.vacio, ancho: dims.ancho.vacio, alto: dims.alto.vacio, cantidad: c.vacio };
  const error = (campo: string) => (errores[campo] && (intento || !vacioDe[campo]) ? errores[campo] : "");
  const campoNum = (id: string, etiqueta: string, valor: string, set: (t: string) => void, ayuda?: string) => (
    <label className={m.lmCampo}>
      <span className={m.lmEtiqueta}>{etiqueta}</span>
      <input
        type="text"
        inputMode="decimal"
        className={error(id) ? m.lmInputError : m.lmInput}
        value={valor}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && aceptar()}
        aria-invalid={!!error(id)}
        aria-label={etiqueta}
        placeholder={ayuda}
      />
      {error(id) && <span className={m.lmError}>{error(id)}</span>}
    </label>
  );

  return (
    <Modal
      title={linea ? "Editar línea del metrado manual" : "Agregar metrado manual"}
      onClose={onClose}
      width={640}
      footer={
        <>
          <button type="button" onClick={onClose} style={{ ...acceptButton, background: "#e6e9ee", color: "var(--tc-gray-700)" }}>
            Cancelar
          </button>
          <button type="button" onClick={aceptar} style={{ ...acceptButton, opacity: intento && !valida ? 0.6 : 1 }}>
            {linea ? "Guardar la línea" : "Agregar la línea"}
          </button>
        </>
      }
    >
      <div className={m.lm}>
        <p className={m.lmNota}>
          Para lo que el modelo no tiene o no mide bien. La línea se suma al metrado de la partida, queda marcada «Manual» en la memoria de cantidades y se guarda con
          «Guardar» del presupuesto, con su registro en el historial.
        </p>
        <div className={m.lmFila}>
          <label className={m.lmCampoAncho}>
            <span className={m.lmEtiqueta}>Descripción</span>
            <input
              type="text"
              className={intento && errores.descripcion ? m.lmInputError : m.lmInput}
              value={descripcion}
              maxLength={300}
              autoFocus
              onChange={(e) => setDescripcion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && aceptar()}
              placeholder="Losa de escalera, dado de fundación, vano de ducto…"
              aria-label="Descripción"
            />
            {intento && errores.descripcion && <span className={m.lmError}>{errores.descripcion}</span>}
          </label>
          <label className={m.lmCampo}>
            <span className={m.lmEtiqueta}>Ubicación</span>
            <input
              type="text"
              className={m.lmInput}
              value={ubicacion}
              maxLength={120}
              onChange={(e) => setUbicacion(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && aceptar()}
              placeholder="Piso 2, eje 3-4"
              aria-label="Ubicación"
            />
          </label>
        </div>
        <fieldset className={m.lmForma}>
          <legend className={m.lmEtiqueta}>Cómo se mide</legend>
          <label>
            <input type="radio" name="forma-linea" checked={forma === "medidas"} onChange={() => setForma("medidas")} /> Por medidas (largo × ancho × alto)
          </label>
          <label>
            <input type="radio" name="forma-linea" checked={forma === "cantidad"} onChange={() => setForma("cantidad")} /> Cantidad directa
          </label>
        </fieldset>
        <div className={m.lmFila}>
          {campoNum("veces", "N.º de veces", veces, setVeces, "1")}
          {forma === "medidas" ? (
            <>
              {campoNum("largo", "Largo (m)", largo, setLargo)}
              {campoNum("ancho", "Ancho (m)", ancho, setAncho)}
              {campoNum("alto", "Alto (m)", alto, setAlto)}
            </>
          ) : (
            campoNum("cantidad", `Cantidad${und ? ` (${und})` : ""}`, cantidad, setCantidad)
          )}
        </div>
        {intento && errores.medidas && <p className={m.lmError}>{errores.medidas}</p>}
        <p className={m.lmAyuda}>
          {forma === "medidas" ? "Las medidas vacías no multiplican (para un área, deje el alto vacío). " : ""}Sin N.º de veces cuenta una vez. Para descontar (un vano, un ducto),
          escriba el N.º de veces en negativo, por ejemplo -1.
        </p>
        <div className={m.lmParcial} role="status">
          <span>
            Parcial: {valida ? formulaLinea(nueva) : "—"} = <b>{valida ? fmtCantidad(parcial) : "—"}</b> {und}
          </span>
          <span>
            {metrado.suma
              ? valida
                ? `Metrado de la partida: ${fmt(metrado.valor)} → ${fmt(despues)} ${und}`
                : `Metrado de la partida: ${fmt(metrado.valor)} ${und}`
              : "La partida está en metrado escrito: la línea no suma hasta que el metrado salga del modelo."}
          </span>
        </div>
      </div>
    </Modal>
  );
}
