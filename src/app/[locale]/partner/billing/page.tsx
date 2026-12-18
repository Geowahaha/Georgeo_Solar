import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { PayForm } from "@/components/marketplace/partner-forms";
import { card } from "@/components/marketplace/ui";
import { MARKET } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type FeeRow = {
  id: string;
  accepted_at: string | null;
  fee_thb: number;
  fee_status: string;
  payment_ref: string | null;
  market_leads: { full_name: string } | null;
};

export default async function BillingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.partner");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) redirect({ href: "/partner/join", locale });
  const inst = me!.installer!;

  const { data } = await db!
    .from("lead_offers")
    .select("id, accepted_at, fee_thb, fee_status, payment_ref, market_leads(full_name)")
    .eq("installer_id", inst.id)
    .neq("fee_status", "none")
    .order("accepted_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as FeeRow[];
  const due = rows.filter((r) => r.fee_status === "due").reduce((s, r) => s + Number(r.fee_thb), 0);

  return (
    <>
      <PartnerNav installer={inst} active="billing" />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={card}>
          <p className="text-xs text-neutral-400">{t("total")}</p>
          <p className="mt-1 text-3xl font-bold text-amber-300">{thb(due, locale)}</p>
          <p className="mt-2 text-xs text-neutral-500">
            {t("billingBody", { days: MARKET.paymentTermsDays, limit: thb(MARKET.creditLimitThb, locale) })}
          </p>
        </div>
        <div className={card}>
          <p className="text-xs text-neutral-400">{t("payTo")}</p>
          <p className="mt-1 text-xl font-semibold">{MARKET.payment.promptPayId}</p>
          <p className="text-sm text-neutral-400">{MARKET.payment.accountName}</p>
        </div>
      </div>

      <h2 className="mt-8 mb-3 text-lg font-semibold">{t("billingTitle")}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">{t("noFees")}</p>
      ) : (
        <PayForm>
          <div className="overflow-x-auto rounded-2xl border border-white/10">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-left text-xs text-neutral-400">
                <tr>
                  <th className="px-4 py-2" />
                  <th className="px-4 py-2">{t("date")}</th>
                  <th className="px-4 py-2">{t("customer")}</th>
                  <th className="px-4 py-2">{t("fee")}</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-white/5">
                    <td className="px-4 py-2">
                      {r.fee_status === "due" ? (
                        <input type="checkbox" name="offerIds" value={r.id} defaultChecked className="accent-amber-400" />
                      ) : null}
                    </td>
                    <td className="px-4 py-2">{r.accepted_at ? dateTime(r.accepted_at, locale) : "-"}</td>
                    <td className="px-4 py-2">{r.market_leads?.full_name ?? "-"}</td>
                    <td className="px-4 py-2">{thb(r.fee_thb, locale)}</td>
                    <td className="px-4 py-2 text-xs">
                      {t(`feeStates.${r.fee_status}`)}
                      {r.payment_ref && r.fee_status === "due" ? <span className="block text-neutral-500">{r.payment_ref}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </PayForm>
      )}
    </>
  );
}
