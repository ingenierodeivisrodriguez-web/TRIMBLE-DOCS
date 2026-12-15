import { ApiError, createRequester, TokenSource } from "../propiedades/client";
import type { SeguimientoResponse } from "./seguimiento";
import type { CurvaSResponse } from "./curvaS";
import type { CambioDisciplina, DatoElemento, DatosModeloResponse, ResultadoLectura } from "./datosModelo";
import type { VistaVisor } from "./vistas";
import type { Calibracion } from "./plano";
import type { CambiosAccion, NuevaAccion } from "./acciones";
import type { AccionDeLista, AccionVista, ReferenciaPisoVista, TorreGuardada, UnidadesYTorres, UnidadVista } from "./service";
import type { DatosTorre, DatosUnidad } from "./unidades";
import type { Caja } from "./elementos";
import type { FotoAMover, FotoMovida } from "./reorganizar";
import { expiresSoon } from "../propiedades/token";
import type { AnalisisVista, AsociacionResponse, CambioEstado, CambiosElementos, DecisionResultado, EstadoIAResponse, EstadoVigente, HistorialElemento, NuevoAnalisis, CambiosPunto, CapturaVista, ConfigI360, ElementoDePunto, ElementosPuntoResponse, ElementoUbicado, EstadoResponse, MiembroProyecto, NuevaSubida, NuevoPunto, Punto, PuntoVista, RefElemento, SubidaResponse, NuevoPlano, PlanoVista, CopiaPlanoCde } from "./types";

export type Progreso = (cargados: number, total: number | null) => void;

