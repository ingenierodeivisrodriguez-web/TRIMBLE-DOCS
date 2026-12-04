"use client";

import type { ResumenTablero, Tarjeta } from "../../lib/flujo-aprobacion/lista";
import s from "./ui/ui.module.css";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/**
 * Four dashboard cards above the list (the owner's wish, 11-11-2026): how many
 * flows, and how many are por revisar, por aprobar and aprobados (as the
 * Estado column says), each with its files. Since 12-11-2026 a click shows the
 * caller's flows in that state (files waiting for their review or approval;
 * approved ones where they took part), and each card says how many those are;
 * another click on it, or on «Flujos», shows all. Since 04-12-2026 (redesign
 * phase 2) they are compact and count inside the open tab.
 */
export default function Tablero({ resumen, tarjeta, onTarjeta }: { resumen: ResumenTablero; tarjeta: Tarjeta | ""; onTarjeta: (t: Tarjeta | "") => void }) {
  const desactivados = resumen.flujos - resumen.activos;
  const tuyos = (n: number, toca: boolean) => (n ? (toca ? `${n} te ${n === 1 ? "toca" : "tocan"}` : `${n} con tu participación`) : "");
  const tarjetas: { clave: Tarjeta | ""; titulo: string; valor: number; detalle: string; mios: string; ayuda: string }[] = [
    {
      clave: "",
      titulo: "Flujos",
      valor: resumen.flujos,
      detalle: `${plural(resumen.activos, "activo", "activos")}${desactivados ? ` · ${plural(desactivados, "desactivado", "desactivados")}` : ""}`,
      mios: "",
      ayuda: "Ver todos los flujos",
    },
    {
      clave: "por-revisar",
      titulo: "Por revisar",
      valor: resumen.porRevisar.flujos,
      detalle: plural(resumen.porRevisar.archivos, "archivo esperando revisión", "archivos esperando revisión"),
      mios: tuyos(resumen.mios.porRevisar, true),
      ayuda: "Ver los flujos con archivos que esperan tu revisión (eres responsable del paso que espera)",
    },
    {
      clave: "por-aprobar",
      titulo: "Por aprobar",
      valor: resumen.porAprobar.flujos,
      detalle: plural(resumen.porAprobar.archivos, "archivo esperando aprobación", "archivos esperando aprobación"),
      mios: tuyos(resumen.mios.porAprobar, true),
      ayuda: "Ver los flujos con archivos que esperan tu aprobación (eres responsable del último paso)",
    },
    {
      clave: "aprobado",
      titulo: "Aprobados",
      valor: resumen.aprobados.flujos,
      detalle: plural(resumen.aprobados.archivos, "archivo aprobado", "archivos aprobados"),
      mios: tuyos(resumen.mios.aprobados, false),
      ayuda: "Ver los flujos aprobados donde fuiste responsable o decidiste",
    },
  ];
  return (
    <div className={s.tarjetas}>
      {tarjetas.map((t) => {
        const activa = t.clave === "" ? !tarjeta : tarjeta === t.clave;
        return (
          <button key={t.titulo} type="button" className={[s.tarjeta, activa && s.tarjetaActiva].filter(Boolean).join(" ")} aria-pressed={activa} title={t.ayuda} onClick={() => onTarjeta(t.clave && tarjeta === t.clave ? "" : t.clave)}>
            <span>
              <span className={s.tarjetaTitulo}>{t.titulo}</span>
              <span className={s.tarjetaDetalle} style={{ display: "block" }}>{t.detalle}</span>
              {t.mios && <span className={s.tarjetaMia} style={{ display: "block" }}>{t.mios}</span>}
            </span>
            <span className={s.tarjetaValor}>{t.valor}</span>
          </button>
        );
      })}
    </div>
  );
}
