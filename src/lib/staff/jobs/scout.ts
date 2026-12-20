import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { MARKET, scrubContacts } from "@/lib/marketplace/config";
import { aiEnabled, researchWithSearch } from "../ai";
import { hoursAgo, logRun, openTask } from "../core";

/**
 * The scout looks for demand and supply on the public web so the marketplace does not depend only on
 * people finding the quote form:
 *   business       companies and organisations that could install solar (B2B): most of the effort,
 *                  because their contact channels are public and their systems are large
 *   consumer_post  fresh public posts from people choosing an installer right now
 *   installer      solar installation businesses worth inviting to register
 * Every run is one focused "play" (see PLAYS) in one area.
 *
 * Privacy (Thailand PDPA). The scout never builds a contact list of private individuals:
 * for consumer posts it keeps the link and the topic only; for businesses it keeps contact details the
 * business itself publishes, minus mobile numbers and personal mailboxes (dropped in code below,
 * whatever the model returns). It only reads what a search engine shows publicly, and it never contacts
 * anyone: every find waits in /dashboard/staff/prospects for an admin.
 */

export const PROSPECT_KINDS = ["consumer_post", "business", "installer"] as const;
export type ProspectKind = (typeof PROSPECT_KINDS)[number];

/** Minimum hours between automatic scouting runs (each run is one play in one area). SCOUT_EVERY_HOURS overrides. */
// Free launch: search more often (installer hunts alternate with the other plays).
const EVERY_HOURS = Math.max(1, Number(process.env.SCOUT_EVERY_HOURS) || (MARKET.freeLaunch ? 3 : 6));
const MAX_PER_RUN = 6;
/** Finds scored below this never reach the queue. */
export const MIN_FIT_SCORE = 60;
/** A person's post older than this is a dead lead: they have already chosen someone. */
export const MAX_POST_AGE_DAYS = 45;
/** A news item (expansion, new estate) older than this is no longer a trigger. */
export const MAX_NEWS_AGE_DAYS = 150;

const DEFAULT_AREAS = ["กรุงเทพมหานคร", "นนทบุรี", "ปทุมธานี", "สมุทรปราการ", "ชลบุรี", "ระยอง", "เชียงใหม่", "นครราชสีมา", "ขอนแก่น", "ภูเก็ต", "สงขลา"];

/** Areas to prospect in: SCOUT_PROVINCES (comma separated) or a default list of large markets. */
export function scoutAreas(): string[] {
  const fromEnv = (process.env.SCOUT_PROVINCES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return fromEnv.length > 0 ? fromEnv : DEFAULT_AREAS;
}

const Found = z.object({
  prospects: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      summary: z.string(),
      province: z.string().nullable().optional(),
      business_name: z.string().nullable().optional(),
      business_phone: z.string().nullable().optional(),
      business_email: z.string().nullable().optional(),
      business_website: z.string().nullable().optional(),
      posted_on: z.string().nullable().optional(),
      est_kw: z.number().nullable().optional(),
      evidence: z.string(),
      fit_score: z.number(),
      reason: z.string(),
      draft_message: z.string(),
    }),
  ),
});
type FoundItem = z.infer<typeof Found>["prospects"][number];

const nullableString = { type: ["string", "null"] as const };
const REPORT_SCHEMA = {
  type: "object" as const,
  additionalProperties: false,
  required: ["prospects"],
  properties: {
    prospects: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["url", "title", "summary", "evidence", "fit_score", "reason", "draft_message"],
        properties: {
          url: { type: "string", description: "Exact public URL of the page, as returned by search." },
          title: { type: "string", description: "Short Thai title of the opportunity. No personal names." },
          summary: { type: "string", description: "One or two Thai sentences on what the page shows. No personal names or contact details of individuals." },
          province: { ...nullableString, description: "Thai province name in Thai, if known." },
          business_name: nullableString,
          business_phone: { ...nullableString, description: "Publicly listed business switchboard number only." },
          business_email: { ...nullableString, description: "Publicly listed business mailbox only." },
          business_website: nullableString,
          posted_on: { ...nullableString, description: "Date the post or news item was published, YYYY-MM-DD, exactly as the page shows it. Null when the page shows no date. Never guess." },
          est_kw: { type: ["integer", "null"], description: "Businesses only: rough rooftop system size in kW the site could host, from roof or building size. Null when you cannot tell." },
          evidence: { type: "string", description: "One Thai sentence stating the concrete fact on the page that makes this a lead (what was asked, what the business does, what was announced). No personal names." },
          fit_score: { type: "integer", description: "0 to 100, using the scoring guide in the instructions. Be strict: most pages score under 60." },
          reason: { type: "string", description: "One Thai sentence: why this is worth the owner's time." },
          draft_message: { type: "string", description: "Short polite Thai invitation the owner could post or send. No links, no prices, no promises." },
        },
      },
    },
  },
};

