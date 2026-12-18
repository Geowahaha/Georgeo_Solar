/**
 * JDSOLAR subsidy package catalog.
 *
 * Every price here is in THB and INCLUDES 7% VAT. Edit this file to change what
 * customers see in the quote builder — the server recomputes every quote from this
 * catalog, so the browser can never submit its own prices.
 *
 * NOTE: seed prices are placeholders until JDSOLAR confirms its real price list.
 */

export type InverterKind = "ongrid" | "hybrid";

export type Inverter = {
  id: string;
  kind: InverterKind;
  brand: string;
  model: string;
  /** System sizes (kW) this inverter can be sold with. */
  sizes: SystemSizeKw[];
  /** Package price (inverter + base panels + mounting + install), THB incl. VAT, per size. */
  priceBySize: Partial<Record<SystemSizeKw, number>>;
  note: { th: string; en: string };
  badge?: { th: string; en: string };
};

export type Battery = {
  id: string;
  brand: string;
  capacityKwh: number;
  priceThb: number;
  warranty: { th: string; en: string };
  ipRating: string;
};

export type SystemSizeKw = 3 | 5 | 10;

export type SystemSize = {
  kw: SystemSizeKw;
  /** Panels included in every package of this size. */
  basePanels: number;
  /** Max DC capacity allowed (kWp) — extra panels are capped to stay under it. */
  maxKwp: number;
  /** Whether this size qualifies for the government rooftop subsidy. */
  subsidyEligible: boolean;
};

export const VAT_RATE = 0.07;

/** Government "โซลาร์ภาคประชาชน" support, THB. Set to 0 to switch the program off. */
export const SUBSIDY_THB: number = 75_000;

/** Used for the savings estimate (Thailand average yield and residential tariff). */
export const YIELD_KWH_PER_KWP_YEAR = 1_350;
export const TARIFF_THB_PER_KWH = 4.0;

export const PANEL = {
  brand: "JA Solar",
  model: "JAM72D42 Bifacial",
  watt: 640,
  extraPriceThb: 5_500,
  /** Module size (metres) — used to estimate how many panels fit on a drawn roof. */
  lengthM: 2.382,
  widthM: 1.134,
};

/**
 * Official "โซลาร์ภาคประชาชน" rules (PEA People Solar, https://peoplesolar.pea.co.th/project,
 * checked 2026-12-18):
 * - 3–10 kWp per meter (new or added capacity), panels + inverter, residential meter type 1.
 * - Subsidy = actual equipment + installation cost, capped at 75,000 THB per person (PEA + MEA).
 * - 3–4.99 kWp, no loan: the state pays the installer directly, customer pays only the rest.
 * - 5–10 kWp, no loan: customer pays in full, the state refunds them via PromptPay.
 * - With a program loan (2.5%/yr, 7–9 yrs): the state pays the bank.
 * - Tax invoices dated from 27 Oct 2569; connection request by 31 Aug 2570; connected by 30 Sep 2570.
 */
export const PROGRAM = {
  minKwp: 3,
  maxKwp: 10,
  /** Below this the subsidy goes straight to the installer. */
  directToVendorBelowKwp: 5,
  loanRatePct: 2.5,
  loanYears: "7–9",
  invoiceFrom: "2026-10-27",
  connectionRequestBy: "2027-08-31",
  connectedBy: "2027-09-30",
  officialUrl: "https://peoplesolar.pea.co.th/",
  /** Official registration (one form for PEA and MEA customers). */
  registerUrl: "https://peoplesolar.pea.co.th/register",
} as const;

export const SYSTEM_SIZES: SystemSize[] = [
  // 3 kW stays under 5 kWp so the subsidy is paid to JDSOLAR and the customer pays only the rest.
  { kw: 3, basePanels: 5, maxKwp: 4.99, subsidyEligible: true },
  { kw: 5, basePanels: 8, maxKwp: 10, subsidyEligible: true },
  // 15 × 640 W = 9.6 kWp — the program caps a meter at 10 kWp.
  { kw: 10, basePanels: 15, maxKwp: 10, subsidyEligible: true },
];

