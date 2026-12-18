import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { askStructured } from "../claude";
import { daysAgo, hoursAgo, logRun } from "../core";

/** The morning brief: yesterday's numbers and what the owner should do first. */

export type Metrics = {
  newLeads24h: number;
  newLeads7d: number;
  hotLeads7d: number;
  openLeadsNoTaker: number;
  accepted7d: number;
  won7d: number;
  installed7d: number;
  dealValue7d: number;
  feesDue: number;
  feesPaid7d: number;
  verifiedInstallers: number;
  pendingApplications: number;
  openTasks: number;
  urgentTasks: number;
  chats24h: number;
};

export type Brief = { headline: string; body: string; priorities: string[]; metrics: Metrics; mode: "ai" | "rules"; at: string };

async function count(q: PromiseLike<{ count: number | null }>): Promise<number> {
  return (await q).count ?? 0;
}

export async function gatherMetrics(db: SupabaseClient): Promise<Metrics> {
  const head = { count: "exact" as const, head: true };
  const [newLeads24h, newLeads7d, hotLeads7d, verifiedInstallers, pendingApplications, openTasks, urgentTasks, chats24h] =
    await Promise.all([
      count(db.from("market_leads").select("id", head).gte("created_at", hoursAgo(24))),
      count(db.from("market_leads").select("id", head).gte("created_at", daysAgo(7))),
      count(db.from("market_leads").select("id", head).gte("created_at", daysAgo(7)).eq("ai_grade", "hot")),
      count(db.from("installers").select("id", head).eq("status", "verified")),
      count(db.from("installers").select("id", head).eq("status", "pending")),
      count(db.from("staff_tasks").select("id", head).eq("status", "open")),
      count(db.from("staff_tasks").select("id", head).eq("status", "open").eq("priority", 1)),
      count(db.from("concierge_chats").select("id", head).gte("updated_at", hoursAgo(24))),
    ]);

  const { data: offers } = await db
    .from("lead_offers")
    .select("status, accepted_at, status_changed_at, fee_thb, fee_status, fee_paid_at, commission_thb, commission_status, commission_paid_at, deal_value_thb")
    .limit(5000);
  const week = daysAgo(7);
  let accepted7d = 0, won7d = 0, installed7d = 0, dealValue7d = 0, feesDue = 0, feesPaid7d = 0;
  for (const o of offers ?? []) {
    if (o.accepted_at && o.accepted_at >= week) accepted7d++;
    if (o.status === "won" && o.status_changed_at >= week) won7d++;
    if (o.status === "installed" && o.status_changed_at >= week) installed7d++;
    if (["won", "installed"].includes(o.status as string) && o.status_changed_at >= week) dealValue7d += Number(o.deal_value_thb ?? 0);
    if (o.fee_status === "due") feesDue += Number(o.fee_thb);
    if (o.commission_status === "due") feesDue += Number(o.commission_thb);
    if (o.fee_status === "paid" && o.fee_paid_at && o.fee_paid_at >= week) feesPaid7d += Number(o.fee_thb);
    if (o.commission_status === "paid" && o.commission_paid_at && o.commission_paid_at >= week) feesPaid7d += Number(o.commission_thb);
  }

  const { data: open } = await db
    .from("market_leads")
    .select("id, lead_offers(status)")
    .eq("status", "open")
    .gte("created_at", daysAgo(30))
    .limit(1000);
  const openLeadsNoTaker = ((open ?? []) as { lead_offers: { status: string }[] }[]).filter(
    (l) => !l.lead_offers.some((o) => !["offered", "declined", "expired"].includes(o.status)),
  ).length;

  return {
    newLeads24h, newLeads7d, hotLeads7d, openLeadsNoTaker, accepted7d, won7d, installed7d, dealValue7d,
    feesDue, feesPaid7d, verifiedInstallers, pendingApplications, openTasks, urgentTasks, chats24h,
  };
}