const RULES = `Rules that always apply:
- Use only pages a search engine shows publicly. Skip anything behind a login, closed groups and private profiles.
- Never report the name, phone number, e-mail, LINE ID or profile link of a private individual. For a person's post, report the page link and the topic only.
- For a business, report only contact details the business itself publishes for the public. Leave a field null when unsure.
- Open the page before you report it. Report real pages you found in this search. Never invent a URL, a business, a date or a contact detail.
- The owner's time is the scarce thing. A short list of strong leads is the goal; an empty list is a valid answer. Leave out anything you would score under ${MIN_FIT_SCORE}.
- Skip pages that are advertising by a solar company or by another solar marketplace, and skip organisations that already show a solar rooftop.
- Write title, summary, evidence, reason and draft_message in Thai. draft_message is a short, polite invitation with no links, no prices and no promises: the owner adds the link.
- When you are done, call save_prospects exactly once with everything you found (at most ${MAX_PER_RUN}).`;

const BUSINESS_SCORING = `Scoring guide for fit_score (add up, cap at 100):
- Runs mostly in daytime with heavy electricity use (machines, cooling, air conditioning): up to 35
- Owns a large unshaded roof or building you can see or infer from the page: up to 25
- No sign of an existing solar system: up to 10
- A decision-maker can be reached through a published switchboard, role mailbox or contact form: up to 20
- A recent trigger (expansion, new building, public statement about energy cost or carbon): up to 10
A business with no published contact channel is useless to the owner: do not report it.`;

const BUSINESS_INTRO = `You are the prospecting scout of JDSOLAR, a Thai marketplace that matches customers with verified rooftop-solar installers. The owner will contact each organisation through its published business channel and offer a free savings estimate, so every lead must be a real, reachable organisation in the target area.
Report the organisation's own website or its public business listing, with business_name, its published switchboard number, role mailbox and website, and est_kw when the roof or building size lets you estimate it (about 1 kW per 6 square metres of usable roof).`;

/**
 * A play is one focused search brief. Rotating plays, rather than three broad kinds, is what keeps the
 * queue worth reading: most plays target businesses, whose contact channels are public and whose
 * systems are large, and only one looks at individuals' posts, with a hard freshness limit.
 */
export type Play = {
  id: string;
  kind: ProspectKind;
  th: string;
  /** Finds must carry a date no older than this many days. Undefined: no date needed. */
  maxAgeDays?: number;
  system: string;
};

