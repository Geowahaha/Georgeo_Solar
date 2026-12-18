import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat as zodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type * as z from "zod/v4";

/**
 * Claude access for the AI staff. Set ANTHROPIC_API_KEY (a Worker secret) to switch the
 * staff from rule-based mode to AI mode. Without a key every job still runs on rules.
 */
export const STAFF_MODEL = process.env.STAFF_MODEL || "claude-opus-5-5";
/** Lets a refused request continue on a fallback model inside the same call. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function aiEnabled(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;
export function claude(): Anthropic {
  client ??= new Anthropic({ maxRetries: 2, timeout: 60_000 });
  return client;
}

export type Usage = { input: number; output: number };
export type Structured<T> = { data: T; usage: Usage };

function describe(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "invalid ANTHROPIC_API_KEY";
  if (error instanceof Anthropic.RateLimitError) return "rate limited";
  if (error instanceof Anthropic.BadRequestError) return `bad request: ${error.message}`;
  if (error instanceof Anthropic.APIError) return `API error ${error.status}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

/**
 * One structured answer from Claude, validated against `schema`.
 * Returns null when AI is off, the request fails, or Claude declines, so callers fall back to rules.
 */
export async function askStructured<S extends z.ZodType>(opts: {
  system: string;
  content: string | Anthropic.Beta.BetaContentBlockParam[];
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<Structured<z.infer<S>> | null> {
  if (!aiEnabled()) return null;
  try {
    const message = await claude().beta.messages.parse({
      model: STAFF_MODEL,
      max_tokens: opts.maxTokens ?? 4000,
      betas: [FALLBACK_BETA],
      fallbacks: "default",
      system: opts.system,
      output_config: { effort: opts.effort ?? "low", format: zodOutputFormat(opts.schema) },
      messages: [{ role: "user", content: opts.content }],
    });
    if (message.stop_reason === "refusal" || message.stop_reason === "max_tokens") return null;
    if (message.parsed_output == null) return null;
    return {
      data: message.parsed_output as z.infer<S>,
      usage: { input: message.usage.input_tokens, output: message.usage.output_tokens },
    };
  } catch (error) {
    console.error("[staff] Claude request failed:", describe(error));
    return null;
  }
}

export { describe as describeClaudeError, FALLBACK_BETA };
