"use client";

import { fechaCorta, sumarDias } from "../../lib/presupuesto/calendario";
import type { MiniGantt as Datos } from "../../lib/presupuesto/miniGantt";
import { marca4D } from "../../lib/presupuesto/reproductor4d";
import m from "./modus.module.css";
import { useDesplazamiento4D, type Reproductor4D } from "./useReproductor4D";

const FILA = 24;
const ETIQUETA = 210;
const ANCHO = 760;
const CAB_FECHAS = 22;
// By sequence: the time line tag on top, then «Paso N» and its floor under it.
const CAB_PASOS = 44;

/** The 4D player's time line: redraws on its own every frame while playing, with the day (or step) on a tag at the top. */
function Linea4D({ rep, x, alto, cab }: { rep: Reproductor4D; x: (d: number) => number; alto: number; cab: number }) {
  const d = useDesplazamiento4D(rep);
  if (d === null || !rep.fecha || !rep.rango) return null;
  const px = x(d);
  return (
    <g pointerEvents="none" aria-hidden="true">
      <line x1={px} x2={px} y1={cab - 6} y2={alto} className={m.rp4dLinea} />
      <rect x={px - 19} y={1} width={38} height={13} rx={2} className={m.rp4dEtiqueta} />
      <text x={px} y={11} textAnchor="middle" className={m.rp4dEtiquetaTexto}>
        {marca4D(rep.rango, rep.indice)}
      </text>
    </g>
  );
}

/**
 * The assistant's step 3: the activities in scope as bars, with their links and
 * the total duration; «Por secuencia» (`datos.pasos`), on steps instead of
 * dates. `rep`: the 4D player (its time line, and a click picks the day or
 * step). `provisionales`: activities in scope whose duration is the 1 day the
 * schedule gives when nothing says it.
 */
