"use client";

import { useState } from "react";
import type { PublicarApi } from "../../lib/publicar/client";
import { contiene } from "../../lib/publicar/formato";
import type { CarpetaAutorizada, DestinoInfo } from "../../lib/publicar/types";
import { Ruta, useCarpeta } from "./ElegirOrigen";
import { Boton, Buscador, Caja, Icono, Nota } from "./ui/piezas";
import s from "./ui/publicar.module.css";

export interface CarpetaElegida {
  id: string;
  /** "Proyecto / Obra / Planos". */
  ruta: string;
}

const POR: Record<CarpetaAutorizada["por"], string> = { recepcion: "Autorizada por ese proyecto", paquete: "Autorizada en un paquete guardado" };

/** The folders already authorized there, to pick one with a click. */
function Autorizadas({ carpetas, onElegir }: { carpetas: CarpetaAutorizada[]; onElegir: (c: CarpetaElegida) => void }) {
  return (
    <div className={s.explorador}>
      {carpetas.map((c) => (
        <div key={c.id} className={s["fila-explorador"]} style={{ paddingLeft: 12 }}>
          <Icono nombre="carpeta" grosor={1.6} />
          <span className={s.nombre}>
            {c.ruta}
            <span className={s.lugar} style={{ display: "block" }}>
              {POR[c.por]}
            </span>
          </span>
          <Boton pequeno onClick={() => onElegir({ id: c.id, ruta: c.ruta })} aria-label={`Usar la carpeta ${c.ruta}`}>
            Usar
          </Boton>
        </div>
      ))}
    </div>
  );
}

/**
 * "Elegir carpeta…": whoever belongs to the destination walks its folders and
 * uses one where they may upload files; whoever doesn't, chooses among the
 * ones somebody with permission there already authorized. The server checks
 * it again when publishing.
 */
export default function ElegirCarpeta({ api, destino, onElegir, onCerrar }: { api: PublicarApi; destino: DestinoInfo; onElegir: (c: CarpetaElegida) => void; onCerrar: () => void }) {
  if (destino.miembro) return <Explorar api={api} destino={destino} onElegir={onElegir} onCerrar={onCerrar} />;
  return (
    <Caja titulo="Elegir la carpeta destino" detalle={destino.nombre} ancho={640} onCerrar={onCerrar}>
      <Nota>No perteneces a {destino.nombre}: puedes publicar en las carpetas que ya autorizó alguien con permiso allá.</Nota>
      <Autorizadas carpetas={destino.carpetas} onElegir={onElegir} />
    </Caja>
  );
}

function Explorar({ api, destino, onElegir, onCerrar }: { api: PublicarApi; destino: DestinoInfo; onElegir: (c: CarpetaElegida) => void; onCerrar: () => void }) {
  const { info, cargando, error, abrir } = useCarpeta(api, destino.id);
  const [buscado, setBuscado] = useState("");
  const items = info?.items ?? [];
  const carpetas = items.filter((it) => it.tipo === "carpeta" && contiene(it.nombre, buscado));
  const archivos = items.filter((it) => it.tipo === "archivo").length;
  const autorizada = destino.carpetas.some((c) => c.id === info?.carpeta.id);
  const sirve = !!info && !cargando && !error && (info.carpeta.permiso === "FULL_ACCESS" || autorizada);

  function entrar(id: string) {
    setBuscado("");
    abrir(id);
  }

  return (
    <Caja
      titulo="Elegir la carpeta destino"
      detalle={destino.nombre}
      ancho={640}
      onCerrar={onCerrar}
      pie={
        <div className={s["caja-botones"]}>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" disabled={!sirve} onClick={() => info && onElegir({ id: info.carpeta.id, ruta: info.carpeta.ruta.map((r) => r.nombre).join(" / ") })}>
            Usar esta carpeta
          </Boton>
        </div>
      }
    >
      <Buscador etiqueta="Buscar una carpeta en la carpeta abierta" placeholder="Buscar carpeta..." value={buscado} onChange={(e) => setBuscado(e.target.value)} />
      {error && <Nota tipo="error">{error}</Nota>}
      <div className={s.explorador} aria-busy={cargando}>
        <div className={s["explorador-ruta"]}>
          <Icono nombre="abierta" />
          {info ? <Ruta info={info} onAbrir={entrar} /> : "Abriendo…"}
        </div>
        <ul className={s["explorador-lista"]} style={{ opacity: cargando ? 0.55 : 1, height: 260 }}>
          {carpetas.map((c) => (
            <li key={c.id} className={s["fila-explorador"]} style={{ paddingLeft: 12 }}>
              <Icono nombre="carpeta" grosor={1.6} />
              <span className={s.nombre}>
                <button type="button" className={s["nombre-carpeta"]} disabled={cargando} onClick={() => entrar(c.id)}>
                  {c.nombre}
                </button>
              </span>
              <Icono nombre="derecha" tamano={14} color="var(--tenue)" />
            </li>
          ))}
          {!carpetas.length && !cargando && !error && <li className={s.vacio}>{buscado.trim() ? "No hay carpetas con ese nombre aquí." : "No hay más carpetas adentro."}</li>}
        </ul>
      </div>
      {info && !cargando && !error && (
        <>
          {!sirve && <Nota tipo="aviso">En esta carpeta solo puedes leer. Abre otra donde tengas acceso completo.</Nota>}
          {archivos > 0 && sirve && <div className={`${s.tenue} ${s.menor}`}>{archivos === 1 ? "Ya tiene 1 archivo." : `Ya tiene ${archivos} archivos.`} Si alguno se llama igual y es distinto, se te pregunta antes de reemplazarlo.</div>}
        </>
      )}
      {destino.carpetas.length > 0 && (
        <details>
          <summary style={{ cursor: "pointer", fontWeight: 600, marginBottom: 8 }}>Carpetas ya autorizadas ({destino.carpetas.length})</summary>
          <Autorizadas carpetas={destino.carpetas} onElegir={onElegir} />
        </details>
      )}
    </Caja>
  );
}
