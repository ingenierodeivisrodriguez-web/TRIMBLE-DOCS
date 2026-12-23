"use client";

import { CSSProperties, useCallback, useEffect, useMemo, useState } from "react";
import { buscarElementos, contarRamas, enRama, enUnidad, parteDe, Rama, rangoLod, siguienteCodigo } from "../../lib/loin/arbol";
import type { LoinApi } from "../../lib/loin/client";
import { etapasOrdenadas, indiceCeldas } from "../../lib/loin/matriz";
import type { CamposModelo, Disciplina, Elemento, ElementosResponse, EstadoResponse, GrupoTdi, Imagen, MatrizResponse, Parametro, Subdisciplina, Unidad } from "../../lib/loin/types";
import { CATEGORY_COLORS } from "../../lib/graficos/colors";
import { coincide } from "../../lib/presupuesto/format";
import { baseInput, C, labelStyle, message, Modal, Notice } from "../presupuesto/ui";
import ArbolDisciplinas from "./ArbolDisciplinas";
import BarraUnidades from "./BarraUnidades";
import ElementoDialog, { Seccion } from "./ElementoDialog";
import ImportarIdsDialog from "./ImportarIdsDialog";
import { ayuda, botonPrincipal, botonSecundario, campo, linkBtn } from "./estilos";
import { Icono } from "./iconos";
import type { AccionMenu } from "./MenuAcciones";
import PlantillasDialog from "./PlantillasDialog";
import TarjetaElemento from "./TarjetaElemento";
import { useAngosto } from "./useAngosto";

