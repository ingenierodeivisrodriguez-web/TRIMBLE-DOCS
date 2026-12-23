// The marker of an element without a reference picture: a drawing of what its
// IFC class is (48 × 48, line only).
const DIBUJOS = {
  muro: "M6 14l24-6 12 5v27l-12 4-24-7zM30 8v36M6 21.5l24-5.5M6 29l24-4M30 16l12 5M30 25l12 3M14 12v7.5M22 18v8M14 27v8",
  piso: "M5 26l19-9 19 9-19 9zM5 26v4l19 9 19-9v-4M14.5 21.5l19 9M33.5 21.5l-19 9",
  cielo: "M6 16l18-8 18 8-18 8zM15 12l18 8M33 12l-18 8M14 28v8M24 32v8M34 28v8",
  puerta: "M12 42V7h24v35M6 42h36M16 11h16v31M28.5 27h.01",
  ventana: "M9 9h30v30H9zM24 9v30M9 24h30M6 39h36",
  escalera: "M7 40h8v-7h8v-7h8v-7h8v-7h3v28z",
  baranda: "M5 14h38M8 14v24M40 14v24M14.5 18v20M21 18v20M27.5 18v20M34 18v20M5 38h38M8 18h32",
  cubierta: "M4 28L24 12l20 16M10 24v14h28V24M4 28l3 2.5L24 17l17 13.5 3-2.5",
  mueble: "M14 8v18h20V8M12 26h24v5H12zM14 31v10M34 31v10M14 14h20",
  espacio: "M8 16l16-8 16 8v18l-16 8-16-8zM8 16l16 8 16-8M24 24v18",
  columna: "M17 8h14v32H17zM12 40h24M12 8h24M22 13v22M26 13v22",
  viga: "M5 20l30-8 8 4v8l-30 9-8-5zM13 24l30-8M13 24v9M5 20l8 4",
  zapata: "M8 30h32v9H8zM19 9h10v21H19zM5 39h38",
  pilote: "M18 7h12v28l-6 8-6-8zM6 14h12M30 14h12",
  refuerzo: "M8 38V12c0-3 5-3 5 0v24M22 40V10M30 40V10M38 40V10M6 18h36M6 30h36",
  tubo: "M6 18h26c5 0 8 3 8 8v14M6 28h20c3 0 4 1 4 4v8M6 15v16M27 40h16",
  valvula: "M6 16l18 10L6 36zM42 16L24 26l18 10zM24 26V12M17 12h14",
  tanque: "M10 13c0-7 28-7 28 0v23c0 7-28 7-28 0zM10 13c0 6 28 6 28 0M10 25c0 6 28 6 28 0",
  equipo: "M8 14h32v24H8zM14 38v4M34 38v4M24 26m-7 0a7 7 0 1 0 14 0 7 7 0 1 0-14 0M24 19v14M17 26h14",
  luz: "M24 6v6M14 24c0-14 20-14 20 0zM10 24h28M24 30v5M15 29l-3 5M33 29l3 5",
  tablero: "M11 7h26v34H11zM17 14h6v6h-6zM27 14h4M27 19h4M17 27h14M17 33h14",
  toma: "M10 10h28v28H10zM19 20v6M29 20v6M21 32h6",
  bandeja: "M5 30l28-14 10 5-28 14zM5 30v6l10 5 28-14v-6M15 35v6M14 25.5l10 5M23 21l10 5",
  aparato: "M12 8h24v9H12zM15 17c0 12 4 14 6 16v8h9v-8c2-2 5-6 5-16M12 17h26",
  extintor: "M18 18h12v23H18zM21 18v-5h6v5M27 13h7M21 10h6M34 13v9",
  terreno: "M4 36c6-8 10-4 14-12s8-6 12 0 8 2 14 8M4 41h40M15 16V8M11 12h8",
  cubo: "M8 16l16-8 16 8v18l-16 8-16-8zM8 16l16 8 16-8M24 24v18",
} as const;

type Dibujo = keyof typeof DIBUJOS;

// First match wins; the words are pieces of the class name (without "Ifc").
const POR_CLASE: [RegExp, Dibujo][] = [
  [/^(CurtainWall|Window|Plate)/i, "ventana"],
  [/^Wall/i, "muro"],
  [/^(Slab|Covering|Pavement)/i, "piso"],
  [/^Door/i, "puerta"],
  [/^(Stair|Ramp)/i, "escalera"],
  [/^Railing/i, "baranda"],
  [/^Roof/i, "cubierta"],
  [/Furni/i, "mueble"],
  [/^(Space|Zone|Building|Project)/i, "espacio"],
  [/^Column/i, "columna"],
  [/^(Beam|Member)/i, "viga"],
  [/^Footing/i, "zapata"],
  [/^Pile/i, "pilote"],
  [/^(Reinforc|Tendon|Fastener|MechanicalFastener)/i, "refuerzo"],
  [/^(CableCarrier|CableSegment|CableFitting)/i, "bandeja"],
  [/(Valve|Damper)/i, "valvula"],
  [/^Tank/i, "tanque"],
  [/FireSuppression/i, "extintor"],
  [/(SanitaryTerminal|WasteTerminal)/i, "aparato"],
  [/^(Pipe|Duct)/i, "tubo"],
  [/(Light|Lamp)/i, "luz"],
  [/(DistributionBoard|Controller|ProtectiveDevice|Switching|CommunicationsAppliance|FlowMeter)/i, "tablero"],
  [/(Outlet|Sensor|Alarm)/i, "toma"],
  [/(Pump|Fan|Chiller|Boiler|Coil|AirTerminal|UnitaryEquipment|Motor|Generator|Transformer|Compressor|Electric|Transport)/i, "equipo"],
  [/^(Site|Geographic|Earthworks|Course|Kerb)/i, "terreno"],
];

export default function IconoClase({ claseIfc, tipo, size = 46 }: { claseIfc: string; tipo: string; size?: number }) {
  const clase = claseIfc.replace(/^Ifc/i, "");
  const dibujo: Dibujo = /^Covering/i.test(clase) && tipo === "CEILING" ? "cielo" : (POR_CLASE.find(([re]) => re.test(clase))?.[1] ?? "cubo");
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={DIBUJOS[dibujo]} />
    </svg>
  );
}
