"use client";

import { useEffect, useState } from "react";
import { fmtFechaHora } from "../../lib/inspeccion-360/fechas";
import { PREFIJO_PUNTO } from "../../lib/inspeccion-360/vistas";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fmt } from "../../lib/presupuesto/format";
import { ultimaValidada, type Captura360, type VistaActividad } from "../../lib/presupuesto/visorActividad";
import m from "./modus.module.css";
import { message } from "./ui";

/** The short name of a point (its last part: "C01"). */
const corto = (codigo: string) => codigo.split("-").pop() ?? codigo;

/** The ready photos of the points that see the activity, newest first (Programación, phase 6). */
export function useCapturas360(api: Pick<PresupuestoApi, "capturas360">, vista: VistaActividad | null) {
  const ids = vista ? vista.puntos.map((p) => p.id).join(",") : "";
  const [estado, setEstado] = useState<{ ids: string; capturas: Captura360[]; aviso: string; error: string } | null>(null);
  useEffect(() => {
    if (!ids || !api.capturas360) return;
    let vivo = true;
    api
      .capturas360(ids.split(","))
      .then((r) => vivo && setEstado({ ids, capturas: r.capturas, aviso: r.aviso, error: "" }))
      .catch((e) => vivo && setEstado({ ids, capturas: [], aviso: "", error: message(e) }));
    return () => {
      vivo = false;
    };
  }, [api, ids]);
  if (!vista) return null;
  if (!ids) return { capturas: [] as Captura360[], aviso: "", error: "", cargando: false };
  return estado && estado.ids === ids ? { ...estado, cargando: false } : { capturas: [] as Captura360[], aviso: "", error: "", cargando: true };
}

/** «Capturas 360°»: the photos of the points that see the activity. */
export function ListaCapturas({ vista, datos }: { vista: VistaActividad; datos: NonNullable<ReturnType<typeof useCapturas360>> }) {
  const codigoDe = new Map(vista.puntos.map((p) => [p.id, p.codigo]));
  if (!vista.puntos.length) return <div className={m.inspNota}>Ningún punto 360° ve los elementos de esta actividad todavía.</div>;
  if (datos.cargando) return <div className={m.inspNota}>Leyendo las fotos de los puntos 360°...</div>;
  if (datos.error) return <div className={m.error} role="alert">No se pudieron leer las fotos: {datos.error}</div>;
  if (!datos.capturas.length) return <div className={m.inspNota}>{datos.aviso || "Los puntos que ven la actividad todavía no tienen fotos listas."}</div>;
  return (
    <ul className={m.capturas} aria-label="Fotos 360° de la actividad">
      {datos.capturas.map((c) => {
        const codigo = codigoDe.get(c.puntoId) ?? "";
        return (
          <li key={c.id} data-captura={c.id}>
            {c.miniatura ? <img src={c.miniatura} alt={`Foto 360° de ${codigo}`} /> : <span className={m.sinMiniatura}>360°</span>}
            <div>
              <b>{corto(codigo)}</b> · {fmtFechaHora(c.tomadaEn)}
              <div className={m.capturaCodigo}>{codigo}</div>
              <div>
                {c.validadaEn ? (
                  <span className={m.capturaValidada} title={`Validada el ${fmtFechaHora(c.validadaEn)}`}>
                    ✓ Validada{c.validadaPor ? ` por ${c.validadaPor}` : ""}
                  </span>
                ) : (
                  <span className={m.capturaSinValidar}>Sin validar</span>
                )}
                {c.inspector && <span className={m.capturaCodigo}> · tomó {c.inspector}</span>}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The card fixed under the tabs: the last validated photo, how far ahead or behind the activity is
 * against the schedule today with its total float, the validated quantity and «Abrir punto en visor 360°».
 */
export function TarjetaSincronizada({
  vista,
  datos,
  adelanto,
  holgura,
  metrado,
  unidad,
  nombre,
  onAbrirPunto,
}: {
  vista: VistaActividad;
  datos: NonNullable<ReturnType<typeof useCapturas360>>;
  /** Working days ahead (+) or behind (−) the schedule today; null: nothing validated. */
  adelanto: number | null;
  holgura: number;
  metrado: { validado: number; total: number } | null;
  unidad: string;
  nombre: string;
  /** Leaves the point for the viewer's Inspección 360° panel and opens the viewer (null: not inside Trimble Connect). */
  onAbrirPunto: ((titulo: string, elementos: { modelId: string; guid: string }[], modelId: string) => Promise<void>) | null;
}) {
  const ultima = ultimaValidada(datos.capturas);
  const punto = ultima ? vista.puntos.find((p) => p.id === ultima.puntoId) : null;
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => setNota(""), [ultima?.id]);

  async function abrir() {
    if (!punto || !onAbrirPunto) return;
    setOcupado(true);
    setNota("");
    try {
      await onAbrirPunto(`${PREFIJO_PUNTO}${punto.codigo} · ${nombre}`.slice(0, 200), punto.guids.slice(0, 5000).map((g) => ({ modelId: punto.modelId, guid: g })), punto.modelId);
      setNota(`Se abrió el visor: en el panel Inspección 360° se abre el punto ${corto(punto.codigo)} con sus fotos.`);
    } catch (err) {
      setNota(message(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <section className={m.tarjetaSinc} aria-label="Sincronizado con Inspección 360°">
      <h4>Sincronizado con Inspección 360°</h4>
      <div className={m.tarjetaSincCuerpo}>
        {ultima?.miniatura ? <img src={ultima.miniatura} alt="Última foto 360° validada" /> : <span className={m.sinMiniatura}>360°</span>}
        <div>
          {ultima && punto ? (
            <div data-ultima>
              Captura <b>{fmtFechaHora(ultima.tomadaEn)}</b> · {punto.codigo}
            </div>
          ) : (
            <div className={m.capturaSinValidar}>{datos.cargando ? "Leyendo las fotos..." : "Todavía no hay una foto validada de los puntos que ven la actividad."}</div>
          )}
          <div data-adelanto>
            {adelanto === null ? (
              "Frente a lo programado: sin avance validado"
            ) : Math.abs(adelanto) < 0.5 ? (
              <span>Al día frente a lo programado</span>
            ) : adelanto > 0 ? (
              <span className={m.adelantada}>+{fmt(adelanto, 1)} días adelantada</span>
            ) : (
              <span className={m.atrasadaTxt}>{fmt(adelanto, 1)} días atrasada</span>
            )}
            {" · "}Holgura total: <b>{Number.isFinite(holgura) ? `${fmt(holgura, 1)} días` : "—"}</b>
            {holgura <= 0.001 && " (ruta crítica)"}
          </div>
          <div data-metrado>
            {metrado ? (
              <>
                Metrado validado: <b>{fmt(metrado.validado, 2)} {unidad}</b> de {fmt(metrado.total, 2)} {unidad}
              </>
            ) : (
              `Avance validado: ${vista.pct === null ? "sin medir" : `${fmt(vista.pct)} %`}`
            )}
          </div>
        </div>
      </div>
      <button type="button" className={m.btn} disabled={!punto || !onAbrirPunto || ocupado} onClick={() => void abrir()} title={onAbrirPunto ? "Abre el visor con el panel Inspección 360° en este punto, para ver la foto esférica" : "Solo funciona dentro de Trimble Connect"}>
        Abrir punto en visor 360° →
      </button>
      {nota && <div className={m.visorNota}>{nota}</div>}
    </section>
  );
}
