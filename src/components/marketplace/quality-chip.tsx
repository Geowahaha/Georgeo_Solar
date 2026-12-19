import { getTranslations } from "next-intl/server";

const TONE = {
  hot: "bg-rose-500/15 text-rose-200 ring-rose-400/40",
  warm: "bg-amber-400/15 text-amber-200 ring-amber-400/40",
  cold: "bg-sky-400/10 text-sky-200 ring-sky-400/30",
  none: "bg-white/5 text-neutral-400 ring-white/10",
} as const;
const BAR = { hot: "bg-rose-400", warm: "bg-amber-400", cold: "bg-sky-400", none: "bg-neutral-600" } as const;

/** Lead quality as a labelled chip with a small score bar. */
export async function QualityChip({ grade, score }: { grade: "hot" | "warm" | "cold" | null; score: number | null }) {
  const t = await getTranslations("Market.quality");
  const g = grade ?? "none";
  const pct = Math.max(0, Math.min(100, Math.round(score ?? 0)));
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ${TONE[g]}`} title={t("label")}>
      {t(g)}
      {score != null ? (
        <>
          <span className="h-1 w-10 overflow-hidden rounded-full bg-white/10">
            <span className={`block h-full rounded-full ${BAR[g]}`} style={{ width: `${pct}%` }} />
          </span>
          <span className="tabular-nums opacity-80">{pct}</span>
        </>
      ) : null}
    </span>
  );
}
