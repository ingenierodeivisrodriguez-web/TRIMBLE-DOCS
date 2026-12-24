import type { Columna, FilaTabla, Tabla } from "./excel";
import { fmt, fmtCantidad } from "./format";
import { desgloseMemoria, ID_CODIGO, ID_ELEMENTO, SIN_DATO_MEMORIA } from "./memoria";
import { arbolMemoria, comoSeMide, filasDeMemoria, sumaDePartes, valorComun, type ElementoDeMemoria } from "./memoriaVista";
import { formulaLinea, parcialLinea, sumaLineas } from "./metradoManual";
import type { ColumnaMemoria, LineaMetrado, Medicion } from "./types";

/** What the memoria screen shows of a partida, to export it. */
export interface MemoriaExportable {
  numero: string;
  descripcion: string;
  unidad: string;
  /** The partida's metrado in the WBS: what the memoria ends in. */
  metrado: number;
  /** Whether that metrado is its elements plus its manual lines (else it is typed by hand). */
  delModelo: boolean;
  medicion: Pick<Medicion, "campo" | "campoLabel" | "formula"> | null;
  columnas: ColumnaMemoria[];
  /** The grouping chosen on screen (column ids, outermost first). */
  criterios: string[];
  elementos: ElementoDeMemoria[];
  lineas: LineaMetrado[];
}

const plural = (n: number, uno: string, varios: string) => `${n.toLocaleString("en-US")} ${n === 1 ? uno : varios}`;

/** A line's N.º de veces as the «Cant.» column shows it (1 when empty). */
export function vecesLinea(l: Pick<LineaMetrado, "veces">): string {
  const v = l.veces ?? 1;
  return `${Number.isInteger(v) ? v.toLocaleString("en-US") : fmtCantidad(v)} und`;
}

/**
 * The partida's memoria de cantidades as a table: for Excel element by element, with each
 * one's IFCGUID; for PDF with equal elements in one row. The same groups and subtotals as
 * the screen (in the order chosen there), then the manual metrado lines and, when the
 * quantity is typed by hand, the adjustment, ending in the partida's metrado. The screen's
 * filters don't apply: the export is always the whole memoria.
 */
