import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ArrowRight, BadgeCheck, MapPin, ShieldCheck, Sun, Zap } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { Link } from "@/i18n/navigation";
import { PROVINCE_PAGES, provincePage, sizeOffers } from "@/lib/marketplace/province-pages";
import { marketDb } from "@/lib/marketplace/server";
import { publishedArticles } from "@/lib/content/articles";
import { PROGRAM, SUBSIDY_THB, TARIFF_THB_PER_KWH, YIELD_KWH_PER_KWP_YEAR } from "@/lib/subsidy/catalog";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; province: string }> };

const n = (v: number) => v.toLocaleString("en-US");
const dateTh = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("th-TH", { day: "numeric", month: "long", year: "numeric" });
const dateEn = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

function copy(locale: string, name: string, utility: "MEA" | "PEA") {
  const en = locale === "en";
  const util = utility === "MEA" ? (en ? "MEA (Metropolitan Electricity Authority)" : "การไฟฟ้านครหลวง (กฟน.)") : en ? "PEA (Provincial Electricity Authority)" : "การไฟฟ้าส่วนภูมิภาค (กฟภ.)";
  return en
    ? {
        util,
        title: `Rooftop solar in ${name}: prices and the ${n(SUBSIDY_THB)} THB subsidy`,
        description: `Solar installation in ${name} with verified installers. See package prices, the ${n(SUBSIDY_THB)} THB government subsidy, what you pay and how fast it pays back. Free quote in 2 minutes.`,
        eyebrow: `Solar in ${name}`,
        h1: `Install rooftop solar in ${name}. The state pays up to ${n(SUBSIDY_THB)} THB.`,
        lead: `Homes in ${name} are served by ${util}. JDSOLAR prepares your quote in two minutes and matches you with installers we have verified, so you can compare before you decide.`,
        cta: "Get my free quote",
        cta2: "See verified installers",
        priceTitle: `Package prices in ${name}`,
        priceNote: `Starting prices including VAT and installation. Savings assume about ${n(YIELD_KWH_PER_KWP_YEAR)} kWh per kWp a year at ${TARIFF_THB_PER_KWH} THB per kWh, with the power used at home. Your roof and usage change the result; the quote shows your own numbers.`,
        colSize: "System",
        colPrice: "Price from",
        colSubsidy: "State pays",
        colPays: "You pay",
        colSave: "Saves about",
        colPayback: "Pays back in",
        perMonth: "THB/month",
        years: "years",
        covered: "covered by the subsidy",
        stepsTitle: "How it works",
        steps: [
          ["Pin your roof", "Drop a pin on the satellite map and pick a system size. You see the price and the subsidy at once."],
          ["Get the quote", "Leave a name and a phone number. The full quote is ready immediately."],
          ["Compare installers", `Your job is posted without your phone number or address. Verified installers serving ${name} offer to take it.`],
          ["Install and claim", `The installer files the grid connection with ${utility} and helps you claim the subsidy.`],
        ],
        trustTitle: "Why JDSOLAR",
        trust: [
          ["Verified installers only", "We check company papers, the engineer's licence and identity before an installer can take a job."],
          [`${utility} registration shown`, `A badge appears only after we check the installer's registration number against the utility's public list.`],
          ["Reviews from real jobs", "Only customers of a finished installation can leave a review, once per job."],
        ],
        faqTitle: `Questions about solar in ${name}`,
        faq: [
          [`Which utility handles solar in ${name}?`, `${util}. Your installer files the connection request for you.`],
          ["Who can get the subsidy?", `Households installing ${PROGRAM.minKwp} to ${PROGRAM.maxKwp} kWp on a residential meter, once per person. It covers equipment and installation up to ${n(SUBSIDY_THB)} THB.`],
          ["Do I have to pay first?", `Under ${PROGRAM.directToVendorBelowKwp} kWp the state pays the installer directly and you pay only the difference. From ${PROGRAM.directToVendorBelowKwp} to ${PROGRAM.maxKwp} kWp you pay in full and the state refunds you by PromptPay. A programme loan at ${PROGRAM.loanRatePct}% a year over ${PROGRAM.loanYears} years is also available.`],
          ["Is there a deadline?", `The connection request must be filed by ${dateEn(PROGRAM.connectionRequestBy)} and the system connected by ${dateEn(PROGRAM.connectedBy)}.`],
        ],
        liveInstallers: "verified installers serve this province",
        liveJobs: "open jobs here in the last 30 days",
        others: "Other provinces",
        official: "Programme rules come from the official site",
      }
    : {
        util,
        title: `ติดโซลาร์เซลล์ ${name} ราคาเท่าไร รัฐช่วย ${n(SUBSIDY_THB)} บาท`,
        description: `ติดตั้งโซลาร์รูฟท็อปใน${name}กับช่างที่ผ่านการตรวจสอบ ดูราคาแพ็กเกจ เงินอุดหนุนรัฐ ${n(SUBSIDY_THB)} บาท ยอดที่ต้องจ่ายจริง และระยะคืนทุน ขอใบเสนอราคาฟรีใน 2 นาที`,
        eyebrow: `โซลาร์เซลล์ ${name}`,
        h1: `ติดโซลาร์รูฟท็อปใน${name} รัฐช่วยสูงสุด ${n(SUBSIDY_THB)} บาท`,
        lead: `บ้านใน${name}อยู่ในพื้นที่ของ${util} JDSOLAR ออกใบเสนอราคาให้ใน 2 นาที แล้วจับคู่กับช่างติดตั้งที่เราตรวจสอบแล้ว ให้คุณเปรียบเทียบก่อนตัดสินใจ`,
        cta: "ขอใบเสนอราคาฟรี",
        cta2: "ดูช่างที่ผ่านการยืนยัน",
        priceTitle: `ราคาแพ็กเกจโซลาร์ใน${name}`,
        priceNote: `ราคาเริ่มต้นรวม VAT และค่าติดตั้ง ค่าไฟที่ประหยัดคิดจากการผลิตราว ${n(YIELD_KWH_PER_KWP_YEAR)} หน่วยต่อ kWp ต่อปี ที่ค่าไฟ ${TARIFF_THB_PER_KWH} บาทต่อหน่วย และใช้ไฟที่ผลิตได้ในบ้าน ตัวเลขจริงขึ้นกับหลังคาและการใช้ไฟ ใบเสนอราคาจะคำนวณให้เฉพาะบ้านคุณ`,
        colSize: "ขนาดระบบ",
        colPrice: "ราคาเริ่มต้น",
        colSubsidy: "รัฐช่วย",
        colPays: "คุณจ่าย",
        colSave: "ประหยัดราว",
        colPayback: "คืนทุนใน",
        perMonth: "บาท/เดือน",
        years: "ปี",
        covered: "รัฐช่วยครบ",
        stepsTitle: "ขั้นตอน",
        steps: [
          ["ปักหมุดหลังคา", "ปักหมุดบนแผนที่ดาวเทียมแล้วเลือกขนาดระบบ เห็นราคาและเงินรัฐช่วยทันที"],
          ["รับใบเสนอราคา", "กรอกแค่ชื่อและเบอร์โทร ใบเสนอราคาฉบับเต็มพร้อมทันที"],
          ["เปรียบเทียบช่าง", `งานของคุณถูกโพสต์โดยไม่มีเบอร์โทรหรือที่อยู่ ช่างที่ผ่านการยืนยันและให้บริการใน${name}จะเสนอรับงาน`],
          ["ติดตั้งและรับสิทธิ์", `ช่างยื่นขอเชื่อมต่อกับ${utility === "MEA" ? "กฟน." : "กฟภ."}ให้ และช่วยดำเนินเรื่องรับเงินอุดหนุน`],
        ],
        trustTitle: "ทำไมต้อง JDSOLAR",
        trust: [
          ["เฉพาะช่างที่ตรวจสอบแล้ว", "เราตรวจเอกสารบริษัท ใบอนุญาตวิศวกร และตัวตน ก่อนให้ช่างรับงาน"],
          [`แสดงทะเบียน${utility === "MEA" ? "กฟน." : "กฟภ."}`, "ป้ายจะขึ้นก็ต่อเมื่อเราตรวจเลขทะเบียนของช่างกับรายชื่อทางการของการไฟฟ้าแล้ว"],
          ["รีวิวจากงานจริง", "เฉพาะลูกค้าที่ติดตั้งเสร็จแล้วจึงรีวิวได้ งานละหนึ่งครั้ง"],
        ],
        faqTitle: `คำถามเรื่องโซลาร์ใน${name}`,
        faq: [
          [`ติดโซลาร์ใน${name}ต้องติดต่อการไฟฟ้าไหน`, `${util} โดยช่างติดตั้งจะยื่นขอเชื่อมต่อให้คุณ`],
          ["ใครได้สิทธิ์เงินอุดหนุน", `ครัวเรือนที่ติดตั้ง ${PROGRAM.minKwp} ถึง ${PROGRAM.maxKwp} kWp บนมิเตอร์บ้านอยู่อาศัย คนละหนึ่งสิทธิ์ ครอบคลุมค่าอุปกรณ์และค่าติดตั้งสูงสุด ${n(SUBSIDY_THB)} บาท`],
          ["ต้องจ่ายเองก่อนไหม", `ระบบต่ำกว่า ${PROGRAM.directToVendorBelowKwp} kWp รัฐจ่ายให้ผู้ติดตั้งโดยตรง คุณจ่ายเฉพาะส่วนต่าง ส่วน ${PROGRAM.directToVendorBelowKwp} ถึง ${PROGRAM.maxKwp} kWp คุณจ่ายเต็มก่อนแล้วรัฐคืนผ่านพร้อมเพย์ และมีสินเชื่อโครงการดอกเบี้ย ${PROGRAM.loanRatePct}% ต่อปี ผ่อน ${PROGRAM.loanYears} ปี`],
          ["มีกำหนดเวลาไหม", `ต้องยื่นขอเชื่อมต่อภายใน ${dateTh(PROGRAM.connectionRequestBy)} และเชื่อมต่อให้เสร็จภายใน ${dateTh(PROGRAM.connectedBy)}`],
        ],
        liveInstallers: "ร้านช่างที่ยืนยันแล้วให้บริการจังหวัดนี้",
        liveJobs: "งานเปิดรับในจังหวัดนี้ช่วง 30 วัน",
        others: "จังหวัดอื่น",
        official: "เงื่อนไขโครงการอ้างอิงจากเว็บไซต์ทางการ",
      };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, province } = await params;
  const page = provincePage(province);
  if (!page) return {};
  const c = copy(locale, locale === "en" ? page.en : page.th, page.utility);
  const path = `/solar/${page.slug}`;
  return {
    title: c.title,
    description: c.description,
    alternates: { canonical: locale === "en" ? `/en${path}` : path, languages: { th: path, en: `/en${path}` } },
    openGraph: { title: c.title, description: c.description },
  };
}

