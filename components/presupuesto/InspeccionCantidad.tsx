"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { medir } from "../../lib/presupuesto/actividadElementos";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { fmtCantidad } from "../../lib/presupuesto/format";
import {
  aporteAlItem,
  combinarMemoria,
  compararCantidad,
  cubicacionDe,
  datosDeFicha,
  descuentoNeto,
  resumenDeSeleccion,
  revisarGeometria,
  textoDimensiones,
  textoPorcentaje,
  tituloDelElemento,
  type Aporte,
} from "../../lib/presupuesto/inspeccionCantidad";
import { memoriaDe } from "../../lib/presupuesto/memoria";
import { comoSeMide } from "../../lib/presupuesto/memoriaVista";
import type { FichaElemento } from "../../lib/presupuesto/propiedadesElemento";
import type { ColumnaMemoria, ElementoVinculado, Medicion } from "../../lib/presupuesto/types";
import PanelPropiedades from "./PanelPropiedades";
import m from "./modus.module.css";
import { message } from "./ui";

/** What the panel's viewer gives of the element picked in it, read again on every pick. */
interface Vivo {
  ficha: FichaElemento | null;
  /** A read is on its way (the pick just changed). */
  leyendo: boolean;
  /** The panel's viewer isn't showing the partida (outside Trimble Connect, or still loading). */
  sinVisor: boolean;
  error: string;
}

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;

/**
 * «Inspección de cantidades BIM», next to the memoria de cantidades: the element picked
 * in the memoria or in the panel's viewer, with its saved data, what the loaded model
 * says of it now (dimensions, base area, net and gross volume: read, never saved) and
 * its share of the item. Read-only for everyone.
 */
