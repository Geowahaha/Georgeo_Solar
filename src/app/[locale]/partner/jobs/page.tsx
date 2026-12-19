import { getTranslations, setRequestLocale } from "next-intl/server";
import { MapPin } from "lucide-react";
import { redirect } from "@/i18n/navigation";
import { ClaimJobButton } from "@/components/marketplace/partner-forms";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { QualityChip } from "@/components/marketplace/quality-chip";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { card, field, ghostBtn } from "@/components/marketplace/ui";
import { MARKET, isProvince, leadFeeFor, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { roundKm } from "@/lib/marketplace/geo";
import { getMyInstaller, jobBoard, marketDb } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; province?: string; km?: string; grade?: string; sort?: string }>;
};

export default async function JobBoardPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) redirect({ href: "/partner/join", locale });
  const inst = me!.installer!;
  const sp = await searchParams;
  const province = sp.province && isProvince(sp.province) ? sp.province : "";
  const km = Number(sp.km) > 0 ? Number(sp.km) : undefined;
  const q = (sp.q ?? "").slice(0, 80);
  const grade = sp.grade === "hot" || sp.grade === "warm" || sp.grade === "cold" ? sp.grade : undefined;
  const sort = sp.sort === "quality" ? "quality" : "near";
  const jobs = await jobBoard(db!, inst, { q, province, maxKm: km, grade, sort });

  return (
    <>
      <PartnerNav installer={inst} active="jobs" />
      <h2 className="text-lg font-semibold">{t("board.title")}</h2>
      <p className="mt-1 text-sm text-neutral-400">{t("board.hint", { max: MARKET.maxInstallersPerLead })}</p>
      <form method="get" className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_190px_110px_150px_150px_auto]">
        <input name="q" defaultValue={q} placeholder={t("board.search")} className={field} />
        <ProvinceSelect name="province" locale={locale} placeholder={t("board.anyProvince")} defaultValue={province} className={field} />
        <input name="km" type="number" min={1} defaultValue={km ?? ""} placeholder={t("board.maxKm")} className={field} />
        <select name="grade" defaultValue={grade ?? ""} className={field} aria-label={t("quality.label")}>
          <option value="">{t("mk.allQuality")}</option>
          <option value="hot">{t("quality.hot")}</option>
          <option value="warm">{t("quality.warm")}</option>
          <option value="cold">{t("quality.cold")}</option>
        </select>
        <select name="sort" defaultValue={sort} className={field} aria-label={t("mk.sortLabel")}>
          <option value="near">{t("mk.sortNear")}</option>
          <option value="quality">{t("mk.sortQuality")}</option>
        </select>
        <button type="submit" className={ghostBtn}>
          {t("directory.search")}
        </button>
      </form>

      {jobs.length === 0 ? (
        <p className="mt-6 text-sm text-neutral-500">{t("board.empty")}</p>
      ) : (
        <ul className="mt-6 grid gap-4 md:grid-cols-2">
          {jobs.map((j) => {
            const d = j.details as { roofType?: string | null; roofAreaM2?: number | null; batteryId?: string | null; rightStatus?: string };
            const fee = leadFeeFor(j.size_kw, inst.lead_fee_thb, j.grade);
            return (
              <li key={j.id} className={card}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {j.size_kw ? `${Number(j.size_kw)} kW` : "-"} · {provinceLabel(j.province, locale) || "-"}
                    </p>
                    {j.distanceKm != null ? (
                      <p className="mt-0.5 flex items-center gap-1 text-sm text-amber-300">
                        <MapPin className="h-3.5 w-3.5" /> {t("directory.away", { km: roundKm(j.distanceKm) })}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    <QualityChip grade={j.grade} score={j.score} />
                    <span className="text-xs text-neutral-500">{t("board.slots", { taken: j.takenBy, max: MARKET.maxInstallersPerLead })}</span>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  {j.budget_thb ? <span className="rounded-full bg-white/5 px-2 py-0.5">{thb(j.budget_thb, locale)}</span> : null}
                  {d.roofType ? <span className="rounded-full bg-white/5 px-2 py-0.5">{t("board.roof")}: {d.roofType}</span> : null}
                  {d.roofAreaM2 ? <span className="rounded-full bg-white/5 px-2 py-0.5">{t("board.area", { m2: Math.round(d.roofAreaM2) })}</span> : null}
                  {d.batteryId ? <span className="rounded-full bg-white/5 px-2 py-0.5">{t("board.withBattery")}</span> : null}
                  {d.rightStatus === "not_yet" ? <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-amber-300">{t("board.notRegistered")}</span> : null}
                </div>
                {j.message ? <p className="mt-2 line-clamp-3 text-sm text-neutral-300">{j.message}</p> : null}
                <p className="mt-2 text-xs text-neutral-500">
                  {j.firstName.slice(0, 2)}•• · {t("board.posted", { time: dateTime(j.created_at, locale) })}
                </p>
                {inst.status === "verified" ? (
                  <div className="mt-4">
                    <ClaimJobButton leadId={j.id} label={t("board.claim", { fee: thb(fee, locale) })} />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
