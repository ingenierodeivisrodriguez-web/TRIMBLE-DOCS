// The model that looks at the marked views of a 360° photo (Fase B of the AI plan): Claude or
// Gemini, with images and an answer in a fixed JSON schema. The keys live in Vercel, the same ones
// the Presupuesto assistant uses (ANTHROPIC_API_KEY, GEMINI_API_KEY), never in the repository.
// Server only.
//
// Vercel variables (all optional but one key):
//   I360_IA_MODELO            model, "claude-…" or "gemini-…". Without it: Claude Sonnet 5.5 when
//                             there is an Anthropic key; otherwise Presupuesto's Gemini model
//                             (PRESUPUESTO_IA_MODELO, when it is a Gemini one) or gemini-3.8-flash
//   PRESUPUESTO_IA_MODELO_RESPALDO  Gemini's backup model, shared with Presupuesto ("no": none)
//   I360_IA_CUPO_MENSUAL_COP  pesos a month per project (default 20000); 0 turns the AI off
//   PRESUPUESTO_IA_TRM        pesos per dollar to price the calls (default 4000), shared with Presupuesto

import Anthropic from "@anthropic-ai/sdk";
import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { errorDeIA } from "../presupuesto/ia/claude";
import { errorDeGemini, mensajeGoogle, MODELO_GEMINI_POR_DEFECTO, MODELO_GEMINI_RESPALDO } from "../presupuesto/ia/gemini";
import { TRM_POR_DEFECTO, type TokensIA } from "../presupuesto/ia/cupo";

export const MODELO_IA_POR_DEFECTO = "claude-sonnet-5-5";
export const CUPO_MENSUAL_POR_DEFECTO_COP = 20_000;

export interface PeticionVision {
  sistema: string;
  /** The data of this photo (the numbered elements). */
  texto: string;
  imagenes: { etiqueta: string; base64: string }[];
  esquema: Record<string, unknown>;
  maxTokens: number;
}

export interface RespuestaVision {
  /** The JSON text of the answer (null when the model refused). */
  texto: string | null;
  modelo: string;
  tokens: TokensIA[];
  /** Why it refused, when it did. */
  rechazo: string | null;
}

export interface ClienteVision {
  modelo: string;
  analizar(p: PeticionVision): Promise<RespuestaVision>;
}

export type ProveedorIA = "anthropic" | "google";

export interface ConfigIA {
  /** False when there is no key or the quota is 0. */
  habilitada: boolean;
  /** Who answers (null: no key). */
  proveedor: ProveedorIA | null;
  modelo: string;
  cupoCop: number;
  trm: number;
  /** Why it is off. */
  motivo: string;
}

type Env = Record<string, string | undefined>;

/** The key of each provider (Gemini's also under its older name GOOGLE_API_KEY). */
export function claveIA(env: Env, proveedor: ProveedorIA): string | undefined {
  return (proveedor === "anthropic" ? env.ANTHROPIC_API_KEY : (env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY))?.trim() || undefined;
}

