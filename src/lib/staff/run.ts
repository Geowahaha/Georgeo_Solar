import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { marketDb } from "@/lib/marketplace/server";
import { disabledStaff, logRun } from "./core";
import { collect } from "./jobs/finance";
import { screenBacklog, screenComment, screenReview } from "./jobs/guard";
import { announceOffers, followUps, onNewLead } from "./jobs/leads";
import { dailyBrief } from "./jobs/manager";
import { scout } from "./jobs/scout";
import { writeArticles } from "./jobs/writer";
import { aiEnabled } from "./ai";
import { reviewApplication, reviewPending, utilityRechecks } from "./jobs/verify";
import type { StaffId } from "./roster";

/**
 * Entry points for the AI staff.
 * - staffEvent(): something just happened (new lead, new application ...). Runs after the response is sent.
 * - runShift(): the periodic shift, called by the Cloudflare cron trigger or "run now" in the control center.
 */

export type StaffEvent =
  | { type: "lead.created"; leadId: string }
  | { type: "offers.created"; leadId: string }
  | { type: "installer.applied"; installerId: string }
  | { type: "comment.posted"; commentId: string }
  | { type: "review.posted"; reviewId: string };

const OWNER: Record<StaffEvent["type"], StaffId> = {
  "lead.created": "leads",
  "offers.created": "leads",
  "installer.applied": "verify",
  "comment.posted": "guard",
  "review.posted": "guard",
};

export async function handleEvent(db: SupabaseClient, e: StaffEvent): Promise<void> {
  const off = await disabledStaff(db);
  if (off.has(OWNER[e.type])) return;
  try {
    if (e.type === "lead.created") await onNewLead(db, e.leadId);
    else if (e.type === "offers.created") await announceOffers(db, e.leadId);
    else if (e.type === "installer.applied") await reviewApplication(db, e.installerId);
    else if (e.type === "comment.posted") await screenComment(db, e.commentId);
    else if (e.type === "review.posted") await screenReview(db, e.reviewId);
  } catch (error) {
    await logRun(db, {
      staff: OWNER[e.type],
      job: e.type,
      status: "error",
      summary: `งานผิดพลาด: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300),
    });
  }
}

/** Fire-and-forget from a server action or route: never delays or breaks the user's request. */
export function staffEvent(e: StaffEvent): void {
  const db = marketDb();
  if (!db) return;
  try {
    after(() => handleEvent(db, e));
  } catch {
    // Outside a request scope (scripts, tests): run inline, best effort.
    void handleEvent(db, e);
  }
}

export type ShiftReport = { ran: StaffId[]; skipped: StaffId[]; errors: string[] };

/** One full shift of every staff member that is switched on. */
export async function runShift(db: SupabaseClient, opts: { only?: StaffId; forceBrief?: boolean; forceScout?: boolean } = {}): Promise<ShiftReport> {
  const off = await disabledStaff(db);
  const report: ShiftReport = { ran: [], skipped: [], errors: [] };
  const jobs: [StaffId, () => Promise<unknown>][] = [
    ["leads", () => followUps(db)],
    ["verify", async () => [await reviewPending(db), await utilityRechecks(db)]],
    ["guard", () => screenBacklog(db)],
    ["finance", () => collect(db)],
    ["manager", () => dailyBrief(db, opts.forceBrief ?? false)],
    // Content writer: a few SEO guides a day (AI only), before the slow web research.
    ["scout", async () => (aiEnabled() ? writeArticles(db) : 0)],
    // Last: web research is the slowest job and must not hold up the others.
    ["scout", () => scout(db, opts.forceScout ?? false)],
  ];
  for (const [id, job] of jobs) {
    if (opts.only && opts.only !== id) continue;
    if (off.has(id)) {
      report.skipped.push(id);
      continue;
    }
    try {
      await job();
      report.ran.push(id);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      report.errors.push(`${id}: ${msg}`);
      await logRun(db, { staff: id, job: "shift", status: "error", summary: `งานผิดพลาด: ${msg}`.slice(0, 300) });
    }
  }
  return report;
}