export function tablaMemoria(d: MemoriaExportable, { detallada }: { detallada: boolean }): Tabla {
  const und = d.unidad.trim();
  const porId = new Map(d.columnas.map((c) => [c.id, c]));
  const etiqueta = (id: string) => porId.get(id)?.label ?? id;
  // The screen's own data columns: neither the code, the element nor the class (they have theirs), nor what groups.
  const datoCols = d.columnas.filter(
    (c) =>
      c.id !== ID_CODIGO &&
      c.id !== ID_ELEMENTO &&
      c.id !== "bim-clase" &&
      c.fuente !== "ifcguid" &&
      !d.criterios.includes(c.id) &&
      !(c.id === "bim-unidad" && !c.clave.trim())
  );
  const dato = (e: ElementoDeMemoria, id: string) => (e.memoria?.[id] ?? "").trim();
  const mide = comoSeMide(d.medicion);
  const manual = d.delModelo ? sumaLineas(d.lineas) : null;
  const total = desgloseMemoria(d.elementos, null, { valor: d.metrado, delModelo: d.delModelo, manual });

  const columnas: Columna[] = [
    // The PDF joins equal elements, so its codes are ranges («COL-101 a COL-103»).
    { header: "Código", width: detallada ? 14 : 20 },
    { header: "Elemento / grupo", width: 46 },
    { header: "Clase IFC", width: 14 },
    ...datoCols.map((c) => ({ header: c.label, width: 16 })),
    ...(detallada ? [{ header: "IFCGUID", width: 25 }] : []),
    { header: "Cant.", width: 10, align: "right" as const },
    { header: "Fórmula de cálculo", width: 24 },
    { header: `Parcial${und ? ` (${und})` : ""}`, width: 13, cantidad: true },
    { header: `Subtotal${und ? ` (${und})` : ""}`, width: 13, cantidad: true },
    { header: "Origen", width: 14 },
  ];
  interface Celdas {
    codigo?: string;
    nombre: string;
    clase?: string;
    datos?: string[];
    guid?: string;
    cant?: string;
    formula?: string;
    parcial?: number | null;
    subtotal?: number | null;
    origen?: string;
  }
  // Empty cells stay empty (null): in Excel a long group label runs over them, as on screen.
  const txt = (s: string | undefined) => (s ? s : null);
  const fila = (c: Celdas, extra: Omit<FilaTabla, "celdas"> = {}): FilaTabla => ({
    celdas: [
      txt(c.codigo),
      c.nombre,
      txt(c.clase),
      ...(c.datos ?? datoCols.map(() => "")).map(txt),
      ...(detallada ? [txt(c.guid)] : []),
      txt(c.cant),
      txt(c.formula),
      c.parcial ?? null,
      c.subtotal ?? null,
      txt(c.origen),
    ],
    ...extra,
  });

  const filas: FilaTabla[] = [];
  const arbol = arbolMemoria(d.elementos, d.criterios, !detallada);
  for (const { nodo: n } of filasDeMemoria(arbol, new Set(), new Set())) {
    if (n.tipo === "grupo") {
      filas.push(
        fila(
          {
            nombre: `${n.partes.map((p) => `${etiqueta(p.columna)}: ${p.valor || SIN_DATO_MEMORIA}`).join(" > ")} (${plural(n.elementos, "elemento", "elementos")})`,
            cant: `${n.elementos.toLocaleString("en-US")} und`,
            formula: sumaDePartes(n.hijos.map((h) => h.cantidad)),
            subtotal: n.cantidad,
          },
          { negrita: true, nivel: n.nivel }
        )
      );
    } else if (n.tipo === "iguales") {
      const hijos = n.hijos.map((h) => h.e);
      filas.push(
        fila(
          {
            codigo: n.codigos,
            nombre: `${n.etiqueta} (${n.elementos.toLocaleString("en-US")} und)`,
            clase: valorComun(hijos, "bim-clase") ?? "Varias",
            datos: datoCols.map((c) => valorComun(hijos, c.id) ?? "Varios"),
            cant: `${n.elementos.toLocaleString("en-US")} und`,
            formula: n.unitaria === null ? "" : `${fmtCantidad(n.unitaria)} × ${n.elementos.toLocaleString("en-US")}`,
            parcial: n.unitaria,
            subtotal: n.cantidad,
            origen: "Modelo 3D",
          },
          { nivel: n.nivel }
        )
      );
    } else {
      const e = n.e;
      const codigo = dato(e, ID_CODIGO);
      const nombre = dato(e, ID_ELEMENTO);
      filas.push(
        fila(
          {
            codigo,
            nombre: nombre || (codigo ? "" : e.ifcGuid),
            clase: dato(e, "bim-clase"),
            datos: datoCols.map((c) => dato(e, c.id)),
            guid: e.ifcGuid,
            cant: "1 und",
            formula: mide.corto,
            parcial: e.cantidad,
            subtotal: e.cantidad,
            origen: e.cantidad === null ? "Sin cantidad" : "Modelo 3D",
          },
          { nivel: n.nivel }
        )
      );
    }
  }

  if (d.lineas.length) {
    filas.push(
      fila(
        {
          nombre: `Metrado manual (${plural(d.lineas.length, "línea", "líneas")})${d.delModelo ? "" : ": no suma, la partida está en metrado escrito"}`,
          subtotal: manual,
          origen: "Manual",
        },
        { negrita: true, nivel: 0 }
      )
    );
    for (const l of d.lineas) {
      const parcial = parcialLinea(l);
      filas.push(
        fila(
          {
            nombre: `${l.descripcion}${l.ubicacion ? ` · ${l.ubicacion}` : ""}`,
            cant: vecesLinea(l),
            formula: formulaLinea(l),
            parcial,
            subtotal: parcial,
            origen: d.delModelo ? "Manual" : "Manual (no suma)",
          },
          { nivel: 1 }
        )
      );
    }
  }
  if (total.ajuste !== null) {
    filas.push(
      fila({
        nombre: "Ajuste manual: metrado escrito a mano en la partida, frente a lo que suman sus elementos",
        formula: `${fmt(d.metrado)} − ${fmt(total.suma ?? 0)}`,
        parcial: total.ajuste,
        subtotal: total.ajuste,
        origen: "Manual",
      })
    );
  }
  const cuenta = [plural(d.elementos.length, "elemento", "elementos"), ...(d.lineas.length && d.delModelo ? [plural(d.lineas.length, "línea manual", "líneas manuales")] : [])];
  filas.push(fila({ nombre: `TOTAL CONSOLIDADO (${cuenta.join(" y ")})`, subtotal: d.metrado }, { negrita: true }));

  const subtitulo = [
    `Ítem ${d.numero}`,
    `${fmt(d.metrado)}${und ? ` ${und}` : ""}`,
    cuenta.join(" y "),
    d.delModelo ? `se mide con ${mide.corto}` : "metrado escrito a mano",
    d.criterios.length ? `agrupado por ${d.criterios.map(etiqueta).join(" > ")}` : "sin agrupar",
  ].join(" · ");
  return { titulo: `Memoria de cantidades: ${d.descripcion}`, subtitulo, hoja: `Memoria ${d.numero}`, columnas, filas, desbordar: true };
}