export const PLAYS: Play[] = [
  {
    id: "factory",
    kind: "business",
    th: "โรงงานและโกดัง",
    system: `${BUSINESS_INTRO}
This search: factories, workshops and warehouses in the target area, especially in industrial estates and industrial zones. Good signs: production in daytime shifts, machining, plastics, food, packaging, textiles, auto parts, large single-storey metal-roofed buildings. Company directories of industrial estates and the organisation's own site are good sources.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "cold_chain",
    kind: "business",
    th: "ห้องเย็น โรงน้ำแข็ง และแปรรูปอาหาร",
    system: `${BUSINESS_INTRO}
This search: cold storage, ice plants, frozen food and seafood processing, dairies, and distribution centres with refrigeration in the target area. These run compressors all day and have the fastest payback from solar.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "hospitality",
    kind: "business",
    th: "โรงแรม รีสอร์ต และอพาร์ตเมนต์",
    system: `${BUSINESS_INTRO}
This search: independent hotels, resorts, serviced apartments and dormitories in the target area with their own buildings (not units inside someone else's tower). Good signs: many rooms, pools, laundry, large low-rise roofs or covered parking. Skip international chains whose energy decisions are made at a head office abroad.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "institution",
    kind: "business",
    th: "โรงเรียนเอกชน โรงพยาบาล และคลินิก",
    system: `${BUSINESS_INTRO}
This search: private schools, international schools, private universities and colleges, private hospitals and large clinics in the target area. They use air conditioning through the day and own their roofs. Skip state schools and state hospitals, whose purchasing goes through government procurement.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "retail",
    kind: "business",
    th: "โชว์รูม ห้างท้องถิ่น และร้านหลังคาใหญ่",
    system: `${BUSINESS_INTRO}
This search: locally owned businesses with large roofs and long daytime opening hours in the target area: car showrooms and service centres, building-material stores, local supermarkets and wholesale stores, furniture stores, petrol stations with shops, markets with a juristic owner. Skip branches of national chains.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "trigger",
    kind: "business",
    th: "ธุรกิจที่เพิ่งประกาศขยายหรือลดค่าไฟ",
    maxAgeDays: MAX_NEWS_AGE_DAYS,
    system: `${BUSINESS_INTRO}
This search: news from the last few months about organisations in the target area that just created a reason to buy solar now: a new factory or warehouse, an expansion, a new housing estate or condominium launched by a developer (the developer or the juristic person is the lead, for solar on the clubhouse and common areas or as an option for buyers), or a public statement about electricity cost, net-zero or carbon targets. Report the news page as url, put its publication date in posted_on, and add the organisation's own published contact details. Items without a visible publication date are not leads for this search.
${BUSINESS_SCORING}
${RULES}`,
  },
  {
    id: "fresh_post",
    kind: "consumer_post",
    th: "โพสต์ใหม่ของคนที่กำลังหาช่างติดโซลาร์",
    maxAgeDays: MAX_POST_AGE_DAYS,
    system: `You are the prospecting scout of JDSOLAR, a Thai marketplace that matches households with verified rooftop-solar installers and helps them use the government's 75,000 THB "โซลาร์ภาคประชาชน" subsidy.
Find public posts and questions written in the last ${MAX_POST_AGE_DAYS} days by someone in the target area who is deciding about rooftop solar at home right now: asking for prices, asking which installer to use, asking how to get the subsidy. Good places are public forums and Q&A boards (for example Pantip) and public comment threads. Add the current month and year to your searches. The owner will open each link and reply in public with an invitation to get a free quote.
An old post is a dead lead. Put the post's date in posted_on exactly as the page shows it; a post with no visible date, or older than ${MAX_POST_AGE_DAYS} days, must be left out. Also leave out posts where the person has clearly already chosen an installer.
Scoring guide for fit_score (add up, cap at 100): asks for an installer or a quote: up to 40; names the area and it is the target area: up to 20; posted in the last 14 days: up to 25 (15 to 45 days: up to 10); few or no replies from other sellers yet: up to 15.
business_* fields and est_kw must be null for these.
${RULES}`,
  },
  {
    id: "installer",
    kind: "installer",
    th: "ร้านช่างที่ควรชวนมาสมัคร",
    system: `You are the recruiting scout of JDSOLAR, a Thai marketplace that sends rooftop-solar jobs to verified installers. Installers register, are verified, and ${MARKET.freeLaunch ? "during the launch take jobs for free (no lead fee, no commission)" : "pay a fee per job they take"}.
Find solar installation businesses that serve the target area and would be worth inviting to register: installers with their own website or public business page, photos of finished projects, PEA or MEA registered vendors, companies with licensed engineers. Skip large national brands that only sell their own packages, and skip anything that looks like a private individual.
Report the business's own website or public business listing, with business_name and its published switchboard number, role mailbox and website. est_kw must be null.
Scoring guide for fit_score (add up, cap at 100): shows real finished projects: up to 30; states PEA or MEA vendor registration or licensed engineers: up to 30; clearly serves the target area: up to 20; reachable through a published business channel: up to 20.
${RULES}`,
  },
];

export const PLAY_TH: Record<string, string> = Object.fromEntries(PLAYS.map((p) => [p.id, p.th]));

/** Same page, same key: drop the fragment, tracking parameters, "www." and a trailing slash. */
export function urlKey(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|igsh)/i.test(k)) u.searchParams.delete(k);
    const path = u.pathname.replace(/\/+$/, "");
    const q = u.searchParams.toString();
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${path}${q ? `?${q}` : ""}`.slice(0, 500);
  } catch {
    return null;
  }
}

const PERSONAL_MAIL = /@(gmail|hotmail|outlook|yahoo|live|icloud|me|msn|ymail|windowslive|proton|protonmail)\./i;

/** Keep a business phone only when it is not a mobile number (Thai mobiles start 06, 08, 09). */
export function businessPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+66")) d = `0${d.slice(3)}`;
  else if (d.startsWith("66") && d.length >= 10) d = `0${d.slice(2)}`;
  if (/^1\d{3}$/.test(d)) return d; // four-digit call centre
  if (!/^0\d{8,9}$/.test(d)) return null;
  if (/^0[689]/.test(d)) return null;
  return d;
}

