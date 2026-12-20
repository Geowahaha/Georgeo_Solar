/**
 * Marketplace business rules. Change numbers here; nothing else hard-codes them.
 * PLACEHOLDERS to confirm with JDSOLAR: fee amounts, payment terms.
 */
export const MARKET = {
  /**
   * Free launch (user decision 2026-12-20): installers join and take leads for free while we grow
   * both sides. Lead fees and commissions are 0 and no top-up is needed. The fee/wallet code stays;
   * set false (and restore the fee wording in messages/market/*.json) to start charging again.
   */
  freeLaunch: true,
  /** Default fee (THB, VAT incl.) an installer pays when they accept a lead. Per-installer override: installers.lead_fee_thb. */
  defaultLeadFeeThb: 500,
  /** Bigger systems are worth more: fee multiplier by system size. */
  feeBySizeKw: [
    { minKw: 0, fee: 500 },
    { minKw: 5, fee: 800 },
    { minKw: 10, fee: 1200 },
  ],
  /**
   * Success commission: % of the deal value (VAT incl.), booked when the installer marks the job
   * won or installed. 0 turns it off. PLACEHOLDER to confirm.
   */
  commissionPct: 3,
  /** How many verified installers one customer request is offered to (customer gets up to N quotes). */
  maxInstallersPerLead: 3,
  /** Hours an installer has to accept an offer before it expires. */
  offerHours: 48,
  /** Installers owing more than this (unpaid, due fees) cannot accept new leads. */
  creditLimitThb: 5000,
  /** Days to pay a fee after accepting. */
  paymentTermsDays: 7,
  /**
   * Lead price multiplier by AI lead grade (hot leads are more likely to buy, so cost more).
   * Applied on top of the size tier; a per-installer override (installers.lead_fee_thb) wins.
   */
  gradeMultiplier: { hot: 1.5, warm: 1, cold: 0.6 } as Record<"hot" | "warm" | "cold", number>,
  /** Hours an installer has to accept, by grade: hot leads go to the next shop quickly if ignored. */
  offerHoursByGrade: { hot: 4, warm: 12, cold: 24 } as Record<"hot" | "warm" | "cold", number>,
  /** Prepaid wallet: fees and commissions are taken from the installer's balance automatically. */
  wallet: {
    /** true: a lead can only be accepted when the wallet covers its fee (money first, nothing to chase). */
    prepaidOnly: true,
    minTopUpThb: 300,
    maxTopUpThb: 200000,
    /** Suggested top-up buttons. */
    presets: [1000, 3000, 5000, 10000],
    /**
     * Automatic slip check (EASYSLIP_API_KEY): the receiver's account name on the slip must contain
     * one of these (case-insensitive). Empty = never auto-approve, every slip goes to an admin.
     * Banks print the receiver name shortened (e.g. "นาย ธวัชณ์ ต", "MR. TAWAT T"), so match the
     * first name in Thai and English. WALLET_RECEIVER_NAMES (comma separated) adds to this list.
     */
    receiverNameMatch: ["ธวัชณ์", "tawat"] as string[],
    /** Slips older than this are not auto-approved. */
    maxSlipAgeHours: 72,
  },
  /** Where installers pay fees. */
  payment: {
    promptPayId: "089-428-7999",
    accountName: "ธวัชณ์ ตาลพลกรัง (JDSOLAR)",
    note: "Transfer and enter the reference on the billing page.",
  },
} as const;

export const INSTALLER_DOC_KINDS = [
  "company_cert",
  "engineer_license",
  "electrician_cert",
  "id_card",
  "vat_cert",
  "insurance",
] as const;
export type InstallerDocKind = (typeof INSTALLER_DOC_KINDS)[number];
/** Documents an installer must upload before we review them. */
/** Free launch: only the ID card is required to sign up; company and engineer papers are optional (they help verification). */
export const REQUIRED_DOC_KINDS: InstallerDocKind[] = ["id_card"];

export const OFFER_PIPELINE = ["contacted", "site_visit", "quoted", "won", "lost", "installed"] as const;
export type OfferStatus =
  | "offered"
  | "accepted"
  | "declined"
  | "expired"
  | (typeof OFFER_PIPELINE)[number];