export default function InspeccionCantidad({
  itemId,
  unidad,
  metrado,
  medicion,
  columnas,
  cargar,
  recargar,
  canal,
  enTrimble,
  onVer3D,
}: {
  itemId: string;
  unidad: string;
  /** The partida's metrado in the WBS (the item's total). */
  metrado: number;
  /** How each element is measured (its property, counting or a formula). */
  medicion: Pick<Medicion, "campo" | "campoLabel" | "formula"> | null;
  columnas: ColumnaMemoria[];
  cargar: (itemId: string) => Promise<ElementoVinculado[]>;
  /** Changes when the budget's element summary reloads (linking, measuring...). */
  recargar?: unknown;
  canal: CanalVisor;
  /** Inside Trimble Connect the panel's viewer can read the model; outside only the saved data show. */
  enTrimble: boolean;
  /** Opens Trimble Connect's full viewer with these elements. */
  onVer3D?: (elementos: ElementoVinculado[]) => void;
}) {
  const und = unidad.trim();

  // The partida's elements as saved.
  const [lista, setLista] = useState<ElementoVinculado[] | null>(null);
  const [error, setError] = useState("");
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    let cancelado = false;
    cargar(itemId).then(
      (l) => {
        if (cancelado) return;
        setLista(l);
        setError("");
      },
      (err) => !cancelado && setError(message(err))
    );
    return () => {
      cancelado = true;
    };
  }, [itemId, cargar, recargar, recarga]);
  // The viewer re-checks the partida after linking, removing or measuring: read the list again.
  useEffect(() => canal.suscribirEstados((id) => void (id === itemId && setRecarga((n) => n + 1))), [canal, itemId]);
  const porGuid = useMemo(() => new Map((lista ?? []).map((e) => [e.ifcGuid, e])), [lista]);

  // The partida's elements picked in the memoria or in the viewer.
  const [elegidos, setElegidos] = useState<string[]>(() => {
    const a = canal.actual();
    return a && a.itemId === itemId ? a.guids : [];
  });
  useEffect(() => canal.suscribir((sel) => setElegidos(sel && sel.itemId === itemId ? sel.guids : [])), [canal, itemId]);
  const elegidosLista = elegidos.map((g) => porGuid.get(g)).filter((e): e is ElementoVinculado => !!e);

  // What the loaded model says of the element picked in the viewer (any element).
  const [vivo, setVivo] = useState<Vivo>({ ficha: null, leyendo: true, sinVisor: false, error: "" });
  const turno = useRef(0);
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const leer = () => {
      const n = ++turno.current;
      const p = canal.leerPropiedades();
      if (!p) return setVivo({ ficha: null, leyendo: false, sinVisor: true, error: "" });
      setVivo((v) => ({ ...v, leyendo: true, sinVisor: false }));
      p.then(
        (ficha) => n === turno.current && setVivo({ ficha, leyendo: false, sinVisor: false, error: "" }),
        (err) => n === turno.current && setVivo({ ficha: null, leyendo: false, sinVisor: false, error: message(err) })
      );
    };
    leer();
    // A pick in the viewer comes in bursts: read once it settles (and say it is reading meanwhile).
    const quitar = canal.suscribirSeleccion(() => {
      setVivo((v) => (v.sinVisor ? v : { ...v, leyendo: true }));
      clearTimeout(espera);
      espera = setTimeout(leer, 150);
    });
    return () => {
      clearTimeout(espera);
      quitar();
      turno.current++;
    };
  }, [canal]);

  const [verPropiedades, setVerPropiedades] = useState(false);

  const uno = elegidos.length === 1 ? elegidos[0] : null;
  // With nothing of the partida picked, an element picked in the viewer is another partida's (or none's).
  const fuera = elegidos.length === 0 && vivo.ficha && !(vivo.ficha.ifcGuid && porGuid.has(vivo.ficha.ifcGuid)) ? vivo.ficha : null;
  const guidVisto = uno ?? (elegidos.length === 0 && vivo.ficha?.ifcGuid && porGuid.has(vivo.ficha.ifcGuid) ? vivo.ficha.ifcGuid : null);

  function aporteBloque(aporte: Aporte | null, sinCantidad: string) {
    return (
      <div className={m.icAporte}>
        {aporte ? (
          <>
            <p>
              <b className={m.num}>
                {fmtCantidad(aporte.cantidad)} {und}
              </b>{" "}
              / <span className={m.num}>{fmtCantidad(aporte.total)}</span> {und}
              {aporte.pct !== null && ` (${textoPorcentaje(aporte.pct)} del ítem)`}
            </p>
            {aporte.pct !== null && (
              <div className={m.icBarra} role="progressbar" aria-label="Parte del total del ítem" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(aporte.pct * 10) / 10}>
                <span style={{ width: `${Math.min(100, Math.max(0, aporte.pct))}%` }} />
              </div>
            )}
          </>
        ) : (
          <p className={m.icNota}>{sinCantidad}</p>
        )}
      </div>
    );
  }

  /** Why the model's part is missing: no viewer, reading, an error, or another element picked there. */
  function sinModelo(): string {
    if (vivo.error) return `No se pudieron leer las propiedades del modelo: ${vivo.error}`;
    if (vivo.sinVisor)
      return enTrimble
        ? "Las dimensiones y los volúmenes se leen del modelo cuando el visor de arriba muestra la partida."
        : "Fuera de Trimble Connect la ficha muestra solo lo guardado: las dimensiones y los volúmenes se leen del modelo abierto en el visor.";
    if (vivo.leyendo) return "Leyendo el elemento en el modelo...";
    return "Elija solo este elemento en el visor de arriba para leer sus dimensiones y volúmenes.";
  }

  /** One element: of the partida (with its saved data and its share), or picked in the viewer outside it. */
  function ficha(guid: string | null, viva: FichaElemento | null) {
    const deLaPartida = guid !== null;
    const guardado = guid ? porGuid.get(guid) ?? null : null;
    const datosVivos = viva?.datos ?? null;
    const memoriaViva = datosVivos ? memoriaDe({ fields: datosVivos.campos }, datosVivos.registro, columnas) : null;
    const ifcGuid = guid ?? viva?.ifcGuid ?? "";
    const { titulo, lugar } = tituloDelElemento(combinarMemoria(guardado?.memoria ?? null, memoriaViva), ifcGuid || viva?.nombre || "Elemento sin IFCGUID");
    const datos = datosDeFicha(columnas, guardado?.memoria ?? null, memoriaViva, ifcGuid || "Sin IFCGUID");
    const cub = datosVivos ? cubicacionDe(datosVivos.campos.values(), datosVivos.registro.values, viva?.clase ?? "") : null;
    const geo = cub ? revisarGeometria(cub) : null;
    const desc = cub ? descuentoNeto(cub) : null;
    const mide = comoSeMide(medicion);
    const enModelo = datosVivos && medicion?.campo ? medir(datosVivos.registro, medicion.campo, medicion.formula ?? null) : null;
    const rev = guardado ? compararCantidad(guardado.cantidad, enModelo) : null;
    return (
      <section className={m.icFicha} aria-label="Ficha del elemento">
        <header className={m.icCabeza}>
          <strong title={titulo}>{titulo}</strong>
          {lugar && <span>{lugar}</span>}
          {!deLaPartida && <span className={m.icFuera}>Elegido en el visor: no es de esta partida y no suma a su metrado.</span>}
        </header>
        <dl className={m.icDatos}>
          {datos.map((d) => (
            <div key={d.id} className={d.id === "bim-material" ? m.icDatoAncho : m.icDato}>
              <dt>{d.etiqueta}</dt>
              <dd className={d.id === "ifcguid" ? m.icGuid : undefined}>
                {d.valor ? <span title={d.valor}>{d.valor}</span> : <span className={m.icSinDato}>{d.sinElegir ? "Sin elegir" : "Sin dato"}</span>}
                {deLaPartida && d.sinGuardar && (
                  <small className={m.icMarca} title="Leído ahora del modelo cargado; todavía no está guardado en la memoria (⇣ Guardar los datos del modelo, en el visor).">
                    del modelo
                  </small>
                )}
                {d.enModelo && (
                  <small className={m.icDifiere} title="El modelo cargado dice otra cosa que lo guardado. No se cambia solo: se actualiza con «⚖ Actualizar cantidades y datos» del visor.">
                    en el modelo: {d.enModelo}
                  </small>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <div className={m.icBloque}>
          <h4>Fórmula y cubicación del modelo</h4>
          {deLaPartida && (
            <p title={mide.largo}>
              Se mide con: <b>{mide.corto}</b>
            </p>
          )}
          {cub ? (
            <>
              {cub.dimensiones.length > 0 ? (
                <p title={cub.dimensiones.map((d) => d.etiqueta).join(", ")}>Dim.: {textoDimensiones(cub.dimensiones)}</p>
              ) : (
                <p className={m.icNota}>El modelo no trae el largo, el ancho, el alto ni el espesor de este elemento.</p>
              )}
              {(cub.areaBase || cub.volumenNeto || cub.volumenBruto || cub.geometria) && (
                <dl className={m.icFilas}>
                  {cub.areaBase && (
                    <div>
                      <dt>Área base ({cub.areaBase.etiqueta})</dt>
                      <dd>{fmtCantidad(cub.areaBase.valor)} m²</dd>
                    </div>
                  )}
                  {cub.volumenNeto && (
                    <div>
                      <dt>Volumen neto ({cub.volumenNeto.etiqueta})</dt>
                      <dd>{fmtCantidad(cub.volumenNeto.valor)} m³</dd>
                    </div>
                  )}
                  {cub.volumenBruto && (
                    <div>
                      <dt>Volumen bruto ({cub.volumenBruto.etiqueta})</dt>
                      <dd>{fmtCantidad(cub.volumenBruto.valor)} m³</dd>
                    </div>
                  )}
                  {cub.geometria && (
                    <div>
                      <dt>Con las dimensiones ({cub.geometria.texto})</dt>
                      <dd>{fmtCantidad(cub.geometria.valor)} m³</dd>
                    </div>
                  )}
                </dl>
              )}
              {geo?.estado === "coincide" && geo.volumen && (
                <span
                  className={m.icChipOk}
                  title={`Las dimensiones dan ${fmtCantidad(cub.geometria!.valor)} m³ y el ${geo.volumen.etiqueta} del modelo es ${fmtCantidad(geo.volumen.valor)} m³.`}
                >
                  ✓ Coincide con la geometría del modelo
                </span>
              )}
              {geo?.estado === "difiere" && geo.volumen && (
                <span
                  className={m.icChipAviso}
                  title="Puede ser por uniones o cortes con otros elementos, o porque las dimensiones que trae el modelo no son las que dan su volumen."
                >
                  ≠ Las dimensiones dan {fmtCantidad(cub.geometria!.valor)} m³ y el {geo.volumen.etiqueta}, {fmtCantidad(geo.volumen.valor)} m³
                </span>
              )}
              {geo?.estado === "sinDato" && (cub.volumenNeto || cub.volumenBruto) && (
                <p className={m.icNota}>Faltan dimensiones en el modelo para comprobar el volumen con la geometría.</p>
              )}
              {desc !== null && <p className={m.icNota}>El volumen neto descuenta {fmtCantidad(desc)} m³ del bruto: huecos, cortes o uniones con otros elementos.</p>}
            </>
          ) : (
            <p className={m.icNota}>{sinModelo()}</p>
          )}
          {rev && (
            <dl className={m.icFilas}>
              <div>
                <dt>Cantidad guardada para la partida</dt>
                <dd>{rev.guardada === null ? "Sin cantidad" : `${fmtCantidad(rev.guardada)} ${und}`}</dd>
              </div>
              {cub && medicion?.campo && (
                <div>
                  <dt>En el modelo cargado hoy</dt>
                  <dd>{rev.enModelo === null ? "No la trae" : `${fmtCantidad(rev.enModelo)} ${und}`}</dd>
                </div>
              )}
            </dl>
          )}
          {rev && cub && medicion?.campo && rev.estado === "coincide" && <span className={m.icChipOk}>✓ La cantidad guardada coincide con el modelo</span>}
          {rev?.estado === "difiere" && (
            <span className={m.icChipAviso} title="No se cambia sola. Quien edita la toma del modelo con «⚖ Medir con…» en el visor.">
              ⚠ El modelo cambió: hoy da {fmtCantidad(rev.enModelo!)} {und}
            </span>
          )}
          {rev?.estado === "sinMedida" && cub && medicion?.campo && (
            <p className={m.icNota}>El elemento no trae «{mide.corto}» en el modelo cargado.</p>
          )}
        </div>
        {deLaPartida &&
          (lista === null
            ? aporteBloque(null, "Leyendo los elementos de la partida...")
            : aporteBloque(
                aporteAlItem(guardado?.cantidad ?? null, metrado),
                `Sin cantidad guardada: todavía no suma al total del ítem (${fmtCantidad(metrado)} ${und}). Quien edita la toma del modelo con «⚖ Medir con…».`
              ))}
      </section>
    );
  }

  function resumen() {
    const r = resumenDeSeleccion(elegidosLista, metrado);
    return (
      <section className={m.icFicha} aria-label="Elementos elegidos">
        <header className={m.icCabeza}>
          <strong>{plural(elegidos.length, "elemento elegido", "elementos elegidos")}</strong>
          {r.nombres.length > 0 && (
            <span>
              {r.nombres.join(", ")}
              {r.mas ? ` y ${r.mas.toLocaleString("en-US")} más` : ""}
            </span>
          )}
        </header>
        <p>
          Suman{" "}
          <b className={m.num}>
            {fmtCantidad(r.suma)} {und}
          </b>
          {r.conCantidad < r.elementos ? ` (${plural(r.elementos - r.conCantidad, "sin cantidad", "sin cantidad")})` : ""}.
        </p>
        {aporteBloque(r.aporte, "Ninguno tiene cantidad guardada: no suman al total del ítem.")}
        <p className={m.icNota}>Elija un solo elemento para ver su ficha con las dimensiones y los volúmenes del modelo.</p>
      </section>
    );
  }

  return (
    <div className={m.icCaja}>
      {error && (
        <div className={m.error} role="alert">
          No se pudieron leer los elementos de la partida: {error}
        </div>
      )}
      {elegidos.length > 1 ? (
        resumen()
      ) : guidVisto ? (
        ficha(guidVisto, vivo.ficha && (vivo.ficha.ifcGuid === guidVisto || (!vivo.ficha.ifcGuid && uno !== null)) ? vivo.ficha : null)
      ) : fuera ? (
        ficha(null, fuera)
      ) : (
        <div className={m.icVacio}>
          <strong>Elija un elemento</strong>
          <p>
            Pulse una fila de la memoria de cantidades o un elemento en el visor de arriba: aquí sale su ficha con la clase IFC, el nivel, el material, las dimensiones y los
            volúmenes del modelo, y lo que aporta al total del ítem.
          </p>
          {lista && (
            <p className={m.icNota}>
              {plural(lista.length, "elemento vinculado", "elementos vinculados")} · {fmtCantidad(metrado)} {und} en el ítem.
            </p>
          )}
        </div>
      )}
      <div className={m.inspBotones}>
        {onVer3D && (lista?.length ?? 0) > 0 && (
          <button
            type="button"
            className={m.btn}
            onClick={() => onVer3D(elegidosLista.length ? elegidosLista : lista ?? [])}
            title={elegidosLista.length ? "Abre el visor completo de Trimble Connect con los elementos elegidos" : "Abre el visor completo de Trimble Connect con los elementos de la partida"}
          >
            Abrir en el visor de Trimble
          </button>
        )}
        <button
          type="button"
          className={verPropiedades ? m.btnActivo : m.btn}
          aria-pressed={verPropiedades}
          onClick={() => setVerPropiedades((v) => !v)}
          title="Todas las propiedades del elemento elegido en la memoria o en el visor (solo lectura)"
        >
          ☰ Propiedades
        </button>
      </div>
      {verPropiedades && <PanelPropiedades canal={canal} />}
      <p className={m.icNota}>Solo lectura: lo del modelo se lee de la versión cargada y no se guarda ni se modifica en Trimble.</p>
    </div>
  );
}
