"use server";

import { revalidatePath } from "next/cache";
import { computeQuote, QuoteError } from "@/lib/subsidy/calc";
import type { SystemSizeKw } from "@/lib/subsidy/catalog";
import {
  ALLOWED_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  UPLOAD_KINDS,
  normalisePhone,
  subsidyQuoteSchema,
} from "@/lib/subsidy/schema";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { createLeadFromSubsidyQuote } from "@/lib/marketplace/server";
import { newQuoteNo, quotesBucket, saveQuoteR2 } from "@/lib/subsidy/r2-store";

export type SubsidyQuoteState =
  | { ok: true; quoteId: string; quoteNo: string }
  | { ok: false; code: string };

const EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

/**
 * Saves a subsidy quote. Prices are always recomputed here from the catalog;
 * nothing price-related is taken from the browser.
 * Returns an error `code` that the client maps to a translated message.
 */
export async function createSubsidyQuoteAction(
  _prev: SubsidyQuoteState | null,
  formData: FormData,
): Promise<SubsidyQuoteState> {
  try {
    return await createInner(formData);
  } catch (err) {
    console.error("createSubsidyQuoteAction failed:", err);
    return { ok: false, code: "server" };
  }
}

async function createInner(formData: FormData): Promise<SubsidyQuoteState> {
  const sourceRef = String(formData.get("ref") ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || null;
  const parsed = subsidyQuoteSchema.safeParse({
    phone: normalisePhone(String(formData.get("phone") ?? "")),
    fullName: formData.get("fullName"),
    contactEmail: String(formData.get("contactEmail") ?? "").trim(),
    lineId: String(formData.get("lineId") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    utility: formData.get("utility"),
    mapLink: String(formData.get("mapLink") ?? "").trim(),
    site: formData.get("site") || undefined,
    sizeKw: formData.get("sizeKw"),
    inverterId: formData.get("inverterId"),
    batteryId: formData.get("batteryId") || undefined,
    extraPanels: formData.get("extraPanels") ?? 0,
    applySubsidy: formData.get("applySubsidy") === "true",
    rightStatus: formData.get("rightStatus") || undefined,
    registrationHelp: formData.get("registrationHelp") === "true",
    consent: formData.get("consent") === "true",
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? "invalid";
    return { ok: false, code: first };
  }
  const data = parsed.data;

  const files: { kind: (typeof UPLOAD_KINDS)[number]; file: File }[] = [];
  for (const kind of UPLOAD_KINDS) {
    const f = formData.get(`file_${kind}`);
    // Photos are optional: the customer can send them later on LINE or at the survey.
    if (!(f instanceof File) || f.size === 0) continue;
    if (f.size > MAX_UPLOAD_BYTES) return { ok: false, code: "fileTooLarge" };
    if (!ALLOWED_UPLOAD_TYPES.includes(f.type)) return { ok: false, code: "fileType" };
    files.push({ kind, file: f });
  }

  let quote;
  try {
    quote = computeQuote({
      sizeKw: data.sizeKw as SystemSizeKw,
      inverterId: data.inverterId,
      batteryId: data.batteryId,
      extraPanels: data.extraPanels,
      applySubsidy: data.applySubsidy && data.rightStatus !== "none",
    });
  } catch (e) {
    if (e instanceof QuoteError) return { ok: false, code: "package" };
    throw e;
  }

  const breakdown = {
    ...quote,
    site: data.site,
    rightStatus: data.rightStatus,
    lineId: data.lineId || null,
    // Sales follow-up: call and walk the customer through People Solar registration.
    registrationHelp: data.rightStatus === "not_yet" && data.registrationHelp,
  };

  const sr = getServiceRoleClient();
  if (!sr.ok) {
    // No Supabase yet: keep the quote on Cloudflare R2 so the customer always gets it.
    const bucket = await quotesBucket();
    if (!bucket) {
      console.error("[subsidy] Neither Supabase nor the QUOTES_BUCKET R2 binding is configured");
      return { ok: false, code: "notConfigured" };
    }
    const id = crypto.randomUUID();
    const quoteNo = newQuoteNo();
    await saveQuoteR2(
      bucket,
      {
        id,
        quoteNo,
        createdAt: new Date().toISOString(),
        fullName: data.fullName,
        phone: data.phone,
        contactEmail: data.contactEmail,
        address: data.address,
        utility: data.utility,
        mapLink: data.mapLink,
        breakdown,
      },
      files.map(({ kind, file }) => ({ kind, file, ext: EXT[file.type] ?? ".jpg" })),
    );
    return { ok: true, quoteId: id, quoteNo };
  }
  const supabase = sr.client;

  const { data: row, error } = await supabase
    .from("subsidy_quotes")
    .insert({
      // Channel that sent the customer (?ref= on the quote page). Needs migration 009; omitted when absent.
      ...(sourceRef ? { ref: sourceRef } : {}),
      full_name: data.fullName,
      phone: data.phone,
      contact_email: data.contactEmail,
      address: data.address,
      utility: data.utility,
      map_link: data.mapLink,
      size_kw: quote.sizeKw,
      inverter_id: quote.inverterId,
      battery_id: quote.batteryId,
      extra_panels: quote.extraPanels,
      apply_subsidy: data.applySubsidy,
      total_incl_vat: quote.totalInclVat,
      pre_vat: quote.preVat,
      vat: quote.vat,
      subsidy: quote.subsidy,
      customer_pays: quote.customerPays,
      // Site + satellite roof analysis travel with the quote for the survey team.
      breakdown,
    })
    .select("id, quote_no")
    .single();

  if (error || !row) {
    console.error("subsidy_quotes insert:", error?.message);
    return { ok: false, code: "server" };
  }

  for (const { kind, file } of files) {
    const path = `${row.id}/${kind}-${Date.now()}${EXT[file.type] ?? ".jpg"}`;
    const { error: upErr } = await supabase.storage
      .from("subsidy-docs")
      .upload(path, new Uint8Array(await file.arrayBuffer()), {
        contentType: file.type,
        upsert: false,
      });
    if (upErr) {
      console.error("subsidy upload:", upErr.message);
      await supabase.from("subsidy_quotes").delete().eq("id", row.id);
      return { ok: false, code: "upload" };
    }
    await supabase.from("subsidy_quote_files").insert({
      quote_id: row.id,
      kind,
      storage_path: path,
    });
  }

  const quoteLabel = `JD-${String(row.quote_no).padStart(5, "0")}`;

  // Marketplace: post the job to the nearest verified installers right away.
  // Never blocks the customer's quote (e.g. before migration 003 is applied).
  try {
    await createLeadFromSubsidyQuote(supabase, {
      id: row.id,
      quote_no: Number(row.quote_no),
      full_name: data.fullName,
      phone: data.phone,
      contact_email: data.contactEmail,
      line_id: data.lineId || null,
      address: data.address,
      size_kw: quote.sizeKw,
      total_incl_vat: quote.totalInclVat,
      customer_pays: quote.customerPays,
      lat: data.site?.lat ?? null,
      lng: data.site?.lng ?? null,
      extra: {
        quoteLabel,
        inverterId: quote.inverterId,
        batteryId: quote.batteryId,
        roofType: data.site?.roofType ?? null,
        roofAreaM2: data.site?.roofAreaM2 ?? null,
        rightStatus: data.rightStatus,
      },
    });
  } catch (e) {
    console.error("marketplace auto-post:", e);
  }

  revalidatePath("/subsidy");
  revalidatePath("/dashboard/subsidy");
  return { ok: true, quoteId: row.id, quoteNo: quoteLabel };
}
