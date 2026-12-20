import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Minimal LINE Messaging API client (https://developers.line.biz/en/reference/messaging-api/).
 * Needs LINE_CHANNEL_SECRET (webhook signature) and LINE_CHANNEL_ACCESS_TOKEN (replies).
 */

export const lineConfigured = () => Boolean(process.env.LINE_CHANNEL_SECRET && process.env.LINE_CHANNEL_ACCESS_TOKEN);

/** X-Line-Signature = base64(HMAC-SHA256(channel secret, raw body)). */
export function validSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  let given: Buffer;
  try {
    given = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type QuickReply = { label: string; text?: string; data?: string; uri?: string };

export type LineMessage = { type: "text"; text: string; quickReply?: { items: unknown[] } };

export function textMessage(text: string, quick: QuickReply[] = []): LineMessage {
  const msg: LineMessage = { type: "text", text: text.slice(0, 4900) };
  if (quick.length) {
    msg.quickReply = {
      items: quick.slice(0, 13).map((q) => ({
        type: "action",
        action: q.uri
          ? { type: "uri", label: q.label.slice(0, 20), uri: q.uri }
          : q.data
            ? { type: "postback", label: q.label.slice(0, 20), data: q.data, displayText: q.text ?? q.label }
            : { type: "message", label: q.label.slice(0, 20), text: (q.text ?? q.label).slice(0, 300) },
      })),
    };
  }
  return msg;
}

async function call(path: string, body: unknown): Promise<boolean> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return false;
  try {
    const res = await fetch(`${process.env.LINE_API_URL || "https://api.line.me"}${path}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error("[line]", path, res.status, (await res.text()).slice(0, 300));
    return res.ok;
  } catch (e) {
    console.error("[line]", path, e);
    return false;
  }
}

/** Reply with the token from a webhook event (free, valid about a minute). */
export const reply = (replyToken: string, messages: LineMessage[]) => call("/v2/bot/message/reply", { replyToken, messages: messages.slice(0, 5) });

/** Display name for a user who added the OA. */
export async function profileName(userId: string): Promise<string | null> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`${process.env.LINE_API_URL || "https://api.line.me"}/v2/bot/profile/${encodeURIComponent(userId)}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return null;
    const p = (await res.json()) as { displayName?: string };
    return p.displayName?.slice(0, 80) ?? null;
  } catch {
    return null;
  }
}
