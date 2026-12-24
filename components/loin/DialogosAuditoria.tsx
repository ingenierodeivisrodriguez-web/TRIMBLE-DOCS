"use client";

import { useEffect, useId, useState } from "react";
import type { LoinApi } from "../../lib/loin/client";
import type { ProjectContacts, Responsable } from "../../lib/propiedades/types";
import { parseDisplayDate, todayIso } from "../../lib/propiedades/values";
import { message, Modal, Notice } from "../presupuesto/ui";
import DateField from "../propiedades/DateField";
import { area, ayuda, botonPrincipal, botonSecundario, campo, linkBtn } from "./estilos";

/** The failure a dialog is about, in words. */
export interface FallaElegida {
  /** "DYCO-038 · De uso en exterior". */
  parametro: string;
  /** "No existe en el objeto". */
  motivo: string;
  objeto: string;
  modelo: string;
}

const cuerpo = { padding: "12px 14px 4px" } as const;
const etiquetaCampo = { display: "block", fontSize: 12.5, fontWeight: 600, marginBottom: 4 } as const;

function Falla({ falla }: { falla: FallaElegida }) {
  return (
    <p style={{ margin: "0 0 10px", fontSize: 13.5, lineHeight: 1.45 }}>
      <strong>{falla.parametro}</strong>: {falla.motivo[0].toLowerCase() + falla.motivo.slice(1)}
      {/[.…]$/.test(falla.motivo) ? "" : "."}
      <span style={{ display: "block", color: "var(--tc-gray-500)" }}>
        {falla.objeto} · {falla.modelo}
      </span>
    </p>
  );
}

/** Asks a person or group of the project to correct one parameter of the object by a date. It is kept only in this tool. */
export function SolicitarCorreccionDialog({
  api,
  falla,
  borrador,
  inicial,
  onSolicitar,
  onClose,
}: {
  api: LoinApi;
  falla: FallaElegida;
  /** First text of "Qué corregir". */
  borrador: string;
  /** The person and date of the previous request: several failures usually go to the same one. */
  inicial: { responsable: Responsable; fecha: string } | null;
  onSolicitar: (s: { responsable: Responsable; fecha: string; texto: string }) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const [contactos, setContactos] = useState<ProjectContacts | null>(null);
  const [intento, setIntento] = useState(0);
  const [errorContactos, setErrorContactos] = useState("");
  const [responsable, setResponsable] = useState(inicial ? `${inicial.responsable.type}:${inicial.responsable.id}` : "");
  const [fecha, setFecha] = useState(inicial?.fecha ?? "");
  const [texto, setTexto] = useState(borrador);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    setErrorContactos("");
    api.getContacts().then(
      (c) => vivo && setContactos(c),
      (err) => vivo && setErrorContactos(message(err))
    );
    return () => {
      vivo = false;
    };
  }, [api, intento]);

  const porNombre = <T extends { name: string }>(l: T[]) => [...l].sort((a, b) => a.name.localeCompare(b.name, "es"));

  async function solicitar() {
    const [type, ...resto] = responsable.split(":");
    const quien = resto.join(":");
    const c = (type === "group" ? contactos?.groups : contactos?.users)?.find((x) => x.id === quien);
    if (!c) return setError("Elige quién debe corregirlo.");
    const iso = parseDisplayDate(fecha);
    if (!iso) return setError("Escribe la fecha límite (DD-MM-AAAA).");
    if (iso < todayIso()) return setError("La fecha límite ya pasó.");
    if (texto.trim().length < 5) return setError("Escribe qué hay que corregir.");
    setBusy(true);
    setError("");
    try {
      await onSolicitar({ responsable: { type: type as Responsable["type"], id: c.id, name: c.name }, fecha: iso, texto: texto.trim() });
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Solicitar corrección"
      width={460}
      onClose={onClose}
      footer={
        <span style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" style={botonSecundario} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" style={botonPrincipal} disabled={busy || !contactos} onClick={solicitar}>
            {busy ? "Guardando…" : "Solicitar"}
          </button>
        </span>
      }
    >
      <div style={cuerpo}>
        <Falla falla={falla} />
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px", gap: 10 }}>
          <div>
            <label htmlFor={`${id}-r`} style={etiquetaCampo}>
              Responsable
            </label>
            <select id={`${id}-r`} value={responsable} onChange={(e) => setResponsable(e.target.value)} style={campo} disabled={!contactos}>
              <option value="">{contactos ? "Elige…" : "Cargando…"}</option>
              {!!contactos?.users.length && (
                <optgroup label="Personas">
                  {porNombre(contactos.users).map((u) => (
                    <option key={u.id} value={`user:${u.id}`}>
                      {u.name}
                      {u.pending ? " (invitación pendiente)" : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {!!contactos?.groups.length && (
                <optgroup label="Grupos">
                  {porNombre(contactos.groups).map((g) => (
                    <option key={g.id} value={`group:${g.id}`}>
                      {g.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-f`} style={etiquetaCampo}>
              Fecha límite
            </label>
            <DateField id={`${id}-f`} text={fecha} placeholder="DD-MM-AAAA" invalid={!!fecha && !parseDisplayDate(fecha)} onText={setFecha} />
          </div>
        </div>
        {errorContactos && (
          <Notice kind="error" style={{ marginTop: 8 }}>
            No se pudo leer la gente del proyecto: {errorContactos}{" "}
            <button type="button" style={linkBtn} onClick={() => setIntento((x) => x + 1)}>
              Reintentar
            </button>
          </Notice>
        )}
        <label htmlFor={`${id}-t`} style={{ ...etiquetaCampo, marginTop: 10 }}>
          Qué corregir
        </label>
        <textarea id={`${id}-t`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} style={{ ...area, minHeight: 84 }} />
        <p style={ayuda}>Queda registrada en esta herramienta y se ve al seleccionar el objeto. No crea una tarea en Trimble Connect ni envía avisos.</p>
        {error && (
          <Notice kind="error" style={{ marginTop: 8 }}>
            {error}
          </Notice>
        )}
      </div>
    </Modal>
  );
}

/** Accepts one failure of the object, with the reason. */
export function JustificarExcepcionDialog({ falla, etapa, onAceptar, onClose }: { falla: FallaElegida; etapa: string; onAceptar: (justificacion: string) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function aceptar() {
    if (texto.trim().length < 5) return setError("Escribe por qué se acepta (mínimo 5 caracteres).");
    setBusy(true);
    setError("");
    try {
      await onAceptar(texto.trim());
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Justificar excepción"
      width={460}
      onClose={onClose}
      footer={
        <span style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" style={botonSecundario} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" style={botonPrincipal} disabled={busy} onClick={aceptar}>
            {busy ? "Guardando…" : "Aceptar excepción"}
          </button>
        </span>
      }
    >
      <div style={cuerpo}>
        <Falla falla={falla} />
        <p style={{ margin: "0 0 10px", fontSize: 13.5 }}>Vale para este objeto y la etapa {etapa}, y cuenta como cumplido.</p>
        <label htmlFor={`${id}-j`} style={etiquetaCampo}>
          Justificación <span style={{ fontWeight: 400, color: "var(--tc-gray-500)" }}>(obligatoria)</span>
        </label>
        <textarea id={`${id}-j`} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={1000} style={{ ...area, minHeight: 84 }} autoFocus />
        {error && (
          <Notice kind="error" style={{ marginTop: 8 }}>
            {error}
          </Notice>
        )}
      </div>
    </Modal>
  );
}
