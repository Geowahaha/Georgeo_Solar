import type Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type * as z from "zod/v4";
import type { Structured, Usage } from "./claude";

/**
 * OpenAI access for the AI staff: the alternative to Claude, used when OPENAI_API_KEY is the
 * key that is set (see ai.ts for how the provider is chosen). Same three abilities as claude.ts:
 * a structured answer, web research that reports through a tool, and a streamed chat answer.
 */
export const OPENAI_STAFF_MODEL = process.env.STAFF_OPENAI_MODEL || "gpt-6.3-astra";

let client: OpenAI | null = null;
function openai(): OpenAI {
  client ??= new OpenAI({ maxRetries: 2, timeout: 60_000 });
  return client;
}

export function describeOpenAIError(error: unknown): string {
  if (error instanceof OpenAI.AuthenticationError) return "invalid OPENAI_API_KEY";
  if (error instanceof OpenAI.RateLimitError) return "rate limited";
  if (error instanceof OpenAI.BadRequestError) return `bad request: ${error.message}`;
  if (error instanceof OpenAI.APIError) return `API error ${error.status}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

type Content = string | Anthropic.Beta.BetaContentBlockParam[];

/** Callers describe documents in Claude's block shape; this is the same content in OpenAI's. */
function toInput(content: Content): string | OpenAI.Responses.ResponseInputItem[] {
  if (typeof content === "string") return content;
  const parts: OpenAI.Responses.ResponseInputContent[] = [];
  for (const b of content) {
    if (b.type === "text") parts.push({ type: "input_text", text: b.text });
    else if (b.type === "image" && b.source.type === "base64") {
      parts.push({ type: "input_image", detail: "auto", image_url: `data:${b.source.media_type};base64,${b.source.data}` });
    } else if (b.type === "document" && b.source.type === "base64") {
      parts.push({ type: "input_file", filename: "document.pdf", file_data: `data:${b.source.media_type};base64,${b.source.data}` });
    }
  }
  return [{ role: "user", content: parts }];
}

const usageOf = (u: OpenAI.Responses.ResponseUsage | null | undefined): Usage => ({ input: u?.input_tokens ?? 0, output: u?.output_tokens ?? 0 });

/** One structured answer, validated against `schema`. Null on any failure, so callers fall back to rules. */
export async function askStructuredOpenAI<S extends z.ZodType>(opts: {
  system: string;
  content: Content;
  schema: S;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<Structured<z.infer<S>> | null> {
  try {
    const response = await openai().responses.parse({
      model: OPENAI_STAFF_MODEL,
      instructions: opts.system,
      input: toInput(opts.content),
      // Reasoning counts against this limit too, so leave room for it.
      max_output_tokens: (opts.maxTokens ?? 4000) + 4000,
      reasoning: { effort: opts.effort ?? "low" },
      text: { format: zodTextFormat(opts.schema, "answer") },
      store: false,
    });
    if (response.status !== "completed" || response.output_parsed == null) return null;
    // The SDK already parsed against the schema; validate once more so a drifted reply never gets through.
    const checked = opts.schema.safeParse(response.output_parsed);
    if (!checked.success) return null;
    return { data: checked.data as z.infer<S>, usage: usageOf(response.usage) };
  } catch (error) {
    console.error("[staff] OpenAI request failed:", describeOpenAIError(error));
    return null;
  }
}

/**
 * Web research with OpenAI's hosted web search. The model reports by calling `toolName` once;
 * its arguments are validated against `schema`.
 */
export async function researchWithSearchOpenAI<S extends z.ZodType>(opts: {
  system: string;
  content: string;
  toolName: string;
  toolDescription: string;
  inputSchema: Record<string, unknown>;
  schema: S;
  maxSearches?: number;
  effort?: "low" | "medium" | "high";
}): Promise<Structured<z.infer<S>> | null> {
  try {
    const response = await openai().responses.create(
      {
        model: OPENAI_STAFF_MODEL,
        instructions: opts.system,
        input: opts.content,
        max_output_tokens: 16_000,
        reasoning: { effort: opts.effort ?? "medium" },
        // Caps the hosted searches; the report itself is a function call and is not counted as one.
        max_tool_calls: opts.maxSearches ?? 6,
        parallel_tool_calls: false,
        tools: [
          { type: "web_search", user_location: { type: "approximate", country: "TH", timezone: "Asia/Bangkok" } },
          // Not strict: the report schema has optional fields. The arguments are validated below instead.
          { type: "function", name: opts.toolName, description: opts.toolDescription, parameters: opts.inputSchema, strict: false },
        ],
        store: false,
      },
      { timeout: 240_000 },
    );
    const call = response.output.find(
      (item): item is OpenAI.Responses.ResponseFunctionToolCall => item.type === "function_call" && item.name === opts.toolName,
    );
    if (!call) return null;
    let args: unknown;
    try {
      args = JSON.parse(call.arguments);
    } catch {
      console.error("[staff] research report was not valid JSON");
      return null;
    }
    const parsed = opts.schema.safeParse(args);
    if (!parsed.success) {
      console.error("[staff] research report did not match the schema");
      return null;
    }
    return { data: parsed.data as z.infer<S>, usage: usageOf(response.usage) };
  } catch (error) {
    console.error("[staff] OpenAI research failed:", describeOpenAIError(error));
    return null;
  }
}

/** Streamed chat answer as plain text pieces. */
export function chatStreamOpenAI(opts: { system: string; messages: { role: "user" | "assistant"; content: string }[] }) {
  const stream = openai().responses.stream({
    model: OPENAI_STAFF_MODEL,
    instructions: opts.system,
    input: opts.messages,
    max_output_tokens: 4000,
    reasoning: { effort: "low" },
    store: false,
  });
  let refused = false;
  return {
    async *text(): AsyncGenerator<string> {
      for await (const event of stream) {
        if (event.type === "response.output_text.delta") yield event.delta;
        else if (event.type === "response.refusal.delta") refused = true;
      }
    },
    refused: () => refused,
    abort: () => stream.abort(),
  };
}