export function configIA(env: Env): ConfigIA {
  const pedido = env.I360_IA_MODELO?.trim() || "";
  const cupoTexto = env.I360_IA_CUPO_MENSUAL_COP?.trim();
  const cupo = cupoTexto ? Number(cupoTexto) : CUPO_MENSUAL_POR_DEFECTO_COP;
  const trm = Number(env.PRESUPUESTO_IA_TRM);
  const numeros = { cupoCop: Number.isFinite(cupo) && cupo > 0 ? cupo : 0, trm: Number.isFinite(trm) && trm > 0 ? trm : TRM_POR_DEFECTO };
  if (pedido && !pedido.startsWith("gemini") && !pedido.startsWith("claude")) {
    return { ...numeros, modelo: pedido, proveedor: null, habilitada: false, motivo: `I360_IA_MODELO debe ser un modelo de Claude o de Gemini (está «${pedido}»).` };
  }
  // The model named decides the provider; otherwise whichever key is set, Anthropic first.
  const proveedor: ProveedorIA | null = pedido.startsWith("gemini")
    ? "google"
    : pedido.startsWith("claude")
      ? "anthropic"
      : claveIA(env, "anthropic")
        ? "anthropic"
        : claveIA(env, "google")
          ? "google"
          : null;
  const dePresupuesto = env.PRESUPUESTO_IA_MODELO?.trim() || "";
  const modelo = pedido || (proveedor === "google" ? (dePresupuesto.startsWith("gemini") ? dePresupuesto : MODELO_GEMINI_POR_DEFECTO) : MODELO_IA_POR_DEFECTO);
  const base = { ...numeros, modelo, proveedor };
  if (!proveedor) return { ...base, habilitada: false, motivo: "La IA no está configurada en el servidor (falta GEMINI_API_KEY o ANTHROPIC_API_KEY en Vercel)." };
  if (!claveIA(env, proveedor)) {
    return { ...base, habilitada: false, motivo: `I360_IA_MODELO pide «${modelo}», pero falta ${proveedor === "google" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY"} en Vercel.` };
  }
  if (!base.cupoCop) return { ...base, habilitada: false, motivo: "La IA de Inspección 360° está apagada (I360_IA_CUPO_MENSUAL_COP en 0)." };
  return { ...base, habilitada: true, motivo: "" };
}

/** The client of the configured provider, or null when the AI is off. */
export function clienteVision(env: Env, config: ConfigIA): ClienteVision | null {
  if (!config.habilitada || !config.proveedor) return null;
  const clave = claveIA(env, config.proveedor)!;
  if (config.proveedor === "anthropic") return clienteVisionClaude(clave, config.modelo);
  const respaldo = env.PRESUPUESTO_IA_MODELO_RESPALDO?.trim();
  return clienteVisionGemini(clave, config.modelo, respaldo === "no" ? null : respaldo || MODELO_GEMINI_RESPALDO);
}

export function clienteVisionClaude(apiKey: string, modelo: string): ClienteVision {
  // One call per photo; it must end within the server function (60 s): no retries here.
  const client = new Anthropic({ apiKey, maxRetries: 0, timeout: 55_000 });
  return {
    modelo,
    async analizar(p) {
      const contenido: Anthropic.Beta.BetaContentBlockParam[] = [{ type: "text", text: p.texto }];
      for (const img of p.imagenes) {
        contenido.push({ type: "text", text: img.etiqueta });
        contenido.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.base64 } });
      }
      let r: Anthropic.Beta.BetaMessage;
      try {
        r = await client.beta.messages.create({
          model: modelo,
          max_tokens: p.maxTokens,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: [{ type: "text", text: p.sistema, cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: contenido }],
          output_config: { effort: "medium", format: { type: "json_schema", schema: p.esquema } },
        });
      } catch (err) {
        throw errorDeIA(err);
      }
      const texto = r.stop_reason === "refusal" ? null : ((r.content.find((b) => b.type === "text") as Anthropic.Beta.BetaTextBlock | undefined)?.text ?? null);
      const iteraciones = (r.usage.iterations ?? []).filter((i) => i.type === "message" || i.type === "fallback_message") as {
        model?: string | null;
        input_tokens: number;
        output_tokens: number;
        cache_creation_input_tokens: number;
        cache_read_input_tokens: number;
      }[];
      const tokens: TokensIA[] = iteraciones.length
        ? iteraciones.map((i) => ({ modelo: i.model ?? modelo, entrada: i.input_tokens, salida: i.output_tokens, cacheEscritura: i.cache_creation_input_tokens ?? 0, cacheLectura: i.cache_read_input_tokens ?? 0 }))
        : [{ modelo: r.model, entrada: r.usage.input_tokens, salida: r.usage.output_tokens, cacheEscritura: r.usage.cache_creation_input_tokens ?? 0, cacheLectura: r.usage.cache_read_input_tokens ?? 0 }];
      return { texto, modelo: r.model, tokens, rechazo: r.stop_reason === "refusal" ? (r.stop_details?.category ?? "sin categoría") : null };
    },
  };
}

