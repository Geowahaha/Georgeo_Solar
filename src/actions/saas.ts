"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import type { ActionState } from "@/actions/marketplace";
import { MARKET, isProvince, detectProvince } from "@/lib/marketplace/config";
import { getSessionUser, marketDb } from "@/lib/marketplace/server";
import { buildPermitPack, permitInputSchema } from "@/lib/saas/permit";
import { FILING_FILE_KINDS, extendPlan, filingPrice, priceFor, type PaidPlanId } from "@/lib/saas/plans";
import { computeInstallerQuote, quoteItemSchema } from "@/lib/saas/quote";
import { CUSTOMER_STAGES, currentInstaller, nextQuoteNo, underLimit, usageOf } from "@/lib/saas/server";
import { closeTasks, notify, openTask } from "@/lib/staff/core";
import { bookCommission, settleDues, walletCharge } from "@/lib/marketplace/wallet";

const clean = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const optional = (v: FormDataEntryValue | null, max = 200) => clean(v).slice(0, max) || null;
const numOrNull = (v: FormDataEntryValue | null) => {
  const s = clean(v).replace(/,/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/* ---------------------------------------------------------------- customers (CRM) */

const customerSchema = z.object({
  fullName: z.string().min(2, "fullName").max(120),
  phone: z
    .string()
    .regex(/^0\d{8,9}$/, "phone")
    .nullable(),
  email: z.string().email("email").max(160).nullable(),
});

function customerFields(fd: FormData) {
  const address = optional(fd.get("address"), 400);
  const province = clean(fd.get("province"));
  const lat = numOrNull(fd.get("lat"));
  const lng = numOrNull(fd.get("lng"));
  const utility = clean(fd.get("utility"));
  return {
    line_id: optional(fd.get("lineId"), 60),
    address,
    province: isProvince(province) ? province : detectProvince(address),
    lat: lat != null && Math.abs(lat) <= 90 ? lat : null,
    lng: lng != null && Math.abs(lng) <= 180 ? lng : null,
    utility: utility === "PEA" || utility === "MEA" ? utility : null,
    ca_number: optional(fd.get("caNumber"), 30),
    monthly_bill_thb: (() => {
      const n = numOrNull(fd.get("monthlyBill"));
      return n != null && n >= 0 && n <= 100_000_000 ? Math.round(n) : null;
    })(),
    next_follow_up: /^\d{4}-\d{2}-\d{2}$/.test(clean(fd.get("nextFollowUp"))) ? clean(fd.get("nextFollowUp")) : null,
    notes: optional(fd.get("notes"), 4000),
  };
}

export async function saveCustomerAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const parsed = customerSchema.safeParse({
    fullName: clean(fd.get("fullName")),
    phone: clean(fd.get("phone")).replace(/[\s-]/g, "") || null,
    email: clean(fd.get("email")) || null,
  });
  if (!parsed.success) return { ok: false, code: parsed.error.issues[0]?.message ?? "invalid" };
  const row = {
    full_name: parsed.data.fullName,
    phone: parsed.data.phone,
    email: parsed.data.email,
    ...customerFields(fd),
  };
  const id = clean(fd.get("customerId"));
  if (id) {
    const { error } = await me.db.from("installer_customers").update(row).eq("id", id).eq("installer_id", me.inst.id);
    if (error) return { ok: false, code: "server" };
    revalidatePath(`/partner/customers/${id}`);
    revalidatePath("/partner/customers");
    return { ok: true };
  }
  const usage = await usageOf(me.db, me.inst.id);
  if (!underLimit(usage.customers, me.plan.maxCustomers)) return { ok: false, code: "planLimit" };
  const { data, error } = await me.db
    .from("installer_customers")
    .insert({ ...row, installer_id: me.inst.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, code: "server" };
  revalidatePath("/partner/customers");
  redirect({ href: `/partner/customers/${data.id}`, locale: await getLocale() });
  return { ok: true };
}

export async function setCustomerStageAction(fd: FormData): Promise<void> {
  const me = await currentInstaller();
  if (!me) return;
  const stage = clean(fd.get("stage"));
  if (!(CUSTOMER_STAGES as readonly string[]).includes(stage)) return;
  const id = clean(fd.get("customerId"));
  await me.db.from("installer_customers").update({ stage }).eq("id", id).eq("installer_id", me.inst.id);
  revalidatePath(`/partner/customers/${id}`);
  revalidatePath("/partner/customers");
}

export async function deleteCustomerAction(fd: FormData): Promise<void> {
  const me = await currentInstaller();
  if (!me) return;
  await me.db.from("installer_customers").delete().eq("id", clean(fd.get("customerId"))).eq("installer_id", me.inst.id);
  revalidatePath("/partner/customers");
  redirect({ href: "/partner/customers", locale: await getLocale() });
}

type AcceptedOffer = {
  id: string;
  status: string;
  market_leads: { full_name: string; phone: string; email: string | null; address: string | null; province: string | null; lat: number | null; lng: number | null; size_kw: number | null } | null;
};

const OFFER_TO_STAGE: Record<string, string> = {
  accepted: "new",
  contacted: "contacted",
  site_visit: "site_visit",
  quoted: "quoted",
  won: "won",
  installed: "installed",
  lost: "lost",
};

/** Copy every marketplace job this installer took into their CRM (once per job). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function importMarketplaceJobsAction(_prev: ActionState | null): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const [{ data: offers }, { data: existing }] = await Promise.all([
    me.db
      .from("lead_offers")
      .select("id, status, market_leads(full_name, phone, email, address, province, lat, lng, size_kw)")
      .eq("installer_id", me.inst.id)
      .not("status", "in", "(offered,declined,expired)")
      .limit(500),
    me.db.from("installer_customers").select("lead_offer_id").eq("installer_id", me.inst.id).not("lead_offer_id", "is", null),
  ]);
  const have = new Set((existing ?? []).map((r) => r.lead_offer_id as string));
  const fresh = ((offers ?? []) as unknown as AcceptedOffer[]).filter((o) => o.market_leads && !have.has(o.id));
  if (fresh.length === 0) return { ok: true, message: "0" };
  const usage = await usageOf(me.db, me.inst.id);
  const room = me.plan.maxCustomers == null ? fresh.length : Math.max(me.plan.maxCustomers - usage.customers, 0);
  if (room === 0) return { ok: false, code: "planLimit" };
  const rows = fresh.slice(0, room).map((o) => {
    const l = o.market_leads!;
    return {
      installer_id: me.inst.id,
      full_name: l.full_name,
      phone: /^0\d{8,9}$/.test(l.phone ?? "") ? l.phone : null,
      email: l.email,
      address: l.address,
      province: l.province,
      lat: l.lat,
      lng: l.lng,
      stage: OFFER_TO_STAGE[o.status] ?? "new",
      source: "marketplace",
      lead_offer_id: o.id,
      notes: l.size_kw ? `${l.size_kw} kW (JDSOLAR market)` : null,
    };
  });
  const { error } = await me.db.from("installer_customers").insert(rows);
  if (error) return { ok: false, code: "server" };
  revalidatePath("/partner/customers");
  return { ok: true, message: String(rows.length) };
}

/* ---------------------------------------------------------------- quotes */

export async function saveQuoteAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const customerId = clean(fd.get("customerId"));
  const { data: customer } = await me.db
    .from("installer_customers")
    .select("id, stage, lead_offer_id")
    .eq("id", customerId)
    .eq("installer_id", me.inst.id)
    .maybeSingle();
  if (!customer) return { ok: false, code: "notFound" };

  let rawItems: unknown;
  try {
    rawItems = JSON.parse(clean(fd.get("items")) || "[]");
  } catch {
    return { ok: false, code: "items" };
  }
  const items = z.array(quoteItemSchema).min(1).max(60).safeParse(rawItems);
  if (!items.success) return { ok: false, code: "items" };
  const kwp = numOrNull(fd.get("systemKwp"));
  if (kwp == null || kwp <= 0 || kwp > 10_000) return { ok: false, code: "kwp" };
  const tariff = numOrNull(fd.get("tariff")) ?? 4;
  const input = {
    systemKwp: kwp,
    items: items.data,
    discountThb: Math.max(numOrNull(fd.get("discount")) ?? 0, 0),
    pricesIncludeVat: fd.get("pricesIncludeVat") === "on",
    applySubsidy: fd.get("applySubsidy") === "on",
    tariffThb: tariff > 0 && tariff < 50 ? tariff : 4,
  };
  const totals = computeInstallerQuote(input);
  if (totals.total <= 0) return { ok: false, code: "items" };
  const validDays = Math.min(Math.max(numOrNull(fd.get("validDays")) ?? 30, 1), 180);
  const validUntil = new Date(Date.now() + validDays * 86_400_000).toISOString().slice(0, 10);
  const row = {
    system_kwp: kwp,
    items: items.data,
    discount_thb: totals.discount,
    prices_include_vat: input.pricesIncludeVat,
    apply_subsidy: input.applySubsidy,
    tariff_thb: input.tariffThb,
    totals,
    valid_until: validUntil,
    note: optional(fd.get("note"), 2000),
  };

  const quoteId = clean(fd.get("quoteId"));
  let id = quoteId;
  if (quoteId) {
    // Editing a quote re-opens it for the customer.
    const { error } = await me.db
      .from("installer_quotes")
      .update({ ...row, status: "sent", answered_at: null, answered_name: null })
      .eq("id", quoteId)
      .eq("installer_id", me.inst.id);
    if (error) return { ok: false, code: "server" };
  } else {
    const usage = await usageOf(me.db, me.inst.id);
    if (!underLimit(usage.quotesThisMonth, me.plan.quotesPerMonth)) return { ok: false, code: "planLimit" };
    let inserted: { id: string } | null = null;
    for (let attempt = 0; attempt < 3 && !inserted; attempt++) {
      const { data, error } = await me.db
        .from("installer_quotes")
        .insert({
          ...row,
          installer_id: me.inst.id,
          customer_id: customer.id,
          // Marketplace customer: the quote is tied to the lead, so acceptance books the commission.
          lead_offer_id: customer.lead_offer_id ?? null,
          quote_no: await nextQuoteNo(me.db, me.inst.id),
          token: randomBytes(18).toString("base64url"),
        })
        .select("id")
        .single();
      if (data) inserted = data;
      else if (error?.code !== "23505") return { ok: false, code: "server" };
    }
    if (!inserted) return { ok: false, code: "server" };
    id = inserted.id;
    if (["new", "contacted", "site_visit"].includes(customer.stage as string)) {
      await me.db.from("installer_customers").update({ stage: "quoted" }).eq("id", customer.id);
    }
  }
  revalidatePath(`/partner/customers/${customer.id}`);
  revalidatePath("/partner/quotes");
  redirect({ href: `/partner/quotes/${id}`, locale: await getLocale() });
  return { ok: true };
}

/** The customer answers a quote from the public link (no login; the token is the secret). */
export async function answerQuoteAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  if (!db) return { ok: false, code: "notConfigured" };
  const token = clean(fd.get("token"));
  const answer = clean(fd.get("answer"));
  const name = clean(fd.get("name")).slice(0, 120);
  if (!["accepted", "declined"].includes(answer)) return { ok: false, code: "invalid" };
  if (answer === "accepted" && name.length < 2) return { ok: false, code: "fullName" };
  const { data: q } = await db
    .from("installer_quotes")
    .select("id, status, valid_until, customer_id, installer_id, lead_offer_id, totals")
    .eq("token", token)
    .maybeSingle();
  if (!q) return { ok: false, code: "notFound" };
  if (q.status === "accepted") return { ok: false, code: "already" };
  if (q.valid_until && new Date(`${q.valid_until}T23:59:59+07:00`) < new Date()) return { ok: false, code: "expired" };
  const { data: changed } = await db
    .from("installer_quotes")
    .update({ status: answer, answered_at: new Date().toISOString(), answered_name: name || null })
    .eq("id", q.id)
    .neq("status", "accepted") // a double click must not book twice
    .select("id");
  if (!changed?.length) return { ok: false, code: "already" };
  if (answer === "accepted" && q.lead_offer_id) {
    // Marketplace job won through our quote link: the deal value is the quote total, no self-reporting.
    const total = Number((q.totals as { total?: number } | null)?.total ?? 0);
    if (total > 0) await bookCommission(db, q.lead_offer_id as string, total, { markWon: true }).catch((e) => console.error("[wallet] commission:", e));
  }
  if (answer === "accepted") {
    await db.from("installer_customers").update({ stage: "won" }).eq("id", q.customer_id).in("stage", ["new", "contacted", "site_visit", "quoted"]);
  }
  revalidatePath(`/q/${token}`);
  return { ok: true };
}

