import type { SupabaseClient } from "@supabase/supabase-js";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { createClient } from "@/lib/supabase/server";
import { MARKET, detectProvince, leadFeeFor, offerHoursFor } from "./config";
import { type LatLng, haversineKm, nearestProvince, pointOf } from "./geo";
import type { InstallerRow, MarketLeadRow } from "./types";
import { activePlan } from "@/lib/saas/plans";
import { staffEvent } from "@/lib/staff/run";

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

/** What the installer owes and has not paid: lead fees plus success commissions. */
export async function outstandingBalance(db: SupabaseClient, installerId: string): Promise<number> {
  const { data } = await db
    .from("lead_offers")
    .select("fee_thb, fee_status, commission_thb, commission_status")
    .eq("installer_id", installerId)
    .or("fee_status.eq.due,commission_status.eq.due");
  return (data ?? []).reduce(
    (s, r) =>
      s + (r.fee_status === "due" ? Number(r.fee_thb) : 0) + (r.commission_status === "due" ? Number(r.commission_thb) : 0),
    0,
  );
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

type Candidate = Pick<
  InstallerRow,
  | "id"
  | "slug"
  | "business_name"
  | "province"
  | "service_provinces"
  | "base_lat"
  | "base_lng"
  | "service_radius_km"
  | "rating_avg"
  | "review_count"
  | "lead_fee_thb"
  | "logo_path"
  | "plan"
  | "plan_until"
>;
export type NearbyInstaller = Candidate & { distanceKm: number | null; covers: boolean };

const BASE_CANDIDATE_COLS =
  "id, slug, business_name, province, service_provinces, base_lat, base_lng, service_radius_km, rating_avg, review_count, lead_fee_thb, logo_path";
/** plan / plan_until come from migration 011 (JDSOLAR Pro). */
const CANDIDATE_COLS = `${BASE_CANDIDATE_COLS}, plan, plan_until`;

/** Does this installer cover a job at `point` in `province`? (serves the province, or the job is within their radius) */
function covers(c: Candidate, province: string | null, distanceKm: number | null) {
  if (province && (c.province === province || c.service_provinces.includes(province))) return true;
  return distanceKm != null && distanceKm <= c.service_radius_km;
}

/**
 * Verified installers sorted nearest first (distance from the installer's base pin or
 * province centre to the job pin or province centre). Ties broken by rating.
 */
/** Rank already-loaded installers for a job location (pure; used for lists of many leads). */
export function rankInstallers(
  candidates: Candidate[],
  where: { point: LatLng | null; province: string | null },
  opts: { limit?: number; onlyCovering?: boolean } = {},
): NearbyInstaller[] {
  const list = candidates.map((c) => {
    const ip = pointOf(c.base_lat, c.base_lng, c.province);
    const distanceKm = where.point && ip ? haversineKm(where.point, ip) : null;
    return { ...c, distanceKm, covers: covers(c, where.province, distanceKm) };
  });
  const filtered = opts.onlyCovering ? list.filter((c) => c.covers) : list;
  filtered.sort((a, b) => {
    // 15 km bands: inside a band, the better-rated installer comes first.
    const da = a.distanceKm == null ? 1e9 : Math.floor(a.distanceKm / 15);
    const db_ = b.distanceKm == null ? 1e9 : Math.floor(b.distanceKm / 15);
    // JDSOLAR Pro Business installers go first inside a band, then rating.
    const pa = activePlan(a).priorityLeads ? 0 : 1;
    const pb = activePlan(b).priorityLeads ? 0 : 1;
    return da - db_ || pa - pb || Number(b.rating_avg) - Number(a.rating_avg) || b.review_count - a.review_count;
  });
  return filtered.slice(0, opts.limit ?? 20);
}

export async function loadCandidates(db: SupabaseClient, acceptingOnly = false): Promise<Candidate[]> {
  const run = (cols: string) => {
    let q = db.from("installers").select(cols).eq("status", "verified");
    if (acceptingOnly) q = q.eq("accepting_leads", true);
    return q.limit(2000);
  };
  let { data, error } = await run(CANDIDATE_COLS);
  // Before migration 011 runs the plan columns do not exist; match without them.
  if (error) ({ data, error } = await run(BASE_CANDIDATE_COLS));
  return (data ?? []) as unknown as Candidate[];
}

/**
 * Verified installers sorted nearest first (distance from the installer's base pin or
 * province centre to the job pin or province centre). Ties broken by rating.
 */
export async function nearbyInstallers(
  db: SupabaseClient,
  where: { point: LatLng | null; province: string | null },
  opts: { limit?: number; onlyCovering?: boolean; acceptingOnly?: boolean } = {},
): Promise<NearbyInstaller[]> {
  return rankInstallers(await loadCandidates(db, opts.acceptingOnly), where, opts);
}

export function leadPoint(l: Pick<MarketLeadRow, "lat" | "lng" | "province">): LatLng | null {
  return pointOf(l.lat, l.lng, l.province);
}

/**
 * Offer a lead to the nearest verified installers that cover it and have not seen it yet,
 * up to MARKET.maxInstallersPerLead active offers. Installers over the unpaid credit limit
 * are skipped until they pay. Returns how many new offers were created.
 */
export async function routeLead(db: SupabaseClient, leadId: string, onlyInstallerId?: string): Promise<number> {
  const { data: lead } = await db.from("market_leads").select("*").eq("id", leadId).maybeSingle();
  if (!lead) return 0;
  const l = lead as MarketLeadRow;
  if (l.status !== "open") return 0;

  const { data: existing } = await db.from("lead_offers").select("installer_id, status").eq("lead_id", leadId);
  const seen = new Set((existing ?? []).map((o) => o.installer_id as string));
  const active = (existing ?? []).filter((o) => !["declined", "expired"].includes(o.status as string)).length;
  const slots = onlyInstallerId ? 1 : MARKET.maxInstallersPerLead - active;
  if (slots <= 0) return 0;

  const ranked = await nearbyInstallers(
    db,
    { point: leadPoint(l), province: l.province },
    { limit: 2000, onlyCovering: !onlyInstallerId, acceptingOnly: true },
  );
  const pool = ranked.filter((c) => !seen.has(c.id) && (!onlyInstallerId || c.id === onlyInstallerId));

  const chosen: NearbyInstaller[] = [];
  for (const c of pool) {
    if (chosen.length >= slots) break;
    if ((await outstandingBalance(db, c.id)) <= MARKET.creditLimitThb) chosen.push(c);
  }
  if (chosen.length === 0) return 0;

  // Slow shops lose the lead: hot leads expire fast and the cron offers them to the next shop.
  const expires = new Date(Date.now() + offerHoursFor(l.ai_grade) * 3600e3).toISOString();
  const { error } = await db.from("lead_offers").insert(
    chosen.map((c) => ({
      lead_id: leadId,
      installer_id: c.id,
      fee_thb: leadFeeFor(l.size_kw, c.lead_fee_thb, l.ai_grade),
      expires_at: expires,
    })),
  );
  if (error) throw error;
  return chosen.length;
}

export type JobCard = {
  id: string;
  province: string | null;
  size_kw: number | null;
  budget_thb: number | null;
  source: string;
  message: string | null;
  details: Record<string, unknown>;
  created_at: string;
  distanceKm: number | null;
  firstName: string;
  takenBy: number;
  grade: "hot" | "warm" | "cold" | null;
  score: number | null;
};

/**
 * Open customer jobs an installer can pick up themselves: recent, on the job board,
 * inside their service area, not already offered to them and not yet full.
 * Contact details are never included.
 */
export async function jobBoard(
  db: SupabaseClient,
  inst: InstallerRow,
  opts: { q?: string; province?: string; maxKm?: number; grade?: "hot" | "warm" | "cold"; sort?: "near" | "quality" } = {},
): Promise<JobCard[]> {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  let q = db
    .from("market_leads")
    .select("id, full_name, province, lat, lng, size_kw, budget_thb, source, message, details, created_at, ai_grade, ai_score, lead_offers(installer_id, status)")
    .eq("status", "open")
    .eq("on_job_board", true)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(500);
  if (opts.province) q = q.eq("province", opts.province);
  if (opts.grade) q = q.eq("ai_grade", opts.grade);
  const { data } = await q;
  const base = pointOf(inst.base_lat, inst.base_lng, inst.province);
  const needle = opts.q?.trim().toLowerCase();

  type Row = MarketLeadRow & {
    lead_offers: { installer_id: string; status: string }[];
    ai_grade?: "hot" | "warm" | "cold" | null;
    ai_score?: number | null;
  };
  const out: JobCard[] = [];
  for (const r of (data ?? []) as Row[]) {
    if (r.lead_offers.some((o) => o.installer_id === inst.id)) continue;
    const taken = r.lead_offers.filter((o) => !["offered", "declined", "expired"].includes(o.status)).length;
    // Offers sent to the nearest installers are invitations; a job is full once enough installers took it.
    if (taken >= MARKET.maxInstallersPerLead) continue;
    const lp = leadPoint(r);
    const distanceKm = base && lp ? haversineKm(base, lp) : null;
    const inArea =
      (r.province && (inst.province === r.province || inst.service_provinces.includes(r.province))) ||
      (distanceKm != null && distanceKm <= inst.service_radius_km);
    if (!opts.province && !inArea) continue;
    if (opts.maxKm && (distanceKm == null || distanceKm > opts.maxKm)) continue;
    if (needle && !`${r.province ?? ""} ${r.message ?? ""} ${r.size_kw ?? ""}`.toLowerCase().includes(needle)) continue;
    out.push({
      id: r.id,
      province: r.province,
      size_kw: r.size_kw,
      budget_thb: r.budget_thb,
      source: r.source,
      message: r.message,
      details: r.details ?? {},
      created_at: r.created_at,
      distanceKm,
      firstName: r.full_name.trim().split(/\s+/)[0] ?? "",
      takenBy: taken,
      grade: r.ai_grade ?? null,
      score: r.ai_score ?? null,
    });
  }
  out.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  if (opts.sort === "quality") out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  return out.slice(0, 100);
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
    /** Extra non-contact facts shown to installers (roof type, area, inverter type ...). */
    extra?: Record<string, unknown>;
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
        province:
          detectProvince(quote.address) ??
          (quote.lat != null && quote.lng != null ? nearestProvince({ lat: quote.lat, lng: quote.lng }) : null),
        lat: quote.lat ?? null,
        lng: quote.lng ?? null,
        size_kw: quote.size_kw ?? null,
        budget_thb: quote.total_incl_vat ?? null,
        details: {
          quoteNo: quote.quote_no ?? null,
          customerPays: quote.customer_pays ?? null,
          ...(quote.extra ?? {}),
        },
      })
      .select("id")
      .single();
    if (error) throw error;
    leadId = data.id as string;
    const offers = await routeLead(db, leadId);
    // AI staff: score the lead, tell the installers and the customer.
    staffEvent({ type: "lead.created", leadId });
    return { leadId, offers };
  }
  const offers = await routeLead(db, leadId);
  if (offers > 0) staffEvent({ type: "offers.created", leadId });
  return { leadId, offers };
}

