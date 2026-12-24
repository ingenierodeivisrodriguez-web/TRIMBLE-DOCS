// What the "Visor 3D de Auditoría" shows from an audit: which objects go in
// each color of the legend, the checklist of the selected object (what fails
// first) and the texts of a requirement and of a correction request.
import { ESTADOS, MOTIVOS_FALLA, type Auditado, type RefObjeto, type RevisionParametro } from "./auditoria";
import { claveObjeto, type ModeloLeido, type ObjetoModelo } from "./clasificacion";
import type { Exigencia } from "./ndi";
import { describirRegla, leerBooleano, leerNumero } from "./reglas";
import { TIPOS_DATO, type EstadoObjeto, type Parametro } from "./types";

export type ColorAuditoria = EstadoObjeto | "sin_requisito" | "sin_clasificar";

/** The legend, in order. Two grays: what isn't asked for (light) and what no rule recognizes, which does need fixing (dark). */
export const LEYENDA: { id: ColorAuditoria; nombre: string; color: string; ayuda: string }[] = [
  { id: "cumple", nombre: "Cumple", color: ESTADOS.cumple.color, ayuda: "Tiene todos sus parámetros obligatorios" },
  { id: "parcial", nombre: "Advertencia", color: ESTADOS.parcial.color, ayuda: "Le falta algún parámetro obligatorio, pero llega al umbral del amarillo (⚙ Configuración)" },
  { id: "no_cumple", nombre: "No cumple", color: ESTADOS.no_cumple.color, ayuda: "Cumple menos parámetros obligatorios que el umbral del amarillo" },
  { id: "sin_requisito", nombre: "Sin requisito", color: "#c3c8ce", ayuda: "No se le exige información en esta etapa, o su disciplina quedó fuera de esta auditoría" },
  { id: "sin_clasificar", nombre: "Sin clasificar", color: "#6a737e", ayuda: "Ninguna regla lo reconoce: se corrige en el panel Requisitos BIM del visor 3D de Trimble Connect" },
];

/** Object ids by viewer model, as the viewer's selectors take them. */
export type PorModelo = Map<string, number[]>;

export function objetosPorColor(a: Auditado): Record<ColorAuditoria, { cantidad: number; porModelo: PorModelo }> {
  const grupo = () => ({ cantidad: 0, porModelo: new Map() as PorModelo });
  const r = { cumple: grupo(), parcial: grupo(), no_cumple: grupo(), sin_requisito: grupo(), sin_clasificar: grupo() };
  const agregar = (id: ColorAuditoria, o: RefObjeto) => {
    const { porModelo } = r[id];
    const lista = porModelo.get(o.viewerModelId);
    if (lista) lista.push(o.runtimeId);
    else porModelo.set(o.viewerModelId, [o.runtimeId]);
    r[id].cantidad++;
  };
  for (const o of a.detalle.values()) agregar(o.estado, o);
  for (const o of a.noRequeridos) agregar("sin_requisito", o);
  for (const o of a.sinClasificar) agregar("sin_clasificar", o);
  return r;
}

export type SeleccionVisor = { modelId: string; objectRuntimeIds?: number[] }[];

/** The first selected object that was read, and how many are selected; null when none of them was. */
export function objetoSeleccionado(seleccion: SeleccionVisor, modelos: ModeloLeido[]): { clave: string; modelo: ModeloLeido; objeto: ObjetoModelo; total: number } | null {
  const total = seleccion.reduce((n, g) => n + (g.objectRuntimeIds?.length ?? 0), 0);
  for (const g of seleccion) {
    const modelo = modelos.find((m) => m.viewerModelId === g.modelId || m.fileId === g.modelId);
    if (!modelo) continue;
    const ids = new Set(g.objectRuntimeIds ?? []);
    const objeto = modelo.objetos.find((o) => ids.has(o.runtimeId));
    if (objeto) return { clave: claveObjeto(modelo.fileId, objeto.runtimeId), modelo, objeto, total };
  }
  return null;
}

export type TipoRevision = "mal" | "advertencia" | "excepcion" | "ok";

const ORDEN: TipoRevision[] = ["mal", "advertencia", "excepcion", "ok"];

/** An optional parameter that isn't met is a warning: it doesn't lower the percentage. */
export function tipoRevision(r: Pick<RevisionParametro, "estado" | "obligatorio">): TipoRevision {
  if (r.estado === "ok") return "ok";
  if (r.estado === "aceptado") return "excepcion";
  return r.obligatorio ? "mal" : "advertencia";
}

/** What fails first; within each kind, the order of the requirements. */
export function listaVerificacion(revisiones: RevisionParametro[]): { tipo: TipoRevision; revision: RevisionParametro }[] {
  const lista = revisiones.map((revision) => ({ tipo: tipoRevision(revision), revision }));
  return ORDEN.flatMap((t) => lista.filter((x) => x.tipo === t));
}

/** A value as people read it: "2,6 m", "Sí". */
export function valorLegible(valor: string, p: Pick<Parametro, "tipoDato" | "unidad"> | undefined): string {
  if (p?.tipoDato === "numero") {
    const n = leerNumero(valor);
    if (n !== null) return `${n.toLocaleString("es", { maximumFractionDigits: 4 })}${p.unidad ? ` ${p.unidad}` : ""}`;
  }
  if (p?.tipoDato === "booleano") {
    const b = leerBooleano(valor);
    if (b !== null) return b ? "Sí" : "No";
  }
  return valor;
}

/** Why it fails, under the parameter's name. */
export function textoFalla(r: RevisionParametro): string {
  if (r.estado === "ok" || r.estado === "aceptado") return "";
  const motivo = MOTIVOS_FALLA[r.estado];
  // Missing or empty: the detail would only repeat it.
  const sobra = r.estado === "falta" || (r.estado === "sin_llenar" && !r.valor.trim());
  return sobra || !r.detalle ? motivo : `${motivo}: ${r.detalle}`;
}

/** "Número, m · ≥ 1 h", "Sí / No", "Uno de: A, B": what a value must be. */
export function textoExigencia(p: Pick<Parametro, "tipoDato" | "unidad" | "valoresPermitidos">, regla: Exigencia["regla"]): string {
  const condicion = describirRegla(regla, p.unidad);
  const lista = p.valoresPermitidos.length ? `uno de: ${p.valoresPermitidos.slice(0, 8).join(", ")}${p.valoresPermitidos.length > 8 ? "…" : ""}` : "";
  const base = p.tipoDato === "lista" && lista ? lista[0].toUpperCase() + lista.slice(1) : `${TIPOS_DATO[p.tipoDato]}${p.unidad ? `, ${p.unidad}` : ""}${lista ? ` · ${lista}` : ""}`;
  return condicion ? `${base} · ${condicion}` : base;
}

/** The first draft of "Qué corregir"; the person can change it. */
export function textoCorreccion(r: RevisionParametro, elemento: string, exigencia: string): string {
  const que = `«${r.nombre}» (${exigencia})`;
  if (r.estado === "modelado") return `Revisar cómo se modeló o exportó este objeto (${elemento}): no trae ${que}. Volver a publicar el modelo.`;
  if (r.estado === "valor") return `Corregir ${que} en este objeto (${elemento})${r.detalle ? `: ${r.detalle}` : "."} Volver a publicar el modelo.`;
  return `${r.estado === "sin_llenar" ? "Llenar" : "Agregar"} ${que} en este objeto (${elemento}) y volver a publicar el modelo.`;
}
