"use client";

import { CSSProperties, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SubpresupuestoCalculado } from "../../lib/presupuesto/calc";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import {
  aplicarPrograma,
  bajarNivel,
  cambiarPadre,
  completarAsignaciones,
  descendientes,
  dividirPorUbicacion,
  edtDesdePresupuesto,
  eliminarActividades,
  eliminarNodo,
  moverNodo,
  repartoDelModelo,
  repartoIgual,
  rutaNodo,
  SIN_DATO,
  subirNivel,
  Ubicacion,
} from "../../lib/presupuesto/edtProgramacion";
import { actividadesQueSeReemplazan } from "../../lib/presupuesto/fichaActividad";
import { coincide, fmt } from "../../lib/presupuesto/format";
import { estimarCostoCop, fmtCop } from "../../lib/presupuesto/ia/cupo";
import { SISTEMA_PROGRAMA } from "../../lib/presupuesto/ia/programa";
import type { BorradorProgramaIA, EstadoIAResponse } from "../../lib/presupuesto/ia/tipos";
import { MAX_ACTIVIDADES_PROGRAMA_IA } from "../../lib/presupuesto/ia/tipos";
import { reglaDel100, textoDependencia, type Programado } from "../../lib/presupuesto/programacion";
import type { Actividad, ColumnaMemoria, NodoEdt, PresupuestoDoc, Programacion } from "../../lib/presupuesto/types";
import { bloqueadoPor, conReintento } from "./AsistenteIAFases";
import SecuenciaBim from "./SecuenciaBim";
import MiniGantt from "./MiniGantt";
import { miniGantt, miniGanttPasos } from "../../lib/presupuesto/miniGantt";
import VisorBim, { type ModeloLeido, type Simulacion4D } from "./VisorBim";
import BarraReproductor4D from "./BarraReproductor4D";
import { useModo4D, useReproductor4D } from "./useReproductor4D";
import { useSimulacion4D } from "./useSimulacion4D";
import { rango4D, rangoDePasos } from "../../lib/presupuesto/reproductor4d";
import { esProvisional, filasPorPaso, nombresDePasos, pasosDeSecuencia } from "../../lib/presupuesto/secuencia4d";
import { SIN_NIVEL_BIM } from "../../lib/presupuesto/modeloBim";
import { unirVinculos } from "../../lib/presupuesto/avance";
import type { ElementosPendientes } from "./useProgramacion";
import { ConfirmDialog } from "./SimpleDialogs";
import { acceptButton, baseInput, C, message, Modal, Notice, NumInput, TextCommit } from "./ui";
import m from "./modus.module.css";

const nuevoId = () => globalThis.crypto.randomUUID();

export interface PartidaInfo {
  id: string;
  numero: string;
  descripcion: string;
  unidad: string;
  metrado: number;
  parcial: number;
  capitulo: string;
  /** "manual": its typed quantity counts even if it measures model elements. */
  modo?: "manual" | "3d";
}

/** The budget's partidas with their numbering and chapter, in order. */
export function partidasDelPresupuesto(doc: PresupuestoDoc, calculados: Map<string, SubpresupuestoCalculado>): PartidaInfo[] {
  const out: PartidaInfo[] = [];
  for (const sp of doc.subpresupuestos) {
    const titulos: { nivel: number; texto: string }[] = [];
    for (const f of calculados.get(sp.id)?.filas ?? []) {
      while (titulos.length && titulos[titulos.length - 1].nivel >= f.item.nivel) titulos.pop();
      if (f.item.tipo === "titulo") {
        titulos.push({ nivel: f.item.nivel, texto: f.item.descripcion });
        continue;
      }
      out.push({ id: f.item.id, numero: f.numero, descripcion: f.item.descripcion, unidad: f.item.unidad, metrado: f.metrado ?? 0, parcial: f.parcial, capitulo: titulos.map((t) => t.texto).join(" > "), ...(f.item.modo ? { modo: f.item.modo } : {}) });
    }
  }
  return out;
}

/**
 * Before the schedule has its own EDT: what it is and the button that builds it
 * from the budget (each title a group, each partida a package of 100 %).
 */
