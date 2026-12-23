// Which rows a table shows a page at a time, and the page buttons under it.

export const FILAS_POR_PAGINA = [10, 25, 50, 100];

export interface Pagina {
  /** The page shown: the one asked for, or the nearest there is. */
  pagina: number;
  paginas: number;
  /** Rows [desde, hasta) of the list. */
  desde: number;
  hasta: number;
  /** Page numbers to offer; null is a gap ("…"). */
  botones: (number | null)[];
}

/** "1 … 3 4 5 … 9": the first, the last and the ones around the current page (a gap of one page is that page). */
export function paginar(total: number, porPagina: number, pedida: number): Pagina {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(Math.max(1, pedida), paginas);
  const visibles = [...new Set([1, pagina - 1, pagina, pagina + 1, paginas])].filter((n) => n >= 1 && n <= paginas).sort((a, b) => a - b);
  const botones: (number | null)[] = [];
  visibles.forEach((n, i) => {
    const salto = i > 0 ? n - visibles[i - 1] : 1;
    if (salto === 2) botones.push(n - 1);
    else if (salto > 2) botones.push(null);
    botones.push(n);
  });
  return { pagina, paginas, desde: (pagina - 1) * porPagina, hasta: Math.min(pagina * porPagina, total), botones };
}
