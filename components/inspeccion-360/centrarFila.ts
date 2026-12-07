// Two-way selection: the highlighted element's row (`data-clave` = modelId|guid) is brought into sight inside its
// own scrolling list, centred, without moving the panel's page (the person may be watching the photo or the model).

export function centrarFila(lista: HTMLElement | null, clave: string): void {
  if (!lista) return;
  const fila = [...lista.querySelectorAll<HTMLElement>("[data-clave]")].find((x) => x.dataset.clave === clave);
  if (!fila) return;
  const l = lista.getBoundingClientRect();
  const f = fila.getBoundingClientRect();
  // Already in sight: the list stays as it is (a row just clicked does not run away from the pointer).
  if (f.top >= l.top && f.bottom <= l.bottom) return;
  lista.scrollBy({ top: f.top - l.top - (l.height - f.height) / 2, behavior: "smooth" });
}
