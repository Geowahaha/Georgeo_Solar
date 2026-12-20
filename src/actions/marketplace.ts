"use server";

import { staffEvent } from "@/lib/staff/run";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { z } from "zod";
import { normalizeRegistrationNo } from "@/lib/marketplace/utility";
import {
  INSTALLER_DOC_KINDS,
  MARKET,
  commissionFor,
  scrubContacts,
  OFFER_PIPELINE,
  REQUIRED_DOC_KINDS,
  isProvince,
  leadFeeFor,
  slugify,
} from "@/lib/marketplace/config";
import {
  DOCS_BUCKET,
  PUBLIC_BUCKET,
  getMyInstaller,
  marketDb,
  outstandingBalance,
  routeLead,
} from "@/lib/marketplace/server";
import type { LeadOfferRow } from "@/lib/marketplace/types";
import { bookCommission, walletBalance, walletCharge, walletRefund } from "@/lib/marketplace/wallet";

export type ActionState = { ok: true; message?: string; slug?: string } | { ok: false; code: string };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DOC_TYPES = [...IMAGE_TYPES, "application/pdf"];
const MAX_BYTES = 8 * 1024 * 1024;
const EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

const phoneRe = /^0\d{8,9}$/;
const clean = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const optional = (v: FormDataEntryValue | null) => clean(v) || null;
const phoneOf = (v: FormDataEntryValue | null) => clean(v).replace(/[\s-]/g, "");

function fileOf(fd: FormData, name: string): File | null {
  const f = fd.get(name);
  return f instanceof File && f.size > 0 ? f : null;
}

function checkFile(f: File, types: string[]): string | null {
  if (f.size > MAX_BYTES) return "fileTooLarge";
  if (!types.includes(f.type)) return "fileType";
  return null;
}

async function upload(bucket: string, path: string, f: File) {
  const db = marketDb();
  if (!db) throw new Error("not configured");
  const { error } = await db.storage
    .from(bucket)
    .upload(path, new Uint8Array(await f.arrayBuffer()), { contentType: f.type, upsert: true });
  if (error) throw error;
  return path;
}

const profileSchema = z.object({
  businessName: z.string().min(2, "businessName").max(120),
  legalName: z.string().max(160).nullable(),
  taxId: z
    .string()
    .regex(/^\d{13}$/, "taxId")
    .nullable(),
  contactName: z.string().min(2, "contactName").max(120),
  phone: z.string().regex(phoneRe, "phone"),
  email: z.string().email("email"),
  lineId: z.string().max(60).nullable(),
  website: z.string().url("website").max(200).nullable(),
  province: z.string().refine(isProvince, "province"),
  serviceProvinces: z.array(z.string().refine(isProvince)).max(77),
  about: z.string().max(3000).nullable(),
  foundedYear: z.coerce.number().int().min(1950).max(2100).nullable(),
  installedJobs: z.coerce.number().int().min(0).max(1_000_000),
  installedKw: z.coerce.number().min(0).max(10_000_000),
  warrantyYears: z.coerce.number().int().min(0).max(50).nullable(),
  offersHybrid: z.boolean(),
  offersBattery: z.boolean(),
  engineerLicenseNo: z.string().max(60).nullable(),
  // Stored the way the utility prints it (P00393 / 00665). Anything that cannot be a registration number is refused.
  peaVendorCode: z.string().max(60).nullable().refine((v) => !v || normalizeRegistrationNo("PEA", v) !== null, "peaVendorCode"),
  meaVendorCode: z.string().max(60).nullable().refine((v) => !v || normalizeRegistrationNo("MEA", v) !== null, "meaVendorCode"),
  baseLat: z.coerce.number().min(5).max(21).nullable(),
  baseLng: z.coerce.number().min(97).max(106).nullable(),
  serviceRadiusKm: z.coerce.number().int().min(5).max(1000),
});