/* ---------------------------------------------------------------- permit packs */

export async function createPermitPackAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const customerId = clean(fd.get("customerId"));
  const { data: customer } = await me.db
    .from("installer_customers")
    .select("id")
    .eq("id", customerId)
    .eq("installer_id", me.inst.id)
    .maybeSingle();
  if (!customer) return { ok: false, code: "notFound" };
  const parsed = permitInputSchema.safeParse({
    utility: clean(fd.get("utility")),
    systemKwp: clean(fd.get("systemKwp")),
    panelModel: clean(fd.get("panelModel")),
    panelWatt: clean(fd.get("panelWatt")),
    panelQty: clean(fd.get("panelQty")),
    inverterModel: clean(fd.get("inverterModel")),
    inverterKw: clean(fd.get("inverterKw")),
    phase: clean(fd.get("phase")),
    mode: clean(fd.get("mode")),
    battery: clean(fd.get("battery")),
    roof: clean(fd.get("roof")),
    peopleSolar: fd.get("peopleSolar") === "on",
  });
  if (!parsed.success) return { ok: false, code: "invalid" };
  const usage = await usageOf(me.db, me.inst.id);
  if (!underLimit(usage.permitsThisMonth, me.plan.permitPacksPerMonth)) return { ok: false, code: "planLimit" };
  const locale = await getLocale();
  const pack = await buildPermitPack(parsed.data, locale);
  const { data, error } = await me.db
    .from("installer_permits")
    .insert({
      installer_id: me.inst.id,
      customer_id: customer.id,
      utility: parsed.data.utility,
      input: parsed.data,
      pack,
      ai: pack.model != null,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, code: "server" };
  // Remember the utility on the customer for next time.
  await me.db.from("installer_customers").update({ utility: parsed.data.utility }).eq("id", customer.id).is("utility", null);
  revalidatePath(`/partner/customers/${customer.id}`);
  redirect({ href: `/partner/permits/${data.id}`, locale });
  return { ok: true };
}