type PeticionGemini = Parameters<GoogleGenAI["models"]["generateContent"]>[0];
type RespuestaGemini = Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;
/** The part of the SDK used (tests pass a fake). */
export interface ModelosGemini {
  generateContent(p: PeticionGemini): Promise<RespuestaGemini>;
}

/** Answers Gemini withholds for safety or policy reasons. */
const BLOQUEOS_GEMINI = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
  FinishReason.IMAGE_SAFETY,
]);

/** Gemini's thinking counts against the output limit: this much room on top of the answer. */
export const MARGEN_PENSAMIENTO = 6_000;

/**
 * Gemini (Google AI Studio) looking at the views. @param respaldo model tried once when the main one
 * fails on Google's side or its quota is used up (null: none).
 */
export function clienteVisionGemini(apiKey: string, modelo: string, respaldo: string | null = MODELO_GEMINI_RESPALDO, modelos?: ModelosGemini): ClienteVision {
  // One call per photo; it must end within the server function (60 s): no retries but the backup.
  const sdk = modelos ?? new GoogleGenAI({ apiKey, httpOptions: { timeout: 50_000 } }).models;
  const pedir = (m: string, p: PeticionVision) => {
    const partes: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [{ text: p.texto }];
    for (const img of p.imagenes) {
      partes.push({ text: img.etiqueta });
      partes.push({ inlineData: { mimeType: "image/jpeg", data: img.base64 } });
    }
    return sdk.generateContent({
      model: m,
      contents: [{ role: "user", parts: partes }],
      config: {
        systemInstruction: p.sistema,
        responseMimeType: "application/json",
        responseJsonSchema: p.esquema,
        maxOutputTokens: p.maxTokens + MARGEN_PENSAMIENTO,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      },
    });
  };
  return {
    modelo,
    async analizar(p) {
      try {
        return leerVisionGemini(await pedir(modelo, p), modelo);
      } catch (err) {
        const fallaDeGoogle = err instanceof ApiError && (err.status >= 500 || err.status === 429);
        if (!fallaDeGoogle || !respaldo || respaldo === modelo) throw errorDeGemini(err);
        console.error(`[i360-ia] ${modelo} falló en Google (${(err as ApiError).status}: ${mensajeGoogle((err as ApiError).message)}); se intenta con ${respaldo}.`);
        try {
          return leerVisionGemini(await pedir(respaldo, p), respaldo);
        } catch (err2) {
          throw errorDeGemini(err2);
        }
      }
    },
  };
}

/** What Gemini answered: the JSON text, the tokens to price it (thinking billed as output), refusals. */
export function leerVisionGemini(
  r: {
    text?: string | undefined;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number };
    promptFeedback?: { blockReason?: string };
    candidates?: { finishReason?: string }[];
  },
  modelo: string,
): RespuestaVision {
  const u = r.usageMetadata ?? {};
  const cache = u.cachedContentTokenCount ?? 0;
  const tokens: TokensIA[] = [
    { modelo, entrada: Math.max((u.promptTokenCount ?? 0) - cache, 0), salida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cacheEscritura: 0, cacheLectura: cache },
  ];
  const bloqueo = r.promptFeedback?.blockReason ?? null;
  const fin = r.candidates?.[0]?.finishReason ?? null;
  if (bloqueo || (fin && BLOQUEOS_GEMINI.has(fin))) return { texto: null, modelo, tokens, rechazo: String(bloqueo ?? fin) };
  if (fin === FinishReason.MAX_TOKENS) return { texto: null, modelo, tokens, rechazo: "la respuesta quedó cortada" };
  return { texto: r.text ?? null, modelo, tokens, rechazo: null };
}
