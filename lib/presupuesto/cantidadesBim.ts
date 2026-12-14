// Fase A of the realistic schedule: each partida's quantity from the BIM model.
// For every partida with linked elements, which numeric property measures it
// (the one it already uses, or the one its unit suggests: m³ volume, m² area,
// m length, und count), each element's value, the total, and how it compares
// with what is stored now. Nothing is written here: a person confirms.
import type { ModelDataset, ObjectRecord } from "../graficos/modelData";
import { etiquetaFormula, medir } from "./actividadElementos";
import { camposMedibles, etiquetaCampo, sugerirCampo, type CampoMedible } from "./medicion";
import { CONTEO, FORMULA, type FormulaMedicion, type Medicion, type Memoria } from "./types";

/** A link of an element to a partida as the budget stores it. */
export interface AsociadoBim {
  ifcGuid: string;
  itemId: string;
  cantidad: number | null;
  modelId?: string;
  memoria?: Memoria | null;
}

export interface CantidadPartida {
  itemId: string;
  unidad: string;
  /** The property that measures it (CONTEO: counting; null: none fits). */
  campo: string | null;
  /** The formula, when campo is FORMULA. */
  formula: FormulaMedicion | null;
  campoLabel: string;
  /** Where the property came from. */
  origen: "guardada" | "sugerida" | "elegida" | "ninguna";
  /** The properties its elements have (to choose another). */
  campos: CampoMedible[];
  elementos: number;
  /** Elements that have the property (the rest count 0). */
  conValor: number;
  /** Total from the model with this property (null: no property). */
  total: number | null;
  /** What the budget gets from its elements now (null: it isn't measured from the model). */
  actual: number | null;
  /** Elements whose stored quantity would change. */
  cambian: number;
  /** Each element's new quantity (to save). */
  valores: { ifcGuid: string; modelId: string | null; cantidad: number | null; memoria: Memoria | null }[];
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * The quantity of each partida from its elements' properties. `registros`:
 * each element's properties by IFCGUID; `elegidos`: a property a person chose
 * for a partida (overrides the stored and the suggested one).
 */
export function cantidadesDelModelo(
  asociados: AsociadoBim[],
  registros: Map<string, ObjectRecord>,
  datasets: ModelDataset[],
  partidas: { id: string; unidad: string }[],
  mediciones: Medicion[],
  elegidos: Record<string, string | null> = {},
  /** A formula a person wrote for a partida (with elegidos = FORMULA). */
  formulas: Record<string, FormulaMedicion> = {}
): CantidadPartida[] {
  const medicionDe = new Map(mediciones.map((m) => [m.itemId, m]));
  const porPartida = new Map<string, AsociadoBim[]>();
  for (const a of asociados) porPartida.set(a.itemId, [...(porPartida.get(a.itemId) ?? []), a]);
  const out: CantidadPartida[] = [];
  for (const p of partidas) {
    const lista = porPartida.get(p.id);
    if (!lista?.length) continue;
    const guids = new Set(lista.map((a) => a.ifcGuid));
    // The properties of just these elements, with how many carry each.
    const propios = datasets.map((d) => {
      const coverage = new Map<string, number>();
      for (const rec of d.records) {
        if (!rec.ifcGuid || !guids.has(rec.ifcGuid)) continue;
        for (const k of Object.keys(rec.values)) coverage.set(k, (coverage.get(k) ?? 0) + 1);
      }
      return { ...d, coverage };
    });
    const campos = camposMedibles(propios).filter((c) => c.count > 0);
    const guardada = medicionDe.get(p.id);
    let campo: string | null;
    let origen: CantidadPartida["origen"];
    if (p.id in elegidos) {
      campo = elegidos[p.id];
      origen = campo ? "elegida" : "ninguna";
    } else if (guardada?.campo) {
      campo = guardada.campo;
      origen = "guardada";
    } else {
      campo = sugerirCampo(p.unidad, campos);
      origen = campo ? "sugerida" : "ninguna";
    }
    const formula = campo === FORMULA ? formulas[p.id] ?? guardada?.formula ?? null : null;
    let total = 0;
    let conValor = 0;
    let cambian = 0;
    const valores = lista.map((a) => {
      const v = medir(registros.get(a.ifcGuid), campo, formula);
      const cantidad = v === null ? null : r4(v);
      if (cantidad !== null) {
        total += cantidad;
        conValor++;
      }
      if ((a.cantidad ?? null) !== cantidad && !(a.cantidad !== null && cantidad !== null && Math.abs(a.cantidad - cantidad) < 1e-4)) cambian++;
      return { ifcGuid: a.ifcGuid, modelId: a.modelId ?? null, cantidad, memoria: a.memoria ?? null };
    });
    const actual = guardada?.campo ? (guardada.campo === CONTEO ? lista.length : r4(lista.reduce((s, a) => s + (a.cantidad ?? 0), 0))) : null;
    out.push({
      itemId: p.id,
      unidad: p.unidad,
      campo,
      formula,
      campoLabel: formula ? etiquetaFormula(formula, campos) : etiquetaCampo(campo, campos, guardada?.campo === campo ? guardada.campoLabel : undefined),
      origen,
      campos,
      elementos: lista.length,
      conValor,
      total: campo ? r4(total) : null,
      actual,
      cambian: campo ? cambian : 0,
      valores,
    });
  }
  return out;
}
