"use client";

import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApuCalculado, calcularPie, calcularSubpresupuesto, factorGastos, listaInsumos, SubpresupuestoCalculado, totalGastos, type FilaPresupuesto } from "../../lib/presupuesto/calc";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { importarApu, JORNADA, nuevoId, partidaDesdeCatalogo, resolverPresupuesto, snapshotInsumo, subpresupuestoVacio } from "../../lib/presupuesto/doc";
import { contextoPresupuesto } from "../../lib/presupuesto/ia/chat";
import type { PropuestaCapitulo, PropuestaInsumo } from "../../lib/presupuesto/ia/tipos";
import { clonarBloque, conItem, conPartida, conSubpresupuesto } from "../../lib/presupuesto/edit";
import { exportarExcel, nombreSeguro } from "../../lib/presupuesto/excel";
import { fecha, fmt } from "../../lib/presupuesto/format";
import { exportarPdf } from "../../lib/presupuesto/pdf";
import { tablaGastos, tablaListaInsumos, tablaPresupuesto } from "../../lib/presupuesto/reportes";
import { bajar, bloqueDe, desangrar, insertar, quitar, sangrar, subir } from "../../lib/presupuesto/tree";
import { ElementoVinculado, Insumo, Item, ItemPartida, PartidaCatalogo } from "../../lib/presupuesto/types";
import AlCatalogoDialog from "./AlCatalogo";
import ApuDialog, { DatosPartida, partidaVacia } from "./ApuDialog";
import AsistenteIA from "./AsistenteIA";
import type { CambioApu } from "./AsistenteIAApu";
import ApuEditor from "./ApuEditor";
import BudgetGrid, { CampoEditable } from "./BudgetGrid";
import CatalogoInsumos from "./CatalogoInsumos";
import CatalogoPartidas from "./CatalogoPartidas";
import ConfigDialog from "./ConfigDialog";
import { ColumnasMemoriaDialogo } from "./ColumnasMemoria";
import MemoriaVista from "./MemoriaVista";
import GastosGenerales from "./GastosGenerales";
import ImportarDialog from "./ImportarDialog";
import ListaInsumos from "./ListaInsumos";
import PieDialog from "./PieDialog";
import RendimientosRef from "./RendimientosRef";
import { fuenteVigente } from "../../lib/presupuesto/rendimientosRef";
import Programacion, { type VentanaProgramacion } from "./Programacion";
import MenuDesplegable from "./MenuDesplegable";
import Inspector, { type PestanaInspector } from "./Inspector";
import InspeccionCantidad from "./InspeccionCantidad";
import { PestanaBim, PestanaEspecificacion, PestanaHistorial } from "./PestanasInspector";
import ConflictoGuardado from "./ConflictoGuardado";
import { revisarSubpresupuesto } from "../../lib/presupuesto/revision";
import { crearCanalVisor } from "../../lib/presupuesto/canalVisor";
import MiniVisor from "./MiniVisor";
import { partidasParaEdt } from "../../lib/presupuesto/ia/edt";
import { totalSubpresupuesto } from "../../lib/presupuesto/tablaVista";
import m from "./modus.module.css";
import { AccionesPresupuestoContext, type AccionesPresupuesto, type CapituloDestino, type PartidaCreada, type PartidaNueva } from "./AccionesPresupuesto";
import { gruposRepetidos, igualEnCapitulo, mismaPartida, unirEnDocumento, type DatosPartida as DatosIgualdad, type UnionDocumento } from "../../lib/presupuesto/unirPartidas";
import UnirPartidas, { type DatosFila } from "./UnirPartidas";
import { insertarEnCapitulo } from "../../lib/presupuesto/partidasActividad";
import { ConfirmDialog, TextoDialog } from "./SimpleDialogs";
import { message, Notice } from "./ui";
import { usePresupuesto } from "./usePresupuesto";
import { columnasConDato, columnasMemoria } from "../../lib/presupuesto/memoria";
import { metradoConsolidado, metradosConsolidados } from "../../lib/presupuesto/metradoManual";
import { useAvance } from "./useAvance";
import { useProgramacion } from "./useProgramacion";

type Dialogo =
  | { tipo: "titulo"; editar?: string }
  | { tipo: "partida"; editar?: string }
  | { tipo: "subpartida"; id: string | null; itemId: string }
  | { tipo: "eliminar"; itemId: string }
  | { tipo: "sp-nuevo" }
  | { tipo: "sp-renombrar" }
  | { tipo: "sp-eliminar" }
  | { tipo: "insumos" }
  | { tipo: "partidas" }
  | { tipo: "lista" }
  | { tipo: "gastos" }
  | { tipo: "pie" }
  | { tipo: "config" }
  | { tipo: "columnas" }
  | { tipo: "importar" }
  | { tipo: "ia" }
  | { tipo: "motivo" }
  | { tipo: "encima" }
  | { tipo: "al-catalogo" }
  | { tipo: "rendimientos" }
  | { tipo: "descartar" }
  | { tipo: "unir" };

