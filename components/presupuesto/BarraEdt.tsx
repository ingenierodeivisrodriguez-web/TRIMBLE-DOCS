"use client";

// The EDT toolbar over the schedule table: it acts on the chosen row, a group
// (torre, piso, zona) or a package. Everything changes the schedule on screen;
// it is saved with «Guardar» (annulling a package saves at once, as before).
import { useEffect, useRef, useState } from "react";
import { desescalar, disponibles, eliminarGrupo, escalar, mover, nuevoGrupo, tipoDe, type Resultado } from "../../lib/presupuesto/barraEdt";
import type { Programacion } from "../../lib/presupuesto/types";
import m from "./modus.module.css";
import { ConfirmDialog } from "./SimpleDialogs";
import { Modal } from "./ui";

export default function BarraEdt({
  prog,
  setProg,
  elegido,
  numeroDe,
  onElegir,
  onNuevoPaquete,
  onRenombrar,
  onAnular,
  onDividir,
}: {
  prog: Programacion;
  setProg: (cambio: (p: Programacion) => Programacion) => void;
  /** The chosen row of the table. */
  elegido: string | null;
  numeroDe: (id: string) => string;
  onElegir: (id: string) => void;
  onNuevoPaquete: () => void;
  onRenombrar: (id: string) => void;
  /** Annuls the chosen package with its reason (saves); returns an error text or null. */
  onAnular: (motivo: string) => Promise<string | null>;
  onDividir: () => void;
}) {
  const [error, setError] = useState("");
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const tipo = tipoDe(prog, elegido);
  const puede = disponibles(prog, elegido);
  const nombre = tipo === "grupo" ? prog.edt?.find((n) => n.id === elegido)?.nombre : prog.actividades?.find((a) => a.id === elegido)?.nombre;

  function aplicar(r: Resultado) {
    if ("error" in r) {
      setError(r.error);
      return;
    }
    setError("");
    setProg(() => r.prog);
  }
  // Keyboard shortcuts on the chosen row: Alt+↑/↓ move it, Tab/Shift+Tab change its level, F2 renames.
  // They act only while the focus is not in a field, a button or a window, so typing and normal
  // Tab navigation keep working.
  const atajos = useRef({ prog, elegido, tipo, onRenombrar });
  atajos.current = { prog, elegido, tipo, onRenombrar };
  useEffect(() => {
    function alTeclado(e: KeyboardEvent) {
      const { prog: p, elegido: id, tipo: t, onRenombrar: renombrar } = atajos.current;
      if (!id || !t || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (!atajoPermitido(document.activeElement)) return;
      let r: Resultado | null = null;
      if (e.altKey && e.key === "ArrowUp") r = mover(p, id, -1);
      else if (e.altKey && e.key === "ArrowDown") r = mover(p, id, 1);
      else if (!e.altKey && e.key === "Tab") r = e.shiftKey ? desescalar(p, id) : escalar(p, id);
      else if (!e.altKey && !e.shiftKey && e.key === "F2") {
        e.preventDefault();
        renombrar(id);
        return;
      } else return;
      e.preventDefault();
      aplicar(r);
    }
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ayuda = (texto: string, motivoNo: string | null, atajo: string) => (motivoNo ? `${texto}\nAhora no: ${motivoNo}` : `${texto} · ${atajo}`);

  return (
    <>
      <div className={m.barraEdt} role="toolbar" aria-label="Herramientas de la EDT">
        <button
          type="button"
          className={m.btn}
          onClick={() => {
            const r = nuevoGrupo(prog, elegido);
            setError("");
            setProg(() => r.prog);
            onElegir(r.id);
            onRenombrar(r.id);
          }}
          title="Un grupo nuevo (torre, piso, zona) justo después del elegido, en su mismo nivel. Para meterlo dentro de otro, use → Escalar."
        >
          + Grupo
        </button>
        <button type="button" className={m.btn} onClick={onNuevoPaquete} disabled={!prog.edt?.length} title="Un paquete nuevo en el grupo elegido (o en el grupo del paquete elegido): nombre, duración y el % de cada partida, en el panel derecho">
          + Paquete
        </button>
        <span className={m.barraSep} aria-hidden />
        <button type="button" className={m.btn} onClick={() => elegido && tipo && onRenombrar(elegido)} disabled={!tipo} title="Escribir otro nombre en la misma fila: Enter lo deja, Escape cancela · F2">
          ✎ Renombrar
        </button>
        <button type="button" className={m.icono} onClick={() => elegido && aplicar(mover(prog, elegido, -1))} disabled={!!puede.subir} aria-label="Subir" title={ayuda("Subir: antes del de arriba, dentro de su grupo", puede.subir, "Alt+↑")}>
          ↑
        </button>
        <button type="button" className={m.icono} onClick={() => elegido && aplicar(mover(prog, elegido, 1))} disabled={!!puede.bajar} aria-label="Bajar" title={ayuda("Bajar: después del de abajo, dentro de su grupo", puede.bajar, "Alt+↓")}>
          ↓
        </button>
        <button
          type="button"
          className={m.icono}
          onClick={() => elegido && aplicar(desescalar(prog, elegido))}
          disabled={!!puede.desescalar}
          aria-label="Desescalar"
          title={ayuda("← Desescalar: sale un nivel (un grupo queda después del suyo; un paquete pasa al grupo de su grupo)", puede.desescalar, "Shift+Tab")}
        >
          ←
        </button>
        <button
          type="button"
          className={m.icono}
          onClick={() => elegido && aplicar(escalar(prog, elegido))}
          disabled={!!puede.escalar}
          aria-label="Escalar"
          title={ayuda("→ Escalar: entra un nivel (un grupo entra al grupo de arriba; un paquete entra al último subgrupo de su grupo)", puede.escalar, "Tab")}
        >
          →
        </button>
        <span className={m.barraSep} aria-hidden />
        <button type="button" className={m.btn} onClick={onDividir} disabled={!prog.edt?.length} title="Partir partidas en paquetes por piso, zona o torre (desde la memoria de cantidades del modelo o escritas), dentro del grupo elegido">
          Dividir por ubicación…
        </button>
        {tipo === "paquete" ? (
          <button type="button" className={m.btnPeligro} onClick={() => setAnulando(true)} title="Lo saca de la programación con un motivo; no se borra y se puede reactivar">
            Anular paquete…
          </button>
        ) : (
          <button type="button" className={m.btnPeligro} onClick={() => setBorrar(true)} disabled={tipo !== "grupo"} title="Quita el grupo: lo que tiene (subgrupos y paquetes) pasa al grupo de arriba">
            Eliminar grupo…
          </button>
        )}
        {error && (
          <span className={m.barraError} role="alert">
            {error}
          </span>
        )}
      </div>
      {anulando && elegido && (
        <Modal title={`Anular el paquete ${numeroDe(elegido)} ${nombre ?? ""}`} onClose={() => !ocupado && setAnulando(false)} width={520}>
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, fontSize: 13.5 }}>
            <span>Sale del Gantt y libera el % de sus partidas. No se borra: queda en «Anulados», con el motivo, y se puede reactivar. Se guarda de una vez.</span>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={500} placeholder="Motivo (obligatorio)" aria-label="Motivo" style={{ minHeight: 60, font: "inherit", padding: 6, border: "1px solid #cbcdd6", borderRadius: 4 }} autoFocus />
            {error && <span className={m.barraError}>{error}</span>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className={m.btn} onClick={() => setAnulando(false)} disabled={ocupado}>
                Cancelar
              </button>
              <button
                type="button"
                className={m.btnPeligro}
                disabled={!motivo.trim() || ocupado}
                onClick={async () => {
                  setOcupado(true);
                  const e = await onAnular(motivo.trim());
                  setOcupado(false);
                  if (e) setError(e);
                  else {
                    setError("");
                    setMotivo("");
                    setAnulando(false);
                  }
                }}
              >
                {ocupado ? "Anulando…" : "Anular paquete"}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {borrar && elegido && (
        <ConfirmDialog
          title="Eliminar grupo"
          danger
          confirmLabel="Eliminar"
          onClose={() => setBorrar(false)}
          onConfirm={() => {
            setBorrar(false);
            aplicar(eliminarGrupo(prog, elegido));
          }}
        >
          {`Se quita el grupo ${numeroDe(elegido)} «${nombre ?? ""}»: lo que tiene (subgrupos y paquetes) pasa al grupo de arriba. No se borra ningún paquete. Queda en pantalla hasta pulsar Guardar.`}
        </ConfirmDialog>
      )}
    </>
  );
}

/** Shortcuts act only from the table itself: not while typing, on a control or in an open window. */
function atajoPermitido(foco: Element | null): boolean {
  if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return false;
  if (!foco || foco === document.body) return true;
  if (foco instanceof HTMLElement && foco.isContentEditable) return false;
  if (foco.closest("input, textarea, select, button, a, [role='tab'], [role='menuitem']")) return false;
  return !!foco.closest('[aria-label="EDT (WBS) y Gantt"]');
}
