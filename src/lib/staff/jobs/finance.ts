import type { SupabaseClient } from "@supabase/supabase-js";
import { MARKET } from "@/lib/marketplace/config";
import { daysAgo, logRun, notify, openTask } from "../core";

const thb = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 });

/** Billing and collections: remind, escalate, and queue reported transfers for a human to confirm. */

type DueRow = {
  id: string;
  installer_id: string;
  accepted_at: string | null;
  status_changed_at: string;
  fee_thb: number;
  fee_status: string;
  commission_thb: number;
  commission_status: string;
  payment_ref: string | null;
  reminder_count: number;
  last_reminder_at: string | null;
  installers: { business_name: string; email: string } | null;
};

/** When the debt started: the lead fee when the job was taken, a commission when the job was won. */
const dueSince = (r: DueRow): string => (r.fee_status === "due" && r.accepted_at ? r.accepted_at : r.status_changed_at);

/** Reminder schedule, counted in days after the payment terms ran out. */
const REMINDER_DAYS = [0, 3, 7];

export async function collect(db: SupabaseClient): Promise<{ reminded: number; toConfirm: number; escalated: number }> {
  const out = { reminded: 0, toConfirm: 0, escalated: 0 };
  const { data } = await db
    .from("lead_offers")
    .select(
      "id, installer_id, accepted_at, status_changed_at, fee_thb, fee_status, commission_thb, commission_status, payment_ref, reminder_count, last_reminder_at, installers(business_name, email)",
    )
    .or("fee_status.eq.due,commission_status.eq.due")
    .limit(1000);
  const rows = (data ?? []) as unknown as DueRow[];

  // Group what each installer owes.
  const byInstaller = new Map<string, { name: string; email: string | null; total: number; overdue: DueRow[]; reported: DueRow[] }>();
  const termsMs = MARKET.paymentTermsDays * 864e5;
  for (const r of rows) {
    const owed = (r.fee_status === "due" ? Number(r.fee_thb) : 0) + (r.commission_status === "due" ? Number(r.commission_thb) : 0);
    const g = byInstaller.get(r.installer_id) ?? {
      name: r.installers?.business_name ?? "ช่าง",
      email: r.installers?.email ?? null,
      total: 0,
      overdue: [],
      reported: [],
    };
    g.total += owed;
    if (r.payment_ref) g.reported.push(r);
    else if (Date.now() - new Date(dueSince(r)).getTime() > termsMs) g.overdue.push(r);
    byInstaller.set(r.installer_id, g);
  }

  for (const [installerId, g] of byInstaller) {
    // A transfer was reported: a human checks the bank account and confirms.
    if (g.reported.length > 0) {
      const sum = g.reported.reduce(
        (s, r) => s + (r.fee_status === "due" ? Number(r.fee_thb) : 0) + (r.commission_status === "due" ? Number(r.commission_thb) : 0),
        0,
      );
      const refs = [...new Set(g.reported.map((r) => r.payment_ref))].join(", ");
      const created = await openTask(db, {
        staff: "finance",
        kind: "confirm_payment",
        subjectType: "installer",
        subjectId: installerId,
        priority: 1,
        title: `${g.name} แจ้งโอน ${thb(sum)} บาท รอยืนยัน`,
        body: `เลขอ้างอิง: ${refs} · ${g.reported.length} รายการ ตรวจยอดเข้าบัญชีแล้วกดยืนยันที่หน้าค่าธรรมเนียม`,
        payload: { offerIds: g.reported.map((r) => r.id), amount: sum },
        dedupeKey: `confirm_payment:${installerId}:${refs}`,
      });
      if (created) out.toConfirm++;
    }

    // Overdue and nothing reported: remind on day 0, 3 and 7 after the terms, then escalate.
    if (g.overdue.length > 0) {
      const oldest = g.overdue.reduce((a, b) => (dueSince(a) < dueSince(b) ? a : b));
      const daysLate = Math.floor((Date.now() - new Date(dueSince(oldest)).getTime() - termsMs) / 864e5);
      const step = Math.max(...g.overdue.map((r) => r.reminder_count));
      const sum = g.overdue.reduce(
        (s, r) => s + (r.fee_status === "due" ? Number(r.fee_thb) : 0) + (r.commission_status === "due" ? Number(r.commission_thb) : 0),
        0,
      );
      if (step < REMINDER_DAYS.length && daysLate >= REMINDER_DAYS[step]) {
        const tone = [
          "ยอดนี้ครบกำหนดชำระแล้ว",
          "ยอดนี้เลยกำหนดมาแล้ว กรุณาชำระเพื่อรับงานใหม่ได้ต่อเนื่อง",
          "แจ้งเตือนครั้งสุดท้าย หากยังไม่ชำระ ทีมงานจะติดต่อคุณโดยตรงและอาจพักการส่งงาน",
        ][step];
        const ok = await notify(db, {
          audience: "installer",
          staff: "finance",
          kind: "payment_reminder",
          installerId,
          title: `ค้างชำระ ${thb(sum)} บาท (${g.overdue.length} รายการ)`,
          body: `${tone} โอนผ่านพร้อมเพย์ ${MARKET.payment.promptPayId} แล้วกรอกเลขอ้างอิงที่หน้าค่าธรรมเนียม`,
          link: "/partner/billing",
          dedupeKey: `pay:${installerId}:${oldest.id}:${step}`,
          email: g.email,
        });
        await db
          .from("lead_offers")
          .update({ reminder_count: step + 1, last_reminder_at: new Date().toISOString() })
          .in("id", g.overdue.map((r) => r.id));
        if (ok) out.reminded++;
      } else if (step >= REMINDER_DAYS.length && oldest.last_reminder_at && oldest.last_reminder_at < daysAgo(3)) {
        const created = await openTask(db, {
          staff: "finance",
          kind: "overdue_account",
          subjectType: "installer",
          subjectId: installerId,
          priority: 1,
          title: `${g.name} ค้างชำระ ${thb(sum)} บาท เตือนครบ 3 ครั้งแล้ว`,
          body: `เลยกำหนดมา ${daysLate} วัน ควรโทรตาม หรือพักบัญชีร้านนี้จากหน้าผู้ติดตั้ง`,
          payload: { amount: sum, daysLate },
          dedupeKey: `overdue_account:${installerId}:${oldest.id}`,
        });
        if (created) out.escalated++;
      }
    }

    // Over the credit limit: they cannot take new jobs, so tell them why (once a week).
    if (g.total > MARKET.creditLimitThb) {
      const week = Math.floor(Date.now() / (7 * 864e5));
      await notify(db, {
        audience: "installer",
        staff: "finance",
        kind: "credit_limit",
        installerId,
        title: "ยอดค้างเกินวงเงิน รับงานใหม่ไม่ได้ชั่วคราว",
        body: `ยอดค้างชำระรวม ${thb(g.total)} บาท เกินวงเงิน ${thb(MARKET.creditLimitThb)} บาท ชำระแล้วระบบจะเปิดรับงานให้ทันทีที่แอดมินยืนยัน`,
        link: "/partner/billing",
        dedupeKey: `credit:${installerId}:${week}`,
        email: g.email,
      });
    }
  }

  await logRun(db, {
    staff: "finance",
    job: "collections",
    summary: `ตามเก็บเงิน: เตือน ${out.reminded} ร้าน · รอยืนยันโอน ${out.toConfirm} · ส่งให้แอดมิน ${out.escalated}`,
    details: { ...out, installersOwing: byInstaller.size },
    status: out.reminded + out.toConfirm + out.escalated > 0 ? "ok" : "skipped",
  });
  return out;
}
