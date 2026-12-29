"use client";

import { useCallback, useEffect, useState } from "react";
import { fechaHora } from "../../lib/compras/formato";
import type { PublicarApi } from "../../lib/publicar/client";
import type { Pareja } from "../../lib/publicar/types";
import { message } from "../presupuesto/ui";
import { Boton, Caja, Icono, Nota, Pastilla, Tarjeta } from "./ui/piezas";
import s from "./ui/publicar.module.css";

const clave = (p: Pareja) => `${p.origenProyecto}>${p.destinoProyecto}`;
/** Somebody who belongs to both projects is known: the connected account, or whoever is looking. */
const hayUsuario = (p: Pareja) => (!!p.cuenta && p.enAmbos) || p.yoEnAmbos;
const revisada = (p: Pareja) => !!p.cuenta && p.enAmbos && p.lectura !== false && p.escritura !== false;

/** The "Configuración" tab: the two steps to start, and the account that copies in each pair of projects. */
export default function ConfiguracionTab({ api, projectId }: { api: PublicarApi; projectId: string }) {
  const [datos, setDatos] = useState<{ disponible: boolean; parejas: Pareja[] } | null>(null);
  const [error, setError] = useState("");
  const [revisando, setRevisando] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [conectando, setConectando] = useState<Pareja | null>(null);

  const cargar = useCallback(
    () =>
      api
        .parejas()
        .then((r) => {
          setDatos(r);
          setError("");
        })
        .catch((err) => setError(message(err))),
    [api]
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function revisar(p: Pareja) {
    setRevisando(clave(p));
    setError("");
    try {
      const r = await api.parejas({ origen: p.origenProyecto, destino: p.destinoProyecto });
      setDatos((d) => d && { ...d, parejas: d.parejas.map((x) => r.parejas.find((n) => clave(n) === clave(x)) ?? x) });
      setAbierta(clave(p));
    } catch (err) {
      setError(message(err));
    } finally {
      setRevisando(null);
    }
  }

  async function desconectar(p: Pareja) {
    const texto = p.cuenta?.general
      ? `¿Desconectar la cuenta de ${p.cuenta.nombre}? Es la que copia en todas las parejas de proyectos, no solo en esta. Las versiones nuevas llegarán solo cuando abra la extensión alguien que pertenezca a los dos proyectos.`
      : `¿Desconectar la cuenta de ${p.cuenta?.nombre} entre ${p.origenNombre} y ${p.destinoNombre}? Las versiones nuevas llegarán solo cuando abra la extensión alguien que pertenezca a los dos proyectos.`;
    if (!window.confirm(texto)) return;
    setRevisando(clave(p));
    setError("");
    try {
      setDatos(await api.desconectarCuenta(p.origenProyecto, p.destinoProyecto, !!p.cuenta?.general));
    } catch (err) {
      setError(message(err));
    } finally {
      setRevisando(null);
    }
  }

  const parejas = datos?.parejas ?? [];
  const otro = (p: Pareja) => (p.origenProyecto === projectId ? p.destinoNombre : p.origenNombre);
  const pendientes = (listo: (p: Pareja) => boolean) => [...new Set(parejas.filter((p) => !listo(p)).map(otro))];

  return (
    <>
      {error && <Nota tipo="error">{error}</Nota>}
      {datos && !datos.disponible && <Nota tipo="aviso">La conexión de cuentas todavía no está lista en el servidor: avísale a quien administra la herramienta. Mientras tanto, las copias salen cuando abre la extensión alguien que pertenezca a los dos proyectos.</Nota>}
      <Tarjeta titulo="Preparación inicial">
        <div className={s.pasos}>
          <Paso titulo="1. Usuario con acceso en ambos proyectos" hay={!!parejas.length} cargando={!datos} pendientes={pendientes(hayUsuario)} />
          <Paso titulo="2. Cuenta conectada y permisos revisados" hay={!!parejas.length} cargando={!datos} pendientes={pendientes(revisada)} />
        </div>
      </Tarjeta>
      <Tarjeta titulo="Usuario en ambos proyectos" detalle="Su sesión permite que cualquier miembro reciba actualizaciones automáticas.">
        <div>
          {!datos && !error && <p className={s.tenue}>Revisando las cuentas y sus permisos en Trimble Connect…</p>}
          {datos && !parejas.length && <p className={s.tenue}>Todavía no hay proyectos con los que este publique o reciba. Publica algo en la pestaña «Publicar» y aquí aparece la pareja de proyectos.</p>}
          {parejas.map((p) => {
            const k = clave(p);
            const lista = !!p.cuenta && p.enAmbos;
            return (
              <div key={k}>
                <div className={s.pareja}>
                  <strong>
                    {p.origenNombre} <Icono nombre="flecha" tamano={16} /> {p.destinoNombre}
                  </strong>
                  {lista ? (
                    <Pastilla recta tono="verde" title={p.cuenta!.email}>
                      Conectada · {p.cuenta!.nombre}
                    </Pastilla>
                  ) : p.cuenta ? (
                    <Pastilla recta tono="ambar" title={p.cuenta.email}>
                      Revisar la cuenta de {p.cuenta.nombre}
                    </Pastilla>
                  ) : (
                    <Pastilla recta tono="ambar">
                      Pendiente conectar
                    </Pastilla>
                  )}
                  {lista && (
                    <>
                      <Revision ok={p.lectura} texto="Lectura en origen" />
                      <Revision ok={p.escritura} texto="Acceso completo en destino" />
                    </>
                  )}
                  {lista ? (
                    <Boton disabled={!!revisando} onClick={() => revisar(p)} aria-label={`Revisar el acceso entre ${p.origenNombre} y ${p.destinoNombre}`}>
                      {revisando === k ? "Revisando…" : "Revisar acceso"}
                    </Boton>
                  ) : (
                    <Boton
                      tipo="primario"
                      disabled={!p.yoEnAmbos || !datos?.disponible || !!revisando}
                      title={p.yoEnAmbos ? undefined : "La conecta alguien que pertenezca a los dos proyectos"}
                      onClick={() => setConectando(p)}
                      aria-label={`Conectar cuenta entre ${p.origenNombre} y ${p.destinoNombre}`}
                    >
                      Conectar cuenta
                    </Boton>
                  )}
                </div>
                {!lista && (p.problema || !p.yoEnAmbos) && (
                  <p className={s.lugar} style={{ margin: "0 0 12px" }}>
                    {[p.problema, p.yoEnAmbos ? "" : "La conecta con su propio usuario alguien que pertenezca a los dos proyectos. Si nadie pertenece a los dos, hay que invitar a esa persona en el que falte."].filter(Boolean).join(" ")}
                  </p>
                )}
                {lista && abierta === k && (
                  <ul className={s.comprobaciones}>
                    {p.comprobaciones.map((c, i) => (
                      <li key={i}>
                        <Icono nombre={c.ok ? "visto" : "cerrar"} tamano={17} grosor={2.2} color={c.ok ? "var(--verde)" : "#b3161f"} />
                        <span>
                          <strong>{c.que}</strong>: {c.mensaje}
                        </span>
                      </li>
                    ))}
                    {!p.comprobaciones.length && <li>Todavía no hay nada publicado entre estos proyectos para revisar.</li>}
                    <li className={s.linea}>
                      <span className={s.tenue}>
                        Cuenta {p.cuenta!.email}
                        {p.cuenta!.conectadaEn ? `, conectada el ${fechaHora(p.cuenta!.conectadaEn)}` : ""}
                        {p.cuenta!.general ? ". Es la cuenta general: sirve en todas las parejas donde pertenece a los dos proyectos." : "."}
                      </span>
                      {p.cuenta!.puedeDesconectar && (
                        <button type="button" className={s.enlace} disabled={!!revisando} onClick={() => desconectar(p)}>
                          Desconectar
                        </button>
                      )}
                    </li>
                  </ul>
                )}
              </div>
            );
          })}
          <p className={s["tarjeta-pie"]} style={parejas.length ? { borderTop: "1px solid var(--borde)", paddingTop: 16 } : { marginTop: 12 }}>
            No hace falta configurar carpetas de recepción previamente.
          </p>
        </div>
      </Tarjeta>
      {conectando && (
        <Conectar
          api={api}
          pareja={conectando}
          onCerrar={() => setConectando(null)}
          onListo={() => {
            setConectando(null);
            setAbierta(clave(conectando));
            cargar();
          }}
        />
      )}
    </>
  );
}

function Paso({ titulo, hay, cargando, pendientes }: { titulo: string; hay: boolean; cargando: boolean; pendientes: string[] }) {
  const listo = hay && !pendientes.length;
  const donde = pendientes.length > 2 ? `${pendientes.slice(0, 2).join(", ")} y ${pendientes.length - 2} más` : pendientes.join(" y ");
  return (
    <div className={s.paso}>
      <Icono nombre={listo ? "listo" : "reloj"} tamano={22} lleno color={cargando ? "var(--tenue)" : listo ? "var(--verde)" : "#f0a01e"} />
      <div>
        <span style={{ fontSize: 15 }}>{titulo}</span>
        <Pastilla recta tono={cargando ? "gris" : listo ? "verde" : "ambar"}>
          {cargando ? "Revisando…" : listo ? "Listo" : hay ? `Pendiente en ${donde}` : "Pendiente"}
        </Pastilla>
      </div>
    </div>
  );
}

function Revision({ ok, texto }: { ok: boolean | null; texto: string }) {
  return (
    <span className={s.revision} title={ok === null ? "Todavía no hay nada publicado para revisar" : undefined} style={ok === false ? { color: "#b3161f" } : undefined}>
      {ok === null ? <span aria-hidden="true">–</span> : <Icono nombre={ok ? "visto" : "cerrar"} tamano={17} grosor={2.2} color={ok ? "var(--verde)" : undefined} />}
      {ok === false ? `Falta ${texto.toLowerCase()}` : texto}
    </span>
  );
}

/** Signing in to Trimble in another tab and pasting the address it ends in. */
function Conectar({ api, pareja, onCerrar, onListo }: { api: PublicarApi; pareja: Pareja; onCerrar: () => void; onListo: () => void }) {
  const [url, setUrl] = useState("");
  const [enlace, setEnlace] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  const pedir = useCallback(() => {
    setUrl("");
    return api
      .conectarCuenta(pareja.origenProyecto, pareja.destinoProyecto)
      .then((r) => setUrl(r.url))
      .catch((err) => setError(message(err)));
  }, [api, pareja.origenProyecto, pareja.destinoProyecto]);

  useEffect(() => {
    pedir();
  }, [pedir]);

  async function terminar() {
    setOcupado(true);
    setError("");
    try {
      const r = await api.completarCuenta(enlace);
      if (r.ok) return onListo();
      setError(`${r.titulo}. ${r.texto}`);
      // Each sign-in address works once: leave a new one ready.
      setEnlace("");
      await pedir();
    } catch (err) {
      setError(message(err));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Caja
      titulo="Conectar mi cuenta"
      detalle={`${pareja.origenNombre} → ${pareja.destinoNombre}`}
      ancho={640}
      onCerrar={onCerrar}
      pie={
        <div className={s["caja-botones"]}>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton tipo="primario" disabled={!enlace.trim() || ocupado} onClick={terminar}>
            {ocupado ? "Conectando…" : "Terminar la conexión"}
          </Boton>
        </div>
      }
    >
      <Nota>Tu sesión queda guardada cifrada en el servidor y solo se usa para copiar entre estos dos proyectos. Las decisiones siguen siendo de cada persona, con su propio permiso. Puedes desconectarla cuando quieras.</Nota>
      {error && <Nota tipo="error">{error}</Nota>}
      <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 12 }}>
        <li>
          Entra a Trimble con <strong>tu propio usuario</strong>.
          <div style={{ marginTop: 6 }}>
            {url ? (
              <a href={url} target="_blank" rel="noopener noreferrer" className={`${s.boton} ${s.contorno}`} style={{ textDecoration: "none" }}>
                Abrir el inicio de sesión
              </a>
            ) : (
              <span className={s.tenue}>{error ? "" : "Preparando el inicio de sesión…"}</span>
            )}
          </div>
        </li>
        <li>
          Al terminar, el navegador queda en una página que no carga. Es normal: copia la dirección completa de esa página (empieza por <code>http://localhost/?code=</code>).
        </li>
        <li>
          <label htmlFor="cuenta-enlace">Pégala aquí:</label>
          <textarea id="cuenta-enlace" rows={2} className={s.campo} style={{ marginTop: 6, resize: "vertical" }} value={enlace} placeholder="http://localhost/?code=…" onChange={(e) => setEnlace(e.target.value)} />
        </li>
      </ol>
    </Caja>
  );
}
