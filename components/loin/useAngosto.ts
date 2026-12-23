import { useEffect, useState } from "react";

/** True while the window is narrower than `px` (Trimble Connect's side panels leave little room). */
export function useAngosto(px: number): boolean {
  const [angosto, setAngosto] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(`(max-width: ${px - 1}px)`);
    const leer = () => setAngosto(m.matches);
    leer();
    m.addEventListener("change", leer);
    return () => m.removeEventListener("change", leer);
  }, [px]);
  return angosto;
}
