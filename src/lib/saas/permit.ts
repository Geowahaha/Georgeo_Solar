/**
 * Permit pack: everything an installer needs to file a home rooftop solar job with the utility
 * (PEA / MEA) and the authorities, plus an AI first draft of the technical write-up.
 *
 * The checklist is fixed text based on public guidance (MEA's 11-document list for grid
 * connection, ERC exemption notice under 1,000 kVA, local structural notice, People Solar dates).
 * Utilities change forms; every pack tells the installer to confirm on the official site.
 * The AI only sees the system spec, never the customer's name, phone, address or meter number.
 */
import { z } from "zod";
// The AI helpers take zod v4 schemas.
import * as z4 from "zod/v4";
import { PROGRAM } from "@/lib/subsidy/catalog";
import { askStructured, aiEnabled, staffModel } from "@/lib/staff/ai";

export const permitInputSchema = z.object({
  utility: z.enum(["PEA", "MEA"]),
  systemKwp: z.coerce.number().min(0.5).max(1000),
  panelModel: z.string().trim().max(120).default(""),
  panelWatt: z.coerce.number().min(100).max(1000),
  panelQty: z.coerce.number().int().min(1).max(5000),
  inverterModel: z.string().trim().max(120).default(""),
  inverterKw: z.coerce.number().min(0.5).max(1000),
  phase: z.enum(["1", "3"]),
  mode: z.enum(["self", "sell"]),
  battery: z.string().trim().max(120).default(""),
  roof: z.enum(["metal", "tile", "concrete", "other"]),
  peopleSolar: z.coerce.boolean().default(false),
});
export type PermitInput = z.infer<typeof permitInputSchema>;

type Text = { th: string; en: string };
export type ChecklistItem = { id: string; group: "utility" | "authority" | "program" | "site"; text: Text; when?: Text };

/** Official places to file and check. */
export const PERMIT_LINKS = {
  PEA: { label: "PEA", url: "https://www.pea.co.th/" },
  MEA: { label: "MEA", url: "https://www.mea.or.th/" },
  ERC: { label: "ERC (กกพ.)", url: "https://www.erc.or.th/" },
  peopleSolar: { label: "People Solar", url: PROGRAM.officialUrl },
} as const;