/** What the Inspección 360° screens need from the server. */
export interface I360Api {
  estado(): Promise<EstadoResponse>;
  guardarConfig(c: { codigoProyecto: string | null; editores: string[]; inspectores?: string[]; version: number }): Promise<ConfigI360>;
  miembros(): Promise<Pick<MiembroProyecto, "id" | "nombre">[]>;
  puntos(): Promise<PuntoVista[]>;
  crearPunto(p: NuevoPunto): Promise<PuntoVista>;
  editarPunto(id: string, cambios: CambiosPunto): Promise<Punto>;
  capturas(puntoId: string): Promise<CapturaVista[]>;
  /** Registers the capture, puts the photo in the temporary storage and moves it to the CDE. */
  subirFoto(datos: NuevaSubida, archivo: Blob, alAvanzar?: Progreso, alConfirmar?: () => void): Promise<CapturaVista>;
  /** Retries moving an already uploaded photo to the CDE. */
  confirmar(fotoId: string): Promise<CapturaVista>;
  anular(capturaId: string, motivo: string): Promise<CapturaVista>;
  /** The inspector validates a ready photo (bloque 17); it cannot be undone. */
  validarFoto(capturaId: string, nota: string): Promise<CapturaVista>;
  /** Saves the turn that aligns the photo; `anterior` is the saved turn the person was looking at. */
  alinear(capturaId: string, giro: number, anterior: number): Promise<CapturaVista>;
  /** The photo's bytes from the CDE (through the server), reporting progress. */
  foto(fotoId: string, alAvanzar?: Progreso, signal?: AbortSignal): Promise<Blob>;
  /** The model elements a point sees (and the ones a person removed from it). */
  elementos(puntoId: string): Promise<ElementosPuntoResponse>;
  /** Adds / removes / moves elements of a point in one step. */
  asociar(puntoId: string, cambios: CambiosElementos): Promise<AsociacionResponse>;
  /** Which point sees each of these elements. */
  buscarElementos(elementos: RefElemento[]): Promise<ElementoUbicado[]>;
  /** Every element linked to a point in the project. */
  elementosDelProyecto(): Promise<ElementoDePunto[]>;
  /** Whether the AI can be used now and the month's quota. */
  estadoIA(): Promise<EstadoIAResponse>;
  /** Asks the AI for the state of each element of a photo (marked views + numbers). */
  analizar(capturaId: string, datos: NuevoAnalisis): Promise<AnalisisVista>;
  /** The AI analyses of a photo, newest first. */
  analisis(capturaId: string): Promise<AnalisisVista[]>;
  /** One of the views an analysis saw (of the photo analysed, or of the previous one). */
  vistaAnalisis(analisisId: string, n: number, cual?: "actual" | "anterior"): Promise<Blob>;
  /** What the AI saw of an element at each date, and its validated states. */
  historial(ref: RefElemento): Promise<HistorialElemento>;
  /** Accepts or corrects the AI's proposals. */
  validar(decisiones: DecisionResultado[]): Promise<{ validados: number; omitidos: number; sinPorcentaje?: boolean }>;
  /** A state and % changed by hand from the element's history (bloque 14). */
  cambiarEstado(cambio: CambioEstado): Promise<EstadoVigente>;
  /** The last validated state of every element of the project. */
  estados(): Promise<EstadoVigente[]>;
  /** The cuadro de seguimiento de obra (with `capturaId`: that photo's elements too). */
  seguimiento(peso: number, capturaId?: string): Promise<SeguimientoResponse>;
  /** The cuadro with the elements of each point at its latest photo ("modelo") or of every photo ("todo", for Excel). */
  seguimientoCon(peso: number, incluir: "modelo" | "todo"): Promise<SeguimientoResponse>;
  /** The «Curva S»: every element of the baseline's partidas with its planned shares and validated states. */
  curvaS(): Promise<CurvaSResponse>;
  /** ⚙ › Datos del modelo: the elements linked in the Presupuesto, the models with their discipline and the counts. */
  datosModelo(): Promise<DatosModeloResponse>;
  /** One batch (at most MAX_TANDA) of what the viewer read of the linked elements. */
  guardarDatosModelo(elementos: DatoElemento[]): Promise<ResultadoLectura>;
  /** Gives the stored elements the floor the reference floors give today. */
  actualizarPisosModelo(): Promise<{ actualizados: number }>;
  guardarDisciplinas(cambios: CambioDisciplina[]): Promise<{ guardados: number }>;
  /** Leaves elements for this person's 3D viewer panel to highlight; the models, the one with most elements first. */
  pedirVista(vista: VistaVisor): Promise<{ elementos: number; modelos: string[] }>;
  /** The viewer panel takes, once, what this person asked to highlight (null: nothing pending). */
  tomarVista(): Promise<VistaVisor | null>;
  /** The floor's background plan in force, or null. */
  plano(torre: string, piso: string): Promise<PlanoVista | null>;
  /** Every floor's plan in force. */
  planos(): Promise<PlanoVista[]>;
  /** The actions pinned on a point's photos. */
  acciones(puntoId: string): Promise<AccionVista[]>;
  /** Every action of the project (the list), with the date of its photo. */
  accionesProyecto(): Promise<AccionDeLista[]>;
  crearAccion(puntoId: string, datos: NuevaAccion): Promise<AccionVista>;
  editarAccion(id: string, cambios: CambiosAccion): Promise<AccionVista>;
  anularAccion(id: string, version: number, motivo: string): Promise<AccionVista>;
  /** Where the action is on the floor map (null: back to the spot worked out from the photo) and/or on the photo. */
  ubicarAccion(id: string, version: number, sitio: { planta?: { x: number; y: number } | null; yaw?: number; pitch?: number }): Promise<AccionVista>;
  /** Renames a floor: its points change code and its plan moves with it (editors). */
  renombrarPiso(torre: string, piso: string, nuevaTorre: string, nuevoPiso: string): Promise<{ torre: string; piso: string; puntos: number; plano: boolean }>;
  /** Removes a floor without active points; its plan stops being in force with the reason (editors). */
  quitarPiso(torre: string, piso: string, motivo: string): Promise<{ plano: boolean }>;
  /** The reference element in force of every floor. */
  referenciasPisos(): Promise<ReferenciaPisoVista[]>;
  /** The constructive units and the towers in force (bloque 12). */
  unidades(): Promise<UnidadesYTorres>;
  /** Creates a unit (`clave` null, version 0) or changes one (editors); `version`: the unit in force's. */
  guardarUnidad(clave: string | null, datos: DatosUnidad, version: number): Promise<UnidadVista>;
  /** The unit stops being in force; its towers are left without a unit (editors). */
  quitarUnidad(clave: string, version: number, motivo: string): Promise<{ clave: string }>;
  /** A tower code's name and unit (editors); `version`: the tower in force's, 0 without one. With `nuevaTorre` its code changes too (its points, plans and floors move to it). */
  guardarTorre(torre: string, datos: DatosTorre & { nuevaTorre?: string }, version: number): Promise<TorreGuardada>;
  /** The tower code goes back to no name or unit (editors; a tower added by mistake). */
  quitarTorre(torre: string, version: number, motivo: string): Promise<{ torre: string }>;
  /** Saves the element(s) of the 3D model that say where a floor is (editors); `version` of the one in force, 0 without one. */
  asociarPiso(datos: { torre: string; piso: string; refs: RefElemento[]; nombre: string; caja: Caja; version: number }): Promise<ReferenciaPisoVista>;
  /** A new background plan for a floor (editors). */
  subirPlano(datos: NuevoPlano): Promise<PlanoVista>;
  /** Calibrates the plan in force again (editors). */
  calibrarPlano(id: string, version: number, calibracion: Calibracion): Promise<PlanoVista>;
  /** The plan's image. */
  imagenPlano(id: string): Promise<Blob>;
  /** Copies the floor's plan in force to «<carpeta> / _Configuracion_y_Planos» in Trimble Connect (`soloSiFalta`: leaves a floor whose file is already there). */
  copiarPlanoCde(id: string, soloSiFalta?: boolean): Promise<CopiaPlanoCde>;
  /** The photos still in the old folder structure and where each goes (administrators). */
  fotosAntiguas(): Promise<FotoAMover[]>;
  /** Copies one old photo to its unit's folder with the new name; the original stays (administrators). */
  reorganizarFoto(fotoId: string): Promise<FotoMovida>;
}

