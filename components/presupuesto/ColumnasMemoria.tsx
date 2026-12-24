"use client";

import { CSSProperties, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PresupuestoApi } from "../../lib/presupuesto/client";
import { fecha } from "../../lib/presupuesto/format";
import { columnasMemoria, esColumnaFija, esDatoDelElemento } from "../../lib/presupuesto/memoria";
import {
  AtributoPropiedad,
  CampoModelo,
  CamposModelo,
  CODIGO_AUTOMATICO,
  COLUMNAS_FIJAS_MEMORIA,
  ColumnaMemoria,
  ELEMENTO_AUTOMATICO,
  EstadoResponse,
  MATERIAL_AUTOMATICO,
  MAX_COLUMNAS_MEMORIA,
  NIVEL_AUTOMATICO,
} from "../../lib/presupuesto/types";
import { leerCamposModelos, Visor } from "../../lib/presupuesto/viewerMap";
import Picker from "./Picker";
import { acceptButton, baseInput, message, Modal, Notice } from "./ui";

function nuevoIdColumna(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

const KIND: Record<CampoModelo["kind"], string> = { number: "número", text: "texto", date: "fecha" };

/** Where a fixed model datum is read from, in words. */
function origenFija(c: ColumnaMemoria): string {
  if (c.id === "bim-clase") return "La clase IFC del elemento (IfcColumn, IfcBeam, IfcSlab…).";
  if (c.clave === NIVEL_AUTOMATICO) return "Automático: la propiedad Nivel, Level, Nivel base o Nivel de referencia que tenga el elemento.";
  if (c.clave === MATERIAL_AUTOMATICO) return "Automático: el Material estructural o, si no tiene, el Material del elemento.";
  if (c.clave === CODIGO_AUTOMATICO) return "Automático: la Marca (Mark) del elemento o, si no tiene, su Marca de tipo.";
  if (c.clave === ELEMENTO_AUTOMATICO) return "Automático: el tipo del elemento en el modelo (familia y tipo) o, si no tiene, su nombre.";
  if (!c.clave) return "Sin elegir: elija la propiedad del modelo que dice la torre, el bloque o la etapa.";
  return `Modelo: ${c.clave}`;
}

/** The property a fixed model datum reads when nobody chose one (automatic, or none for the structural unit). */
function claveDeFabrica(id: string): string {
  return COLUMNAS_FIJAS_MEMORIA.find((f) => f.id === id)?.clave ?? "";
}

/**
 * Which data the memoria de cantidades shows for each linked element: model
 * properties (chosen from those found in the models loaded in the viewer),
 * attributes of the Propiedades app, or the element's IFCGUID. In the viewer
 * (`visor`), it can also read the models' properties.
 */
export default function ColumnasMemoria({
  columnas,
  api,
  puedeEditar,
  visor,
  onActualizarMemoria,
  onSaved,
  onError,
}: {
  columnas: ColumnaMemoria[];
  api: PresupuestoApi;
  puedeEditar: boolean;
  /** Present when this runs in the 3D viewer: the models' properties can be read from it. */
  visor?: Visor;
  /** Updates the memoria de cantidades of every partida with the models linked to the budget. */
  onActualizarMemoria?: () => Promise<void>;
  onSaved: (estado: EstadoResponse) => void;
  onError: (text: string) => void;
}) {
  // The fixed model data always come first; the project's own columns follow.
  const base = useMemo(() => columnasMemoria(columnas), [columnas]);
  const [lista, setLista] = useState<ColumnaMemoria[]>(base);
  const [eligiendo, setEligiendo] = useState<string | null>(null);
  const [atributos, setAtributos] = useState<AtributoPropiedad[] | null>(null);
  const [modelo, setModelo] = useState<CamposModelo | null>(null);
  const [fuente, setFuente] = useState<ColumnaMemoria["fuente"]>("modelo");
  const [atributo, setAtributo] = useState("");
  const [busy, setBusy] = useState(false);
  const [claveSelector, setClaveSelector] = useState(0);
  const [completo, setCompleto] = useState(false);
  const [leyendo, setLeyendo] = useState("");
  const cancelar = useRef(false);
  const [actualizando, setActualizando] = useState(false);
  const [aviso, setAviso] = useState("");

  const cargar = useCallback(async () => {
    try {
      const r = await api.getAtributos();
      setAtributos(r.atributos);
      setModelo(r.modelo);
    } catch {
      setAtributos([]);
    }
  }, [api]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const fijas = lista.filter((c) => esColumnaFija(c.id));
  const propias = lista.filter((c) => !esColumnaFija(c.id));
  const lleno = propias.length >= MAX_COLUMNAS_MEMORIA;
  const cambio = JSON.stringify(lista) !== JSON.stringify(base);
  const campos = modelo?.campos ?? [];

  /** Chooses the property a fixed model datum reads ("" or the automatic key: back to the factory one). */
  function ponerClave(id: string, clave: string) {
    setLista((l) => l.map((c) => (c.id === id ? { ...c, clave: clave.trim() || claveDeFabrica(id) } : c)));
    setEligiendo(null);
  }

  /** A search over the properties read from the models; a name not in the list can be used as typed. */
  function selectorCampo(key: string, alElegir: (clave: string, label: string) => void, placeholder?: string, enfocar = false): ReactNode {
    return (
      <Picker<CampoModelo>
        key={key}
        options={campos}
        textOf={(c) => `${c.label} ${c.group} ${c.key}`}
        keepOpen
        autoFocus={enfocar}
        placeholder={placeholder ?? (campos.length ? `Busca entre ${campos.length.toLocaleString("es")} propiedades de los modelos...` : "Escribe el nombre de la propiedad (p. ej. Nivel)")}
        style={{ width: 360 }}
        render={(c) => (
          <span style={{ display: "inline-flex", gap: 8, alignItems: "baseline" }}>
            <strong style={{ fontWeight: 600 }}>{c.label}</strong>
            <span style={{ color: "var(--tc-gray-500)", fontSize: 12 }}>
              {c.group} · {KIND[c.kind]} · {c.count.toLocaleString("es")}
            </span>
          </span>
        )}
        onPick={(c) => alElegir(c.key, c.label)}
        noMatch={{
          onEnter: (q) => alElegir(q, q),
          render: (q) => (
            <div style={floating}>
              <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)" }}>«{q}» no está en la lista leída.</span>
              <button
                type="button"
                style={floatingBtn}
                onMouseDown={(e) => {
                  e.preventDefault();
                  alElegir(q, q);
                }}
              >
                Usar «{q}» por su nombre
              </button>
            </div>
          ),
        }}
      />
    );
  }

  function agregarModelo(clave: string, label: string) {
    if (lleno || !clave.trim()) return;
    setLista((l) => [...l, { id: nuevoIdColumna(), label: label.trim().slice(0, 40) || clave.trim().slice(0, 40), fuente: "modelo", clave: clave.trim() }]);
    setClaveSelector((k) => k + 1);
  }

  function agregar() {
    if (lleno) return;
    if (fuente === "propiedad") {
      const a = atributos?.find((x) => x.id === atributo);
      if (!a) return;
      setLista([...lista, { id: nuevoIdColumna(), label: a.title, fuente, clave: a.id }]);
      setAtributo("");
    } else if (fuente === "ifcguid") {
      setLista([...lista, { id: nuevoIdColumna(), label: "ID (IFCGUID)", fuente, clave: "" }]);
    }
  }

  /** Moves one of the project's own columns (the fixed model data stay first). */
  function mover(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= propias.length) return;
    const copia = [...propias];
    [copia[i], copia[j]] = [copia[j], copia[i]];
    setLista([...fijas, ...copia]);
  }

  async function guardar(valor: ColumnaMemoria[]) {
    setBusy(true);
    onError("");
    try {
      onSaved(await api.updateConfig({ memoriaColumnas: valor }));
    } catch (err) {
      onError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function leer() {
    if (!visor) return;
    cancelar.current = false;
    setLeyendo("Preparando la lectura...");
    onError("");
    try {
      const r = await leerCamposModelos(visor, { completo, onProgress: setLeyendo, cancelado: () => cancelar.current });
      if (!r) return;
      setLeyendo("Guardando...");
      await api.guardarCamposModelo(r);
      await cargar();
    } catch (err) {
      onError(message(err));
    } finally {
      setLeyendo("");
    }
  }

  async function actualizarTodas() {
    if (!onActualizarMemoria) return;
    setActualizando(true);
    setAviso("");
    onError("");
    try {
      await onActualizarMemoria();
      setAviso(visor ? "" : "Abriendo el visor 3D: abre el panel Presupuesto y la actualización empieza sola.");
    } catch (err) {
      onError(message(err));
    } finally {
      setActualizando(false);
    }
  }

  const origen = (c: ColumnaMemoria) => (c.fuente === "modelo" ? `Modelo: ${c.clave}` : c.fuente === "propiedad" ? "App Propiedades" : "IFCGUID del elemento");

  // One fixed model datum: where it is read from, and (for who may edit) the property to read instead.
  const filaFija = (c: ColumnaMemoria) => {
    const elegida = c.clave !== claveDeFabrica(c.id);
    return (
        <li key={c.id} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <strong style={{ width: 150, fontSize: 14, fontWeight: 600 }}>{c.label}</strong>
          <span style={{ fontSize: 12.5, color: c.id === "bim-unidad" && !c.clave ? "#7a5300" : "var(--tc-gray-500)", flex: "1 1 200px" }}>{origenFija(c)}</span>
          {puedeEditar && c.id !== "bim-clase" && (
            <>
              <button type="button" style={textBtn} aria-expanded={eligiendo === c.id} onClick={() => setEligiendo(eligiendo === c.id ? null : c.id)}>
                {eligiendo === c.id ? "Cerrar" : c.id === "bim-unidad" && !c.clave ? "Elegir propiedad" : "Cambiar"}
              </button>
              {elegida && (
                <button type="button" style={textBtn} onClick={() => ponerClave(c.id, "")} title={c.id === "bim-unidad" ? "No leer la unidad estructural" : "Volver a la búsqueda automática"}>
                  {c.id === "bim-unidad" ? "Quitar" : "Automático"}
                </button>
              )}
            </>
          )}
          {eligiendo === c.id && (
            <div style={{ flexBasis: "100%", paddingLeft: 156 }}>
              {selectorCampo(`fija-${c.id}`, (clave) => ponerClave(c.id, clave), c.id === "bim-unidad" ? "Busca la propiedad (p. ej. Torre, Bloque, Etapa)..." : c.id === "bim-codigo" ? "Busca la propiedad (p. ej. Marca, Mark)..." : undefined, true)}
            </div>
          )}
        </li>
    );
  };
  const listaFijas: CSSProperties = { margin: "0 0 12px", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 };

  return (
    <section>
      <h3 style={h3}>Columnas de la memoria de cantidades</h3>
      <p style={p}>
        Los datos que se ven de cada elemento en la memoria de cantidades de una partida. El nivel, la unidad estructural, la clase IFC y el material se
        leen siempre del modelo, para agrupar y sumar los elementos, y el código y el tipo, para nombrar cada uno; además puede agregar hasta{" "}
        {MAX_COLUMNAS_MEMORIA} columnas propias. Los datos del modelo se leen cuando los elementos se asocian en el visor; después de cambiar las columnas, use
        «Actualizar la memoria de todas las partidas». Los de Propiedades se ven siempre al día.
      </p>

      <h4 style={h4}>Datos para agrupar</h4>
      <ul style={listaFijas}>{fijas.filter((c) => !esDatoDelElemento(c.id)).map(filaFija)}</ul>
      <h4 style={h4}>Datos del elemento</h4>
      <p style={{ ...p, marginTop: -4 }}>Nombran cada elemento en la memoria (su código y lo que es); no sirven para agrupar.</p>
      <ul style={listaFijas}>{fijas.filter((c) => esDatoDelElemento(c.id)).map(filaFija)}</ul>

      <h4 style={h4}>Otras columnas (hasta {MAX_COLUMNAS_MEMORIA})</h4>
      <ol style={{ margin: "0 0 10px", padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
        {propias.map((c, i) => (
          <li key={c.id} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ width: 20, color: "var(--tc-gray-500)", textAlign: "right" }}>{i + 1}</span>
            <input
              value={c.label}
              maxLength={40}
              readOnly={!puedeEditar}
              onChange={(e) => setLista(lista.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)))}
              style={{ ...baseInput, width: 190, fontSize: 14 }}
              aria-label={`Título de la columna ${i + 1}`}
            />
            <span style={{ fontSize: 12.5, color: "var(--tc-gray-500)", flex: "1 1 160px" }}>{origen(c)}</span>
            {puedeEditar && (
              <>
                <button type="button" style={miniBtn} onClick={() => mover(i, -1)} disabled={i === 0} aria-label="Subir la columna">
                  ↑
                </button>
                <button type="button" style={miniBtn} onClick={() => mover(i, 1)} disabled={i === propias.length - 1} aria-label="Bajar la columna">
                  ↓
                </button>
                <button type="button" style={{ ...miniBtn, color: "#8a1c14" }} onClick={() => setLista(lista.filter((x) => x.id !== c.id))} aria-label="Quitar la columna">
                  ✕
                </button>
              </>
            )}
          </li>
        ))}
        {propias.length === 0 && <li style={{ fontSize: 13, color: "var(--tc-gray-500)" }}>Sin columnas propias: la memoria muestra los datos para agrupar, la cantidad y el valor.</li>}
      </ol>

      {puedeEditar && (
        <>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "flex-start" }}>
            <select value={fuente} onChange={(e) => setFuente(e.target.value as ColumnaMemoria["fuente"])} style={{ ...baseInput, fontSize: 14 }} aria-label="Origen de la nueva columna">
              <option value="modelo">Propiedad del modelo</option>
              <option value="propiedad">Atributo de la app Propiedades</option>
              <option value="ifcguid">ID del elemento (IFCGUID)</option>
            </select>
            {fuente === "modelo" && !lleno && selectorCampo(`nueva-${claveSelector}`, agregarModelo)}
            {fuente === "propiedad" && (
              <select value={atributo} onChange={(e) => setAtributo(e.target.value)} style={{ ...baseInput, fontSize: 14, minWidth: 220 }} aria-label="Atributo de Propiedades">
                <option value="">{atributos === null ? "Cargando..." : atributos.length ? "Elige un atributo..." : "No hay atributos en Propiedades"}</option>
                {(atributos ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            )}
            {fuente !== "modelo" && (
              <button type="button" style={secondary} onClick={agregar} disabled={lleno || (fuente === "propiedad" && !atributo)}>
                + Agregar columna
              </button>
            )}
            {lleno && <span style={{ fontSize: 12.5, color: "#7a5300", alignSelf: "center" }}>Máximo {MAX_COLUMNAS_MEMORIA} columnas propias.</span>}
          </div>

          {fuente === "modelo" && (
            <div style={{ margin: "8px 0 0", fontSize: 12.5, color: "var(--tc-gray-500)", lineHeight: 1.5 }}>
              {modelo ? (
                <>
                  {campos.length.toLocaleString("es")} propiedades leídas de {modelo.modelos.join(", ") || "los modelos"} el {fecha(modelo.leido)}
                  {modelo.leidoPor ? ` por ${modelo.leidoPor}` : ""}.
                </>
              ) : (
                <>Todavía no se leyeron las propiedades de los modelos.</>
              )}{" "}
              {visor ? (
                <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                  <label style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                    <input type="checkbox" checked={completo} disabled={!!leyendo} onChange={(e) => setCompleto(e.target.checked)} />
                    Leer todos los elementos (más lento; la lectura rápida usa una muestra y puede no ver propiedades poco comunes)
                  </label>
                  {leyendo ? (
                    <>
                      <span>{leyendo}</span>
                      <button type="button" style={secondary} onClick={() => (cancelar.current = true)}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <button type="button" style={secondary} onClick={leer}>
                      Leer las propiedades de los modelos cargados
                    </button>
                  )}
                </span>
              ) : (
                <>Para verlas aquí, abre el panel Presupuesto del visor 3D con los modelos cargados y pulsa «Columnas» → «Leer las propiedades de los modelos cargados».</>
              )}
            </div>
          )}

          <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" style={acceptButton} disabled={busy || !cambio} onClick={() => guardar(lista)}>
              Guardar columnas
            </button>
            <button
              type="button"
              style={secondary}
              disabled={busy}
              onClick={() => setLista(columnasMemoria([]))}
              title="Deja solo los datos automáticos del modelo (nivel, clase IFC, material, código y elemento), sin unidad estructural ni columnas propias"
            >
              Restablecer las de fábrica
            </button>
            {onActualizarMemoria && (
              <button
                type="button"
                style={{ ...secondary, borderColor: "var(--tc-blue-700)", fontWeight: 600 }}
                disabled={busy || actualizando || cambio}
                onClick={actualizarTodas}
                title={cambio ? "Guarda las columnas primero" : "Lee del modelo los datos de las columnas en todas las partidas que ya tienen elementos asociados"}
              >
                {actualizando ? "Preparando..." : "Actualizar la memoria de todas las partidas"}
              </button>
            )}
          </div>
          {onActualizarMemoria && (
            <p style={{ margin: "8px 0 0", fontSize: 12.5, color: "var(--tc-gray-500)", lineHeight: 1.5 }}>
              {visor
                ? "Lee los modelos asociados al presupuesto (carga los que falten y los descarga al terminar) y guarda los datos de las columnas en cada elemento."
                : "Los modelos solo se pueden leer en el visor 3D: esto lo abre, y su panel Presupuesto lee todos los modelos asociados al presupuesto (carga los que falten y los descarga al terminar). Guarda el presupuesto antes."}
            </p>
          )}
          {aviso && <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--tc-blue-800)" }}>{aviso}</p>}
        </>
      )}
    </section>
  );
}

