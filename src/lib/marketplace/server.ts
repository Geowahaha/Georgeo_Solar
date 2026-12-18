import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";
import { MARKET, detectProvince, leadFeeFor } from "./config";
import type { InstallerRow, MarketLeadRow } from "./types";

export const DOCS_BUCKET = "installer-docs";
export const PUBLIC_BUCKET = "installer-public";

/** Service-role client, or null when Supabase is not configured (marketplace then shows "coming soon"). */
export function marketDb(): SupabaseClient | null {
  const r = getServiceRoleClient();
  return r.ok ? r.client : null;
}

export function marketEnabled(): boolean {
  return marketDb() !== null && Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function publicImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base) return null;
  return `${base}/storage/v1/object/public/${PUBLIC_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

export type SessionUser = { id: string; email: string | null; isAdmin: boolean };

export async function getSessionUser(): Promise<SessionUser | null> {
  if (!marketEnabled()) return null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return { id: user.id, email: user.email ?? null, isAdmin: profile?.role === "admin" };
  } catch {
    return null;
  }
}

export async function getMyInstaller(): Promise<{ user: SessionUser; installer: InstallerRow | null } | null> {
  const user = await getSessionUser();
  const db = marketDb();
  if (!user || !db) return null;
  const { data } = await db.from("installers").select("*").eq("owner_id", user.id).maybeSingle();
  return { user, installer: (data as InstallerRow | null) ?? null };
}

/** Sum of fees the installer has accepted but not paid (due or disputed). */
export async function outstandingBalance(db: SupabaseClient, installerId: string): Promise<number> {
  const { data } = await db
    .from("lead_offers")
    .select("fee_thb")
    .eq("installer_id", installerId)
    .eq("fee_status", "due");
  return (data ?? []).reduce((s, r) => s + Number(r.fee_thb), 0);
}

/** Lazily expire offers that were not answered in time. */
export async function expireStaleOffers(db: SupabaseClient, installerId?: string) {
  let q = db
    .from("lead_offers")
    .update({ status: "expired" })
    .eq("status", "offered")
    .lt("expires_at", new Date().toISOString());
  if (installerId) q = q.eq("installer_id", installerId);
  await q;
}

/**
 * Offer a lead to the best matching verified installers that have not seen it yet,
 * up to MARKET.maxInstallersPerLead active offers. Match = installer serves the lead's
 * province; ranked by rating, then reviews, then fewest recent offers (spread leads fairly).
 * Returns how many new offers were created.
 */
export async function routeLead(db: SupabaseClient, leadId: string, onlyInstallerId?: string): Promise<number> {
  const { data: lead } = await db.from("market_leads").select("*").eq("id", leadId).maybeSingle();
  if (!lead) return 0;
  const l = lead as MarketLeadRow;

  const { data: existing } = await db.from("lead_offers").select("installer_id, status").eq("lead_id", leadId);
  const seen = new Set((existing ?? []).map((o) => o.installer_id as string));
  const active = (existing ?? []).filter((o) => !["declined", "expired"].includes(o.status as string)).length;
  const slots = onlyInstallerId ? 1 : MARKET.maxInstallersPerLead - active;
  if (slots <= 0) return 0;

  let q = db
    .from("installers")
    .select("id, lead_fee_thb, rating_avg, review_count, province, service_provinces")
    .eq("status", "verified")
    .eq("accepting_leads", true);
  if (onlyInstallerId) q = q.eq("id", onlyInstallerId);
  const { data: candidates } = await q;

  const province = l.province;
  const pool = (candidates ?? []).filter((c) => {
    if (seen.has(c.id)) return false;
    if (onlyInstallerId) return true;
    if (!province) return false;
    return c.province === province || (c.service_provinces as string[]).includes(province);
  });
  if (pool.length === 0) return 0;

  // Fairness: fewer offers in the last 7 days ranks higher among equally rated installers.
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: recent } = await db
    .from("lead_offers")
    .select("installer_id")
    .in("installer_id", pool.map((c) => c.id))
    .gte("offered_at", since);
  const load = new Map<string, number>();
  for (const r of recent ?? []) load.set(r.installer_id, (load.get(r.installer_id) ?? 0) + 1);

  // Installers over the credit limit are skipped until they pay.
  const eligible: typeof pool = [];
  for (const c of pool) {
    if ((await outstandingBalance(db, c.id)) <= MARKET.creditLimitThb) eligible.push(c);
  }

  eligible.sort(
    (a, b) =>
      Number(b.rating_avg) - Number(a.rating_avg) ||
      b.review_count - a.review_count ||
      (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0),
  );

  const expires = new Date(Date.now() + MARKET.offerHours * 3600e3).toISOString();
  const rows = eligible.slice(0, slots).map((c) => ({
    lead_id: leadId,
    installer_id: c.id,
    fee_thb: leadFeeFor(l.size_kw, c.lead_fee_thb),
    expires_at: expires,
  }));
  if (rows.length === 0) return 0;
  const { error } = await db.from("lead_offers").insert(rows);
  if (error) throw error;
  return rows.length;
}

/**
 * Turn a saved subsidy quote (from the /subsidy builder) into a marketplace lead and route it.
 * Safe to call more than once for the same quote. Call this right after a quote is saved,
 * or let an admin do it from /dashboard/marketplace.
 */
export async function createLeadFromSubsidyQuote(
  db: SupabaseClient,
  quote: {
    id: string;
    full_name: string;
    phone: string;
    contact_email?: string | null;
    line_id?: string | null;
    address?: string | null;
    size_kw?: number | null;
    customer_pays?: number | null;
    total_incl_vat?: number | null;
    lat?: number | null;
    lng?: number | null;
    quote_no?: number | null;
  },
): Promise<{ leadId: string; offers: number }> {
  const { data: found } = await db.from("market_leads").select("id").eq("subsidy_quote_id", quote.id).maybeSingle();
  let leadId = found?.id as string | undefined;
  if (!leadId) {
    const { data, error } = await db
      .from("market_leads")
      .insert({
        source: "subsidy",
        subsidy_quote_id: quote.id,
        full_name: quote.full_name,
        phone: quote.phone,
        email: quote.contact_email || null,
        line_id: quote.line_id || null,
        address: quote.address || null,
        province: detectProvince(quote.address),
        lat: quote.lat ?? null,
        lng: quote.lng ?? null,
        size_kw: quote.size_kw ?? null,
        budget_thb: quote.total_incl_vat ?? null,
        details: { quoteNo: quote.quote_no ?? null, customerPays: quote.customer_pays ?? null },
      })
      .select("id")
      .single();
    if (error) throw error;
    leadId = data.id as string;
  }
  const offers = await routeLead(db, leadId);
  return { leadId, offers };
}