export async function togglePermitItemAction(fd: FormData): Promise<void> {
  const me = await currentInstaller();
  if (!me) return;
  const id = clean(fd.get("permitId"));
  const item = clean(fd.get("item")).slice(0, 40);
  const { data } = await me.db.from("installer_permits").select("done").eq("id", id).eq("installer_id", me.inst.id).maybeSingle();
  if (!data) return;
  const done = new Set((data.done as string[]) ?? []);
  if (done.has(item)) done.delete(item);
  else done.add(item);
  await me.db.from("installer_permits").update({ done: [...done] }).eq("id", id);
  revalidatePath(`/partner/permits/${id}`);
}

/* ---------------------------------------------------------------- plan payments */

export async function reportSubscriptionAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const plan = clean(fd.get("plan")) as PaidPlanId;
  const months = Number(clean(fd.get("months")));
  if (plan !== "pro" || !(months === 1 || months === 12)) return { ok: false, code: "invalid" };
  const ref = clean(fd.get("paymentRef")).slice(0, 120);
  if (ref.length < 3) return { ok: false, code: "reason" };
  const { data: open } = await me.db
    .from("subscription_payments")
    .select("id")
    .eq("installer_id", me.inst.id)
    .eq("status", "pending")
    .limit(1);
  if ((open ?? []).length > 0) return { ok: false, code: "pendingPayment" };
  const { data, error } = await me.db
    .from("subscription_payments")
    .insert({ installer_id: me.inst.id, plan, months, amount_thb: priceFor(plan, months), payment_ref: ref })
    .select("id")
    .single();
  if (error || !data) return { ok: false, code: "server" };
  await openTask(me.db, {
    staff: "finance",
    kind: "confirm_subscription",
    title: `ยืนยันค่าสมาชิก ${plan.toUpperCase()} ${months} เดือน: ${me.inst.business_name}`,
    body: `${priceFor(plan, months).toLocaleString("en-US")} THB, ref ${ref}. Check the transfer to ${MARKET.payment.promptPayId}.`,
    subjectType: "installer",
    subjectId: data.id as string,
    priority: 2,
  });
  revalidatePath("/partner/plan");
  return { ok: true };
}