/** Keep a mailbox only when it is on a business domain, not a personal mail provider. */
export function businessEmail(raw: string | null | undefined): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(e)) return null;
  return PERSONAL_MAIL.test(e) ? null : e;
}

function website(raw: string | null | undefined): string | null {
  const key = raw ? urlKey(/^https?:/i.test(raw) ? raw : `https://${raw}`) : null;
  return key ? `https://${key.split("/")[0]}` : null;
}

/** Parses a YYYY-MM-DD date the model copied from the page. Null when missing or not a real date. */
export function pageDate(raw: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec((raw ?? "").trim());
  if (!m) return null;
  let year = Number(m[1]);
  if (year > 2400) year -= 543; // Buddhist era
  const iso = `${year}-${m[2]}-${m[3]}`;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) ? null : iso;
}

export type DropReason = "invalid" | "weak" | "stale" | "undated" | "no_contact";

/**
 * What is stored for one find, after the privacy rules and the quality gates are applied in code.
 * The gates do not trust the model: a weak score, a post past its age limit (or with no date), or a
 * business nobody can reach is dropped here whatever the model says.
 */
export function toRow(play: Play, f: FoundItem, today = new Date()): { row: ProspectRow } | { drop: DropReason } {
  const kind = play.kind;
  const key = urlKey(f.url);
  if (!key || !f.title.trim() || !f.summary.trim()) return { drop: "invalid" };
  const fit = Math.max(0, Math.min(100, Math.round(f.fit_score)));
  if (fit < MIN_FIT_SCORE) return { drop: "weak" };

  const posted = pageDate(f.posted_on);
  if (play.maxAgeDays !== undefined) {
    if (!posted) return { drop: "undated" };
    const ageDays = (today.getTime() - Date.parse(`${posted}T00:00:00Z`)) / 86_400_000;
    if (ageDays > play.maxAgeDays || ageDays < -2) return { drop: "stale" };
  }

  const isBusiness = kind !== "consumer_post";
  const phone = isBusiness ? businessPhone(f.business_phone) : null;
  const email = isBusiness ? businessEmail(f.business_email) : null;
  const web = isBusiness ? website(f.business_website) : null;
  if (isBusiness && !phone && !email && !web) return { drop: "no_contact" };

  // Individuals' posts: scrub anything that looks like a contact detail from the free text too.
  const text = (s: string, max: number) => (isBusiness ? s : scrubContacts(s)).trim().slice(0, max);
  const kw = kind === "business" && typeof f.est_kw === "number" && f.est_kw >= 3 && f.est_kw <= 5000 ? Math.round(f.est_kw) : null;
  return {
    row: {
      kind,
      segment: play.id,
      source_url: f.url.trim().slice(0, 1000),
      url_key: key,
      source_site: key.split("/")[0],
      title: text(f.title, 160),
      summary: text(f.summary, 600),
      evidence: text(f.evidence ?? "", 400) || null,
      posted_on: posted,
      est_kw: kw,
      province: f.province?.trim().slice(0, 60) || null,
      business_name: isBusiness ? f.business_name?.trim().slice(0, 160) || null : null,
      business_phone: phone,
      business_email: email,
      business_website: web,
      fit_score: fit,
      reason: text(f.reason, 300),
      draft_message: scrubContacts(f.draft_message).trim().slice(0, 800),
    },
  };
}

export type ProspectRow = {
  kind: ProspectKind;
  segment: string;
  source_url: string;
  url_key: string;
  source_site: string;
  title: string;
  summary: string;
  evidence: string | null;
  posted_on: string | null;
  est_kw: number | null;
  province: string | null;
  business_name: string | null;
  business_phone: string | null;
  business_email: string | null;
  business_website: string | null;
  fit_score: number;
  reason: string;
  draft_message: string;
};

export type ScoutResult = { play: string; kind: ProspectKind; area: string; found: number; added: number; dropped: number } | null;

/**
 * One scouting run: one kind of prospect in one area. Runs at most every EVERY_HOURS unless forced
 * ("run now"). Needs AI mode: there is no rule-based way to search the web.
 */
