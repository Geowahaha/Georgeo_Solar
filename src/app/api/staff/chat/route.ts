import { after } from "next/server";
import { marketDb } from "@/lib/marketplace/server";
import { aiEnabled, claude, describeClaudeError, FALLBACK_BETA, STAFF_MODEL } from "@/lib/staff/claude";
import { conciergeSystem, faqAnswer } from "@/lib/staff/knowledge";

/**
 * Website chat with the AI concierge. Streams plain text.
 * Public and unauthenticated, so everything is capped: message size, history length,
 * answers per visitor and per conversation.
 */

type Msg = { role: "user" | "assistant"; content: string };

const MAX_CHARS = 800;
const MAX_HISTORY = 12;
const MAX_TURNS_PER_SESSION = 30;
const WINDOW_MS = 10 * 60_000;
const MAX_PER_WINDOW = 12;

// Best-effort limiter (per Worker isolate). The per-session cap below is the durable one.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > MAX_PER_WINDOW;
}

function parse(body: unknown): { sessionId: string; locale: string; messages: Msg[] } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const sessionId = typeof b.sessionId === "string" && /^[\w-]{8,64}$/.test(b.sessionId) ? b.sessionId : null;
  if (!sessionId || !Array.isArray(b.messages)) return null;
  const messages: Msg[] = [];
  for (const m of b.messages.slice(-MAX_HISTORY)) {
    if (!m || typeof m !== "object") return null;
    const { role, content } = m as Record<string, unknown>;
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim().slice(0, MAX_CHARS);
    if (text) messages.push({ role, content: text });
  }
  // The API needs the conversation to start with the visitor and end with their question.
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== "user") return null;
  return { sessionId, locale: b.locale === "en" ? "en" : "th", messages };
}

async function persist(sessionId: string, locale: string, messages: Msg[], answer: string): Promise<void> {
  const db = marketDb();
  if (!db || !answer) return;
  const all = [...messages, { role: "assistant" as const, content: answer }];
  await db.from("concierge_chats").upsert(
    {
      session_id: sessionId,
      locale,
      messages: all,
      turns: all.filter((m) => m.role === "user").length,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "session_id" },
  );
}

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export async function POST(req: Request) {
  const input = parse(await req.json().catch(() => null));
  if (!input) return text("Bad request", 400);
  const { sessionId, locale, messages } = input;
  const busy =
    locale === "th"
      ? "ตอนนี้มีคำถามเข้ามาเยอะมาก กรุณาลองใหม่อีกสักครู่ หรือกดออกใบเสนอราคาเพื่อให้ทีมงานติดต่อกลับค่ะ"
      : "I'm getting a lot of questions right now. Please try again in a few minutes, or request a quote and the team will call you.";

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (limited(ip)) return text(busy, 429);
  if (messages.filter((m) => m.role === "user").length > MAX_TURNS_PER_SESSION) return text(busy, 429);

  const question = messages[messages.length - 1].content;
  if (!aiEnabled()) {
    const answer = faqAnswer(question, locale);
    after(() => persist(sessionId, locale, messages, answer));
    return text(answer);
  }

  const stream = claude().beta.messages.stream({
    model: STAFF_MODEL,
    max_tokens: 2000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: [{ type: "text", text: conciergeSystem(), cache_control: { type: "ephemeral" } }],
    messages,
  });

  const encoder = new TextEncoder();
  let answer = "";
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            answer += event.delta.text;
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (!answer || final.stop_reason === "refusal") {
          const sorry = locale === "th" ? "ขออภัยค่ะ น้องซันตอบคำถามนี้ไม่ได้ ลองถามเรื่องโซลาร์และสิทธิ์ 75,000 บาทได้เลยค่ะ" : "Sorry, I can't help with that one. Ask me about solar and the 75,000 THB subsidy.";
          if (!answer) {
            answer = sorry;
            controller.enqueue(encoder.encode(sorry));
          }
        }
      } catch (error) {
        console.error("[staff] concierge failed:", describeClaudeError(error));
        if (!answer) {
          // Never leave the visitor with an empty bubble: fall back to the canned answer.
          answer = faqAnswer(question, locale);
          controller.enqueue(encoder.encode(answer));
        }
      } finally {
        controller.close();
      }
    },
    cancel() {
      stream.abort();
    },
  });
  // One branch goes to the visitor; the other is drained so the transcript is saved when the answer is complete.
  const [toClient, toLog] = body.tee();
  after(async () => {
    const reader = toLog.getReader();
    while (!(await reader.read()).done) {
      /* drain */
    }
    await persist(sessionId, locale, messages, answer);
  });
  return new Response(toClient, {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" },
  });
}
