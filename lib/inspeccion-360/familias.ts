// The family of a model element, for its small drawing in the list of the point's elements
// (fase 2 of the sheet in tabs, 09-12-2026). It comes from the IFC class and, where the class is
// not enough (a drywall partition and a block wall are both IFCWALL; a proxy may be a cabinet),
// from words in the element's name. Nothing is stored: it is worked out each time.

import { claseNormal } from "./elementos";

export const FAMILIAS = [
  "muro",
  "particion",
  "fachada",
  "losa",
  "columna",
  "viga",
  "puerta",
  "ventana",
  "mueble",
  "escalera",
  "rampa",
  "baranda",
  "cubierta",
  "enchape",
  "zapata",
  "pilote",
  "placa",
  "perfil",
  "tuberia",
  "ducto",
  "cable",
  "sanitario",
  "luminaria",
  "terminal",
  "otro",
] as const;
export type Familia = (typeof FAMILIAS)[number];

/** The family's name, for the drawing's tooltip. */
export const NOMBRE_FAMILIA: Record<Familia, string> = {
  muro: "Muro de mampostería o concreto",
  particion: "Partición liviana (drywall, tabique)",
  fachada: "Fachada de vidrio",
  losa: "Losa",
  columna: "Columna",
  viga: "Viga",
  puerta: "Puerta",
  ventana: "Ventana",
  mueble: "Mueble",
  escalera: "Escalera",
  rampa: "Rampa",
  baranda: "Baranda",
  cubierta: "Cubierta",
  enchape: "Enchape / acabado",
  zapata: "Zapata",
  pilote: "Pilote",
  placa: "Placa",
  perfil: "Perfil",
  tuberia: "Tubería",
  ducto: "Ducto",
  cable: "Bandeja / cable",
  sanitario: "Aparato sanitario",
  luminaria: "Luminaria",
  terminal: "Rejilla / terminal",
  otro: "Otro elemento",
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const PARTICION = /tabique|particion|drywall|dry wall|yeso|gypsum|superboard|fibrocemento|board|liviano/;
const FACHADA = /cortina|curtain|vidrio|glass/;

/** Families a proxy (IFCBUILDINGELEMENTPROXY) can be told by its name; the first that matches wins. */
const POR_NOMBRE: [RegExp, Familia][] = [
  [/mueble|meson|closet|gabinete|alacena|cocina integral|cabinet/, "mueble"],
  [/puerta|door/, "puerta"],
  [/ventana|window/, "ventana"],
  [/baranda|pasamanos|railing/, "baranda"],
  [/escalera|stair/, "escalera"],
  [/sanitario|inodoro|lavamanos|lavaplatos|ducha|orinal/, "sanitario"],
  [/lampara|luminaria|light/, "luminaria"],
];

/** The family of an element: by its IFC class, and by its name where the class is not enough. */
export function familiaDe(clase: string, nombre = ""): Familia {
  const c = claseNormal(clase);
  const n = sinTildes(nombre);
  if (/^IFCCURTAINWALL/.test(c)) return "fachada";
  if (/^IFCWALL/.test(c)) return FACHADA.test(n) ? "fachada" : PARTICION.test(n) ? "particion" : "muro";
  const tabla: [RegExp, Familia][] = [
    [/^IFCDOOR/, "puerta"],
    [/^IFCWINDOW/, "ventana"],
    [/^IFCCOLUMN/, "columna"],
    [/^IFCBEAM/, "viga"],
    [/^IFCSLAB/, "losa"],
    [/^IFCROOF/, "cubierta"],
    [/^IFCCOVERING/, "enchape"],
    [/^IFCSTAIR/, "escalera"],
    [/^IFCRAMP/, "rampa"],
    [/^IFCRAILING/, "baranda"],
    [/^IFCPLATE/, "placa"],
    [/^IFCMEMBER/, "perfil"],
    [/^IFCFOOTING/, "zapata"],
    [/^IFCPILE/, "pilote"],
    [/^IFCSANITARYTERMINAL/, "sanitario"],
    [/^IFCFURNI/, "mueble"],
    [/^IFCPIPE/, "tuberia"],
    [/^IFCDUCT/, "ducto"],
    [/^IFCCABLE/, "cable"],
    [/^IFCLIGHTFIXTURE|^IFCLAMP/, "luminaria"],
    [/^IFCFLOWTERMINAL|^IFCAIRTERMINAL/, "terminal"],
  ];
  const porClase = tabla.find(([r]) => r.test(c))?.[1];
  if (porClase) return porClase;
  return POR_NOMBRE.find(([r]) => r.test(n))?.[1] ?? "otro";
}
