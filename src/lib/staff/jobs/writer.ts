import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { MARKET } from "@/lib/marketplace/config";
import { PROVINCE_PAGES, sizeOffers, type ProvincePage } from "@/lib/marketplace/province-pages";
import { PROGRAM, SUBSIDY_THB, TARIFF_THB_PER_KWH, YIELD_KWH_PER_KWP_YEAR } from "@/lib/subsidy/catalog";
import { askStructured, staffModel } from "../ai";
import { hoursAgo, logRun } from "../core";
import { conciergeSystem } from "../knowledge";

/**
 * Content writer: one search intent per article ("ติดโซลาร์ <จังหวัด> ราคา", "คืนทุนกี่ปี" ...),
 * written by the AI from the same catalog facts the site shows, then fact-checked by code:
 * every number in the article must appear in the facts, otherwise it stays a draft for a human.
 * Runs in the staff shift, a few articles a day, most valuable provinces first.
 */

export type Topic = { key: string; title: (p: ProvincePage) => string; angle: string };

export const TOPICS: Topic[] = [
  {
    key: "price",
    title: (p) => `ติดโซลาร์เซลล์${p.th} ราคาเท่าไหร่ พร้อมสิทธิ์รัฐช่วย 75,000 บาท`,
    angle: "Price guide: package prices by size, what the subsidy covers, what the homeowner actually pays, what changes the price.",
  },
  {
    key: "payback",
    title: (p) => `โซลาร์รูฟท็อป${p.th} คืนทุนกี่ปี คำนวณจากค่าไฟจริง`,
    angle: "Payback guide: how much a system produces, monthly savings, payback years with and without the subsidy, daytime vs evening use.",
  },
  {
    key: "subsidy",
    title: (p) => `ขั้นตอนขอสิทธิ์โซลาร์ภาคประชาชน 75,000 บาท ใน${p.th}`,
    angle: "Step-by-step subsidy guide: who is eligible, sizes, how the money flows by size, the loan, the deadlines, which utility handles this province.",
  },
  {
    key: "hybrid",
    title: (p) => `ออนกริด หรือ ไฮบริด แบบไหนเหมาะกับบ้านใน${p.th}`,
    angle: "On-grid vs hybrid with battery: who each suits, price difference, battery options, backup during outages.",
  },
  {
    key: "installer",
    title: (p) => `เลือกช่างติดตั้งโซลาร์${p.th} อย่างไรให้ได้งานดี ไม่โดนทิ้งงาน`,
    angle: "How to choose an installer: licences and utility registration to check, what a proper quote contains, warranties, reviews from real jobs, how JDSOLAR verifies installers.",
  },
];

const ArticleOut = z.object({
  title: z.string().describe("Thai SEO title, max 70 characters, contains the province name"),
  description: z.string().describe("Meta description in Thai, 120-155 characters"),
  sections: z
    .array(z.object({ h2: z.string(), paragraphs: z.array(z.string()).min(1).max(4) }))
    .min(4)
    .max(7),
  faq: z.array(z.object({ q: z.string(), a: z.string() })).min(3).max(6),
});
export type ArticleBody = z.infer<typeof ArticleOut>;

const WRITER_RULES = `

# Your job now: write a helpful Thai web article (not a chat reply)
- Audience: a homeowner in the given province searching Google. Natural, clear Thai. Short paragraphs (2-4 sentences). No markdown, no emoji, no links.
- Use ONLY numbers, prices, dates and rules from the FACTS above and in the province facts. Never invent a number, a brand, a statistic, a weather fact or a local claim. If a fact is not given, write around it without a number.
- Write the facts exactly as given (same figures). Thai number formatting with commas is fine.
- End with a section that tells the reader the next step: get a free quote on JDSOLAR (the quote form with the satellite roof map) and compare verified installers in their province.
- Do not mention competitors. Do not promise approval of the subsidy; the official site decides.`;

/* ------------------------------------------------------------------ fact check */

const NUM = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g;

export function numbersIn(text: string): number[] {
  return (text.match(NUM) ?? []).map((s) => Number(s.replace(/,/g, ""))).filter((n) => Number.isFinite(n));
}

/** Numbers in the article that are not in the facts (ignores small counts and years). */
export function unknownNumbers(article: ArticleBody, facts: string): number[] {
  const allowed = new Set(numbersIn(facts));
  const text = [article.title, article.description, ...article.sections.flatMap((s) => [s.h2, ...s.paragraphs]), ...article.faq.flatMap((f) => [f.q, f.a])].join("\n");
  const bad = new Set<number>();
  for (const n of numbersIn(text)) {
    if (n <= 12) continue; // counts, steps, months
    if ((n >= 2560 && n <= 2580) || (n >= 2020 && n <= 2040)) continue; // years
    if (allowed.has(n)) continue;
    bad.add(n);
  }
  return [...bad];
}