export async function decideSubscriptionAction(fd: FormData): Promise<void> {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  const id = clean(fd.get("paymentId"));
  const decision = clean(fd.get("decision"));
  if (!["paid", "rejected"].includes(decision)) return;
  const { data: p } = await db
    .from("subscription_payments")
    .update({ status: decision, decided_at: new Date().toISOString(), decided_by: user.id, note: optional(fd.get("note"), 400) })
    .eq("id", id)
    .eq("status", "pending")
    .select("installer_id, plan, months")
    .maybeSingle();
  if (p && decision === "paid") {
    const { data: inst } = await db.from("installers").select("plan, plan_until").eq("id", p.installer_id).single();
    // A running plan of the same tier is extended; a change of tier starts from today.
    const keep = inst?.plan === p.plan ? (inst?.plan_until as string | null) : null;
    await db
      .from("installers")
      .update({ plan: p.plan, plan_until: extendPlan(keep, Number(p.months)) })
      .eq("id", p.installer_id);
  }
  if (p) await closeTasks(db, "confirm_subscription", id, user.id);
  revalidatePath("/dashboard/subscriptions");
  revalidatePath("/dashboard/staff");
}


/* ---------------------------------------------------------------- done-for-you filing */

const FILE_TYPES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};
const MAX_FILE = 8 * 1024 * 1024;

