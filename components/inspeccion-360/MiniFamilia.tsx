// The small drawing of an element's family in the list of the point's elements (fase 2 of the sheet
// in tabs, 09-12-2026): one simple isometric drawing per family (lib/inspeccion-360/familias.ts),
// drawn here as SVG, so nothing is downloaded or stored.

import type { ReactNode } from "react";
import { type Familia, NOMBRE_FAMILIA } from "../../lib/inspeccion-360/familias";

// Each drawing in a 40 × 40 box.
const DIBUJOS: Record<Familia, ReactNode> = {
  muro: (
    <>
      <path d="M8 12L26 6V28L8 34Z" fill="#9EA1A5" />
      <path d="M26 6L32 9V31L26 28Z" fill="#7F8286" />
      <path d="M8 12L14 15L32 9L26 6Z" fill="#C3C5C8" />
      <path d="M8 17L26 11M8 22.5L26 16.5M8 28L26 22M14 10V15.5M20 8V13.5M11 15.5V21M17 13.5V19M23 11.5V17M14 20.5V26M20 18.5V24M11 26V31.5M17 24V29.5M23 22V27.5" stroke="#86898D" strokeWidth={0.8} />
    </>
  ),
  particion: (
    <>
      <path d="M8 12L26 6V28L8 34Z" fill="#3FA796" />
      <path d="M26 6L29 7.5V29.5L26 28Z" fill="#2E8577" />
      <path d="M8 12L11 13.5L29 7.5L26 6Z" fill="#8FD3C7" />
      <path d="M10 13.3L27.5 7.4" stroke="#F4F4F2" strokeWidth={1.2} />
    </>
  ),
  fachada: (
    <>
      <path d="M8 12L26 6V28L8 34Z" fill="#9CC9E8" />
      <path d="M26 6L29 7.5V29.5L26 28Z" fill="#5E8FB3" />
      <path d="M8 12L11 13.5L29 7.5L26 6Z" fill="#C9E2F3" />
      <path d="M14 10V32M20 8V30M8 23L26 17" stroke="#EAF3FA" strokeWidth={1.3} />
      <path d="M10 15L13 14" stroke="#fff" strokeWidth={1} opacity={0.8} />
    </>
  ),
  losa: (
    <>
      <path d="M4 20L20 12L36 20L20 28Z" fill="#C8CACD" />
      <path d="M4 20V24L20 32V28Z" fill="#A6A9AD" />
      <path d="M20 28V32L36 24V20Z" fill="#8F9296" />
    </>
  ),
  columna: (
    <>
      <path d="M15 8L20 5.5L25 8L20 10.5Z" fill="#D2D4D6" />
      <path d="M15 8V33L20 35.5V10.5Z" fill="#A9ACB0" />
      <path d="M20 10.5V35.5L25 33V8Z" fill="#8C8F93" />
    </>
  ),
  viga: (
    <>
      <path d="M4 20L26 9L34 13L12 24Z" fill="#C8CACD" />
      <path d="M12 24L34 13V19L12 30Z" fill="#8F9296" />
      <path d="M4 20L12 24V30L4 26Z" fill="#A9ACB0" />
    </>
  ),
  puerta: (
    <>
      <path d="M12 8L26 4V34L12 38Z" fill="#B87A3F" />
      <path d="M26 4L28 5V35L26 34Z" fill="#8F5C2C" />
      <path d="M14.5 10L24 7.3V31L14.5 34Z" fill="none" stroke="#8F5C2C" strokeWidth={0.9} />
      <circle cx={23} cy={20} r={1.1} fill="#3D2A16" />
    </>
  ),
  ventana: (
    <>
      <path d="M10 11L28 5V25L10 31Z" fill="#DDEBF5" stroke="#6B6E72" strokeWidth={1.5} />
      <path d="M28 5L30 6V26L28 25Z" fill="#8E9195" />
      <path d="M19 8V28M10 21L28 15" stroke="#6B6E72" strokeWidth={1.2} />
      <path d="M8 32L30 25L32 26L10 33Z" fill="#B5B8BB" />
    </>
  ),
  mueble: (
    <>
      <path d="M6 15L20 8L34 15V29L20 36L6 29Z" fill="#C9A27A" />
      <path d="M6 15L20 22L34 15L20 8Z" fill="#E9E6E1" />
      <path d="M20 22V36L34 29V15Z" fill="#B5885E" />
      <path d="M8 18.5L18 23.5V33L8 28Z" fill="#D8B58F" stroke="#9C7148" strokeWidth={0.8} />
      <path d="M13 21V30.5" stroke="#9C7148" strokeWidth={0.8} />
      <circle cx={11} cy={24} r={0.9} fill="#5C4127" />
      <circle cx={15.5} cy={26.5} r={0.9} fill="#5C4127" />
    </>
  ),
  escalera: (
    <>
      <path d="M6 34V28H12V22H18V16H24V10H30V34Z" fill="#A9ACB0" />
      <path d="M30 34V10L34 7V31Z" fill="#8C8F93" />
      <path d="M6 28H12L16 25H10ZM12 22H18L22 19H16ZM18 16H24L28 13H22ZM24 10H30L34 7H28Z" fill="#D2D4D6" />
    </>
  ),
  rampa: (
    <>
      <path d="M6 32H30V20Z" fill="#A9ACB0" />
      <path d="M6 32L30 20L35 17L11 29Z" fill="#C8CACD" />
      <path d="M30 32L35 29V17L30 20Z" fill="#8C8F93" />
    </>
  ),
  baranda: (
    <>
      <path d="M6 30L34 22" stroke="#9EA1A5" strokeWidth={2} />
      <path d="M11 14.6V28.6M14 13.7V27.7M20 12V26M23 11.1V25.1M29 9.4V23.4" stroke="#9EA1A5" strokeWidth={0.9} />
      <path d="M8 15.4V29.4M17 12.9V26.9M26 10.3V24.3M33 8.3V22.3" stroke="#5F6368" strokeWidth={1.8} />
      <path d="M6 16L34 8" stroke="#5F6368" strokeWidth={2.4} strokeLinecap="round" />
    </>
  ),
  cubierta: (
    <>
      <path d="M6 26L14 14L22 26Z" fill="#E6C3B3" />
      <path d="M14 14L30 7L38 19L22 26Z" fill="#C2614A" />
      <path d="M18 12.3L26 24.2M22 10.5L30 22.5M26 8.8L34 20.8" stroke="#A44D38" strokeWidth={0.8} />
      <path d="M14 14L30 7" stroke="#8E3F2D" strokeWidth={1.4} />
    </>
  ),
  enchape: (
    <>
      <path d="M4 22V24L20 32V30Z" fill="#CFC8BA" />
      <path d="M20 30V32L36 24V22Z" fill="#B8B0A0" />
      <path d="M4 22L20 14L36 22L20 30Z" fill="#EEE9DF" />
      <path d="M8 20L24 28M12 18L28 26M16 16L32 24M8 24L24 16M12 26L28 18M16 28L32 20" stroke="#BDB4A3" strokeWidth={0.8} />
    </>
  ),
  zapata: (
    <>
      <path d="M6 24L20 17L34 24L20 31Z" fill="#C8CACD" />
      <path d="M6 24V28L20 35V31Z" fill="#A6A9AD" />
      <path d="M20 31V35L34 28V24Z" fill="#8F9296" />
      <path d="M17 12V22L20 23.5V13.5Z" fill="#A9ACB0" />
      <path d="M20 13.5V23.5L23 22V12Z" fill="#8C8F93" />
      <path d="M17 12L20 10.5L23 12L20 13.5Z" fill="#D2D4D6" />
    </>
  ),
  pilote: (
    <>
      <path d="M15 8V32A5 2.2 0 0 0 25 32V8Z" fill="#A9ACB0" />
      <path d="M20 10.2V34.2A5 2.2 0 0 0 25 32V8A5 2.2 0 0 1 20 10.2Z" fill="#8C8F93" />
      <ellipse cx={20} cy={8} rx={5} ry={2.2} fill="#D2D4D6" />
    </>
  ),
  placa: (
    <>
      <path d="M4 22V23.6L20 31.6V30Z" fill="#9EA1A5" />
      <path d="M20 30V31.6L36 23.6V22Z" fill="#8C8F93" />
      <path d="M4 22L20 14L36 22L20 30Z" fill="#B9BCBF" />
      <circle cx={12} cy={22} r={1} fill="#7F8286" />
      <circle cx={28} cy={22} r={1} fill="#7F8286" />
    </>
  ),
  perfil: (
    <>
      <path d="M4 24L28 12L36 16L12 28Z" fill="#B5B8BB" />
      <path d="M4 24V27L12 31V28Z" fill="#8F9296" />
      <path d="M12 28V31L36 19V16Z" fill="#9EA1A5" />
    </>
  ),
  tuberia: (
    <>
      <path d="M7 27L31 15" stroke="#3F72A6" strokeWidth={7} strokeLinecap="round" />
      <path d="M8 24.6L30 13.6" stroke="#8DB6DE" strokeWidth={1.8} strokeLinecap="round" />
      <path d="M17 19.2L19.6 25" stroke="#2C5680" strokeWidth={1.6} />
    </>
  ),
  ducto: (
    <>
      <path d="M4 18L26 7L34 11L12 22Z" fill="#DDE4EA" />
      <path d="M12 22L34 11V19L12 30Z" fill="#A9B7C3" />
      <path d="M4 18L12 22V30L4 26Z" fill="#C2CDD6" />
      <path d="M19 18.5V26.5M26 15V23" stroke="#8D9CA9" strokeWidth={0.9} />
    </>
  ),
  cable: (
    <>
      <path d="M4 22L26 11L34 15L12 26Z" fill="#B0B7BE" />
      <path d="M8 22L28 12M10 23.5L30 13.5" stroke="#E8A33A" strokeWidth={1.5} />
      <path d="M9 23L29 13" stroke="#3A7BD5" strokeWidth={1.5} />
      <path d="M12 26L34 15V19L12 30Z" fill="#8D959D" />
      <path d="M4 22V25L12 29V26Z" fill="#9AA2A9" />
    </>
  ),
  sanitario: (
    <>
      <path d="M12 7H28V17H12Z" fill="#F4F6F8" stroke="#B8C0C8" strokeWidth={1} />
      <path d="M15 28H25L24 35H16Z" fill="#F4F6F8" stroke="#B8C0C8" strokeWidth={1} />
      <ellipse cx={20} cy={23} rx={10} ry={6} fill="#fff" stroke="#B8C0C8" strokeWidth={1} />
      <ellipse cx={20} cy={23} rx={6} ry={3.4} fill="#E3EAF1" />
    </>
  ),
  luminaria: (
    <>
      <path d="M20 3V12" stroke="#6B6E72" strokeWidth={1.2} />
      <ellipse cx={20} cy={25} rx={8} ry={3} fill="#FFF3B0" />
      <path d="M10 23Q20 6 30 23Z" fill="#F2C94C" stroke="#C9A227" strokeWidth={1} />
      <path d="M12 30L10 34M20 31V35M28 30L30 34" stroke="#E0B53A" strokeWidth={1.2} strokeLinecap="round" />
    </>
  ),
  terminal: (
    <>
      <path d="M6 20L20 13L34 20L20 27Z" fill="#E6EAEE" stroke="#9AA4AD" strokeWidth={1} />
      <path d="M8.8 18.6L22.8 25.6M11.6 17.2L25.6 24.2M14.4 15.8L28.4 22.8M17.2 14.4L31.2 21.4" stroke="#9AA4AD" strokeWidth={1} />
    </>
  ),
  otro: (
    <>
      <path d="M8 14L20 8L32 14L20 20Z" fill="#D7DADE" />
      <path d="M8 14V28L20 34V20Z" fill="#B3B7BC" />
      <path d="M20 20V34L32 28V14Z" fill="#9A9FA5" />
    </>
  ),
};

/** The family's drawing in a small rounded box (`tam` px a side). */
export default function MiniFamilia({ familia, tam = 30 }: { familia: Familia; tam?: number }) {
  return (
    <span
      role="img"
      aria-label={NOMBRE_FAMILIA[familia]}
      title={NOMBRE_FAMILIA[familia]}
      style={{ width: tam, height: tam, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 6, border: "1px solid #E0E3E8", background: "linear-gradient(160deg, #F3F5F8, #E3E7ED)", overflow: "hidden" }}
    >
      <svg width={tam - 4} height={tam - 4} viewBox="0 0 40 40" aria-hidden>
        {DIBUJOS[familia]}
      </svg>
    </span>
  );
}