function ruleBrief(m: Metrics): Pick<Brief, "headline" | "body" | "priorities"> {
  const priorities: string[] = [];
  if (m.urgentTasks > 0) priorities.push(`เคลียร์งานด่วน ${m.urgentTasks} รายการในกล่องงาน`);
  if (m.pendingApplications > 0) priorities.push(`ตรวจและอนุมัติใบสมัครช่าง ${m.pendingApplications} ราย`);
  if (m.openLeadsNoTaker > 0) priorities.push(`มีลูกค้า ${m.openLeadsNoTaker} รายยังไม่มีช่างรับงาน ควรหาช่างเพิ่มในพื้นที่นั้น`);
  if (m.feesDue > 0) priorities.push(`ตามยอดค้างชำระ ${m.feesDue.toLocaleString("th-TH")} บาท`);
  if (m.verifiedInstallers < 5) priorities.push("ชวนช่างมาสมัครเพิ่ม ตอนนี้ยังมีช่างที่ผ่านการตรวจสอบน้อย");
  if (priorities.length === 0) priorities.push("ไม่มีเรื่องค้าง ระบบทำงานปกติ");
  return {
    headline: `ลูกค้าใหม่ 24 ชม. ${m.newLeads24h} ราย · ปิดงาน 7 วัน ${m.won7d + m.installed7d} งาน`,
    body: `7 วันที่ผ่านมามีลูกค้าใหม่ ${m.newLeads7d} ราย (พร้อมซื้อ ${m.hotLeads7d} ราย) ช่างกดรับ ${m.accepted7d} งาน เก็บค่าธรรมเนียมได้ ${m.feesPaid7d.toLocaleString("th-TH")} บาท ยอดค้างรับ ${m.feesDue.toLocaleString("th-TH")} บาท มีช่างที่ผ่านการตรวจสอบ ${m.verifiedInstallers} ราย`,
    priorities: priorities.slice(0, 3),
  };
}

const BriefOut = z.object({ headline: z.string(), body: z.string(), priorities: z.array(z.string()) });

const MANAGER_SYSTEM = `You are the operations manager of JDSOLAR, a Thai marketplace that matches rooftop-solar customers with verified installers. Revenue is a lead fee when an installer takes a job and a commission when the job is won.
Write the owner's morning brief in Thai from the metrics JSON:
- headline: one line with the most important number or change.
- body: two or three plain sentences. Say what the numbers mean for the business (supply of installers vs. demand from customers, conversion, cash collection).
- priorities: exactly three concrete actions for today, most valuable first, each one sentence.
Use only the numbers given. If a number is zero, say so plainly instead of dressing it up. No greetings, no emojis.`;

/** Write today's brief (once a day unless forced). */
export async function dailyBrief(db: SupabaseClient, force = false): Promise<Brief | null> {
  if (!force) {
    const { count: today } = await db
      .from("staff_runs")
      .select("id", { count: "exact", head: true })
      .eq("job", "daily_brief")
      .gte("created_at", hoursAgo(20));
    if ((today ?? 0) > 0) return null;
  }
  const metrics = await gatherMetrics(db);
  const rule = ruleBrief(metrics);
  const ai = await askStructured({ system: MANAGER_SYSTEM, content: JSON.stringify(metrics, null, 2), schema: BriefOut, effort: "medium", maxTokens: 2000 });
  const brief: Brief = {
    headline: ai?.data.headline ?? rule.headline,
    body: ai?.data.body ?? rule.body,
    priorities: (ai?.data.priorities ?? rule.priorities).slice(0, 3),
    metrics,
    mode: ai ? "ai" : "rules",
    at: new Date().toISOString(),
  };
  await logRun(db, { staff: "manager", job: "daily_brief", summary: brief.headline, details: brief, usage: ai?.usage });
  return brief;
}

export async function latestBrief(db: SupabaseClient): Promise<Brief | null> {
  const { data } = await db
    .from("staff_runs")
    .select("details")
    .eq("job", "daily_brief")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.details as Brief | undefined) ?? null;
}
