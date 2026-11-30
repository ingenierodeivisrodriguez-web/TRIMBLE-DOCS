// The model that looks at the marked views of a 360° photo (Fase B of the AI plan): Claude with
// images and an answer in a fixed JSON schema. The key lives in Vercel (ANTHROPIC_API_KEY, the same
// one the Presupuesto assistant uses), never in the repository. Server only.
//
// Vercel variables (all optional but the key):
//   I360_IA_MODELO            model (default claude-sonnet-5-5)
//   I360_IA_CUPO_MENSUAL_COP  pesos a month per project (default 20000); 0 turns the AI off
//   PRESUPUESTO_IA_TRM        pesos per dollar to price the calls (default 4000), shared with Presupuesto

import Anthropic from "@anthropic-ai/sdk";
import { errorDeIA } from "../presupuesto/ia/claude";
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

export interface ConfigIA {
  /** False when there is no key or the quota is 0. */
  habilitada: boolean;
  modelo: string;
  cupoCop: number;
  trm: number;
  /** Why it is off. */
  motivo: string;
}

type Env = Record<string, string | undefined>;

export function configIA(env: Env): ConfigIA {
  const modelo = env.I360_IA_MODELO?.trim() || MODELO_IA_POR_DEFECTO;
  const cupoTexto = env.I360_IA_CUPO_MENSUAL_COP?.trim();
  const cupo = cupoTexto ? Number(cupoTexto) : CUPO_MENSUAL_POR_DEFECTO_COP;
  const trm = Number(env.PRESUPUESTO_IA_TRM);
  const base = { modelo, cupoCop: Number.isFinite(cupo) && cupo > 0 ? cupo : 0, trm: Number.isFinite(trm) && trm > 0 ? trm : TRM_POR_DEFECTO };
  if (!env.ANTHROPIC_API_KEY?.trim()) return { ...base, habilitada: false, motivo: "La IA no está configurada en el servidor (falta ANTHROPIC_API_KEY en Vercel)." };
  if (!modelo.startsWith("claude")) return { ...base, habilitada: false, motivo: `I360_IA_MODELO debe ser un modelo de Claude (está «${modelo}»).` };
  if (!base.cupoCop) return { ...base, habilitada: false, motivo: "La IA de Inspección 360° está apagada (I360_IA_CUPO_MENSUAL_COP en 0)." };
  return { ...base, habilitada: true, motivo: "" };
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
