"use client";

import { useState } from "react";
import { NOMBRE_FRECUENCIA } from "../../lib/publicar/periodo";
import { NOMBRE_PROPOSITO, persona } from "../../lib/publicar/formato";
import type { Paquete } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import { Boton, Caja, Icono, Nota } from "./ui/piezas";
import s from "./ui/publicar.module.css";

/** "+ Cargar paquete": all the packages of this project, to use one or take it off the list. */
export function CargarPaquete({ paquetes, puedeCambiar, onUsar, onEliminar, onCerrar }: { paquetes: Paquete[]; puedeCambiar: (p: Paquete) => boolean; onUsar: (p: Paquete) => void; onEliminar: (p: Paquete) => Promise<void>; onCerrar: () => void }) {
  const [quitando, setQuitando] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function eliminar(p: Paquete) {
    if (!window.confirm(`¿Quitar el paquete “${p.nombre}” de la lista? Lo que ya se publicó con él sigue igual.`)) return;
    setQuitando(p.id);
    setError("");
    try {
      await onEliminar(p);
    } catch (err) {
      setError(message(err));
    } finally {
      setQuitando(null);
    }
  }

  return (
    <Caja titulo="Cargar un paquete" detalle="Llena el formulario con lo que se guardó. Puedes cambiar algo antes de publicar." ancho={720} onCerrar={onCerrar}>
      {error && <Nota tipo="error">{error}</Nota>}
      {!paquetes.length && <p className={s.vacio}>Todavía no hay paquetes en este proyecto. Elige los archivos, el destino y la carpeta, y pulsa «Guardar como paquete».</p>}
      {paquetes.map((p) => (
        <div key={p.id} className={s.linea} style={{ alignItems: "flex-start", borderBottom: "1px solid var(--borde)", paddingBottom: 12 }}>
          <div style={{ flex: 1, minWidth: 220, overflowWrap: "anywhere" }}>
            <strong>{p.nombre}</strong> <span className={s.tenue}>({p.elementos.length})</span>
            <div className={s.lugar}>{p.elementos.slice(0, 4).map((e) => e.nombre).join(", ")}{p.elementos.length > 4 ? ` y ${p.elementos.length - 4} más` : ""}</div>
            <div className={s.lugar}>→ {p.carpetaRuta}</div>
            <div className={s.lugar}>{[NOMBRE_FRECUENCIA[p.frecuencia], p.proposito ? NOMBRE_PROPOSITO[p.proposito] : "", `guardado por ${persona(p.creadoPor).nombre || "sin dato"}`].filter(Boolean).join(" · ")}</div>
          </div>
          <div className={s.acciones}>
            {puedeCambiar(p) && (
              <Boton pequeno disabled={!!quitando} onClick={() => eliminar(p)} aria-label={`Quitar el paquete ${p.nombre}`} title="Quitar de la lista">
                <Icono nombre="borrar" tamano={15} />
              </Boton>
            )}
            <Boton pequeno tipo="primario" disabled={!!quitando} onClick={() => onUsar(p)}>
              Usar
            </Boton>
          </div>
        </div>
      ))}
    </Caja>
  );
}

/** "Guardar como paquete": asks the name; when one is loaded and the person may change it, it can be updated. */
export function GuardarPaquete({ cargado, onGuardar, onCerrar }: { cargado: Paquete | null; onGuardar: (nombre: string, id?: string) => Promise<void>; onCerrar: () => void }) {
  const [nombre, setNombre] = useState(cargado?.nombre ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar(id?: string) {
    setGuardando(true);
    setError("");
    try {
      await onGuardar(nombre.trim(), id);
    } catch (err) {
      setError(message(err));
      setGuardando(false);
    }
  }

  return (
    <Caja
      titulo="Guardar como paquete"
      detalle="Guarda los elementos, el destino, la carpeta, para qué sirve y cada cuánto se actualiza."
      ancho={560}
      onCerrar={onCerrar}
      pie={
        <div className={s["caja-botones"]}>
          {cargado && (
            <Boton disabled={!nombre.trim() || guardando} onClick={() => guardar(cargado.id)}>
              Actualizar “{cargado.nombre}”
            </Boton>
          )}
          <Boton tipo="primario" disabled={!nombre.trim() || guardando || nombre.trim() === cargado?.nombre} onClick={() => guardar()}>
            {guardando ? "Guardando…" : cargado ? "Guardar como nuevo" : "Guardar paquete"}
          </Boton>
        </div>
      }
    >
      {error && <Nota tipo="error">{error}</Nota>}
      <div>
        <label className={s.etiqueta} htmlFor="paquete-nombre">
          Nombre del paquete
        </label>
        <input id="paquete-nombre" className={s.campo} maxLength={80} value={nombre} placeholder="Por ejemplo: Entrega semanal coordinación" onChange={(e) => setNombre(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !cargado && nombre.trim() && !guardando && guardar()} />
      </div>
      <Nota>Los miembros de este proyecto podrán usarlo. Si tienes acceso completo en la carpeta destino, también podrán publicar en ella quienes no pertenecen a ese proyecto.</Nota>
    </Caja>
  );
}