export function CrearEdtDialog({ doc, setProg, canEdit, onClose }: { doc: PresupuestoDoc; setProg: (cambio: (p: Programacion) => Programacion) => void; canEdit: boolean; onClose: () => void }) {
  return (
    <Modal title="Crear la EDT de la programación" onClose={onClose} width={860}>
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, fontSize: 13.5, lineHeight: 1.55 }}>
        <p style={{ margin: 0 }}>
          Hoy la programación sigue el presupuesto: cada partida es una tarea. Según el PMI, cada estructura tiene un uso distinto, y aquí quedan enlazadas:
        </p>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>
            <strong>Presupuesto (estructura de costos):</strong> cuánto cuesta, por capítulos y partidas con su análisis de precios. No cambia.
          </li>
          <li>
            <strong>EDT de la programación:</strong> qué se entrega, por grupos de entregables y ubicación (torre, piso, zona), con su responsable.
          </li>
          <li>
            <strong>Paquetes:</strong> cómo y cuándo. Cada uno hace un % de una o varias partidas; de ahí salen su cantidad, su duración y su costo. La{" "}
            <strong>regla del 100 %</strong> cuida que cada partida quede asignada completa.
          </li>
        </ul>
        <p style={{ margin: 0 }}>
          Se crea a partir del presupuesto: cada título será un grupo y cada partida un paquete del 100 %, con su mismo id, sus enlaces y su duración, así que la
          línea base, los cortes de avance y las marcas del visor siguen sirviendo. Luego la reorganiza con la barra de la EDT o la divide por pisos.
        </p>
        {!canEdit && <Notice kind="info">Solo los administradores y editores del presupuesto cambian la programación.</Notice>}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            style={{ ...acceptButton, ...(canEdit ? {} : apagado) }}
            disabled={!canEdit}
            onClick={() => {
              setProg((x) => edtDesdePresupuesto(doc, x));
              onClose();
            }}
          >
            Crear la EDT de la programación
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** «Regla del 100 %» on its own: what each partida lacks or has in excess, and completing it. */
export function ReglaDialog({
  doc,
  calculados,
  prog,
  setProg,
  canEdit,
  onVer,
  onClose,
}: {
  doc: PresupuestoDoc;
  calculados: Map<string, SubpresupuestoCalculado>;
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  canEdit: boolean;
  onVer: (actividad: string) => void;
  onClose: () => void;
}) {
  const [nota, setNota] = useState("");
  const regla = useMemo(() => (prog.actividades ? reglaDel100(doc, calculados, prog) : { faltan: [], sobran: [] }), [doc, calculados, prog]);
  return (
    <Modal title="Regla del 100 %" onClose={onClose} width={900}>
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, fontSize: 13.5, overflow: "auto" }}>
        {nota && <Notice kind="info">{nota}</Notice>}
        <ReglaDel100
          regla={regla}
          canEdit={canEdit}
          onCompletar={(ids) => {
            let agregadas = 0;
            setProg((x) => {
              const r = completarAsignaciones(doc, calculados, x, ids ?? undefined);
              agregadas = r.agregadas;
              return r.prog;
            });
            setNota(`${agregadas} paquete(s) creados con lo que faltaba. Revise su grupo y su nombre en la tabla.`);
          }}
          onVer={(id) => {
            onVer(id);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}

/** «Dividir por ubicación…» from the EDT toolbar, starting in the chosen group. */
export function DividirVentana({
  prog,
  setProg,
  doc,
  calculados,
  api,
  columnas,
  grupo,
  onListo,
  onClose,
}: {
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  doc: PresupuestoDoc;
  calculados: Map<string, SubpresupuestoCalculado>;
  api: PresupuestoApi;
  columnas: ColumnaMemoria[];
  grupo: string | null;
  onListo: (texto: string) => void;
  onClose: () => void;
}) {
  const partidas = useMemo(() => partidasDelPresupuesto(doc, calculados), [doc, calculados]);
  const actividades = prog.actividades ?? [];
  const asignadoDe = new Map<string, number>();
  for (const a of actividades) for (const x of a.asignaciones) asignadoDe.set(x.partida, (asignadoDe.get(x.partida) ?? 0) + x.pct);
  const dentro = grupo ? descendientes(prog.edt ?? [], grupo) : null;
  const preseleccion = dentro ? actividades.filter((a) => dentro.has(a.nodo)).flatMap((a) => a.asignaciones.map((x) => x.partida)) : [];
  return <DividirDialog prog={prog} setProg={setProg} partidas={partidas} asignadoDe={asignadoDe} preseleccion={preseleccion} padreInicial={grupo} api={api} columnas={columnas} onListo={onListo} onClose={onClose} />;
}

/** The assistant's «Proponer paquetes y secuencia» (and its BIM model steps), opened from the schedule's assistant. */
export function ProgramaIAVentana({
  prog,
  setProg,
  res,
  doc,
  calculados,
  api,
  projectId,
  alcance,
  actividad,
  conModelo,
  vinculosPendientes,
  vinculosGuardados = 0,
  existentes,
  onClose,
}: {
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  res: Programado;
  doc: PresupuestoDoc;
  calculados: Map<string, SubpresupuestoCalculado>;
  api: PresupuestoApi;
  projectId: string;
  alcance: string | null;
  actividad?: string | null;
  conModelo?: boolean;
  /** Model elements linked to activities and not saved yet. */
  vinculosPendientes?: ElementosPendientes;
  /** Goes up when links were written on the server (they are read again). */
  vinculosGuardados?: number;
  /** The packages of the schedule outside the AI draft (step 1's «Reemplazar» annuls them). */
  existentes?: Set<string>;
  onClose: () => void;
}) {
  const partidas = useMemo(() => partidasDelPresupuesto(doc, calculados), [doc, calculados]);
  return (
    <ProgramaIADialog
      prog={prog}
      setProg={setProg}
      res={res}
      api={api}
      projectId={projectId}
      alcanceInicial={alcance}
      actividadInicial={actividad ?? null}
      conModelo={conModelo}
      partidasPresupuesto={partidas}
      vinculosPendientes={vinculosPendientes}
      vinculosGuardados={vinculosGuardados}
      existentes={existentes}
      onClose={onClose}
    />
  );
}

/** A group's own data in the schedule's side panel: name, responsible, place in the model. */
export function GrupoPanel({
  nodo,
  prog,
  setProg,
  res,
  columnas,
  canEdit,
}: {
  nodo: NodoEdt;
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  res: Programado;
  columnas: ColumnaMemoria[];
  canEdit: boolean;
}) {
  const edt = prog.edt ?? [];
  const [error, setError] = useState("");
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 13, padding: "10px 12px" }}>
      {error && <Notice kind="error">{error}</Notice>}
      <DetalleNodo
        nodo={nodo}
        edt={edt}
        columnas={columnas}
        canEdit={canEdit}
        fila={res.porId.get(nodo.id)}
        directas={(prog.actividades ?? []).filter((a) => a.nodo === nodo.id).length}
        onCambiar={(c) => setProg((x) => ({ ...x, edt: (x.edt ?? []).map((n) => (n.id === nodo.id ? { ...n, ...c } : n)) }))}
        onPadre={(padre) => {
          const r = cambiarPadre(edt, nodo.id, padre);
          if ("error" in r) setError(r.error);
          else {
            setError("");
            setProg((x) => ({ ...x, edt: r }));
          }
        }}
      />
    </div>
  );
}

function DetalleNodo({
  nodo,
  edt,
  columnas,
  canEdit,
  fila,
  directas,
  onCambiar,
  onPadre,
}: {
  nodo: NodoEdt;
  edt: NodoEdt[];
  columnas: ColumnaMemoria[];
  canEdit: boolean;
  fila: Programado["filas"][number] | undefined;
  directas: number;
  onCambiar: (c: Partial<NodoEdt>) => void;
  onPadre: (padre: string | null) => void;
}) {
  const [colNueva, setColNueva] = useState(columnas[0]?.id ?? "");
  const [valNuevo, setValNuevo] = useState("");
  const dentro = descendientes(edt, nodo.id);
  return (
    <>
      <Titulo>Grupo {fila?.numero}</Titulo>
      <Campo etiqueta="Nombre">
        <TextCommit value={nodo.nombre} onCommit={(v) => v.trim() && onCambiar({ nombre: v.trim().toUpperCase() })} style={{ ...baseInput, width: "100%" }} ariaLabel="Nombre del grupo" maxLength={300} />
      </Campo>
      <Campo etiqueta="Responsable (cuenta de control)">
        <TextCommit value={nodo.responsable} onCommit={(v) => onCambiar({ responsable: v.trim() })} placeholder="Quién responde por este grupo" style={{ ...baseInput, width: "100%" }} ariaLabel="Responsable" maxLength={120} />
      </Campo>
      <Campo etiqueta="Dentro de">
        <select value={nodo.padre ?? ""} disabled={!canEdit} onChange={(e) => onPadre(e.target.value || null)} style={{ ...baseInput, width: "100%" }} aria-label="Grupo que lo contiene">
          <option value="">(primer nivel, sin grupo)</option>
          {edt
            .filter((n) => !dentro.has(n.id))
            .map((n) => (
              <option key={n.id} value={n.id}>
                {rutaNodo(edt, n.id)}
              </option>
            ))}
        </select>
      </Campo>
      <Campo etiqueta="Ubicación en el modelo (sus paquetes toman solo esos elementos)">
        {nodo.ubicacion.map((u, i) => (
          <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
            <span style={{ minWidth: 140 }}>{columnas.find((c) => c.id === u.columna)?.label ?? u.columna} =</span>
            <strong>{u.valor}</strong>
            {canEdit && (
              <button type="button" style={quitar} onClick={() => onCambiar({ ubicacion: nodo.ubicacion.filter((_, k) => k !== i) })} aria-label="Quitar filtro">
                ✕
              </button>
            )}
          </div>
        ))}
        {canEdit && columnas.length > 0 && nodo.ubicacion.length < 4 && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select value={colNueva} onChange={(e) => setColNueva(e.target.value)} style={baseInput} aria-label="Columna de la ubicación">
              {columnas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <input value={valNuevo} onChange={(e) => setValNuevo(e.target.value)} placeholder={`Valor, o ${SIN_DATO}`} style={{ ...baseInput, flex: 1 }} aria-label="Valor de la ubicación" />
            <button
              type="button"
              style={botonSec}
              disabled={!valNuevo.trim() || !colNueva}
              onClick={() => {
                onCambiar({ ubicacion: [...nodo.ubicacion.filter((u) => u.columna !== colNueva), { columna: colNueva, valor: valNuevo.trim() }] });
                setValNuevo("");
              }}
            >
              Agregar
            </button>
          </div>
        )}
        {!columnas.length && <span style={{ color: "var(--tc-gray-500)" }}>Configura las columnas de la memoria de cantidades para filtrar por ubicación.</span>}
      </Campo>
      <Campo etiqueta="Diccionario de la EDT: qué se hace (alcance del trabajo)">
        <TextoLargo
          value={nodo.diccionario?.descripcion ?? ""}
          canEdit={canEdit}
          ariaLabel="Alcance del trabajo del grupo"
          placeholder="Ej.: muros en mampostería estructural del piso 01, con refuerzo y grouting"
          onCommit={(v) => onCambiar({ diccionario: diccionarioCon(nodo.diccionario, { descripcion: v }) })}
        />
      </Campo>
      <Campo etiqueta="Diccionario de la EDT: cómo se recibe (criterio de aceptación)">
        <TextoLargo
          value={nodo.diccionario?.criterios ?? ""}
          canEdit={canEdit}
          ariaLabel="Criterio de aceptación del grupo"
          placeholder="Ej.: plomo y nivel dentro de tolerancia NSR-10, ensayos de prismas aprobados, recibido por la interventoría"
          onCommit={(v) => onCambiar({ diccionario: diccionarioCon(nodo.diccionario, { criterios: v }) })}
        />
      </Campo>
      <div style={{ color: "var(--tc-gray-500)" }}>
        {directas} paquete(s) directos · costo {fmt(fila?.parcial ?? 0)}
        {fila && !fila.vacia ? ` · del ${fila.inicio.split("-").reverse().join("-")} al ${fila.fin.split("-").reverse().join("-")}` : ""}
      </div>
    </>
  );
}