export default function MiniGantt({ datos, antes, rep, provisionales = 0 }: { datos: Datos; antes: { habiles: number; fin: string } | null; rep?: Reproductor4D; provisionales?: number }) {
  const pasos = datos.pasos;
  const CAB = pasos ? CAB_PASOS : CAB_FECHAS;
  const dia = Math.max(2, (ANCHO - ETIQUETA - 10) / Math.max(datos.dias, 1));
  const alto = CAB + datos.barras.length * FILA + 6;
  const fila = new Map(datos.barras.map((b, i) => [b.id, i]));
  const x = (d: number) => ETIQUETA + d * dia;
  const semanas: number[] = [];
  if (!pasos) for (let d = 0; d <= datos.dias; d += 7) semanas.push(d);
  // By sequence: a label on every column that has room for one (about 34 px), else on every few.
  const cadaPaso = Math.max(1, Math.ceil(34 / dia));
  const letras = Math.max(3, Math.floor((dia * cadaPaso - 4) / 5.6));
  const corto = (t: string) => (t.length > letras ? `${t.slice(0, letras - 1)}…` : t);
  const cambiadas = datos.barras.filter((b) => b.cambio).length;
  const textoBarra = (b: Datos["barras"][number]) =>
    pasos
      ? `${b.numero} ${b.nombre}: paso ${b.paso}${pasos[(b.paso ?? 1) - 1] ? ` (${pasos[(b.paso ?? 1) - 1]})` : ""}${b.provisional ? " · duración por definir" : ""}`
      : `${b.numero} ${b.nombre}: ${fechaCorta(b.inicio)} a ${fechaCorta(b.fin)}${b.provisional ? " · 1 día provisional: sin duración escrita ni partidas con rendimiento" : ""}`;
  return (
    <div className={m.mgCaja}>
      <div className={m.mgCab}>
        {pasos ? (
          <>
            <span className={m.mgSecuencia}>{provisionales > 0 ? "Secuencia constructiva provisional (duraciones por definir)" : "Secuencia constructiva (sin fechas)"}</span>
            <span className={`${m.mgAntes} ${m.num}`}>
              {pasos.length} paso{pasos.length === 1 ? "" : "s"}
              {provisionales > 0 ? ` · ${provisionales} actividad${provisionales === 1 ? "" : "es"} sin duración real` : ""}
            </span>
          </>
        ) : (
          <>
            <span className={`${m.mgTotal} ${m.num}`}>
              Duración total: <b>{datos.habiles} días hábiles</b> · {fechaCorta(datos.inicio)} a {fechaCorta(datos.fin)}
            </span>
            {antes && antes.habiles !== datos.habiles && (
              <span className={`${m.mgAntes} ${m.num}`}>
                hoy: {antes.habiles} días, termina {fechaCorta(antes.fin)}
              </span>
            )}
          </>
        )}
        {cambiadas > 0 && (
          <span className={m.mgLeyenda} title="Actividades que no existían o cuyas fechas o predecesoras cambiaron desde que abrió el asistente">
            ■ {cambiadas} nueva{cambiadas === 1 ? "" : "s"} o cambiada{cambiadas === 1 ? "" : "s"} en esta ventana
          </span>
        )}
      </div>
      <div className={m.mgScroll}>
        <svg
          viewBox={`0 0 ${ANCHO} ${alto}`}
          width="100%"
          role="img"
          aria-label={pasos ? `Mini-Gantt por secuencia: ${datos.barras.length} actividades en ${pasos.length} pasos` : `Mini-Gantt: ${datos.barras.length} actividades, ${datos.habiles} días hábiles`}
          style={rep ? { cursor: "pointer" } : undefined}
          onClick={
            rep &&
            ((e) => {
              // A click on the timeline moves the 4D player to that day (the slider does the same by keyboard).
              const r = e.currentTarget.getBoundingClientRect();
              const px = ((e.clientX - r.left) * ANCHO) / r.width;
              if (px < ETIQUETA) return;
              const d = Math.min(datos.dias - 1, Math.max(0, Math.floor((px - ETIQUETA) / dia)));
              if (pasos) rep.irA(d);
              else rep.irAFecha(sumarDias(datos.inicio, d));
            })
          }
        >
          {rep && <title>{pasos ? "Clic en un paso para llevar la simulación 4D a ese paso" : "Clic en una fecha para llevar la simulación 4D a ese día"}</title>}
          <defs>
            <marker id="mg-flecha" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="#6a6e79" />
            </marker>
          </defs>
          {pasos?.map((nombre, c) => (
            <g key={`p${c}`}>
              <line x1={x(c)} x2={x(c)} y1={CAB - 4} y2={alto} className={m.mgRejilla} />
              {c % cadaPaso === 0 && (
                <>
                  <text x={x(c) + (dia * Math.min(cadaPaso, pasos.length - c)) / 2} y={27} textAnchor="middle" className={m.mgPaso}>
                    {cadaPaso === 1 || dia > 24 ? `Paso ${c + 1}` : `P${c + 1}`}
                  </text>
                  {nombre && (
                    <text x={x(c) + (dia * Math.min(cadaPaso, pasos.length - c)) / 2} y={39} textAnchor="middle" className={m.mgPasoNombre}>
                      {corto(nombre)}
                    </text>
                  )}
                </>
              )}
              <title>{`Paso ${c + 1}${nombre ? ` · ${nombre}` : ""}`}</title>
            </g>
          ))}
          {pasos && <line x1={x(pasos.length)} x2={x(pasos.length)} y1={CAB - 4} y2={alto} className={m.mgRejilla} />}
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
                  <title>{textoBarra(b)}</title>
                </text>
                <rect
                  x={pasos ? x(b.desde) + 3 : x(b.desde)}
                  y={y + 5}
                  width={pasos ? Math.max(3, dia - 6) : Math.max(3, b.dias * dia - 1)}
                  height={FILA - 10}
                  rx={3}
                  className={b.cambio ? m.mgBarraIA : b.critica && !pasos ? m.mgBarraCritica : m.mgBarra}
                >
                  <title>{textoBarra(b)}</title>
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
              // By sequence the bars are inset 3 px in their column.
              const m3 = pasos ? 3 : 0;
              const desde = p.tipo === "CC" || p.tipo === "CF" ? x(a.desde) + m3 : x(a.desde + a.dias) - m3;
              const hasta = p.tipo === "FF" || p.tipo === "CF" ? x(b.desde + b.dias) - m3 : x(b.desde) + m3;
              const codo = pasos && hasta - desde > 0 && hasta - desde < 12 ? (desde + hasta) / 2 : Math.max(desde + 6, Math.min(hasta - 6, desde + 10));
              return <path key={`${p.id}-${b.id}`} d={`M${desde},${ya} H${codo} V${yb} H${hasta}`} className={m.mgFlecha} markerEnd="url(#mg-flecha)" />;
            })
          )}
          {rep && <Linea4D rep={rep} x={x} alto={alto} cab={CAB} />}
        </svg>
      </div>
    </div>
  );
}
