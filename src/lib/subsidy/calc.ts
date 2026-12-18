import {
  PANEL,
  SUBSIDY_THB,
  TARIFF_THB_PER_KWH,
  VAT_RATE,
  YIELD_KWH_PER_KWP_YEAR,
  PROGRAM,
  getBattery,
  getInverter,
  getSize,
  type SystemSizeKw,
} from "./catalog";

export type QuoteSelection = {
  sizeKw: SystemSizeKw;
  inverterId: string;
  batteryId: string | null;
  extraPanels: number;
  /** Customer has a government subsidy approval to apply. */
  applySubsidy: boolean;
};

export type QuoteLine = { key: string; amountThb: number };

export type QuoteBreakdown = {
  sizeKw: SystemSizeKw;
  inverterId: string;
  batteryId: string | null;
  panels: number;
  extraPanels: number;
  maxExtraPanels: number;
  dcKwp: number;
  lines: QuoteLine[];
  totalInclVat: number;
  preVat: number;
  vat: number;
  subsidy: number;
  /** Net cost after the subsidy. */
  customerPays: number;
  /**
   * How the state pays the subsidy (no loan): "vendor" = straight to the installer for
   * 3–4.99 kWp, "promptpay" = refunded to the customer for 5–10 kWp. null = no subsidy.
   */
  subsidyPayout: "vendor" | "promptpay" | null;
  /** What the customer pays the installer up front. */
  upfrontThb: number;
  estAnnualKwh: number;
  estAnnualSavingsThb: number;
  /** Years to recover what the customer pays; 0 when nothing to pay. */
  paybackYears: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** How many extra panels fit before the DC capacity reaches the size's limit. */
export function maxExtraPanels(sizeKw: SystemSizeKw): number {
  const size = getSize(sizeKw);
  if (!size) return 0;
  const maxPanels = Math.floor((size.maxKwp * 1000) / PANEL.watt);
  return Math.max(0, maxPanels - size.basePanels);
}

export class QuoteError extends Error {}

/**
 * Single source of truth for quote math (used by the browser and the server).
 * Prices in the catalog include VAT; pre-VAT and VAT are derived from the total.
 */
export function computeQuote(sel: QuoteSelection): QuoteBreakdown {
  const size = getSize(sel.sizeKw);
  if (!size) throw new QuoteError("Unknown system size");

  const inverter = getInverter(sel.inverterId);
  const basePrice = inverter?.priceBySize[sel.sizeKw];
  if (!inverter || basePrice == null) {
    throw new QuoteError("Inverter is not available for this size");
  }

  const battery = getBattery(sel.batteryId);
  if (sel.batteryId && !battery) throw new QuoteError("Unknown battery");
  if (battery && inverter.kind !== "hybrid") {
    throw new QuoteError("Batteries need a hybrid inverter");
  }

  const cap = maxExtraPanels(sel.sizeKw);
  const extra = Math.trunc(sel.extraPanels);
  if (!Number.isFinite(extra) || extra < 0 || extra > cap) {
    throw new QuoteError(`Extra panels must be between 0 and ${cap}`);
  }

  const lines: QuoteLine[] = [{ key: "package", amountThb: basePrice }];
  if (extra > 0) lines.push({ key: "extraPanels", amountThb: extra * PANEL.extraPriceThb });
  if (battery) lines.push({ key: "battery", amountThb: battery.priceThb });

  const totalInclVat = lines.reduce((s, l) => s + l.amountThb, 0);
  const preVat = round2(totalInclVat / (1 + VAT_RATE));
  const vat = round2(totalInclVat - preVat);

  const subsidy =
    sel.applySubsidy && size.subsidyEligible ? Math.min(SUBSIDY_THB, totalInclVat) : 0;
  const customerPays = Math.max(0, totalInclVat - subsidy);

  const panels = size.basePanels + extra;
  const dcKwp = round2((panels * PANEL.watt) / 1000);
  const subsidyPayout =
    subsidy > 0 ? (dcKwp < PROGRAM.directToVendorBelowKwp ? "vendor" : "promptpay") : null;
  const upfrontThb = subsidyPayout === "promptpay" ? totalInclVat : customerPays;
  const estAnnualKwh = Math.round(dcKwp * YIELD_KWH_PER_KWP_YEAR);
  const estAnnualSavingsThb = Math.round(estAnnualKwh * TARIFF_THB_PER_KWH);
  const paybackYears =
    customerPays > 0 && estAnnualSavingsThb > 0
      ? Math.round((customerPays / estAnnualSavingsThb) * 10) / 10
      : 0;

  return {
    sizeKw: sel.sizeKw,
    inverterId: inverter.id,
    batteryId: battery?.id ?? null,
    panels,
    extraPanels: extra,
    maxExtraPanels: cap,
    dcKwp,
    lines,
    totalInclVat,
    preVat,
    vat,
    subsidy,
    customerPays,
    subsidyPayout,
    upfrontThb,
    estAnnualKwh,
    estAnnualSavingsThb,
    paybackYears,
  };
}

/** Cheapest package price for a size, used by the budget filter. */
export function startingPrice(prices: number[]): number {
  return prices.length ? Math.min(...prices) : 0;
}
