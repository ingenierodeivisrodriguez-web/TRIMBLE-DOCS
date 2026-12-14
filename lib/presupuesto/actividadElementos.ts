// The link activity · elements · partida of the re-engineered schedule.
// An activity builds some model elements (by IFCGUID); a partida measures
// its elements. So the part of a partida an activity does is the quantity of
// the partida's elements that are in the activity over the partida's total.
// Activities without elements keep the % a person typed (both ways coexist).
// Also the quantity formula of a partida over each element's data.
import type { ObjectRecord } from "../graficos/modelData";
import { evaluarFormula, FormulaError } from "./formula";
import { valorDe } from "./medicion";
import { FORMULA, MAX_VARIABLES_FORMULA, type Actividad, type ElementoActividad, type FormulaMedicion } from "./types";

const VARIABLE = /^[A-Z][A-Z0-9_]{0,9}$/;
const NOMBRE = /[A-Za-z_][A-Za-z0-9_]*/g;

/**
 * Checks a partida's quantity formula: variables are letters taking a
 * property each, and the expression only uses those. Throws FormulaError with
 * the reason, in Spanish.
 */
export function revisarFormulaMedicion(value: unknown): FormulaMedicion {
  const o = (value ?? {}) as { expresion?: unknown; variables?: unknown };
  if (typeof o.expresion !== "string" || !o.expresion.trim()) throw new FormulaError("Escribe la fórmula de la cantidad.");
  const expresion = o.expresion.trim();
  if (expresion.length > 200) throw new FormulaError("La fórmula es muy larga (máximo 200 caracteres).");
  if (!o.variables || typeof o.variables !== "object" || Array.isArray(o.variables)) throw new FormulaError("Faltan los datos de la fórmula.");
  const variables: Record<string, string> = {};
  const entradas = Object.entries(o.variables as Record<string, unknown>);
  if (entradas.length > MAX_VARIABLES_FORMULA) throw new FormulaError(`Máximo ${MAX_VARIABLES_FORMULA} datos en una fórmula.`);
  for (const [k, v] of entradas) {
    const nombre = k.toUpperCase();
    if (!VARIABLE.test(nombre)) throw new FormulaError(`«${k}» no sirve como nombre de dato: usa una letra (A, B, C...).`);
    if (typeof v !== "string" || !v || v.length > 300) throw new FormulaError(`El dato ${nombre} no dice de qué propiedad sale.`);
    variables[nombre] = v;
  }
  for (const n of expresion.match(NOMBRE) ?? []) {
    if (!(n.toUpperCase() in variables)) throw new FormulaError(`La fórmula usa ${n}, que no es ninguno de los datos elegidos.`);
  }
  // Syntax: evaluated with every datum = 1 (a literal division by zero is also caught).
  evaluarFormula(expresion, new Map(Object.keys(variables).map((k) => [k, 1])));
  return { expresion, variables };
}

/** An element's quantity by the formula; null when it lacks one of the data or the result isn't a number. */
export function cantidadConFormula(record: ObjectRecord | undefined, f: FormulaMedicion): number | null {
  const valores = new Map<string, number>();
  for (const [k, campo] of Object.entries(f.variables)) {
    const v = valorDe(record, campo);
    if (v === null) return null;
    valores.set(k.toUpperCase(), v);
  }
  try {
    return Math.round(evaluarFormula(f.expresion, valores) * 10000) / 10000;
  } catch {
    return null;
  }
}

/** The part of a partida an activity does, worked out from their elements. */
export interface ParteCalculada {
  actividadId: string;
  partida: string;
  /** % of the partida by the elements. */
  pct: number;
  /** % the activity has now. */
  actual: number;
  /** The activity has the partida but none of its elements. */
  sinElementos: boolean;
}

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * For each activity with elements, each of its partidas' % from the quantities
 * of the partida's elements in it (counted, for partidas measured by count).
 * Activities without elements are left out: their typed % stands.
 */
export function partesPorElementos(
  actividades: Pick<Actividad, "id" | "asignaciones">[],
  elementosActividad: ElementoActividad[],
  elementosPartida: { itemId: string; ifcGuid: string; cantidad: number | null }[],
  porConteo: (itemId: string) => boolean = () => false
): ParteCalculada[] {
  const deActividad = new Map<string, Set<string>>();
  for (const e of elementosActividad) deActividad.set(e.actividadId, (deActividad.get(e.actividadId) ?? new Set()).add(e.ifcGuid));
  const dePartida = new Map<string, Map<string, number>>();
  for (const e of elementosPartida) {
    const m = dePartida.get(e.itemId) ?? new Map<string, number>();
    m.set(e.ifcGuid, porConteo(e.itemId) ? 1 : e.cantidad ?? 0);
    dePartida.set(e.itemId, m);
  }
  const out: ParteCalculada[] = [];
  for (const a of actividades) {
    const guids = deActividad.get(a.id);
    if (!guids?.size) continue;
    for (const asig of a.asignaciones) {
      const m = dePartida.get(asig.partida) ?? new Map<string, number>();
      let total = 0;
      let propia = 0;
      let alguno = false;
      for (const [g, q] of m) {
        total += q;
        if (guids.has(g)) {
          propia += q;
          alguno = true;
        }
      }
      out.push({ actividadId: a.id, partida: asig.partida, pct: total > 0 ? r4((propia / total) * 100) : 0, actual: asig.pct, sinElementos: !alguno });
    }
  }
  return out;
}

/** An element's quantity by the partida's measure: a property, the count, or a formula. */
export function medir(record: ObjectRecord | undefined, campo: string | null, formula?: FormulaMedicion | null): number | null {
  if (campo === FORMULA) return formula && record ? cantidadConFormula(record, formula) : null;
  return valorDe(record, campo);
}

/** How a formula reads on screen: "A - B * 2 (A = Área, B = Área de sección)". */
export function etiquetaFormula(f: FormulaMedicion, campos: { key: string; label: string }[] = []): string {
  const nombre = (k: string) => campos.find((c) => c.key === k)?.label ?? k.split(" · ").pop() ?? k;
  const datos = Object.entries(f.variables).map(([v, k]) => `${v} = ${nombre(k)}`);
  return `Fórmula ${f.expresion} (${datos.join(", ")})`.slice(0, 300);
}

/** The next free variable letter (A, B, C...). */
export function siguienteLetra(usadas: string[]): string | null {
  for (let i = 0; i < 26; i++) {
    const l = String.fromCharCode(65 + i);
    if (!usadas.includes(l)) return l;
  }
  return null;
}
