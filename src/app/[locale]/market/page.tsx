import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MapPin, MessageSquare, Store } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { JobSpec } from "@/components/marketplace/job-spec";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { field, ghostBtn, primaryBtn } from "@/components/marketplace/ui";
import { Link } from "@/i18n/navigation";
import { MARKET, isProvince, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { marketDb, publicJobs } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ province?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market.market" });
  return { title: t("metaTitle"), description: t("subtitle") };
}

export default async function MarketPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const sp = await searchParams;
  const province = sp.province && isProvince(sp.province) ? sp.province : "";
  const db = marketDb();
  const jobs = db ? await publicJobs(db, { province }) : [];
  const max = MARKET.maxInstallersPerLead;

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="flex-1">
        <section className="border-b border-white/10 bg-gradient-to-br from-amber-500/15 via-black to-black">
          <div className="mx-auto max-w-6xl px-4 pt-28 pb-10 sm:px-6">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
              <Store className="h-3.5 w-3.5" /> {t("market.eyebrow")}
            </p>
            <h1 className="mt-4 max-w-3xl text-3xl leading-tight font-bold sm:text-5xl">{t("market.title")}</h1>
            <p className="mt-4 max-w-2xl text-neutral-300">{t("market.subtitle")}</p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/subsidy" className={primaryBtn}>
                {t("market.postCta")}
              </Link>
              <Link href="/partner/join" className={ghostBtn}>
                {t("market.installerCta")}
              </Link>
            </div>
            <form method="get" className="mt-6 flex max-w-md gap-2">
              <ProvinceSelect name="province" locale={locale} placeholder={t("allProvinces")} defaultValue={province} className={field} />
              <button type="submit" className={ghostBtn}>
                {t("directory.search")}
              </button>
            </form>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          {!db ? (
            <p className="text-neutral-400">{t("comingSoon")}</p>
          ) : jobs.length === 0 ? (
            <p className="text-neutral-400">{t("market.empty")}</p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {jobs.map((j) => (
                <li key={j.id}>
                  <Link
                    href={`/market/${j.id}`}
                    className="flex h-full flex-col rounded-2xl border border-white/10 bg-neutral-900/70 p-5 transition hover:border-amber-400/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-lg font-semibold">
                        {j.size_kw ? t("market.job", { size: Number(j.size_kw) }) : t("market.jobNoSize")}
                      </h2>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${j.takenBy >= max ? "bg-white/10 text-neutral-400" : "bg-emerald-500/15 text-emerald-300"}`}>
                        {j.takenBy >= max ? t("market.full") : t("market.taken", { taken: j.takenBy, max })}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-sm text-neutral-400">
                      <MapPin className="h-3.5 w-3.5" /> {provinceLabel(j.province, locale) || "-"} · {j.firstName}
                    </p>
                    {j.budget_thb ? (
                      <p className="mt-3">
                        <span className="block text-xs text-neutral-500">{t("market.price")}</span>
                        <span className="text-2xl font-bold text-amber-300">{thb(j.budget_thb, locale)}</span>
                      </p>
                    ) : null}
                    <div className="mt-3">
                      <JobSpec details={j.details} source={j.source} />
                    </div>
                    {j.message ? <p className="mt-3 line-clamp-2 text-sm text-neutral-300">{j.message}</p> : null}
                    <p className="mt-auto flex items-center justify-between pt-4 text-xs text-neutral-500">
                      <span className="flex items-center gap-1">
                        <MessageSquare className="h-3.5 w-3.5" /> {t("market.comments", { count: j.comments })}
                      </span>
                      {dateTime(j.created_at, locale)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