/** The budget in the project's menu: subpresupuestos, titles and partidas with their APU, and the tools around them. */
export default function PresupuestoApp({
  api,
  projectId,
  projectName,
  abrirVisor,
}: {
  api: PresupuestoApi;
  projectId: string;
  projectName: string;
  /** Opens Trimble Connect's 3D viewer (not available outside Trimble Connect). */
  abrirVisor?: (params: { modelId?: string; versionId?: string }) => Promise<boolean>;
}) {
  const s = usePresupuesto(api);
  const { doc, setDoc, estado, catalogo } = s;
  const canEdit = !!estado?.canEdit;
  // The budget, or its schedule (Gantt).
  const [vista, setVista] = useState<"presupuesto" | "programacion">("presupuesto");
  // A window of the schedule opened from the module tabs (calendars, earned value).
  const [ventana, setVentana] = useState<VentanaProgramacion | null>(null);
  const irAProgramacion = (v: VentanaProgramacion | null = null) => {
    setVentana(v);
    setVista("programacion");
  };
  const masKey = `presupuesto.masColumnas.${projectId}`;
  const [masColumnas, setMasColumnasState] = useState(() => {
    try {
      return localStorage.getItem(masKey) === "1";
    } catch {
      return false;
    }
  });
  const setMasColumnas = (v: boolean) => {
    setMasColumnasState(v);
    try {
      localStorage.setItem(masKey, v ? "1" : "0");
    } catch {
      // storage unavailable
    }
  };
  const programacion = useProgramacion(api, vista === "programacion", estado?.user.name ?? null);
  const avance = useAvance(api, vista === "programacion", estado?.user.name ?? null);
  const spKey = `presupuesto.sp.${projectId}`;
  const [spId, setSpIdState] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(spKey);
    } catch {
      return null;
    }
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [clipboard, setClipboard] = useState<{ items: Item[]; cut: boolean; spId: string } | null>(null);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);
  // The side panel: open or closed, its tab, and the new-partida form inside it.
  const [panelAbierto, setPanelAbierto] = useState(true);
  const [pestana, setPestana] = useState<PestanaInspector>("apu");
  const [nuevaEnPanel, setNuevaEnPanel] = useState(false);
  // The panel's 3D viewer opens the first time its tab is shown and then stays loaded while the panel is open.
  const [bimVisto, setBimVisto] = useState(false);
  /** The last partida chosen: the viewer keeps showing it while a chapter is chosen. */
  const ultimaPartida = useRef<{ id: string; nombre: string; unidad: string; manual: boolean } | null>(null);
  // The memoria de cantidades of a partida, open in place of the WBS table, and how its elements are grouped
  // (kept while moving between partidas; null: the factory grouping).
  const [memoriaAbierta, setMemoriaAbierta] = useState<string | null>(null);
  const [criteriosMemoria, setCriteriosMemoria] = useState<string[] | null>(null);
  // Two-way selection between the memoria de cantidades and the panel's viewer.
  const canalVisor = useMemo(crearCanalVisor, []);
  useEffect(() => {
    if (pestana === "bim") setBimVisto(true);
  }, [pestana]);
  const abrirPestana = (id: string, p: PestanaInspector) => {
    setSelectedId(id);
    setNuevaEnPanel(false);
    setPestana(p);
    setPanelAbierto(true);
  };
  /** Opens a partida's memoria de cantidades, with the partida in the panel's viewer for the two-way selection. */
  const abrirMemoria = (id: string) => {
    abrirPestana(id, "bim");
    setMemoriaAbierta(id);
  };
  const abrirNuevaPartida = () => {
    setNuevaEnPanel(true);
    setPanelAbierto(true);
  };
  const [aviso, setAviso] = useState("");
  const [exportando, setExportando] = useState(false);

  const sp = doc ? doc.subpresupuestos.find((x) => x.id === spId) ?? doc.subpresupuestos[0] : null;
  const setSpId = useCallback(
    (id: string) => {
      setSpIdState(id);
      setSelectedId(null);
      try {
        sessionStorage.setItem(spKey, id);
      } catch {
        // storage unavailable
      }
    },
    [spKey]
  );

  const resolver = useMemo(() => (doc ? resolverPresupuesto(doc) : null), [doc]);
  // The quantity from the model plus the manual metrado lines counts, unless the partida was set to manual.
  const metradoEfectivo = useMemo(() => metradosConsolidados(doc, s.metradoModelo), [s.metradoModelo, doc]);
  const metrado = useCallback((id: string) => metradoEfectivo.get(id) ?? null, [metradoEfectivo]);
  const crearInsumo = useMemo(
    () => (catalogo && estado ? { api, catalogo, canEdit: estado.canEditBase, onCreated: (ins: Insumo) => s.catalogoGuardado({ insumos: [ins] }) } : undefined),
    [api, catalogo, estado, s.catalogoGuardado]
  );
  /** Opens the 3D viewer for the elements; the viewer's Presupuesto panel selects them when it is opened. */
  async function verEn3D(itemId: string, elementos: ElementoVinculado[]) {
    if (!abrirVisor || elementos.length === 0) return;
    if (s.dirty) {
      setAviso("Guarda los cambios antes de abrir el visor 3D: al salir de esta pantalla se perderían.");
      return;
    }
    try {
      await api.pedirVista(itemId, elementos.map((e) => ({ ifcGuid: e.ifcGuid, modelId: e.modelId })));
      const otros = new Set(elementos.map((e) => e.modelId)).size - 1;
      setAviso(`Abriendo el visor 3D...${otros > 0 ? " Los elementos son de varios modelos: se abre el primero." : ""}`);
      const ok = await abrirVisor({ modelId: elementos[0].modelId });
      if (!ok) setAviso("No se pudo abrir el visor 3D desde aquí. Ábrelo en Trimble Connect y entra al panel Presupuesto: los elementos se seleccionan solos.");
    } catch (err) {
      setAviso(`No se pudo preparar la vista 3D: ${message(err)}`);
    }
  }

  /** From Configuración: the models can only be read in the viewer, so open it; its panel does the update by itself. */
  async function actualizarMemoriaEnVisor() {
    if (!abrirVisor) throw new Error("Esto solo funciona dentro de Trimble Connect.");
    if (s.dirty) throw new Error("Guarda los cambios antes: al abrir el visor 3D esta pantalla se cierra y se perderían.");
    const r = await api.pedirActualizacionMemoria();
    const ok = await abrirVisor({ modelId: r.modelId });
    if (!ok) throw new Error("No se pudo abrir el visor 3D. Ábrelo en Trimble Connect y entra al panel Presupuesto: la actualización empieza sola.");
  }

  /** Accepted AI drafts of the EDT dictionary go into the partidas (the person in charge stays as it was). */
  function aplicarEdtIA(cambios: { itemId: string; descripcion: string; criterios: string }[]): number {
    const porId = new Map(cambios.map((c) => [c.itemId, c]));
    let n = 0;
    setDoc((d) => ({
      ...d,
      subpresupuestos: d.subpresupuestos.map((x) => ({
        ...x,
        items: x.items.map((i) => {
          const c = porId.get(i.id);
          if (!c || i.tipo !== "partida") return i;
          n++;
          return { ...i, edt: { responsable: i.edt?.responsable ?? "", descripcion: c.descripcion, criterios: c.criterios } };
        }),
      })),
    }));
    return n;
  }

  /**
   * An accepted chapter of the AI's EDT, at the end of a subpresupuesto: its title, and its
   * partidas (repeated under "PISO n" when it goes per floor). Catalog partidas come with their
   * unit cost analysis; the others are new, without resources. Answers how many partidas it added.
   */
  function insertarCapituloIA(destino: string, cap: PropuestaCapitulo, pisos: number): number {
    const fuente = catalogo ? { insumos: catalogo.insumoMap, partidas: catalogo.partidaMap } : null;
    let n = 0;
    setDoc((d) => {
      let next = d;
      const nuevos: Item[] = [{ id: nuevoId(), tipo: "titulo", nivel: 0, descripcion: cap.titulo }];
      const grupos = cap.porPiso && pisos > 1 ? Array.from({ length: pisos }, (_, i) => `PISO ${i + 1}`) : [null];
      for (const g of grupos) {
        if (g) nuevos.push({ id: nuevoId(), tipo: "titulo", nivel: 1, descripcion: g });
        const nivel = g ? 2 : 1;
        const enGrupo: DatosIgualdad[] = [];
        for (const p of cap.partidas) {
          const delCatalogo = p.catalogoId && fuente ? fuente.partidas.get(p.catalogoId) : undefined;
          // The same partida twice in one chapter would be a repeated row: it goes once.
          const datos: DatosIgualdad = delCatalogo
            ? { origenId: delCatalogo.id, codigo: delCatalogo.codigo, descripcion: delCatalogo.descripcion, unidad: delCatalogo.unidad }
            : { codigo: "", descripcion: p.descripcion, unidad: p.unidad };
          if (enGrupo.some((x) => mismaPartida(x, datos))) continue;
          enGrupo.push(datos);
          if (delCatalogo && fuente) {
            const r = partidaDesdeCatalogo(delCatalogo, fuente, next);
            next = { ...next, insumos: r.insumos, subpartidas: r.subpartidas };
            nuevos.push({ ...r.item, nivel });
          } else {
            nuevos.push({ id: nuevoId(), tipo: "partida", nivel, codigo: "", descripcion: p.descripcion, unidad: p.unidad, omniclass: "", rendimiento: 1, jornada: JORNADA, componentes: [], metrado: 0, origenId: null });
          }
          n++;
        }
      }
      return conSubpresupuesto(next, destino, (x) => ({ ...x, items: [...x.items, ...nuevos] }));
    });
    return n;
  }

  /** What tells a requested partida apart from the rows of a chapter (null: no longer in the catalog). */
  function datosDe(p: PartidaNueva): DatosIgualdad | null {
    if ("descripcion" in p) return { codigo: "", descripcion: p.descripcion, unidad: p.unidad };
    const c = catalogo?.partidaMap.get(p.catalogoId);
    return c ? { origenId: c.id, codigo: c.codigo, descripcion: c.descripcion, unidad: c.unidad } : null;
  }

  /** The row of the chapter that is the same partida (the schedule's model analysis adds to it instead of repeating it). */
  function yaEnCapitulo(destino: CapituloDestino, p: PartidaNueva): { id: string; numero: string; descripcion: string } | null {
    const x = doc?.subpresupuestos.find((y) => y.id === destino.spId);
    const datos = datosDe(p);
    const igual = x && datos ? igualEnCapitulo(x.items, destino.tituloId, datos) : null;
    if (!igual) return null;
    const numero = calculados.get(destino.spId)?.filas.find((f) => f.item.id === igual.id)?.numero ?? "";
    return { id: igual.id, numero, descripcion: igual.descripcion };
  }

  /**
   * Partidas from the schedule (model analysis) in a chapter: one the chapter already has is reused
   * (its elements add up in that row); the new ones are created and the budget is saved at once.
   */
  async function crearPartidasEnCapitulo(destino: CapituloDestino, partidas: PartidaNueva[]): Promise<PartidaCreada[]> {
    const fuente = catalogo ? { insumos: catalogo.insumoMap, partidas: catalogo.partidaMap } : null;
    const hayQueCrear = partidas.some((p) => !yaEnCapitulo(destino, p));
    if (hayQueCrear && s.dirty) throw new Error("El presupuesto tiene cambios sin guardar. Guárdalo primero (vuelve al presupuesto y pulsa Guardar) y repite este paso.");
    const out: PartidaCreada[] = [];
    let creadas = 0;
    setDoc((d) => {
      let next = d;
      const nuevos: Item[] = [];
      out.length = 0;
      creadas = 0;
      const sp = d.subpresupuestos.find((x) => x.id === destino.spId);
      for (const p of partidas) {
        const datos = datosDe(p);
        if (!datos) throw new Error("Esa partida ya no está en el catálogo.");
        // The chapter's rows and the ones created in this same request: the same partida is never repeated.
        const igual = sp ? igualEnCapitulo(insertarEnCapitulo(sp.items, destino.tituloId, nuevos), destino.tituloId, datos) : null;
        if (igual) {
          out.push({ id: igual.id, existente: !nuevos.some((n) => n.id === igual.id) });
          continue;
        }
        const delCatalogo = "catalogoId" in p && fuente ? fuente.partidas.get(p.catalogoId) : undefined;
        let item: Item;
        if (delCatalogo && fuente) {
          const r = partidaDesdeCatalogo(delCatalogo, fuente, next);
          next = { ...next, insumos: r.insumos, subpartidas: r.subpartidas };
          item = r.item;
        } else if ("descripcion" in p) {
          item = { id: nuevoId(), tipo: "partida", nivel: 0, codigo: "", descripcion: p.descripcion, unidad: p.unidad, omniclass: "", rendimiento: 1, jornada: JORNADA, componentes: [], metrado: 0, origenId: null };
        } else throw new Error("Esa partida ya no está en el catálogo.");
        nuevos.push(item);
        out.push({ id: item.id, existente: false });
        creadas++;
      }
      if (!nuevos.length) return d;
      return conSubpresupuesto(next, destino.spId, (x) => ({ ...x, items: insertarEnCapitulo(x.items, destino.tituloId, nuevos) }));
    });
    if (!creadas) return out;
    const ok = await s.save();
    if (!ok) throw new Error("Las partidas quedaron en el presupuesto pero no se pudo guardarlo (otra persona lo guardó o se perdió la conexión). Vuelve al presupuesto, guárdalo y repite este paso.");
    return out;
  }

  /** Accepted AI resources go into the catalog, without a price; answers them as created. */
  async function crearInsumosIA(lista: Pick<PropuestaInsumo, "descripcion" | "unidad" | "tipo">[]): Promise<Insumo[]> {
    if (!catalogo || !estado?.canEditBase) throw new Error("No puedes modificar el catálogo de este proyecto.");
    const ahora = new Date().toISOString();
    const filas = lista.map((x) => ({ id: nuevoId(), codigo: "", descripcion: x.descripcion, unidad: x.unidad, precio: 0, tipo: x.tipo, iu: "", omniclass: "" }));
    await api.guardarInsumos(filas);
    const creados: Insumo[] = filas.map((f) => ({ ...f, updatedAt: ahora, updatedBy: estado.user.name }));
    s.catalogoGuardado({ insumos: creados });
    return creados;
  }

  /**
   * Accepted AI analyses go into their partidas (wherever they are): the yield and the lines,
   * with the resources priced as the budget has them (else copied from the catalog).
   */
  function aplicarApuIA(cambios: CambioApu[]): number {
    const porId = new Map(cambios.map((c) => [c.itemId, c]));
    let n = 0;
    setDoc((d) => {
      let insumos = d.insumos;
      for (const c of cambios) for (const ins of c.insumos) if (!insumos[ins.id]) insumos = { ...insumos, [ins.id]: snapshotInsumo(ins) };
      return {
        ...d,
        insumos,
        subpresupuestos: d.subpresupuestos.map((x) => ({
          ...x,
          items: x.items.map((i) => {
            const c = porId.get(i.id);
            if (!c || i.tipo !== "partida") return i;
            n++;
            return { ...i, rendimiento: c.rendimiento, componentes: c.componentes };
          }),
        })),
      };
    });
    return n;
  }

  /** From an answer of the assistant: shows the partida in the budget (opening its titles). */
  function irAPartida(destino: string, itemId: string) {
    const x = doc?.subpresupuestos.find((y) => y.id === destino);
    const i = x ? x.items.findIndex((it) => it.id === itemId) : -1;
    if (!x || i < 0) return;
    const titulos: string[] = [];
    let nivel = x.items[i].nivel;
    for (let k = i - 1; k >= 0 && nivel > 0; k--) {
      if (x.items[k].nivel < nivel) {
        titulos.push(x.items[k].id);
        nivel = x.items[k].nivel;
      }
    }
    setCollapsed((c) => new Set([...c].filter((id) => !titulos.includes(id))));
    setSpId(destino);
    setSelectedId(itemId);
    setDialogo(null);
  }

  const loadMemoria = useCallback((itemId: string) => api.elementosDe({ itemIds: [itemId] }), [api]);
  // The memoria's columns (the fixed model data first), for the metrado's breakdown in the panel.
  const columnasPanel = useMemo(() => columnasMemoria(estado?.config.memoriaColumnas), [estado?.config.memoriaColumnas]);
  const calculados = useMemo(() => {
    const out = new Map<string, SubpresupuestoCalculado>();
    if (!doc || !resolver) return out;
    const cache = new Map<string, ApuCalculado>();
    for (const x of doc.subpresupuestos) out.set(x.id, calcularSubpresupuesto(x, resolver, metrado, cache));
    return out;
  }, [doc, resolver, metrado]);
  const cdTotal = useMemo(() => [...calculados.values()].reduce((sum, c) => sum + c.cd, 0), [calculados]);
  /** The partidas that are more than once in a chapter («Unir partidas repetidas»). */
  const repetidos = useMemo(() => (doc ? gruposRepetidos(doc) : []), [doc]);
  const filasPorId = useMemo(() => {
    const out = new Map<string, FilaPresupuesto>();
    for (const c of calculados.values()) for (const f of c.filas) out.set(f.item.id, f);
    return out;
  }, [calculados]);
  const filaUnir = useCallback(
    (id: string): DatosFila => {
      const f = filasPorId.get(id);
      return {
        numero: f?.numero ?? "",
        metrado: f?.metrado ?? 0,
        delModelo: !!f?.metradoModelo,
        manual: f?.item.tipo === "partida" && f.item.modo === "manual",
        lineas: f?.metradoModelo?.manual ?? 0,
        cu: f?.cu ?? null,
      };
    },
    [filasPorId]
  );

  /** One row per group in the budget, saved with the reason (the elements and the schedule were moved before). */
  async function unirRepetidas(uniones: UnionDocumento[], motivo: string): Promise<boolean> {
    setDoc((d) => unirEnDocumento(d, uniones));
    const u = selectedId ? uniones.find((x) => x.quitar.includes(selectedId)) : undefined;
    if (u) setSelectedId(u.conservar);
    return s.save(motivo);
  }
  const fgg = useMemo(() => (doc ? factorGastos(totalGastos(doc.gastos).total, cdTotal) : 0), [doc, cdTotal]);
  const calc = sp ? calculados.get(sp.id) ?? null : null;
  // A memoria whose partida is gone (deleted, or another subpresupuesto chosen) closes by itself.
  useEffect(() => {
    if (memoriaAbierta && !calc?.filas.some((f) => f.item.id === memoriaAbierta && f.item.tipo === "partida")) setMemoriaAbierta(null);
  }, [memoriaAbierta, calc]);
  const pie = useMemo(() => (sp && calc ? calcularPie(sp.pie, { cd: calc.cd, fgg }) : []), [sp, calc, fgg]);
  // «Revisadas X de Y»: complete analysis and, for partidas measured from the model, its quantity in use.
  const revision = useMemo(() => {
    if (!calc) return null;
    const mide = new Set((s.resumen?.mediciones ?? []).filter((x) => x.campo).map((x) => x.itemId));
    return revisarSubpresupuesto(calc.filas, mide, s.metradoModelo);
  }, [calc, s.resumen, s.metradoModelo]);
  const [soloPendientes, setSoloPendientes] = useState(false);
  const filtrando = soloPendientes && !!revision && revision.pendientes.size > 0;
  // Once nothing is pending the filter ends, so it does not come back by itself later.
  useEffect(() => {
    if (soloPendientes && revision && revision.pendientes.size === 0) setSoloPendientes(false);
  }, [soloPendientes, revision]);

  const items = sp?.items ?? [];
  const selIndex = selectedId ? items.findIndex((i) => i.id === selectedId) : -1;
  const selected = selIndex >= 0 ? items[selIndex] : null;
  const filaSel = calc && selected ? calc.filas[selIndex] : null;

  // Ctrl+S saves.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (vista !== "presupuesto") return; // the schedule saves its own
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (canEdit && s.dirty && !s.saving) s.save();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit, s, vista]);

  const setItems = useCallback(
    (change: (items: Item[]) => Item[]) => {
      if (!sp) return;
      setDoc((d) => conSubpresupuesto(d, sp.id, (x) => ({ ...x, items: change(x.items) })));
    },
    [sp, setDoc]
  );

  function insertarBloque(bloque: Item[]) {
    if (!sp) return;
    const r = insertar(items, selIndex >= 0 ? selIndex : null, bloque);
    setItems(() => r.items);
    setSelectedId(r.items[r.index]?.id ?? null);
  }

  /** Pastes a copy, or moves what was cut (keeping its ids, so its model elements stay linked). */
  function pegar() {
    if (!clipboard || !doc || !sp) return;
    if (!clipboard.cut) {
      insertarBloque(clonarBloque(clipboard.items));
      return;
    }
    const origen = doc.subpresupuestos.find((x) => x.id === clipboard.spId);
    const desde = origen ? origen.items.findIndex((i) => i.id === clipboard.items[0].id) : -1;
    if (!origen || desde < 0) {
      // It is gone from where it was cut: paste it as a copy.
      insertarBloque(clonarBloque(clipboard.items));
      setClipboard({ ...clipboard, cut: false });
      return;
    }
    const bloque = bloqueDe(origen.items, desde);
    const ids = new Set(bloque.map((i) => i.id));
    if (selectedId && ids.has(selectedId)) {
      setAviso("No se puede pegar dentro de lo que se cortó: elige otra fila.");
      return;
    }
    setDoc((d) => {
      const sinBloque = conSubpresupuesto(d, origen.id, (x) => ({ ...x, items: quitar(x.items, x.items.findIndex((i) => i.id === bloque[0].id)) }));
      const destino = sinBloque.subpresupuestos.find((x) => x.id === sp.id)!;
      const at = selectedId ? destino.items.findIndex((i) => i.id === selectedId) : -1;
      const r = insertar(destino.items, at >= 0 ? at : null, bloque);
      return conSubpresupuesto(sinBloque, sp.id, (x) => ({ ...x, items: r.items }));
    });
    setSelectedId(bloque[0].id);
    setClipboard({ items: bloque, cut: false, spId: sp.id });
    setAviso("");
  }

  function mover(op: "izq" | "der" | "arriba" | "abajo") {
    if (selIndex < 0) return;
    if (op === "der") {
      const r = sangrar(items, selIndex);
      if (r) setItems(() => r);
      else setAviso("Para meter esta fila dentro de un título, debe haber un título justo encima, al mismo nivel.");
      return;
    }
    const r = op === "izq" ? desangrar(items, selIndex) : op === "arriba" ? subir(items, selIndex) : bajar(items, selIndex);
    if (r) setItems(() => r.items);
  }

  function editarCampo(itemId: string, field: CampoEditable, value: string | number) {
    if (!sp) return;
    setDoc((d) =>
      conItem(d, sp.id, itemId, (i) => {
        if (field === "descripcion") return { ...i, descripcion: String(value) };
        if (i.tipo !== "partida") return i;
        return field === "unidad" ? { ...i, unidad: String(value) } : { ...i, metrado: Number(value) };
      })
    );
  }

  // ---- APU of the selected partida (edited in place, like the reference tool)
  const fuente = useMemo(() => (catalogo ? { insumos: catalogo.insumoMap, partidas: catalogo.partidaMap } : null), [catalogo]);
  const usarInsumo = useCallback(
    (ins: Insumo) => {
      setDoc((d) => (d.insumos[ins.id] ? d : { ...d, insumos: { ...d.insumos, [ins.id]: snapshotInsumo(ins) } }));
      return ins.id;
    },
    [setDoc]
  );
  const usarSubpartida = useCallback(
    (id: string): string | null => {
      if (!doc) return null;
      if (doc.subpartidas[id]) return id;
      if (!fuente) return null;
      const r = importarApu({ rendimiento: 1, jornada: JORNADA, componentes: [{ tipo: "subpartida", id, cuadrilla: null, cantidad: 1 }] }, fuente, doc);
      const nuevo = r.componentes[0]?.id ?? null;
      if (nuevo) setDoc((d) => ({ ...d, insumos: { ...r.insumos, ...d.insumos }, subpartidas: { ...d.subpartidas, ...r.subpartidas } }));
      return nuevo;
    },
    [doc, fuente, setDoc]
  );
  const opcionesSub = useMemo(() => {
    if (!doc) return [];
    const propias = Object.entries(doc.subpartidas).map(([id, x]) => ({ id, descripcion: x.descripcion, unidad: x.unidad, grupo: "Presupuesto" }));
    const delCatalogo = (catalogo?.partidas ?? []).map((p) => ({ id: p.id, descripcion: p.descripcion, unidad: p.unidad, grupo: "Catálogo" }));
    return [...propias, ...delCatalogo];
  }, [doc, catalogo]);

  function agregarDesdeCatalogo(p: PartidaCatalogo) {
    if (!doc || !fuente || !sp) return;
    const r = partidaDesdeCatalogo(p, fuente, doc);
    const ins = insertar(items, selIndex >= 0 ? selIndex : null, [r.item]);
    setDoc((d) => conSubpresupuesto({ ...d, insumos: r.insumos, subpartidas: r.subpartidas }, sp.id, (x) => ({ ...x, items: ins.items })));
    setSelectedId(r.item.id);
  }

  async function exportar(tipo: "xlsx" | "pdf") {
    if (!doc || !sp || !calc || !resolver) return;
    setExportando(true);
    setAviso("");
    try {
      if (tipo === "pdf") {
        await exportarPdf(tablaPresupuesto(sp.nombre, calc, pie, false), projectName, `Presupuesto - ${sp.nombre}`);
      } else {
        const hojas = doc.subpresupuestos.map((x) => {
          const c = calculados.get(x.id)!;
          return tablaPresupuesto(x.nombre, c, calcularPie(x.pie, { cd: c.cd, fgg }), true);
        });
        const ius = Object.fromEntries(Object.entries(doc.insumos).map(([id, i]) => [id, i.iu]));
        hojas.push(tablaListaInsumos("TODOS LOS SUBPRESUPUESTOS", listaInsumos(doc.subpresupuestos, resolver, metrado), ius));
        hojas.push(tablaGastos(doc.gastos, cdTotal));
        await exportarExcel(hojas, `${nombreSeguro(`Presupuesto ${projectName}`)}.xlsx`);
      }
    } catch (err) {
      setAviso(`No se pudo exportar: ${message(err)}`);
    } finally {
      setExportando(false);
    }
  }

  // ---------------------------------------------------------------- render

  if (s.loadError) {
    return (
      <div style={{ padding: 24 }}>
        <Notice kind="error">No se pudo cargar el presupuesto: {s.loadError}</Notice>
      </div>
    );
  }
  if (!doc || !estado || !sp || !calc) return <Cargando />;

  if (vista === "programacion" && resolver) {
    const acciones: AccionesPresupuesto | null = canEdit
      ? {
          capitulos: doc.subpresupuestos.flatMap((x) => [
            ...x.items.filter((i) => i.tipo === "titulo").map((i) => ({ spId: x.id, tituloId: i.id, nombre: `${x.nombre} › ${"· ".repeat(i.nivel)}${i.descripcion}` })),
            { spId: x.id, tituloId: null, nombre: `${x.nombre} › (al final, sin capítulo)` },
          ]),
          catalogo: catalogo?.partidas ?? [],
          crearPartidas: crearPartidasEnCapitulo,
          yaEnCapitulo,
        }
      : null;
    return (
      <AccionesPresupuestoContext.Provider value={acciones}>
      <Programacion
        p={programacion}
        av={avance}
        api={api}
        projectId={projectId}
        columnas={columnasConDato(columnasPanel)}
        usuario={estado?.user.name ?? ""}
        doc={doc}
        calculados={calculados}
        resolver={resolver}
        canEdit={canEdit}
        projectName={projectName}
        presupuestoSinGuardar={s.dirty}
        abrirVisor={abrirVisor}
        onVolver={() => setVista("presupuesto")}
        onCatalogo={catalogo ? () => setDialogo({ tipo: "partidas" }) : undefined}
        abrir={ventana}
      />
      {dialogo?.tipo === "partidas" && catalogo && (
        <CatalogoPartidas
          api={api}
          catalogo={catalogo}
          canEdit={estado.canEditBase}
          readOnlyNote={estado.baseNote}
          onSaved={s.catalogoGuardado}
          onInsumoCreado={(ins) => s.catalogoGuardado({ insumos: [ins] })}
          onClose={() => setDialogo(null)}
        />
      )}
      </AccionesPresupuestoContext.Provider>
    );
  }

  const readOnlyBase = estado.baseNote;
  const dis = !canEdit;
  const partidaSel = selected?.tipo === "partida" ? (selected as ItemPartida) : null;
  if (partidaSel && filaSel) ultimaPartida.current = { id: partidaSel.id, nombre: `${filaSel.numero} ${partidaSel.descripcion}`, unidad: partidaSel.unidad, manual: partidaSel.modo === "manual" };
  const total = totalSubpresupuesto(calc.cd, pie);
  const nuevoCapitulo = () => setDialogo({ tipo: "titulo" });
  const filaMemoria = memoriaAbierta ? calc.filas.find((f) => f.item.id === memoriaAbierta) ?? null : null;
  const partidaMemoria = filaMemoria && filaMemoria.item.tipo === "partida" ? (filaMemoria.item as ItemPartida) : null;

  return (
    <div className={m.raiz}>
      {/* Module tabs: the budget, its schedule, the calendars and the earned value */}
      <nav className={m.modulos} aria-label="Módulos del presupuesto">
        <button type="button" className={m.moduloActivo} aria-current="page">
          Presupuesto
        </button>
        <button type="button" className={m.modulo} onClick={() => irAProgramacion()}>
          Programación (Gantt)
        </button>
        <MenuDesplegable
          etiqueta="Calendarios y Recursos"
          className={m.modulo}
          alinear="izq"
          opciones={[
            { texto: "Calendario laboral", detalle: "Días y horas de trabajo, feriados", onClick: () => irAProgramacion("calendario") },
            { texto: "Calendario valorizado", detalle: "Costo de la obra por periodo", onClick: () => irAProgramacion("valorizado") },
            { texto: "Calendario de insumos", detalle: "Cantidades de insumos por periodo", onClick: () => irAProgramacion("insumos") },
          ]}
        />
        <MenuDesplegable
          etiqueta="Control y Valor Ganado (EVM)"
          className={m.modulo}
          alinear="izq"
          opciones={[
            { texto: "Línea base", detalle: "Congelar el plan para medir contra él", onClick: () => irAProgramacion("lineaBase") },
            { texto: "Avance", detalle: "Cortes de avance de obra", onClick: () => irAProgramacion("avance") },
            { texto: "Valor ganado", detalle: "CPI, SPI y proyección", onClick: () => irAProgramacion("valorGanado") },
            { texto: "Curva S", onClick: () => irAProgramacion("curva") },
          ]}
        />
        <div className={m.modulosDer}>
          <span className={m.proyecto} title={projectName}>
            {projectName}
            {!estado.esBasePropia && ` · catálogo: ${estado.config.baseProjectName || estado.config.baseProjectId}`}
          </span>
          <MenuDesplegable
            etiqueta="⚙ Catálogos y Ajustes"
            opciones={[
              { texto: "Catálogo de insumos", detalle: "Precios y unidades de materiales, mano de obra y equipos", onClick: () => setDialogo({ tipo: "insumos" }), disabled: !catalogo },
              { texto: "Catálogo de partidas", detalle: "Partidas con su análisis de precios unitarios", onClick: () => setDialogo({ tipo: "partidas" }), disabled: !catalogo },
              { texto: "Rendimientos de referencia", detalle: "Tabla de rendimientos cargada desde Excel", onClick: () => setDialogo({ tipo: "rendimientos" }) },
              { texto: "Lista de insumos", detalle: "Cantidades y precios de todo el presupuesto", onClick: () => setDialogo({ tipo: "lista" }), separar: true },
              { texto: "Gastos generales", onClick: () => setDialogo({ tipo: "gastos" }) },
              { texto: "Pie del presupuesto", detalle: "Utilidad, impuestos y total", onClick: () => setDialogo({ tipo: "pie" }) },
            ]}
          />
        </div>
      </nav>

      {/* Status and actions */}
      <div className={m.estado}>
        <div className={`${m.chipEstado} ${m.num}`}>
          {s.dirty ? (
            <span className={m.sinGuardar}>Cambios sin guardar</span>
          ) : s.meta.updatedAt ? (
            <span>
              Guardado el {fecha(s.meta.updatedAt)}
              {s.meta.updatedBy ? ` por ${s.meta.updatedBy}` : ""}
            </span>
          ) : null}
          {!canEdit && <span>· Solo consulta</span>}
          <span aria-hidden>•</span>
          <span title={`Costo directo: COP ${fmt(calc.cd)}`}>
            {total.etiqueta === "Costo directo" ? "Costo directo" : "Total"}: <b>COP {fmt(total.valor)}</b>
          </span>
        </div>
        {revision && revision.total > 0 && (
          <button
            type="button"
            className={m.chipRevision}
            data-estado={revision.pendientes.size === 0 ? "completo" : filtrando ? "filtrando" : "pendiente"}
            aria-pressed={filtrando}
            disabled={revision.pendientes.size === 0}
            onClick={() => setSoloPendientes(!filtrando)}
            title={
              revision.pendientes.size === 0
                ? "Todas las partidas de este subpresupuesto tienen el análisis completo y, si miden el modelo, usan su cantidad."
                : filtrando
                  ? "Clic para volver a ver todas las partidas"
                  : "Revisada: análisis completo (insumos con precio y cantidad, rendimiento) y metrado; si mide elementos del modelo, usa su cantidad. Clic para ver solo las pendientes."
            }
          >
            <span className={m.num}>
              Revisadas: <b>{revision.revisadas}</b> de {revision.total}
            </span>
            {revision.pendientes.size > 0 && (filtrando ? <span>· ver todas ✕</span> : <span>· {revision.pendientes.size} pendientes</span>)}
          </button>
        )}
        {canEdit && repetidos.length > 0 && (
          <button
            type="button"
            className={m.chipRepetidas}
            onClick={() => setDialogo({ tipo: "unir" })}
            title="Hay partidas que están más de una vez en el mismo capítulo (misma unidad y la misma partida del catálogo, o el mismo código y descripción). Clic para ver cómo quedarían en una sola fila y unirlas."
          >
            <span className={m.num}>
              <b>{repetidos.length}</b> partida{repetidos.length === 1 ? "" : "s"} repetida{repetidos.length === 1 ? "" : "s"}
            </span>
            <span>· unir</span>
          </button>
        )}
        <div className={m.acciones}>
          {canEdit && (
            <button type="button" className={m.btn} onClick={abrirNuevaPartida} disabled={!catalogo}>
              + Nueva Partida
            </button>
          )}
          <button
            type="button"
            className={m.ia}
            onClick={() => (partidaSel ? abrirPestana(partidaSel.id, "ia") : setDialogo({ tipo: "ia" }))}
            title={partidaSel ? "Especificación de la partida elegida, propuesta por la IA" : "Asistente IA del presupuesto"}
          >
            ✦ Asistente IA
          </button>
          {canEdit && (
            <span className={m.grupoGuardar}>
              <button type="button" className={m.primario} onClick={() => s.save()} disabled={!s.dirty || s.saving} title={s.dirty ? "Guardar (Ctrl+S)" : "No hay cambios por guardar"}>
                {s.saving ? "Guardando..." : "Guardar"}
              </button>
              <MenuDesplegable
                etiqueta=""
                className={m.primarioFlecha}
                title="Más formas de guardar"
                opciones={[
                  {
                    texto: "Guardar con motivo…",
                    detalle: "El motivo queda en el historial de cada partida que cambió",
                    onClick: () => setDialogo({ tipo: "motivo" }),
                    disabled: !s.dirty || s.saving,
                  },
                ]}
              />
            </span>
          )}
          {canEdit && (
            <button type="button" className={m.btn} onClick={() => setDialogo({ tipo: "importar" })} disabled={!catalogo} title="Cargar insumos y partidas desde una plantilla de Excel">
              Importar Excel
            </button>
          )}
          <MenuDesplegable
            etiqueta={exportando ? "Exportando..." : "Exportar"}
            opciones={[
              { texto: "PDF de este subpresupuesto", detalle: "Con su pie", onClick: () => exportar("pdf"), disabled: exportando },
              { texto: "Excel de todo el presupuesto", detalle: "Con la lista de insumos y los gastos generales", onClick: () => exportar("xlsx"), disabled: exportando },
            ]}
          />
          <button type="button" className={m.btn} onClick={() => setDialogo({ tipo: "config" })}>
            ⚙ Configuración
          </button>
        </div>
      </div>

      {s.conflicto && (
        <ConflictoGuardado
          conflicto={s.conflicto.comparacion}
          quien={s.conflicto.updatedBy}
          cuando={s.conflicto.updatedAt}
          canEdit={canEdit}
          saving={s.saving}
          onRecargar={() => setDialogo({ tipo: "descartar" })}
          onGuardarEncima={() => setDialogo({ tipo: "encima" })}
        />
      )}

      {/* Notices */}
      {((s.saveError && !s.conflicto) || aviso || s.catalogoError || programacion.dirty || (canEdit && s.sinHistorial)) && (
        <div className={m.avisos} role="status">
          {s.saveError && !s.conflicto && (
            <span className={m.error}>
              {s.saveError.text}{" "}
              {s.saveError.conflict && (
                <button type="button" className={m.enlace} onClick={() => setDialogo({ tipo: "descartar" })}>
                  Recargar el presupuesto guardado
                </button>
              )}
            </span>
          )}
          {canEdit && s.sinHistorial && (
            <span className={m.error}>
              El presupuesto se guardó, pero el historial de cambios no se registró: hay que volver a ejecutar supabase/presupuesto.sql en Supabase.
            </span>
          )}
          {aviso && (
            <span>
              {aviso}{" "}
              <button type="button" className={m.enlace} onClick={() => setAviso("")}>
                Ocultar
              </button>
            </span>
          )}
          {s.catalogoError && (
            <span className={m.error}>
              No se pudo cargar el catálogo: {s.catalogoError}{" "}
              <button type="button" className={m.enlace} onClick={() => s.reloadCatalogo()}>
                Reintentar
              </button>
            </span>
          )}
          {programacion.dirty && (
            <span>
              La programación tiene cambios sin guardar.{" "}
              <button type="button" className={m.enlace} onClick={() => irAProgramacion()}>
                Ir a la programación
              </button>
            </span>
          )}
        </div>
      )}

      <main className={m.cuerpo}>
        {filaMemoria && partidaMemoria ? (
          <section className={m.tarjeta} aria-label="Memoria de cantidades">
            <MemoriaVista
              key={partidaMemoria.id}
              itemId={partidaMemoria.id}
              numero={filaMemoria.numero}
              descripcion={partidaMemoria.descripcion}
              unidad={partidaMemoria.unidad}
              cu={filaMemoria.cu ?? 0}
              parcial={filaMemoria.parcial}
              metrado={filaMemoria.metrado ?? 0}
              delModelo={!!filaMemoria.metradoModelo}
              lineas={partidaMemoria.lineasMetrado ?? []}
              modoEscrito={partidaMemoria.modo === "manual"}
              onLineas={
                canEdit
                  ? (lineas) =>
                      setDoc((d) =>
                        conPartida(d, sp.id, partidaMemoria.id, (i) => {
                          const { lineasMetrado: _antes, ...resto } = i;
                          return lineas.length ? { ...resto, lineasMetrado: lineas } : resto;
                        })
                      )
                  : undefined
              }
              proyecto={projectName}
              medicion={s.resumen?.mediciones.find((x) => x.itemId === partidaMemoria.id) ?? null}
              columnas={columnasPanel}
              load={loadMemoria}
              recargar={s.resumen}
              canal={canalVisor}
              criterios={criteriosMemoria}
              onCriterios={setCriteriosMemoria}
              onVolver={() => setMemoriaAbierta(null)}
              onVerEnPanel={() => abrirPestana(partidaMemoria.id, "bim")}
              onConfigurar={canEdit ? () => setDialogo({ tipo: "columnas" }) : undefined}
              onVer3D={abrirVisor ? (els) => void verEn3D(partidaMemoria.id, els) : undefined}
            />
          </section>
        ) : (
        <section className={m.tarjeta} aria-label="Presupuesto">
          <div className={m.tarjetaCab}>
            <h2>Presupuesto Base / WBS</h2>
            <label className={m.selector}>
              Subpresupuesto
              <select value={sp.id} onChange={(e) => setSpId(e.target.value)} aria-label="Subpresupuesto">
                {doc.subpresupuestos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </select>
            </label>
            {canEdit && (
              <span className={m.herramientas}>
                <Icono onClick={() => setDialogo({ tipo: "sp-nuevo" })} title="Nuevo subpresupuesto">
                  +
                </Icono>
                <Icono onClick={() => setDialogo({ tipo: "sp-renombrar" })} title="Renombrar el subpresupuesto">
                  ✎
                </Icono>
                <Icono onClick={() => setDialogo({ tipo: "sp-eliminar" })} disabled={doc.subpresupuestos.length < 2} title="Eliminar el subpresupuesto">
                  ⌫
                </Icono>
              </span>
            )}
            <span className={m.sep} />
            <span className={m.herramientas}>
              {canEdit && (
                <Icono onClick={nuevoCapitulo} title="Nuevo capítulo (título)">
                  + Capítulo
                </Icono>
              )}
              <Icono
                onClick={() => selected && setDialogo(selected.tipo === "titulo" ? { tipo: "titulo", editar: selected.id } : { tipo: "partida", editar: selected.id })}
                disabled={!selected || (dis && selected.tipo === "titulo") || !catalogo}
                title={dis ? "Ver la fila" : "Editar la fila"}
              >
                ✎
              </Icono>
              {canEdit && (
                <>
                  <Icono onClick={() => selected && setDialogo({ tipo: "eliminar", itemId: selected.id })} disabled={!selected} title="Eliminar la fila">
                    🗑
                  </Icono>
                  <span className={m.sep} />
                  <Icono onClick={() => selected && setClipboard({ items: bloqueDe(items, selIndex), cut: false, spId: sp.id })} disabled={!selected} title="Copiar">
                    ⧉
                  </Icono>
                  <Icono
                    onClick={() => {
                      if (!selected) return;
                      // Nothing moves until Pegar, so a cut that is never pasted loses nothing.
                      setClipboard({ items: bloqueDe(items, selIndex), cut: true, spId: sp.id });
                      setAviso("Cortado: elige dónde va y pulsa Pegar.");
                    }}
                    disabled={!selected}
                    title="Cortar"
                  >
                    ✂
                  </Icono>
                  <Icono onClick={pegar} disabled={!clipboard} title={clipboard ? `Pegar (${clipboard.items.length} fila${clipboard.items.length === 1 ? "" : "s"})` : "Pegar"}>
                    📋
                  </Icono>
                  <span className={m.sep} />
                  <Icono onClick={() => mover("izq")} disabled={!selected} title="Sacar del capítulo">
                    ←
                  </Icono>
                  <Icono onClick={() => mover("der")} disabled={!selected} title="Meter en el capítulo de arriba">
                    →
                  </Icono>
                  <Icono onClick={() => mover("arriba")} disabled={!selected} title="Subir">
                    ↑
                  </Icono>
                  <Icono onClick={() => mover("abajo")} disabled={!selected} title="Bajar">
                    ↓
                  </Icono>
                </>
              )}
              <span className={m.sep} />
              <Icono onClick={() => setDialogo({ tipo: "al-catalogo" })} disabled={!catalogo} title="Guardar partidas de este presupuesto en el catálogo de partidas, con su análisis">
                Al catálogo
              </Icono>
            </span>
            <span className={m.cabDer}>
              {!panelAbierto && (
                <button type="button" className={m.btn} onClick={() => setPanelAbierto(true)} title="Mostrar el análisis, el modelo y la especificación de la partida elegida">
                  Mostrar panel
                </button>
              )}
              <button
                type="button"
                className={masColumnas ? m.activo : m.btn}
                aria-pressed={masColumnas}
                onClick={() => setMasColumnas(!masColumnas)}
                title="Mostrar también Equipos, Subcontratos y Subpartidas"
              >
                {masColumnas ? "Menos columnas" : "Más columnas"}
              </button>
            </span>
          </div>

          <BudgetGrid
            calculado={calc}
            pie={pie}
            selectedId={selectedId}
            onSelect={setSelectedId}
            collapsed={collapsed}
            onToggle={(id) =>
              setCollapsed((c) => {
                const n = new Set(c);
                if (n.has(id)) n.delete(id);
                else n.add(id);
                return n;
              })
            }
            editable={canEdit}
            onEdit={editarCampo}
            onOpen={(id) => {
              const it = items.find((i) => i.id === id);
              if (!it || !catalogo) return;
              if (it.tipo === "partida") setDialogo({ tipo: "partida", editar: id });
              else if (canEdit) setDialogo({ tipo: "titulo", editar: id });
            }}
            elementos={s.elementosPorItem}
            masColumnas={masColumnas}
            onAbrirApu={(id) => abrirPestana(id, "apu")}
            pendientes={filtrando ? revision!.pendientes : null}
            onAbrirMemoria={abrirMemoria}
            vacio={
              <div className={m.vacio}>
                <svg viewBox="0 0 88 64" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
                  <rect x="6" y="6" width="76" height="52" rx="3" />
                  <path d="M6 18h76M30 18v40M6 30h76M6 42h76" />
                </svg>
                <strong>Este subpresupuesto todavía no tiene capítulos</strong>
                {canEdit ? (
                  <>
                    <span>Empiece con un capítulo y luego agregue sus partidas, o tráigalas del catálogo.</span>
                    <span className={m.vacioBotones}>
                      <button type="button" className={m.primario} onClick={nuevoCapitulo}>
                        Crear primer capítulo
                      </button>
                      <button type="button" className={m.btn} onClick={() => setDialogo({ tipo: "partidas" })} disabled={!catalogo}>
                        Agregar partidas del catálogo
                      </button>
                      <button type="button" className={m.btn} onClick={() => setDialogo({ tipo: "importar" })} disabled={!catalogo}>
                        Importar Excel
                      </button>
                    </span>
                  </>
                ) : (
                  <span>Quien edita el presupuesto aún no ha agregado partidas.</span>
                )}
              </div>
            }
          />

        </section>
        )}

        {panelAbierto && (nuevaEnPanel && canEdit && catalogo ? (
          <aside className={m.inspector} aria-label="Nueva partida">
            <ApuDialog
              key="nueva"
              enPanel
              titulo="Nueva partida"
              modo="presupuesto"
              inicial={partidaVacia()}
              mapas={{ insumos: doc.insumos, subpartidas: doc.subpartidas }}
              catalogo={catalogo}
              conMetrado
              crear={crearInsumo}
              metradoModelo={null}
              onClose={() => setNuevaEnPanel(false)}
              onAccept={(data, mapas, origenId) => {
                const item: ItemPartida = { id: nuevoId(), tipo: "partida", nivel: 0, ...data, origenId };
                const r = insertar(items, selIndex >= 0 ? selIndex : null, [item]);
                setDoc((d) => conSubpresupuesto({ ...d, ...mapas }, sp.id, (x) => ({ ...x, items: r.items })));
                setSelectedId(item.id);
                setNuevaEnPanel(false);
                setPestana("apu");
              }}
            />
          </aside>
        ) : (
          <Inspector
            titulo={memoriaAbierta && partidaSel?.id === memoriaAbierta && pestana === "bim" ? "Inspección de cantidades BIM" : undefined}
            subtitulo={
              selected && filaSel
                ? `${selected.tipo === "partida" ? "Partida" : "Capítulo"} ${filaSel.numero}: ${selected.descripcion}`
                : "Ninguna partida elegida"
            }
            pestana={pestana}
            onPestana={setPestana}
            elementos={partidaSel ? s.elementosPorItem.get(partidaSel.id) ?? 0 : 0}
            onClose={() => {
              setPanelAbierto(false);
              setBimVisto(false);
            }}
            sinPestanas={!partidaSel}
          >
            {partidaSel && revision?.pendientes.has(partidaSel.id) && (
              <div className={m.pendiente} role="note">
                <strong>Pendiente de revisión</strong>
                <ul>
                  {revision.pendientes.get(partidaSel.id)!.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            )}
            {bimVisto && ultimaPartida.current && (
              <div hidden={pestana !== "bim" || !partidaSel}>
                <MiniVisor
                  api={api}
                  projectId={projectId}
                  itemId={ultimaPartida.current.id}
                  nombre={ultimaPartida.current.nombre}
                  unidad={ultimaPartida.current.unidad}
                  manual={ultimaPartida.current.manual}
                  canEdit={canEdit}
                  onCambio={() => void s.reloadResumen()}
                  canal={canalVisor}
                />
              </div>
            )}
            {!partidaSel || !filaSel || !resolver ? (
              <div className={m.inspNota}>
                {selected
                  ? "Es un capítulo: elija una de sus partidas para ver su análisis de precios, sus elementos del modelo y su especificación."
                  : "Elija una partida en la tabla para ver aquí su análisis de precios unitarios, sus elementos del modelo y su especificación."}
                {canEdit && (
                  <div className={m.inspBotones} style={{ justifyContent: "center", marginTop: 12 }}>
                    <button type="button" className={m.btn} onClick={abrirNuevaPartida} disabled={!catalogo}>
                      + Nueva Partida
                    </button>
                  </div>
                )}
              </div>
            ) : pestana === "apu" ? (
              <ApuEditor
                key={partidaSel.id}
                compacto
                metrado={filaSel.metrado}
                crear={crearInsumo}
                apu={partidaSel}
                calculada={filaSel.apu ?? undefined}
                resolver={resolver}
                unidad={partidaSel.unidad}
                fuenteRendimiento={fuenteVigente(partidaSel)}
                onChange={canEdit ? (apu) => setDoc((d) => conPartida(d, sp.id, partidaSel.id, (i) => ({ ...i, ...apu }))) : undefined}
                insumos={catalogo?.insumos ?? []}
                usarInsumo={canEdit && catalogo ? usarInsumo : undefined}
                subpartidas={opcionesSub}
                usarSubpartida={canEdit ? usarSubpartida : undefined}
                onNuevaSubpartida={canEdit && catalogo ? () => setDialogo({ tipo: "subpartida", id: null, itemId: partidaSel.id }) : undefined}
                onAbrirSubpartida={catalogo ? (id) => setDialogo({ tipo: "subpartida", id, itemId: partidaSel.id }) : undefined}
                onPrecio={canEdit ? (id, precio) => setDoc((d) => (d.insumos[id] ? { ...d, insumos: { ...d.insumos, [id]: { ...d.insumos[id], precio } } } : d)) : undefined}
              />
            ) : pestana === "bim" && memoriaAbierta === partidaSel.id ? (
              <InspeccionCantidad
                key={partidaSel.id}
                itemId={partidaSel.id}
                unidad={partidaSel.unidad}
                metrado={filaSel.metrado ?? 0}
                medicion={s.resumen?.mediciones.find((x) => x.itemId === partidaSel.id) ?? null}
                columnas={columnasPanel}
                cargar={loadMemoria}
                recargar={s.resumen}
                canal={canalVisor}
                enTrimble={!!api.tokenTrimble}
                onVer3D={abrirVisor ? (els) => void verEn3D(partidaSel.id, els) : undefined}
              />
            ) : pestana === "bim" ? (
              <PestanaBim
                elementos={s.elementosPorItem.get(partidaSel.id) ?? 0}
                lineas={partidaSel.lineasMetrado?.length ?? 0}
                metradoModelo={filaSel.metradoModelo}
                metrado={filaSel.metrado}
                unidad={partidaSel.unidad}
                mideCon={s.resumen?.mediciones.find((x) => x.itemId === partidaSel.id && x.campo)?.campoLabel ?? null}
                delModelo={s.metradoModelo.get(partidaSel.id) ?? null}
                manual={partidaSel.modo === "manual"}
                onUsarModelo={canEdit ? () => setDoc((d) => conPartida(d, sp.id, partidaSel.id, (i) => ({ ...i, modo: "3d" }))) : undefined}
                onMemoria={() => abrirMemoria(partidaSel.id)}
                canal={canalVisor}
                itemId={partidaSel.id}
                columnas={columnasPanel}
                cargarElementos={loadMemoria}
                recargar={s.resumen}
                onVer3D={
                  abrirVisor
                    ? async () => {
                        try {
                          await verEn3D(partidaSel.id, await loadMemoria(partidaSel.id));
                        } catch (err) {
                          setAviso(`No se pudieron leer los elementos: ${message(err)}`);
                        }
                      }
                    : undefined
                }
              />
            ) : pestana === "ia" ? (
              <PestanaEspecificacion
                api={api}
                projectId={projectId}
                partida={{ ...(partidasParaEdt(doc, sp.id, false).find((p) => p.id === partidaSel.id) ?? { id: partidaSel.id, item: filaSel.numero, descripcion: partidaSel.descripcion, unidad: partidaSel.unidad, capitulo: "", omniclass: partidaSel.omniclass, actual: null }), edt: partidaSel.edt }}
                onAplicar={(t) => aplicarEdtIA([{ itemId: partidaSel.id, ...t }])}
                onEditar={catalogo ? () => setDialogo({ tipo: "partida", editar: partidaSel.id }) : undefined}
                canEdit={canEdit}
                onAsistente={() => setDialogo({ tipo: "ia" })}
              />
            ) : (
              <PestanaHistorial api={api} itemId={partidaSel.id} recarga={s.historialVersion} sinGuardar={s.dirty} />
            )}
          </Inspector>
        ))}
      </main>

      {renderDialogo()}
    </div>
  );

  function renderDialogo(): ReactNode {
    if (!dialogo || !doc || !sp || !estado) return null;
    const close = () => setDialogo(null);
    switch (dialogo.tipo) {
      case "titulo": {
        const actual = dialogo.editar ? items.find((i) => i.id === dialogo.editar) : null;
        return (
          <TextoDialog
            title={actual ? "Editar Título" : "Nuevo Título"}
            label="Título"
            initial={actual?.descripcion ?? ""}
            onClose={close}
            onAccept={(text) => {
              if (actual) setDoc((d) => conItem(d, sp.id, actual.id, (i) => ({ ...i, descripcion: text })));
              else insertarBloque([{ id: nuevoId(), tipo: "titulo", nivel: 0, descripcion: text }]);
              close();
            }}
          />
        );
      }
      case "partida": {
        if (!catalogo) return null;
        const actual = dialogo.editar ? (items.find((i) => i.id === dialogo.editar) as ItemPartida | undefined) : undefined;
        const inicial: DatosPartida = actual
          ? { codigo: actual.codigo, descripcion: actual.descripcion, unidad: actual.unidad, omniclass: actual.omniclass, rendimiento: actual.rendimiento, jornada: actual.jornada, componentes: actual.componentes, metrado: actual.metrado, modo: actual.modo, edt: actual.edt }
          : partidaVacia();
        return (
          <ApuDialog
            titulo={actual ? (canEdit ? "Editar partida" : "Partida") : "Nueva partida"}
            modo="presupuesto"
            inicial={inicial}
            mapas={{ insumos: doc.insumos, subpartidas: doc.subpartidas }}
            catalogo={catalogo}
            conMetrado
            crear={crearInsumo}
            metradoModelo={actual ? metradoConsolidado({ lineasMetrado: actual.lineasMetrado }, s.metradoModelo.get(actual.id) ?? null) : null}
            readOnly={!canEdit}
            onClose={close}
            onAccept={(data, mapas, origenId) => {
              if (actual) {
                setDoc((d) => conPartida({ ...d, ...mapas }, sp.id, actual.id, (i) => ({ ...i, ...data, origenId: origenId ?? i.origenId })));
              } else {
                const item: ItemPartida = { id: nuevoId(), tipo: "partida", nivel: 0, ...data, origenId };
                const r = insertar(items, selIndex >= 0 ? selIndex : null, [item]);
                setDoc((d) => conSubpresupuesto({ ...d, ...mapas }, sp.id, (x) => ({ ...x, items: r.items })));
                setSelectedId(item.id);
              }
              close();
            }}
          />
        );
      }
      case "subpartida": {
        if (!catalogo) return null;
        const actual = dialogo.id ? doc.subpartidas[dialogo.id] : null;
        return (
          <ApuDialog
            titulo={actual ? "Sub partida" : "Nueva Sub partida"}
            modo="presupuesto"
            inicial={actual ? { ...actual, metrado: 0 } : partidaVacia()}
            mapas={{ insumos: doc.insumos, subpartidas: doc.subpartidas }}
            catalogo={catalogo}
            crear={crearInsumo}
            propioId={dialogo.id ?? undefined}
            readOnly={!canEdit}
            onClose={close}
            onAccept={(data, mapas, origenId) => {
              const id = dialogo.id ?? nuevoId();
              const { metrado: _m, ...apu } = data;
              setDoc((d) => {
                let next = { ...d, insumos: mapas.insumos, subpartidas: { ...mapas.subpartidas, [id]: { ...apu, origenId: origenId ?? actual?.origenId ?? null } } };
                if (!dialogo.id) {
                  next = conPartida(next, sp.id, dialogo.itemId, (i) => ({ ...i, componentes: [...i.componentes, { tipo: "subpartida", id, cuadrilla: null, cantidad: 1 }] }));
                }
                return next;
              });
              close();
            }}
          />
        );
      }
      case "eliminar": {
        const idx = items.findIndex((i) => i.id === dialogo.itemId);
        if (idx < 0) return null;
        const bloque = bloqueDe(items, idx);
        const conElementos = bloque.filter((i) => (s.elementosPorItem.get(i.id) ?? 0) > 0).length;
        return (
          <ConfirmDialog
            title="Eliminar"
            danger
            confirmLabel="Eliminar"
            onClose={close}
            onConfirm={() => {
              setItems((list) => quitar(list, idx));
              setSelectedId(null);
              close();
            }}
          >
            ¿Eliminar <strong>{items[idx].descripcion}</strong>
            {bloque.length > 1 ? ` y las ${bloque.length - 1} filas que contiene` : ""}?
            {conElementos > 0 && ` Al guardar, se quitarán también los elementos del modelo asociados a ${conElementos === 1 ? "esa partida" : `esas ${conElementos} partidas`}.`}
          </ConfirmDialog>
        );
      }
      case "sp-nuevo":
        return (
          <TextoDialog
            title="Nuevo subpresupuesto"
            label="Nombre (p. ej. ESTRUCTURAS, ARQUITECTURA, INSTALACIONES)"
            maxLength={120}
            onClose={close}
            onAccept={(nombre) => {
              const nuevo = subpresupuestoVacio(nombre);
              // The new one starts with the footer of the current one.
              nuevo.pie = sp.pie.map((f) => ({ ...f }));
              setDoc((d) => ({ ...d, subpresupuestos: [...d.subpresupuestos, nuevo] }));
              setSpId(nuevo.id);
              close();
            }}
          />
        );
      case "sp-renombrar":
        return (
          <TextoDialog
            title="Renombrar subpresupuesto"
            label="Nombre"
            initial={sp.nombre}
            maxLength={120}
            onClose={close}
            onAccept={(nombre) => {
              setDoc((d) => conSubpresupuesto(d, sp.id, (x) => ({ ...x, nombre })));
              close();
            }}
          />
        );
      case "sp-eliminar":
        return (
          <ConfirmDialog
            title="Eliminar subpresupuesto"
            danger
            confirmLabel="Eliminar"
            onClose={close}
            onConfirm={() => {
              setDoc((d) => ({ ...d, subpresupuestos: d.subpresupuestos.filter((x) => x.id !== sp.id) }));
              setSpId(doc.subpresupuestos.find((x) => x.id !== sp.id)!.id);
              close();
            }}
          >
            ¿Eliminar el subpresupuesto <strong>{sp.nombre}</strong> con sus {sp.items.length} filas? Al guardar, se quitan también los elementos del modelo
            asociados a sus partidas.
          </ConfirmDialog>
        );
      case "insumos":
        return catalogo ? (
          <CatalogoInsumos api={api} catalogo={catalogo} canEdit={estado.canEditBase} readOnlyNote={readOnlyBase} onSaved={s.catalogoGuardado} onClose={close} />
        ) : null;
      case "partidas":
        return catalogo ? (
          <CatalogoPartidas
            api={api}
            catalogo={catalogo}
            canEdit={estado.canEditBase}
            readOnlyNote={readOnlyBase}
            onSaved={s.catalogoGuardado}
            onAgregar={canEdit ? agregarDesdeCatalogo : undefined}
            onInsumoCreado={(ins) => s.catalogoGuardado({ insumos: [ins] })}
            onClose={close}
          />
        ) : null;
      case "al-catalogo":
        return catalogo ? (
          <AlCatalogoDialog
            api={api}
            doc={doc}
            setDoc={setDoc}
            calculados={calculados}
            catalogo={catalogo}
            spId={sp.id}
            itemId={selected?.id ?? null}
            canEdit={estado.canEditBase}
            readOnlyNote={readOnlyBase}
            catalogoDe={estado.esBasePropia ? "" : estado.config.baseProjectName || estado.config.baseProjectId}
            usuario={estado.user.name}
            onGuardado={s.catalogoGuardado}
            onClose={close}
          />
        ) : null;
      case "rendimientos":
        return (
          <RendimientosRef
            api={api}
            partidas={items.filter((i): i is ItemPartida => i.tipo === "partida")}
            canEdit={canEdit}
            onAplicar={(cambios) =>
              setDoc((d) => cambios.reduce((acc, c) => conPartida(acc, sp.id, c.itemId, (i) => ({ ...i, rendimiento: c.rendimiento, rendimientoRef: c.ref })), d))
            }
            onClose={close}
          />
        );
      case "lista":
        return <ListaInsumos doc={doc} setDoc={setDoc} spId={sp.id} catalogo={catalogo} metradoModelo={metradoEfectivo} canEdit={canEdit} proyecto={projectName} onClose={close} />;
      case "gastos":
        return <GastosGenerales doc={doc} setDoc={setDoc} cdTotal={cdTotal} canEdit={canEdit} onSave={() => s.save()} saving={s.saving} proyecto={projectName} onClose={close} />;
      case "pie":
        return <PieDialog doc={doc} setDoc={setDoc} spId={sp.id} cd={calc!.cd} fgg={fgg} canEdit={canEdit} onClose={close} cdPorSp={new Map([...calculados].map(([id, c]) => [id, c.cd]))} />;
      case "config":
        return (
          <ConfigDialog
            api={api}
            estado={estado}
            onActualizarMemoria={abrirVisor ? actualizarMemoriaEnVisor : undefined}
            onClose={close}
            onChanged={(next, baseCambiada) => {
              s.setEstado(next);
              if (baseCambiada) s.reloadCatalogo();
            }}
          />
        );
      case "columnas":
        return (
          <ColumnasMemoriaDialogo
            api={api}
            estado={estado}
            onActualizarMemoria={abrirVisor ? actualizarMemoriaEnVisor : undefined}
            onClose={close}
            onSaved={(next) => s.setEstado(next)}
          />
        );
      case "importar":
        return catalogo ? (
          <ImportarDialog api={api} catalogo={catalogo} canEdit={estado.canEditBase} readOnlyNote={readOnlyBase} onImported={s.reloadCatalogo} onClose={close} />
        ) : null;
      case "ia":
        return <AsistenteIA
            api={api}
            doc={doc}
            spId={sp.id}
            projectId={projectId}
            projectName={projectName}
            catalogo={catalogo}
            puedeCatalogo={!!catalogo && estado.canEditBase}
            aplicarEdt={aplicarEdtIA}
            insertarCapitulo={insertarCapituloIA}
            crearInsumos={crearInsumosIA}
            aplicarApu={aplicarApuIA}
            contextoChat={() => contextoPresupuesto(doc, calculados, resolver ? listaInsumos(doc.subpresupuestos, resolver, metrado) : [])}
            irAPartida={irAPartida}
            onClose={close}
          />;
      case "motivo":
        return (
          <TextoDialog
            title="Guardar con motivo"
            label="Motivo del cambio (queda en el historial de las partidas que cambiaron)"
            onClose={close}
            onAccept={(t) => {
              close();
              void s.save(t);
            }}
          />
        );
      case "encima": {
        const c = s.conflicto?.comparacion;
        const quien = s.conflicto?.updatedBy ?? "la otra persona";
        return (
          <ConfirmDialog
            title="Guardar su versión encima"
            danger
            confirmLabel="Guardar la mía encima"
            onClose={close}
            onConfirm={() => {
              close();
              void s.save(undefined, true);
            }}
          >
            {c && (c.partidas.length || c.precios.length || c.otros.length)
              ? `Se guardará el presupuesto como está en su pantalla y se perderán los cambios de ${quien}: ${c.partidas.length} partida(s)${c.precios.length ? `, ${c.precios.length} precio(s)` : ""}${c.otros.length ? " y las otras partes que cambió" : ""}. Si quiere conservar alguno, cópielo antes a mano o recargue la suya.`
              : `${quien} no cambió partidas, precios ni capítulos: se guardará su versión sin perder nada.`}
          </ConfirmDialog>
        );
      }
      case "unir":
        return (
          <UnirPartidas
            api={api}
            grupos={repetidos}
            filaDe={filaUnir}
            nombreSp={(id) => (doc.subpresupuestos.length > 1 ? doc.subpresupuestos.find((x) => x.id === id)?.nombre ?? null : null)}
            mediciones={s.resumen?.mediciones ?? []}
            bloqueo={
              s.dirty
                ? "El presupuesto tiene cambios sin guardar: pulse «Guardar» antes de unir partidas (la unión guarda el presupuesto)."
                : programacion.dirty
                  ? "La programación tiene cambios sin guardar: guárdela antes de unir partidas, porque la unión también cambia sus paquetes."
                  : ""
            }
            onUnir={unirRepetidas}
            onProgramacionGuardada={() => {
              if (programacion.prog) void programacion.recargar();
            }}
            onHecho={(texto) => {
              close();
              setAviso(texto);
            }}
            onClose={close}
          />
        );
      case "descartar":
        return (
          <ConfirmDialog
            title="Recargar el presupuesto"
            danger
            confirmLabel="Recargar"
            onClose={close}
            onConfirm={() => {
              s.discard();
              close();
            }}
          >
            Se cargará la versión guardada por la otra persona y se perderán tus cambios sin guardar en esta pantalla. Si los necesitas, expórtalos a
            Excel antes.
          </ConfirmDialog>
        );
    }
  }
}

function Icono({ onClick, disabled, title, children }: { onClick: () => void; disabled?: boolean; title: string; children: ReactNode }) {
  return (
    <button type="button" className={m.icono} onClick={onClick} disabled={disabled} title={title} aria-label={title}>
      {children}
    </button>
  );
}

/** While the budget loads: the same layout with grey rows, so nothing jumps when it arrives. */
function Cargando() {
  const anchos = [62, 48, 70, 55, 66, 40, 58, 72, 50, 64];
  return (
    <div className={m.raiz} aria-busy="true" aria-label="Cargando el presupuesto">
      <div className={m.modulos}>
        <span className={m.moduloActivo}>Presupuesto</span>
      </div>
      <div className={m.estado}>
        <span className={m.esqueleto} style={{ width: 260 }} />
      </div>
      <main className={m.cuerpo}>
        <section className={m.tarjeta}>
          <div className={m.tarjetaCab}>
            <h2>Presupuesto Base / WBS</h2>
          </div>
          <div style={{ padding: "6px 12px" }}>
            {anchos.map((w, i) => (
              <div key={i} style={{ display: "flex", gap: 16, alignItems: "center", height: 38, borderBottom: "1px solid var(--borde-suave)" }}>
                <span className={m.esqueleto} style={{ width: 28 }} />
                <span className={m.esqueleto} style={{ width: `${w}%` }} />
                <span className={m.esqueleto} style={{ width: 90, marginLeft: "auto" }} />
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
