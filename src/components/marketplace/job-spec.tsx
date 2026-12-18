import { getTranslations } from "next-intl/server";
import { getInverter } from "@/lib/subsidy/catalog";

const chip = "rounded-full bg-white/5 px-2.5 py-0.5 text-xs";

/** Spec chips for a job post: inverter type, battery, roof, subsidy program. Never contact details. */
export async function JobSpec({ details, source }: { details: Record<string, unknown>; source: string }) {
  const t = await getTranslations("Market");
  const d = details as {
    inverterId?: string;
    batteryId?: string | null;
    roofType?: string | null;
    roofAreaM2?: number | null;
    rightStatus?: string;
  };
  const kind = d.inverterId ? getInverter(d.inverterId)?.kind : undefined;
  return (
    <div className="flex flex-wrap gap-1.5">
      {source === "subsidy" ? <span className={`${chip} bg-amber-400/10 text-amber-300`}>{t("market.subsidy")}</span> : null}
      {kind ? <span className={chip}>{t(`market.${kind}`)}</span> : null}
      {d.batteryId ? <span className={chip}>{t("market.battery")}</span> : null}
      {d.roofType ? (
        <span className={chip}>
          {t("board.roof")}: {d.roofType}
        </span>
      ) : null}
      {d.roofAreaM2 ? <span className={chip}>{t("board.area", { m2: Math.round(d.roofAreaM2) })}</span> : null}
      {d.rightStatus === "not_yet" ? <span className={chip}>{t("board.notRegistered")}</span> : null}
    </div>
  );
}
