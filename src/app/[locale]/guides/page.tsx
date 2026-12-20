import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { publishedArticles } from "@/lib/content/articles";

export const dynamic = "force-dynamic";

const TITLE = "คู่มือติดโซลาร์เซลล์ ราคา คืนทุน และสิทธิ์รัฐช่วย 75,000 บาท";
const DESC = "บทความแนะนำการติดโซลาร์รูฟท็อปแยกตามจังหวัด ราคาแพ็กเกจ ระยะคืนทุน ขั้นตอนขอสิทธิ์โซลาร์ภาคประชาชน และวิธีเลือกช่างที่ไว้ใจได้";

export const metadata: Metadata = { title: TITLE, description: DESC, alternates: { canonical: "/guides" } };

export default async function GuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const list = await publishedArticles();
  const byProvince = new Map<string, typeof list>();
  for (const a of list) {
    const k = a.province ?? "ทั่วประเทศ";
    byProvince.set(k, [...(byProvince.get(k) ?? []), a]);
  }
  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-28 pb-16 sm:px-6">
        <h1 className="text-3xl font-bold sm:text-4xl">{TITLE}</h1>
        <p className="mt-3 max-w-2xl text-neutral-300">{DESC}</p>
        <p className="mt-4 text-sm">
          <Link href="/solar" className="text-amber-300 underline-offset-4 hover:underline">
            ดูราคาโซลาร์รายจังหวัด ครบ 77 จังหวัด
          </Link>
        </p>
        {list.length === 0 ? <p className="mt-10 text-neutral-500">บทความกำลังจะมาเร็วๆ นี้</p> : null}
        {[...byProvince.entries()].map(([province, items]) => (
          <section key={province} className="mt-10">
            <h2 className="text-sm font-semibold text-amber-300">{province}</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {items.map((a) => (
                <li key={a.slug}>
                  <Link href={`/guides/${a.slug}`} className="block h-full rounded-xl border border-white/10 bg-white/[0.03] p-4 hover:border-amber-400/50 hover:bg-white/[0.06]">
                    <p className="font-semibold">{a.title}</p>
                    <p className="mt-1 line-clamp-2 text-sm text-neutral-400">{a.description}</p>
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