/** PUT to the signed URL with upload progress (fetch has none for uploads). */
function subirArchivo(url: string, archivo: Blob, alAvanzar?: Progreso): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "image/jpeg");
    xhr.upload.onprogress = (e) => alAvanzar?.(e.loaded, e.lengthComputable ? e.total : archivo.size);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(`El almacenamiento rechazó la foto (HTTP ${xhr.status}): ${xhr.responseText.slice(0, 200)}`, xhr.status)));
    xhr.onerror = () => reject(new ApiError("No se pudo enviar la foto (revise la conexión).", 0));
    xhr.send(archivo);
  });
}

async function leerConProgreso(res: Response, alAvanzar?: Progreso): Promise<Blob> {
  const total = Number(res.headers.get("content-length")) || null;
  if (!res.body) return new Blob([await res.arrayBuffer()], { type: "image/jpeg" });
  const reader = res.body.getReader();
  const partes: Uint8Array[] = [];
  let cargados = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    partes.push(value);
    cargados += value.length;
    alAvanzar?.(cargados, total);
  }
  return new Blob(partes as BlobPart[], { type: "image/jpeg" });
}

export function i360Api(projectId: string, auth: TokenSource): I360Api {
  const request = createRequester("/api/inspeccion-360", projectId, auth);
  const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
  /** A GET of bytes with the session's token (renewed once if it expired). */
  async function conToken(url: string, signal?: AbortSignal): Promise<Response> {
    const send = (token: string) => fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
    let token = auth.get();
    if (auth.refresh && (!token || expiresSoon(token))) token = (await auth.refresh()) || token;
    let res = await send(token);
    if (res.status === 401 && auth.refresh) {
      const fresh = await auth.refresh();
      if (fresh) res = await send(fresh);
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
    }
    return res;
  }
  return {
    estado: () => request<EstadoResponse>("/estado"),
    guardarConfig: (c) => request<ConfigI360>("/config", { method: "PUT", body: JSON.stringify(c) }),
    miembros: () => request<Pick<MiembroProyecto, "id" | "nombre">[]>("/miembros"),
    puntos: () => request<PuntoVista[]>("/puntos"),
    crearPunto: (p) => request<PuntoVista>("/puntos", json(p)),
    editarPunto: (id, cambios) => request<Punto>(`/puntos/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(cambios) }),
    capturas: (puntoId) => request<CapturaVista[]>(`/puntos/${encodeURIComponent(puntoId)}/capturas`),
    async subirFoto(datos, archivo, alAvanzar, alConfirmar) {
      const s = await request<SubidaResponse>("/subidas", json(datos));
      await subirArchivo(s.url, archivo, alAvanzar);
      alConfirmar?.();
      return request<CapturaVista>(`/subidas/${encodeURIComponent(s.captura.foto!.id)}/confirmar`, { method: "POST" });
    },
    confirmar: (fotoId) => request<CapturaVista>(`/subidas/${encodeURIComponent(fotoId)}/confirmar`, { method: "POST" }),
    anular: (capturaId, motivo) => request<CapturaVista>(`/capturas/${encodeURIComponent(capturaId)}/anular`, json({ motivo })),
    validarFoto: (capturaId, nota) => request<CapturaVista>(`/capturas/${encodeURIComponent(capturaId)}/validar`, json({ nota })),
    alinear: (capturaId, giro, anterior) => request<CapturaVista>(`/capturas/${encodeURIComponent(capturaId)}/giro`, { method: "PUT", body: JSON.stringify({ giro, anterior }) }),
    elementos: (puntoId) => request<ElementosPuntoResponse>(`/puntos/${encodeURIComponent(puntoId)}/elementos`),
    asociar: (puntoId, cambios) => request<AsociacionResponse>(`/puntos/${encodeURIComponent(puntoId)}/elementos`, json(cambios)),
    buscarElementos: (elementos) => request<ElementoUbicado[]>("/elementos", json({ elementos })),
    elementosDelProyecto: () => request<ElementoDePunto[]>("/elementos"),
    estadoIA: () => request<EstadoIAResponse>("/ia"),
    analizar: (capturaId, datos) => request<AnalisisVista>(`/capturas/${encodeURIComponent(capturaId)}/analisis`, json(datos)),
    analisis: (capturaId) => request<AnalisisVista[]>(`/capturas/${encodeURIComponent(capturaId)}/analisis`),
    async vistaAnalisis(analisisId, n, cual = "actual") {
      const res = await conToken(`/api/inspeccion-360/analisis/${encodeURIComponent(analisisId)}/vistas/${n}?projectId=${encodeURIComponent(projectId)}${cual === "anterior" ? "&cual=anterior" : ""}`);
      return new Blob([await res.arrayBuffer()], { type: "image/jpeg" });
    },
    validar: (decisiones) => request<{ validados: number; omitidos: number; sinPorcentaje?: boolean }>("/resultados", json({ decisiones })),
    cambiarEstado: (cambio) => request<EstadoVigente>("/estados", json(cambio)),
    estados: () => request<EstadoVigente[]>("/estados"),
    planos: () => request<PlanoVista[]>("/planos"),
    accionesProyecto: () => request<AccionDeLista[]>("/acciones"),
    acciones: (puntoId) => request<AccionVista[]>(`/puntos/${encodeURIComponent(puntoId)}/acciones`),
    crearAccion: (puntoId, datos) => request<AccionVista>(`/puntos/${encodeURIComponent(puntoId)}/acciones`, json(datos)),
    editarAccion: (id, cambios) => request<AccionVista>(`/acciones/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify(cambios) }),
    anularAccion: (id, version, motivo) => request<AccionVista>(`/acciones/${encodeURIComponent(id)}/anular`, json({ version, motivo })),
    ubicarAccion: (id, version, sitio) => request<AccionVista>(`/acciones/${encodeURIComponent(id)}/planta`, { method: "PUT", body: JSON.stringify({ version, ...sitio }) }),
    plano: (torre, piso) => request<PlanoVista | null>(`/planos?torre=${encodeURIComponent(torre)}&piso=${encodeURIComponent(piso)}`),
    subirPlano: (datos) => request<PlanoVista>("/planos", json(datos)),
    renombrarPiso: (torre, piso, nuevaTorre, nuevoPiso) => request<{ torre: string; piso: string; puntos: number; plano: boolean }>("/pisos/renombrar", json({ torre, piso, nuevaTorre, nuevoPiso })),
    quitarPiso: (torre, piso, motivo) => request<{ plano: boolean }>("/pisos/quitar", json({ torre, piso, motivo })),
    referenciasPisos: () => request<ReferenciaPisoVista[]>("/pisos"),
    unidades: () => request<UnidadesYTorres>("/unidades"),
    guardarUnidad: (clave, datos, version) => request<UnidadVista>("/unidades", json({ clave, ...datos, version })),
    quitarUnidad: (clave, version, motivo) => request<{ clave: string }>("/unidades/quitar", json({ clave, version, motivo })),
    guardarTorre: (torre, datos, version) => request<TorreGuardada>("/unidades/torre", json({ torre, ...datos, version })),
    quitarTorre: (torre, version, motivo) => request<{ torre: string }>("/unidades/torre/quitar", json({ torre, version, motivo })),
    asociarPiso: (datos) => request<ReferenciaPisoVista>("/pisos", json(datos)),
    fotosAntiguas: () => request<FotoAMover[]>("/fotos/antiguas"),
    reorganizarFoto: (fotoId) => request<FotoMovida>(`/fotos/${encodeURIComponent(fotoId)}/reorganizar`, { method: "POST" }),
    copiarPlanoCde: (id, soloSiFalta = false) => request<CopiaPlanoCde>(`/planos/${encodeURIComponent(id)}/cde${soloSiFalta ? "?soloSiFalta=1" : ""}`, { method: "POST" }),
    calibrarPlano: (id, version, calibracion) => request<PlanoVista>(`/planos/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ version, calibracion }) }),
    async imagenPlano(id) {
      const res = await conToken(`/api/inspeccion-360/planos/${encodeURIComponent(id)}/imagen?projectId=${encodeURIComponent(projectId)}`);
      return new Blob([await res.arrayBuffer()], { type: "image/jpeg" });
    },
    seguimientoCon: (peso, incluir) => request<SeguimientoResponse>(`/seguimiento?peso=${peso}&incluir=${incluir}`),
    curvaS: () => request<CurvaSResponse>("/curva-s"),
    datosModelo: () => request<DatosModeloResponse>("/datos-modelo"),
    guardarDatosModelo: (elementos) => request<ResultadoLectura>("/datos-modelo", json({ elementos })),
    actualizarPisosModelo: () => request<{ actualizados: number }>("/datos-modelo/pisos", json({})),
    guardarDisciplinas: (cambios) => request<{ guardados: number }>("/datos-modelo/disciplinas", json({ cambios })),
    pedirVista: (vista) => request<{ elementos: number; modelos: string[] }>("/vistas", json(vista)),
    tomarVista: async () => (await request<{ vista: VistaVisor | null }>("/vistas/tomar", json({}))).vista,
    seguimiento: (peso, capturaId) => request<SeguimientoResponse>(`/seguimiento?peso=${peso}${capturaId ? `&capturaId=${encodeURIComponent(capturaId)}` : ""}`),
    historial: (ref) => request<HistorialElemento>(`/elementos/historial?modelId=${encodeURIComponent(ref.modelId)}&guid=${encodeURIComponent(ref.guid)}`),
    async foto(fotoId, alAvanzar, signal) {
      const url = `/api/inspeccion-360/fotos/${encodeURIComponent(fotoId)}/contenido?projectId=${encodeURIComponent(projectId)}`;
      const send = (token: string) => fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
      let token = auth.get();
      if (auth.refresh && (!token || expiresSoon(token))) token = (await auth.refresh()) || token;
      let res = await send(token);
      if (res.status === 401 && auth.refresh) {
        const fresh = await auth.refresh();
        if (fresh) res = await send(fresh);
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new ApiError(body.error ?? `Error ${res.status}`, res.status, body.code);
      }
      return leerConProgreso(res, alAvanzar);
    },
  };
}
