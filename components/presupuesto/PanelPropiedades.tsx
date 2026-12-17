"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { filtrarFicha, type FichaElemento } from "../../lib/presupuesto/propiedadesElemento";
import m from "./modus.module.css";
import { message } from "./ui";

type Estado =
  | { tipo: "cargando" }
  | { tipo: "sinVisor" }
  | { tipo: "vacio" }
  | { tipo: "error"; texto: string }
  | { tipo: "listo"; ficha: FichaElemento };

/**
 * Every property set of the element picked in the memoria or in the panel's
 * viewer, read from the loaded model version. Read-only for everyone: nothing
 * here writes to Trimble.
 */
export default function PanelPropiedades({ canal }: { canal: CanalVisor }) {
  const [estado, setEstado] = useState<Estado>({ tipo: "cargando" });
  const [filtro, setFiltro] = useState("");
  const turno = useRef(0);

  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const leer = () => {
      const n = ++turno.current;
      const p = canal.leerPropiedades();
      if (!p) return setEstado({ tipo: "sinVisor" });
      setEstado((e) => (e.tipo === "listo" ? e : { tipo: "cargando" }));
      p.then(
        (ficha) => n === turno.current && setEstado(ficha ? { tipo: "listo", ficha } : { tipo: "vacio" }),
        (err) => n === turno.current && setEstado({ tipo: "error", texto: message(err) })
      );
    };
    leer();
    // A selection change in the viewer comes in bursts: read once it settles.
    const quitar = canal.suscribirSeleccion(() => {
      clearTimeout(espera);
      espera = setTimeout(leer, 150);
    });
    return () => {
      clearTimeout(espera);
      quitar();
      turno.current++;
    };
  }, [canal]);

  const grupos = useMemo(() => (estado.tipo === "listo" ? filtrarFicha(estado.ficha.grupos, filtro) : []), [estado, filtro]);

  return (
    <section className={m.propPanel} aria-label="Propiedades del elemento" aria-busy={estado.tipo === "cargando"}>
      {estado.tipo === "cargando" && (
        <div className={m.propEsqueleto} aria-hidden>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className={m.esqueleto} />
          ))}
        </div>
      )}
      {estado.tipo === "sinVisor" && <p className={m.propMensaje}>Espere a que el visor de arriba muestre la partida; luego elija un elemento.</p>}
      {estado.tipo === "vacio" && (
        <p className={m.propMensaje}>Elija un elemento: una fila de la memoria de cantidades o un elemento en el visor de arriba.</p>
      )}
      {estado.tipo === "error" && (
        <p className={m.propError} role="alert">
          No se pudieron leer las propiedades del modelo: {estado.texto}
        </p>
      )}
      {estado.tipo === "listo" && (
        <>
          <div className={m.propCabeza}>
            <strong>{estado.ficha.nombre}</strong>
            <span>
              {[estado.ficha.clase, estado.ficha.modelo].filter(Boolean).join(" · ")}
              {estado.ficha.ifcGuid && <span className={m.num}> · {estado.ficha.ifcGuid}</span>}
            </span>
          </div>
          <input
            type="search"
            className={m.propFiltro}
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            placeholder="Filtrar parámetro..."
            aria-label="Filtrar parámetro"
          />
          <div className={m.propLista}>
            {grupos.length === 0 && (
              <p className={m.propMensaje}>{estado.ficha.grupos.length ? `Ningún parámetro contiene «${filtro.trim()}».` : "El modelo no trae propiedades para este elemento."}</p>
            )}
            {grupos.map((g) => (
              <details key={g.nombre} open className={m.propGrupo}>
                <summary>
                  {g.nombre} <span className={m.propCuenta}>{g.filas.length}</span>
                </summary>
                <dl>
                  {g.filas.map((f, i) => (
                    <div key={`${f.nombre}-${i}`} className={m.propFila}>
                      <dt title={f.nombre}>{f.nombre}</dt>
                      <dd className={f.numero ? m.propNumero : undefined} title={f.valor}>
                        {f.valor}
                      </dd>
                    </div>
                  ))}
                </dl>
              </details>
            ))}
          </div>
          <p className={m.propPie}>Solo lectura: los valores vienen del modelo cargado y no se modifican en Trimble.</p>
        </>
      )}
    </section>
  );
}