export function permitChecklist(input: Pick<PermitInput, "utility" | "mode" | "peopleSolar" | "battery">): ChecklistItem[] {
  const u = input.utility === "MEA" ? { th: "กฟน.", en: "MEA" } : { th: "กฟภ.", en: "PEA" };
  const items: ChecklistItem[] = [
    { id: "form", group: "utility", text: { th: `แบบฟอร์มคำร้องขอเชื่อมต่อระบบผลิตไฟฟ้าของ ${u.th} (ยื่นออนไลน์ตามระบบของ ${u.th})`, en: `${u.en} grid-connection application form (file online on the ${u.en} system)` } },
    { id: "id", group: "utility", text: { th: "สำเนาบัตรประชาชนผู้ใช้ไฟฟ้า (เจ้าของมิเตอร์)", en: "Copy of the account holder's ID card" } },
    { id: "bill", group: "utility", text: { th: "ใบแจ้งค่าไฟล่าสุด (เลขผู้ใช้ไฟฟ้า / CA)", en: "Latest electricity bill (account / CA number)" } },
    { id: "poa", group: "utility", text: { th: "หนังสือมอบอำนาจ ติดอากร 30 บาท + สำเนาบัตรผู้รับมอบ", en: "Power of attorney with 30 THB stamp duty + the agent's ID copy" }, when: { th: "ถ้าช่างยื่นแทนเจ้าของบ้าน", en: "If the installer files for the owner" } },
    { id: "company", group: "utility", text: { th: "หนังสือรับรองนิติบุคคล (ไม่เกิน 6 เดือน) + สำเนาบัตรกรรมการผู้มีอำนาจ", en: "Company certificate (within 6 months) + signing director's ID" }, when: { th: "ถ้าผู้ใช้ไฟเป็นนิติบุคคล", en: "If the account holder is a company" } },
    { id: "map", group: "utility", text: { th: "แผนที่ตั้ง / ผังบริเวณที่ติดตั้ง", en: "Site location map / layout plan" } },
    { id: "sld", group: "utility", text: { th: "Single Line Diagram ลงนามรับรองโดยวิศวกรไฟฟ้า", en: "Single line diagram signed by an electrical engineer" } },
    { id: "license", group: "utility", text: { th: "สำเนาใบอนุญาตประกอบวิชาชีพวิศวกรรม (ยังไม่หมดอายุ)", en: "Copy of the engineer's valid professional licence" } },
    { id: "spec", group: "utility", text: { th: "Datasheet แผงและอินเวอร์เตอร์ (อินเวอร์เตอร์ต้องอยู่ในบัญชีรายชื่อที่การไฟฟ้ารับรอง)", en: "Panel and inverter datasheets (inverter must be on the utility's approved list)" } },
    ...(input.mode === "self"
      ? [{ id: "zero", group: "utility" as const, text: { th: "แบบฟอร์มการใช้อุปกรณ์กันไฟย้อน (Zero Export Controller)", en: "Zero-export controller form" }, when: { th: "ระบบใช้เองไม่ขายไฟ", en: "Self-use system, no export" } }]
      : [{ id: "sell", group: "utility" as const, text: { th: "ยื่นขอขายไฟส่วนเกิน (ผู้ใช้ไฟประเภทที่ 1 บ้านอยู่อาศัย) + เปลี่ยนมิเตอร์ตามที่การไฟฟ้ากำหนด", en: "Apply to sell surplus power (residential tariff type 1) + meter change as required" } }]),
    { id: "structure", group: "authority", text: { th: "แจ้งท้องถิ่น/สำนักงานเขต: ผลตรวจความแข็งแรงหลังคา ลงนามโดยวิศวกรโยธา + แบบโครงสร้างและการยึดแผง", en: "Notify the local authority: roof strength check signed by a civil engineer + structure and mounting drawings" } },
    { id: "erc", group: "authority", text: { th: "แจ้ง กกพ. ยกเว้นการขอรับใบอนุญาต (ระบบต่ำกว่า 1,000 kVA)", en: "ERC exemption notice (systems under 1,000 kVA)" } },
    { id: "photos", group: "site", text: { th: "รูปหลังคาก่อนติดตั้ง, ตู้ไฟ/มิเตอร์, จุดติดตั้งอินเวอร์เตอร์", en: "Photos: roof before install, meter / consumer unit, inverter location" } },
    { id: "test", group: "site", text: { th: "ผลทดสอบระบบหลังติดตั้ง (Voc/Isc ต่อสตริง, ค่าความเป็นฉนวน, ทดสอบกันไฟย้อน)", en: "Commissioning results (Voc/Isc per string, insulation test, anti-islanding / export test)" } },
  ];
  if (input.battery) {
    items.push({ id: "battery", group: "site", text: { th: "Datasheet แบตเตอรี่ + ตำแหน่งติดตั้งที่ระบายอากาศได้", en: "Battery datasheet + a ventilated install location" } });
  }
  if (input.peopleSolar) {
    const d = (iso: string, lang: "th" | "en") =>
      new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(new Date(`${iso}T12:00:00+07:00`));
    items.push(
      { id: "ps-register", group: "program", text: { th: "ลูกค้าลงทะเบียนโครงการโซลาร์ภาคประชาชนแล้ว (1 สิทธิ์/คน)", en: "Customer registered for People Solar (one right per person)" } },
      { id: "ps-invoice", group: "program", text: { th: `ใบกำกับภาษีลงวันที่ตั้งแต่ ${d(PROGRAM.invoiceFrom, "th")} เป็นต้นไป`, en: `Tax invoice dated ${d(PROGRAM.invoiceFrom, "en")} or later` } },
      { id: "ps-deadline", group: "program", text: { th: `ยื่นขอเชื่อมต่อภายใน ${d(PROGRAM.connectionRequestBy, "th")} และเชื่อมต่อเสร็จภายใน ${d(PROGRAM.connectedBy, "th")}`, en: `Connection request by ${d(PROGRAM.connectionRequestBy, "en")}, connected by ${d(PROGRAM.connectedBy, "en")}` } },
    );
  }
  return items;
}

const draftSchema = z4.object({
  summary: z4.string().describe("2-3 sentences describing the system for the application"),
  sld: z4
    .array(z4.object({ side: z4.enum(["dc", "ac"]), component: z4.string(), spec: z4.string() }))
    .describe("Single line diagram components in order from panels to the utility meter"),
  stringing: z4.string().describe("Suggested string layout and why; say the engineer must confirm against datasheets"),
  checks: z4.array(z4.string()).describe("Technical points the engineer must verify before signing"),
  missing: z4.array(z4.string()).describe("Information still missing from the spec to finish the paperwork"),
  coverLetter: z4
    .string()
    .describe(
      "Short formal cover letter to the utility. Use the placeholders {{customer}}, {{address}}, {{ca}} and {{installer}} exactly; never invent names or numbers",
    ),
});
export type PermitDraft = z4.infer<typeof draftSchema>;

