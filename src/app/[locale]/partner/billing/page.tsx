import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { PayForm } from "@/components/marketplace/partner-forms";
import { TopUpForm } from "@/components/marketplace/wallet-forms";
import { card } from "@/components/marketplace/ui";
import { MARKET } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";
import { walletBalance } from "@/lib/marketplace/wallet";

export const dynamic = "force-dynamic";

type FeeRow = {
  id: string;
  accepted_at: string | null;
  fee_thb: number;
  fee_status: string;
  payment_ref: string | null;
  commission_thb: number;
  commission_status: string;
  deal_value_thb: number | null;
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

  const tw = await getTranslations("Market.wallet");
  const [balance, { data: ledger }, { data: topups }] = await Promise.all([
    walletBalance(db!, inst.id),
    db!.from("wallet_entries").select("id, kind, amount_thb, note, created_at").eq("installer_id", inst.id).order("created_at", { ascending: false }).limit(50),
    db!.from("wallet_topups").select("id, amount_thb, status, reason, created_at").eq("installer_id", inst.id).neq("status", "verified").order("created_at", { ascending: false }).limit(10),
  ]);
  const { data } = await db!
    .from("lead_offers")
    .select("id, accepted_at, fee_thb, fee_status, payment_ref, commission_thb, commission_status, deal_value_thb, market_leads(full_name)")
    .eq("installer_id", inst.id)
    .or("fee_status.neq.none,commission_status.neq.none")
    .order("accepted_at", { ascending: false })
    .limit(300);
  const offers = (data ?? []) as unknown as FeeRow[];
  // One line per charge: the lead fee, and the success commission once the job is won.
  const rows = offers.flatMap((r) => [
    ...(r.fee_status !== "none"
      ? [{ ...r, key: `${r.id}-fee`, label: t("lead"), amount: Number(r.fee_thb), state: r.fee_status }]
      : []),
    ...(r.commission_status !== "none"
      ? [
          {
            ...r,
            key: `${r.id}-com`,
            label: t("commission", { pct: MARKET.commissionPct }),
            amount: Number(r.commission_thb),
            state: r.commission_status,
          },
        ]
      : []),
  ]);
  const due = rows.filter((r) => r.state === "due").reduce((s, r) => s + r.amount, 0);
  const seen = new Set<string>();

  return (
    <>
      <PartnerNav installer={inst} active="billing" />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className={card}>
          <p className="text-xs text-neutral-400">{tw("balance")}</p>
          <p className={`mt-1 text-4xl font-bold ${balance > 0 ? "text-emerald-300" : "text-neutral-300"}`}>{thb(balance, locale)}</p>
          <p className="mt-3 text-xs text-neutral-400">{tw("how")}</p>
        </div>
        <div className={card}>
          <p className="mb-4 text-lg font-semibold">{tw("topUp")}</p>
          <TopUpForm
            promptPayId={MARKET.payment.promptPayId}
            accountName={MARKET.payment.accountName}
            presets={MARKET.wallet.presets}
            min={MARKET.wallet.minTopUpThb}
            max={MARKET.wallet.maxTopUpThb}
            locale={locale}
          />
        </div>
      </div>

      {(topups ?? []).length > 0 ? (
        <ul className="mt-4 space-y-2 text-sm">
          {(topups ?? []).map((tp) => (
            <li key={tp.id} className={`rounded-lg px-4 py-2 ${tp.status === "pending" ? "bg-amber-500/10 text-amber-200" : "bg-red-500/10 text-red-200"}`}>
              {dateTime(tp.created_at, locale)} · {thb(Number(tp.amount_thb), locale)} · {tw(`topupStates.${tp.status}`)}
              {tp.status === "rejected" && tp.reason ? `: ${tp.reason}` : ""}
            </li>
          ))}
        </ul>
      ) : null}

      <h2 className="mt-8 mb-3 text-lg font-semibold">{tw("ledger")}</h2>
      {(ledger ?? []).length === 0 ? (
        <p className="text-sm text-neutral-500">{tw("noLedger")}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <tbody>
              {(ledger ?? []).map((e) => (
                <tr key={e.id} className="border-t border-white/5 first:border-t-0">
                  <td className="px-4 py-2 whitespace-nowrap text-neutral-400">{dateTime(e.created_at, locale)}</td>
                  <td className="px-4 py-2">{tw(`kinds.${e.kind}`)}</td>
                  <td className={`px-4 py-2 text-right font-medium ${Number(e.amount_thb) > 0 ? "text-emerald-300" : "text-neutral-200"}`}>
                    {Number(e.amount_thb) > 0 ? "+" : ""}
                    {thb(Number(e.amount_thb), locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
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
                  <th className="px-4 py-2">{t("type")}</th>
                  <th className="px-4 py-2">{t("fee")}</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  // One checkbox per job, on its first unpaid line.
                  const box = r.state === "due" && !seen.has(r.id);
                  if (box) seen.add(r.id);
                  return (
                    <tr key={r.key} className="border-t border-white/5">
                      <td className="px-4 py-2">
                        {box ? <input type="checkbox" name="offerIds" value={r.id} defaultChecked className="accent-amber-400" /> : null}
                      </td>
                      <td className="px-4 py-2">{r.accepted_at ? dateTime(r.accepted_at, locale) : "-"}</td>
                      <td className="px-4 py-2">{r.market_leads?.full_name ?? "-"}</td>
                      <td className="px-4 py-2">{r.label}</td>
                      <td className="px-4 py-2">{thb(r.amount, locale)}</td>
                      <td className="px-4 py-2 text-xs">
                        {t(`feeStates.${r.state}`)}
                        {r.payment_ref && r.state === "due" ? <span className="block text-neutral-500">{r.payment_ref}</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PayForm>
      )}
    </>
  );
}