function parseProfile(fd: FormData) {
  const num = (k: string) => (clean(fd.get(k)) === "" ? null : clean(fd.get(k)));
  return profileSchema.safeParse({
    businessName: clean(fd.get("businessName")),
    legalName: optional(fd.get("legalName")),
    taxId: optional(fd.get("taxId"))?.replace(/\D/g, "") || null,
    contactName: clean(fd.get("contactName")),
    phone: phoneOf(fd.get("phone")),
    email: clean(fd.get("email")),
    lineId: optional(fd.get("lineId")),
    website: optional(fd.get("website")),
    province: clean(fd.get("province")),
    serviceProvinces: fd.getAll("serviceProvinces").map(String),
    about: optional(fd.get("about")),
    foundedYear: num("foundedYear"),
    installedJobs: num("installedJobs") ?? 0,
    installedKw: num("installedKw") ?? 0,
    warrantyYears: num("warrantyYears"),
    offersHybrid: fd.get("offersHybrid") === "on",
    offersBattery: fd.get("offersBattery") === "on",
    engineerLicenseNo: optional(fd.get("engineerLicenseNo")),
    peaVendorCode: optional(fd.get("peaVendorCode")),
    meaVendorCode: optional(fd.get("meaVendorCode")),
    baseLat: num("baseLat"),
    baseLng: num("baseLng"),
    serviceRadiusKm: num("serviceRadiusKm") ?? 60,
  });
}

function profileColumns(p: z.infer<typeof profileSchema>) {
  const service = Array.from(new Set([p.province, ...p.serviceProvinces]));
  return {
    business_name: p.businessName,
    legal_name: p.legalName,
    tax_id: p.taxId,
    contact_name: p.contactName,
    phone: p.phone,
    email: p.email,
    line_id: p.lineId,
    website: p.website,
    province: p.province,
    service_provinces: service,
    about: p.about,
    founded_year: p.foundedYear,
    installed_jobs: p.installedJobs,
    installed_kw: p.installedKw,
    warranty_years: p.warrantyYears,
    offers_hybrid: p.offersHybrid,
    offers_battery: p.offersBattery,
    engineer_license_no: p.engineerLicenseNo,
    pea_vendor_code: normalizeRegistrationNo("PEA", p.peaVendorCode),
    mea_vendor_code: normalizeRegistrationNo("MEA", p.meaVendorCode),
    base_lat: p.baseLat,
    base_lng: p.baseLng,
    service_radius_km: p.serviceRadiusKm,
  };
}

