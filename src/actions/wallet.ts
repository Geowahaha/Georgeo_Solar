"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/actions/marketplace";
import { MARKET } from "@/lib/marketplace/config";
import { getMyInstaller, getSessionUser, marketDb } from "@/lib/marketplace/server";
import { checkSlip, settleDues } from "@/lib/marketplace/wallet";
import { closeTasks, notify, openTask } from "@/lib/staff/core";

const SLIP_TYPES: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const MAX_SLIP = 4 * 1024 * 1024; // the slip-check API's own limit

const REASON_TH: Record<string, string> = {
  not_configured: "ระบบตรวจสลิปอัตโนมัติยังไม่เปิด",
  receiver_not_configured: "ยังไม่ได้ตั้งชื่อบัญชีรับเงินสำหรับตรวจอัตโนมัติ",
  amount_mismatch: "ยอดในสลิปไม่ตรงกับยอดที่แจ้ง",
  wrong_receiver: "บัญชีผู้รับในสลิปไม่ใช่บัญชี JDSOLAR",
  too_old: "สลิปเก่าเกินกำหนด",
  duplicate: "สลิปนี้เคยใช้เติมเงินแล้ว",
  unreachable: "ติดต่อระบบตรวจสลิปไม่ได้",
  slip_not_found: "อ่านสลิปไม่ได้หรือไม่พบรายการโอน",
  qrcode_not_found: "ไม่พบ QR บนสลิป",
};

/**
 * Installer tops up their wallet with a PromptPay transfer slip. If the slip check API is set up
 * and the slip is a real, fresh transfer of exactly that amount to our account, the money is
 * credited at once and any unpaid fees are settled. Otherwise an admin confirms it.
 */
export async function topUpWalletAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return { ok: false, code: "login" };
  const inst = me.installer;
  const amount = Math.round(Number(String(fd.get("amount") ?? "").replace(/,/g, "")) * 100) / 100;
  if (!Number.isFinite(amount) || amount < MARKET.wallet.minTopUpThb || amount > MARKET.wallet.maxTopUpThb) {
    return { ok: false, code: "amount" };
  }
  const slip = fd.get("slip");
  if (!(slip instanceof File) || slip.size === 0) return { ok: false, code: "slip" };
  if (slip.size > MAX_SLIP) return { ok: false, code: "fileTooLarge" };
  if (!SLIP_TYPES[slip.type]) return { ok: false, code: "fileType" };

  // Too many pending slips = someone is probing; make them wait for a human.
  const { count: pending } = await db
    .from("wallet_topups")
    .select("id", { count: "exact", head: true })
    .eq("installer_id", inst.id)
    .eq("status", "pending");
  if ((pending ?? 0) >= 5) return { ok: false, code: "tooManyPending" };

  const path = `${inst.id}/wallet/${Date.now()}${SLIP_TYPES[slip.type]}`;
  const bytes = new Uint8Array(await slip.arrayBuffer());
  const { error: upErr } = await db.storage.from("installer-docs").upload(path, bytes, { contentType: slip.type });
  if (upErr) return { ok: false, code: "upload" };

  const check = await checkSlip(new File([bytes], slip.name || "slip", { type: slip.type }), amount);
  const transRef = check.ok ? check.transRef : (check.transRef ?? null);
  if (transRef) {
    const { data: used } = await db.from("wallet_topups").select("id").eq("trans_ref", transRef).maybeSingle();
    if (used) return { ok: false, code: "duplicateSlip" };
  }
  const { data: topup, error } = await db
    .from("wallet_topups")
    .insert({
      installer_id: inst.id,
      amount_thb: amount,
      slip_path: path,
      trans_ref: transRef,
      check_result: check.summary ?? null,
      reason: check.ok ? null : check.reason,
    })
    .select("id")
    .single();
  if (error || !topup) return { ok: false, code: error?.code === "23505" ? "duplicateSlip" : "server" };

  if (check.ok) {
    const credited = await db.rpc("wallet_credit_topup", { p_topup: topup.id, p_by: "auto", p_admin: null, p_result: check.summary });
    if (credited.data === true) {
      await settleDues(db, inst.id);
      revalidatePath("/partner/billing");
      revalidatePath("/partner");
      return { ok: true, message: "credited" };
    }
  }
  await openTask(db, {
    staff: "finance",
    kind: "confirm_topup",
    title: `ตรวจสลิปเติมเงิน ${amount.toLocaleString("th-TH")} บาท: ${inst.business_name}`,
    body: check.ok ? "" : `ตรวจอัตโนมัติไม่ผ่าน: ${REASON_TH[check.reason] ?? check.reason}`,
    subjectType: "installer",
    subjectId: topup.id as string,
    priority: 1,
  });
  revalidatePath("/partner/billing");
  return { ok: true, message: "pending" };
}

/** Admin confirms or rejects a top-up the automatic check could not pass. */
export async function decideTopUpAction(fd: FormData): Promise<void> {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  const id = String(fd.get("topupId") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const { data: t } = await db.from("wallet_topups").select("id, installer_id, amount_thb, status").eq("id", id).maybeSingle();
  if (!t || t.status !== "pending") return;
  let title: string;
  if (decision === "approve") {
    const transRef = String(fd.get("transRef") ?? "").trim().slice(0, 80);
    if (transRef) {
      const { error } = await db.from("wallet_topups").update({ trans_ref: transRef }).eq("id", id);
      if (error) return; // that reference was already credited on another top-up
    }
    const { data: ok } = await db.rpc("wallet_credit_topup", { p_topup: id, p_by: "admin", p_admin: user.id, p_result: null });
    if (ok !== true) return;
    await settleDues(db, t.installer_id as string);
    title = `เติมเงิน ${Number(t.amount_thb).toLocaleString("th-TH")} บาท สำเร็จ`;
  } else if (decision === "reject") {
    const reason = String(fd.get("reason") ?? "").trim().slice(0, 300) || "ไม่พบยอดโอน";
    await db
      .from("wallet_topups")
      .update({ status: "rejected", reason, decided_at: new Date().toISOString(), decided_by: user.id })
      .eq("id", id)
      .eq("status", "pending");
    title = `สลิปเติมเงินไม่ผ่าน: ${reason}`;
  } else return;
  await closeTasks(db, "confirm_topup", id, user.id);
  await notify(db, {
    audience: "installer",
    staff: "finance",
    kind: "wallet_topup",
    installerId: t.installer_id as string,
    title,
    body: title,
    link: "/partner/billing",
    dedupeKey: `topup:${id}:${decision}`,
  });
  revalidatePath("/dashboard/wallet");
  revalidatePath("/dashboard/staff");
}