function ReglaDel100({
  regla,
  canEdit,
  onCompletar,
  onVer,
}: {
  regla: ReturnType<typeof reglaDel100>;
  canEdit: boolean;
  onCompletar: (ids: Set<string> | null) => void;
  onVer: (actividad: string) => void;
}) {
  if (!regla.faltan.length && !regla.sobran.length) {
    return <Notice kind="info">Regla del 100 % completa: cada partida del presupuesto está asignada entera, y una sola vez, a las actividades.</Notice>;
  }
  return (
    <>
      <Titulo>Regla del 100 %</Titulo>
      <p style={{ margin: 0, color: "var(--tc-gray-500)" }}>
        Cada partida debe quedar asignada completa y una sola vez a las actividades: así el costo de la programación es igual al del presupuesto.
      </p>
      {regla.faltan.length > 0 && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <strong>Les falta ({regla.faltan.length})</strong>
            {canEdit && (
              <button type="button" style={{ ...botonSec, marginLeft: "auto" }} onClick={() => onCompletar(null)}>
                Crear actividades con todo lo que falta
              </button>
            )}
          </div>
          <TablaRegla filas={regla.faltan} accion={canEdit ? (f) => <button type="button" style={mini} onClick={() => onCompletar(new Set([f.partida]))}>Completar</button> : undefined} onVer={onVer} />
        </>
      )}
      {regla.sobran.length > 0 && (
        <>
          <strong>Asignadas de más ({regla.sobran.length}): baja el % en alguna de sus actividades</strong>
          <TablaRegla filas={regla.sobran} onVer={onVer} />
        </>
      )}
    </>
  );
}

