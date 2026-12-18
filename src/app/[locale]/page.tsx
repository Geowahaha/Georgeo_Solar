import { setRequestLocale } from "next-intl/server";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { PlatformLanding } from "@/components/marketing/platform-landing";
import { RoofLocatorHero } from "@/components/marketing/roof-locator-hero";
import { getPublicLeadCount } from "@/lib/leads/public-stats";

/** Refresh the customer count and the live market strip periodically. */
export const revalidate = 60;

type Props = { params: Promise<{ locale: string }> };

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const customerCount = await getPublicLeadCount();

  return (
    <div className="min-h-screen bg-black text-white">
      <MarketingHeader />
      <main>
        <RoofLocatorHero customerCount={customerCount} />
        <PlatformLanding />
      </main>
      <MarketingFooter />
    </div>
  );
}