/** Installer sign-up: business profile + verification documents. Status starts as "pending". */
export async function registerInstallerAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  try {
    const db = marketDb();
    const me = await getMyInstaller();
    if (!db || !me) return { ok: false, code: "login" };
    if (me.installer) return { ok: false, code: "exists" };
    if (fd.get("terms") !== "on") return { ok: false, code: "terms" };

    const parsed = parseProfile(fd);
    if (!parsed.success) return { ok: false, code: parsed.error.issues[0]?.message ?? "invalid" };

    const docs: { kind: string; file: File }[] = [];
    for (const kind of INSTALLER_DOC_KINDS) {
      const f = fileOf(fd, `doc_${kind}`);
      if (!f) {
        if (REQUIRED_DOC_KINDS.includes(kind)) return { ok: false, code: `doc_${kind}` };
        continue;
      }
      const bad = checkFile(f, DOC_TYPES);
      if (bad) return { ok: false, code: bad };
      docs.push({ kind, file: f });
    }

    // Unique slug: business name, then -2, -3 ...
    const base = slugify(clean(fd.get("slug")) || parsed.data.businessName);
    let slug = base;
    for (let i = 2; i < 50; i++) {
      const { data } = await db.from("installers").select("id").eq("slug", slug).maybeSingle();
      if (!data) break;
      slug = `${base}-${i}`.slice(0, 60);
    }

    // Invited by another installer? Keep the referrer's slug (only if that shop exists).
    const ref = clean(fd.get("ref")).toLowerCase();
    let referredBy: string | null = null;
    if (/^[a-z0-9][a-z0-9-]{2,59}$/.test(ref)) {
      const { data: r } = await db.from("installers").select("slug").eq("slug", ref).maybeSingle();
      referredBy = (r?.slug as string | undefined) ?? null;
    }

    const { data: row, error } = await db
      .from("installers")
      .insert({ ...profileColumns(parsed.data), owner_id: me.user.id, slug, status: "pending", ...(referredBy ? { referred_by: referredBy } : {}) })
      .select("id")
      .single();
    if (error || !row) {
      console.error("installers insert:", error?.message);
      return { ok: false, code: "server" };
    }

    try {
      for (const { kind, file } of docs) {
        const path = `${row.id}/${kind}-${Date.now()}${EXT[file.type] ?? ""}`;
        await upload(DOCS_BUCKET, path, file);
        await db.from("installer_documents").insert({ installer_id: row.id, kind, storage_path: path });
      }
    } catch (e) {
      console.error("installer docs upload:", e);
      await db.from("installers").delete().eq("id", row.id);
      return { ok: false, code: "upload" };
    }

    staffEvent({ type: "installer.applied", installerId: row.id });
    revalidatePath("/partner");
    revalidatePath("/dashboard/installers");
    return { ok: true, slug };
  } catch (e) {
    console.error("registerInstallerAction:", e);
    return { ok: false, code: "server" };
  }
}

/** Edit storefront details, logo, cover and add portfolio photos. */
export async function updateStorefrontAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  try {
    const db = marketDb();
    const me = await getMyInstaller();
    if (!db || !me?.installer) return { ok: false, code: "login" };
    const inst = me.installer;

    const parsed = parseProfile(fd);
    if (!parsed.success) return { ok: false, code: parsed.error.issues[0]?.message ?? "invalid" };

    const update: Record<string, unknown> = {
      ...profileColumns(parsed.data),
      accepting_leads: fd.get("acceptingLeads") === "on",
    };
    // Changing legal identity after verification sends the shop back for review.
    if (
      inst.status === "verified" &&
      (parsed.data.taxId !== inst.tax_id || parsed.data.engineerLicenseNo !== inst.engineer_license_no)
    ) {
      update.status = "pending";
      update.status_note = "Licence or tax ID changed: re-verification needed";
    }

    for (const key of ["logo", "cover"] as const) {
      const f = fileOf(fd, key);
      if (!f) continue;
      const bad = checkFile(f, IMAGE_TYPES);
      if (bad) return { ok: false, code: bad };
      update[`${key}_path`] = await upload(PUBLIC_BUCKET, `${inst.id}/${key}-${Date.now()}${EXT[f.type]}`, f);
    }

    const photos = fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (photos.length > 12) return { ok: false, code: "tooManyPhotos" };
    for (const f of photos) {
      const bad = checkFile(f, IMAGE_TYPES);
      if (bad) return { ok: false, code: bad };
    }
    for (const f of photos) {
      const path = await upload(PUBLIC_BUCKET, `${inst.id}/work-${Date.now()}-${randomBytes(3).toString("hex")}${EXT[f.type]}`, f);
      await db.from("installer_photos").insert({ installer_id: inst.id, storage_path: path });
    }

    // A registration is confirmed for one number and one legal entity. Change either and the badge
    // comes off until a person looks it up on the utility's list again.
    const u = update as Record<string, unknown>;
    const identityChanged = (u.tax_id ?? null) !== (inst.tax_id ?? null) || (u.legal_name ?? null) !== (inst.legal_name ?? null);
    let pea = inst.pea_verified_at ?? null;
    let mea = inst.mea_verified_at ?? null;
    if (identityChanged || (u.pea_vendor_code ?? null) !== (inst.pea_vendor_code ?? null)) pea = null;
    if (identityChanged || (u.mea_vendor_code ?? null) !== (inst.mea_vendor_code ?? null)) mea = null;
    if (pea !== (inst.pea_verified_at ?? null) || mea !== (inst.mea_verified_at ?? null)) {
      u.pea_verified_at = pea;
      u.mea_verified_at = mea;
      u.utility_verified_at = pea ?? mea;
    }
    const { error } = await db.from("installers").update(update).eq("id", inst.id);
    if (error) {
      console.error("installers update:", error.message);
      return { ok: false, code: "server" };
    }
    revalidatePath(`/installers/${inst.slug}`);
    revalidatePath("/partner");
    return { ok: true, slug: inst.slug };
  } catch (e) {
    console.error("updateStorefrontAction:", e);
    return { ok: false, code: "server" };
  }
}