const secondary: CSSProperties = {
  border: "1px solid var(--tc-blue-500)",
  background: "var(--tc-white)",
  color: "var(--tc-blue-700)",
  borderRadius: 4,
  padding: "6px 12px",
  fontSize: 13.5,
  cursor: "pointer",
  fontFamily: "inherit",
};
const miniBtn: CSSProperties = { border: "1px solid var(--tc-gray-300)", background: "#fff", borderRadius: 4, width: 30, height: 30, cursor: "pointer", fontFamily: "inherit" };
const h3: CSSProperties = { margin: "0 0 6px", fontSize: 15.5, color: "var(--tc-blue-900)" };
const h4: CSSProperties = { margin: "0 0 6px", fontSize: 13.5, color: "var(--tc-blue-900)", textTransform: "uppercase", letterSpacing: 0.3 };
const textBtn: CSSProperties = { border: "1px solid var(--tc-gray-300)", background: "#fff", borderRadius: 4, padding: "4px 10px", fontSize: 13, cursor: "pointer", fontFamily: "inherit" };
const p: CSSProperties = { margin: "0 0 8px", fontSize: 14, lineHeight: 1.5 };
const floating: CSSProperties = { display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid #8899b3", boxShadow: "0 6px 18px rgba(0,0,0,0.2)", padding: "6px 8px", whiteSpace: "nowrap" };
const floatingBtn: CSSProperties = { border: "1px solid #444", background: "#f0f0f0", borderRadius: 3, padding: "4px 10px", fontSize: 13.5, cursor: "pointer", fontFamily: "inherit" };

/** The memoria's columns in a dialog of their own (from the memoria de cantidades screen). */
export function ColumnasMemoriaDialogo({
  api,
  estado,
  onActualizarMemoria,
  onClose,
  onSaved,
}: {
  api: PresupuestoApi;
  estado: EstadoResponse;
  onActualizarMemoria?: () => Promise<void>;
  onClose: () => void;
  onSaved: (estado: EstadoResponse) => void;
}) {
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  return (
    <Modal title="Configurar columnas de la memoria" onClose={onClose} width={820}>
      <div style={{ padding: "14px 18px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
        {error && <Notice kind="error">{error}</Notice>}
        {ok && <Notice kind="info">{ok}</Notice>}
        <ColumnasMemoria
          columnas={estado.config.memoriaColumnas}
          api={api}
          puedeEditar={estado.canEdit}
          onActualizarMemoria={onActualizarMemoria}
          onSaved={(next) => {
            setError("");
            setOk("Columnas de la memoria de cantidades guardadas.");
            onSaved(next);
          }}
          onError={(texto) => {
            setOk("");
            setError(texto);
          }}
        />
      </div>
    </Modal>
  );
}
