import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, Globe, MapPin, MessageCircle, ShieldCheck } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { RequestQuoteForm } from "@/components/marketplace/request-quote-form";
import { Stars } from "@/components/marketplace/stars";
import { TrustBadges } from "@/components/marketplace/trust-badges";
import { UTILITY_NAME, confirmedRegistrations, officialSearchUrl } from "@/lib/marketplace/utility";
import { card } from "@/components/marketplace/ui";
import { provinceLabel } from "@/lib/marketplace/config";
import { getSessionUser, marketDb, publicImageUrl } from "@/lib/marketplace/server";
import type { InstallerRow, ReviewRow } from "@/lib/marketplace/types";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

async function load(slug: string) {
  const db = marketDb();
  if (!db) return null;
  const { data } = await db.from("installers").select("*").eq("slug", slug).maybeSingle();
  return data as InstallerRow | null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const i = await load(slug);
  if (!i || i.status !== "verified") return { robots: { index: false } };
  return {
    title: i.business_name,
    description: i.about?.slice(0, 160) ?? undefined,
    openGraph: { images: publicImageUrl(i.cover_path) ? [publicImageUrl(i.cover_path)!] : undefined },
  };
}

export default async function StorefrontPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const db = marketDb();
  const i = await load(slug);
  if (!db || !i) notFound();

  // Unverified shops are visible only to their owner and admins (preview).
  if (i.status !== "verified") {
    const user = await getSessionUser();
    if (!user || (user.id !== i.owner_id && !user.isAdmin)) notFound();
  }

  const [{ data: photos }, { data: reviews }] = await Promise.all([
    db.from("installer_photos").select("id, storage_path, caption").eq("installer_id", i.id).order("created_at", { ascending: false }).limit(24),
    db.from("installer_reviews").select("*").eq("installer_id", i.id).eq("status", "published").order("created_at", { ascending: false }).limit(50),
  ]);
  const revs = (reviews ?? []) as ReviewRow[];
  const avg = (k: "rating_quality" | "rating_service" | "rating_timeliness") => {
    const v = revs.map((r) => r[k]).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const cover = publicImageUrl(i.cover_path);
  const logo = publicImageUrl(i.logo_path);
  const dateFmt = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", { dateStyle: "medium" });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: i.business_name,
    areaServed: i.service_provinces,
    ...(i.review_count > 0
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(i.rating_avg), reviewCount: i.review_count } }
      : {}),
  };

  const creds = [
    { ok: true, label: t("store.credCompany") },
    { ok: Boolean(i.engineer_license_no), label: t("store.credEngineer") },
    { ok: true, label: t("store.credIdentity") },
  ].filter((c) => c.ok);

  const regs = confirmedRegistrations(i);

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <main className="flex-1 pt-14 sm:pt-16">
        {i.status !== "verified" ? (
          <p className="bg-amber-500/20 px-4 py-2 text-center text-sm text-amber-200">{t("store.notVerified")}</p>
        ) : null}
        <div
          className="h-48 bg-gradient-to-br from-amber-500/30 via-neutral-900 to-black bg-cover bg-center sm:h-64"
          style={cover ? { backgroundImage: `url(${cover})` } : undefined}
        />
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="-mt-12 flex flex-col gap-4 sm:flex-row sm:items-end">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-black text-3xl font-bold text-amber-300">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {logo ? <img src={logo} alt="" className="h-full w-full object-cover" /> : i.business_name.slice(0, 1)}
            </div>
            <div className="pb-1">
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{i.business_name}</h1>
              <div className="mt-2">
                <TrustBadges i={i} showUnverified />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-400">
                <span className="flex items-center gap-1.5">
                  <Stars value={Number(i.rating_avg)} />
                  {Number(i.rating_avg) > 0 ? <b className="text-white">{Number(i.rating_avg).toFixed(1)}</b> : null}
                  {t("reviews", { count: i.review_count })}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="h-4 w-4" /> {provinceLabel(i.province, locale)}
                </span>
                {i.founded_year ? <span>{t("since", { year: i.founded_year })}</span> : null}
              </div>
            </div>
          </div>

          <div className="mt-8 grid gap-8 pb-16 lg:grid-cols-[1fr_360px]">
            <div className="space-y-8">
              <div className="flex flex-wrap gap-2 text-sm">
                {i.installed_jobs > 0 ? <span className="rounded-full bg-white/5 px-3 py-1">{t("jobs", { count: i.installed_jobs })}</span> : null}
                {Number(i.installed_kw) > 0 ? <span className="rounded-full bg-white/5 px-3 py-1">{t("kw", { kw: Number(i.installed_kw).toLocaleString() })}</span> : null}
                {i.warranty_years ? <span className="rounded-full bg-white/5 px-3 py-1">{t("warranty", { years: i.warranty_years })}</span> : null}
                {i.offers_hybrid ? <span className="rounded-full bg-white/5 px-3 py-1">{t("hybrid")}</span> : null}
                {i.offers_battery ? <span className="rounded-full bg-white/5 px-3 py-1">{t("battery")}</span> : null}
              </div>

              {i.about ? (
                <section>
                  <h2 className="text-lg font-semibold">{t("store.about")}</h2>
                  <p className="mt-2 whitespace-pre-line text-neutral-300">{i.about}</p>
                </section>
              ) : null}

              <section>
                <h2 className="text-lg font-semibold">{t("serviceArea")}</h2>
                <p className="mt-2 text-sm text-neutral-300">
                  {i.service_provinces.map((p) => provinceLabel(p, locale)).join(" · ")}
                </p>
              </section>

              {photos && photos.length > 0 ? (
                <section>
                  <h2 className="text-lg font-semibold">{t("store.portfolio")}</h2>
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {photos.map((p) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={p.id}
                        src={publicImageUrl(p.storage_path) ?? ""}
                        alt={p.caption ?? ""}
                        loading="lazy"
                        className="aspect-[4/3] w-full rounded-xl object-cover"
                      />
                    ))}
                  </div>
                </section>
              ) : null}

              <section>
                <h2 className="text-lg font-semibold">{t("store.reviewsTitle")}</h2>
                {revs.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-4 text-sm text-neutral-300">
                    {(
                      [
                        ["rating_quality", "quality"],
                        ["rating_service", "service"],
                        ["rating_timeliness", "timeliness"],
                      ] as const
                    ).map(([k, label]) => {
                      const a = avg(k);
                      return a ? (
                        <span key={k} className="flex items-center gap-1.5">
                          {t(`store.${label}`)} <Stars value={a} size={14} /> {a.toFixed(1)}
                        </span>
                      ) : null;
                    })}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-neutral-500">{t("store.noReviews")}</p>
                )}
                <ul className="mt-4 space-y-4">
                  {revs.map((r) => (
                    <li key={r.id} className={card}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Stars value={r.rating} />
                          <span className="font-semibold">{r.reviewer_name}</span>
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" /> {t("store.verifiedJob")}
                          </span>
                        </div>
                        <span className="text-xs text-neutral-500">{dateFmt.format(new Date(r.created_at))}</span>
                      </div>
                      {r.body ? <p className="mt-2 whitespace-pre-line text-sm text-neutral-300">{r.body}</p> : null}
                      {r.installer_reply ? (
                        <div className="mt-3 rounded-lg bg-white/5 p-3 text-sm">
                          <p className="text-xs font-semibold text-neutral-400">{t("store.reply")}</p>
                          <p className="mt-1 text-neutral-300">{r.installer_reply}</p>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
              <div className={card}>
                <h2 className="text-lg font-semibold">{t("store.requestTitle")}</h2>
                <p className="mt-1 mb-4 text-sm text-neutral-400">{t("store.requestBody")}</p>
                {i.status === "verified" ? <RequestQuoteForm installerId={i.id} defaultProvince={i.province} /> : null}
              </div>
              <div className={card}>
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" /> {t("store.credentials")}
                </h2>
                <ul className="mt-3 space-y-1.5 text-sm text-neutral-300">
                  {creds.map((c) => (
                    <li key={c.label} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" /> {c.label}
                    </li>
                  ))}
                </ul>
                {regs.length > 0 ? (
                  <div className="mt-4 rounded-xl border border-sky-400/20 bg-sky-400/5 p-3">
                    <p className="text-sm font-medium text-sky-200">{t("trust.registryTitle")}</p>
                    <ul className="mt-2 space-y-2 text-sm">
                      {regs.map((r) => (
                        <li key={r.utility}>
                          <p className="text-neutral-200">
                            {UTILITY_NAME[r.utility][locale === "en" ? "en" : "th"]} · {t("trust.regNo", { code: r.code })}
                          </p>
                          <p className="text-xs text-neutral-500">{t("trust.checkedOn", { date: dateFmt.format(new Date(r.checkedAt)) })}</p>
                          <a
                            href={officialSearchUrl(r.utility, r.code)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-sky-300 underline underline-offset-2 hover:text-sky-200"
                          >
                            {t("trust.verifyYourself", { who: r.utility })}
                          </a>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-neutral-500">{t("trust.registryBody")}</p>
                  </div>
                ) : null}
                <div className="mt-4 space-y-1 text-sm text-neutral-400">
                  {i.website ? (
                    <a href={i.website} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-2 hover:text-white">
                      <Globe className="h-4 w-4" /> {i.website.replace(/^https?:\/\//, "")}
                    </a>
                  ) : null}
                  {i.line_id ? (
                    <p className="flex items-center gap-2">
                      <MessageCircle className="h-4 w-4" /> LINE: {i.line_id}
                    </p>
                  ) : null}
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
