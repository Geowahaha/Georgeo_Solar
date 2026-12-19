import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BadgeCheck } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { SubsidyQuoteBuilder, type InitialLocation } from "@/components/subsidy/subsidy-quote-builder";
import { COMPANY } from "@/lib/subsidy/catalog";
import { getSubsidyQuoteCount } from "@/lib/subsidy/stats";
import { ProgramInfo } from "@/components/subsidy/program-info";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Location handed over from the home page roof locator (?lat=&lng=&addr=). */
function parseLocation(sp: Record<string, string | string[] | undefined>): InitialLocation | null {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const lat = Number.parseFloat(one(sp.lat) ?? "");
  const lng = Number.parseFloat(one(sp.lng) ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const addr = one(sp.addr)?.trim().slice(0, 300) || null;
  return { lat, lng, address: addr };
}


/** Which channel sent the visitor (?ref=): a province page, the scout's invitation, a partner link. */
function parseRef(sp: Record<string, string | string[] | undefined>): string | null {
  const raw = Array.isArray(sp.ref) ? sp.ref[0] : sp.ref;
  return (raw ?? "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "Subsidy" });
  return { title: t("metaTitle"), description: t("metaDescription") };
}

export default async function SubsidyPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const initialLocation = parseLocation(sp);
  const sourceRef = parseRef(sp);
  setRequestLocale(locale);
  const t = await getTranslations("Subsidy");
  const count = await getSubsidyQuoteCount();

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-white/10 bg-gradient-to-br from-amber-500/15 via-black to-black">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 pt-28 pb-12 sm:px-6 lg:grid-cols-[1fr_340px] lg:items-end">
            <div>
              <p className="inline-flex rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
                {t("eyebrow")}
              </p>
              <h1 className="mt-4 text-3xl leading-tight font-bold sm:text-5xl">{t("title")}</h1>
              <p className="mt-4 max-w-2xl text-neutral-300">{t("subtitle")}</p>
            </div>
            <div className="space-y-3">
              {count > 0 ? (
                <div className="rounded-2xl border border-white/10 bg-neutral-900/80 p-5">
                  <p className="text-xs text-neutral-400">{t("counterLabel")}</p>
                  <p className="mt-1 text-4xl font-bold text-amber-300">
                    {count.toLocaleString(locale === "th" ? "th-TH" : "en-US")}{" "}
                    <span className="text-lg font-medium text-white">{t("counterUnit")}</span>
                  </p>
                </div>
              ) : null}
              <div className="rounded-2xl border border-white/10 bg-neutral-900/80 p-5 text-sm">
                <p className="flex items-center gap-2 font-semibold">
                  <BadgeCheck className="h-4 w-4 text-emerald-400" />
                  {t("vendorTitle")}
                </p>
                <p className="mt-2 flex justify-between text-neutral-300">
                  <span>{t("vendorMea")}</span>
                  <span>{COMPANY.meaVendorCode ?? t("vendorPending")}</span>
                </p>
                <p className="flex justify-between text-neutral-300">
                  <span>{t("vendorPea")}</span>
                  <span>{COMPANY.peaVendorCode ?? t("vendorPending")}</span>
                </p>
              </div>
            </div>
          </div>
        </section>
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <SubsidyQuoteBuilder key={locale} initialLocation={initialLocation} sourceRef={sourceRef} />
        </div>
        <ProgramInfo />
      </main>
      <MarketingFooter />
    </div>
  );
}
