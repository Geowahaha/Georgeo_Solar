import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { InstallerForm } from "@/components/marketplace/installer-form";
import { card, primaryBtn } from "@/components/marketplace/ui";
import { MARKET } from "@/lib/marketplace/config";
import { thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketEnabled } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.join");
  const tm = await getTranslations("Market");
  const me = marketEnabled() ? await getMyInstaller() : null;
  if (me?.installer) redirect({ href: "/partner", locale });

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
      {!marketEnabled() ? (
        <p className="text-neutral-400">{tm("comingSoon")}</p>
      ) : !me ? (
        <div className={`${card} max-w-xl`}>
          <p className="flex items-start gap-2 text-neutral-300">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /> {t("loginFirst")}
          </p>
          <Link
            href={{ pathname: "/login", query: { next: locale === "en" ? "/en/partner/join" : "/partner/join" } }}
            className={`${primaryBtn} mt-4`}
          >
            {t("login")}
          </Link>
        </div>
      ) : (
        <InstallerForm mode="join" defaultEmail={me.user.email} />
      )}
    </div>
  );
}
