import { timingSafeEqual } from "node:crypto";
import { marketDb } from "@/lib/marketplace/server";
import { runShift } from "@/lib/staff/run";

/**
 * Runs one shift of the AI staff. Called by the Cloudflare cron trigger (see custom-worker.ts)
 * or any scheduler: POST with "Authorization: Bearer <CRON_SECRET>".
 */
export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET ?? "";
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return secret.length >= 16 && a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!authorized(req)) return new Response("Forbidden", { status: 403 });
  const db = marketDb();
  if (!db) return Response.json({ ok: false, reason: "supabase_not_configured" }, { status: 503 });
  const report = await runShift(db);
  return Response.json({ ok: report.errors.length === 0, ...report });
}
