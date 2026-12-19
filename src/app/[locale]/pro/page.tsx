import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check, ClipboardCheck, FileSignature, LineChart, Users } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { thb } from "@/lib/marketplace/format";
import { FILING, PLANS } from "@/lib/saas/plans";
import { PROGRAM } from "@/lib/subsidy/catalog";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Saas.pro" });
  return { title: t("metaTitle"), description: t("metaDescription"), alternates: { canonical: locale === "en" ? "/en/pro" : "/pro" } };
}

/** Public sales page for installers: free tools, done-for-you permit filing, Pro plan. */
export default async function ProPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas.pro");
  const tp = await getTranslations("Saas.plan");
  const deadline = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", { dateStyle: "long" }).format(new Date(PROGRAM.connectionRequestBy));
  const pillars = [
    { icon: FileSignature, k: "filing" },
    { icon: ClipboardCheck, k: "quotes" },
    { icon: Users, k: "crm" },
    { icon: LineChart, k: "leads" },
  ] as const;
  const steps = ["1", "2", "3", "4"] as const;
  const prices = FILING.priceByKwp.map((b, i, all) => ({
    range: i < all.length - 1 ? `${b.minKwp === 0 ? "3" : b.minKwp}–${(all[i + 1].minKwp - 0.01).toFixed(2).replace(/\.00$/, "")} kWp` : `> 10 kWp`,
    thb: b.thb,
  }));

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-28 pb-16 sm:px-6">
        <section className="max-w-3xl">
          <span className="inline-block rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">{t("badge")}</span>
          <h1 className="mt-4 text-3xl leading-tight font-bold sm:text-5xl">{t("h1")}</h1>
          <p className="mt-4 text-lg text-neutral-300">{t("lead", { deadline })}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/partner/join" className="rounded-lg bg-amber-400 px-5 py-3 font-semibold text-black hover:bg-amber-300">
              {t("cta")}
            </Link>
            <Link href="/partner/customers" className="rounded-lg border border-white/20 px-5 py-3 text-neutral-200 hover:bg-white/5">
              {t("ctaMember")}
            </Link>
          </div>
        </section>

        <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map(({ icon: Icon, k }) => (
            <div key={k} className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5">
              <Icon className="h-6 w-6 text-amber-300" />
              <p className="mt-3 font-semibold">{t(`pillars.${k}.title`)}</p>
              <p className="mt-1 text-sm text-neutral-400">{t(`pillars.${k}.body`)}</p>
            </div>
          ))}
        </section>

        <section className="mt-16 grid gap-10 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">{t("howTitle")}</h2>
            <ol className="mt-6 space-y-5">
              {steps.map((s) => (
                <li key={s} className="flex gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-400 font-bold text-black">{s}</span>
                  <div>
                    <p className="font-semibold">{t(`steps.${s}.title`)}</p>
                    <p className="text-sm text-neutral-400">{t(`steps.${s}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-2xl border border-amber-400/40 bg-amber-400/5 p-6">
            <h3 className="text-lg font-semibold">{t("filingPriceTitle")}</h3>
            <p className="mt-1 text-sm text-neutral-400">{t("filingPriceBody", { days: FILING.typicalDays })}</p>
            <ul className="mt-4 divide-y divide-white/10">
              {prices.map((p) => (
                <li key={p.range} className="flex justify-between py-2.5">
                  <span>{p.range}</span>
                  <span className="font-semibold text-amber-300">{thb(p.thb, locale)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-neutral-500">{t("filingPriceNote", { pct: PLANS.pro.filingDiscountPct })}</p>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="text-2xl font-bold">{t("plansTitle")}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            {(["free", "pro"] as const).map((id) => {
              const p = PLANS[id];
              const lim = (n: number | null) => (n == null ? tp("unlimited") : String(n));
              const features = [
                tp("f.crm"),
                tp("f.quotes", { n: lim(p.quotesPerMonth) }),
                tp("f.permits", { n: lim(p.permitPacksPerMonth) }),
                p.filingDiscountPct ? tp("f.filing", { pct: p.filingDiscountPct }) : tp("f.filingBase"),
                ...(p.whiteLabel ? [tp("f.whiteLabel")] : []),
                ...(p.priorityLeads ? [tp("f.priority")] : []),
              ];
              return (
                <div key={id} className={`rounded-2xl border bg-neutral-900/70 p-6 ${id === "pro" ? "border-amber-400/60" : "border-white/10"}`}>
                  <p className="text-lg font-semibold">{tp(`names.${id}`)}</p>
                  <p className="mt-1 text-3xl font-bold">
                    {thb(p.monthlyThb, locale)}
                    {p.monthlyThb ? <span className="text-sm font-normal text-neutral-400"> / {tp("month")}</span> : null}
                  </p>
                  {p.yearlyThb ? <p className="text-xs text-neutral-500">{tp("yearlyNote", { price: thb(p.yearlyThb, locale) })}</p> : null}
                  <ul className="mt-4 space-y-2 text-sm">
                    {features.map((f) => (
                      <li key={f} className="flex gap-2">
                        <Check className="h-4 w-4 shrink-0 text-amber-300" />
                        {f}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mt-16 rounded-2xl border border-white/10 bg-neutral-900/70 p-6">
          <h2 className="text-xl font-bold">{t("whyTitle")}</h2>
          <p className="mt-2 text-neutral-300">{t("whyBody")}</p>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