/** Installer hands a permit pack to our team. Nothing is charged until the utility approves. */
export async function orderFilingAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  if (fd.get("consent") !== "on") return { ok: false, code: "consent" };
  const permitId = clean(fd.get("permitId"));
  const { data: permit } = await me.db
    .from("installer_permits")
    .select("id, customer_id, input")
    .eq("id", permitId)
    .eq("installer_id", me.inst.id)
    .maybeSingle();
  if (!permit) return { ok: false, code: "notFound" };
  const { data: existing } = await me.db.from("permit_orders").select("id, status").eq("permit_id", permit.id).maybeSingle();
  if (existing && existing.status !== "cancelled") return { ok: false, code: "already" };

  const files: { kind: string; path: string; name: string }[] = [];
  const stamp = Date.now();
  for (const kind of FILING_FILE_KINDS) {
    for (const f of fd.getAll(`file_${kind}`)) {
      if (!(f instanceof File) || f.size === 0) continue;
      if (f.size > MAX_FILE) return { ok: false, code: "fileTooLarge" };
      if (!FILE_TYPES[f.type]) return { ok: false, code: "fileType" };
      if (files.length >= 20) return { ok: false, code: "tooManyPhotos" };
      const path = `${me.inst.id}/filing/${permit.id}/${kind}-${stamp}-${files.length}${FILE_TYPES[f.type]}`;
      const { error } = await me.db.storage
        .from("installer-docs")
        .upload(path, new Uint8Array(await f.arrayBuffer()), { contentType: f.type, upsert: true });
      if (error) return { ok: false, code: "upload" };
      files.push({ kind, path, name: f.name.slice(0, 120) });
    }
  }
  const kwp = Number((permit.input as { systemKwp?: number }).systemKwp ?? 0);
  const row = {
    installer_id: me.inst.id,
    permit_id: permit.id,
    customer_id: permit.customer_id,
    status: "requested",
    fee_thb: filingPrice(kwp, me.plan),
    fee_status: "none",
    files,
    installer_note: optional(fd.get("note"), 2000),
    team_note: null,
  };
  const { data, error } = existing
    ? await me.db.from("permit_orders").update(row).eq("id", existing.id).select("id, order_no").single()
    : await me.db.from("permit_orders").insert(row).select("id, order_no").single();
  if (error || !data) return { ok: false, code: "server" };
  await openTask(me.db, {
    staff: "verify",
    kind: "permit_filing",
    title: `เดินเรื่องขออนุญาต #${data.order_no}: ${me.inst.business_name} (${kwp} kWp)`,
    body: `${files.length} files. Fee ${row.fee_thb} THB due on approval.`,
    subjectType: "installer",
    subjectId: data.id as string,
    priority: 1,
  });
  revalidatePath(`/partner/permits/${permit.id}`);
  revalidatePath("/partner/filings");
  return { ok: true };
}

export async function cancelFilingAction(fd: FormData): Promise<void> {
  const me = await currentInstaller();
  if (!me) return;
  const id = clean(fd.get("orderId"));
  const { data } = await me.db
    .from("permit_orders")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("installer_id", me.inst.id)
    .in("status", ["requested", "need_info"])
    .select("permit_id")
    .maybeSingle();
  if (data) await closeTasks(me.db, "permit_filing", id);
  revalidatePath("/partner/filings");
  if (data) revalidatePath(`/partner/permits/${data.permit_id}`);
}

export async function reportFilingPaymentAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const ref = clean(fd.get("paymentRef")).slice(0, 120);
  if (ref.length < 3) return { ok: false, code: "reason" };
  const ids = fd.getAll("orderIds").map(String);
  if (ids.length === 0) return { ok: false, code: "noneSelected" };
  await me.db.from("permit_orders").update({ payment_ref: ref }).eq("installer_id", me.inst.id).eq("fee_status", "due").in("id", ids);
  await openTask(me.db, {
    staff: "finance",
    kind: "confirm_filing_payment",
    title: `ยืนยันค่าเดินเรื่อง: ${me.inst.business_name}`,
    body: `${ids.length} order(s), ref ${ref}.`,
    subjectType: "installer",
    subjectId: me.inst.id,
    priority: 2,
  });
  revalidatePath("/partner/filings");
  return { ok: true };
}