export async function scout(db: SupabaseClient, force = false): Promise<ScoutResult> {
  if (!aiEnabled()) {
    if (force) {
      await logRun(db, {
        staff: "scout",
        job: "prospect",
        status: "error",
        summary: "ยังออกหาลีดไม่ได้ ต้องตั้ง ANTHROPIC_API_KEY หรือ OPENAI_API_KEY ก่อน เพราะการค้นเว็บต้องใช้ AI",
      });
    }
    return null;
  }
  const { data: past } = await db
    .from("staff_runs")
    .select("created_at, details")
    .eq("staff", "scout")
    .eq("job", "prospect")
    .order("created_at", { ascending: false })
    .limit(60);
  const runs = (past ?? []) as { created_at: string; details: { play?: string; area?: string } }[];
  if (!force && runs[0] && runs[0].created_at > hoursAgo(EVERY_HOURS)) return null;

  // Rotate: the play run longest ago, then the area searched longest ago for that play.
  const lastAt = (pred: (d: { play?: string; area?: string }) => boolean) => runs.find((r) => pred(r.details ?? {}))?.created_at ?? "";
  // Free launch: recruiting installers is the bottleneck, so every other run hunts for installers.
  const rotated = [...PLAYS].sort((a, b) => lastAt((d) => d.play === a.id).localeCompare(lastAt((d) => d.play === b.id)))[0];
  const play = MARKET.freeLaunch && runs[0]?.details?.play !== "installer" ? PLAYS.find((p) => p.id === "installer")! : rotated;
  const kind = play.kind;
  const area = [...scoutAreas()].sort((a, b) =>
    lastAt((d) => d.play === play.id && d.area === a).localeCompare(lastAt((d) => d.play === play.id && d.area === b)),
  )[0];
  const details = { play: play.id, kind, area };

  const res = await researchWithSearch({
    system: play.system,
    content: `Target area: จังหวัด${area}, Thailand.\nToday is ${new Date().toISOString().slice(0, 10)}.\nSearch in Thai (and English where useful), open the promising pages to confirm them, then call save_prospects.`,
    toolName: "save_prospects",
    toolDescription: "Hand the finished list of prospects to the owner's review queue. Call exactly once, at the end.",
    inputSchema: REPORT_SCHEMA,
    schema: Found,
    maxSearches: 10,
  });
  if (!res) {
    await logRun(db, { staff: "scout", job: "prospect", status: "error", mode: "ai", summary: `ค้นหา${play.th}ใน${area}ไม่สำเร็จ จะลองใหม่รอบหน้า`, details });
    return { ...details, found: 0, added: 0, dropped: 0 };
  }

  const rows = new Map<string, ProspectRow>();
  const drops: Partial<Record<DropReason, number>> = {};
  for (const f of res.data.prospects.slice(0, MAX_PER_RUN)) {
    const r = toRow(play, f);
    if ("drop" in r) drops[r.drop] = (drops[r.drop] ?? 0) + 1;
    else if (!rows.has(r.row.url_key)) rows.set(r.row.url_key, r.row);
  }
  // The same organisation found again through another page is not a new lead.
  const sites = [...new Set([...rows.values()].map((r) => r.business_website).filter((w): w is string => Boolean(w)))];
  if (sites.length > 0) {
    const { data: known } = await db.from("prospects").select("business_website").in("business_website", sites);
    const seen = new Set((known ?? []).map((k) => k.business_website as string));
    for (const [key, r] of rows) if (r.business_website && seen.has(r.business_website)) rows.delete(key);
  }
  const dropped = Object.values(drops).reduce((a, b) => a + (b ?? 0), 0);

  let added = 0;
  if (rows.size > 0) {
    const { data, error } = await db
      .from("prospects")
      .upsert([...rows.values()], { onConflict: "url_key", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(error.message);
    added = (data ?? []).length;
  }
  const cut = dropped > 0 ? ` (คัดออก ${dropped} รายการที่เก่า คะแนนต่ำ หรือไม่มีช่องทางติดต่อ)` : "";
  await logRun(db, {
    staff: "scout",
    job: "prospect",
    summary: added > 0 ? `พบ${play.th}ใหม่ ${added} รายการใน${area} รอคุณตรวจ${cut}` : `ค้นหา${play.th}ใน${area}แล้ว ไม่พบรายการที่ผ่านเกณฑ์${cut}`,
    details: { ...details, found: rows.size, added, dropped: drops },
    usage: res.usage,
  });
  if (added > 0) {
    await openTask(db, {
      staff: "scout",
      kind: "review_prospects",
      title: `มีรายชื่อเป้าหมายใหม่ ${added} รายการ (${play.th}, ${area})`,
      body: "เปิดดูแหล่งที่มา แล้วเลือกว่าจะติดต่อหรือข้าม ระบบไม่ติดต่อใครแทนคุณ",
      priority: 3,
      dedupeKey: `review_prospects:${new Date().toISOString().slice(0, 13)}:${play.id}`,
    });
  }
  return { ...details, found: rows.size, added, dropped };
}
