import type { SupabaseClient } from "@supabase/supabase-js";
import * as z from "zod/v4";
import { MARKET, detectProvince, isProvince } from "@/lib/marketplace/config";
import { routeLead } from "@/lib/marketplace/server";
import { aiEnabled, askStructured } from "@/lib/staff/ai";
import { logRun } from "@/lib/staff/core";
import { conciergeSystem, faqAnswer } from "@/lib/staff/knowledge";
import { staffEvent } from "@/lib/staff/run";
import { profileName, reply, textMessage, type LineMessage, type QuickReply } from "./client";

/**
 * The LINE Official Account front desk. Answers questions with the same facts as the website
 * concierge, collects name / phone / province, and after an explicit "I agree" tap turns the chat
 * into a marketplace lead that is routed to nearby verified installers. Consent is a postback
 * button the server sends itself, never something the AI decides.
 */

type Turn = { role: "user" | "assistant"; content: string; at: string };
export type Collected = { fullName?: string; phone?: string; province?: string; sizeKw?: number; monthlyBill?: number };
type Contact = {
  line_user_id: string;
  display_name: string | null;
  messages: Turn[];
  collected: Collected;
  consent_at: string | null;
  lead_id: string | null;
  turns: number;
};

const MAX_TURNS_PER_DAY = 60;
const KEEP_TURNS = 20;
const site = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://georgeo-solar.mrgeo888.workers.dev").replace(/\/$/, "");

const QUICK: QuickReply[] = [
  { label: "ขอใบเสนอราคา", text: "อยากได้ใบเสนอราคาค่ะ" },
  { label: "สิทธิ์ 75,000 บาท", text: "สิทธิ์ 75,000 บาทคืออะไร ใครได้บ้าง" },
  { label: "ราคาเท่าไหร่", text: "ติดโซลาร์ราคาเท่าไหร่" },
  { label: "คืนทุนกี่ปี", text: "ติดแล้วคืนทุนกี่ปี" },
];

const CONSENT_Q: QuickReply[] = [
  { label: "ยินยอม ส่งให้ช่าง", data: "consent=yes", text: "ยินยอมให้ส่งข้อมูลให้ช่าง" },
  { label: "ยังไม่ต้อง", data: "consent=no", text: "ยังไม่ต้องส่งให้ช่าง" },
];

const LINE_RULES = `

# You are answering in LINE chat (JDSOLAR Official Account)
- Plain text only, no markdown, no links except the ones given here. At most about 450 characters.
- This channel CAN take a callback request. If the person wants a quote, a price for their house, or a call, collect: full name, mobile phone, province, and if they know it the monthly electricity bill or system size. Ask for what is still missing, one or two items at a time.
- Put everything the person has told you in "collected" (keep what was collected before). Phone: Thai mobile digits only, e.g. 0812345678. Province: Thai name.
- Do not say the request is sent: the system asks for consent and confirms by itself.
- The full self-service quote with satellite roof map is ${site()}/subsidy. Installers join at ${site()}/partner/join.
- If the person is angry, asks for a human, or has a complaint, set handoff true and say the team will reply in this chat.`;

const AgentOut = z.object({
  reply: z.string().describe("The message to send back, Thai unless the person writes English"),
  collected: z.object({
    fullName: z.string().nullable(),
    phone: z.string().nullable(),
    province: z.string().nullable(),
    sizeKw: z.number().nullable(),
    monthlyBill: z.number().nullable(),
  }),
  wantsQuote: z.boolean().describe("The person wants a quote, a price for their home or to be contacted"),
  handoff: z.boolean(),
});

/* ------------------------------------------------------------------ parsing helpers */

export function findPhone(text: string): string | null {
  const m = text.replace(/[\s-]/g, "").match(/(?:\+?66|0)(\d{8,9})/);
  if (!m) return null;
  const local = `0${m[1]}`;
  return /^0[689]\d{8}$/.test(local) || /^0\d{8}$/.test(local) ? local : null;
}

export function mergeCollected(prev: Collected, next: Partial<Record<keyof Collected, unknown>>, lastText: string): Collected {
  const out: Collected = { ...prev };
  const name = typeof next.fullName === "string" ? next.fullName.trim() : "";
  if (name.length >= 2 && name.length <= 80 && !/\d/.test(name)) out.fullName = name;
  const phone = findPhone(typeof next.phone === "string" ? next.phone : "") ?? findPhone(lastText);
  if (phone) out.phone = phone;
  const prov = typeof next.province === "string" ? next.province.trim() : "";
  const province = isProvince(prov) ? prov : detectProvince(prov) ?? detectProvince(lastText);
  if (province) out.province = province;
  const kw = Number(next.sizeKw);
  if (Number.isFinite(kw) && kw > 0 && kw <= 1000) out.sizeKw = kw;
  const bill = Number(next.monthlyBill);
  if (Number.isFinite(bill) && bill > 0 && bill < 10_000_000) out.monthlyBill = Math.round(bill);
  return out;
}

