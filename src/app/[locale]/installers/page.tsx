import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ShieldCheck } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { InstallerCard, type InstallerCardData } from "@/components/marketplace/installer-card";
import { NearMeButton } from "@/components/marketplace/near-me-button";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { field, primaryBtn } from "@/components/marketplace/ui";
import { Link } from "@/i18n/navigation";
import { MARKET, isProvince } from "@/lib/marketplace/config";
import { nearbyInstallers, marketDb, publicImageUrl } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ province?: string; q?: string; lat?: string; lng?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market.directory" });
  return { title: t("metaTitle"), description: t("subtitle") };
}

export default async function InstallersPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const sp = await searchParams;
  const province = sp.province && isProvince(sp.province) ? sp.province : "";

  const q = (sp.q ?? "").trim().slice(0, 80);
  const lat = Number.parseFloat(sp.lat ?? "");
  const lng = Number.parseFloat(sp.lng ?? "");
  const near = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;

  const db = marketDb();
  let installers: InstallerCardData[] = [];
  if (db) {
    // Nearest first when the visitor shared their location, otherwise best rated first.
    const ranked = near
      ? await nearbyInstallers(db, { point: near, province: province || null }, { limit: 2000 })
      : null;
    let query = db
      .from("installers")
      .select("id, slug, business_name, province, service_provinces, rating_avg, review_count, installed_jobs, logo_path, cover_path, about")
      .eq("status", "verified")
      .order("rating_avg", { ascending: false })
      .order("review_count", { ascending: false })
      .limit(ranked ? 2000 : 60);
    if (province) query = query.contains("service_provinces", [province]);
    if (q) query = query.ilike("business_name", `%${q.replace(/[%_,()]/g, " ")}%`);
    const { data } = await query;
    let rows = data ?? [];
    const dist = new Map(ranked?.map((r) => [r.id, r.distanceKm]) ?? []);
    if (ranked) {
      const order = new Map(ranked.map((r, idx) => [r.id, idx]));
      rows = [...rows].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)).slice(0, 60);
    }
    installers = rows.map((r) => ({
      ...r,
      logoUrl: publicImageUrl(r.logo_path),
      coverUrl: publicImageUrl(r.cover_path),
      distanceKm: dist.get(r.id) ?? null,
    }));
  }

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="flex-1">
        <section className="border-b border-white/10 bg-gradient-to-br from-emerald-500/10 via-black to-black">
          <div className="mx-auto max-w-6xl px-4 pt-28 pb-10 sm:px-6">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> {t("directory.eyebrow")}
            </p>
            <h1 className="mt-4 max-w-3xl text-3xl leading-tight font-bold sm:text-5xl">{t("directory.title")}</h1>
            <p className="mt-4 max-w-2xl text-neutral-300">{t("directory.subtitle")}</p>
            <form className="mt-8 flex max-w-3xl flex-wrap gap-2" method="get">
              {near ? (
                <>
                  <input type="hidden" name="lat" value={near.lat} />
                  <input type="hidden" name="lng" value={near.lng} />
                </>
              ) : null}
              <input name="q" defaultValue={q} placeholder={t("directory.searchName")} className={`${field} max-w-56`} />
              <ProvinceSelect
                name="province"
                locale={locale}
                placeholder={t("allProvinces")}
                defaultValue={province}
                className={`${field} max-w-56`}
                aria-label={t("directory.filter")}
              />
              <button type="submit" className={primaryBtn}>
                {t("directory.search")}
              </button>
              <NearMeButton q={q} province={province} />
            </form>
            {near ? <p className="mt-2 text-xs text-emerald-300">{t("directory.sortedNear")}</p> : null}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {!db ? (
            <p className="text-neutral-400">{t("comingSoon")}</p>
          ) : installers.length === 0 ? (
            <div className="rounded-2xl border border-white/10 p-8 text-center">
              <p className="text-neutral-300">{t("directory.empty")}</p>
              <Link href="/subsidy" className={`${primaryBtn} mt-5`}>
                {t("directory.getQuote")}
              </Link>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {installers.map((i) => (
                <InstallerCard key={i.slug} i={i} locale={locale} />
              ))}
            </div>
          )}
        </section>

        <section className="border-t border-white/10 bg-neutral-950">
          <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="text-2xl font-bold">{t("directory.joinTitle")}</h2>
              <p className="mt-2 max-w-2xl text-neutral-300">{t("directory.joinBody")}</p>
              <p className="mt-1 text-sm text-neutral-500">{t("join.how4", { fee: `${MARKET.defaultLeadFeeThb} ฿` })}</p>
            </div>
            <Link href="/partner/join" className={primaryBtn}>
              {t("directory.joinCta")}
            </Link>
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