const FILING_STATUS_TH: Record<string, string> = {
  requested: "รอทีมรับงาน",
  in_review: "กำลังตรวจเอกสาร",
  need_info: "ขอข้อมูลเพิ่ม",
  filed: "ยื่นการไฟฟ้าแล้ว",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
  cancelled: "ยกเลิก",
};

/** Admin moves a filing along. Approval makes the fee due; the installer sees team_note. */
export async function updateFilingAction(fd: FormData): Promise<void> {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  const id = clean(fd.get("orderId"));
  const status = clean(fd.get("status"));
  const feeStatus = clean(fd.get("feeStatus"));
  const { data: cur } = await db.from("permit_orders").select("status, fee_status, installer_id, order_no").eq("id", id).maybeSingle();
  if (!cur) return;
  const update: Record<string, unknown> = {
    team_note: optional(fd.get("teamNote"), 2000),
    utility_ref: optional(fd.get("utilityRef"), 60),
  };
  if (["requested", "in_review", "need_info", "filed", "approved", "rejected", "cancelled"].includes(status) && status !== cur.status) {
    update.status = status;
    if (status === "filed") update.filed_at = new Date().toISOString();
    if (status === "approved" || status === "rejected") update.decided_at = new Date().toISOString();
    if (status === "approved" && cur.fee_status === "none") update.fee_status = "due";
  }
  if (["due", "paid", "waived"].includes(feeStatus) && feeStatus !== cur.fee_status && !update.fee_status) update.fee_status = feeStatus;
  await db.from("permit_orders").update(update).eq("id", id);
  // Fee just fell due: take it from the installer's wallet if it covers it.
  if (update.fee_status === "due" && cur.installer_id) await settleDues(db, cur.installer_id as string);
  if (update.status && ["approved", "rejected", "cancelled"].includes(String(update.status))) await closeTasks(db, "permit_filing", id, user.id);
  if (update.fee_status === "paid" || update.fee_status === "waived") {
    // Close the "confirm transfer" task once nothing reported is left unpaid for this installer.
    const { count } = await db
      .from("permit_orders")
      .select("id", { count: "exact", head: true })
      .eq("installer_id", cur.installer_id)
      .eq("fee_status", "due")
      .not("payment_ref", "is", null);
    if ((count ?? 0) === 0) await closeTasks(db, "confirm_filing_payment", cur.installer_id as string, user.id);
  }
  if (update.status && cur.installer_id) {
    await notify(db, {
      audience: "installer",
      staff: "verify",
      kind: "permit_filing",
      title: `เดินเรื่อง #${cur.order_no}: ${FILING_STATUS_TH[String(update.status)] ?? String(update.status)}`,
      body: String(update.team_note ?? ""),
      installerId: cur.installer_id as string,
      link: "/partner/filings",
      dedupeKey: `filing:${id}:${String(update.status)}`,
    });
  }
  revalidatePath("/dashboard/filings");
}

/** Pay for JDSOLAR Pro straight from the wallet: no transfer, no admin, the plan starts now. */
export async function payPlanFromWalletAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const me = await currentInstaller();
  if (!me) return { ok: false, code: "login" };
  const months = Number(fd.get("months")) === 12 ? 12 : 1;
  const amount = priceFor("pro", months);
  const { data: pay, error } = await me.db
    .from("subscription_payments")
    .insert({ installer_id: me.inst.id, plan: "pro", months, amount_thb: amount, payment_ref: "wallet", status: "pending" })
    .select("id")
    .single();
  if (error || !pay) return { ok: false, code: "server" };
  if (!(await walletCharge(me.db, me.inst.id, "subscription", amount, pay.id as string, `pro ${months}m`))) {
    await me.db.from("subscription_payments").delete().eq("id", pay.id);
    return { ok: false, code: "topUp" };
  }
  const keep = me.inst.plan === "pro" ? me.inst.plan_until ?? null : null;
  await me.db.from("subscription_payments").update({ status: "paid", decided_at: new Date().toISOString() }).eq("id", pay.id);
  await me.db.from("installers").update({ plan: "pro", plan_until: extendPlan(keep, months) }).eq("id", me.inst.id);
  revalidatePath("/partner/plan");
  return { ok: true };
}