export async function deletePhotoAction(fd: FormData): Promise<void> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return;
  const id = clean(fd.get("photoId"));
  const { data } = await db
    .from("installer_photos")
    .select("storage_path")
    .eq("id", id)
    .eq("installer_id", me.installer.id)
    .maybeSingle();
  if (!data) return;
  await db.storage.from(PUBLIC_BUCKET).remove([data.storage_path]);
  await db.from("installer_photos").delete().eq("id", id);
  revalidatePath("/partner/profile");
  revalidatePath(`/installers/${me.installer.slug}`);
}

async function myOffer(offerId: string) {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return null;
  const { data } = await db
    .from("lead_offers")
    .select("*")
    .eq("id", offerId)
    .eq("installer_id", me.installer.id)
    .maybeSingle();
  if (!data) return null;
  return { db, installer: me.installer, offer: data as LeadOfferRow };
}

/** Accepting a lead reveals the customer's contact and books the lead fee. */
export async function acceptOfferAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await myOffer(clean(fd.get("offerId")));
  if (!ctx) return { ok: false, code: "notFound" };
  const { db, installer, offer } = ctx;
  if (installer.status !== "verified") return { ok: false, code: "notVerified" };
  if (offer.status !== "offered") return { ok: false, code: "notOpen" };
  if (offer.expires_at && new Date(offer.expires_at) < new Date()) {
    await db.from("lead_offers").update({ status: "expired" }).eq("id", offer.id);
    return { ok: false, code: "expired" };
  }
  if ((await outstandingBalance(db, installer.id)) > MARKET.creditLimitThb) return { ok: false, code: "creditLimit" };
  // A job is full once enough installers took it (invited offers or job-board pickups).
  const { count: takers } = await db
    .from("lead_offers")
    .select("id", { count: "exact", head: true })
    .eq("lead_id", offer.lead_id)
    .not("status", "in", "(offered,declined,expired)");
  if ((takers ?? 0) >= MARKET.maxInstallersPerLead) return { ok: false, code: "full" };

  // Prepaid: the fee comes out of the wallet first; no balance, no lead.
  // Free launch: offers made before the switch are free too.
  const fee = MARKET.freeLaunch ? 0 : Number(offer.fee_thb);
  const paid = fee > 0 && (await walletCharge(db, installer.id, "lead_fee", fee, offer.id, "accept lead"));
  if (fee > 0 && !paid && MARKET.wallet.prepaidOnly) return { ok: false, code: "topUp" };
  const now = new Date().toISOString();
  const { data: updated, error } = await db
    .from("lead_offers")
    .update({
      status: "accepted",
      accepted_at: now,
      fee_status: fee > 0 ? (paid ? "paid" : "due") : "none",
      ...(fee === 0 ? { fee_thb: 0 } : {}),
      ...(paid ? { fee_paid_at: now, payment_ref: "wallet" } : {}),
    })
    .eq("id", offer.id)
    .eq("status", "offered") // no double-accept
    .select("id");
  if (error || !updated?.length) {
    if (paid) await walletRefund(db, installer.id, fee, offer.id, "accept failed");
    return { ok: false, code: error ? "server" : "notOpen" };
  }
  revalidatePath("/partner");
  // Server-side redirect: the accept button disappears from the list once the page revalidates.
  redirect({ href: `/partner/leads/${offer.id}`, locale: await getLocale() });
  return { ok: true };
}

