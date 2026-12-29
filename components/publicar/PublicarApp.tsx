"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicarApi } from "../../lib/publicar/client";
import type { PublicacionInfo } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import ActividadTab from "./ActividadTab";
import ConfiguracionTab from "./ConfiguracionTab";
import DecidirVersion from "./DecidirVersion";
import Franja from "./Franja";
import PublicarTab from "./PublicarTab";
import { Icono, NombreIcono, Nota } from "./ui/piezas";
import s from "./ui/publicar.module.css";

type Pestana = "publicar" | "actividad" | "configuracion";

const PESTANAS: { id: Pestana; texto: string; icono: NombreIcono }[] = [
  { id: "publicar", texto: "Publicar", icono: "publicar" },
  { id: "actividad", texto: "Actividad", icono: "historia" },
  { id: "configuracion", texto: "Configuración", icono: "ajustes" },
];

/**
 * "Publicar entre proyectos": the strip with how everything is, and three
 * tabs: publish, the activity, and who copies between each pair of
 * projects. On opening, the strip brings every publication up to date.
 */
export default function PublicarApp({ api, projectId, projectName }: { api: PublicarApi; projectId: string; projectName: string }) {
  const [pestana, setPestana] = useState<Pestana>("publicar");
  const [datos, setDatos] = useState<{ esAdmin: boolean; yo: string; publicaciones: PublicacionInfo[] } | null>(null);
  const [error, setError] = useState("");
  const [pedido, setPedido] = useState(0);
  const [recarga, setRecarga] = useState(0);
  const [resolviendo, setResolviendo] = useState<string[] | null>(null);
  /** Something was decided in the open box: the strip reviews again when it closes. */
  const decidido = useRef(false);
  const revisar = useCallback(() => setPedido((n) => n + 1), []);

  const cargar = useCallback(() => {
    setRecarga((n) => n + 1);
    api
      .publicaciones()
      .then((r) => {
        setDatos(r);
        setError("");
      })
      .catch((err) => setError(message(err)));
  }, [api]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const publicaciones = datos?.publicaciones ?? [];
  const activos = publicaciones.filter((p) => p.estado === "activa").flatMap((p) => p.archivos);
  const porDecidir = activos.filter((a) => a.estado === "diferencia").map((a) => a.id);
  const faltan = activos.filter((a) => a.estado === "falta").length;

  return (
    <div className={s.raiz}>
      <div className={s.ancho}>
        <header className={s.encabezado}>
          <h1>Publicar entre proyectos</h1>
          <p>Publica documentos y carpetas de {projectName || "este proyecto"} en otro proyecto, y cada versión nueva llega sola al destino.</p>
        </header>
        <Franja api={api} pedido={pedido} porDecidir={porDecidir.length} faltan={faltan} onResolver={() => setResolviendo(porDecidir)} onCambio={cargar} />
        <div className={s.pestanas} role="tablist" aria-label="Publicar entre proyectos">
          {PESTANAS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={pestana === p.id} className={s.pestana} onClick={() => setPestana(p.id)}>
              <Icono nombre={p.icono} tamano={18} />
              {p.texto}
            </button>
          ))}
        </div>
        {error && <Nota tipo="error">{error}</Nota>}
        {!datos && !error && <p className={s.tenue}>Cargando…</p>}
        {/* The form stays mounted: looking at another tab doesn't lose what was chosen. */}
        {datos && (
          <div className={s.ancho} style={{ width: "100%" }} hidden={pestana !== "publicar"}>
            <PublicarTab api={api} projectId={projectId} publicaciones={publicaciones} yo={datos.yo} esAdmin={datos.esAdmin} onPublicado={revisar} onCambio={cargar} onResolver={setResolviendo} />
          </div>
        )}
        {datos && pestana === "actividad" && <ActividadTab api={api} projectId={projectId} projectName={projectName} publicaciones={publicaciones} recarga={recarga} />}
        {datos && pestana === "configuracion" && <ConfiguracionTab api={api} projectId={projectId} />}
      </div>
      {resolviendo && (
        <DecidirVersion
          api={api}
          archivos={resolviendo}
          onCerrar={() => {
            setResolviendo(null);
            if (decidido.current) revisar();
            decidido.current = false;
          }}
          onCambio={() => {
            decidido.current = true;
            cargar();
          }}
        />
      )}
    </div>
  );
}
