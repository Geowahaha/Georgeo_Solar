import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { PROVINCE_PAGES } from "@/lib/marketplace/province-pages";
import { SUBSIDY_THB } from "@/lib/subsidy/catalog";

type Props = { params: Promise<{ locale: string }> };

const text = (locale: string) =>
  locale === "en"
    ? {
        title: "Rooftop solar by province",
        description: `Prices, the ${SUBSIDY_THB.toLocaleString("en-US")} THB subsidy and verified installers for every province in Thailand.`,
        mea: "MEA area",
        pea: "PEA area",
      }
    : {
        title: "ติดโซลาร์เซลล์รายจังหวัด",
        description: `ราคา เงินอุดหนุนรัฐ ${SUBSIDY_THB.toLocaleString("en-US")} บาท และช่างที่ผ่านการยืนยัน ครบทุกจังหวัดทั่วประเทศ`,
        mea: "พื้นที่การไฟฟ้านครหลวง (กฟน.)",
        pea: "พื้นที่การไฟฟ้าส่วนภูมิภาค (กฟภ.)",
      };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const c = text(locale);
  return { title: c.title, description: c.description, alternates: { canonical: locale === "en" ? "/en/solar" : "/solar" } };
}

export default async function SolarProvincesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const c = text(locale);
  const groups = [
    { label: c.mea, list: PROVINCE_PAGES.filter((p) => p.utility === "MEA") },
    { label: c.pea, list: PROVINCE_PAGES.filter((p) => p.utility === "PEA") },
  ];
  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-28 pb-16 sm:px-6">
        <h1 className="text-3xl font-bold sm:text-4xl">{c.title}</h1>
        <p className="mt-3 max-w-2xl text-neutral-300">{c.description}</p>
        {groups.map((g) => (
          <section key={g.label} className="mt-10">
            <h2 className="text-sm font-semibold text-amber-300">{g.label}</h2>
            <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {g.list.map((p) => (
                <li key={p.slug}>
                  <Link href={`/solar/${p.slug}`} className="block rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm hover:border-amber-400/50 hover:bg-white/[0.06]">
                    {locale === "en" ? p.en : p.th}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
      <MarketingFooter />
    </div>
  );
}