export type LeadGrade = "hot" | "warm" | "cold";

export function leadFeeFor(
  sizeKw: number | null | undefined,
  override?: number | null,
  grade?: string | null,
): number {
  if (MARKET.freeLaunch) return 0;
  if (override != null && Number.isFinite(Number(override))) return Number(override);
  const kw = Number(sizeKw ?? 0);
  let fee: number = MARKET.defaultLeadFeeThb;
  for (const tier of MARKET.feeBySizeKw) if (kw >= tier.minKw) fee = tier.fee;
  const m = grade && grade in MARKET.gradeMultiplier ? MARKET.gradeMultiplier[grade as LeadGrade] : 1;
  // Round to 10 baht so prices look deliberate.
  return Math.round((fee * m) / 10) * 10;
}

export function offerHoursFor(grade?: string | null): number {
  return grade && grade in MARKET.offerHoursByGrade ? MARKET.offerHoursByGrade[grade as LeadGrade] : MARKET.offerHours;
}

export function commissionFor(dealValueThb: number | null | undefined): number {
  const v = Number(dealValueThb ?? 0);
  return v > 0 && !MARKET.freeLaunch && MARKET.commissionPct > 0 ? Math.round((v * MARKET.commissionPct) / 100) : 0;
}

/**
 * Public comments must not carry contact details (that would bypass the verified-installer
 * unlock). Masks phone numbers, emails, links and LINE handles.
 */
export function scrubContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "•••")
    .replace(/https?:\/\/\S+|www\.\S+/gi, "•••")
    .replace(/(?:\+?\d[\s\-.]?){8,}/g, "•••")
    .replace(/(line|ไลน์)\s*(id)?\s*[:：=]?\s*@?[\w.\-]{3,}/gi, "•••");
}