/** The tree of disciplines on the left; on the right the elements to model of the branch chosen, in a structural unit or in all. */
export default function Disciplinas({
  api,
  estado,
  parametros,
  tdiGrupos,
  camposModelo,
  onParametros,
  onCambio,
}: {
  api: LoinApi;
  estado: EstadoResponse;
  parametros: Parametro[];
  tdiGrupos: GrupoTdi[];
  camposModelo: CamposModelo | null;
  /** Catalog parameters saved here (an IDS import may create some). */
  onParametros: (p: Parametro[]) => void;
  /** After saving here: the numbers beside the tabs may have changed. */
  onCambio: () => void;
}) {
  const [datos, setDatos] = useState<ElementosResponse | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [matriz, setMatriz] = useState<MatrizResponse | null>(null);
  const [rama, setRama] = useState<Rama | null>(null);
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [unidadId, setUnidadId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [inactivos, setInactivos] = useState(false);
  const [editarParte, setEditarParte] = useState<{ disciplina: Disciplina; parte: Subdisciplina | null } | null>(null);
  const [editarUnidad, setEditarUnidad] = useState<Unidad | "nueva" | null>(null);
  const angosto = useAngosto(860);
  const [editarDisciplina, setEditarDisciplina] = useState<Disciplina | "nueva" | null>(null);
  const [editarElemento, setEditarElemento] = useState<{ elemento: Elemento | null; seccion: Seccion } | null>(null);
  const [plantillas, setPlantillas] = useState(false);
  const [importarIds, setImportarIds] = useState(false);
  const [busy, setBusy] = useState(false);
  const puede = estado.canEdit;
  const catalogo = useMemo(() => new Map(parametros.map((p) => [p.id, p])), [parametros]);
  const etapas = useMemo(() => etapasOrdenadas(matriz?.etapas ?? []), [matriz]);
  const celdas = useMemo(() => indiceCeldas(matriz?.celdas ?? []), [matriz]);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [d, m] = await Promise.all([api.getElementos(), api.getMatriz()]);
      setDatos(d);
      setMatriz(m);
      setRama((actual) => {
        if (actual && d.disciplinas.some((x) => x.id === actual.disciplinaId)) return actual;
        const primera = d.disciplinas.find((x) => x.activo);
        return primera ? { disciplinaId: primera.id, sub: null } : null;
      });
    } catch (err) {
      setError(message(err));
    }
  }, [api]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function cargarSugeridas() {
    setBusy(true);
    setError("");
    setAviso("");
    try {
      const r = await api.cargarSugeridas();
      setAviso(
        r.disciplinas
          ? `Listo: ${r.disciplinas} disciplina(s) y ${r.elementos} elemento(s) agregados. Ajusta lo que necesites y asigna los parámetros de cada elemento.${r.yaExistian.length ? ` Ya existían: ${r.yaExistian.join(", ")}.` : ""}`
          : "Todas las disciplinas sugeridas ya están en el proyecto (se reconocen por su código)."
      );
      await cargar();
      onCambio();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  if (!datos) {
    return error ? (
      <Notice kind="error">
        {error}{" "}
        <button type="button" style={linkBtn} onClick={cargar}>
          Reintentar
        </button>
      </Notice>
    ) : (
      <p style={{ color: "var(--tc-gray-500)" }}>Cargando disciplinas…</p>
    );
  }

  const enUso = datos.disciplinas.filter((d) => inactivos || d.activo);
  const subdisciplinas = datos.subdisciplinas.filter((s) => inactivos || s.activo);
  const unidades = datos.unidades.filter((u) => inactivos || u.activo);
  const unidad = unidades.find((u) => u.id === unidadId) ?? null;
  const visibles = datos.elementos.filter((e) => (inactivos || e.activo) && enUso.some((d) => d.id === e.disciplinaId));
  const deUnidad = visibles.filter((e) => enUnidad(e, unidad?.id ?? null));
  // The quick search looks in every branch (of the unit chosen).
  const hallados = busqueda.trim() ? buscarElementos(busqueda, deUnidad, enUso, subdisciplinas) : null;
  const conteos = contarRamas(hallados ?? deUnidad, subdisciplinas, inactivos);
  const disciplinas = hallados ? enUso.filter((d) => conteos.has(d.id) || coincide(`${d.codigo} ${d.nombre}`, busqueda)) : enUso;
  const ramaVisible = rama?.sub && rama.sub !== "sin" && !subdisciplinas.some((s) => s.id === rama.sub) ? { ...rama, sub: null } : rama;
  const actual = datos.disciplinas.find((d) => d.id === ramaVisible?.disciplinaId) ?? null;
  const parte = datos.subdisciplinas.find((s) => s.id === ramaVisible?.sub) ?? null;
  const deRama = (lista: Elemento[]) => (ramaVisible ? lista.filter((e) => enRama(e, ramaVisible, subdisciplinas, inactivos)) : []);
  const elementos = (hallados ?? deRama(deUnidad)).slice().sort((a, b) => (hallados ? enUso.findIndex((d) => d.id === a.disciplinaId) - enUso.findIndex((d) => d.id === b.disciplinaId) : 0) || a.orden - b.orden || a.codigo.localeCompare(b.codigo));
  const imagenesDe = (id: string) => datos.imagenes.filter((i) => i.elementoId === id);
  const reemplazar = <T extends { id: string }>(lista: T[], x: T) => (lista.some((y) => y.id === x.id) ? lista.map((y) => (y.id === x.id ? x : y)) : [...lista, x]);
  const abrir = (id: string, abierta: boolean) =>
    setAbiertas((a) => {
      const n = new Set(a);
      if (abierta) n.add(id);
      else n.delete(id);
      return n;
    });
  const elegir = (r: Rama) => {
    setBusqueda("");
    setRama(r);
    if (datos.subdisciplinas.some((s) => s.disciplinaId === r.disciplinaId)) abrir(r.disciplinaId, true);
  };
  const titulo = hallados ? `Resultados de “${busqueda.trim()}”` : parte ? parte.nombre : ramaVisible?.sub === "sin" ? `${actual?.nombre}: sin subdisciplina` : (actual?.nombre ?? "");
  const total = hallados ? elementos.length : deRama(visibles).length;
  const cuenta = `${elementos.length < total ? `${elementos.length} de ${total}` : total} ${total === 1 ? "elemento" : "elementos"}${hallados ? "" : " a modelar"}${unidad ? ` en ${unidad.nombre}` : ""}`;

  /** One change to one element, from its card's menu. */
  async function cambiar(e: Elemento, patch: Partial<Elemento>, listo: string) {
    setBusy(true);
    setError("");
    setAviso("");
    try {
      const guardado = await api.guardarElemento({ ...e, ...patch });
      setDatos((d) => (d ? { ...d, elementos: reemplazar(d.elementos, guardado) } : d));
      setAviso(listo);
      onCambio();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function accionesDe(e: Elemento): AccionMenu[] {
    const suya = parteDe(e, datos!.subdisciplinas);
    return [
      { icono: "lista", texto: "Parámetros exigidos", onClick: () => setEditarElemento({ elemento: e, seccion: "parametros" }) },
      { icono: "imagen", texto: "Imágenes de referencia", onClick: () => setEditarElemento({ elemento: e, seccion: "imagenes" }) },
      ...(puede
        ? [
            ...datos!.subdisciplinas
              .filter((s) => s.activo && s.disciplinaId === e.disciplinaId && s.id !== suya?.id)
              .map((s): AccionMenu => ({ icono: "mover", texto: `Pasar a ${s.codigo} · ${s.nombre}`, onClick: () => cambiar(e, { subdisciplinaId: s.id }, `"${e.nombre}" quedó en ${s.codigo} · ${s.nombre}.`) })),
            ...(suya ? [{ icono: "mover", texto: `Sacar de ${suya.codigo}`, onClick: () => cambiar(e, { subdisciplinaId: null }, `"${e.nombre}" quedó sin subdisciplina.`) } as AccionMenu] : []),
            e.activo
              ? ({ icono: "apagar", texto: "Desactivar", detalle: "No se borra: deja de contarse y de exigirse", onClick: () => cambiar(e, { activo: false }, `"${e.nombre}" quedó inactivo. Para volver a activarlo, marca "Ver inactivos" y usa su menú "…".`) } as AccionMenu)
              : ({ icono: "confirmar", texto: "Activar", onClick: () => cambiar(e, { activo: true }, `"${e.nombre}" está activo otra vez.`) } as AccionMenu),
          ]
        : []),
    ];
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {puede && (
          <>
            <button type="button" style={botonPrincipal} onClick={() => setEditarDisciplina("nueva")}>
              + Disciplina
            </button>
            <button type="button" style={botonSecundario} onClick={cargarSugeridas} disabled={busy} title="Arquitectura, Estructura, Hidrosanitaria, Eléctrica, Mecánica, Red contra incendio, Gas, Telecomunicaciones, Urbanismo y General, con sus elementos usuales y su clase IFC">
              {busy ? "Cargando…" : "Cargar disciplinas sugeridas"}
            </button>
          </>
        )}
        <button type="button" style={botonSecundario} onClick={() => setPlantillas(true)}>
          Plantillas…
        </button>
        {puede && (
          <button type="button" style={botonSecundario} onClick={() => setImportarIds(true)} title="Lee un archivo IDS (buildingSMART) y agrega sus requisitos a los elementos, mostrando antes qué cambia">
            Importar IDS…
          </button>
        )}
        <label style={{ fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 4 }}>
          <input type="checkbox" checked={inactivos} onChange={(e) => setInactivos(e.target.checked)} /> Ver inactivos
        </label>
        <label style={{ ...buscador, ...(angosto ? { marginLeft: 0, flex: "1 1 100%" } : {}) }}>
          <Icono nombre="lupa" style={{ color: "var(--tc-gray-500)" }} />
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar disciplina o elemento" aria-label="Buscar disciplina o elemento" style={entradaBusca} />
        </label>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {aviso && <Notice kind="info">{aviso}</Notice>}
      {!estado.imagenesDisponibles && <Notice kind="warning">El servidor no tiene dónde guardar imágenes (falta conectar Supabase): las fichas funcionan, pero sin imágenes de referencia.</Notice>}

      <div style={{ display: "flex", gap: 14, flex: 1, minHeight: 0, flexDirection: angosto ? "column" : "row", alignItems: "flex-start" }}>
        <aside style={{ ...panel, flex: angosto ? undefined : "0 0 310px", width: angosto ? "100%" : undefined, overflow: "auto", maxHeight: angosto ? 260 : "calc(100vh - 172px)" }}>
          {enUso.length === 0 && (
            <p style={{ ...ayuda, padding: 12 }}>{puede ? "Sin disciplinas. Créalas una por una, carga las sugeridas o usa una plantilla." : "Todavía no hay disciplinas en este proyecto."}</p>
          )}
          {enUso.length > 0 && disciplinas.length === 0 && <p style={{ ...ayuda, padding: 12 }}>Ninguna disciplina coincide.</p>}
          <ArbolDisciplinas
            disciplinas={disciplinas}
            subdisciplinas={subdisciplinas}
            conteos={conteos}
            rama={hallados ? null : ramaVisible}
            abiertas={abiertas}
            puede={puede}
            onElegir={elegir}
            onAbrir={abrir}
            onEditarDisciplina={setEditarDisciplina}
            onEditarParte={(disciplina, parte) => setEditarParte({ disciplina, parte })}
          />
        </aside>

        {enUso.length > 0 && (
          <section style={{ ...panel, flex: angosto ? undefined : "1 1 0", width: angosto ? "100%" : undefined, minWidth: 0, display: "flex", flexDirection: "column", maxHeight: angosto ? undefined : "calc(100vh - 172px)" }}>
            <BarraUnidades unidades={unidades} elegida={unidad?.id ?? null} puede={puede} onElegir={setUnidadId} onEditar={setEditarUnidad} />
            <div style={{ display: "flex", alignItems: "center", gap: "4px 10px", flexWrap: "wrap", padding: "12px 12px 0" }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: "#252d37" }}>{titulo}</h2>
              <span style={{ fontSize: 13, color: "var(--tc-gray-500)" }} aria-live="polite">
                {cuenta}
              </span>
              {puede && !hallados && actual?.activo && (
                <button type="button" style={{ ...botonPrincipal, marginLeft: "auto" }} onClick={() => setEditarElemento({ elemento: null, seccion: "ficha" })}>
                  + Elemento
                </button>
              )}
            </div>
            {elementos.length === 0 && (
              <p style={{ ...ayuda, padding: "4px 12px 14px" }}>
                {hallados ? "Ningún elemento coincide" : total > 0 ? "Ninguno de sus elementos se modela" : "Aquí no hay elementos todavía"}
                {unidad ? ` en ${unidad.nombre}` : ""}.
              </p>
            )}
            {elementos.length > 0 && (
              <div style={rejilla}>
                {elementos.map((e) => (
                  <TarjetaElemento
                    key={e.id}
                    elemento={e}
                    imagen={imagenesDe(e.id)[0]?.url}
                    catalogo={catalogo}
                    niveles={estado.ndiNiveles}
                    lod={rangoLod(e.id, etapas, celdas)}
                    unidades={datos.unidades}
                    acciones={accionesDe(e)}
                    puede={puede}
                    busy={busy}
                    onAbrir={() => setEditarElemento({ elemento: e, seccion: "ficha" })}
                  />
                ))}
              </div>
            )}
          </section>
        )}
      </div>

      {editarDisciplina && (
        <DisciplinaDialog
          api={api}
          disciplina={editarDisciplina === "nueva" ? null : editarDisciplina}
          siguienteOrden={Math.max(0, ...datos.disciplinas.map((d) => d.orden)) + 1}
          colorSugerido={CATEGORY_COLORS[datos.disciplinas.length % CATEGORY_COLORS.length]}
          onGuardada={(d) => {
            setDatos({ ...datos, disciplinas: reemplazar(datos.disciplinas, d) });
            elegir({ disciplinaId: d.id, sub: null });
            setEditarDisciplina(null);
            onCambio();
          }}
          onClose={() => setEditarDisciplina(null)}
        />
      )}
      {editarParte && (
        <ParteDialog
          titulo={editarParte.parte ? `Subdisciplina ${editarParte.parte.codigo}` : "Nueva subdisciplina"}
          detalle={`Dentro de ${editarParte.disciplina.codigo} · ${editarParte.disciplina.nombre}`}
          inicial={
            editarParte.parte ?? {
              codigo: siguienteCodigo(editarParte.disciplina.codigo, datos.subdisciplinas.filter((s) => s.disciplinaId === editarParte.disciplina.id).map((s) => s.codigo)),
              nombre: "",
              orden: Math.max(0, ...datos.subdisciplinas.filter((s) => s.disciplinaId === editarParte.disciplina.id).map((s) => s.orden)) + 1,
              activo: true,
            }
          }
          ejemplo={["ARQ-01", "Acabados y Albañilería"]}
          alDesactivar={'No se borra: sus elementos se ven en "Sin subdisciplina" hasta que la actives o los pases a otra.'}
          nueva={!editarParte.parte}
          onGuardar={async (d) => {
            const { disciplina, parte } = editarParte;
            const s = await api.guardarSubdisciplina({ ...d, disciplinaId: disciplina.id, id: parte?.id ?? crypto.randomUUID(), version: parte?.version ?? 0 });
            setDatos((x) => (x ? { ...x, subdisciplinas: reemplazar(x.subdisciplinas, s) } : x));
            abrir(disciplina.id, true);
            setEditarParte(null);
            if (!parte) setAviso(`${s.codigo} · ${s.nombre} creada. Para llevarle elementos usa "+ Elemento" o el menú "…" de cada tarjeta.`);
          }}
          onClose={() => setEditarParte(null)}
        />
      )}
      {editarUnidad && (
        <ParteDialog
          titulo={editarUnidad === "nueva" ? "Nueva unidad estructural" : `Unidad ${editarUnidad.codigo}`}
          detalle="Un bloque, torre o sector de este proyecto"
          inicial={editarUnidad === "nueva" ? { codigo: "", nombre: "", orden: Math.max(0, ...datos.unidades.map((u) => u.orden)) + 1, activo: true } : editarUnidad}
          ejemplo={["TA", "Torre A (Bloque 1)"]}
          alDesactivar="No se borra: deja de verse en la barra, y sus elementos la conservan por si la activas otra vez."
          nueva={editarUnidad === "nueva"}
          onGuardar={async (d) => {
            const actual = editarUnidad === "nueva" ? null : editarUnidad;
            const u = await api.guardarUnidad({ ...d, id: actual?.id ?? crypto.randomUUID(), version: actual?.version ?? 0 });
            setDatos((x) => (x ? { ...x, unidades: reemplazar(x.unidades, u) } : x));
            setEditarUnidad(null);
            if (!actual) setAviso(`${u.nombre} creada. Los elementos valen para todas las unidades hasta que marques las suyas en su ficha.`);
          }}
          onClose={() => setEditarUnidad(null)}
        />
      )}
      {editarElemento && (editarElemento.elemento || actual) && (
        <ElementoDialog
          api={api}
          estado={estado}
          disciplinas={datos.disciplinas}
          subdisciplinas={datos.subdisciplinas}
          unidades={datos.unidades}
          nuevoEn={{ disciplinaId: actual?.id ?? "", subdisciplinaId: parte?.activo ? parte.id : null, unidades: unidad ? [unidad.id] : [] }}
          seccionInicial={editarElemento.seccion}
          elemento={editarElemento.elemento}
          siguienteOrden={Math.max(0, ...datos.elementos.filter((e) => e.disciplinaId === actual?.id).map((e) => e.orden)) + 1}
          parametros={parametros}
          tdiGrupos={tdiGrupos}
          camposModelo={camposModelo}
          imagenes={editarElemento.elemento ? imagenesDe(editarElemento.elemento.id) : []}
          puedeEditar={puede}
          onGuardado={(e) => {
            setDatos((d) => (d ? { ...d, elementos: reemplazar(d.elementos, e) } : d));
            onCambio();
          }}
          onImagenes={(elementoId: string, lista: Imagen[]) => setDatos((d) => (d ? { ...d, imagenes: [...d.imagenes.filter((i) => i.elementoId !== elementoId), ...lista] } : d))}
          onClose={() => setEditarElemento(null)}
        />
      )}
      {plantillas && (
        <PlantillasDialog
          api={api}
          estado={estado}
          disciplinas={datos.disciplinas}
          onAplicada={async (texto) => {
            setAviso(texto);
            await cargar();
            onCambio();
          }}
          onClose={() => setPlantillas(false)}
        />
      )}
      {importarIds && (
        <ImportarIdsDialog
          api={api}
          estado={estado}
          parametros={parametros}
          tdiGrupos={tdiGrupos}
          datos={datos}
          onParametros={onParametros}
          onListo={async (texto) => {
            if (texto) setAviso(texto);
            await cargar();
            onCambio();
          }}
          onClose={() => setImportarIds(false)}
        />
      )}
    </div>
  );
}

function DisciplinaDialog({
  api,
  disciplina,
  siguienteOrden,
  colorSugerido,
  onGuardada,
  onClose,
}: {
  api: LoinApi;
  disciplina: Disciplina | null;
  siguienteOrden: number;
  colorSugerido: string;
  onGuardada: (d: Disciplina) => void;
  onClose: () => void;
}) {
  const [d, setD] = useState(() => disciplina ?? { codigo: "", nombre: "", color: colorSugerido, orden: siguienteOrden, activo: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    setBusy(true);
    setError("");
    try {
      onGuardada(await api.guardarDisciplina({ ...d, id: disciplina?.id ?? crypto.randomUUID(), version: disciplina?.version ?? 0 }));
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={disciplina ? `Disciplina ${disciplina.codigo}` : "Nueva disciplina"}
      onClose={onClose}
      width={520}
      footer={
        <>
          <button type="button" style={botonSecundario} onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="button" style={botonPrincipal} onClick={guardar} disabled={busy || !d.codigo.trim() || !d.nombre.trim()}>
            {busy ? "Guardando…" : disciplina ? "Guardar" : "Crear"}
          </button>
        </>
      }
    >
      <div style={{ padding: 16, display: "grid", gridTemplateColumns: "120px 1fr 80px", gap: 12, alignItems: "end" }}>
        {error && <Notice kind="error" style={{ gridColumn: "1 / -1" }}>{error}</Notice>}
        <label>
          <span style={labelStyle}>Código</span>
          <input value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value.toUpperCase() })} maxLength={20} placeholder="ARQ" style={campo} aria-label="Código" />
        </label>
        <label>
          <span style={labelStyle}>Nombre</span>
          <input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} maxLength={120} placeholder="Arquitectura" style={campo} aria-label="Nombre" />
        </label>
        <label>
          <span style={labelStyle}>Color</span>
          <input type="color" value={d.color} onChange={(e) => setD({ ...d, color: e.target.value })} style={{ width: "100%", height: 34, border: `1px solid ${C.border}`, padding: 2 }} aria-label="Color" />
        </label>
        <label style={{ gridColumn: "1 / -1", fontSize: 14, display: "flex", gap: 6, alignItems: "center" }}>
          <input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} /> Activa
          <span style={{ ...ayuda, margin: 0 }}>(las disciplinas no se borran: se desactivan)</span>
        </label>
      </div>
    </Modal>
  );
}