export type PublicJob = {
  id: string;
  firstName: string;
  province: string | null;
  size_kw: number | null;
  budget_thb: number | null;
  source: string;
  message: string | null;
  details: Record<string, unknown>;
  created_at: string;
  on_job_board: boolean;
  takenBy: number;
  active: number;
  comments: number;
  /** Lead quality from the lead desk: hot (ready to buy), warm, cold. Null until scored. */
  grade: "hot" | "warm" | "cold" | null;
  score: number | null;
};

type PublicJobRow = MarketLeadRow & {
  lead_offers: { status: string }[];
  job_comments: { status: string }[];
};

const PUBLIC_JOB_COLS =
  "id, full_name, province, size_kw, budget_thb, source, message, details, created_at, status, on_job_board, ai_grade, ai_score, lead_offers(status), job_comments(status)";

/** Strip everything that identifies the customer: only first name initials, area, spec and price. */
function toPublicJob(r: PublicJobRow): PublicJob {
  const first = r.full_name.trim().split(/\s+/)[0] ?? "";
  return {
    id: r.id,
    firstName: `${first.slice(0, 2)}••`,
    province: r.province,
    size_kw: r.size_kw,
    budget_thb: r.budget_thb,
    source: r.source,
    message: r.message,
    details: r.details ?? {},
    created_at: r.created_at,
    on_job_board: r.on_job_board,
    takenBy: r.lead_offers.filter((o) => !["offered", "declined", "expired"].includes(o.status)).length,
    active: r.lead_offers.filter((o) => !["declined", "expired"].includes(o.status)).length,
    comments: r.job_comments.filter((c) => c.status === "published").length,
    grade: (r as { ai_grade?: PublicJob["grade"] }).ai_grade ?? null,
    score: (r as { ai_score?: number | null }).ai_score ?? null,
  };
}

