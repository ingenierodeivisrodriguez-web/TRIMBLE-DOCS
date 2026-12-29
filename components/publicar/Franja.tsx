"use client";

import { useEffect, useRef, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { PublicarApi } from "../../lib/publicar/client";
import { resumenRevision, Revision } from "../../lib/publicar/formato";
import { message } from "../presupuesto/ui";
import { copiarSeguido } from "./copiar";
import { Boton, Icono } from "./ui/piezas";
import s from "./ui/publicar.module.css";

/**
 * The strip at the top of every tab. When the page opens (and when `pedido`
 * changes, or with "Revisar ahora") it reviews the publications from and to
 * this project, copies one by one what the destination is missing, and says
 * how things are: never "Todo al día" while something waits.
 */
export default function Franja({
  api,
  pedido,
  porDecidir,
  faltan,
  onResolver,
  onCambio,
}: {
  api: PublicarApi;
  pedido: number;
  /** Files different in the destination, and copies missing there (as they are now). */
  porDecidir: number;
  faltan: number;
  onResolver: () => void;
  onCambio: () => void;
}) {
  const [trabajando, setTrabajando] = useState<string | null>("Revisando las publicaciones de este proyecto…");
  const [revision, setRevision] = useState<Revision | null>(null);
  const [error, setError] = useState("");
  const [abiertos, setAbiertos] = useState(false);
  const corriendo = useRef(false);
  /** Something was published while a review was running: review once more when it ends. */
  const otraVez = useRef(false);
  const avisarCambio = useRef(onCambio);
  avisarCambio.current = onCambio;

  async function revisar() {
    if (corriendo.current) {
      otraVez.current = true;
      return;
    }
    corriendo.current = true;
    otraVez.current = false;
    setError("");
    setTrabajando("Revisando las publicaciones de este proyecto…");
    try {
      const plan = await api.plan();
      const r: Revision = { cuando: "", revisadas: plan.revisadas, copiados: 0, errores: [], avisos: plan.avisos, conAvisos: plan.conAvisos, sinUsuario: plan.sinUsuario };
      for (const [i, t] of plan.tareas.entries()) {
        setTrabajando(`Copiando ${i + 1} de ${plan.tareas.length}: ${t.subcarpeta ? `${t.subcarpeta}/` : ""}${t.nombre}…`);
        try {
          const p = await copiarSeguido(api, t.archivoId);
          if (p.ok && p.listo) r.copiados++;
          else if (!p.diferencia && !p.ocupado && !p.pausada) r.errores.push(`${t.nombre}: ${p.mensaje}`);
        } catch (err) {
          r.errores.push(`${t.nombre}: ${message(err)}`);
        }
      }
      r.cuando = fechaHora(new Date().toISOString());
      setRevision(r);
      avisarCambio.current();
    } catch (err) {
      setError(message(err));
    } finally {
      corriendo.current = false;
      setTrabajando(null);
      if (otraVez.current) revisar();
    }
  }

  useEffect(() => {
    revisar();
    // Runs when the page opens and every time `pedido` changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedido]);

  const resumen = revision ? resumenRevision(revision, { porDecidir, faltan }) : null;
  const tono = trabajando ? "ok" : error ? "error" : (resumen?.tono ?? "ok");
  const lista = revision ? [...revision.errores, ...revision.avisos] : [];

  return (
    <div className={`${s.franja} ${tono === "aviso" ? s["franja-aviso"] : tono === "error" ? s["franja-error"] : ""}`}>
      <div className={s["franja-fila"]}>
        <div className={s["franja-texto"]}>
          <Icono nombre={trabajando ? "reloj" : tono === "ok" ? "listo" : tono === "aviso" ? "aviso" : "error"} tamano={22} lleno color={trabajando ? "var(--azul)" : tono === "ok" ? "var(--verde)" : tono === "aviso" ? "#f0a01e" : "#cf2a33"} />
          <div>
            <span role="status">{trabajando ?? (error ? `No se pudo revisar: ${error}` : (resumen?.texto ?? ""))}</span>
            {!trabajando && lista.length > 0 && (
              <div>
                <button type="button" className={s.enlace} aria-expanded={abiertos} onClick={() => setAbiertos(!abiertos)}>
                  {abiertos ? "Ocultar avisos" : "Ver avisos"} <Icono nombre="abajo" tamano={14} grosor={2.4} />
                </button>
              </div>
            )}
          </div>
        </div>
        <div className={s["franja-botones"]}>
          {porDecidir > 0 && (
            <Boton tipo="primario" className={s.destacado} onClick={onResolver} disabled={!!trabajando}>
              Resolver ({porDecidir})
            </Boton>
          )}
          <Boton onClick={revisar} disabled={!!trabajando}>
            {trabajando ? "Revisando…" : "Revisar ahora"}
          </Boton>
        </div>
      </div>
      {abiertos && !trabajando && lista.length > 0 && (
        <ul className={s.avisos}>
          {lista.map((a, i) => (
            <li key={i}>{a}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
