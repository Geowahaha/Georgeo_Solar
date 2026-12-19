import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card } from "@/components/marketplace/ui";
import { PlanPayForm } from "@/components/saas/forms";
import { PlanWalletForm } from "@/components/marketplace/wallet-forms";
import { walletBalance } from "@/lib/marketplace/wallet";
import { MARKET } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { PLANS } from "@/lib/saas/plans";
import { currentInstaller, usageOf } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

export default async function PlanPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst, plan } = me!;
  const tw = await getTranslations("Market.wallet");
  const [usage, { data: payments }, balance] = await Promise.all([
    usageOf(db, inst.id),
    db.from("subscription_payments").select("id, plan, months, amount_thb, payment_ref, status, reported_at").eq("installer_id", inst.id).order("reported_at", { ascending: false }).limit(24),
    walletBalance(db, inst.id),
  ]);
  const limit = (n: number | null) => (n == null ? t("plan.unlimited") : String(n));
  const pro = PLANS.pro;

  return (
    <>
      <PartnerNav installer={inst} active="plan" />
      <div className={card}>
        <p className="text-xs text-neutral-400">{t("plan.current")}</p>
        <p className="mt-1 text-2xl font-bold text-amber-300">
          {t(`plan.names.${plan.id}`)}
          {plan.id !== "free" && inst.plan_until ? <span className="ml-2 text-sm font-normal text-neutral-400">{t("plan.until", { date: dateTime(inst.plan_until, locale) })}</span> : null}
        </p>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <p>{t("plan.useQuotes", { used: usage.quotesThisMonth, limit: limit(plan.quotesPerMonth) })}</p>
          <p>{t("plan.usePermits", { used: usage.permitsThisMonth, limit: limit(plan.permitPacksPerMonth) })}</p>
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {(["free", "pro"] as const).map((id) => {
          const p = PLANS[id];
          const features = [
            t("plan.f.crm"),
            t("plan.f.quotes", { n: limit(p.quotesPerMonth) }),
            t("plan.f.permits", { n: limit(p.permitPacksPerMonth) }),
            p.filingDiscountPct ? t("plan.f.filing", { pct: p.filingDiscountPct }) : t("plan.f.filingBase"),
            ...(p.whiteLabel ? [t("plan.f.whiteLabel")] : []),
            ...(p.priorityLeads ? [t("plan.f.priority")] : []),
          ];
          return (
            <div key={id} className={`${card} ${id === "pro" ? "border-amber-400/50" : ""}`}>
              <p className="text-lg font-semibold">{t(`plan.names.${id}`)}</p>
              <p className="mt-1 text-3xl font-bold">
                {thb(p.monthlyThb, locale)}
                {p.monthlyThb ? <span className="text-sm font-normal text-neutral-400"> / {t("plan.month")}</span> : null}
              </p>
              <ul className="mt-4 space-y-2 text-sm">
                {features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="h-4 w-4 shrink-0 text-amber-300" />
                    {f}
                  </li>
                ))}
              </ul>
              {id === "pro" ? (
                <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                  <PlanWalletForm monthly={pro.monthlyThb} yearly={pro.yearlyThb} balance={balance} locale={locale} />
                  <Link href="/partner/billing" className="block text-center text-xs text-amber-300 underline">
                    {tw("topUpLink")}
                  </Link>
                  <details className="text-xs text-neutral-400">
                    <summary className="cursor-pointer">{tw("orTransfer")}</summary>
                    <p className="my-3">{t("plan.payTo", { id: MARKET.payment.promptPayId, name: MARKET.payment.accountName })}</p>
                    <PlanPayForm plan="pro" monthly={pro.monthlyThb} yearly={pro.yearlyThb} locale={locale} />
                  </details>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {(payments ?? []).length > 0 ? (
        <section className="mt-8">
          <h3 className="mb-2 font-semibold">{t("plan.history")}</h3>
          <ul className="space-y-1 text-sm text-neutral-300">
            {(payments ?? []).map((p) => (
              <li key={p.id as string}>
                {dateTime(p.reported_at as string, locale)} · {t(`plan.names.${p.plan as "pro"}`)} {p.months as number} {t("plan.monthShort")} · {thb(p.amount_thb as number, locale)} · {p.payment_ref as string} ·{" "}
                <span className="text-amber-300">{t(`plan.payStates.${p.status as "pending"}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
