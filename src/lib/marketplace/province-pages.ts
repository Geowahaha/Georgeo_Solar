import { PROVINCES } from "@/lib/marketplace/config";
import { INVERTERS, SUBSIDY_THB, SYSTEM_SIZES, TARIFF_THB_PER_KWH, YIELD_KWH_PER_KWP_YEAR, type SystemSizeKw } from "@/lib/subsidy/catalog";

/**
 * Province landing pages (/solar/<slug>): the inbound channel. People who search
 * "ติดโซลาร์ <จังหวัด> ราคา" are the best leads there are, and they come with consent because they
 * fill in the quote form themselves. Every number on the page comes from the live catalog.
 */
export type ProvincePage = { slug: string; th: string; en: string; utility: "MEA" | "PEA" };

/** MEA serves Bangkok, Nonthaburi and Samut Prakan; PEA serves the rest of the country. */
const MEA_PROVINCES = new Set(["กรุงเทพมหานคร", "นนทบุรี", "สมุทรปราการ"]);

export const provinceSlug = (en: string) => en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const PROVINCE_PAGES: ProvincePage[] = PROVINCES.map((p) => ({
  slug: provinceSlug(p.en),
  th: p.th,
  en: p.en,
  utility: MEA_PROVINCES.has(p.th) ? "MEA" : "PEA",
}));

const BY_SLUG = new Map(PROVINCE_PAGES.map((p) => [p.slug, p]));
export const provincePage = (slug: string): ProvincePage | undefined => BY_SLUG.get(slug.toLowerCase());

export type SizeOffer = {
  kw: SystemSizeKw;
  /** Cheapest package of this size in the catalog, THB incl. VAT. */
  priceFrom: number;
  subsidy: number;
  pays: number;
  /** Rule-of-thumb monthly saving when the power is used at home. */
  monthlySaving: number;
  /** Years to earn back what the customer pays. 0 when the subsidy covers everything. */
  paybackYears: number;
};

export function sizeOffers(): SizeOffer[] {
  const offers: SizeOffer[] = [];
  for (const size of SYSTEM_SIZES) {
    const prices = INVERTERS.map((i) => i.priceBySize[size.kw]).filter((n): n is number => typeof n === "number");
    if (prices.length === 0) continue;
    const priceFrom = Math.min(...prices);
    const subsidy = size.subsidyEligible ? Math.min(SUBSIDY_THB, priceFrom) : 0;
    const pays = priceFrom - subsidy;
    const monthlySaving = Math.round((size.kw * YIELD_KWH_PER_KWP_YEAR * TARIFF_THB_PER_KWH) / 12);
    offers.push({ kw: size.kw, priceFrom, subsidy, pays, monthlySaving, paybackYears: pays > 0 ? Math.round((pays / (monthlySaving * 12)) * 10) / 10 : 0 });
  }
  return offers;
}