/**
 * Job board: the installer picks up an open customer job themselves.
 * Same terms as accepting an offer (fee booked, contact revealed), if the job still has room.
 */
export async function claimJobAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return { ok: false, code: "login" };
  const inst = me.installer;
  if (inst.status !== "verified") return { ok: false, code: "notVerified" };
  if ((await outstandingBalance(db, inst.id)) > MARKET.creditLimitThb) return { ok: false, code: "creditLimit" };

  const leadId = clean(fd.get("leadId"));
  const { data: lead } = await db
    .from("market_leads")
    .select("id, status, on_job_board, size_kw, ai_grade, lead_offers(installer_id, status)")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead || lead.status !== "open" || !lead.on_job_board) return { ok: false, code: "notOpen" };
  const offers = (lead.lead_offers ?? []) as { installer_id: string; status: string }[];
  if (offers.some((o) => o.installer_id === inst.id)) return { ok: false, code: "notOpen" };
  if (offers.filter((o) => !["offered", "declined", "expired"].includes(o.status)).length >= MARKET.maxInstallersPerLead) {
    return { ok: false, code: "full" };
  }

  const fee = leadFeeFor(lead.size_kw, inst.lead_fee_thb, lead.ai_grade as string | null);
  if (fee > 0 && MARKET.wallet.prepaidOnly && (await walletBalance(db, inst.id)) < fee) return { ok: false, code: "topUp" };
  const { data: offer, error } = await db
    .from("lead_offers")
    .insert({
      lead_id: leadId,
      installer_id: inst.id,
      status: "accepted",
      accepted_at: new Date().toISOString(),
      fee_thb: fee,
      fee_status: fee > 0 ? "due" : "none",
    })
    .select("id")
    .single();
  if (error || !offer) return { ok: false, code: error?.code === "23505" ? "notOpen" : "server" };
  if (fee > 0) {
    if (await walletCharge(db, inst.id, "lead_fee", fee, offer.id, "job board")) {
      await db.from("lead_offers").update({ fee_status: "paid", fee_paid_at: new Date().toISOString(), payment_ref: "wallet" }).eq("id", offer.id);
    } else if (MARKET.wallet.prepaidOnly) {
      // Balance changed between the check and the charge: undo the pickup.
      await db.from("lead_offers").delete().eq("id", offer.id);
      return { ok: false, code: "topUp" };
    }
  }
  revalidatePath("/partner");
  redirect({ href: `/partner/leads/${offer.id}`, locale: await getLocale() });
  return { ok: true };
}

/** Declining is free; the platform then offers the lead to the next installer. */
export async function declineOfferAction(fd: FormData): Promise<void> {
  const ctx = await myOffer(clean(fd.get("offerId")));
  if (!ctx || ctx.offer.status !== "offered") return;
  await ctx.db.from("lead_offers").update({ status: "declined" }).eq("id", ctx.offer.id);
  await routeLead(ctx.db, ctx.offer.lead_id).catch((e) => console.error("re-route:", e));
  staffEvent({ type: "offers.created", leadId: ctx.offer.lead_id });
  revalidatePath("/partner");
}

