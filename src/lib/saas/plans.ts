/**
 * JDSOLAR Pro plans for installers. Change prices and limits here; nothing else hard-codes them.
 * PLACEHOLDERS to confirm with JDSOLAR: prices, limits, yearly discount.
 */
import type { InstallerRow } from "@/lib/marketplace/types";

export const PLAN_IDS = ["free", "pro"] as const;
export type PlanId = (typeof PLAN_IDS)[number];
export type PaidPlanId = Exclude<PlanId, "free">;

export type Plan = {
  id: PlanId;
  /** THB per month, VAT included. */
  monthlyThb: number;
  /** THB for 12 months paid at once (2 months free). */
  yearlyThb: number;
  /** null = unlimited. */
  maxCustomers: number | null;
  quotesPerMonth: number | null;
  permitPacksPerMonth: number | null;
  /** Hide the "made with JDSOLAR Pro" line on customer quotes. */
  whiteLabel: boolean;
  /** Ranked ahead of free installers at the same distance when marketplace leads are matched. */
  priorityLeads: boolean;
  /** % off the done-for-you permit filing service. */
  filingDiscountPct: number;
};

/**
 * The tools are the hook, so Free is generous. Money comes from outcomes (permit filing done,
 * leads, commissions); Pro is a cheap upgrade for busy shops.
 */
export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: "free",
    monthlyThb: 0,
    yearlyThb: 0,
    maxCustomers: null,
    quotesPerMonth: 30,
    permitPacksPerMonth: 10,
    whiteLabel: false,
    priorityLeads: false,
    filingDiscountPct: 0,
  },
  pro: {
    id: "pro",
    monthlyThb: 490,
    yearlyThb: 4_900,
    maxCustomers: null,
    quotesPerMonth: null,
    permitPacksPerMonth: null,
    whiteLabel: true,
    priorityLeads: true,
    filingDiscountPct: 20,
  },
};

export const priceFor = (plan: PaidPlanId, months: 1 | 12) =>
  months === 12 ? PLANS[plan].yearlyThb : PLANS[plan].monthlyThb;

/**
 * Done-for-you permit filing: our team + partner engineer take the pack to approval.
 * Charged only when the utility approves. PLACEHOLDER prices to confirm.
 */
export const FILING = {
  priceByKwp: [
    { minKwp: 0, thb: 1_500 },
    { minKwp: 5, thb: 2_000 },
    { minKwp: 10.01, thb: 3_000 },
  ],
  /** Shown to installers as the usual turnaround once documents are complete. */
  typicalDays: "14–30",
} as const;

/** Documents the installer can attach to a filing order. */
export const FILING_FILE_KINDS = ["id_card", "bill", "house_reg", "poa", "roof_photos", "datasheets", "other"] as const;

export function filingPrice(kwp: number, plan: Plan): number {
  const base = [...FILING.priceByKwp].reverse().find((b) => kwp >= b.minKwp)?.thb ?? FILING.priceByKwp[0].thb;
  return Math.round(base * (1 - plan.filingDiscountPct / 100));
}

/** The plan in force now: a paid plan counts only until plan_until. */
export function activePlan(i: Pick<InstallerRow, "plan" | "plan_until"> | null | undefined, now = new Date()): Plan {
  const id = i?.plan ?? "free";
  if (id === "free" || !i?.plan_until || new Date(i.plan_until) < now) return PLANS.free;
  return PLANS[id] ?? PLANS.free;
}

/** First instant of this month in Bangkok time, as an ISO string (limits reset monthly). */
export function monthStartIso(now = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), 1) - 7 * 3600_000).toISOString();
}

/** New expiry after paying for `months`: extends a running plan, otherwise starts now. */
export function extendPlan(currentUntil: string | null | undefined, months: number, now = new Date()): string {
  const base = currentUntil && new Date(currentUntil) > now ? new Date(currentUntil) : now;
  const d = new Date(base);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString();
}
