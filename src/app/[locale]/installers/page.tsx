import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowUpRight, BadgeCheck, MapPin, ShieldCheck, Zap } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { InstallerCard, type InstallerCardData } from "@/components/marketplace/installer-card";
import { NearMeButton } from "@/components/marketplace/near-me-button";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { field, primaryBtn } from "@/components/marketplace/ui";
import { Link } from "@/i18n/navigation";
import { MARKET, isProvince, provinceLabel } from "@/lib/marketplace/config";
import { nearbyInstallers, marketDb, publicImageUrl, publishedSignals, safeHttpUrl } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ province?: string; q?: string; lat?: string; lng?: string; utility?: string }>;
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

  const onlyUtility = sp.utility === "1";

  const db = marketDb();
  const unclaimed = db && !q && !onlyUtility ? await publishedSignals(db, { kinds: ["installer"], province, limit: 24 }) : [];
  let installers: InstallerCardData[] = [];
  if (db) {
    // Nearest first when the visitor shared their location, otherwise best rated first.
    const ranked = near
      ? await nearbyInstallers(db, { point: near, province: province || null }, { limit: 2000 })
      : null;
    let query = db
      .from("installers")
      .select("id, slug, business_name, province, service_provinces, rating_avg, review_count, installed_jobs, logo_path, cover_path, about, status, pea_verified_at, mea_verified_at, pea_vendor_code, mea_vendor_code")
      .eq("status", "verified")
      .order("rating_avg", { ascending: false })
      .order("review_count", { ascending: false })
      .limit(ranked ? 2000 : 60);
    if (province) query = query.contains("service_provinces", [province]);
    if (q) query = query.ilike("business_name", `%${q.replace(/[%_,()]/g, " ")}%`);
    if (onlyUtility) query = query.not("utility_verified_at", "is", null);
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
        <section className="relative overflow-hidden border-b border-white/10">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -top-40 left-1/3 h-[28rem] w-[28rem] rounded-full bg-emerald-500/15 blur-[120px]" />
            <div className="absolute top-10 right-0 h-80 w-80 rounded-full bg-sky-500/10 blur-[110px]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] bg-[size:56px_56px]" />
          </div>
          <div className="relative mx-auto max-w-6xl px-4 pt-28 pb-10 sm:px-6">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" /> {t("directory.eyebrow")}
            </p>
            <h1 className="mt-5 max-w-3xl bg-gradient-to-br from-white via-white to-emerald-200 bg-clip-text text-4xl leading-[1.1] font-semibold tracking-tight text-transparent sm:text-6xl">
              {t("directory.title")}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-300">{t("directory.subtitle")}</p>
            <form className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur" method="get">
              {near ? (
                <>
                  <input type="hidden" name="lat" value={near.lat} />
                  <input type="hidden" name="lng" value={near.lng} />
                </>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <input name="q" defaultValue={q} placeholder={t("directory.searchName")} className={`${field} sm:max-w-64`} />
                <ProvinceSelect
                  name="province"
                  locale={locale}
                  placeholder={t("allProvinces")}
                  defaultValue={province}
                  className={`${field} sm:max-w-56`}
                  aria-label={t("directory.filter")}
                />
                <button type="submit" className={primaryBtn}>
                  {t("directory.search")}
                </button>
                <NearMeButton q={q} province={province} />
              </div>
              <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-sm text-neutral-300">
                <input type="checkbox" name="utility" value="1" defaultChecked={onlyUtility} className="h-4 w-4 accent-sky-400" />
                <Zap className="h-3.5 w-3.5 text-sky-300" /> {t("dir.onlyUtility")}
              </label>
            </form>
            {near ? <p className="mt-2 text-xs text-emerald-300">{t("directory.sortedNear")}</p> : null}
            <dl className="mt-6 grid gap-3 text-xs text-neutral-400 sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <dt className="flex items-center gap-1.5 font-medium text-emerald-300">
                  <BadgeCheck className="h-3.5 w-3.5" /> {t("trust.jd")}
                </dt>
                <dd className="mt-1 leading-relaxed">{t("trust.legendJd")}</dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <dt className="flex items-center gap-1.5 font-medium text-sky-300">
                  <Zap className="h-3.5 w-3.5" /> {t("trust.utility", { who: "PEA / MEA" })}
                </dt>
                <dd className="mt-1 leading-relaxed">{t("trust.legendUtility")}</dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <dt className="font-medium text-neutral-300">{t("trust.unverified")}</dt>
                <dd className="mt-1 leading-relaxed">{t("trust.legendNone")}</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {!db ? (
            <p className="text-neutral-400">{t("comingSoon")}</p>
          ) : installers.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
              <p className="text-neutral-300">{t("directory.empty")}</p>
              <Link href="/subsidy" className={`${primaryBtn} mt-5`}>
                {t("directory.getQuote")}
              </Link>
            </div>
          ) : (
            <>
              <p className="mb-4 text-sm text-neutral-500">{t("dir.count", { count: installers.length })}</p>
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {installers.map((i) => (
                  <InstallerCard key={i.slug} i={i} locale={locale} />
                ))}
              </div>
            </>
          )}

          {unclaimed.length > 0 ? (
            <div className="mt-14">
              <h2 className="text-xl font-semibold tracking-tight">{t("dir.unclaimedTitle")}</h2>
              <p className="mt-1 max-w-3xl text-sm text-neutral-400">{t("dir.unclaimedBody")}</p>
              <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {unclaimed.map((u) => {
                  const web = safeHttpUrl(u.business_website) ?? safeHttpUrl(u.source_url);
                  return (
                    <li key={u.id} className="flex flex-col rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-5">
                      <span className="inline-flex w-fit rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-neutral-500">{t("trust.unverified")}</span>
                      <h3 className="mt-3 font-semibold text-neutral-200">{u.business_name || u.title}</h3>
                      {u.province ? (
                        <p className="mt-1 flex items-center gap-1 text-sm text-neutral-500">
                          <MapPin className="h-3.5 w-3.5" /> {provinceLabel(u.province, locale) || u.province}
                        </p>
                      ) : null}
                      {/* The scout's summary can repeat a shop's own claims (e.g. "PEA registered"), so it is not shown until we verify. */}
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs">
                        {web ? (
                          <a href={web} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-neutral-300 hover:text-white">
                            {t("dir.website")} <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span />
                        )}
                        <Link href="/partner/join" className="text-amber-300 hover:underline">
                          {t("dir.claim")}
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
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