export const INVERTERS: Inverter[] = [
  {
    id: "solis-ongrid-5k",
    kind: "ongrid",
    brand: "Solis",
    model: "S6-GR1P5K",
    sizes: [3, 5],
    priceBySize: { 3: 75_000, 5: 119_000 },
    note: {
      th: "คุ้มที่สุดสำหรับใช้ไฟกลางวัน ได้สิทธิ์เต็มจำนวน จ่ายส่วนต่าง 0 บาท",
      en: "Best value for daytime use. Fully covered by the subsidy, 0 THB to pay.",
    },
    badge: { th: "คุ้มสุด", en: "Best value" },
  },
  {
    id: "huawei-ongrid-3k",
    kind: "ongrid",
    brand: "Huawei",
    model: "SUN2000-3KTL-L1",
    sizes: [3],
    priceBySize: { 3: 78_500 },
    note: {
      th: "แบรนด์พรีเมียม ระบบมอนิเตอร์ผ่านแอปครบ",
      en: "Premium brand with full app monitoring.",
    },
  },
  {
    id: "huawei-ongrid-10k",
    kind: "ongrid",
    brand: "Huawei",
    model: "SUN2000-10KTL-M1",
    sizes: [10],
    priceBySize: { 10: 219_000 },
    note: {
      th: "ระบบ 3 เฟส สำหรับบ้านใหญ่และกิจการ",
      en: "3-phase system for large homes and businesses.",
    },
  },
  {
    id: "solis-hybrid-6k",
    kind: "hybrid",
    brand: "Solis",
    model: "S6-EH1P6K",
    sizes: [3, 5],
    priceBySize: { 3: 88_000, 5: 132_000 },
    note: {
      th: "เพิ่มแบตเตอรี่ได้ทีหลังโดยไม่ต้องเปลี่ยนอินเวอร์เตอร์",
      en: "Add a battery later without replacing the inverter.",
    },
    badge: { th: "ขายดี", en: "Popular" },
  },
  {
    id: "huawei-hybrid-5k",
    kind: "hybrid",
    brand: "Huawei",
    model: "SUN2000-5KTL-L1",
    sizes: [3, 5],
    priceBySize: { 3: 96_500, 5: 139_000 },
    note: {
      th: "พร้อมอัปเกรดแผงและแบตเตอรี่ในอนาคต",
      en: "Ready for future panel and battery upgrades.",
    },
  },
  {
    id: "deye-hybrid-10k",
    kind: "hybrid",
    brand: "Deye",
    model: "SUN-10K-SG04LP3",
    sizes: [10],
    priceBySize: { 10: 245_000 },
    note: {
      th: "ไฮบริด 3 เฟส รองรับแบตเตอรี่ขนาดใหญ่",
      en: "3-phase hybrid that supports large batteries.",
    },
  },
];

export const BATTERIES: Battery[] = [
  {
    id: "jd-16",
    brand: "JDSOLAR PowerBank",
    capacityKwh: 16,
    priceThb: 95_000,
    warranty: { th: "รับประกัน 10 ปี", en: "10-year warranty" },
    ipRating: "IP65",
  },
  {
    id: "lvtopsun-16",
    brand: "LVTOPSUN G4",
    capacityKwh: 16,
    priceThb: 87_500,
    warranty: { th: "รับประกัน 10 ปี", en: "10-year warranty" },
    ipRating: "IP65",
  },
  {
    id: "dyness-16",
    brand: "Dyness",
    capacityKwh: 16,
    priceThb: 84_500,
    warranty: { th: "รับประกัน 10 ปี", en: "10-year warranty" },
    ipRating: "IP20",
  },
];

/** Included in every package. */
export const INCLUDED_SERVICES: { th: string; en: string }[] = [
  { th: "ติดตั้งตามมาตรฐาน มอก. โดยวิศวกร", en: "TIS-standard installation by engineers" },
  { th: "ดำเนินเรื่องขออนุญาตกับ กฟน./กฟภ. ให้ครบ", en: "We handle MEA/PEA permits for you" },
  { th: "ประกันอัคคีภัย 3 ปี", en: "3-year fire insurance" },
  { th: "ล้างแผงฟรี 3 ครั้ง", en: "3 free panel cleanings" },
];

export const BUDGET_RANGES = [
  { id: "all", min: 0, max: Number.POSITIVE_INFINITY },
  { id: "70-80k", min: 70_000, max: 80_000 },
  { id: "80-100k", min: 80_001, max: 100_000 },
  { id: "100k+", min: 100_001, max: Number.POSITIVE_INFINITY },
] as const;

export type BudgetRangeId = (typeof BUDGET_RANGES)[number]["id"];

export const UTILITIES = ["MEA", "PEA"] as const;
export type Utility = (typeof UTILITIES)[number];

export function getSize(kw: number): SystemSize | undefined {
  return SYSTEM_SIZES.find((s) => s.kw === kw);
}

export function getInverter(id: string): Inverter | undefined {
  return INVERTERS.find((i) => i.id === id);
}

export function getBattery(id: string | null | undefined): Battery | undefined {
  if (!id) return undefined;
  return BATTERIES.find((b) => b.id === id);
}

export function invertersForSize(kw: SystemSizeKw): Inverter[] {
  return INVERTERS.filter((i) => i.sizes.includes(kw) && i.priceBySize[kw] != null);
}

/** Company details shown on the subsidy page and printed quote. null = not confirmed yet. */
export const COMPANY = {
  name: "JDSOLAR",
  meaVendorCode: null as string | null,
  peaVendorCode: null as string | null,
  lineId: null as string | null,
  phone: null as string | null,
};
