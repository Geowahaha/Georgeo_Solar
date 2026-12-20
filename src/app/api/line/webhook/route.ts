import { after } from "next/server";
import { onFollow, onPostback, onText, onUnfollow } from "@/lib/line/agent";
import { lineConfigured, validSignature } from "@/lib/line/client";
import { marketDb } from "@/lib/marketplace/server";

/**
 * LINE Messaging API webhook. Set the Webhook URL in LINE Developers to
 *   https://<site>/api/line/webhook
 * and the Worker secrets LINE_CHANNEL_SECRET + LINE_CHANNEL_ACCESS_TOKEN.
 * LINE wants a fast 200, so events are handled after the response is sent.
 */
export const dynamic = "force-dynamic";

type LineEvent = {
  type: string;
  replyToken?: string;
  source?: { type?: string; userId?: string };
  message?: { type?: string; text?: string };
  postback?: { data?: string };
};

export async function POST(req: Request) {
  if (!lineConfigured()) return new Response("LINE is not configured", { status: 503 });
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-line-signature"))) return new Response("Bad signature", { status: 401 });
  let events: LineEvent[] = [];
  try {
    events = ((JSON.parse(raw) as { events?: LineEvent[] }).events ?? []).slice(0, 20);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const db = marketDb();
  if (!db) return new Response("OK"); // the verify ping still succeeds

  const work = async () => {
    for (const e of events) {
      // One-to-one chats only: never collect anything from group chats.
      const userId = e.source?.type === "user" ? e.source.userId : undefined;
      if (!userId) continue;
      try {
        if (e.type === "follow" && e.replyToken) await onFollow(db, userId, e.replyToken);
        else if (e.type === "unfollow") await onUnfollow(db, userId);
        else if (e.type === "postback" && e.replyToken && e.postback?.data) await onPostback(db, userId, e.replyToken, e.postback.data);
        else if (e.type === "message" && e.replyToken && e.message?.type === "text" && e.message.text) {
          await onText(db, userId, e.replyToken, e.message.text);
        }
      } catch (error) {
        console.error("[line] event failed:", error);
      }
    }
  };
  after(work);
  return new Response("OK");
}