export type PermitPack = {
  checklist: ChecklistItem[];
  draft: PermitDraft;
  model: string | null;
  createdAt: string;
};

const ROOF: Record<PermitInput["roof"], string> = { metal: "metal sheet", tile: "tile", concrete: "concrete slab", other: "other" };

/** Rule-based draft, used when AI is off or fails. */
export function ruleDraft(input: PermitInput, locale: string): PermitDraft {
  const th = locale !== "en";
  const dcKwp = Math.round(input.panelWatt * input.panelQty) / 1000;
  const ratio = input.inverterKw > 0 ? dcKwp / input.inverterKw : 0;
  const u = input.utility === "MEA" ? (th ? "การไฟฟ้านครหลวง" : "Metropolitan Electricity Authority") : th ? "การไฟฟ้าส่วนภูมิภาค" : "Provincial Electricity Authority";
  const checks = th
    ? [
        "ตรวจแรงดันวงจรเปิดของสตริงที่อุณหภูมิต่ำสุด ไม่เกินแรงดันสูงสุดของอินเวอร์เตอร์",
        "ขนาดสาย DC/AC และพิกัดเบรกเกอร์ตามกระแสใช้งาน",
        "ระบบกราวด์และอุปกรณ์ป้องกันไฟกระโชก (SPD) ฝั่ง DC และ AC",
        "อินเวอร์เตอร์มีฟังก์ชันป้องกันการจ่ายไฟย้อน (anti-islanding) และอยู่ในบัญชีที่การไฟฟ้ารับรอง",
      ]
    : [
        "String open-circuit voltage at minimum temperature stays below the inverter's maximum input voltage",
        "DC/AC cable sizes and breaker ratings for the operating current",
        "Earthing and surge protection (SPD) on both DC and AC sides",
        "Inverter has anti-islanding protection and is on the utility's approved list",
      ];
  if (ratio > 1.3) checks.push(th ? `อัตราส่วน DC/AC = ${ratio.toFixed(2)} สูง ตรวจการตัดกำลัง (clipping) และข้อกำหนดของผู้ผลิต` : `DC/AC ratio ${ratio.toFixed(2)} is high: check clipping and the maker's limit`);
  return {
    summary: th
      ? `ระบบผลิตไฟฟ้าพลังงานแสงอาทิตย์บนหลังคา ขนาด ${dcKwp} kWp (แผง ${input.panelWatt} W จำนวน ${input.panelQty} แผง) อินเวอร์เตอร์ ${input.inverterKw} kW ${input.phase} เฟส ${input.mode === "self" ? "ใช้เองไม่ขายไฟ" : "ขายไฟส่วนเกิน"} เชื่อมต่อกับระบบของ${u}`
      : `Rooftop solar system of ${dcKwp} kWp (${input.panelQty} × ${input.panelWatt} W panels), ${input.inverterKw} kW ${input.phase}-phase inverter, ${input.mode === "self" ? "self-use with zero export" : "exporting surplus"}, connected to the ${u} grid.`,
    sld: [
      { side: "dc", component: th ? "แผงโซลาร์" : "PV modules", spec: `${input.panelQty} × ${input.panelWatt} W ${input.panelModel}`.trim() },
      { side: "dc", component: th ? "DC isolator / ฟิวส์ DC" : "DC isolator / DC fuses", spec: th ? "ตามกระแสลัดวงจรของสตริง" : "Rated for string short-circuit current" },
      { side: "dc", component: "SPD DC", spec: "Type 2" },
      { side: "ac", component: th ? "อินเวอร์เตอร์" : "Inverter", spec: `${input.inverterKw} kW ${input.phase}P ${input.inverterModel}`.trim() },
      ...(input.battery ? [{ side: "dc" as const, component: th ? "แบตเตอรี่" : "Battery", spec: input.battery }] : []),
      { side: "ac", component: th ? "AC breaker + RCD" : "AC breaker + RCD", spec: th ? "ตามกระแสออกสูงสุดของอินเวอร์เตอร์" : "Sized for the inverter's max output current" },
      { side: "ac", component: "SPD AC", spec: "Type 2" },
      ...(input.mode === "self" ? [{ side: "ac" as const, component: "Zero export controller / CT", spec: th ? "ติดตั้งที่ต้นทางเมนเบรกเกอร์" : "At the main incomer" }] : []),
      { side: "ac", component: th ? "มิเตอร์การไฟฟ้า" : "Utility meter", spec: input.mode === "sell" ? (th ? "มิเตอร์วัดไฟสองทิศทางตามที่การไฟฟ้ากำหนด" : "Bi-directional meter as the utility requires") : "-" },
    ],
    stringing: th
      ? `DC ${dcKwp} kWp ต่ออินเวอร์เตอร์ ${input.inverterKw} kW (DC/AC ${ratio.toFixed(2)}). แบ่งสตริงตามจำนวน MPPT และช่วงแรงดันใน datasheet ของอินเวอร์เตอร์ วิศวกรต้องยืนยันก่อนลงนาม`
      : `${dcKwp} kWp DC on a ${input.inverterKw} kW inverter (DC/AC ${ratio.toFixed(2)}). Split strings by the inverter's MPPT count and voltage window from its datasheet; the engineer must confirm before signing.`,
    checks,
    missing: [
      ...(input.panelModel ? [] : [th ? "รุ่นแผงโซลาร์" : "Panel model"]),
      ...(input.inverterModel ? [] : [th ? "รุ่นอินเวอร์เตอร์ (ตรวจว่าอยู่ในบัญชีการไฟฟ้า)" : "Inverter model (check it is on the utility list)"]),
      th ? "ชื่อและเลขใบอนุญาตวิศวกรผู้ลงนาม" : "Signing engineer's name and licence number",
    ],
    coverLetter: th
      ? `เรียน ${u}\n\nข้าพเจ้า {{customer}} ผู้ใช้ไฟฟ้าหมายเลข {{ca}} ที่อยู่ {{address}} มีความประสงค์ขอเชื่อมต่อระบบผลิตไฟฟ้าพลังงานแสงอาทิตย์บนหลังคา ขนาด ${dcKwp} kWp ${input.mode === "self" ? "เพื่อใช้เองโดยไม่จ่ายไฟย้อนเข้าระบบ" : "และขอจำหน่ายไฟฟ้าส่วนเกิน"} โดยมี {{installer}} เป็นผู้ติดตั้ง พร้อมนี้ได้แนบเอกสารตามรายการที่กำหนด\n\nจึงเรียนมาเพื่อโปรดพิจารณา`
      : `To the ${u},\n\nI, {{customer}}, account number {{ca}}, of {{address}}, request to connect a ${dcKwp} kWp rooftop solar system ${input.mode === "self" ? "for self-use with no export to the grid" : "and to sell surplus power"}. The system is installed by {{installer}}. The required documents are attached.\n\nYours faithfully,`,
  };
}

