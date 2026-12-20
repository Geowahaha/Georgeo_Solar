import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { InstallerForm } from "@/components/marketplace/installer-form";
import { card, primaryBtn } from "@/components/marketplace/ui";
import { thb } from "@/lib/marketplace/format";
import { MARKET, provinceLabel } from "@/lib/marketplace/config";
import { waitingDemand } from "@/lib/marketplace/growth";
import { getMyInstaller, marketDb, marketEnabled } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { locale } = await params;
  const ref = (await searchParams).ref?.toLowerCase().slice(0, 60) ?? null;
  setRequestLocale(locale);
  const t = await getTranslations("Market.join");
  const tm = await getTranslations("Market");
  const me = marketEnabled() ? await getMyInstaller() : null;
  if (me?.installer) redirect({ href: "/partner", locale });

  const db = marketDb();
  const demand = db ? await waitingDemand(db).catch(() => null) : null;
  const steps = [t("how1"), t("how2"), t("how3"), t("how4", { fee: thb(MARKET.defaultLeadFeeThb, locale) })];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold">{t("title")}</h1>
        <p className="mt-2 max-w-2xl text-neutral-300">{t("subtitle")}</p>
        <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={i} className={`${card} flex gap-3 text-sm`}>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-black">
                {i + 1}
              </span>
              {s}
            </li>
          ))}
        </ol>
      </div>
      {MARKET.freeLaunch ? (
        <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.06] p-5">
          <p className="text-lg font-semibold text-emerald-300">{t("freeTitle")}</p>
          <p className="mt-1 text-sm text-neutral-300">{t("freeBody")}</p>
          {demand && demand.total > 0 ? (
            <div className="mt-4">
              <p className="text-sm font-semibold">{t("waiting", { count: demand.total })}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {demand.byProvince.slice(0, 12).map((d) => (
                  <li key={d.province} className="rounded-full border border-white/15 px-3 py-1 text-xs text-neutral-200">
                    {provinceLabel(d.province, locale) || d.province} · {d.waiting}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {!marketEnabled() ? (
        <p className="text-neutral-400">{tm("comingSoon")}</p>
      ) : !me ? (
        <div className={`${card} max-w-xl`}>
          <p className="flex items-start gap-2 text-neutral-300">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> {t("loginFirst")}
          </p>
          <Link
            href={{ pathname: "/login", query: { next: `${locale === "en" ? "/en" : ""}/partner/join${ref ? `?ref=${encodeURIComponent(ref)}` : ""}` } }}
            className={`${primaryBtn} mt-4`}
          >
            {t("login")}
          </Link>
        </div>
      ) : (
        <InstallerForm mode="join" defaultEmail={me.user.email} refCode={ref} />
      )}
    </div>
  );
}