/** Thai provinces (th, en). Order: Bangkok first, then alphabetical by Thai name. */
export const PROVINCES: { th: string; en: string }[] = [
  { th: "กรุงเทพมหานคร", en: "Bangkok" },
  { th: "กระบี่", en: "Krabi" },
  { th: "กาญจนบุรี", en: "Kanchanaburi" },
  { th: "กาฬสินธุ์", en: "Kalasin" },
  { th: "กำแพงเพชร", en: "Kamphaeng Phet" },
  { th: "ขอนแก่น", en: "Khon Kaen" },
  { th: "จันทบุรี", en: "Chanthaburi" },
  { th: "ฉะเชิงเทรา", en: "Chachoengsao" },
  { th: "ชลบุรี", en: "Chonburi" },
  { th: "ชัยนาท", en: "Chai Nat" },
  { th: "ชัยภูมิ", en: "Chaiyaphum" },
  { th: "ชุมพร", en: "Chumphon" },
  { th: "เชียงราย", en: "Chiang Rai" },
  { th: "เชียงใหม่", en: "Chiang Mai" },
  { th: "ตรัง", en: "Trang" },
  { th: "ตราด", en: "Trat" },
  { th: "ตาก", en: "Tak" },
  { th: "นครนายก", en: "Nakhon Nayok" },
  { th: "นครปฐม", en: "Nakhon Pathom" },
  { th: "นครพนม", en: "Nakhon Phanom" },
  { th: "นครราชสีมา", en: "Nakhon Ratchasima" },
  { th: "นครศรีธรรมราช", en: "Nakhon Si Thammarat" },
  { th: "นครสวรรค์", en: "Nakhon Sawan" },
  { th: "นนทบุรี", en: "Nonthaburi" },
  { th: "นราธิวาส", en: "Narathiwat" },
  { th: "น่าน", en: "Nan" },
  { th: "บึงกาฬ", en: "Bueng Kan" },
  { th: "บุรีรัมย์", en: "Buriram" },
  { th: "ปทุมธานี", en: "Pathum Thani" },
  { th: "ประจวบคีรีขันธ์", en: "Prachuap Khiri Khan" },
  { th: "ปราจีนบุรี", en: "Prachinburi" },
  { th: "ปัตตานี", en: "Pattani" },
  { th: "พระนครศรีอยุธยา", en: "Phra Nakhon Si Ayutthaya" },
  { th: "พะเยา", en: "Phayao" },
  { th: "พังงา", en: "Phang Nga" },
  { th: "พัทลุง", en: "Phatthalung" },
  { th: "พิจิตร", en: "Phichit" },
  { th: "พิษณุโลก", en: "Phitsanulok" },
  { th: "เพชรบุรี", en: "Phetchaburi" },
  { th: "เพชรบูรณ์", en: "Phetchabun" },
  { th: "แพร่", en: "Phrae" },
  { th: "ภูเก็ต", en: "Phuket" },
  { th: "มหาสารคาม", en: "Maha Sarakham" },
  { th: "มุกดาหาร", en: "Mukdahan" },
  { th: "แม่ฮ่องสอน", en: "Mae Hong Son" },
  { th: "ยโสธร", en: "Yasothon" },
  { th: "ยะลา", en: "Yala" },
  { th: "ร้อยเอ็ด", en: "Roi Et" },
  { th: "ระนอง", en: "Ranong" },
  { th: "ระยอง", en: "Rayong" },
  { th: "ราชบุรี", en: "Ratchaburi" },
  { th: "ลพบุรี", en: "Lopburi" },
  { th: "ลำปาง", en: "Lampang" },
  { th: "ลำพูน", en: "Lamphun" },
  { th: "เลย", en: "Loei" },
  { th: "ศรีสะเกษ", en: "Sisaket" },
  { th: "สกลนคร", en: "Sakon Nakhon" },
  { th: "สงขลา", en: "Songkhla" },
  { th: "สตูล", en: "Satun" },
  { th: "สมุทรปราการ", en: "Samut Prakan" },
  { th: "สมุทรสงคราม", en: "Samut Songkhram" },
  { th: "สมุทรสาคร", en: "Samut Sakhon" },
  { th: "สระแก้ว", en: "Sa Kaeo" },
  { th: "สระบุรี", en: "Saraburi" },
  { th: "สิงห์บุรี", en: "Sing Buri" },
  { th: "สุโขทัย", en: "Sukhothai" },
  { th: "สุพรรณบุรี", en: "Suphan Buri" },
  { th: "สุราษฎร์ธานี", en: "Surat Thani" },
  { th: "สุรินทร์", en: "Surin" },
  { th: "หนองคาย", en: "Nong Khai" },
  { th: "หนองบัวลำภู", en: "Nong Bua Lamphu" },
  { th: "อ่างทอง", en: "Ang Thong" },
  { th: "อำนาจเจริญ", en: "Amnat Charoen" },
  { th: "อุดรธานี", en: "Udon Thani" },
  { th: "อุตรดิตถ์", en: "Uttaradit" },
  { th: "อุทัยธานี", en: "Uthai Thani" },
  { th: "อุบลราชธานี", en: "Ubon Ratchathani" },
];

const PROVINCE_SET = new Set(PROVINCES.map((p) => p.th));
export const isProvince = (v: string) => PROVINCE_SET.has(v);

export function provinceLabel(th: string | null | undefined, locale: string): string {
  if (!th) return "";
  if (locale !== "en") return th;
  return PROVINCES.find((p) => p.th === th)?.en ?? th;
}

/** Best-effort province from a free-text Thai/English address. */
export function detectProvince(address: string | null | undefined): string | null {
  if (!address) return null;
  const a = address.toLowerCase();
  if (/กรุงเทพ|กทม|bangkok/.test(a)) return "กรุงเทพมหานคร";
  // Longest names first so "นครปฐม" wins over shorter overlaps.
  const sorted = [...PROVINCES].sort((x, y) => y.th.length - x.th.length);
  for (const p of sorted) {
    if (a.includes(p.th) || a.includes(p.en.toLowerCase())) return p.th;
  }
  return null;
}

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base.length >= 3 ? base : `installer-${base || "solar"}`.replace(/-+$/, "");
}

export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length >= 4 ? `${d.slice(0, 2)}x-xxx-xx${d.slice(-2)}` : "xxx";
}

export function maskName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return first ? `${first.slice(0, 2)}${"•".repeat(Math.max(2, Math.min(6, first.length - 2)))}` : "•••";
}
