import type Anthropic from "@anthropic-ai/sdk";
import type * as z from "zod/v4";
import {
  FALLBACK_BETA,
  STAFF_MODEL as CLAUDE_MODEL,
  askStructured as askStructuredClaude,
  claude,
  describeClaudeError,
  researchWithSearch as researchWithSearchClaude,
  type Structured,
} from "./claude";
import { OPENAI_STAFF_MODEL, askStructuredOpenAI, chatStreamOpenAI, describeOpenAIError, researchWithSearchOpenAI } from "./openai";

/**
 * The AI behind the staff. One key switches the staff from rules to AI:
 *   ANTHROPIC_API_KEY  Claude (the default when both keys are set)
 *   OPENAI_API_KEY     OpenAI
 * STAFF_AI_PROVIDER=anthropic|openai picks one explicitly when both keys are present.
 * Without a key every job still runs on rules.
 */
export type AiProvider = "anthropic" | "openai";

export function aiProvider(): AiProvider | null {
  const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY);
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
  const want = process.env.STAFF_AI_PROVIDER?.trim().toLowerCase();
  if (want === "openai" && hasOpenAI) return "openai";
  if (want === "anthropic" && hasClaude) return "anthropic";
  if (hasClaude) return "anthropic";
  if (hasOpenAI) return "openai";
  return null;
}

export const aiEnabled = (): boolean => aiProvider() !== null;

/** Model in use, for display. */
export function staffModel(): string {
  return aiProvider() === "openai" ? OPENAI_STAFF_MODEL : CLAUDE_MODEL;
}

export type { Structured, Usage } from "./claude";

/** One structured answer, validated against `schema`. Null when AI is off or the request fails. */
export async function askStructured<S extends z.ZodType>(opts: {
  system: string;
  content: string | Anthropic.Beta.BetaContentBlockParam[];
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<Structured<z.infer<S>> | null> {
  const provider = aiProvider();
  if (provider === "openai") return askStructuredOpenAI(opts);
  if (provider === "anthropic") return askStructuredClaude(opts);
  return null;
}

/** Web research that reports by calling `toolName` once with an object matching `schema`. */
export async function researchWithSearch<S extends z.ZodType>(opts: {
  system: string;
  content: string;
  toolName: string;
  toolDescription: string;
  inputSchema: Anthropic.Beta.BetaTool.InputSchema;
  schema: S;
  maxSearches?: number;
  effort?: "low" | "medium" | "high";
}): Promise<Structured<z.infer<S>> | null> {
  const provider = aiProvider();
  if (provider === "openai") return researchWithSearchOpenAI({ ...opts, inputSchema: opts.inputSchema as Record<string, unknown> });
  if (provider === "anthropic") return researchWithSearchClaude(opts);
  return null;
}

export type ChatStream = { text(): AsyncGenerator<string>; refused(): boolean; abort(): void };

/** Streamed chat answer as plain text pieces. Only call when aiEnabled(). */
export function chatStream(opts: { system: string; messages: { role: "user" | "assistant"; content: string }[] }): ChatStream {
  if (aiProvider() === "openai") return chatStreamOpenAI(opts);
  const stream = claude().beta.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 2000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
    messages: opts.messages,
  });
  let refused = false;
  return {
    async *text() {
      for await (const event of stream) {
        if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield event.delta.text;
      }
      refused = (await stream.finalMessage()).stop_reason === "refusal";
    },
    refused: () => refused,
    abort: () => stream.abort(),
  };
}

export function describeAiError(error: unknown): string {
  return aiProvider() === "openai" ? describeOpenAIError(error) : describeClaudeError(error);
}
