import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { ReviewForm } from "@/components/marketplace/review-form";
import { card } from "@/components/marketplace/ui";
import { marketDb } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market.review" });
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function ReviewPage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.review");
  const db = marketDb();

  let body: React.ReactNode = <p className="text-neutral-300">{t("invalid")}</p>;
  let title = t("metaTitle");
  if (db && /^[A-Za-z0-9_-]{10,64}$/.test(token)) {
    const { data: offer } = await db
      .from("lead_offers")
      .select("id, installers(slug, business_name), market_leads(full_name), installer_reviews(id)")
      .eq("review_token", token)
      .maybeSingle();
    if (offer) {
      const inst = offer.installers as unknown as { slug: string; business_name: string };
      const lead = offer.market_leads as unknown as { full_name: string } | null;
      const reviewed = Array.isArray(offer.installer_reviews) ? offer.installer_reviews.length > 0 : Boolean(offer.installer_reviews);
      title = t("title", { name: inst.business_name });
      // After submitting, the page re-renders into this state (the review now exists).
      body = reviewed ? (
        <div className="space-y-4 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
          <p className="text-lg font-semibold">{t("already")}</p>
          <Link href={`/installers/${inst.slug}`} className="text-amber-300 underline">
            {t("viewStore")}
          </Link>
        </div>
      ) : (
        <ReviewForm token={token} slug={inst.slug} defaultName={(lead?.full_name ?? "").split(/\s+/)[0] ?? ""} />
      );
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-28 pb-16">
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        <p className="mt-2 mb-6 text-neutral-400">{t("subtitle")}</p>
        <div className={card}>{body}</div>
      </main>
      <MarketingFooter />
    </div>
  );
}
