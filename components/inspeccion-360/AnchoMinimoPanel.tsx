"use client";

// Keeps the 3D viewer panel's content at least ANCHO_MINIMO_PANEL wide. Trimble Connect decides the panel's
// width, so when it opens narrower the content scrolls sideways (it never squeezes) and a strip at the top
// asks the person to drag the panel's right edge.
import { useEffect, useState } from "react";
import { ANCHO_MINIMO_PANEL, avisoAnchoPanel } from "../../lib/inspeccion-360/anchoPanel";

export default function AnchoMinimoPanel({ children }: { children: React.ReactNode }) {
  const [ancho, setAncho] = useState(0);
  useEffect(() => {
    const medir = () => setAncho(window.innerWidth);
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, []);
  const aviso = avisoAnchoPanel(ancho);
  return (
    <div style={{ minWidth: ANCHO_MINIMO_PANEL }}>
      {aviso && (
        <div
          role="status"
          style={{
            position: "sticky",
            top: 0,
            left: 0,
            zIndex: 50,
            width: ancho,
            boxSizing: "border-box",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 10px",
            background: "#0063A3",
            color: "#fff",
            fontSize: 12,
            lineHeight: 1.35,
            boxShadow: "0 1px 4px rgba(0,0,0,.25)",
          }}
        >
          <span style={{ fontSize: 18, lineHeight: 1, flex: "none" }} aria-hidden="true">
            ↔
          </span>
          <span>{aviso}</span>
        </div>
      )}
      {children}
    </div>
  );
}
