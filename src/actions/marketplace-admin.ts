"use server";

import { revalidatePath } from "next/cache";
import { isProvince } from "@/lib/marketplace/config";
import { createLeadFromSubsidyQuote, getSessionUser, marketDb, routeLead } from "@/lib/marketplace/server";
import { closeTasks, notify } from "@/lib/staff/core";
import { staffEvent } from "@/lib/staff/run";

async function admin() {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  return { user, db };
}

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function setInstallerStatusAction(fd: FormData): Promise<void> {
  const { user, db } = await admin();
  const id = s(fd, "installerId");
  const status = s(fd, "status");
  if (!["pending", "verified", "rejected", "suspended"].includes(status)) return;
  const update: Record<string, unknown> = { status, status_note: s(fd, "note") || null };
  if (status === "verified") {
    update.verified_at = new Date().toISOString();
    update.verified_by = user.id;
  }
  const { data } = await db.from("installers").update(update).eq("id", id).select("slug, email, business_name").single();
  if (status !== "pending") {
    await closeTasks(db, "approve_installer", id, user.id);
    if (data && (status === "verified" || status === "rejected")) {
      await notify(db, {
        audience: "installer",
        staff: "verify",
        kind: `application_${status}`,
        installerId: id,
        title: status === "verified" ? "ร้านของคุณผ่านการตรวจสอบแล้ว" : "ใบสมัครยังไม่ผ่านการตรวจสอบ",
        body:
          status === "verified"
            ? "หน้าร้านของคุณเปิดให้ลูกค้าเห็นแล้ว และเริ่มรับงานใกล้พื้นที่ได้ทันที ตั้งค่าหน้าร้านและรัศมีรับงานได้ที่เมนูหน้าร้าน"
            : `เหตุผล: ${s(fd, "note") || "เอกสารหรือข้อมูลยังไม่ครบ"} แก้ไขแล้วติดต่อทีมงานเพื่อส่งตรวจใหม่ได้`,
        link: status === "verified" ? "/partner/profile" : "/partner",
        dedupeKey: `installer:${id}:${status}:${new Date().toISOString().slice(0, 10)}`,
        email: data.email as string,
      });
    }
  }
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/installers");
  revalidatePath(`/dashboard/installers/${id}`);
  revalidatePath("/installers");
  if (data?.slug) revalidatePath(`/installers/${data.slug}`);
}

/** Admin checked the PEA/MEA vendor code against the utility's own list (or takes the badge away). */
export async function setUtilityVerifiedAction(fd: FormData): Promise<void> {
  const { user, db } = await admin();
  const id = s(fd, "installerId");
  const on = s(fd, "verified") === "true";
  const { data: cur } = await db.from("installers").select("slug, pea_vendor_code, mea_vendor_code").eq("id", id).maybeSingle();
  if (!cur) return;
  // No badge without a code to point at.
  if (on && !cur.pea_vendor_code && !cur.mea_vendor_code) return;
  await db
    .from("installers")
    .update({
      utility_verified_at: on ? new Date().toISOString() : null,
      utility_verified_by: on ? user.id : null,
      utility_note: s(fd, "note").slice(0, 300) || null,
    })
    .eq("id", id);
  revalidatePath(`/dashboard/installers/${id}`);
  revalidatePath("/installers");
  revalidatePath(`/installers/${cur.slug}`);
}

export async function setInstallerFeeAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const raw = s(fd, "leadFee");
  const fee = raw === "" ? null : Number(raw);
  if (fee != null && (!Number.isFinite(fee) || fee < 0)) return;
  await db.from("installers").update({ lead_fee_thb: fee }).eq("id", s(fd, "installerId"));
  revalidatePath(`/dashboard/installers/${s(fd, "installerId")}`);
}

/** Send a subsidy quote to the marketplace (creates the lead and offers it to matching installers). */
export async function routeSubsidyQuoteAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const { data: q } = await db.from("subsidy_quotes").select("*").eq("id", s(fd, "quoteId")).maybeSingle();
  if (!q) return;
  const site = (q.breakdown as { site?: { lat?: number; lng?: number } } | null)?.site;
  await createLeadFromSubsidyQuote(db, { ...q, lat: site?.lat ?? null, lng: site?.lng ?? null });
  revalidatePath("/dashboard/marketplace");
}

export async function setLeadProvinceAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const province = s(fd, "province");
  if (!isProvince(province)) return;
  await db.from("market_leads").update({ province }).eq("id", s(fd, "leadId"));
  await routeLead(db, s(fd, "leadId"));
  staffEvent({ type: "offers.created", leadId: s(fd, "leadId") });
  revalidatePath("/dashboard/marketplace");
}

export async function autoRouteLeadAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  await routeLead(db, s(fd, "leadId"));
  staffEvent({ type: "offers.created", leadId: s(fd, "leadId") });
  revalidatePath("/dashboard/marketplace");
}

export async function offerToInstallerAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const installerId = s(fd, "installerId");
  if (!installerId) return;
  await routeLead(db, s(fd, "leadId"), installerId);
  staffEvent({ type: "offers.created", leadId: s(fd, "leadId") });
  revalidatePath("/dashboard/marketplace");
}

export async function setFeeStatusAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const status = s(fd, "feeStatus");
  if (!["due", "paid", "waived"].includes(status)) return;
  const paidAt = status === "paid" ? new Date().toISOString() : null;
  // kind = "commission" settles the success commission, otherwise the lead fee.
  const update =
    s(fd, "kind") === "commission"
      ? { commission_status: status, commission_paid_at: paidAt }
      : { fee_status: status, fee_paid_at: paidAt };
  const { data: offer } = await db.from("lead_offers").update(update).eq("id", s(fd, "offerId")).select("installer_id").maybeSingle();
  if (offer && status !== "due") {
    // Close the "confirm transfer" task once nothing reported is left unpaid for this installer.
    const { count } = await db
      .from("lead_offers")
      .select("id", { count: "exact", head: true })
      .eq("installer_id", offer.installer_id)
      .not("payment_ref", "is", null)
      .or("fee_status.eq.due,commission_status.eq.due");
    if ((count ?? 0) === 0) await closeTasks(db, "confirm_payment", offer.installer_id as string);
  }
  revalidatePath("/dashboard/staff");
  revalidatePath("/dashboard/marketplace");
}

export async function setCommentStatusAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const status = s(fd, "status");
  if (!["published", "hidden"].includes(status)) return;
  const { data } = await db.from("job_comments").update({ status }).eq("id", s(fd, "commentId")).select("lead_id").single();
  if (data?.lead_id) revalidatePath(`/market/${data.lead_id}`);
}

export async function setJobBoardAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  await db.from("market_leads").update({ on_job_board: s(fd, "on") === "true" }).eq("id", s(fd, "leadId"));
  revalidatePath("/dashboard/marketplace");
  revalidatePath("/market");
}

export async function setReviewStatusAction(fd: FormData): Promise<void> {
  const { db } = await admin();
  const status = s(fd, "status");
  if (!["published", "hidden"].includes(status)) return;
  await db.from("installer_reviews").update({ status }).eq("id", s(fd, "reviewId"));
  revalidatePath(`/dashboard/installers/${s(fd, "installerId")}`);
  revalidatePath("/installers");
}
