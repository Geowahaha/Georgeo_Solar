import { getTranslations } from "next-intl/server";
import { BadgeCheck, MapPin } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { provinceLabel } from "@/lib/marketplace/config";
import { roundKm } from "@/lib/marketplace/geo";
import { leadPoint, marketDb, nearbyInstallers, publicImageUrl } from "@/lib/marketplace/server";
import type { MarketLeadRow } from "@/lib/marketplace/types";
import { Stars } from "./stars";

/**
 * Shown under a customer's quote: confirms the job was posted to installers and lists the
 * nearest verified installers. Renders nothing when the marketplace is not set up.
 */
export async function NearbyInstallers({ quoteId, locale }: { quoteId: string; locale: string }) {
  const db = marketDb();
  if (!db) return null;
  try {
    const { data: lead } = await db
      .from("market_leads")
      .select("id, lat, lng, province, lead_offers(status)")
      .eq("subsidy_quote_id", quoteId)
      .maybeSingle();
    if (!lead) return null;
    const l = lead as Pick<MarketLeadRow, "id" | "lat" | "lng" | "province"> & { lead_offers: { status: string }[] };
    const sent = l.lead_offers.filter((o) => !["declined", "expired"].includes(o.status)).length;
    const near = await nearbyInstallers(db, { point: leadPoint(l), province: l.province }, { limit: 3, onlyCovering: true });
    const t = await getTranslations("Market");

    return (
      <section className="mx-auto mt-6 max-w-3xl rounded-xl bg-white p-6 text-neutral-900 shadow-sm print:hidden sm:p-8">
        <h2 className="text-lg font-bold">{t("nearby.title")}</h2>
        <p className="mt-1 text-sm text-neutral-600">{sent > 0 ? t("nearby.posted", { count: sent }) : t("nearby.postedNone")}</p>
        {near.length > 0 ? (
          <ul className="mt-4 divide-y divide-neutral-200">
            {near.map((i) => (
              <li key={i.id}>
                <Link href={`/installers/${i.slug}`} className="flex items-center gap-3 py-3 hover:bg-neutral-50">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-amber-100 font-bold text-amber-700">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {i.logo_path ? <img src={publicImageUrl(i.logo_path) ?? ""} alt="" className="h-full w-full object-cover" /> : i.business_name.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 font-semibold">
                      {i.business_name} <BadgeCheck className="h-4 w-4 text-emerald-600" />
                    </span>
                    <span className="flex items-center gap-2 text-xs text-neutral-500">
                      <Stars value={Number(i.rating_avg)} size={12} /> {t("reviews", { count: i.review_count })}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-sm text-neutral-600">
                    <MapPin className="h-3.5 w-3.5" />
                    {i.distanceKm != null ? t("km", { km: roundKm(i.distanceKm) }) : provinceLabel(i.province, locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link
          href={{ pathname: `/market/${l.id}`, query: { key: quoteId } }}
          className="mt-4 mr-3 inline-block rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-black hover:bg-amber-300"
        >
          {t("nearby.myPostBtn")}
        </Link>
        <Link href="/installers" className="mt-3 inline-block text-sm font-semibold text-amber-700 underline">
          {t("nearby.viewAll")}
        </Link>
      </section>
    );
  } catch (e) {
    console.error("NearbyInstallers:", e);
    return null;
  }
}