/** A code and a name: a discipline's part or a structural unit. */
function ParteDialog({
  titulo,
  detalle,
  inicial,
  ejemplo,
  alDesactivar,
  nueva,
  onGuardar,
  onClose,
}: {
  titulo: string;
  detalle: string;
  inicial: { codigo: string; nombre: string; orden: number; activo: boolean };
  /** Code and name shown in the empty fields. */
  ejemplo: [string, string];
  alDesactivar: string;
  nueva: boolean;
  onGuardar: (d: { codigo: string; nombre: string; orden: number; activo: boolean }) => Promise<void>;
  onClose: () => void;
}) {
  const [d, setD] = useState(() => ({ codigo: inicial.codigo, nombre: inicial.nombre, orden: inicial.orden, activo: inicial.activo }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listo = !busy && !!d.codigo.trim() && !!d.nombre.trim();

  async function guardar() {
    if (!listo) return;
    setBusy(true);
    setError("");
    try {
      await onGuardar(d);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={titulo}
      onClose={() => !busy && onClose()}
      width={480}
      footer={
        <>
          <button type="button" style={botonSecundario} onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="button" style={botonPrincipal} onClick={guardar} disabled={!listo}>
            {busy ? "Guardando…" : nueva ? "Crear" : "Guardar"}
          </button>
        </>
      }
    >
      <div style={{ padding: 16, display: "grid", gridTemplateColumns: "120px 1fr", gap: 12 }} onKeyDown={(e) => e.key === "Enter" && guardar()}>
        <p style={{ ...ayuda, margin: 0, gridColumn: "1 / -1" }}>{detalle}</p>
        {error && <Notice kind="error" style={{ gridColumn: "1 / -1" }}>{error}</Notice>}
        <label>
          <span style={labelStyle}>Código</span>
          <input value={d.codigo} onChange={(e) => setD({ ...d, codigo: e.target.value.toUpperCase().replace(/\s+/g, "") })} maxLength={20} placeholder={ejemplo[0]} style={campo} aria-label="Código" autoFocus={nueva && !inicial.codigo} />
        </label>
        <label>
          <span style={labelStyle}>Nombre</span>
          <input value={d.nombre} onChange={(e) => setD({ ...d, nombre: e.target.value })} maxLength={120} placeholder={ejemplo[1]} style={campo} aria-label="Nombre" autoFocus={!nueva || !!inicial.codigo} />
        </label>
        {!nueva && (
          <label style={{ gridColumn: "1 / -1", fontSize: 14, display: "flex", gap: 6, alignItems: "flex-start" }}>
            <input type="checkbox" checked={d.activo} onChange={(e) => setD({ ...d, activo: e.target.checked })} />
            <span>
              Activa
              <span style={{ ...ayuda, display: "block", margin: 0 }}>{alDesactivar}</span>
            </span>
          </label>
        )}
      </div>
    </Modal>
  );
}

const panel: CSSProperties = { background: "#fff", border: `1px solid ${C.border}`, borderRadius: 6 };
const buscador: CSSProperties = { ...baseInput, marginLeft: "auto", flex: "0 1 300px", minWidth: 220, display: "inline-flex", alignItems: "center", gap: 8, height: 34, padding: "0 10px" };
const entradaBusca: CSSProperties = { flex: 1, minWidth: 0, border: "none", outline: "none", background: "transparent", font: "inherit", color: "inherit" };
/** Three wide cards at most, fewer when there is no room for them. */
const rejilla: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, max(270px, calc((100% - 24px) / 3))), 1fr))", gap: 12, padding: 12, overflow: "auto", alignContent: "start" };
