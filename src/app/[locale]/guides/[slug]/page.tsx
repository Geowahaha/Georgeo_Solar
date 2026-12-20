import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ArrowRight, BadgeCheck, MessageCircle } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { publishedArticle, publishedArticles } from "@/lib/content/articles";
import { PROVINCE_PAGES } from "@/lib/marketplace/province-pages";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const a = await publishedArticle(slug);
  if (!a) return {};
  return {
    title: a.title,
    description: a.description,
    alternates: { canonical: `/guides/${a.slug}` },
    openGraph: { title: a.title, description: a.description, type: "article", publishedTime: a.published_at, modifiedTime: a.updated_at },
  };
}

const dateTh = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bangkok" });

export default async function GuidePage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const a = await publishedArticle(slug);
  if (!a) notFound();
  const prov = PROVINCE_PAGES.find((p) => p.th === a.province);
  const related = a.province ? (await publishedArticles({ province: a.province, limit: 10 })).filter((r) => r.slug !== a.slug) : [];
  const lineUrl = process.env.NEXT_PUBLIC_LINE_OA_URL;
  const base = process.env.NEXT_PUBLIC_SITE_URL || "";
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: a.title,
      description: a.description,
      datePublished: a.published_at,
      dateModified: a.updated_at,
      inLanguage: "th",
      mainEntityOfPage: `${base}/guides/${a.slug}`,
      publisher: { "@type": "Organization", name: "JDSOLAR" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: a.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];

  const Cta = () => (
    <div className="my-10 rounded-2xl border border-amber-400/30 bg-amber-400/[0.06] p-6">
      <p className="text-lg font-semibold">ดูราคาบ้านคุณใน 2 นาที รัฐช่วยสูงสุด 75,000 บาท</p>
      <p className="mt-1 text-sm text-neutral-300">ปักหมุดหลังคาบนแผนที่ดาวเทียม เลือกขนาด แล้วเปรียบเทียบช่างที่ผ่านการยืนยันในพื้นที่ ฟรี ไม่มีข้อผูกมัด</p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/subsidy" className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-2.5 text-sm font-semibold text-black hover:bg-amber-300">
          ขอใบเสนอราคาฟรี <ArrowRight className="h-4 w-4" />
        </Link>
        {prov ? (
          <Link href={`/solar/${prov.slug}`} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-sm hover:border-amber-400/60">
            <BadgeCheck className="h-4 w-4 text-amber-300" /> ช่างใน{prov.th}
          </Link>
        ) : null}
        {lineUrl ? (
          <a href={lineUrl} className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 px-5 py-2.5 text-sm text-emerald-200 hover:border-emerald-300">
            <MessageCircle className="h-4 w-4" /> ถามใน LINE
          </a>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-28 pb-16 sm:px-6">
        <nav className="text-xs text-neutral-500">
          <Link href="/guides" className="hover:text-amber-300">คู่มือโซลาร์</Link>
          {prov ? (
            <>
              {" / "}
              <Link href={`/solar/${prov.slug}`} className="hover:text-amber-300">{prov.th}</Link>
            </>
          ) : null}
        </nav>
        <h1 className="mt-3 text-3xl leading-tight font-bold sm:text-4xl">{a.title}</h1>
        <p className="mt-3 text-neutral-300">{a.description}</p>
        <p className="mt-2 text-xs text-neutral-500">อัปเดต {dateTh(a.updated_at)} · ตัวเลขอ้างอิงจากราคาแพ็กเกจและกติกาโครงการที่แสดงบน JDSOLAR</p>
        <article className="mt-8 space-y-8">
          {a.body.map((s, i) => (
            <section key={i}>
              <h2 className="text-xl font-semibold text-amber-200">{s.h2}</h2>
              {s.paragraphs.map((p, j) => (
                <p key={j} className="mt-3 leading-relaxed text-neutral-200">{p}</p>
              ))}
              {i === 1 ? <Cta /> : null}
            </section>
          ))}
        </article>
        {a.faq.length ? (
          <section className="mt-12">
            <h2 className="text-xl font-semibold">คำถามที่พบบ่อย</h2>
            <div className="mt-4 divide-y divide-white/10 rounded-2xl border border-white/10">
              {a.faq.map((f, i) => (
                <details key={i} className="group p-4">
                  <summary className="cursor-pointer font-medium">{f.q}</summary>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-300">{f.a}</p>
                </details>
              ))}
            </div>
          </section>
        ) : null}
        <Cta />
        {related.length ? (
          <section>
            <h2 className="text-sm font-semibold text-amber-300">อ่านต่อ: {a.province}</h2>
            <ul className="mt-3 space-y-2">
              {related.map((r) => (
                <li key={r.slug}>
                  <Link href={`/guides/${r.slug}`} className="text-sm text-neutral-200 underline decoration-white/20 hover:text-amber-300">{r.title}</Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
      <MarketingFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
    </div>
  );
}
