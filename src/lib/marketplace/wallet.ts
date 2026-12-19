import type { SupabaseClient } from "@supabase/supabase-js";
import { MARKET, commissionFor } from "./config";

/**
 * Prepaid installer wallet (migration 012). Money comes in as verified transfer slips, and lead
 * fees / commissions are taken from it automatically, so nobody has to chase payments.
 */

export type WalletKind = "topup" | "lead_fee" | "commission" | "filing_fee" | "subscription" | "refund" | "adjust";

export async function walletBalance(db: SupabaseClient, installerId: string): Promise<number> {
  const { data, error } = await db.rpc("wallet_balance", { p_installer: installerId });
  if (error) return 0;
  return Number(data ?? 0);
}

/** Atomic debit. true = charged (or already charged for this ref), false = not enough balance. */
export async function walletCharge(
  db: SupabaseClient,
  installerId: string,
  kind: Exclude<WalletKind, "topup" | "refund">,
  amount: number,
  refId: string | null,
  note?: string,
): Promise<boolean> {
  if (!(amount > 0)) return true;
  const { data, error } = await db.rpc("wallet_charge", {
    p_installer: installerId,
    p_kind: kind,
    p_amount: amount,
    p_ref: refId,
    p_note: note ?? null,
  });
  if (error) {
    console.error("[wallet] charge failed:", error.message);
    return false;
  }
  return data === true;
}

/** Give money back (e.g. an accept that lost a race, or an admin upholding a dispute). Once per ref. */
export async function walletRefund(db: SupabaseClient, installerId: string, amount: number, refId: string, note: string) {
  if (!(amount > 0)) return;
  const { error } = await db
    .from("wallet_entries")
    .insert({ installer_id: installerId, kind: "refund", amount_thb: amount, ref_id: refId, note });
  if (error && error.code !== "23505") console.error("[wallet] refund failed:", error.message);
}

/**
 * Pay whatever this installer still owes (lead fees, then commissions, oldest first) from the
 * wallet. Called after every top-up. Returns how much was settled.
 */
export async function settleDues(db: SupabaseClient, installerId: string): Promise<number> {
  const { data } = await db
    .from("lead_offers")
    .select("id, fee_thb, fee_status, commission_thb, commission_status, accepted_at")
    .eq("installer_id", installerId)
    .or("fee_status.eq.due,commission_status.eq.due")
    .order("accepted_at", { ascending: true })
    .limit(200);
  let settled = 0;
  const now = new Date().toISOString();
  for (const o of data ?? []) {
    if (o.fee_status === "due") {
      const amt = Number(o.fee_thb);
      if (!(await walletCharge(db, installerId, "lead_fee", amt, o.id as string, "auto-settle"))) break;
      await db.from("lead_offers").update({ fee_status: "paid", fee_paid_at: now, payment_ref: "wallet" }).eq("id", o.id);
      settled += amt;
    }
    if (o.commission_status === "due") {
      const amt = Number(o.commission_thb);
      if (!(await walletCharge(db, installerId, "commission", amt, o.id as string, "auto-settle"))) break;
      await db
        .from("lead_offers")
        .update({ commission_status: "paid", commission_paid_at: now, payment_ref: "wallet" })
        .eq("id", o.id);
      settled += amt;
    }
  }
  // Done-for-you permit filing fees that fell due on utility approval.
  const { data: filings } = await db
    .from("permit_orders")
    .select("id, fee_thb")
    .eq("installer_id", installerId)
    .eq("fee_status", "due")
    .order("created_at", { ascending: true })
    .limit(50);
  for (const f of filings ?? []) {
    const amt = Number(f.fee_thb);
    if (!(await walletCharge(db, installerId, "filing_fee", amt, f.id as string, "permit filing"))) break;
    await db.from("permit_orders").update({ fee_status: "paid", payment_ref: "wallet" }).eq("id", f.id).eq("fee_status", "due");
    settled += amt;
  }
  return settled;
}

/* ------------------------------------------------------------------ slip check */

export type SlipCheck =
  | { ok: true; transRef: string; amount: number; date: string; receiverName: string; summary: Record<string, unknown> }
  | { ok: false; reason: string; transRef?: string; summary?: Record<string, unknown> };

type EasySlipData = {
  transRef?: string;
  date?: string;
  amount?: { amount?: number };
  receiver?: { account?: { name?: { th?: string; en?: string } } };
  sender?: { bank?: { short?: string } };
};

