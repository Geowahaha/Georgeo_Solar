import { BadgeCheck, Zap } from "lucide-react";
import { getTranslations } from "next-intl/server";

export type TrustInfo = {
  status?: string | null;
  utility_verified_at?: string | null;
  pea_vendor_code?: string | null;
  mea_vendor_code?: string | null;
};

/** Which utility badge an installer has earned: only codes an admin checked count. */
export function utilityBadge(i: TrustInfo): { who: string; codes: string[] } | null {
  if (!i.utility_verified_at) return null;
  const pea = i.pea_vendor_code?.trim();
  const mea = i.mea_vendor_code?.trim();
  if (!pea && !mea) return null;
  return { who: [pea && "PEA", mea && "MEA"].filter(Boolean).join(" / "), codes: [pea, mea].filter((c): c is string => Boolean(c)) };
}

/**
 * The two trust badges. An installer that has not passed a check simply gets no badge for it;
 * `showUnverified` adds a neutral label for listings that passed nothing.
 */
export async function TrustBadges({ i, compact = false, showUnverified = false }: { i: TrustInfo; compact?: boolean; showUnverified?: boolean }) {
  const t = await getTranslations("Market.trust");
  const jd = i.status === "verified";
  const util = utilityBadge(i);
  const base = `inline-flex items-center gap-1 rounded-full font-medium ${compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"}`;
  if (!jd && !util) {
    return showUnverified ? <span className={`${base} border border-white/10 text-neutral-500`}>{t("unverified")}</span> : null;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {jd ? (
        <span className={`${base} bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30`} title={t("jdHint")}>
          <BadgeCheck className="h-3.5 w-3.5" /> {t("jd")}
        </span>
      ) : null}
      {util ? (
        <span className={`${base} bg-sky-400/15 text-sky-300 ring-1 ring-sky-400/30`} title={t("utilityHint")}>
          <Zap className="h-3.5 w-3.5" /> {t("utility", { who: util.who })}
          <span className="text-sky-200/70">· {t("code", { code: util.codes.join(" / ") })}</span>
        </span>
      ) : null}
    </span>
  );
}
