"use server";

import { revalidatePath } from "next/cache";
import { businessInquirySchema, BUSINESS_STATUSES, cleanRef, estimateBusinessKw, SEGMENT_LABEL, type BusinessStatus } from "@/lib/marketplace/business";
import { getSessionUser, marketDb } from "@/lib/marketplace/server";
import { openTask } from "@/lib/staff/core";

export type BusinessInquiryState =
  | { ok: true; inquiryNo: number; estKw: number }
  | { ok: false; error: "invalid" | "unavailable" | "failed"; fields?: string[] };

/** Public form on /business: an organisation asks for a rooftop solar assessment. */
export async function submitBusinessInquiryAction(_prev: BusinessInquiryState | null, fd: FormData): Promise<BusinessInquiryState> {
  // Honeypot: a field people never see. Bots that fill it get a quiet success and nothing is stored.
  if (String(fd.get("website") ?? "").trim()) return { ok: true, inquiryNo: 0, estKw: 0 };

  const parsed = businessInquirySchema.safeParse({
    company: fd.get("company"),
    contactName: fd.get("contactName"),
    phone: fd.get("phone"),
    email: fd.get("email") ?? "",
    province: fd.get("province"),
    segment: fd.get("segment"),
    monthlyBill: fd.get("monthlyBill"),
    roofSqm: fd.get("roofSqm"),
    message: fd.get("message") ?? "",
  });
  if (!parsed.success) {
    return { ok: false, error: "invalid", fields: [...new Set(parsed.error.issues.map((i) => String(i.path[0])))] };
  }
  const db = marketDb();
  if (!db) return { ok: false, error: "unavailable" };

  const v = parsed.data;
  const estKw = estimateBusinessKw(v.monthlyBill, v.roofSqm);

  // The same phone sending again within ten minutes is a double submit: answer with the first one.
  const since = new Date(Date.now() - 10 * 60_000).toISOString();
  const { data: recent } = await db
    .from("business_inquiries")
    .select("inquiry_no, est_kw")
    .eq("phone", v.phone)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(1);
  if (recent?.[0]) return { ok: true, inquiryNo: Number(recent[0].inquiry_no), estKw: Number(recent[0].est_kw ?? estKw) };

  const { data, error } = await db
    .from("business_inquiries")
    .insert({
      company: v.company,
      contact_name: v.contactName,
      phone: v.phone,
      email: v.email || null,
      province: v.province,
      segment: v.segment,
      monthly_bill_thb: v.monthlyBill,
      roof_sqm: v.roofSqm ?? null,
      message: v.message || null,
      est_kw: estKw,
      ref: cleanRef(fd.get("ref")),
    })
    .select("id, inquiry_no")
    .single();
  if (error || !data) {
    console.error("[business] could not save inquiry:", error?.message);
    return { ok: false, error: "failed" };
  }

  // Into the human inbox. No company or contact details in the task text: the admin opens the record.
  await openTask(db, {
    staff: "leads",
    kind: "business_inquiry",
    title: `ลูกค้าธุรกิจใหม่ B-${String(data.inquiry_no).padStart(4, "0")} · ${SEGMENT_LABEL[v.segment].th} · ${v.province}`,
    body: `ค่าไฟราว ${v.monthlyBill.toLocaleString("en-US")} บาทต่อเดือน ระบบโดยประมาณ ${estKw} kW ควรโทรกลับภายในวันทำการ`,
    subjectId: data.id,
    priority: 1,
    dedupeKey: `business_inquiry:${data.id}`,
  });
  revalidatePath("/dashboard/business");
  return { ok: true, inquiryNo: Number(data.inquiry_no), estKw };
}

/** Admin: move an inquiry along and keep a note. */
export async function updateBusinessInquiryAction(fd: FormData): Promise<void> {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user?.isAdmin || !db) throw new Error("Unauthorized");
  const status = String(fd.get("status") ?? "");
  if (!(BUSINESS_STATUSES as readonly string[]).includes(status)) return;
  await db
    .from("business_inquiries")
    .update({ status: status as BusinessStatus, note: String(fd.get("note") ?? "").trim().slice(0, 1000) || null, updated_at: new Date().toISOString() })
    .eq("id", String(fd.get("id") ?? ""));
  revalidatePath("/dashboard/business");
}