/** Move an accepted lead through the installer's pipeline. Installed jobs get a review link. */
export async function updateOfferStatusAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await myOffer(clean(fd.get("offerId")));
  if (!ctx) return { ok: false, code: "notFound" };
  const { db, offer } = ctx;
  const status = clean(fd.get("status"));
  if (!(OFFER_PIPELINE as readonly string[]).includes(status)) return { ok: false, code: "invalid" };
  if (["offered", "declined", "expired"].includes(offer.status)) return { ok: false, code: "notAccepted" };

  const dealRaw = clean(fd.get("dealValue")).replace(/,/g, "");
  const deal = dealRaw ? Number(dealRaw) : null;
  if (deal != null && (!Number.isFinite(deal) || deal < 0)) return { ok: false, code: "invalid" };

  const update: Record<string, unknown> = { status };
  if (deal != null) update.deal_value_thb = deal;
  // Success commission: booked on the deal value once the job is won; cleared if it is lost.
  const value = deal ?? offer.deal_value_thb;
  if (status === "won" || status === "installed") {
    if (!value || value <= 0) return { ok: false, code: "dealValue" };
    if (offer.commission_status === "none" || offer.commission_status === "due") {
      const c = commissionFor(value);
      update.commission_thb = c;
      update.commission_status = c > 0 ? "due" : "none";
    }
  } else if (offer.commission_status === "due") {
    update.commission_thb = 0;
    update.commission_status = "none";
  }
  if ((status === "installed" || status === "won") && !offer.review_token) {
    update.review_token = randomBytes(18).toString("base64url");
  }
  const { error } = await db.from("lead_offers").update(update).eq("id", offer.id);
  if (error) return { ok: false, code: "server" };
  // Commission due: take it from the wallet now if the balance covers it.
  if (update.commission_status === "due" && value) await bookCommission(db, offer.id, Number(value));
  revalidatePath(`/partner/leads/${offer.id}`);
  revalidatePath("/partner");
  return { ok: true };
}

/** Installer says the lead was fake / unreachable: fee goes on hold until an admin decides. */
export async function disputeFeeAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const ctx = await myOffer(clean(fd.get("offerId")));
  if (!ctx) return { ok: false, code: "notFound" };
  const reason = clean(fd.get("reason")).slice(0, 500);
  if (reason.length < 5) return { ok: false, code: "reason" };
  if (ctx.offer.fee_status !== "due") return { ok: false, code: "notDue" };
  await ctx.db.from("lead_offers").update({ fee_status: "disputed", dispute_reason: reason }).eq("id", ctx.offer.id);
  revalidatePath(`/partner/leads/${ctx.offer.id}`);
  revalidatePath("/partner/billing");
  return { ok: true };
}

/** Installer reports a transfer; an admin confirms it and marks the fees paid. */
export async function reportPaymentAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return { ok: false, code: "login" };
  const ref = clean(fd.get("paymentRef")).slice(0, 120);
  if (ref.length < 3) return { ok: false, code: "reason" };
  const ids = fd.getAll("offerIds").map(String);
  if (ids.length === 0) return { ok: false, code: "noneSelected" };
  await db
    .from("lead_offers")
    .update({ payment_ref: ref })
    .eq("installer_id", me.installer.id)
    .or("fee_status.eq.due,commission_status.eq.due")
    .in("id", ids);
  revalidatePath("/partner/billing");
  return { ok: true };
}

export async function replyToReviewAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return { ok: false, code: "login" };
  const reply = clean(fd.get("reply")).slice(0, 1000);
  if (!reply) return { ok: false, code: "reason" };
  await db
    .from("installer_reviews")
    .update({ installer_reply: reply, replied_at: new Date().toISOString() })
    .eq("id", clean(fd.get("reviewId")))
    .eq("installer_id", me.installer.id);
  revalidatePath(`/installers/${me.installer.slug}`);
  revalidatePath("/partner/reviews");
  return { ok: true };
}

const requestSchema = z.object({
  installerId: z.string().uuid(),
  fullName: z.string().min(2, "fullName").max(120),
  phone: z.string().regex(phoneRe, "phone"),
  lineId: z.string().max(60).nullable(),
  province: z.string().refine(isProvince, "province"),
  sizeKw: z.coerce.number().min(1).max(1000).nullable(),
  message: z.string().max(1000).nullable(),
});