/** Public job market: open jobs of the last 30 days, newest first. No contact details. */
export async function publicJobs(
  db: SupabaseClient,
  opts: { province?: string; grade?: string; size?: string; sort?: string } = {},
): Promise<PublicJob[]> {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  let q = db
    .from("market_leads")
    .select(PUBLIC_JOB_COLS)
    .eq("status", "open")
    .eq("on_job_board", true)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(120);
  if (opts.province) q = q.eq("province", opts.province);
  if (opts.grade === "hot" || opts.grade === "warm" || opts.grade === "cold") q = q.eq("ai_grade", opts.grade);
  if (opts.size === "s") q = q.lt("size_kw", 5);
  else if (opts.size === "m") q = q.gte("size_kw", 5).lt("size_kw", 10);
  else if (opts.size === "l") q = q.gte("size_kw", 10);
  const { data } = await q;
  const jobs = ((data ?? []) as unknown as PublicJobRow[]).map(toPublicJob);
  if (opts.sort === "quality") jobs.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  else if (opts.sort === "budget") jobs.sort((a, b) => Number(b.budget_thb ?? 0) - Number(a.budget_thb ?? 0));
  return jobs;
}

/** What the scout found and an admin chose to publish. */
export type Signal = {
  id: string;
  kind: "consumer_post" | "business" | "installer";
  title: string;
  summary: string;
  province: string | null;
  fit_score: number;
  reason: string | null;
  source_url: string;
  source_site: string | null;
  business_name: string | null;
  business_website: string | null;
  draft_message: string | null;
  published_at: string | null;
};

