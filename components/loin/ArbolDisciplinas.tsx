import type { CSSProperties } from "react";
import type { ConteoRama, Rama } from "../../lib/loin/arbol";
import type { Disciplina, Subdisciplina } from "../../lib/loin/types";
import { C } from "../presupuesto/ui";
import { botonIcono, inactivo } from "./estilos";
import { Icono } from "./iconos";

/** The disciplines with their parts, and how many elements each one has with the filters in use. */
export default function ArbolDisciplinas({
  disciplinas,
  subdisciplinas,
  conteos,
  rama,
  abiertas,
  puede,
  onElegir,
  onAbrir,
  onEditarDisciplina,
  onEditarParte,
}: {
  disciplinas: Disciplina[];
  subdisciplinas: Subdisciplina[];
  conteos: Map<string, ConteoRama>;
  /** null while the quick search shows results of every branch. */
  rama: Rama | null;
  abiertas: ReadonlySet<string>;
  puede: boolean;
  onElegir: (r: Rama) => void;
  onAbrir: (id: string, abierta: boolean) => void;
  onEditarDisciplina: (d: Disciplina) => void;
  onEditarParte: (d: Disciplina, s: Subdisciplina | null) => void;
}) {
  return (
    <ul style={{ ...lista, padding: 6 }} aria-label="Disciplinas">
      {disciplinas.map((d) => {
        const c = conteos.get(d.id);
        const abierta = abiertas.has(d.id);
        const partes = subdisciplinas.filter((s) => s.disciplinaId === d.id).sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo));
        const elegida = rama?.disciplinaId === d.id && rama.sub === null;
        // Nothing to open for someone who only reads a discipline without parts.
        const abre = puede || partes.length > 0;
        return (
          <li key={d.id}>
            <div style={{ ...nodo(elegida), opacity: d.activo ? 1 : 0.6 }}>
              {abre ? (
                <button type="button" style={{ ...botonIcono, width: 22, height: 26 }} onClick={() => onAbrir(d.id, !abierta)} aria-expanded={abierta} aria-label={`${abierta ? "Cerrar" : "Abrir"} ${d.nombre}`}>
                  <Icono nombre={abierta ? "abajo" : "derecha"} size={13} />
                </button>
              ) : (
                <span style={{ width: 22 }} />
              )}
              <button type="button" style={texto} onClick={() => onElegir({ disciplinaId: d.id, sub: null })} aria-current={elegida || undefined} title={`${d.codigo} · ${d.nombre}`}>
                <span style={{ width: 11, height: 11, borderRadius: 3, background: d.color, flexShrink: 0 }} />
                <span style={corte}>
                  <strong style={fuerte}>{d.codigo}</strong> · {d.nombre}
                </span>
                {!d.activo && <span style={inactivo}>Inactiva</span>}
              </button>
              {elegida && puede && <Lapiz nombre={d.nombre} onClick={() => onEditarDisciplina(d)} />}
              <Cuenta n={c?.total ?? 0} activa={elegida} />
            </div>
            {abierta && abre && (
              <ul style={{ ...lista, marginLeft: 16, paddingLeft: 8, borderLeft: "1px solid var(--tc-gray-300)" }} aria-label={`Subdisciplinas de ${d.nombre}`}>
                {partes.map((s) => {
                  const esta = rama?.sub === s.id;
                  return (
                    <li key={s.id} style={{ ...nodo(esta), height: 32, paddingLeft: 6, opacity: s.activo ? 1 : 0.6 }}>
                      <button type="button" style={texto} onClick={() => onElegir({ disciplinaId: d.id, sub: s.id })} aria-current={esta || undefined} title={`${s.codigo} · ${s.nombre}`}>
                        <span style={corte}>
                          <strong style={fuerte}>{s.codigo}</strong> · {s.nombre}
                        </span>
                        {!s.activo && <span style={inactivo}>Inactiva</span>}
                      </button>
                      {esta && puede && <Lapiz nombre={s.nombre} onClick={() => onEditarParte(d, s)} />}
                      <Cuenta n={c?.partes.get(s.id) ?? 0} activa={esta} />
                    </li>
                  );
                })}
                {partes.length > 0 && (c?.sin ?? 0) > 0 && (
                  <li style={{ ...nodo(rama?.disciplinaId === d.id && rama.sub === "sin"), height: 32, paddingLeft: 6 }}>
                    <button type="button" style={{ ...texto, fontStyle: "italic", color: "var(--tc-gray-500)" }} onClick={() => onElegir({ disciplinaId: d.id, sub: "sin" })}>
                      Sin subdisciplina
                    </button>
                    <Cuenta n={c!.sin} activa={rama?.disciplinaId === d.id && rama.sub === "sin"} />
                  </li>
                )}
                {puede && d.activo && (
                  <li style={{ height: 32, display: "flex", alignItems: "center", paddingLeft: 6 }}>
                    <button type="button" style={{ ...texto, color: C.header, fontWeight: 600 }} onClick={() => onEditarParte(d, null)} aria-label={`Agregar una subdisciplina a ${d.nombre}`}>
                      + Subdisciplina
                    </button>
                  </li>
                )}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Lapiz({ nombre, onClick }: { nombre: string; onClick: () => void }) {
  return (
    <button type="button" style={{ ...botonIcono, width: 24, height: 24 }} onClick={onClick} aria-label={`Editar ${nombre}`} title="Editar o desactivar">
      <Icono nombre="lapiz" size={14} />
    </button>
  );
}

function Cuenta({ n, activa }: { n: number; activa: boolean }) {
  return (
    <span
      style={{ minWidth: 24, height: 20, padding: "0 7px", borderRadius: 10, display: "inline-flex", alignItems: "center", justifyContent: "center", background: activa ? C.header : "#eceff4", color: activa ? "#fff" : "#4a5563", fontSize: 12, fontWeight: 600 }}
      aria-label={`${n} ${n === 1 ? "elemento" : "elementos"}`}
    >
      {n}
    </span>
  );
}

const lista: CSSProperties = { listStyle: "none", margin: 0, padding: 0 };
const nodo = (elegida: boolean): CSSProperties => ({
  display: "flex",
  alignItems: "center",
  gap: 6,
  height: 34,
  paddingRight: 8,
  borderRadius: 4,
  background: elegida ? "#eaf0fb" : undefined,
  boxShadow: elegida ? `inset 3px 0 0 ${C.header}` : undefined,
});
const texto: CSSProperties = {
  flex: 1,
  minWidth: 0,
  height: "100%",
  display: "flex",
  alignItems: "center",
  gap: 8,
  border: "none",
  background: "transparent",
  padding: 0,
  color: "var(--tc-gray-700)",
  fontFamily: "inherit",
  fontSize: 13.5,
  textAlign: "left",
  cursor: "pointer",
};
const corte: CSSProperties = { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" };
const fuerte: CSSProperties = { fontWeight: 600, color: "#252d37" };