function provinceFacts(p: ProvincePage, installers: number): string {
  const rows = sizeOffers()
    .map(
      (o) =>
        `- ${o.kw} kW: price from ${o.priceFrom.toLocaleString("en-US")} THB, state pays ${o.subsidy.toLocaleString("en-US")} THB, homeowner pays ${o.pays.toLocaleString("en-US")} THB, saves about ${o.monthlySaving.toLocaleString("en-US")} THB/month, payback ${o.paybackYears} years`,
    )
    .join("\n");
  return `# Province facts
- Province: ${p.th} (${p.en})
- Grid utility: ${p.utility === "MEA" ? "การไฟฟ้านครหลวง (กฟน.)" : "การไฟฟ้าส่วนภูมิภาค (กฟภ.)"}
- Verified JDSOLAR installers serving this province right now: ${installers > 0 ? installers : "none yet (say the team matches the nearest verified installers)"}
- Package math (cheapest package per size, power used at home, ${YIELD_KWH_PER_KWP_YEAR} kWh per kWp a year, ${TARIFF_THB_PER_KWH} THB per kWh):
${rows}
- Subsidy cap ${SUBSIDY_THB} THB, sizes ${PROGRAM.minKwp}-${PROGRAM.maxKwp} kWp, loan ${PROGRAM.loanRatePct}% for ${PROGRAM.loanYears} years.
- Each job goes to at most ${MARKET.maxInstallersPerLead} verified installers.`;
}

/* ------------------------------------------------------------------ planning */

/** Provinces with demand or supply first (leads + installers), then Bangkok and the list order. */
async function provinceOrder(db: SupabaseClient): Promise<ProvincePage[]> {
  const [{ data: leads }, { data: inst }] = await Promise.all([
    db.from("market_leads").select("province").not("province", "is", null).limit(5000),
    db.from("installers").select("province, service_provinces").eq("status", "verified").limit(2000),
  ]);
  const score = new Map<string, number>();
  for (const l of leads ?? []) score.set(l.province as string, (score.get(l.province as string) ?? 0) + 1);
  for (const i of inst ?? []) {
    for (const p of new Set([i.province as string, ...((i.service_provinces as string[]) ?? [])])) score.set(p, (score.get(p) ?? 0) + 3);
  }
  return PROVINCE_PAGES.map((p, idx) => ({ p, s: (score.get(p.th) ?? 0) * 1000 - idx })).sort((a, b) => b.s - a.s).map((x) => x.p);
}

export const articleSlug = (topic: string, p: ProvincePage) => `${topic}-${p.slug}`;

async function installersIn(db: SupabaseClient, p: ProvincePage): Promise<number> {
  const { count } = await db
    .from("installers")
    .select("id", { count: "exact", head: true })
    .eq("status", "verified")
    .contains("service_provinces", [p.th]);
  return count ?? 0;
}

/** Write one article for (topic, province). Returns its status. */
export async function writeArticle(db: SupabaseClient, topic: Topic, p: ProvincePage): Promise<"published" | "draft" | "failed"> {
  const facts = provinceFacts(p, await installersIn(db, p));
  const system = conciergeSystem() + WRITER_RULES;
  const out = await askStructured({
    system,
    content: `${facts}\n\nWorking title: ${topic.title(p)}\nAngle: ${topic.angle}`,
    schema: ArticleOut,
    effort: "medium",
    maxTokens: 6000,
  });
  if (!out) return "failed";
  const art = out.data;
  const bad = unknownNumbers(art, system + facts);
  const autoPublish = process.env.SEO_AUTO_PUBLISH !== "0";
  const status = bad.length === 0 && autoPublish ? "published" : "draft";
  const now = new Date().toISOString();
  const { error } = await db.from("seo_articles").upsert(
    {
      slug: articleSlug(topic.key, p),
      locale: "th",
      topic: topic.key,
      province: p.th,
      title: art.title.slice(0, 120),
      description: art.description.slice(0, 200),
      body: art.sections,
      faq: art.faq,
      status,
      check_note: bad.length ? `ตัวเลขที่ไม่มีในข้อมูลอ้างอิง: ${bad.join(", ")}` : null,
      model: staffModel(),
      published_at: status === "published" ? now : null,
      updated_at: now,
    },
    { onConflict: "slug" },
  );
  if (error) {
    console.error("[writer] save:", error.message);
    return "failed";
  }
  await logRun(db, {
    staff: "scout",
    job: "write_article",
    mode: "ai",
    summary: `${status === "published" ? "เผยแพร่" : "ร่าง (รอตรวจ)"}บทความ: ${art.title.slice(0, 80)}`,
    details: { slug: articleSlug(topic.key, p), unknownNumbers: bad },
  });
  return status;
}

/** Shift job: write up to SEO_ARTICLES_PER_DAY new articles a day (default 3). */
export async function writeArticles(db: SupabaseClient, force = 0): Promise<number> {
  const perDay = Math.max(0, Number(process.env.SEO_ARTICLES_PER_DAY ?? 3));
  const { count: today } = await db.from("seo_articles").select("id", { count: "exact", head: true }).gte("created_at", hoursAgo(24));
  const room = force > 0 ? force : Math.max(0, perDay - (today ?? 0));
  if (room === 0) return 0;
  const { data: existing } = await db.from("seo_articles").select("slug").limit(5000);
  const have = new Set((existing ?? []).map((r) => r.slug as string));
  const order = await provinceOrder(db);
  let written = 0;
  // Province-major: finish the best provinces' topics before moving on.
  outer: for (const p of order) {
    for (const t of TOPICS) {
      if (written >= room) break outer;
      if (have.has(articleSlug(t.key, p))) continue;
      const r = await writeArticle(db, t, p);
      if (r === "failed") break outer; // AI off or failing: try again next shift
      written++;
    }
  }
  return written;
}
