import { z } from "zod";
import { isProvince } from "@/lib/marketplace/config";

export const BUSINESS_SEGMENTS = ["factory", "cold_chain", "hospitality", "institution", "retail", "other"] as const;
export type BusinessSegment = (typeof BUSINESS_SEGMENTS)[number];

export const SEGMENT_LABEL: Record<BusinessSegment, { th: string; en: string }> = {
  factory: { th: "โรงงานหรือโกดัง", en: "Factory or warehouse" },
  cold_chain: { th: "ห้องเย็น โรงน้ำแข็ง แปรรูปอาหาร", en: "Cold storage or food processing" },
  hospitality: { th: "โรงแรม รีสอร์ต อพาร์ตเมนต์", en: "Hotel, resort or apartments" },
  institution: { th: "โรงเรียน โรงพยาบาล คลินิก", en: "School, hospital or clinic" },
  retail: { th: "ร้านค้า โชว์รูม ห้าง", en: "Shop, showroom or mall" },
  other: { th: "อื่น ๆ", en: "Other" },
};

export const BUSINESS_STATUSES = ["new", "contacted", "proposal", "won", "lost"] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

/** Assumptions behind the rough size. Triage only: a site survey and load profile decide the real size. */
export const BUSINESS_ESTIMATE = {
  /** Average commercial tariff, THB per kWh. */
  tariffThb: 4.2,
  /** Share of the bill used while the sun is up. */
  daytimeShare: 0.6,
  /** kWh per installed kW per month (1,350 kWh per kWp per year). */
  kwhPerKwMonth: 1350 / 12,
  /** Usable roof needed per kW. */
  sqmPerKw: 6,
};

/** Rough system size from the monthly bill, capped by roof area when given. Rounded to 5 kW. */
export function estimateBusinessKw(monthlyBillThb: number, roofSqm?: number | null): number {
  const e = BUSINESS_ESTIMATE;
  let kw = ((monthlyBillThb / e.tariffThb) * e.daytimeShare) / e.kwhPerKwMonth;
  if (roofSqm && roofSqm > 0) kw = Math.min(kw, roofSqm / e.sqmPerKw);
  return Math.max(5, Math.round(kw / 5) * 5);
}

const digits = (v: string) => v.replace(/[^\d]/g, "");
const optionalInt = (max: number) =>
  z.preprocess((v) => (v === "" || v == null ? undefined : Number(digits(String(v)))), z.number().int().min(1).max(max).optional());

export const businessInquirySchema = z.object({
  company: z.string().trim().min(2).max(160),
  contactName: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .transform(digits)
    .refine((v) => v.length >= 9 && v.length <= 10 && v.startsWith("0"), "phone"),
  email: z.union([z.literal(""), z.string().trim().email().max(160)]).optional(),
  province: z.string().trim().refine(isProvince, "province"),
  segment: z.enum(BUSINESS_SEGMENTS),
  monthlyBill: z.preprocess((v) => Number(digits(String(v ?? ""))), z.number().int().min(1000).max(100_000_000)),
  roofSqm: optionalInt(10_000_000),
  message: z.string().trim().max(1500).optional(),
});
export type BusinessInquiryInput = z.infer<typeof businessInquirySchema>;

/** Same rule as quotes: lower-case letters, digits, dash and underscore, at most 40. */
export const cleanRef = (v: unknown) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 40) || null;
