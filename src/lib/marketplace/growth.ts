import type { SupabaseClient } from "@supabase/supabase-js";

/** Absolute site URL for share links. */
export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://georgeo-solar.mrgeo888.workers.dev").replace(/\/$/, "");
}

/** Installer invite link: /partner/join?ref=<storefront slug>. */
export function inviteUrl(slug: string): string {
  return `${siteUrl()}/partner/join?ref=${encodeURIComponent(slug)}`;
}

/** LINE share sheet for a ready-made message (opens LINE on phones, web share elsewhere). */
export function lineShareUrl(text: string): string {
  return `https://line.me/R/share?text=${encodeURIComponent(text)}`;
}

export function invitePitch(link: string, shop?: string): string {
  return [
    "ชวนช่างโซลาร์มารับงานฟรีที่ JDSOLAR ☀️",
    "• สมัครฟรี ไม่มีค่าลีด ไม่มีค่าคอมมิชชัน (ช่วงเปิดตัว)",
    "• ลูกค้าในพื้นที่ขอใบเสนอราคาโครงการรัฐช่วย 75,000 บาท ส่งตรงถึงร้าน",
    "• ได้หน้าร้านออนไลน์ + รีวิว + เครื่องมือทำใบเสนอราคาและเอกสาร กฟภ./กฟน.",
    shop ? `แนะนำโดย ${shop}` : "",
    `สมัครที่นี่: ${link}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export type Demand = { province: string; waiting: number };

/**
 * Customers waiting for an installer: open leads of the last 30 days that no installer has
 * taken or been offered (no shop covers the area yet). Aggregates only, no customer data.
 */
export async function waitingDemand(db: SupabaseClient): Promise<{ total: number; open: number; byProvince: Demand[]; verified: number }> {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ data }, { count: verified }] = await Promise.all([
    db.from("market_leads").select("province, lead_offers(status)").eq("status", "open").gte("created_at", since).limit(2000),
    db.from("installers").select("id", { count: "exact", head: true }).eq("status", "verified"),
  ]);
  const rows = (data ?? []) as { province: string | null; lead_offers: { status: string }[] }[];
  const map = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const active = r.lead_offers.filter((o) => !["declined", "expired"].includes(o.status)).length;
    if (active > 0 || !r.province) continue;
    total++;
    map.set(r.province, (map.get(r.province) ?? 0) + 1);
  }
  const byProvince = [...map.entries()].map(([province, waiting]) => ({ province, waiting })).sort((a, b) => b.waiting - a.waiting);
  return { total, open: rows.length, byProvince, verified: verified ?? 0 };
}