/** Live proof for the province: how many verified installers serve it and how many jobs are open. */
async function liveCounts(provinceTh: string): Promise<{ installers: number; jobs: number }> {
  const db = marketDb();
  if (!db) return { installers: 0, jobs: 0 };
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [a, b] = await Promise.all([
    db.from("installers").select("id", { count: "exact", head: true }).eq("status", "verified").contains("service_provinces", [provinceTh]),
    db.from("market_leads").select("id", { count: "exact", head: true }).eq("status", "open").eq("on_job_board", true).eq("province", provinceTh).gte("created_at", since),
  ]);
  return { installers: a.count ?? 0, jobs: b.count ?? 0 };
}

export default async function ProvinceSolarPage({ params }: Props) {
  const { locale, province } = await params;
  const page = provincePage(province);
  if (!page) notFound();
  setRequestLocale(locale);
  const name = locale === "en" ? page.en : page.th;
  const c = copy(locale, name, page.utility);
  const offers = sizeOffers();
  const [live, guides] = await Promise.all([liveCounts(page.th), locale === "en" ? Promise.resolve([]) : publishedArticles({ province: page.th, limit: 10 })]);
  const quoteHref = `/subsidy?ref=prov-${page.slug}`;
  const card = "rounded-2xl border border-white/10 bg-white/[0.03] p-5";
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: c.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="flex-1">
        <section className="border-b border-white/10 bg-gradient-to-br from-amber-500/15 via-black to-black">
          <div className="mx-auto max-w-5xl px-4 pt-28 pb-12 sm:px-6">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300">
              <MapPin className="h-3.5 w-3.5" /> {c.eyebrow}
            </p>
            <h1 className="mt-4 max-w-3xl text-3xl leading-tight font-bold sm:text-5xl">{c.h1}</h1>
            <p className="mt-4 max-w-2xl text-neutral-300">{c.lead}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={quoteHref} className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-black hover:bg-amber-300">
                {c.cta} <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href={`/installers?province=${encodeURIComponent(page.th)}`} className="inline-flex items-center gap-2 rounded-full border border-white/20 px-6 py-3 text-sm font-semibold hover:bg-white/10">
                {c.cta2}
              </Link>
            </div>
            {(live.installers > 0 || live.jobs > 0) && (
              <dl className="mt-8 flex flex-wrap gap-6 text-sm text-neutral-300">
                {live.installers > 0 && (
                  <div>
                    <dt className="sr-only">{c.liveInstallers}</dt>
                    <dd>
                      <span className="text-2xl font-bold text-amber-300">{n(live.installers)}</span> {c.liveInstallers}
                    </dd>
                  </div>
                )}
                {live.jobs > 0 && (
                  <div>
                    <dt className="sr-only">{c.liveJobs}</dt>
                    <dd>
                      <span className="text-2xl font-bold text-amber-300">{n(live.jobs)}</span> {c.liveJobs}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-bold">{c.priceTitle}</h2>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-white/[0.04] text-xs text-neutral-400">
                <tr>
                  {[c.colSize, c.colPrice, c.colSubsidy, c.colPays, c.colSave, c.colPayback].map((h) => (
                    <th key={h} scope="col" className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {offers.map((o) => (
                  <tr key={o.kw}>
                    <th scope="row" className="px-4 py-4 text-base font-semibold whitespace-nowrap">
                      {o.kw} kW
                    </th>
                    <td className="px-4 py-4 whitespace-nowrap">{n(o.priceFrom)} ฿</td>
                    <td className="px-4 py-4 whitespace-nowrap text-emerald-300">-{n(o.subsidy)} ฿</td>
                    <td className="px-4 py-4 font-semibold whitespace-nowrap text-amber-300">{n(o.pays)} ฿</td>
                    <td className="px-4 py-4 whitespace-nowrap">
                      {n(o.monthlySaving)} {c.perMonth}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">{o.paybackYears > 0 ? `${o.paybackYears} ${c.years}` : c.covered}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-3xl text-xs leading-relaxed text-neutral-400">{c.priceNote}</p>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
          <h2 className="text-2xl font-bold">{c.stepsTitle}</h2>
          <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {c.steps.map(([title, body], i) => (
              <li key={title} className={card}>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-sm font-bold text-black">{i + 1}</span>
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-neutral-300">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
          <h2 className="text-2xl font-bold">{c.trustTitle}</h2>
          <ul className="mt-5 grid gap-4 sm:grid-cols-3">
            {c.trust.map(([title, body], i) => {
              const Icon = [ShieldCheck, BadgeCheck, Sun][i] ?? Zap;
              return (
                <li key={title} className={card}>
                  <Icon className="h-5 w-5 text-amber-300" />
                  <h3 className="mt-3 font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-neutral-300">{body}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
          <h2 className="text-2xl font-bold">{c.faqTitle}</h2>
          <dl className="mt-5 space-y-3">
            {c.faq.map(([q, a]) => (
              <div key={q} className={card}>
                <dt className="font-semibold">{q}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-neutral-300">{a}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-neutral-400">
            {c.official}:{" "}
            <a href={PROGRAM.officialUrl} target="_blank" rel="noopener noreferrer" className="underline hover:text-white">
              peoplesolar.pea.co.th
            </a>
          </p>
          <div className="mt-8">
            <Link href={quoteHref} className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-black hover:bg-amber-300">
              {c.cta} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-4 pb-12 sm:px-6">
          <div className="flex flex-col gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.05] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">{locale === "en" ? `Solar installer in ${name}?` : `เป็นช่างโซลาร์ใน${name}?`}</p>
              <p className="mt-1 text-sm text-neutral-300">
                {locale === "en"
                  ? `Join JDSOLAR free and get customers in ${name}: no lead fee, no commission during our launch.${live.jobs > 0 ? ` ${live.jobs} job(s) open here now.` : ""}`
                  : `สมัคร JDSOLAR ฟรี รับลูกค้าใน${name} ไม่มีค่าลีด ไม่มีค่าคอมมิชชันช่วงเปิดตัว${live.jobs > 0 ? ` ตอนนี้มีงานเปิดอยู่ ${live.jobs} งาน` : ""}`}
              </p>
            </div>
            <Link href="/partner/join" className="inline-flex shrink-0 items-center gap-2 rounded-full border border-emerald-400/50 px-5 py-2 text-sm font-semibold text-emerald-200 hover:bg-emerald-400/10">
              {locale === "en" ? "Join free" : "สมัครช่างฟรี"} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {guides.length ? (
          <section className="border-t border-white/10">
            <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
              <h2 className="text-lg font-semibold">คู่มือโซลาร์สำหรับ{page.th}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {guides.map((g) => (
                  <li key={g.slug}>
                    <Link href={`/guides/${g.slug}`} className="block h-full rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm hover:border-amber-400/50">
                      {g.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        <nav aria-label={c.others} className="border-t border-white/10">
          <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
            <h2 className="text-sm font-semibold text-neutral-300">{c.others}</h2>
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-neutral-400">
              {PROVINCE_PAGES.filter((p) => p.slug !== page.slug).map((p) => (
                <li key={p.slug}>
                  <Link href={`/solar/${p.slug}`} className="hover:text-white">
                    {locale === "en" ? p.en : p.th}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      </main>
      <MarketingFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd).replace(/</g, "\\u003c") }} />
    </div>
  );
}