export const readyForLead = (c: Collected) => Boolean(c.fullName && c.phone && c.province);

/** Size suggestion from a monthly bill: daytime share ~60%, 1 kWp ≈ 1,350 kWh/yr at ~4.2 THB. */
function suggestKw(bill?: number): number | null {
  if (!bill) return null;
  const kw = (bill * 0.6 * 12) / (1350 * 4.2);
  return kw < 3 ? 3 : kw < 5 ? 5 : 10;
}

/* ------------------------------------------------------------------ storage */

async function loadContact(db: SupabaseClient, userId: string): Promise<Contact> {
  const { data } = await db.from("line_contacts").select("*").eq("line_user_id", userId).maybeSingle();
  if (data) return data as Contact;
  const display_name = await profileName(userId);
  const fresh = { line_user_id: userId, display_name, messages: [], collected: {}, consent_at: null, lead_id: null, turns: 0 };
  await db.from("line_contacts").upsert(fresh, { onConflict: "line_user_id", ignoreDuplicates: true });
  return fresh;
}

async function saveContact(db: SupabaseClient, c: Contact, patch: Partial<Contact>) {
  const messages = (patch.messages ?? c.messages).slice(-KEEP_TURNS);
  await db
    .from("line_contacts")
    .update({ ...patch, messages, last_at: new Date().toISOString() })
    .eq("line_user_id", c.line_user_id);
}

