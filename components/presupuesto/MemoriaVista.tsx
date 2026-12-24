"use client";

import { Fragment, KeyboardEvent, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { CanalVisor } from "../../lib/presupuesto/canalVisor";
import { redondear } from "../../lib/presupuesto/calc";
import { fmt } from "../../lib/presupuesto/format";
import { desgloseMemoria, ID_CODIGO, ID_ELEMENTO, SIN_DATO_MEMORIA, type DesgloseMemoria } from "../../lib/presupuesto/memoria";
import {
  arbolMemoria,
  clavesDeGrupos,
  coincideBusqueda,
  comoSeMide,
  criteriosDeFabrica,
  criteriosPosibles,
  criteriosVigentes,
  filasDeMemoria,
  fuenteDelMetrado,
  porRevisar,
  rutaDe,
  sumaDePartes,
  totalDelArbol,
  valorComun,
  type ElementoNodo,
  type GrupoMemoria,
  type IgualesMemoria,
  type NodoMemoria,
} from "../../lib/presupuesto/memoriaVista";
import type { EstadoElemento } from "../../lib/presupuesto/miniVisor";
import type { ColumnaMemoria, ElementoVinculado, Medicion } from "../../lib/presupuesto/types";
import m from "./modus.module.css";
import { message } from "./ui";

type Nodo = NodoMemoria<ElementoVinculado>;

/** Above this many elements the outermost groups start folded. */
const MUCHOS = 300;
/** The model data every element should have saved: one missing means it was linked before it was read. */
const DATOS_LEIDOS = ["bim-nivel", "bim-material", ID_CODIGO, ID_ELEMENTO];
/** How many values a summary card lists before «+N más». */
const EN_TARJETA = 4;

/** A quantity with the decimals it has (0.512, not 0.51), at least two and at most four. */
function cant(n: number): string {
  const r = redondear(n, 4);
  const decimales = Math.max(2, (r.toFixed(4).replace(/0+$/, "").split(".")[1] ?? "").length);
  return fmt(r, decimales);
}

const pctTexto = (p: number) => fmt(p, Number.isInteger(p) ? 0 : 1);
const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;
const mismos = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export interface MemoriaVistaProps {
  itemId: string;
  /** The partida's number in the WBS ("1.2.3"). */
  numero: string;
  descripcion: string;
  unidad: string;
  /** Unit cost and amount of the partida (its row in the WBS). */
  cu: number;
  parcial: number;
  /** The partida's metrado in the WBS: what the memoria must end in. */
  metrado: number;
  /** Whether that metrado is the sum of the elements (else it is typed). */
  delModelo: boolean;
  /** How each element is measured (its property, counting or a formula). */
  medicion: Pick<Medicion, "campo" | "campoLabel" | "formula"> | null;
  /** The memoria's columns: the fixed model data first, then the project's own. */
  columnas: ColumnaMemoria[];
  load: (itemId: string) => Promise<ElementoVinculado[]>;
  /** Changes when the budget's element summary reloads (linking, measuring...): the list reloads too. */
  recargar?: unknown;
  /** Two-way selection with the side panel's 3D viewer. */
  canal: CanalVisor;
  /** The grouping the person chose (null: the factory one); kept while moving between partidas. */
  criterios: string[] | null;
  onCriterios: (criterios: string[] | null) => void;
  onVolver: () => void;
  /** Shows the partida in the panel's «Modelo BIM» tab, so a pick reaches its viewer. */
  onVerEnPanel: () => void;
  /** Opens the dialog of the memoria's columns (who may edit). */
  onConfigurar?: () => void;
  /** Opens Trimble Connect's full viewer with these elements. */
  onVer3D?: (elementos: ElementoVinculado[]) => void;
}

/**
 * The memoria de cantidades of a partida in place of the WBS table: its elements grouped
 * by the model data the person picks and orders (level › structural unit › IFC class ›
 * material), each group with its subtotal, equal elements in one row, and the typed part
 * of the metrado as a manual adjustment, so the total is always the partida's metrado.
 */
export default function MemoriaVista({
  itemId,
  numero,
  descripcion,
  unidad,
  cu,
  parcial,
  metrado,
  delModelo,
  medicion,
  columnas,
  load,
  recargar,
  canal,
  criterios,
  onCriterios,
  onVolver,
  onVerEnPanel,
  onConfigurar,
  onVer3D,
}: MemoriaVistaProps) {
  const und = unidad.trim();
  const [elementos, setElementos] = useState<ElementoVinculado[] | null>(null);
  const [error, setError] = useState("");
  // Bumped when the panel's viewer re-checks this partida (after linking, removing or measuring).
  const [recarga, setRecarga] = useState(0);
  useEffect(() => {
    let cancelado = false;
    load(itemId).then(
      (lista) => {
        if (cancelado) return;
        setElementos(lista);
        setError("");
      },
      (err) => !cancelado && setError(message(err))
    );
    return () => {
      cancelado = true;
    };
  }, [itemId, load, recarga, recargar]);
  const lista = useMemo(() => elementos ?? [], [elementos]);

  // Each element against the loaded model version (sent by the panel's viewer when it checks the partida).
  const [estados, setEstados] = useState<Map<string, EstadoElemento> | null>(() => canal.estados(itemId));
  useEffect(() => {
    setEstados(canal.estados(itemId));
    return canal.suscribirEstados((id) => {
      if (id !== itemId) return;
      setEstados(canal.estados(itemId));
      setRecarga((n) => n + 1);
    });
  }, [canal, itemId]);

  // Rows picked here or in the panel's viewer. A pick in the viewer opens its groups and shows its row.
  const [marcadas, setMarcadas] = useState<Set<string>>(() => {
    const a = canal.actual();
    return new Set(a && a.itemId === itemId ? a.guids : []);
  });
  const [desdeVisor, setDesdeVisor] = useState<{ guid: string; vez: number } | null>(null);
  useEffect(
    () =>
      canal.suscribir((sel) => {
        if (!sel || sel.itemId !== itemId) return setMarcadas(new Set());
        setMarcadas(new Set(sel.guids));
        if (sel.origen === "visor" && sel.guids.length) setDesdeVisor((d) => ({ guid: sel.guids[0], vez: (d?.vez ?? 0) + 1 }));
      }),
    [canal, itemId]
  );
  const elegir = (guids: string[]) => {
    if (guids.length && !canal.pedir(itemId, guids)) onVerEnPanel();
  };

  // ---- grouping
  const porId = useMemo(() => new Map(columnas.map((c) => [c.id, c])), [columnas]);
  const etiqueta = (id: string) => porId.get(id)?.label ?? id;
  const deFabrica = useMemo(() => criteriosDeFabrica(columnas), [columnas]);
  const activos = useMemo(() => criteriosVigentes(criterios, columnas), [criterios, columnas]);
  const disponibles = criteriosPosibles(columnas).filter((c) => !activos.includes(c.id));
  const [arrastrando, setArrastrando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<string | null>(null);
  const enfocar = useRef<string | null>(null);
  const barra = useRef<HTMLOListElement>(null);
  // An order equal to the factory one is kept as "factory", so it follows the columns
  // (a structural unit chosen later joins the grouping by itself).
  const elegirOrden = (lista: string[]) => onCriterios(mismos(lista, deFabrica) ? null : lista);
  const mover = (id: string, hacia: number) => {
    const sin = activos.filter((x) => x !== id);
    const k = Math.max(0, Math.min(hacia, sin.length));
    elegirOrden([...sin.slice(0, k), id, ...sin.slice(k)]);
  };
  const quitar = (id: string) => elegirOrden(activos.filter((x) => x !== id));
  const teclaCriterio = (e: KeyboardEvent<HTMLLIElement>, id: string) => {
    if (e.target !== e.currentTarget) return;
    const i = activos.indexOf(id);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      enfocar.current = id;
      mover(id, i + (e.key === "ArrowLeft" ? -1 : 1));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      quitar(id);
    }
  };
  useEffect(() => {
    const id = enfocar.current;
    if (!id) return;
    enfocar.current = null;
    barra.current?.querySelector<HTMLElement>(`[data-criterio="${CSS.escape(id)}"]`)?.focus();
  }, [activos]);

  // ---- filters
  const [soloEnlazados, setSoloEnlazados] = useState(false);
  const [soloRevisar, setSoloRevisar] = useState(false);
  const [verFormulas, setVerFormulas] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const buscar = useDeferredValue(busqueda);
  const revisar = useMemo(() => lista.filter((e) => porRevisar(e, estados?.get(e.ifcGuid))).length, [lista, estados]);
  const filtrados = useMemo(
    () => lista.filter((e) => coincideBusqueda(e, buscar) && (!soloRevisar || porRevisar(e, estados?.get(e.ifcGuid)))),
    [lista, buscar, soloRevisar, estados]
  );
  const hayFiltro = soloEnlazados || soloRevisar || !!buscar.trim();
  const arbol = useMemo(() => arbolMemoria(filtrados, activos), [filtrados, activos]);

  // ---- folding: kept per partida and grouping; a large partida starts with its outer groups folded
  const claveVista = `${itemId}|${activos.join(">")}`;
  const [pliegue, setPliegue] = useState<{ clave: string; plegados: Set<string>; abiertos: Set<string> } | null>(null);
  const muchos = lista.length > MUCHOS;
  const pliegueVigente = useMemo(() => {
    if (pliegue && pliegue.clave === claveVista) return pliegue;
    const plegados = new Set(muchos ? arbol.filter((n) => n.tipo === "grupo").map((n) => n.clave) : []);
    return { clave: claveVista, plegados, abiertos: new Set<string>() };
  }, [pliegue, claveVista, muchos, arbol]);
  const cambiarPliegue = (fn: (p: { plegados: Set<string>; abiertos: Set<string> }) => void) => {
    const p = { clave: claveVista, plegados: new Set(pliegueVigente.plegados), abiertos: new Set(pliegueVigente.abiertos) };
    fn(p);
    setPliegue(p);
  };
  const alternar = (n: GrupoMemoria<ElementoVinculado> | IgualesMemoria<ElementoVinculado>) =>
    cambiarPliegue((p) => {
      const set = n.tipo === "grupo" ? p.plegados : p.abiertos;
      if (set.has(n.clave)) set.delete(n.clave);
      else set.add(n.clave);
    });
  const filas = useMemo(() => filasDeMemoria(arbol, pliegueVigente.plegados, pliegueVigente.abiertos), [arbol, pliegueVigente]);

  // A pick in the viewer: open what holds the element, then bring its row into view.
  const cuerpo = useRef<HTMLDivElement>(null);
  const porMostrar = useRef<string | null>(null);
  useEffect(() => {
    if (!desdeVisor) return;
    const ruta = rutaDe(arbol, desdeVisor.guid);
    if (ruta.length) {
      cambiarPliegue((p) => {
        for (const k of ruta) {
          p.plegados.delete(k);
          p.abiertos.add(k);
        }
      });
    }
    porMostrar.current = desdeVisor.guid;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desdeVisor]);
  useEffect(() => {
    const guid = porMostrar.current;
    if (!guid) return;
    const fila = cuerpo.current?.querySelector<HTMLElement>(`tr[data-guid="${CSS.escape(guid)}"]`);
    if (!fila) return;
    porMostrar.current = null;
    fila.scrollIntoView({ block: "nearest" });
  });

  // ---- totals and summary (always over every element, whatever the filters)
  const columnaNivel = porId.get("bim-nivel") ?? null;
  const columnaUnidad = porId.get("bim-unidad");
  const conUnidad = !!columnaUnidad?.clave.trim();
  const dNivel = useMemo(() => desgloseMemoria(lista, columnaNivel, { valor: metrado, delModelo }), [lista, columnaNivel, metrado, delModelo]);
  const dUnidad = useMemo(
    () => (conUnidad && columnaUnidad ? desgloseMemoria(lista, columnaUnidad, { valor: metrado, delModelo }) : null),
    [lista, columnaUnidad, conUnidad, metrado, delModelo]
  );
  const fuente = fuenteDelMetrado({ suma: dNivel.suma, ajuste: dNivel.ajuste, total: metrado });
  const ajuste = dNivel.ajuste;
  const cuadra = !delModelo || Math.abs((dNivel.suma ?? 0) - metrado) <= 0.005;
  const alertas = estados ? lista.filter((e) => ["falta", "modificado"].includes(estados.get(e.ifcGuid)?.estado ?? "")).length : 0;
  const sinLeer = lista.filter((e) => !e.memoria || DATOS_LEIDOS.some((id) => e.memoria![id] === undefined)).length;
  const conciliada = lista.length > 0 && cuadra && dNivel.sinMedir === 0 && alertas === 0 && fuente.pctModelo === 100;
  const totalFiltrado = totalDelArbol(arbol);
  const mide = comoSeMide(medicion);

  // ---- columns: the fixed data that don't group, then the project's own
  const datoCols = columnas.filter(
    (c) => c.id !== ID_CODIGO && c.id !== ID_ELEMENTO && c.id !== "bim-clase" && !activos.includes(c.id) && !(c.id === "bim-unidad" && !c.clave.trim())
  );
  const nCols = 2 + datoCols.length + 1 + (verFormulas ? 1 : 0) + 4;
  // The same widths as the <colgroup>, so the first column (code and element) keeps its room.
  const anchoDato = (c: ColumnaMemoria) => (c.fuente === "ifcguid" ? 200 : 120);
  const anchoMinimo = 320 + 110 + datoCols.reduce((s, c) => s + anchoDato(c), 0) + 76 + (verFormulas ? 170 : 0) + 112 + 112 + 150 + 46;

  const [tip, setTip] = useState<{ texto: string; x: number; y: number } | null>(null);
  const mostrarTip = (texto: string, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setTip({ texto, x: r.left + r.width / 2, y: r.bottom + 6 });
  };

  const dato = (e: ElementoVinculado, id: string) => (porId.get(id)?.fuente === "ifcguid" ? e.ifcGuid : (e.memoria?.[id] ?? "").trim());
  const avisosEn = (guids: string[]) => (estados ? guids.filter((g) => ["falta", "modificado"].includes(estados.get(g)?.estado ?? "")).length : 0);

  const estadoElemento = (guid: string) => {
    const x = estados?.get(guid);
    if (!x) {
      return (
        <span className={m.mvEnlazado} title="Vinculado al modelo por su IFCGUID. Se compara con la versión cargada al mostrar la partida en «Modelo BIM» del panel.">
          Enlazado 3D
        </span>
      );
    }
    if (x.estado === "ok") return <span className={m.mvOk}>✓ Enlazado 3D</span>;
    const texto = x.motivos.join(" ") || (x.estado === "falta" ? "No está en la versión cargada del modelo." : "Cambió en el modelo.");
    return (
      <span
        className={m.mvAlerta}
        tabIndex={0}
        role="img"
        aria-label={`Aviso: ${texto}`}
        onMouseEnter={(ev) => mostrarTip(texto, ev.currentTarget)}
        onMouseLeave={() => setTip(null)}
        onFocus={(ev) => mostrarTip(texto, ev.currentTarget)}
        onBlur={() => setTip(null)}
      >
        ⚠ {x.estado === "falta" ? "No está en el modelo" : "Modificado"}
      </span>
    );
  };
  const estadoVarios = (guids: string[]) => {
    const n = avisosEn(guids);
    if (n) return <span className={m.mvAlertaSuave}>⚠ {plural(n, "con aviso", "con aviso")}</span>;
    if (estados && guids.every((g) => estados.get(g)?.estado === "ok")) return <span className={m.mvOk}>✓ Enlazado 3D</span>;
    return <span className={m.mvEnlazado}>Enlazado 3D</span>;
  };
  const botonVer = (guids: string[], que: string) => (
    <button
      type="button"
      className={m.mvVer}
      onClick={(ev) => {
        ev.stopPropagation();
        elegir(guids);
      }}
      title={`Seleccionar ${que} en el visor 3D del panel`}
      aria-label={`Ver ${que} en el visor 3D`}
    >
      👁
    </button>
  );
  const sangria = (nivel: number) => ({ paddingLeft: 8 + nivel * 18 });

  function filaGrupo(n: GrupoMemoria<ElementoVinculado>, abierto: boolean) {
    // A group holding a single group shares its row: «Nivel / Piso: PISO 1 › Clase IFC: IfcColumn».
    const nombre = n.partes.map((p) => p.valor || `sin dato de ${etiqueta(p.columna)}`).join(" · ");
    const partes = sumaDePartes(n.hijos.map((h) => h.cantidad));
    return (
      <tr key={n.clave} className={n.nivel === 0 ? m.mvGrupo0 : m.mvGrupo} onClick={() => alternar(n)}>
        <td className={m.mvTdNombre} colSpan={2 + datoCols.length} style={sangria(n.nivel)} title={`${n.partes.map((p) => `${etiqueta(p.columna)}: ${p.valor || SIN_DATO_MEMORIA}`).join(" › ")} · ${plural(n.elementos, "elemento", "elementos")}`}>
          <button
            type="button"
            className={m.mvPliegue}
            aria-expanded={abierto}
            aria-label={`${abierto ? "Plegar" : "Desplegar"} ${nombre}`}
            onClick={(ev) => {
              ev.stopPropagation();
              alternar(n);
            }}
          >
            {abierto ? "▾" : "▸"}
          </button>
          {n.partes.map((p, i) => (
            <Fragment key={p.columna}>
              {i > 0 && <span className={m.mvGrupoSep}> › </span>}
              <span className={m.mvGrupoDato}>{etiqueta(p.columna)}:</span>{" "}
              <strong className={p.valor ? undefined : m.mvSinDato}>{p.valor || SIN_DATO_MEMORIA}</strong>
            </Fragment>
          ))}
          <span className={m.mvGrupoCuenta}> · {plural(n.elementos, "elemento", "elementos")}</span>
        </td>
        <td className={m.mvTdNum}>{n.elementos.toLocaleString("en-US")} und</td>
        {verFormulas && (
          <td className={m.mvTdFormula} title={partes ? `Subtotal = ${partes}` : undefined}>
            {partes}
          </td>
        )}
        <td className={m.mvTdNum} />
        <td className={m.mvTdSubtotal}>{n.cantidad === null ? "—" : cant(n.cantidad)}</td>
        <td className={m.mvTd}>{estadoVarios(n.guids)}</td>
        <td className={m.mvTdAcc}>{botonVer(n.guids, `los ${plural(n.elementos, "elemento", "elementos")} de ${nombre}`)}</td>
      </tr>
    );
  }

  function filaIguales(n: IgualesMemoria<ElementoVinculado>, abierto: boolean) {
    const hijos = n.hijos.map((h) => h.e);
    const todas = n.guids.every((g) => marcadas.has(g));
    return (
      <tr key={n.clave} className={todas ? m.mvFilaMarcada : m.mvFilaIguales} onClick={() => alternar(n)} title="Clic para ver uno por uno">
        <td className={m.mvTdNombre} style={sangria(n.nivel)} title={`${[n.codigos, n.etiqueta].filter(Boolean).join(" ")} (${n.elementos} und)\nClic para ver uno por uno`}>
          <button
            type="button"
            className={m.mvPliegue}
            aria-expanded={abierto}
            aria-label={`${abierto ? "Plegar" : "Ver uno por uno"} ${n.etiqueta}`}
            onClick={(ev) => {
              ev.stopPropagation();
              alternar(n);
            }}
          >
            {abierto ? "▾" : "▸"}
          </button>
          {n.codigos && <strong className={m.mvCodigo}>{n.codigos}</strong>} {n.etiqueta}{" "}
          <span className={m.mvGrupoCuenta}>({n.elementos.toLocaleString("en-US")} und)</span>
        </td>
        <td className={m.mvTdTexto}>{valorComun(hijos, "bim-clase") ?? "Varias"}{valorComun(hijos, "bim-clase") === "" && <span className={m.mvVacio}>—</span>}</td>
        {datoCols.map((c) => {
          const v = c.fuente === "ifcguid" ? null : valorComun(hijos, c.id);
          return (
            <td key={c.id} className={m.mvTdTexto} title={v || undefined}>
              {v === null ? <span className={m.mvVacio}>Varios</span> : v || <span className={m.mvVacio}>—</span>}
            </td>
          );
        })}
        <td className={m.mvTdNum}>{n.elementos.toLocaleString("en-US")} und</td>
        {verFormulas && (
          <td className={m.mvTdFormula} title={mide.largo}>
            {mide.corto}
          </td>
        )}
        <td className={m.mvTdNum}>{n.unitaria === null ? "—" : `${cant(n.unitaria)} × ${n.elementos.toLocaleString("en-US")}`}</td>
        <td className={m.mvTdSubtotal}>{n.cantidad === null ? "—" : cant(n.cantidad)}</td>
        <td className={m.mvTd}>{estadoVarios(n.guids)}</td>
        <td className={m.mvTdAcc}>{botonVer(n.guids, `los ${plural(n.elementos, "elemento", "elementos")} ${n.etiqueta}`)}</td>
      </tr>
    );
  }

  function filaElemento(n: ElementoNodo<ElementoVinculado>) {
    const e = n.e;
    const codigo = dato(e, ID_CODIGO);
    const nombre = dato(e, ID_ELEMENTO);
    const marcada = marcadas.has(e.ifcGuid);
    return (
      <tr
        key={n.clave}
        data-guid={e.ifcGuid}
        className={marcada ? m.mvFilaMarcada : m.mvFila}
        aria-selected={marcada}
        tabIndex={0}
        title="Clic para seleccionarlo en el visor 3D del panel"
        onClick={(ev) => !(ev.target as HTMLElement).closest("button") && elegir([e.ifcGuid])}
        onKeyDown={(ev) => {
          if ((ev.key === "Enter" || ev.key === " ") && ev.target === ev.currentTarget) {
            ev.preventDefault();
            elegir([e.ifcGuid]);
          }
        }}
      >
        <td className={m.mvTdNombre} style={sangria(n.nivel)} title={[[codigo, nombre].filter(Boolean).join(" "), `IFCGUID ${e.ifcGuid}`].filter(Boolean).join("\n")}>
          <span className={m.mvHoja} aria-hidden />
          {codigo || nombre ? (
            <>
              {codigo && <strong className={m.mvCodigo}>{codigo}</strong>} {nombre}
            </>
          ) : (
            <span className={m.mvGuid}>{e.ifcGuid}</span>
          )}
        </td>
        <td className={m.mvTdTexto}>{dato(e, "bim-clase") || <span className={m.mvVacio}>—</span>}</td>
        {datoCols.map((c) => {
          const v = dato(e, c.id);
          return (
            <td key={c.id} className={c.fuente === "ifcguid" ? m.mvTdGuid : m.mvTdTexto} title={v || undefined}>
              {v || <span className={m.mvVacio}>—</span>}
            </td>
          );
        })}
        <td className={m.mvTdNum}>1 und</td>
        {verFormulas && (
          <td className={m.mvTdFormula} title={mide.largo}>
            {mide.corto}
          </td>
        )}
        <td className={m.mvTdNum}>{e.cantidad === null ? <span className={m.mvSinCantidad}>sin cantidad</span> : cant(e.cantidad)}</td>
        <td className={m.mvTdSubtotal}>{e.cantidad === null ? "—" : cant(e.cantidad)}</td>
        <td className={m.mvTd}>{estadoElemento(e.ifcGuid)}</td>
        <td className={m.mvTdAcc}>{botonVer([e.ifcGuid], `el elemento ${codigo || nombre || e.ifcGuid}`)}</td>
      </tr>
    );
  }

  const fila = (n: Nodo, abierto: boolean) => (n.tipo === "grupo" ? filaGrupo(n, abierto) : n.tipo === "iguales" ? filaIguales(n, abierto) : filaElemento(n));

  // ---- summary cards
  const tarjetaGrupos = (d: DesgloseMemoria | null, vacio: string) => {
    if (!d) return <span className={m.mvKpiSub}>{vacio}</span>;
    if (!lista.length) return <span className={m.mvKpiSub}>Sin elementos vinculados.</span>;
    const vistos = d.grupos.slice(0, EN_TARJETA);
    return (
      <>
        <ul className={m.mvKpiLista}>
          {vistos.map((g) => (
            <li key={g.valor}>
              <span className={g.valor === SIN_DATO_MEMORIA ? m.mvSinDato : undefined}>{g.valor}</span>
              <b>
                {g.cantidad === null ? "—" : fmt(g.cantidad)} {und}
              </b>
              <small>({g.elementos.toLocaleString("en-US")})</small>
            </li>
          ))}
        </ul>
        {d.grupos.length > EN_TARJETA && <span className={m.mvKpiSub}>+{d.grupos.length - EN_TARJETA} más</span>}
      </>
    );
  };

  const avisos: string[] = [];
  if (!cuadra) {
    avisos.push(
      `La suma de los elementos (${fmt(dNivel.suma ?? 0)} ${und}) no da el metrado de la partida (${fmt(metrado)} ${und}): la lista cambió hace poco. Vuelva a abrir la memoria; si sigue igual, revise los elementos con «Por revisar».`
    );
  }
  if (dNivel.sinMedir) avisos.push(`${plural(dNivel.sinMedir, "elemento no tiene", "elementos no tienen")} cantidad: no suman al metrado. Están en «Por revisar».`);
  if (alertas) avisos.push(`${plural(alertas, "elemento tiene", "elementos tienen")} aviso frente a la versión del modelo cargada en el panel (no está o cambió).`);
  if (sinLeer) {
    avisos.push(
      `${plural(sinLeer, "elemento todavía no tiene", "elementos todavía no tienen")} guardados los datos del modelo (nivel, material, código y tipo): por eso salen sin grupo o con «Sin dato». Guárdelos con «⇣ Guardar los datos del modelo» en el panel, o para todas las partidas con ⚙ Configuración → «Actualizar la memoria de todas las partidas».`
    );
  }

  const marcadosLista = lista.filter((e) => marcadas.has(e.ifcGuid));

  return (
    <div className={m.mv} role="region" aria-label={`Memoria de cantidades de ${descripcion}`}>
      <div className={m.mvCab}>
        <button type="button" className={m.mvVolver} onClick={onVolver}>
          ‹ Volver a Presupuesto
        </button>
        <div className={m.mvTituloFila}>
          <h2 className={m.mvTitulo}>
            Memoria de cantidades: {descripcion} <span className={m.mvItem}>(ítem {numero})</span>
          </h2>
          {elementos && (
            <span
              className={conciliada ? m.mvInsigniaOk : m.mvInsignia}
              title={conciliada ? "Todo el metrado sale de elementos del modelo, cada uno con su cantidad." : "Parte del metrado no sale del modelo, o hay elementos por revisar."}
            >
              {fmt(metrado)} {und} · {plural(lista.length, "elemento vinculado", "elementos vinculados")}
              {fuente.pctModelo !== null && ` · ${pctTexto(fuente.pctModelo)} % del modelo BIM`}
            </span>
          )}
          <span className={m.mvAcciones}>
            {onVer3D && lista.length > 0 && (
              <button
                type="button"
                className={m.btn}
                onClick={() => onVer3D(marcadosLista.length ? marcadosLista : lista)}
                title={
                  marcadosLista.length
                    ? `Abre el visor completo de Trimble Connect con los ${plural(marcadosLista.length, "elemento marcado", "elementos marcados")}`
                    : "Abre el visor completo de Trimble Connect con los elementos de la partida seleccionados"
                }
              >
                Abrir en el visor de Trimble
              </button>
            )}
            {onConfigurar && (
              <button type="button" className={m.btn} onClick={onConfigurar} title="Qué datos se leen del modelo para cada elemento y qué columnas propias se ven">
                ⚙ Configurar columnas
              </button>
            )}
          </span>
        </div>
      </div>

      <div className={m.mvKpis}>
        <div className={m.mvKpi}>
          <span className={m.mvKpiTitulo}>Metrado total consolidado</span>
          <strong className={m.mvKpiValor}>
            {fmt(metrado)} <small>{und}</small>
          </strong>
          <span className={m.mvKpiSub}>
            {plural(lista.length, "elemento vinculado", "elementos vinculados")}
            {fuente.pctModelo !== null && ` · ${pctTexto(fuente.pctModelo)} % del modelo`}
          </span>
          <span className={m.mvKpiSub}>
            Valor COP {fmt(parcial)} · PU {fmt(cu)}
          </span>
        </div>
        <div className={m.mvKpi}>
          <span className={m.mvKpiTitulo}>Por nivel / piso</span>
          {tarjetaGrupos(columnaNivel ? dNivel : null, "Sin nivel en la memoria.")}
        </div>
        <div className={m.mvKpi}>
          <span className={m.mvKpiTitulo}>Por unidad estructural</span>
          {tarjetaGrupos(dUnidad, onConfigurar ? "Sin elegir: elija la propiedad de la torre, el bloque o la etapa en ⚙ Configurar columnas." : "Sin elegir: quien edita el presupuesto la elige en ⚙ Configurar columnas.")}
        </div>
        <div className={m.mvKpi}>
          <span className={m.mvKpiTitulo}>Fuente del metrado</span>
          <ul className={m.mvKpiLista}>
            <li>
              <span>Modelo 3D</span>
              <b>
                {fmt(fuente.modelo)} {und}
              </b>
              <small>{fuente.pctModelo === null ? "" : `(${pctTexto(fuente.pctModelo)} %)`}</small>
            </li>
            <li>
              <span>Manual</span>
              <b>
                {fmt(fuente.manual)} {und}
              </b>
              <small>{fuente.pctModelo === null ? "" : `(${pctTexto(redondear(100 - fuente.pctModelo, 1))} %)`}</small>
            </li>
          </ul>
          <span className={m.mvKpiSub}>{delModelo ? `Se mide con: ${mide.corto}` : "Metrado escrito a mano en la partida"}</span>
        </div>
      </div>

      <div className={m.mvAgrupar}>
        <span className={m.mvAgruparTitulo}>Agrupado por datos del modelo:</span>
        {activos.length === 0 && <span className={m.mvSinCriterio}>sin agrupar (todos los elementos en una lista)</span>}
        <ol ref={barra} className={m.mvCriterios} aria-label="Orden de la agrupación">
          {activos.map((id, i) => (
            <li
              key={id}
              data-criterio={id}
              tabIndex={0}
              draggable
              className={`${m.mvCriterio}${arrastrando === id ? ` ${m.mvCriterioArrastrado}` : ""}${sobre === id && arrastrando && arrastrando !== id ? ` ${m.mvCriterioSobre}` : ""}`}
              aria-label={`${etiqueta(id)}, ${i + 1} de ${activos.length}. Flechas izquierda y derecha para moverlo; Suprimir para quitarlo.`}
              title="Arrástrelo para cambiar el orden (o use las flechas ← →)"
              onKeyDown={(e) => teclaCriterio(e, id)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", id);
                setArrastrando(id);
              }}
              onDragOver={(e) => {
                if (!arrastrando) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (sobre !== id) setSobre(id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (arrastrando && arrastrando !== id) mover(arrastrando, i);
                setArrastrando(null);
                setSobre(null);
              }}
              onDragEnd={() => {
                setArrastrando(null);
                setSobre(null);
              }}
            >
              <span aria-hidden className={m.mvAgarre}>
                ⠿
              </span>
              {etiqueta(id)}
              <button type="button" className={m.mvQuitar} onClick={() => quitar(id)} aria-label={`Quitar ${etiqueta(id)} de la agrupación`} title="Quitar de la agrupación">
                ✕
              </button>
            </li>
          ))}
        </ol>
        {disponibles.length > 0 && (
          <select
            className={m.mvAgregar}
            value=""
            onChange={(e) => e.target.value && elegirOrden([...activos, e.target.value])}
            aria-label="Agregar un dato a la agrupación"
          >
            <option value="">+ Agrupar por…</option>
            {disponibles.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        {!mismos(activos, deFabrica) && (
          <button type="button" className={m.enlace} onClick={() => onCriterios(null)} title="Nivel › unidad estructural › clase IFC › material">
            Restablecer
          </button>
        )}
      </div>

      <div className={m.mvFiltros}>
        <button
          type="button"
          className={soloEnlazados ? m.mvFiltroActivo : m.mvFiltro}
          aria-pressed={soloEnlazados}
          onClick={() => setSoloEnlazados(!soloEnlazados)}
          title="Muestra solo los elementos del modelo, sin el ajuste escrito a mano"
        >
          <span aria-hidden className={m.mvPunto} /> Solo enlazados 3D
        </button>
        <button
          type="button"
          className={soloRevisar ? m.mvFiltroActivo : m.mvFiltro}
          aria-pressed={soloRevisar}
          onClick={() => setSoloRevisar(!soloRevisar)}
          title="Elementos sin cantidad, o que no están o cambiaron en la versión del modelo cargada en el panel"
        >
          <span aria-hidden className={m.mvPuntoAmbar} /> Por revisar{revisar ? ` (${revisar.toLocaleString("en-US")})` : ""}
        </button>
        <button
          type="button"
          className={verFormulas ? m.mvFiltroActivo : m.mvFiltro}
          aria-pressed={verFormulas}
          onClick={() => setVerFormulas(!verFormulas)}
          title="Muestra con qué se mide cada elemento y cómo se suma cada subtotal"
        >
          ƒ Ver fórmulas de cálculo
        </button>
        <span className={m.mvEspacio} />
        {arbol.some((n) => n.tipo === "grupo") && (
          <span className={m.mvPliegues}>
            <button type="button" className={m.enlace} onClick={() => cambiarPliegue((p) => ((p.plegados = new Set(clavesDeGrupos(arbol))), (p.abiertos = new Set())))}>
              Plegar todo
            </button>
            <button type="button" className={m.enlace} onClick={() => cambiarPliegue((p) => (p.plegados = new Set()))}>
              Desplegar todo
            </button>
          </span>
        )}
        <input
          type="search"
          className={m.mvBuscar}
          placeholder="Buscar por IFCGUID, código, material..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          aria-label="Buscar elementos por IFCGUID, código, tipo o material"
        />
      </div>

      <div ref={cuerpo} className={m.mvCuerpo} onScroll={() => setTip(null)}>
        <table className={m.mvTabla} style={{ minWidth: anchoMinimo }}>
          <colgroup>
            <col />
            <col style={{ width: 110 }} />
            {datoCols.map((c) => (
              <col key={c.id} style={{ width: anchoDato(c) }} />
            ))}
            <col style={{ width: 76 }} />
            {verFormulas && <col style={{ width: 170 }} />}
            <col style={{ width: 112 }} />
            <col style={{ width: 112 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 46 }} />
          </colgroup>
          <thead>
            <tr>
              <th className={m.mvTh}>Código / Elemento</th>
              <th className={m.mvTh}>Clase IFC</th>
              {datoCols.map((c) => (
                <th key={c.id} className={m.mvTh} title={c.fuente === "propiedad" ? "Atributo de Propiedades" : c.fuente === "ifcguid" ? "IFCGUID del elemento" : "Dato del modelo"}>
                  {c.label}
                </th>
              ))}
              <th className={m.mvThNum}>Cant.</th>
              {verFormulas && <th className={m.mvTh}>Fórmula de cálculo</th>}
              <th className={m.mvThNum}>Parcial{und ? ` (${und})` : ""}</th>
              <th className={m.mvThNum}>Subtotal{und ? ` (${und})` : ""}</th>
              <th className={m.mvTh}>Estado 3D</th>
              <th className={m.mvTh}>
                <span className={m.mvOculto}>Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ nodo, abierto }) => fila(nodo, abierto))}
            {ajuste !== null && !hayFiltro && (
              <tr className={m.mvAjuste}>
                <td className={m.mvTdNombre} colSpan={2 + datoCols.length} style={sangria(0)}>
                  <span aria-hidden className={m.mvLapiz}>
                    ✎
                  </span>{" "}
                  <strong>Ajuste manual</strong> · metrado escrito a mano en la partida, frente a lo que suman sus elementos
                </td>
                <td className={m.mvTdNum}>—</td>
                {verFormulas && (
                  <td className={m.mvTdFormula} title="El metrado de la partida menos lo que suman sus elementos">
                    {fmt(metrado)} − {fmt(dNivel.suma ?? 0)}
                  </td>
                )}
                <td className={m.mvTdNum}>{cant(ajuste)}</td>
                <td className={m.mvTdSubtotal}>{cant(ajuste)}</td>
                <td className={m.mvTd}>
                  <span className={m.mvManual}>Manual</span>
                </td>
                <td className={m.mvTdAcc} />
              </tr>
            )}
            {elementos === null && !error && (
              <tr>
                <td colSpan={nCols} className={m.mvMensaje}>
                  Cargando los elementos…
                </td>
              </tr>
            )}
            {error && (
              <tr>
                <td colSpan={nCols} className={m.mvError}>
                  No se pudieron leer los elementos: {error}
                </td>
              </tr>
            )}
            {elementos && lista.length === 0 && (
              <tr>
                <td colSpan={nCols} className={m.mvMensaje}>
                  Esta partida no tiene elementos del modelo vinculados. Vincúlelos en el panel, pestaña «Modelo BIM».
                </td>
              </tr>
            )}
            {elementos && lista.length > 0 && filtrados.length === 0 && (
              <tr>
                <td colSpan={nCols} className={m.mvMensaje}>
                  Ningún elemento cumple el filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {avisos.length > 0 && (
        <ul className={m.mvAvisos} role="status">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      <div className={m.mvPie}>
        {hayFiltro ? (
          <span>
            Mostrando{" "}
            <b>
              {fmt(totalFiltrado ?? 0)} {und}
            </b>{" "}
            en {filtrados.length.toLocaleString("en-US")} de {plural(lista.length, "elemento", "elementos")} · Total de la partida{" "}
            <b>
              {fmt(metrado)} {und}
            </b>
          </span>
        ) : (
          <span>
            <b>
              TOTAL CONSOLIDADO: {fmt(metrado)} {und}
            </b>{" "}
            ({plural(lista.length, "elemento", "elementos")}, {ajuste !== null ? "1 manual" : "0 manuales"})
          </span>
        )}
        <span className={m.mvEspacio} />
        <span>
          Valor <b>COP {fmt(parcial)}</b>
        </span>
      </div>
      {tip && (
        <div role="tooltip" className={m.mvTip} style={{ left: tip.x, top: tip.y }}>
          ⚠ {tip.texto}
        </div>
      )}
    </div>
  );
}