export const slipCheckConfigured = () => Boolean(process.env.EASYSLIP_API_KEY);

/** Account names a slip's receiver must match for automatic approval (config + WALLET_RECEIVER_NAMES). */
export function receiverNames(): string[] {
  const env = (process.env.WALLET_RECEIVER_NAMES ?? "").split(",");
  return [...MARKET.wallet.receiverNameMatch, ...env].map((n) => n.trim().toLowerCase()).filter(Boolean);
}

/**
 * Read a transfer slip with EasySlip (https://document.easyslip.com, POST /v1/verify) and check it
 * is a real, recent transfer of `expected` baht to our account. The caller still has to make sure
 * the transRef was never used before (wallet_topups.trans_ref is unique).
 * Never auto-approves when MARKET.wallet.receiverNameMatch is empty.
 */
export async function checkSlip(file: File, expected: number): Promise<SlipCheck> {
  const key = process.env.EASYSLIP_API_KEY;
  if (!key) return { ok: false, reason: "not_configured" };
  const fd = new FormData();
  fd.append("file", file, file.name || "slip.jpg");
  let res: Response;
  try {
    res = await fetch(process.env.EASYSLIP_API_URL || "https://api.easyslip.com/v1/verify", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: fd,
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    console.error("[wallet] slip check unreachable:", e);
    return { ok: false, reason: "unreachable" };
  }
  const body = (await res.json().catch(() => null)) as { status?: number; message?: string; data?: EasySlipData } | null;
  if (!res.ok || !body?.data) return { ok: false, reason: body?.message || `http_${res.status}` };

  const d = body.data;
  const transRef = d.transRef ?? "";
  const amount = Number(d.amount?.amount ?? 0);
  const receiverName = `${d.receiver?.account?.name?.th ?? ""} ${d.receiver?.account?.name?.en ?? ""}`.trim();
  // Keep only what we need to audit the decision; no sender name or account numbers.
  const summary = { transRef, amount, date: d.date, receiverName, senderBank: d.sender?.bank?.short ?? null };
  if (!transRef) return { ok: false, reason: "no_trans_ref", summary };
  if (Math.abs(amount - expected) > 0.009) return { ok: false, reason: "amount_mismatch", transRef, summary };
  const age = d.date ? Date.now() - new Date(d.date).getTime() : Infinity;
  if (!(age < MARKET.wallet.maxSlipAgeHours * 3600e3)) return { ok: false, reason: "too_old", transRef, summary };
  const names = receiverNames();
  if (names.length === 0) return { ok: false, reason: "receiver_not_configured", transRef, summary };
  const rn = receiverName.toLowerCase();
  if (!names.some((n) => rn.includes(n))) return { ok: false, reason: "wrong_receiver", transRef, summary };
  return { ok: true, transRef, amount, date: d.date ?? "", receiverName, summary };
}

/**
 * Book the success commission on a marketplace job and take it from the wallet when it can.
 * Used when the customer accepts a JDSOLAR quote link (deal value known, nothing self-reported)
 * and when the installer marks a job won. Already-paid commissions are left alone.
 */
export async function bookCommission(
  db: SupabaseClient,
  offerId: string,
  dealValue: number,
  opts: { markWon?: boolean } = {},
): Promise<{ commission: number; paid: boolean } | null> {
  const { data: o } = await db
    .from("lead_offers")
    .select("id, installer_id, status, commission_status")
    .eq("id", offerId)
    .maybeSingle();
  if (!o || ["offered", "declined", "expired"].includes(o.status as string)) return null;
  if (["paid", "waived"].includes(o.commission_status as string)) return null;
  const commission = commissionFor(dealValue);
  const update: Record<string, unknown> = {
    deal_value_thb: dealValue,
    commission_thb: commission,
    commission_status: commission > 0 ? "due" : "none",
  };
  if (opts.markWon && ["accepted", "contacted", "site_visit", "quoted", "lost"].includes(o.status as string)) update.status = "won";
  await db.from("lead_offers").update(update).eq("id", offerId);
  if (commission <= 0) return { commission, paid: false };
  const paid = await walletCharge(db, o.installer_id as string, "commission", commission, offerId, `deal ${dealValue}`);
  if (paid) {
    await db
      .from("lead_offers")
      .update({ commission_status: "paid", commission_paid_at: new Date().toISOString(), payment_ref: "wallet" })
      .eq("id", offerId);
  }
  return { commission, paid };
}
