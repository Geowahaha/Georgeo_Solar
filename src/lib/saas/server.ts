import type { SupabaseClient } from "@supabase/supabase-js";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";
import type { InstallerRow } from "@/lib/marketplace/types";
import { activePlan, monthStartIso, type Plan } from "./plans";

export const CUSTOMER_STAGES = ["new", "contacted", "site_visit", "quoted", "won", "installed", "lost"] as const;
export type CustomerStage = (typeof CUSTOMER_STAGES)[number];

export type CustomerRow = {
  id: string;
  installer_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  line_id: string | null;
  address: string | null;
  province: string | null;
  lat: number | null;
  lng: number | null;
  utility: "PEA" | "MEA" | null;
  ca_number: string | null;
  monthly_bill_thb: number | null;
  stage: CustomerStage;
  source: "manual" | "marketplace";
  lead_offer_id: string | null;
  next_follow_up: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type InstallerQuoteRow = {
  id: string;
  installer_id: string;
  customer_id: string;
  quote_no: string;
  token: string;
  status: "draft" | "sent" | "viewed" | "accepted" | "declined";
  system_kwp: number;
  items: { name: string; qty: number; unitPrice: number }[];
  discount_thb: number;
  prices_include_vat: boolean;
  apply_subsidy: boolean;
  tariff_thb: number;
  totals: import("./quote").QuoteTotals;
  valid_until: string | null;
  note: string | null;
  viewed_at: string | null;
  answered_at: string | null;
  answered_name: string | null;
  created_at: string;
};

/** The signed-in installer and the service client, or null (not signed in / no shop / no Supabase). */
export async function currentInstaller(): Promise<{ db: SupabaseClient; inst: InstallerRow; plan: Plan } | null> {
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) return null;
  return { db, inst: me.installer, plan: activePlan(me.installer) };
}

export type Usage = { customers: number; quotesThisMonth: number; permitsThisMonth: number };

export async function usageOf(db: SupabaseClient, installerId: string): Promise<Usage> {
  const since = monthStartIso();
  const [c, q, p] = await Promise.all([
    db.from("installer_customers").select("id", { count: "exact", head: true }).eq("installer_id", installerId),
    db.from("installer_quotes").select("id", { count: "exact", head: true }).eq("installer_id", installerId).gte("created_at", since),
    db.from("installer_permits").select("id", { count: "exact", head: true }).eq("installer_id", installerId).gte("created_at", since),
  ]);
  return { customers: c.count ?? 0, quotesThisMonth: q.count ?? 0, permitsThisMonth: p.count ?? 0 };
}

export const underLimit = (used: number, limit: number | null) => limit == null || used < limit;

/** Q-YYMM-0001, numbered per installer per month (Bangkok time). */
export async function nextQuoteNo(db: SupabaseClient, installerId: string): Promise<string> {
  const bkk = new Date(Date.now() + 7 * 3600_000);
  const prefix = `Q-${String(bkk.getUTCFullYear()).slice(2)}${String(bkk.getUTCMonth() + 1).padStart(2, "0")}-`;
  const { count } = await db
    .from("installer_quotes")
    .select("id", { count: "exact", head: true })
    .eq("installer_id", installerId)
    .like("quote_no", `${prefix}%`);
  return `${prefix}${String((count ?? 0) + 1).padStart(4, "0")}`;
}

/** Esri World Imagery snapshot around a point (no key needed); null without a pin. */
export function satelliteUrl(lat: number | null, lng: number | null, w = 640, h = 360): string | null {
  if (lat == null || lng == null) return null;
  const dLat = 0.00045;
  const dLng = dLat * (w / h) / Math.cos((lat * Math.PI) / 180);
  const bbox = [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((n) => n.toFixed(6)).join(",");
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${bbox}&bboxSR=4326&imageSR=3857&size=${w},${h}&format=jpg&f=image`;
}
