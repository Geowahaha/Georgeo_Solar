/**
 * PEA / MEA registration of solar installers (โซลาร์ภาคประชาชน).
 *
 * Both utilities publish their list of registered installers, with the company's legal name and
 * 13-digit juristic number next to each registration number. Neither offers an interface for
 * other systems: MEA's robots.txt disallows automated queries and PEA's site sits behind bot
 * protection. So this platform never fetches those pages itself. It builds the link to the
 * official search, a person reads the result, and we record what the official page showed.
 */
export type Utility = "PEA" | "MEA";
export const UTILITIES: Utility[] = ["PEA", "MEA"];

/** A check older than this is due again: installers can be removed from the official list. */
export const UTILITY_RECHECK_DAYS = 90;

export const UTILITY_NAME: Record<Utility, { th: string; en: string }> = {
  PEA: { th: "การไฟฟ้าส่วนภูมิภาค (กฟภ.)", en: "Provincial Electricity Authority (PEA)" },
  MEA: { th: "การไฟฟ้านครหลวง (กฟน.)", en: "Metropolitan Electricity Authority (MEA)" },
};

const SEARCH: Record<Utility, string> = {
  PEA: "https://peoplesolar.pea.co.th/vendors",
  MEA: "https://peoplesolar.mea.or.th/vendor",
};

/** Link to the utility's own search page, pre-filled. `q` may be a tax ID, a registration number or a name. */
export function officialSearchUrl(utility: Utility, q?: string | null): string {
  const v = (q ?? "").trim();
  return v ? `${SEARCH[utility]}?q=${encodeURIComponent(v)}` : SEARCH[utility];
}

/**
 * Registration numbers are five digits on both lists; PEA writes them with a leading P.
 * Returns the number the way the utility shows it (P00393 / 00665), or null when it cannot be one.
 */
export function normalizeRegistrationNo(utility: Utility, raw: string | null | undefined): string | null {
  const v = (raw ?? "").trim().toUpperCase().replace(/[\s.-]/g, "");
  if (!v) return null;
  const m = utility === "PEA" ? /^P?(\d{1,5})$/.exec(v) : /^(\d{1,5})$/.exec(v);
  if (!m || Number(m[1]) === 0) return null;
  const digits = m[1].padStart(5, "0");
  return utility === "PEA" ? `P${digits}` : digits;
}

export const digitsOnly = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** 13 digits written the way the official lists print them: 0-1055-65198-99-1. */
export function formatTaxId(v: string | null | undefined): string {
  const d = digitsOnly(v);
  return d.length === 13 ? `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}` : (v ?? "");
}

export type UtilityState = { pea_verified_at?: string | null; mea_verified_at?: string | null; pea_vendor_code?: string | null; mea_vendor_code?: string | null };

/** The registrations that were confirmed on the official lists, with when. */
export function confirmedRegistrations(i: UtilityState): { utility: Utility; code: string; checkedAt: string; due: boolean }[] {
  const out: { utility: Utility; code: string; checkedAt: string; due: boolean }[] = [];
  const add = (utility: Utility, code?: string | null, at?: string | null) => {
    const c = code?.trim();
    if (!c || !at) return;
    out.push({ utility, code: c, checkedAt: at, due: Date.now() - new Date(at).getTime() > UTILITY_RECHECK_DAYS * 864e5 });
  };
  add("PEA", i.pea_vendor_code, i.pea_verified_at);
  add("MEA", i.mea_vendor_code, i.mea_verified_at);
  return out;
}