function TablaRegla({ filas, accion, onVer }: { filas: ReturnType<typeof reglaDel100>["faltan"]; accion?: (f: ReturnType<typeof reglaDel100>["faltan"][number]) => ReactNode; onVer: (id: string) => void }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr>
          <th style={th}>Partida</th>
          <th style={{ ...th, width: 100 }}>Metrado</th>
          <th style={{ ...th, width: 100 }}>Asignado</th>
          <th style={{ ...th, width: 120 }}>Actividades</th>
          {accion && <th style={{ ...th, width: 100 }} />}
        </tr>
      </thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f.partida}>
            <td style={td}>
              {f.numero} {f.descripcion}
            </td>
            <td style={tdNum}>
              {fmt(f.metrado)} {f.unidad}
            </td>
            <td style={{ ...tdNum, color: "#b06000" }}>{fmt(f.pct, 2)} %</td>
            <td style={td}>
              {f.actividades.slice(0, 3).map((id, i) => (
                <button key={id} type="button" style={linkBtn} onClick={() => onVer(id)}>
                  ver {i + 1}
                </button>
              ))}
            </td>
            {accion && <td style={{ ...td, textAlign: "center" }}>{accion(f)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ---------------------------------------------------------------- splitting by location

function DividirDialog({
  prog,
  setProg,
  partidas,
  asignadoDe,
  preseleccion,
  padreInicial,
  api,
  columnas,
  onListo,
  onClose,
}: {
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  partidas: PartidaInfo[];
  asignadoDe: Map<string, number>;
  preseleccion: string[];
  padreInicial: string | null;
  api: PresupuestoApi;
  columnas: ColumnaMemoria[];
  onListo: (texto: string) => void;
  onClose: () => void;
}) {
  const edt = prog.edt ?? [];
  const porId = useMemo(() => new Map(partidas.map((p) => [p.id, p])), [partidas]);
  const [elegidas, setElegidas] = useState<string[]>(() => [...new Set(preseleccion)].filter((id) => porId.has(id)));
  const [buscar, setBuscar] = useState("");
  const [origen, setOrigen] = useState<"modelo" | "manual">(columnas.length ? "modelo" : "manual");
  const [columna, setColumna] = useState(columnas.find((c) => /nivel|piso|level/i.test(c.label))?.id ?? columnas[0]?.id ?? "");
  const [nombres, setNombres] = useState("PISO 1\nPISO 2\nPISO 3");
  const [delModelo, setDelModelo] = useState<{ clave: string; ubicaciones: Ubicacion[]; sinElementos: string[] } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState("");
  const [padre, setPadre] = useState(padreInicial ?? edt[0]?.id ?? "");
  const [nodoPorUbicacion, setNodoPorUbicacion] = useState(true);
  const [enCada, setEnCada] = useState(true);
  const [desfaseCada, setDesfaseCada] = useState(0);
  const [entre, setEntre] = useState(true);
  const [desfaseEntre, setDesfaseEntre] = useState(0);
  const [invertir, setInvertir] = useState(false);
  const clave = `${columna}|${elegidas.join(",")}`;

  async function leer() {
    setLeyendo(true);
    setError("");
    try {
      const elementos = await api.elementosDe({ itemIds: elegidas });
      setDelModelo({ clave, ...repartoDelModelo(elementos, elegidas, columna) });
    } catch (err) {
      setError(message(err));
    } finally {
      setLeyendo(false);
    }
  }

  const base: Ubicacion[] = origen === "modelo" ? (delModelo?.clave === clave ? delModelo.ubicaciones : []) : repartoIgual(nombres.split("\n"), elegidas);
  const ubicaciones = invertir ? [...base].reverse() : base;
  const opciones = buscar.trim() ? partidas.filter((p) => !elegidas.includes(p.id) && coincide(`${p.numero} ${p.descripcion}`, buscar)).slice(0, 12) : [];
  const actividadesDe = (id: string) => (prog.actividades ?? []).filter((a) => a.asignaciones.some((x) => x.partida === id)).length;
  const reemplazadas = new Set((prog.actividades ?? []).filter((a) => a.asignaciones.some((x) => elegidas.includes(x.partida))).map((a) => a.id)).size;
  const creadas = ubicaciones.reduce((s, u) => s + elegidas.filter((p) => u.pcts[p]).length, 0);
  const incompletas = elegidas.filter((p) => Math.abs((asignadoDe.get(p) ?? 0) - 100) > 1e-6);
  const mover = (i: number, dir: -1 | 1) =>
    setElegidas((l) => {
      const j = i + dir;
      if (j < 0 || j >= l.length) return l;
      const x = [...l];
      [x[i], x[j]] = [x[j], x[i]];
      return x;
    });

  async function aplicar() {
    // Replaced activities get new ids: if they have model elements, those would be lost.
    const reemplazan = actividadesQueSeReemplazan(prog.actividades ?? [], elegidas);
    if (reemplazan.length && api.elementosDeActividades) {
      try {
        const con = new Set((await api.elementosDeActividades({ actividadIds: reemplazan })).map((e) => e.actividadId));
        if (con.size) {
          const nombres = (prog.actividades ?? []).filter((a) => con.has(a.id)).map((a) => a.nombre);
          setError(`No se divide: ${con.size} actividad(es) que se reemplazarían tienen elementos del modelo (${nombres.slice(0, 5).join(", ")}${nombres.length > 5 ? "…" : ""}) y los perderían. Quita esas partidas de la lista, o quítales los elementos en su ficha con el visor.`);
          return;
        }
      } catch (err) {
        setError(message(err));
        return;
      }
    }
    let r: ReturnType<typeof dividirPorUbicacion> | null = null;
    setProg((x) => {
      r = dividirPorUbicacion(x, {
        partidas: elegidas.map((id) => ({ id, descripcion: porId.get(id)!.descripcion })),
        ubicaciones,
        columna: origen === "modelo" ? columna : null,
        padre,
        nodoPorUbicacion,
        enCadaUbicacion: enCada ? { desfase: desfaseCada } : null,
        entreUbicaciones: entre ? { desfase: desfaseEntre } : null,
      });
      return r.prog;
    });
    const hecho = r as ReturnType<typeof dividirPorUbicacion> | null;
    onListo(`${hecho?.creadas ?? creadas} actividad(es) creadas en ${ubicaciones.length} ubicación(es); ${hecho?.reemplazadas ?? reemplazadas} actividad(es) anteriores reemplazadas. Revisa el Gantt y guarda la programación.`);
  }

  return (
    <Modal
      title="Dividir partidas por ubicación"
      onClose={onClose}
      width={1080}
      height="92vh"
      footer={
        <>
          <span style={{ marginRight: "auto", fontSize: 13, color: "var(--tc-gray-700)" }}>
            {error ? <span style={{ color: "#8a1c14" }}>{error}</span> : creadas ? `Se crean ${creadas} actividad(es) y se reemplazan ${reemplazadas}.` : "Elige partidas y ubicaciones."}
          </span>
          <button type="button" style={{ ...acceptButton, ...(!creadas || !padre ? apagado : {}) }} disabled={!creadas || !padre} onClick={aplicar}>
            Dividir
          </button>
        </>
      }
    >
      <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, fontSize: 13.5, overflow: "auto" }}>
        <Seccion titulo="1. Partidas, en el orden en que se hacen en cada ubicación">
          {elegidas.map((id, i) => {
            const p = porId.get(id)!;
            return (
              <div key={id} style={{ display: "flex", gap: 6, alignItems: "center", padding: "2px 0" }}>
                <span style={{ width: 22, color: "var(--tc-gray-500)" }}>{i + 1}.</span>
                <span style={{ flex: 1 }}>
                  {p.numero} {p.descripcion} <span style={{ color: "var(--tc-gray-500)" }}>({fmt(p.metrado)} {p.unidad} · hoy en {actividadesDe(id)} actividad(es))</span>
                </span>
                <button type="button" style={mini} onClick={() => mover(i, -1)} aria-label="Subir">
                  ↑
                </button>
                <button type="button" style={mini} onClick={() => mover(i, 1)} aria-label="Bajar">
                  ↓
                </button>
                <button type="button" style={quitar} onClick={() => setElegidas((l) => l.filter((x) => x !== id))} aria-label="Quitar">
                  ✕
                </button>
              </div>
            );
          })}
          <input type="search" value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Agregar partidas: busca por número o descripción" style={{ ...baseInput, width: "100%", marginTop: 6 }} aria-label="Buscar partida" />
          {opciones.map((p) => (
            <button key={p.id} type="button" style={opcion} onClick={() => setElegidas((l) => [...l, p.id])}>
              {p.numero} {p.descripcion} <span style={{ color: "var(--tc-gray-500)" }}>({p.capitulo})</span>
            </button>
          ))}
          {incompletas.length > 0 && (
            <Notice kind="warning" style={{ marginTop: 6 }}>
              {incompletas.length} de estas partidas no están asignadas al 100 % ahora: se reparte la partida completa entre las ubicaciones.
            </Notice>
          )}
        </Seccion>

        <Seccion titulo="2. Ubicaciones">
          <label style={{ display: "block" }}>
            <input type="radio" checked={origen === "modelo"} disabled={!columnas.length} onChange={() => setOrigen("modelo")} /> Del modelo 3D: los elementos asociados a cada partida, según la columna{" "}
            <select value={columna} onChange={(e) => setColumna(e.target.value)} style={baseInput} aria-label="Columna de la memoria de cantidades" disabled={origen !== "modelo"}>
              {columnas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>{" "}
            <button type="button" style={botonSec} disabled={origen !== "modelo" || !elegidas.length || leyendo} onClick={leer}>
              {leyendo ? "Leyendo..." : "Leer los elementos"}
            </button>
          </label>
          <label style={{ display: "block", marginTop: 6 }}>
            <input type="radio" checked={origen === "manual"} onChange={() => setOrigen("manual")} /> Escritas a mano, una por línea (cada partida se reparte en partes iguales; luego ajustas el % de cada actividad)
          </label>
          {origen === "manual" && <textarea value={nombres} onChange={(e) => setNombres(e.target.value)} style={{ ...baseInput, width: 320, minHeight: 90, marginTop: 4 }} aria-label="Ubicaciones" />}
          {error && <Notice kind="error">{error}</Notice>}
          {origen === "modelo" && delModelo?.clave === clave && (
            <>
              {delModelo.sinElementos.length > 0 && (
                <Notice kind="warning" style={{ marginTop: 6 }}>
                  {delModelo.sinElementos.length} partida(s) no tienen elementos asociados en el modelo y no se dividen: {delModelo.sinElementos.map((id) => porId.get(id)?.descripcion).join(" · ")}. Asócialas en el
                  visor o escribe las ubicaciones a mano.
                </Notice>
              )}
              {delModelo.ubicaciones.some((u) => u.valor === SIN_DATO) && (
                <Notice kind="warning" style={{ marginTop: 6 }}>
                  Hay elementos sin dato en esa columna: van a «{SIN_DATO}». Usa «Actualizar la memoria» en el visor si la columna se agregó después de asociarlos.
                </Notice>
              )}
            </>
          )}
          <label style={{ display: "block", marginTop: 6 }}>
            <input type="checkbox" checked={invertir} onChange={(e) => setInvertir(e.target.checked)} /> Invertir el orden (de arriba hacia abajo)
          </label>
        </Seccion>

        <Seccion titulo="3. Dónde y cómo encadenar">
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
            <label>
              Dentro de{" "}
              <select value={padre} onChange={(e) => setPadre(e.target.value)} style={{ ...baseInput, minWidth: 260 }} aria-label="Paquete donde van">
                {edt.map((n) => (
                  <option key={n.id} value={n.id}>
                    {rutaNodo(edt, n.id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input type="checkbox" checked={nodoPorUbicacion} onChange={(e) => setNodoPorUbicacion(e.target.checked)} /> Un paquete por ubicación (con su filtro del modelo)
            </label>
          </div>
          <label style={{ display: "block", marginTop: 6 }}>
            <input type="checkbox" checked={enCada} onChange={(e) => setEnCada(e.target.checked)} /> En cada ubicación, cada partida después de la anterior (fin a comienzo), con{" "}
            <NumInput value={desfaseCada} decimals={1} onCommit={(v) => setDesfaseCada(v ?? 0)} style={{ width: 60 }} ariaLabel="Desfase dentro de cada ubicación" /> día(s) de espera
          </label>
          <label style={{ display: "block", marginTop: 4 }}>
            <input type="checkbox" checked={entre} onChange={(e) => setEntre(e.target.checked)} /> Cada partida, de una ubicación a la siguiente (el tren), con{" "}
            <NumInput value={desfaseEntre} decimals={1} onCommit={(v) => setDesfaseEntre(v ?? 0)} style={{ width: 60 }} ariaLabel="Desfase entre ubicaciones" /> día(s) de espera
          </label>
        </Seccion>

        {ubicaciones.length > 0 && elegidas.length > 0 && (
          <Seccion titulo={`Vista previa: ${ubicaciones.length} ubicación(es)`}>
            <div style={{ overflow: "auto", maxHeight: 280 }}>
              <table style={{ borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={th}>Ubicación</th>
                    {elegidas.map((id) => (
                      <th key={id} style={{ ...th, maxWidth: 160 }} title={porId.get(id)?.descripcion}>
                        {porId.get(id)?.numero}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ubicaciones.map((u) => (
                    <tr key={u.valor}>
                      <td style={td}>{u.valor}</td>
                      {elegidas.map((id) => {
                        const pct = u.pcts[id];
                        const p = porId.get(id)!;
                        return (
                          <td key={id} style={tdNum}>
                            {pct ? `${fmt(pct, 2)} % · ${fmt((p.metrado * pct) / 100)} ${p.unidad}` : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Seccion>
        )}
      </div>
    </Modal>
  );
}

// ---------------------------------------------------------------- the assistant

function ProgramaIADialog({
  prog,
  setProg,
  res,
  api,
  projectId,
  alcanceInicial,
  actividadInicial,
  conModelo,
  partidasPresupuesto,
  vinculosPendientes,
  vinculosGuardados = 0,
  existentes,
  onClose,
}: {
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  res: Programado;
  api: PresupuestoApi;
  projectId: string;
  vinculosPendientes?: ElementosPendientes;
  vinculosGuardados?: number;
  existentes?: Set<string>;
  alcanceInicial: string | null;
  /** Opens with the model viewer and this activity's sheet. */
  actividadInicial?: string | null;
  /** Opens with the model viewer and its steps. */
  conModelo?: boolean;
  /** Every partida of the budget (the model's elements may belong to any). */
  partidasPresupuesto: PartidaInfo[];
  onClose: () => void;
}) {
  const edt = prog.edt ?? [];
  const [estado, setEstado] = useState<EstadoIAResponse | null>(null);
  const [alcance, setAlcance] = useState<string | null>(alcanceInicial);
  const [contexto, setContexto] = useState(() => {
    try {
      return localStorage.getItem(`presupuesto.ia.contexto.${projectId}`) ?? "";
    } catch {
      return "";
    }
  });
  const [borrador, setBorrador] = useState<BorradorProgramaIA | null>(null);
  const [usarPaquete, setUsarPaquete] = useState<Set<string>>(new Set());
  const [usarPred, setUsarPred] = useState<Set<string>>(new Set());
  const [reemplazar, setReemplazar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [nota, setNota] = useState<{ kind: "info" | "warning" | "error"; texto: string } | null>(null);
  // BIM models (phase 1): Trimble's clean viewer and what the AI will get from them.
  // The three steps (21-12-2026): an activity's sheet lives in step 2.
  const [paso, setPaso] = useState<1 | 2 | 3>(actividadInicial ? 2 : 1);
  void conModelo;
  const [modeloLeido, setModeloLeido] = useState<ModeloLeido | null>(null);
  const [seleccionBim, setSeleccionBim] = useState<{ guids: string[] } | null>(null);
  const [enVisor, setEnVisor] = useState<string[]>([]);
  const [pendiente4d, setPendiente4d] = useState<Simulacion4D["pendiente"]>("transparente");
  const [violeta, setVioleta] = useState<{ guids: string[]; etiqueta: string } | null>(null);
  // Stable while the EDT does not change (the 4D simulation recomputes from it).
  const nombreNodo = useCallback((id: string) => (prog.edt ?? []).find((n) => n.id === id)?.nombre, [prog.edt]);
  const nombresPresupuesto = useMemo(() => new Map(partidasPresupuesto.map((p) => [p.id, `${p.numero} ${p.descripcion}`])), [partidasPresupuesto]);

  useEffect(() => {
    api.getEstadoIA().then(setEstado, (err) => setNota({ kind: "error", texto: message(err) }));
  }, [api]);


  const filas = res.filas.filter((f) => f.tipo === "partida" && (!alcance || f.ancestros.includes(alcance)));
  const nombres = new Map(res.filas.map((f) => [f.id, `${f.numero} ${f.descripcion}`]));
  /** The partidas the activities in scope do, and their names. */
  const partidasAlcance = [...new Set(filas.flatMap((f) => (f.asignaciones.length ? f.asignaciones.map((a) => a.partida) : [f.id])))];
  const nombresPartida = new Map<string, string>();
  for (const f of res.filas) {
    for (const a of f.asignaciones) nombresPartida.set(a.partida, a.item.descripcion);
    if (f.tipo === "partida" && !f.asignaciones.length) nombresPartida.set(f.id, f.descripcion);
  }

  const bloqueo = estado ? bloqueadoPor(estado) : "";
  const estimado = estado ? estimarCostoCop(estado.modelo, SISTEMA_PROGRAMA.length + filas.length * 160, filas.length * 70 + 2000, estado.cupo.trm) : 0;

  async function proponer() {
    setOcupado(true);
    setNota(null);
    try {
      localStorage.setItem(`presupuesto.ia.contexto.${projectId}`, contexto);
    } catch {
      // storage unavailable
    }
    try {
      const r = await conReintento(() =>
        api.generarProgramaIA({
          contexto,
          alcance,
          actividades: filas.map((f) => ({ id: f.id, nombre: f.descripcion, unidad: f.unidad, cantidad: f.metrado, duracion: f.duracion, ruta: rutaNodo(edt, f.ancestros[f.ancestros.length - 1] ?? "") })),
          ...(modeloLeido ? { niveles: modeloLeido.niveles.filter((n) => n !== SIN_NIVEL_BIM) } : {}),
        })
      );
      setBorrador(r.borrador);
      setUsarPaquete(new Set(r.borrador.propuesta.actividades.filter((a) => a.paquete.length).map((a) => a.id)));
      setUsarPred(new Set(r.borrador.propuesta.actividades.filter((a) => a.predecesoras.length).map((a) => a.id)));
      if (estado) setEstado({ ...estado, cupo: r.cupo });
      setNota({ kind: "info", texto: `Propuesta lista por ${fmtCop(r.costoCop)}${r.faltantes.length ? `; ${r.faltantes.length} actividad(es) quedaron sin propuesta` : ""}. Revísala y aplica lo que sirva.` });
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  async function decidir(aceptar: boolean) {
    if (!borrador) return;
    setOcupado(true);
    try {
      if (aceptar) {
        const cambios = borrador.propuesta.actividades.map((a) => ({ id: a.id, paquete: usarPaquete.has(a.id) ? a.paquete : null, predecesoras: usarPred.has(a.id) ? a.predecesoras : null }));
        let r: ReturnType<typeof aplicarPrograma> | null = null;
        setProg((x) => {
          r = aplicarPrograma(x, borrador.propuesta.alcance, cambios, reemplazar);
          return r.prog;
        });
        await api.decidirBorradoresIA([
          {
            id: borrador.id,
            estado: "aceptado",
            final: { alcance: borrador.propuesta.alcance, actividades: cambios.map((c) => ({ id: c.id, paquete: c.paquete ?? [], predecesoras: c.predecesoras ?? [] })) },
          },
        ]);
        const hecho = r as ReturnType<typeof aplicarPrograma> | null;
        setNota({
          kind: "info",
          texto: `Aplicado: ${hecho?.movidas ?? 0} actividad(es) movidas de paquete y ${hecho?.enlaces ?? 0} enlace(s) nuevos${hecho?.descartados ? `; ${hecho.descartados} se descartaron porque cerraban un ciclo` : ""}. Revisa el Gantt y guarda.`,
        });
      } else {
        await api.decidirBorradoresIA([{ id: borrador.id, estado: "rechazado" }]);
        setNota({ kind: "info", texto: "Propuesta descartada." });
      }
      setBorrador(null);
    } catch (err) {
      setNota({ kind: "error", texto: message(err) });
    } finally {
      setOcupado(false);
    }
  }

  const NOMBRES_PASO = ["Modelo y EDT", "Asociar Partidas (IA)", "Secuencia y 4D"] as const;
  // Step 3: the activities in scope as they are now, against how they were when the window opened.
  const enAlcance = (f: Programado["filas"][number]) => !alcance || f.ancestros.includes(alcance) || f.id === alcance;
  const alAbrir = useRef<Map<string, string> | null>(null);
  if (!alAbrir.current) alAbrir.current = new Map(res.filas.map((f) => [f.id, `${f.inicio}|${f.fin}|${f.predecesoras.map((p) => p.id).join(",")}`]));
  // «Por secuencia» (22-12-2026): while some activity in scope has a provisional duration (the
  // schedule's 1 day), the player walks steps from the links instead of dates; see secuencia4d.ts.
  const actividadesAlcance = useMemo(
    () => (paso === 3 ? res.filas.filter((f) => f.tipo === "partida" && !f.vacia && enAlcance(f)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paso, res, alcance]
  );
  const provisionales4d = useMemo(() => actividadesAlcance.filter(esProvisional).length, [actividadesAlcance]);
  const modo4d = useModo4D(provisionales4d);
  const porPasos = modo4d.modo === "secuencia";
  const nodosEdt = useMemo(() => new Map((prog.edt ?? []).map((n) => [n.id, n])), [prog.edt]);
  const pasos4d = useMemo(() => (porPasos ? pasosDeSecuencia(actividadesAlcance) : null), [porPasos, actividadesAlcance]);
  const nombresPasos4d = useMemo(() => (pasos4d ? nombresDePasos(actividadesAlcance, pasos4d, (id) => nodosEdt.get(id)) : []), [pasos4d, actividadesAlcance, nodosEdt]);
  const mini = useMemo(() => {
    if (paso !== 3) return null;
    const filas = res.filas.filter(enAlcance).slice(0, 80);
    const cambiados = new Set(filas.filter((f) => alAbrir.current!.get(f.id) !== `${f.inicio}|${f.fin}|${f.predecesoras.map((p) => p.id).join(",")}`).map((f) => f.id));
    return pasos4d ? miniGanttPasos(filas, pasos4d, nombresPasos4d, cambiados) : miniGantt(filas, (d) => res.cal.horasDel(d), cambiados);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, res, alcance, pasos4d, nombresPasos4d]);
  // Step 3's 4D player: it walks the mini-Gantt's working days (or its steps); the model follows when its elements belong to activities.
  const rango4d = useMemo(
    () => (pasos4d ? rangoDePasos(nombresPasos4d) : mini ? rango4D(mini.inicio, mini.fin, (d) => res.cal.horasDel(d)) : null),
    [pasos4d, nombresPasos4d, mini, res.cal]
  );
  const rep4d = useReproductor4D(rango4d);
  const nombrePaquete = useCallback((id: string) => nombreNodo(id) ?? res.porId.get(id)?.descripcion, [nombreNodo, res]);
  // The elements linked straight to activities (by IFCGUID) also take their dates: those saved, read
  // once step 3 has a model, and those made in this window and not saved yet.
  const [vinculosServidor, setVinculosServidor] = useState<{ actividadId: string; ifcGuid: string; modelId: string }[]>([]);
  const idsActividades = useMemo(() => (prog.actividades ?? []).map((a) => a.id).sort().join("|"), [prog.actividades]);
  const conModeloPaso3 = paso === 3 && !!modeloLeido;
  useEffect(() => {
    if (!conModeloPaso3 || !idsActividades || !api.elementosDeActividades) return;
    let vivo = true;
    api
      .elementosDeActividades({ actividadIds: idsActividades.split("|") })
      .then((l) => vivo && setVinculosServidor(l))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [conModeloPaso3, idsActividades, vinculosGuardados, api]);
  const propios4d = useMemo(() => {
    const porGuid = new Map<string, string[]>();
    for (const e of unirVinculos(vinculosServidor, vinculosPendientes ?? {})) porGuid.set(e.ifcGuid, [...(porGuid.get(e.ifcGuid) ?? []), e.actividadId]);
    return porGuid;
  }, [vinculosServidor, vinculosPendientes]);
  // By sequence the activities in scope take their step as start and finish (the player's "date" is then a step).
  const filas4d = useMemo(() => (pasos4d ? filasPorPaso(actividadesAlcance, pasos4d) : res.filas), [pasos4d, actividadesAlcance, res.filas]);
  const sim = useSimulacion4D({ leido: paso === 3 ? modeloLeido : null, filas: filas4d, nombrePaquete, fecha: rep4d.fecha, pendiente: pendiente4d, propios: propios4d });
  const conVisor = !!(api.tokenTrimble && api.modelosBim);
  const aviso4d = !conVisor
    ? "La vista 3D no está disponible aquí: la línea recorre solo el Gantt."
    : !modeloLeido
      ? "Cargue y lea un modelo a la izquierda para ver la simulación también en 3D."
      : !sim.vinculados
        ? "La vista 3D se activará en cuanto se vinculen elementos del modelo a las actividades (paso 2 y paquetes del paso 1)."
        : `Construidos ${sim.cuenta.hecho} · en ejecución ${sim.cuenta.curso} · por construir ${sim.cuenta.pendiente}${
            sim.enCurso.length ? ` · ahora: ${sim.enCurso.slice(0, 3).map((a) => a.nombre).join(", ")}${sim.enCurso.length > 3 ? "…" : ""}` : ""
          }`;
  const notaModo4d = porPasos
    ? provisionales4d > 0
      ? "Las duraciones actuales son provisionales (1 paso por bloque) para validar únicamente el orden constructivo en 3D."
      : "Por secuencia cada actividad ocupa un paso, tenga la duración que tenga: sirve para revisar el orden constructivo en 3D."
    : provisionales4d > 0
      ? `${provisionales4d} actividad${provisionales4d === 1 ? "" : "es"} sin duración real cuenta${provisionales4d === 1 ? "" : "n"} 1 día: estas fechas todavía no son reales.`
      : "";
  const [antes] = useState(() => {
    const g = miniGantt(res.filas.filter(enAlcance).slice(0, 80), (d) => res.cal.horasDel(d), new Set());
    return g ? { habiles: g.habiles, fin: g.fin } : null;
  });
  /** Applies what is pending (step 1's proposal not decided yet) and closes: the changes stay unsaved in the schedule. */
  async function aplicarAlGantt() {
    if (borrador) await decidir(true);
    onClose();
  }
  const sinModelo = (
    <p className={m.asisAviso}>
      {conVisor ? "Primero cargue y lea un modelo a la izquierda (📁 Buscar modelos… y «Cargar y leer»)." : "Este paso trabaja con los modelos BIM, que no se pueden abrir aquí."}
      {paso !== 1 && (
        <>
          {" "}
          <button type="button" style={botonSec} onClick={() => setPaso(1)}>
            Ir al paso 1
          </button>
        </>
      )}
    </p>
  );
  const derecha = (
    <>
      {paso === 3 &&
        (mini ? (
          <>
            <MiniGantt datos={mini} antes={antes} rep={rep4d} provisionales={provisionales4d} />
            <BarraReproductor4D
              rep={rep4d}
              modo={{ valor: modo4d.modo, elegir: modo4d.elegir }}
              aviso={
                <>
                  {notaModo4d && <div className={m.rp4dNota}>{notaModo4d}</div>}
                  <div>{aviso4d}</div>
                </>
              }
              extra={
                sim.vinculados > 0 && (
                  <select className={m.rp4dVelocidad} value={pendiente4d} onChange={(e) => setPendiente4d(e.target.value as Simulacion4D["pendiente"])} aria-label="Lo que falta por construir" title="Cómo se ve en el modelo lo que falta por construir">
                    <option value="transparente">Por construir: transparente</option>
                    <option value="oculto">Por construir: oculto</option>
                  </select>
                )
              }
            />
          </>
        ) : (
          <p className={m.asisAviso}>Las actividades de este alcance todavía no tienen fechas: créelas en el paso 1 o en la programación.</p>
        ))}
      <div className={m.asisGrupo} hidden={paso !== 1}>
        <p style={{ margin: 0, lineHeight: 1.5 }}>
          El asistente agrupa las actividades en paquetes de trabajo (por entregable y ubicación) y propone sus predecesoras con la lógica constructiva
          colombiana. No cambia duraciones ni costos. Se envían el nombre, la unidad, la cantidad, la duración y el paquete actual de cada actividad, y la
          descripción del proyecto; no se envían precios.
        </p>
        {estado && bloqueo && <Notice kind="error">{bloqueo}</Notice>}
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <label>
            Alcance{" "}
            <select value={alcance ?? ""} onChange={(e) => setAlcance(e.target.value || null)} style={{ ...baseInput, minWidth: 280 }} aria-label="Alcance">
              <option value="">Toda la programación</option>
              {edt.map((n) => (
                <option key={n.id} value={n.id}>
                  {rutaNodo(edt, n.id)}
                </option>
              ))}
            </select>
          </label>
          <span style={{ color: filas.length > MAX_ACTIVIDADES_PROGRAMA_IA ? "#8a1c14" : "var(--tc-gray-500)" }}>
            {filas.length} actividad(es){filas.length > MAX_ACTIVIDADES_PROGRAMA_IA ? ` (máximo ${MAX_ACTIVIDADES_PROGRAMA_IA}: elige un paquete más pequeño)` : ""} · costo estimado {fmtCop(estimado)}
          </span>
        </div>
        <label>
          <span style={{ display: "block", fontSize: 13, color: "var(--tc-gray-500)", marginBottom: 4 }}>Descripción del proyecto (opcional)</span>
          <textarea value={contexto} maxLength={2000} onChange={(e) => setContexto(e.target.value)} style={{ ...baseInput, width: "100%", minHeight: 54 }} aria-label="Descripción del proyecto" />
        </label>
        <div>
          <button
            type="button"
            style={{ ...acceptButton, ...(!estado || bloqueo || ocupado || !filas.length || filas.length > MAX_ACTIVIDADES_PROGRAMA_IA ? apagado : {}) }}
            disabled={!estado || !!bloqueo || ocupado || !filas.length || filas.length > MAX_ACTIVIDADES_PROGRAMA_IA}
            onClick={proponer}
          >
            {ocupado && !borrador ? "Proponiendo..." : "Proponer"}
          </button>
        </div>
        {nota && <Notice kind={nota.kind}>{nota.texto}</Notice>}
        {borrador && (
          <>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
              <label>
                <input type="checkbox" checked={reemplazar} onChange={(e) => setReemplazar(e.target.checked)} /> Reemplazar las predecesoras actuales (si no, se agregan a las que ya tienen)
              </label>
              <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
                <button type="button" style={{ ...acceptButton, padding: "6px 14px", fontSize: 14 }} disabled={ocupado} onClick={() => decidir(true)}>
                  Aplicar lo marcado
                </button>
                <button type="button" style={{ ...botonSec, color: "#8a1c14" }} disabled={ocupado} onClick={() => decidir(false)}>
                  Descartar
                </button>
              </span>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={th}>Actividad</th>
                  <th style={th}>Paquete propuesto</th>
                  <th style={th}>Predecesoras propuestas</th>
                </tr>
              </thead>
              <tbody>
                {borrador.propuesta.actividades.map((a) => (
                  <tr key={a.id} style={{ verticalAlign: "top" }}>
                    <td style={td}>{nombres.get(a.id) ?? a.id}</td>
                    <td style={td}>
                      {a.paquete.length ? (
                        <label>
                          <input type="checkbox" checked={usarPaquete.has(a.id)} onChange={(e) => setUsarPaquete((s) => alternar(s, a.id, e.target.checked))} /> {a.paquete.join(" > ")}
                        </label>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td style={td}>
                      {a.predecesoras.length ? (
                        <label>
                          <input type="checkbox" checked={usarPred.has(a.id)} onChange={(e) => setUsarPred((s) => alternar(s, a.id, e.target.checked))} />{" "}
                          {a.predecesoras.map((d) => `${nombres.get(d.id) ?? d.id} (${textoDependencia(d, 0).replace(/^0/, "") || "FC"})`).join(" · ")}
                        </label>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
      {modeloLeido ? (
        <SecuenciaBim
          api={api}
          leido={modeloLeido}
          onLeido={setModeloLeido}
          partidasPresupuesto={partidasPresupuesto}
          partidasAlcance={partidasAlcance}
          alcance={alcance}
          nombreAlcance={alcance ? rutaNodo(edt, alcance) : ""}
          setProg={setProg}
          bloqueo={!estado ? "Cargando el asistente..." : bloqueo}
          onCupo={(cupo) => estado && setEstado({ ...estado, cupo })}
          onSeleccionar={(guids) => setSeleccionBim({ guids })}
          seleccionVisor={enVisor}
          res={res}
          actividades={prog.actividades ?? []}
          rutaDe={(id) => rutaNodo(edt, id)}
          edt={edt}
          jornada={prog.calendario.jornada}
          redondeo={prog.redondeo}
          actividadInicial={actividadInicial}
          contexto={contexto}
          paso={paso}
          onIluminar={setVioleta}
          vinculosPendientes={vinculosPendientes}
          vinculosGuardados={vinculosGuardados}
          prog={prog}
          existentes={existentes}
        />
      ) : (
        sinModelo
      )}
    </>
  );
  const pasos = (
    <nav className={m.asisPasos} aria-label="Pasos del asistente">
      {NOMBRES_PASO.map((nombre, i) => {
        const n = (i + 1) as 1 | 2 | 3;
        return (
          <span key={n} style={{ display: "contents" }}>
            {i > 0 && <span className={m.asisLinea} data-hecho={paso > i ? "si" : "no"} aria-hidden />}
            <button type="button" className={m.asisPaso} data-estado={paso === n ? "activo" : paso > n ? "hecho" : "pendiente"} aria-current={paso === n ? "step" : undefined} onClick={() => setPaso(n)}>
              <span className={m.asisBola}>{paso > n ? "✓" : n}</span>
              {n}. {nombre}
            </button>
          </span>
        );
      })}
    </nav>
  );
  const pie = (
    <div className={m.asisPie}>
      <span>
        Paso {paso} de 3 · nada se guarda hasta pulsar «Guardar» en la programación
      </span>
      <button type="button" style={botonSec} onClick={onClose}>
        Cerrar
      </button>
      <button type="button" style={{ ...botonSec, ...(paso === 1 ? apagado : {}) }} disabled={paso === 1} onClick={() => setPaso((p) => (p > 1 ? ((p - 1) as 1 | 2) : p))}>
        ← Atrás
      </button>
      {paso < 3 ? (
        <button type="button" style={{ ...acceptButton, padding: "6px 14px", fontSize: 14 }} onClick={() => setPaso((p) => (p < 3 ? ((p + 1) as 2 | 3) : p))}>
          Siguiente: {NOMBRES_PASO[paso as 1 | 2]} →
        </button>
      ) : (
        <button
          type="button"
          style={{ ...acceptButton, padding: "6px 14px", fontSize: 14, ...(ocupado ? apagado : {}) }}
          disabled={ocupado}
          onClick={() => void aplicarAlGantt()}
          title={borrador ? "Aplica la propuesta del paso 1 que está pendiente y cierra; los cambios quedan sin guardar en la programación" : "Cierra el asistente; lo aplicado queda sin guardar en la programación hasta pulsar «Guardar»"}
        >
          ✓ Aplicar al Gantt
        </button>
      )}
    </div>
  );

  return (
    <Modal title="✦ Asistente IA: Paquetes EDT y Secuencia" onClose={onClose} width={1240} height="92vh" toolbar={pasos} footer={pie}>
      {conVisor ? (
        <VisorBim api={api} projectId={projectId} partidaIds={partidasAlcance} nombrePartida={(id) => nombresPresupuesto.get(id) ?? nombresPartida.get(id) ?? id} onLeido={setModeloLeido} leidoExterno={modeloLeido} seleccionExterna={seleccionBim} onSeleccion={setEnVisor} simulacion4d={paso === 3 ? sim.simulacion : null} derecha={derecha}
          verTabla={paso === 2}
          violeta={paso === 2 ? violeta : null}
        />
      ) : (
        <div className={m.asisCuerpo}>
          <div className={m.asisIzq}>
            <p className={m.asisAviso}>El visor 3D no está disponible aquí: ábralo desde Trimble Connect para trabajar con los modelos BIM.</p>
          </div>
          <div className={m.asisDer}>{derecha}</div>
        </div>
      )}
    </Modal>
  );
}

function alternar(s: Set<string>, id: string, si: boolean): Set<string> {
  const x = new Set(s);
  if (si) x.add(id);
  else x.delete(id);
  return x;
}

// ---------------------------------------------------------------- small pieces

function Titulo({ children }: { children: ReactNode }) {
  return <div style={{ fontWeight: 700, fontSize: 15 }}>{children}</div>;
}

function Campo({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ display: "block", fontSize: 12.5, color: "var(--tc-gray-500)", marginBottom: 4 }}>{etiqueta}</span>
      {children}
    </label>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset style={{ border: `1px solid ${C.border}`, borderRadius: 4, padding: "8px 12px 12px", margin: 0, background: "#fff" }}>
      <legend style={{ fontSize: 13.5, fontWeight: 600, padding: "0 6px" }}>{titulo}</legend>
      {children}
    </fieldset>
  );
}

const th: CSSProperties = { padding: "4px 6px", fontWeight: 600, borderBottom: `1px solid ${C.border}`, borderRight: `1px solid ${C.grid}`, textAlign: "center", background: "#f3f4f6", fontSize: 12.5 };
const td: CSSProperties = { padding: "3px 6px", borderBottom: `1px solid ${C.grid}`, borderRight: `1px solid ${C.grid}` };
const tdNum: CSSProperties = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const celda: CSSProperties = { width: "100%", padding: "2px 6px", fontSize: 13, textAlign: "right" };
const chip: CSSProperties = { display: "inline-block", borderRadius: 10, padding: "0 7px", fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" };
const botonSec: CSSProperties = { border: `1px solid ${C.border}`, background: "#fff", borderRadius: 4, padding: "5px 10px", cursor: "pointer", fontFamily: "inherit", fontSize: 13 };
const mini: CSSProperties = { border: `1px solid ${C.border}`, background: "#fff", borderRadius: 3, padding: "1px 7px", cursor: "pointer", fontFamily: "inherit", fontSize: 12 };
const quitar: CSSProperties = { border: "none", background: "transparent", color: "#b3261e", cursor: "pointer", fontSize: 13, fontFamily: "inherit" };
const plegar: CSSProperties = { border: "none", background: "transparent", cursor: "pointer", fontSize: 10, width: 14, padding: 0, color: "var(--tc-gray-500)" };
const opcion: CSSProperties = { display: "block", width: "100%", textAlign: "left", border: "none", borderBottom: `1px solid ${C.grid}`, background: "#fff", padding: "4px 6px", cursor: "pointer", fontFamily: "inherit", fontSize: 13 };
const linkBtn: CSSProperties = { border: "none", background: "transparent", color: "var(--tc-blue-700)", textDecoration: "underline", cursor: "pointer", padding: "0 4px", fontFamily: "inherit", fontSize: 12.5 };
const apagado: CSSProperties = { opacity: 0.45, cursor: "not-allowed" };

/** Merges a change into a group's dictionary; an empty one is dropped. */
function diccionarioCon(actual: NodoEdt["diccionario"], cambio: Partial<NonNullable<NodoEdt["diccionario"]>>): NodoEdt["diccionario"] {
  const d = { descripcion: actual?.descripcion ?? "", criterios: actual?.criterios ?? "", ...cambio };
  return d.descripcion.trim() || d.criterios.trim() ? { descripcion: d.descripcion.trim(), criterios: d.criterios.trim() } : undefined;
}

/** A multi-line text that is committed when leaving the field (Escape restores it). */
function TextoLargo({ value, canEdit, ariaLabel, placeholder, onCommit }: { value: string; canEdit: boolean; ariaLabel: string; placeholder: string; onCommit: (v: string) => void }) {
  const [texto, setTexto] = useState(value);
  useEffect(() => setTexto(value), [value]);
  if (!canEdit) return <div style={{ whiteSpace: "pre-wrap", color: value ? undefined : "var(--tc-gray-500)" }}>{value || "(sin escribir)"}</div>;
  return (
    <textarea
      value={texto}
      rows={3}
      maxLength={2000}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(e) => setTexto(e.target.value)}
      onBlur={() => texto !== value && onCommit(texto)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setTexto(value);
      }}
      style={{ ...baseInput, width: "100%", resize: "vertical", fontFamily: "inherit" }}
    />
  );
}