/** Build a pack: fixed checklist + AI draft (falls back to the rule draft). */
export async function buildPermitPack(input: PermitInput, locale: string): Promise<PermitPack> {
  const checklist = permitChecklist(input);
  const fallback = ruleDraft(input, locale);
  if (!aiEnabled()) return { checklist, draft: fallback, model: null, createdAt: new Date().toISOString() };
  const lang = locale === "en" ? "English" : "Thai";
  const res = await askStructured({
    system:
      `You are a senior Thai solar engineer helping a small installer prepare a home rooftop grid-connection application for the ${input.utility}. ` +
      `Write in ${lang}. Be concrete and practical. Never invent certificate numbers, form numbers, fees or approval-list status; ` +
      "when something must be checked, say so. The engineer signs the final drawings, so frame technical suggestions as items to verify.",
    content:
      `System spec (JSON): ${JSON.stringify({ ...input, roof: ROOF[input.roof] })}\n` +
      `A rule-based starting draft you may improve: ${JSON.stringify(fallback)}`,
    schema: draftSchema,
    effort: "low",
    maxTokens: 3000,
  }).catch(() => null);
  if (!res) return { checklist, draft: fallback, model: null, createdAt: new Date().toISOString() };
  // Keep the placeholders the page fills in; if the model dropped them, use our letter.
  const draft = res.data.coverLetter.includes("{{customer}}") ? res.data : { ...res.data, coverLetter: fallback.coverLetter };
  return { checklist, draft, model: staffModel(), createdAt: new Date().toISOString() };
}

/** Fill the letter placeholders with the customer's details (done on our server, after the AI call). */
export function fillLetter(letter: string, v: { customer: string; address: string; ca: string; installer: string }): string {
  return letter
    .replaceAll("{{customer}}", v.customer || "....................")
    .replaceAll("{{address}}", v.address || "....................")
    .replaceAll("{{ca}}", v.ca || "....................")
    .replaceAll("{{installer}}", v.installer);
}
