/**
 * Installer quote maths (pure, shared by the builder, the server action and the customer page).
 * Amounts are THB. With pricesIncludeVat the line prices already contain 7% VAT (how most Thai
 * installers quote homes); otherwise VAT is added on top.
 */
import { z } from "zod";
import { PROGRAM, SUBSIDY_THB, VAT_RATE, YIELD_KWH_PER_KWP_YEAR } from "@/lib/subsidy/catalog";

export const quoteItemSchema = z.object({
  name: z.string().trim().min(1).max(160),
  qty: z.coerce.number().min(0).max(100_000),
  unitPrice: z.coerce.number().min(0).max(100_000_000),
});
export type QuoteItem = z.infer<typeof quoteItemSchema>;

export type QuoteInput = {
  systemKwp: number;
  items: QuoteItem[];
  discountThb: number;
  pricesIncludeVat: boolean;
  applySubsidy: boolean;
  tariffThb: number;
};

export type QuoteTotals = {
  subtotal: number;
  discount: number;
  /** Price before VAT. */
  net: number;
  vat: number;
  /** What the job costs, VAT included. */
  total: number;
  /** People Solar support applied (0 when not eligible or not applied). */
  subsidy: number;
  customerPays: number;
  /** Whether the system size is inside the People Solar range (3–10 kWp). */
  subsidyEligible: boolean;
  yearlyKwh: number;
  yearlySavings: number;
  /** Years for the customer's own money to come back from bill savings; null if no savings. */
  paybackYears: number | null;
  /** Rough 25-year saving minus what the customer pays (no degradation or tariff growth). */
  saving25y: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function subsidyEligible(kwp: number): boolean {
  return SUBSIDY_THB > 0 && kwp >= PROGRAM.minKwp && kwp <= PROGRAM.maxKwp;
}

export function computeInstallerQuote(q: QuoteInput): QuoteTotals {
  const subtotal = r2(q.items.reduce((s, i) => s + i.qty * i.unitPrice, 0));
  const discount = r2(Math.min(Math.max(q.discountThb, 0), subtotal));
  const afterDiscount = subtotal - discount;
  const net = r2(q.pricesIncludeVat ? afterDiscount / (1 + VAT_RATE) : afterDiscount);
  const total = r2(q.pricesIncludeVat ? afterDiscount : afterDiscount * (1 + VAT_RATE));
  const vat = r2(total - net);
  const eligible = subsidyEligible(q.systemKwp);
  // Support covers the actual cost, capped per person.
  const subsidy = q.applySubsidy && eligible ? r2(Math.min(SUBSIDY_THB, total)) : 0;
  const customerPays = r2(Math.max(total - subsidy, 0));
  const yearlyKwh = Math.round(q.systemKwp * YIELD_KWH_PER_KWP_YEAR);
  const yearlySavings = Math.round(yearlyKwh * q.tariffThb);
  const paybackYears = yearlySavings > 0 ? Math.round((customerPays / yearlySavings) * 10) / 10 : null;
  return {
    subtotal,
    discount,
    net,
    vat,
    total,
    subsidy,
    customerPays,
    subsidyEligible: eligible,
    yearlyKwh,
    yearlySavings,
    paybackYears,
    saving25y: Math.round(yearlySavings * 25 - customerPays),
  };
}

/** Starting lines for a new quote; the installer edits names and prices. */
export function templateItems(kwp: number, locale: string): QuoteItem[] {
  const th = locale !== "en";
  const panels = Math.max(1, Math.ceil((kwp * 1000) / 620));
  return [
    { name: th ? "แผงโซลาร์ 620 W (ระบุยี่ห้อ/รุ่น)" : "Solar panel 620 W (brand/model)", qty: panels, unitPrice: 0 },
    { name: th ? `อินเวอร์เตอร์ ${kwp} kW (ระบุยี่ห้อ/รุ่น)` : `Inverter ${kwp} kW (brand/model)`, qty: 1, unitPrice: 0 },
    { name: th ? "โครงสร้างยึดแผง + อุปกรณ์ยึด" : "Mounting structure and fixings", qty: 1, unitPrice: 0 },
    { name: th ? "สายไฟ DC/AC, เบรกเกอร์, กันฟ้าผ่า (SPD)" : "DC/AC cabling, breakers, surge protection", qty: 1, unitPrice: 0 },
    { name: th ? "ค่าติดตั้งและทดสอบระบบ" : "Installation and commissioning", qty: 1, unitPrice: 0 },
    {
      name: th ? "เดินเรื่องขออนุญาต กฟภ./กฟน. + แบบวิศวกรรับรอง" : "Utility permit + engineer-signed drawings",
      qty: 1,
      unitPrice: 0,
    },
  ];
}
