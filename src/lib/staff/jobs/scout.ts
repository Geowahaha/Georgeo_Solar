import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { scrubContacts } from "@/lib/marketplace/config";
import { aiEnabled, researchWithSearch } from "../ai";
import { hoursAgo, logRun, openTask } from "../core";

/**
 * The scout looks for demand and supply on the public web so the marketplace does not depend only on
 * people finding the quote form:
 *   consumer_post  public posts and questions from people thinking about rooftop solar
 *   business       companies and organisations that could install solar (B2B)
 *   installer      solar installation businesses worth inviting to register
 *
 * Privacy (Thailand PDPA). The scout never builds a contact list of private individuals:
 * for consumer posts it keeps the link and the topic only; for businesses it keeps contact details the
 * business itself publishes, minus mobile numbers and personal mailboxes (dropped in code below,
 * whatever the model returns). It only reads what a search engine shows publicly, and it never contacts
 * anyone: every find waits in /dashboard/staff/prospects for an admin.
 */

export const PROSPECT_KINDS = ["consumer_post", "business", "installer"] as const;
export type ProspectKind = (typeof PROSPECT_KINDS)[number];

/** Minimum hours between automatic scouting runs (each run covers one kind in one area). */
const EVERY_HOURS = 8;
const MAX_PER_RUN = 8;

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
        required: ["url", "title", "summary", "fit_score", "reason", "draft_message"],
        properties: {
          url: { type: "string", description: "Exact public URL of the page, as returned by search." },
          title: { type: "string", description: "Short Thai title of the opportunity. No personal names." },
          summary: { type: "string", description: "One or two Thai sentences on what the page shows. No personal names or contact details of individuals." },
          province: { ...nullableString, description: "Thai province name in Thai, if known." },
          business_name: nullableString,
          business_phone: { ...nullableString, description: "Publicly listed business switchboard number only." },
          business_email: { ...nullableString, description: "Publicly listed business mailbox only." },
          business_website: nullableString,
          fit_score: { type: "integer", description: "0 to 100: how likely this turns into a job or a good installer." },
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
- Report real pages you found in this search. Never invent a URL, a business or a contact detail. Fewer true results beat more doubtful ones; an empty list is a valid answer.
- Prefer results from the last 12 months. Skip pages that are plainly advertising by another solar marketplace.
- Write title, summary, reason and draft_message in Thai. draft_message is a short, polite invitation with no links, no prices and no promises: the owner adds the link.
- When you are done, call save_prospects exactly once with everything you found (at most ${MAX_PER_RUN}).`;

const SYSTEM: Record<ProspectKind, string> = {
  consumer_post: `You are the prospecting scout of JDSOLAR, a Thai marketplace that matches households with verified rooftop-solar installers and helps them use the government's 75,000 THB "โซลาร์ภาคประชาชน" subsidy.
Find public posts, questions and threads where someone in the target area is thinking about installing rooftop solar at home: asking for prices, asking which installer to use, asking about the subsidy, complaining about a high electricity bill and considering solar. Good places are public forums and Q&A boards (for example Pantip), public pages and public comment threads.
The owner will open each link and reply in public with an invitation to get a free quote. business_* fields must be null for these.
${RULES}`,
  business: `You are the prospecting scout of JDSOLAR, a Thai marketplace that matches customers with verified rooftop-solar installers.
Find businesses and organisations in the target area that are good candidates for a rooftop solar system and do not appear to have one yet: factories, warehouses, cold storage, hotels and resorts, schools, hospitals, shops with large roofs, condominium and housing-estate juristic persons, newly announced housing estates. Signals: large daytime electricity use, a large roof, news about expansion or about cutting energy costs.
Report the organisation's own public page or a public business listing, with its published switchboard number, mailbox and website when shown.
${RULES}`,
  installer: `You are the recruiting scout of JDSOLAR, a Thai marketplace that sends rooftop-solar jobs to verified installers. Installers register, are verified, and pay a fee per job they take.
Find solar installation businesses that serve the target area and would be worth inviting to register: installers with their own website or public business page, shown projects, PEA/MEA registered vendors, companies with licensed engineers. Skip large national brands that only sell their own packages, and skip anything that looks like a private individual.
Report the business's own website or public business listing, with its published switchboard number, mailbox and website when shown.
${RULES}`,
};

const KIND_TH: Record<ProspectKind, string> = {
  consumer_post: "โพสต์ของคนที่สนใจติดโซลาร์",
  business: "ธุรกิจที่น่าจะติดโซลาร์",
  installer: "ร้านช่างที่ควรชวนมาสมัคร",
};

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

/** What is stored for one find, after the privacy rules are applied in code. */
export function toRow(kind: ProspectKind, f: FoundItem) {
  const key = urlKey(f.url);
  if (!key || !f.title.trim() || !f.summary.trim()) return null;
  const isBusiness = kind !== "consumer_post";
  // Individuals' posts: scrub anything that looks like a contact detail from the free text too.
  const text = (s: string, max: number) => (isBusiness ? s : scrubContacts(s)).trim().slice(0, max);
  return {
    kind,
    source_url: f.url.trim().slice(0, 1000),
    url_key: key,
    source_site: key.split("/")[0],
    title: text(f.title, 160),
    summary: text(f.summary, 600),
    province: f.province?.trim().slice(0, 60) || null,
    business_name: isBusiness ? f.business_name?.trim().slice(0, 160) || null : null,
    business_phone: isBusiness ? businessPhone(f.business_phone) : null,
    business_email: isBusiness ? businessEmail(f.business_email) : null,
    business_website: isBusiness ? website(f.business_website) : null,
    fit_score: Math.max(0, Math.min(100, Math.round(f.fit_score))),
    reason: text(f.reason, 300),
    draft_message: scrubContacts(f.draft_message).trim().slice(0, 800),
  };
}

export type ScoutResult = { kind: ProspectKind; area: string; found: number; added: number } | null;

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
  const runs = (past ?? []) as { created_at: string; details: { kind?: string; area?: string } }[];
  if (!force && runs[0] && runs[0].created_at > hoursAgo(EVERY_HOURS)) return null;

  // Rotate: the kind searched longest ago, then the area searched longest ago for that kind.
  const lastAt = (pred: (d: { kind?: string; area?: string }) => boolean) => runs.find((r) => pred(r.details ?? {}))?.created_at ?? "";
  const kind = [...PROSPECT_KINDS].sort((a, b) => lastAt((d) => d.kind === a).localeCompare(lastAt((d) => d.kind === b)))[0];
  const area = [...scoutAreas()].sort((a, b) =>
    lastAt((d) => d.kind === kind && d.area === a).localeCompare(lastAt((d) => d.kind === kind && d.area === b)),
  )[0];

  const res = await researchWithSearch({
    system: SYSTEM[kind],
    content: `Target area: จังหวัด${area}, Thailand.\nToday is ${new Date().toISOString().slice(0, 10)}.\nSearch in Thai (and English where useful), then call save_prospects.`,
    toolName: "save_prospects",
    toolDescription: "Hand the finished list of prospects to the owner's review queue. Call exactly once, at the end.",
    inputSchema: REPORT_SCHEMA,
    schema: Found,
  });
  if (!res) {
    await logRun(db, { staff: "scout", job: "prospect", status: "error", mode: "ai", summary: `ค้นหา${KIND_TH[kind]}ใน${area}ไม่สำเร็จ จะลองใหม่รอบหน้า`, details: { kind, area } });
    return { kind, area, found: 0, added: 0 };
  }

  const rows = new Map<string, NonNullable<ReturnType<typeof toRow>>>();
  for (const f of res.data.prospects.slice(0, MAX_PER_RUN)) {
    const row = toRow(kind, f);
    if (row && !rows.has(row.url_key)) rows.set(row.url_key, row);
  }
  let added = 0;
  if (rows.size > 0) {
    const { data, error } = await db
      .from("prospects")
      .upsert([...rows.values()], { onConflict: "url_key", ignoreDuplicates: true })
      .select("id");
    if (error) throw new Error(error.message);
    added = (data ?? []).length;
  }
  await logRun(db, {
    staff: "scout",
    job: "prospect",
    summary:
      added > 0
        ? `พบ${KIND_TH[kind]}ใหม่ ${added} รายการใน${area} รอคุณตรวจ`
        : `ค้นหา${KIND_TH[kind]}ใน${area}แล้ว ไม่พบรายการใหม่`,
    details: { kind, area, found: rows.size, added },
    usage: res.usage,
  });
  if (added > 0) {
    await openTask(db, {
      staff: "scout",
      kind: "review_prospects",
      title: `มีรายชื่อเป้าหมายใหม่ ${added} รายการ (${KIND_TH[kind]}, ${area})`,
      body: "เปิดดูแหล่งที่มา แล้วเลือกว่าจะติดต่อหรือข้าม ระบบไม่ติดต่อใครแทนคุณ",
      priority: 3,
      dedupeKey: `review_prospects:${new Date().toISOString().slice(0, 13)}:${kind}`,
    });
  }
  return { kind, area, found: rows.size, added };
}
