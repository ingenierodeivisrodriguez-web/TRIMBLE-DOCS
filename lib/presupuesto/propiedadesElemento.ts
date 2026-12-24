// The «Propiedades» card of the budget panel: every property set of one model
// element, as the loaded version gives it, grouped and searchable. Read-only:
// nothing here writes to Trimble (the owner's rule: values live in Supabase).
import { buildDataset, type Field, type ObjectRecord, type RawObject } from "../graficos/modelData";

export interface FilaPropiedad {
  nombre: string;
  valor: string;
  /** Numbers are right-aligned in tabular figures. */
  numero: boolean;
}

export interface GrupoPropiedades {
  nombre: string;
  filas: FilaPropiedad[];
}

export interface FichaElemento {
  nombre: string;
  clase: string;
  modelo: string;
  ifcGuid: string | null;
  grupos: GrupoPropiedades[];
  /** Its values as numbers with their fields: what is worked out from them (the cubicación, the memoria's data). */
  datos?: { campos: Map<string, Field>; registro: ObjectRecord };
}

const NUM = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });

/** "2026-12-17" -> "17-12-2026" (visible dates are always DD-MM-AAAA). */
const fechaVisible = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
};

/** One element's properties, grouped by property set in the model's order. */
export function fichaDeElemento(raw: RawObject, modelo: string, ifcGuid: string | null): FichaElemento {
  const ds = buildDataset("m", modelo, [raw]);
  const rec = ds.records[0];
  const grupos = new Map<string, FilaPropiedad[]>();
  for (const [key, valor] of Object.entries(rec?.values ?? {})) {
    if (key.startsWith("@")) continue; // model, class, name and type go in the header
    const f = ds.fields.get(key);
    if (!f) continue;
    const texto =
      f.kind === "number" && typeof valor === "number"
        ? `${NUM.format(valor)}${f.unit ? ` ${f.unit}` : ""}`
        : f.kind === "date"
          ? fechaVisible(String(valor))
          : String(valor);
    const filas = grupos.get(f.group) ?? [];
    filas.push({ nombre: f.label, valor: texto, numero: f.kind === "number" });
    grupos.set(f.group, filas);
  }
  return {
    nombre: raw.product?.name?.trim() || "(sin nombre)",
    clase: raw.class?.trim() || "",
    modelo,
    ifcGuid: ifcGuid ?? rec?.ifcGuid ?? null,
    grupos: [...grupos].map(([nombre, filas]) => ({ nombre, filas })),
    datos: rec ? { campos: ds.fields, registro: rec } : undefined,
  };
}

const plano = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * «Filtrar parámetro…»: keeps the properties whose name or value contains the
 * text (accents and case ignored); a group whose name matches keeps them all.
 */
export function filtrarFicha(grupos: GrupoPropiedades[], texto: string): GrupoPropiedades[] {
  const q = plano(texto.trim());
  if (!q) return grupos;
  const out: GrupoPropiedades[] = [];
  for (const g of grupos) {
    if (plano(g.nombre).includes(q)) {
      out.push(g);
      continue;
    }
    const filas = g.filas.filter((f) => plano(f.nombre).includes(q) || plano(f.valor).includes(q));
    if (filas.length) out.push({ nombre: g.nombre, filas });
  }
  return out;
}
