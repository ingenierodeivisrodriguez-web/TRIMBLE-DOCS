"use client";

import { fmt } from "../../lib/presupuesto/format";
import type { MetradoModelo } from "../../lib/presupuesto/calc";
import type { Edt } from "../../lib/presupuesto/types";
import m from "./modus.module.css";

/** "Modelo BIM" tab: where the quantity comes from and the way to the 3D viewer. */
export function PestanaBim({
  elementos,
  metradoModelo,
  metrado,
  unidad,
  onVer3D,
}: {
  elementos: number;
  metradoModelo: MetradoModelo | null;
  metrado: number | null;
  unidad: string;
  /** Opens Trimble Connect's viewer with the elements selected (only inside Trimble Connect). */
  onVer3D?: () => void;
}) {
  return (
    <>
      <div className={m.inspBloque}>
        <h4>Metrado</h4>
        {metradoModelo ? (
          <p>
            Sale del modelo: <b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>, suma de {metradoModelo.elementos} elemento
            {metradoModelo.elementos === 1 ? "" : "s"} ({metradoModelo.campoLabel}).
          </p>
        ) : elementos > 0 ? (
          <p>
            Se escribe a mano (<b className={m.num}>{fmt(metrado ?? 0)} {unidad}</b>). La partida tiene {elementos} elemento{elementos === 1 ? "" : "s"} del modelo
            vinculado{elementos === 1 ? "" : "s"}; para que el metrado salga de ellos, abra la partida (✎) y cambie el origen del metrado.
          </p>
        ) : (
          <p>No tiene elementos del modelo vinculados. Se vinculan desde el panel Presupuesto del visor 3D de Trimble Connect.</p>
        )}
      </div>
      {elementos > 0 && (
        <div className={m.inspBotones}>
          {onVer3D ? (
            <button type="button" className={m.primario} onClick={onVer3D}>
              Ver en el visor 3D
            </button>
          ) : (
            <span className={m.inspNota} style={{ padding: 0, textAlign: "left" }}>
              El visor 3D solo se abre dentro de Trimble Connect.
            </span>
          )}
        </div>
      )}
    </>
  );
}

/** "Especificación IA" tab: the partida's work description and acceptance criteria (EDT dictionary). */
export function PestanaEspecificacion({
  edt,
  onEditar,
  canEdit,
  onAsistente,
}: {
  edt?: Edt;
  onEditar?: () => void;
  canEdit: boolean;
  onAsistente: () => void;
}) {
  const vacio = !edt || (!edt.descripcion && !edt.criterios && !edt.responsable);
  return (
    <>
      {vacio ? (
        <div className={m.inspNota}>Esta partida todavía no tiene descripción del trabajo ni criterios de aceptación.</div>
      ) : (
        <>
          {edt!.descripcion && (
            <div className={m.inspBloque}>
              <h4>Descripción del trabajo</h4>
              <p>{edt!.descripcion}</p>
            </div>
          )}
          {edt!.criterios && (
            <div className={m.inspBloque}>
              <h4>Criterios de aceptación</h4>
              <p>{edt!.criterios}</p>
            </div>
          )}
          {edt!.responsable && (
            <div className={m.inspBloque}>
              <h4>Responsable</h4>
              <p>{edt!.responsable}</p>
            </div>
          )}
        </>
      )}
      <div className={m.inspBotones}>
        {onEditar && (
          <button type="button" className={m.btn} onClick={onEditar}>
            {canEdit ? "✎ Editar especificación" : "Ver la partida"}
          </button>
        )}
        <button type="button" className={m.ia} onClick={onAsistente}>
          ✦ Asistente IA
        </button>
      </div>
    </>
  );
}