/** Customer asks one installer's storefront for a quote. Goes to that installer first. */
export async function requestQuoteAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  try {
    if (clean(fd.get("website"))) return { ok: true }; // honeypot: bots fill hidden fields
    if (fd.get("consent") !== "on") return { ok: false, code: "consent" };
    const db = marketDb();
    if (!db) return { ok: false, code: "notConfigured" };
    const parsed = requestSchema.safeParse({
      installerId: clean(fd.get("installerId")),
      fullName: clean(fd.get("fullName")),
      phone: phoneOf(fd.get("phone")),
      lineId: optional(fd.get("lineId")),
      province: clean(fd.get("province")),
      sizeKw: clean(fd.get("sizeKw")) || null,
      message: optional(fd.get("message")),
    });
    if (!parsed.success) return { ok: false, code: parsed.error.issues[0]?.message ?? "invalid" };
    const p = parsed.data;

    const { data: inst } = await db
      .from("installers")
      .select("id, status")
      .eq("id", p.installerId)
      .maybeSingle();
    if (!inst || inst.status !== "verified") return { ok: false, code: "notFound" };

    // Same phone to the same shop within a day counts once.
    const since = new Date(Date.now() - 864e5).toISOString();
    const { data: dupe } = await db
      .from("market_leads")
      .select("id")
      .eq("phone", p.phone)
      .eq("requested_installer_id", p.installerId)
      .gte("created_at", since)
      .limit(1);
    if (dupe && dupe.length > 0) return { ok: true };

    const { data: lead, error } = await db
      .from("market_leads")
      .insert({
        source: "storefront",
        requested_installer_id: p.installerId,
        full_name: p.fullName,
        phone: p.phone,
        line_id: p.lineId,
        province: p.province,
        size_kw: p.sizeKw,
        message: p.message,
      })
      .select("id")
      .single();
    if (error || !lead) return { ok: false, code: "server" };
    await routeLead(db, lead.id, p.installerId);
    staffEvent({ type: "lead.created", leadId: lead.id });
    return { ok: true };
  } catch (e) {
    console.error("requestQuoteAction:", e);
    return { ok: false, code: "server" };
  }
}

const reviewSchema = z.object({
  token: z.string().min(10).max(64),
  rating: z.coerce.number().int().min(1, "rating").max(5),
  quality: z.coerce.number().int().min(1).max(5).nullable(),
  service: z.coerce.number().int().min(1).max(5).nullable(),
  timeliness: z.coerce.number().int().min(1).max(5).nullable(),
  reviewerName: z.string().min(2, "fullName").max(80),
  body: z.string().max(2000).nullable(),
});

/** Verified review: only possible through the private link the installer/admin sends after the job. */
export async function submitReviewAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const db = marketDb();
  if (!db) return { ok: false, code: "notConfigured" };
  const sub = (k: string) => clean(fd.get(k)) || null;
  const parsed = reviewSchema.safeParse({
    token: clean(fd.get("token")),
    rating: clean(fd.get("rating")) || 0,
    quality: sub("quality"),
    service: sub("service"),
    timeliness: sub("timeliness"),
    reviewerName: clean(fd.get("reviewerName")),
    body: optional(fd.get("body")),
  });
  if (!parsed.success) return { ok: false, code: parsed.error.issues[0]?.message ?? "invalid" };
  const p = parsed.data;

  const { data: offer } = await db
    .from("lead_offers")
    .select("id, installer_id, installers(slug)")
    .eq("review_token", p.token)
    .maybeSingle();
  if (!offer) return { ok: false, code: "notFound" };

  const { data: review, error } = await db
    .from("installer_reviews")
    .insert({
      installer_id: offer.installer_id,
      offer_id: offer.id,
      rating: p.rating,
      rating_quality: p.quality,
      rating_service: p.service,
      rating_timeliness: p.timeliness,
      reviewer_name: p.reviewerName,
      body: p.body,
    })
    .select("id")
    .single();
  if (error || !review) return { ok: false, code: error?.code === "23505" ? "already" : "server" };
  staffEvent({ type: "review.posted", reviewId: review.id as string });
  const slug = (offer.installers as unknown as { slug: string } | null)?.slug;
  if (slug) revalidatePath(`/installers/${slug}`);
  revalidatePath("/installers");
  return { ok: true, slug };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Who is acting on a public job post: the customer who owns it (their private quote id is the
 * key) or a signed-in verified installer.
 */