/**
 * Published scout finds. `kinds` picks demand signals (consumer_post, business) or unverified
 * installer listings. Returns [] when the table is missing (migration 006/007 not run yet).
 */
export async function publishedSignals(
  db: SupabaseClient,
  opts: { kinds: Signal["kind"][]; province?: string; limit?: number },
): Promise<Signal[]> {
  let q = db
    .from("prospects")
    .select("id, kind, title, summary, province, fit_score, reason, source_url, source_site, business_name, business_website, draft_message, published_at")
    .eq("status", "published")
    .in("kind", opts.kinds)
    .order("fit_score", { ascending: false })
    .order("published_at", { ascending: false })
    .limit(opts.limit ?? 60);
  if (opts.province) q = q.eq("province", opts.province);
  const { data, error } = await q;
  if (error) return [];
  return (data ?? []) as Signal[];
}

/** Only http(s) URLs found on the web are ever rendered as links. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  try {
    const u = new URL(raw ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** One public job (also after it left the board, so its link keeps working for the owner). */
export async function publicJob(db: SupabaseClient, id: string): Promise<(PublicJob & { subsidyQuoteId: string | null }) | null> {
  const { data } = await db.from("market_leads").select(`${PUBLIC_JOB_COLS}, subsidy_quote_id`).eq("id", id).maybeSingle();
  if (!data || (data as { status: string }).status !== "open") return null;
  const r = data as unknown as PublicJobRow;
  return { ...toPublicJob(r), subsidyQuoteId: r.subsidy_quote_id };
}
