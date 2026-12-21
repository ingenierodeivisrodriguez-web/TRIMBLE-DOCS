"use client";

import { fechaCorta, sumarDias } from "../../lib/presupuesto/calendario";
import type { MiniGantt as Datos } from "../../lib/presupuesto/miniGantt";
import m from "./modus.module.css";

const FILA = 24;
const ETIQUETA = 210;
const ANCHO = 760;
const CAB = 22;

/** The assistant's step 3: the activities in scope as bars, with their links and the total duration. */
export default function MiniGantt({ datos, antes }: { datos: Datos; antes: { habiles: number; fin: string } | null }) {
  const dia = Math.max(2, (ANCHO - ETIQUETA - 10) / Math.max(datos.dias, 1));
  const alto = CAB + datos.barras.length * FILA + 6;
  const fila = new Map(datos.barras.map((b, i) => [b.id, i]));
  const x = (d: number) => ETIQUETA + d * dia;
  const semanas: number[] = [];
  for (let d = 0; d <= datos.dias; d += 7) semanas.push(d);
  const cambiadas = datos.barras.filter((b) => b.cambio).length;
  return (
    <div className={m.mgCaja}>
      <div className={m.mgCab}>
        <span className={`${m.mgTotal} ${m.num}`}>
          Duración total: <b>{datos.habiles} días hábiles</b> · {fechaCorta(datos.inicio)} a {fechaCorta(datos.fin)}
        </span>
        {antes && antes.habiles !== datos.habiles && (
          <span className={`${m.mgAntes} ${m.num}`}>
            hoy: {antes.habiles} días, termina {fechaCorta(antes.fin)}
          </span>
        )}
        {cambiadas > 0 && <span className={m.mgLeyenda}>■ {cambiadas} cambiada{cambiadas === 1 ? "" : "s"} por la propuesta</span>}
      </div>
      <div className={m.mgScroll}>
        <svg viewBox={`0 0 ${ANCHO} ${alto}`} width="100%" role="img" aria-label={`Mini-Gantt: ${datos.barras.length} actividades, ${datos.habiles} días hábiles`}>
          <defs>
            <marker id="mg-flecha" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#6a6e79" />
            </marker>
          </defs>
          {semanas.map((d) => (
            <g key={d}>
              <line x1={x(d)} x2={x(d)} y1={CAB - 4} y2={alto} className={m.mgRejilla} />
              <text x={x(d) + 2} y={13} className={m.mgFecha}>
                {fechaCorta(sumarDias(datos.inicio, d)).slice(0, 5)}
              </text>
            </g>
          ))}
          {datos.barras.map((b, i) => {
            const y = CAB + i * FILA;
            return (
              <g key={b.id}>
                <text x={4} y={y + 15} className={m.mgNombre}>
                  <tspan className={m.mgNumero}>{b.numero}</tspan> {b.nombre.length > 26 ? `${b.nombre.slice(0, 25)}…` : b.nombre}
                  <title>{`${b.numero} ${b.nombre}: ${fechaCorta(b.inicio)} a ${fechaCorta(b.fin)}`}</title>
                </text>
                <rect x={x(b.desde)} y={y + 5} width={Math.max(3, b.dias * dia - 1)} height={FILA - 10} rx={3} className={b.cambio ? m.mgBarraIA : b.critica ? m.mgBarraCritica : m.mgBarra}>
                  <title>{`${b.numero} ${b.nombre}: ${fechaCorta(b.inicio)} a ${fechaCorta(b.fin)}`}</title>
                </rect>
              </g>
            );
          })}
          {datos.barras.flatMap((b) =>
            b.predecesoras.map((p) => {
              const a = datos.barras[fila.get(p.id) ?? -1];
              if (!a) return null;
              const ya = CAB + (fila.get(a.id) ?? 0) * FILA + FILA / 2;
              const yb = CAB + (fila.get(b.id) ?? 0) * FILA + FILA / 2;
              const desde = p.tipo === "CC" || p.tipo === "CF" ? x(a.desde) : x(a.desde + a.dias);
              const hasta = p.tipo === "FF" || p.tipo === "CF" ? x(b.desde + b.dias) : x(b.desde);
              const codo = Math.max(desde + 6, Math.min(hasta - 6, desde + 10));
              return <path key={`${p.id}-${b.id}`} d={`M${desde},${ya} H${codo} V${yb} H${hasta}`} className={m.mgFlecha} markerEnd="url(#mg-flecha)" />;
            })
          )}
        </svg>
      </div>
    </div>
  );
}