/** Turn a consenting chat into a marketplace lead and offer it to nearby verified installers. */
export async function createLineLead(db: SupabaseClient, c: Contact): Promise<{ leadId: string; offers: number } | null> {
  const col = c.collected;
  if (!readyForLead(col)) return null;
  if (c.lead_id) return { leadId: c.lead_id, offers: 0 };
  // Same phone within a day counts once, whichever channel it came from.
  const { data: dupe } = await db
    .from("market_leads")
    .select("id")
    .eq("phone", col.phone!)
    .gte("created_at", new Date(Date.now() - 864e5).toISOString())
    .limit(1);
  if (dupe?.length) {
    await saveContact(db, c, { lead_id: dupe[0].id as string });
    return { leadId: dupe[0].id as string, offers: 0 };
  }
  const size = col.sizeKw ?? suggestKw(col.monthlyBill) ?? null;
  const { data, error } = await db
    .from("market_leads")
    .insert({
      source: "line",
      full_name: col.fullName,
      phone: col.phone,
      province: col.province,
      size_kw: size,
      message: col.monthlyBill ? `ค่าไฟประมาณ ${col.monthlyBill.toLocaleString("th-TH")} บาท/เดือน (ทักมาทาง LINE)` : "ทักมาทาง LINE",
      details: { channel: "line", monthlyBill: col.monthlyBill ?? null, sizeFromBill: !col.sizeKw && !!size },
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[line] lead insert:", error?.message);
    return null;
  }
  await saveContact(db, c, { lead_id: data.id as string });
  const offers = await routeLead(db, data.id as string).catch(() => 0);
  staffEvent({ type: "lead.created", leadId: data.id as string });
  await logRun(db, {
    staff: "concierge",
    job: "line_lead",
    subjectType: "lead",
    subjectId: data.id as string,
    summary: `ลูกค้าจาก LINE (${col.province}) ยินยอมแล้ว ส่งให้ช่าง ${offers} ราย`,
  });
  return { leadId: data.id as string, offers };
}

/* ------------------------------------------------------------------ handlers */

const WELCOME = `สวัสดีค่ะ น้องซันจาก JDSOLAR ยินดีที่ได้รู้จักนะคะ ☀️
ถามเรื่องติดโซลาร์ สิทธิ์รัฐช่วย 75,000 บาท ราคา หรือคืนทุนกี่ปีได้เลยค่ะ
ถ้าอยากให้ช่างที่ผ่านการยืนยันใกล้บ้านติดต่อกลับ พิมพ์ชื่อ เบอร์โทร และจังหวัดมาได้เลยค่ะ`;

function consentText(c: Collected) {
  return `ขอยืนยันนะคะ: คุณ${c.fullName} โทร ${c.phone} จังหวัด${c.province}
กด "ยินยอม" เพื่อให้เราส่งชื่อและเบอร์นี้ให้ช่างติดตั้งที่ผ่านการยืนยันใกล้บ้านไม่เกิน ${MARKET.maxInstallersPerLead} ราย ติดต่อกลับเพื่อเสนอราคา ฟรี ไม่มีข้อผูกมัดค่ะ`;
}

function doneText(offers: number) {
  return offers > 0
    ? `รับเรื่องแล้วค่ะ 🎉 ส่งให้ช่างใกล้บ้าน ${offers} ราย ช่างที่รับงานจะโทรหาคุณเร็วๆ นี้ค่ะ
ระหว่างรอ ดูราคาและภาพหลังคาจากดาวเทียมของบ้านคุณได้ที่ ${site()}/subsidy`
    : `รับเรื่องแล้วค่ะ 🎉 ทีมงานกำลังหาช่างที่ผ่านการยืนยันในพื้นที่ของคุณ และจะติดต่อกลับเร็วๆ นี้ค่ะ
ดูราคาและภาพหลังคาจากดาวเทียมของบ้านคุณได้ที่ ${site()}/subsidy`;
}

export async function onFollow(db: SupabaseClient, userId: string, replyToken: string) {
  const c = await loadContact(db, userId);
  await saveContact(db, c, { following: true } as Partial<Contact>);
  await reply(replyToken, [textMessage(WELCOME, QUICK)]);
}

export async function onUnfollow(db: SupabaseClient, userId: string) {
  await db.from("line_contacts").update({ following: false }).eq("line_user_id", userId);
}

export async function onPostback(db: SupabaseClient, userId: string, replyToken: string, data: string) {
  const c = await loadContact(db, userId);
  if (data === "consent=yes") {
    if (!readyForLead(c.collected)) {
      await reply(replyToken, [textMessage("ขอชื่อ เบอร์โทร และจังหวัดก่อนนะคะ แล้วน้องซันจะส่งให้ช่างให้ค่ะ")]);
      return;
    }
    const now = new Date().toISOString();
    await saveContact(db, c, { consent_at: now });
    const lead = await createLineLead(db, { ...c, consent_at: now });
    await reply(replyToken, [textMessage(lead ? doneText(lead.offers) : "ขออภัยค่ะ ระบบขัดข้อง ทีมงานจะติดต่อกลับในแชทนี้ค่ะ", QUICK)]);
    return;
  }
  if (data === "consent=no") {
    await reply(replyToken, [textMessage(`ได้เลยค่ะ ไม่ส่งข้อมูลให้ใคร ถ้าอยากเช็กราคาเองดูได้ที่ ${site()}/subsidy นะคะ`, QUICK)]);
  }
}

export async function onText(db: SupabaseClient, userId: string, replyToken: string, text: string) {
  const c = await loadContact(db, userId);
  const today = c.messages.filter((m) => m.role === "user" && m.at > new Date(Date.now() - 864e5).toISOString()).length;
  if (today >= MAX_TURNS_PER_DAY) return; // silently stop answering a flood
  const now = new Date().toISOString();
  const msg = text.trim().slice(0, 800);
  const history: Turn[] = [...c.messages, { role: "user", content: msg, at: now }];

  let answer: string;
  let collected = c.collected;
  let wantsQuote = false;
  if (aiEnabled()) {
    const transcript = history.slice(-12).map((t) => `${t.role === "user" ? "Customer" : "น้องซัน"}: ${t.content}`).join("\n");
    const out = await askStructured({
      system: conciergeSystem() + LINE_RULES,
      content: `Collected so far: ${JSON.stringify(c.collected)}\nAlready sent to installers: ${c.lead_id ? "yes" : "no"}\n\nChat:\n${transcript}`,
      schema: AgentOut,
      effort: "low",
      maxTokens: 1200,
    });
    if (out) {
      answer = out.data.reply.slice(0, 1200);
      collected = mergeCollected(c.collected, out.data.collected, msg);
      wantsQuote = out.data.wantsQuote;
      if (out.data.handoff) {
        await logRun(db, { staff: "concierge", job: "line_handoff", summary: `ลูกค้าใน LINE ขอคุยกับทีมงาน: ${msg.slice(0, 120)}` });
      }
    } else {
      answer = faqAnswer(msg, "th");
      collected = mergeCollected(c.collected, {}, msg);
    }
  } else {
    answer = `${faqAnswer(msg, "th")}\n\nอยากให้ช่างใกล้บ้านติดต่อกลับ พิมพ์ชื่อ เบอร์โทร และจังหวัดมาได้เลยค่ะ`;
    // Rule mode: take the phone and province from the text, and the LINE name as the name.
    collected = mergeCollected(c.collected, { fullName: c.collected.fullName ?? c.display_name ?? undefined }, msg);
    wantsQuote = Boolean(findPhone(msg));
  }

  const messages: LineMessage[] = [];
  const askConsent = !c.lead_id && readyForLead(collected) && (wantsQuote || !!findPhone(msg) || !readyForLead(c.collected));
  messages.push(textMessage(answer, askConsent ? [] : QUICK));
  if (askConsent) messages.push(textMessage(consentText(collected), CONSENT_Q));

  await saveContact(db, c, {
    messages: [...history, { role: "assistant", content: answer, at: new Date().toISOString() }],
    collected,
    turns: c.turns + 1,
  });
  await reply(replyToken, messages);
}
