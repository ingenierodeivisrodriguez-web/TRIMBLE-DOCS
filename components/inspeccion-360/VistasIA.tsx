"use client";

// The views the AI will get of a photo (Fase A of the AI plan, owner's decisions of 30-11-2026):
// eight perspective views of 90° around the tripod, with the point's model elements drawn and
// numbered on them ("set of marks": the AI will answer by number). They are made here, in the
// browser, from the photo already downloaded. Nothing is sent to any AI yet: this is for the person
// to check that each number falls on its element before the AI is used.

import { useEffect, useState } from "react";
import { giroEnRadianes } from "../../lib/inspeccion-360/comparar";
import { enVista, recorrerVista, tramosEnVista, type Vista, vistasAlrededor } from "../../lib/inspeccion-360/proyeccion";
import { linkButton, message } from "../presupuesto/ui";
import type { MarcaElemento } from "./Visor360";

/** The photo is read at this width (a 72 MP photo would not fit in memory as pixels). */
const ANCHO_FUENTE = 4096;
const LADO = 768;
const boton: React.CSSProperties = { ...linkButton, border: "1px solid var(--tc-gray-300)", fontSize: 12, padding: "4px 8px" };

export interface VistaHecha {
  vista: Vista;
  url: string;
}

/** The eight views of the photo with the elements drawn (JPEG data URLs). */
export async function hacerVistas(foto: Blob, giroGrados: number, marcas: MarcaElemento[], avisar: (texto: string) => void, lado = LADO): Promise<VistaHecha[]> {
  avisar("Leyendo la foto…");
  const bmp = await createImageBitmap(foto, { resizeWidth: ANCHO_FUENTE, resizeHeight: ANCHO_FUENTE / 2, resizeQuality: "high" });
  const ancho = bmp.width;
  const alto = bmp.height;
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const gf = lienzo.getContext("2d", { willReadFrequently: true });
  if (!gf) throw new Error("El navegador no dejó leer la foto.");
  gf.drawImage(bmp, 0, 0);
  bmp.close();
  const px = gf.getImageData(0, 0, ancho, alto).data;
  const giro = giroEnRadianes(giroGrados);
  const salida: VistaHecha[] = [];
  for (const [k, v] of vistasAlrededor(lado).entries()) {
    avisar(`Armando la vista ${k + 1} de 8…`);
    await new Promise((r) => setTimeout(r, 0));
    const c = document.createElement("canvas");
    c.width = lado;
    c.height = lado;
    const g = c.getContext("2d")!;
    const img = g.createImageData(lado, lado);
    const out = img.data;
    recorrerVista(v, giro, ancho, alto, (i, j, u, vv) => {
      const s = (Math.floor(vv) * ancho + Math.floor(u)) * 4;
      const d = (j * lado + i) * 4;
      out[d] = px[s];
      out[d + 1] = px[s + 1];
      out[d + 2] = px[s + 2];
      out[d + 3] = 255;
    });
    g.putImageData(img, 0, 0);
    g.lineJoin = "round";
    for (const m of marcas) {
      for (const tramo of tramosEnVista(v, m.contorno)) {
        g.beginPath();
        tramo.forEach((p, n) => (n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        // A dark line under the coloured one, so it reads on light and dark walls.
        g.strokeStyle = "rgba(0,0,0,.65)";
        g.lineWidth = 5;
        g.stroke();
        g.strokeStyle = m.color;
        g.lineWidth = 2.5;
        g.stroke();
      }
    }
    g.font = "bold 18px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const m of marcas) {
      const p = enVista(v, m.etiqueta);
      if (!p || p.x < 12 || p.y < 12 || p.x > lado - 12 || p.y > lado - 12) continue;
      g.beginPath();
      g.arc(p.x, p.y, 14, 0, 2 * Math.PI);
      g.fillStyle = m.color;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = "#111";
      g.stroke();
      g.fillStyle = "#111";
      g.fillText(String(m.numero), p.x, p.y + 1);
    }
    salida.push({ vista: v, url: c.toDataURL("image/jpeg", 0.85) });
  }
  return salida;
}

export default function VistasIA({ foto, giro, marcas, titulo, alCerrar }: { foto: Blob; giro: number; marcas: MarcaElemento[]; titulo: string; alCerrar: () => void }) {
  const [vistas, setVistas] = useState<VistaHecha[] | null>(null);
  const [avance, setAvance] = useState("");
  const [error, setError] = useState("");
  const [grande, setGrande] = useState<number | null>(null);

  useEffect(() => {
    let vivo = true;
    setVistas(null);
    setError("");
    hacerVistas(foto, giro, marcas, (t) => vivo && setAvance(t)).then(
      (v) => vivo && setVistas(v),
      (err) => vivo && setError(message(err)),
    );
    return () => {
      vivo = false;
    };
  }, [foto, giro, marcas]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") (grande !== null ? setGrande(null) : alCerrar());
      if (grande !== null && e.key === "ArrowRight") setGrande((g) => ((g ?? 0) + 1) % 8);
      if (grande !== null && e.key === "ArrowLeft") setGrande((g) => ((g ?? 0) + 7) % 8);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [grande, alCerrar]);

  return (
    <div role="dialog" aria-label="Vistas para la IA" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 10, overflow: "auto" }}>
      <div style={{ background: "#fff", borderRadius: 8, padding: 10, width: "100%", maxWidth: 980 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h3 style={{ fontSize: 14, margin: 0, flex: 1 }}>Vistas para la IA · {titulo}</h3>
          <button style={boton} onClick={alCerrar}>Cerrar</button>
        </div>
        <p style={{ fontSize: 12, margin: "6px 0", color: "var(--tc-gray-600)" }}>
          Así verá la IA esta foto: 8 vistas de 90° alrededor del trípode, con los elementos del punto marcados y numerados. Revise que cada número caiga sobre su
          elemento; si no caen, recalibre el rumbo del punto. Todavía no se envía nada a la IA.
        </p>
        {error && <p style={{ color: "#b3261e", fontSize: 12 }}>No se pudieron armar las vistas: {error}</p>}
        {!vistas && !error && <p style={{ fontSize: 12 }}>⏳ {avance || "Preparando…"}</p>}
        {vistas && grande === null && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 6 }}>
            {vistas.map((v, k) => (
              <button key={k} onClick={() => setGrande(k)} title="Ver en grande" style={{ border: "1px solid var(--tc-gray-200)", padding: 0, background: "#111", cursor: "zoom-in", borderRadius: 4, overflow: "hidden", position: "relative" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.url} alt={`Vista ${k + 1}`} style={{ width: "100%", display: "block" }} />
                <span style={{ position: "absolute", left: 4, top: 4, background: "rgba(0,0,0,.65)", color: "#fff", fontSize: 11, padding: "1px 5px", borderRadius: 3 }}>Vista {k + 1}</span>
              </button>
            ))}
          </div>
        )}
        {vistas && grande !== null && (
          <div>
            <div style={{ display: "flex", gap: 6, marginBottom: 6, alignItems: "center" }}>
              <button style={boton} onClick={() => setGrande(null)}>← Las 8 vistas</button>
              <button style={boton} onClick={() => setGrande((grande + 7) % 8)}>‹ Anterior</button>
              <button style={boton} onClick={() => setGrande((grande + 1) % 8)}>Siguiente ›</button>
              <span style={{ fontSize: 12 }}>Vista {grande + 1} de 8</span>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={vistas[grande].url} alt={`Vista ${grande + 1}`} style={{ width: "100%", maxWidth: LADO, display: "block", margin: "0 auto", borderRadius: 4 }} />
          </div>
        )}
        {marcas.length > 0 && (
          <div style={{ marginTop: 8, fontSize: 11.5, columns: "220px", columnGap: 12 }}>
            {marcas.map((m) => (
              <div key={m.clave} style={{ breakInside: "avoid", display: "flex", gap: 4, alignItems: "center" }}>
                <span style={{ minWidth: 18, height: 16, borderRadius: 8, background: m.color, border: "1px solid #111", fontSize: 10, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{m.numero}</span>
                {m.nombre}
              </div>
            ))}
          </div>
        )}
        {marcas.length === 0 && <p style={{ fontSize: 12, color: "#8a6d00" }}>Este punto no tiene elementos del modelo asociados (o no están en los modelos cargados): las vistas salen sin marcas.</p>}
      </div>
    </div>
  );
}