async function jobActor(leadId: string, key: string) {
  const db = marketDb();
  if (!db || !UUID.test(leadId)) return null;
  const { data: lead } = await db
    .from("market_leads")
    .select("id, full_name, subsidy_quote_id, status, on_job_board")
    .eq("id", leadId)
    .maybeSingle();
  if (!lead) return null;
  if (key && UUID.test(key) && lead.subsidy_quote_id === key) return { db, lead, owner: true as const, installer: null };
  const me = await getMyInstaller();
  if (me?.installer?.status === "verified") return { db, lead, owner: false as const, installer: me.installer };
  return null;
}

/** Public question/answer on a job post. Contact details are masked. */
export async function postJobCommentAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const leadId = clean(fd.get("leadId"));
  const actor = await jobActor(leadId, clean(fd.get("key")));
  if (!actor) return { ok: false, code: "commentAuth" };
  if (actor.lead.status !== "open" || !actor.lead.on_job_board) return { ok: false, code: "notOpen" };
  const body = scrubContacts(clean(fd.get("body"))).slice(0, 1000);
  if (body.length < 2) return { ok: false, code: "reason" };

  // Light flood guard: 10 comments per author per job per day.
  const since = new Date(Date.now() - 864e5).toISOString();
  let countQ = actor.db
    .from("job_comments")
    .select("id", { count: "exact", head: true })
    .eq("lead_id", leadId)
    .gte("created_at", since);
  countQ = actor.owner ? countQ.is("installer_id", null) : countQ.eq("installer_id", actor.installer.id);
  const { count } = await countQ;
  if ((count ?? 0) >= 10) return { ok: false, code: "tooMany" };

  const { data: comment, error } = await actor.db
    .from("job_comments")
    .insert({
      lead_id: leadId,
      installer_id: actor.owner ? null : actor.installer.id,
      author_name: actor.owner ? (actor.lead.full_name.trim().split(/\s+/)[0] ?? "").slice(0, 40) : actor.installer.business_name,
      body,
    })
    .select("id")
    .single();
  if (error || !comment) return { ok: false, code: "server" };
  staffEvent({ type: "comment.posted", commentId: comment.id as string });
  revalidatePath(`/market/${leadId}`);
  return { ok: true };
}

/** The customer picks one of the installers that took their job. */
export async function chooseInstallerAction(_prev: ActionState | null, fd: FormData): Promise<ActionState> {
  const leadId = clean(fd.get("leadId"));
  const actor = await jobActor(leadId, clean(fd.get("key")));
  if (!actor?.owner) return { ok: false, code: "commentAuth" };
  const { data: offer } = await actor.db
    .from("lead_offers")
    .select("id, status")
    .eq("id", clean(fd.get("offerId")))
    .eq("lead_id", leadId)
    .maybeSingle();
  if (!offer || ["offered", "declined", "expired", "lost"].includes(offer.status)) return { ok: false, code: "notFound" };
  await actor.db.from("lead_offers").update({ customer_chosen_at: null }).eq("lead_id", leadId);
  await actor.db.from("lead_offers").update({ customer_chosen_at: new Date().toISOString() }).eq("id", offer.id);
  // The job is taken: no more installers can pick it up.
  await actor.db.from("market_leads").update({ on_job_board: false }).eq("id", leadId);
  revalidatePath(`/market/${leadId}`);
  revalidatePath("/market");
  return { ok: true };
}
