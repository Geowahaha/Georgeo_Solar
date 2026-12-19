"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isProvince } from "@/lib/marketplace/config";
import { createLeadFromSubsidyQuote, getSessionUser, marketDb, routeLead } from "@/lib/marketplace/server";
import { UTILITIES, digitsOnly, normalizeRegistrationNo, type Utility } from "@/lib/marketplace/utility";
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

/**
 * Record what a person saw on the utility's own list of registered installers.
 * The badge goes on only when the official page listed the company under the same juristic
 * number we hold, and the registration number and legal name it showed were written down.
 * Every check, passed or not, is kept in utility_checks.
 */
export async function recordUtilityCheckAction(fd: FormData): Promise<void> {
  const { user, db } = await admin();
  const id = s(fd, "installerId");
  const utility = s(fd, "utility") as Utility;
  if (!UTILITIES.includes(utility)) return;
  const { data: cur } = await db
    .from("installers")
    .select("slug, tax_id, pea_vendor_code, mea_vendor_code, pea_verified_at, mea_verified_at")
    .eq("id", id)
    .maybeSingle();
  if (!cur) return;

  const listed = s(fd, "result") === "listed";
  const registrationNo = normalizeRegistrationNo(utility, s(fd, "registrationNo"));
  const officialName = s(fd, "officialName").slice(0, 200);
  const taxMatched = fd.get("taxMatched") === "on";
  const back = `/dashboard/installers/${id}`;
  // "Listed" needs the full evidence; anything less is not recorded as a pass.
  if (listed && (!registrationNo || officialName.length < 3 || !taxMatched || digitsOnly(cur.tax_id).length !== 13)) {
    redirect(`${back}?utilityError=${utility}`);
  }

  const { error } = await db.from("utility_checks").insert({
    installer_id: id,
    utility,
    result: listed ? "listed" : "not_listed",
    registration_no: listed ? registrationNo : null,
    official_name: listed ? officialName : null,
    tax_id_matched: listed,
    searched_by: digitsOnly(cur.tax_id) || null,
    note: s(fd, "note").slice(0, 300) || null,
    checked_by: user.id,
  });
  if (error) {
    console.error("utility_checks insert:", error.message);
    redirect(`${back}?utilityError=${utility}`);
  }

  const now = new Date().toISOString();
  const pea = utility === "PEA" ? (listed ? now : null) : cur.pea_verified_at;
  const mea = utility === "MEA" ? (listed ? now : null) : cur.mea_verified_at;
  const update: Record<string, unknown> = {
    pea_verified_at: pea,
    mea_verified_at: mea,
    utility_verified_at: pea ?? mea,
    utility_verified_by: user.id,
  };
  // The number on the badge is the one the utility's page showed, not the one the installer typed.
  if (listed) update[utility === "PEA" ? "pea_vendor_code" : "mea_vendor_code"] = registrationNo;
  await db.from("installers").update(update).eq("id", id);
  await closeTasks(db, `recheck_utility_${utility}`, id, user.id);
  revalidatePath(back);
  revalidatePath("/installers");
  revalidatePath(`/installers/${cur.slug}`);
  redirect(back);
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
