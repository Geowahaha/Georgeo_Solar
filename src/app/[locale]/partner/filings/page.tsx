import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { cancelFilingAction } from "@/actions/saas";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card } from "@/components/marketplace/ui";
import { FilingPayForm } from "@/components/saas/forms";
import { MARKET } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { currentInstaller } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  order_no: number;
  permit_id: string;
  status: string;
  fee_thb: number;
  fee_status: string;
  payment_ref: string | null;
  team_note: string | null;
  utility_ref: string | null;
  created_at: string;
  installer_customers: { full_name: string } | null;
};

export default async function FilingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;
  const { data } = await db
    .from("permit_orders")
    .select("id, order_no, permit_id, status, fee_thb, fee_status, payment_ref, team_note, utility_ref, created_at, installer_customers(full_name)")
    .eq("installer_id", inst.id)
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const due = rows.filter((r) => r.fee_status === "due");
  const dueTotal = due.reduce((s, r) => s + Number(r.fee_thb), 0);
  const active = rows.filter((r) => ["requested", "in_review", "need_info", "filed"].includes(r.status)).length;
  const approved = rows.filter((r) => r.status === "approved").length;

  return (
    <>
      <PartnerNav installer={inst} active="filings" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [t("filing.active"), active],
          [t("filing.approved"), approved],
          [t("filing.due"), thb(dueTotal, locale)],
        ].map(([k, v]) => (
          <div key={String(k)} className={card}>
            <p className="text-xs text-neutral-400">{k}</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-neutral-400">{t("filing.howItWorks")}</p>

      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">
          {t("filing.none")}{" "}
          <Link href="/partner/customers" className="text-amber-300 underline">
            {t("quotes.pickCustomer")}
          </Link>
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.id} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/partner/permits/${r.permit_id}`} className="font-semibold text-amber-300 hover:underline">
                  #{r.order_no} · {r.installer_customers?.full_name}
                </Link>
                <span className="rounded-full bg-white/10 px-3 py-0.5 text-xs">{t(`filingStates.${r.status}`)}</span>
              </div>
              <p className="mt-1 text-xs text-neutral-500">
                {dateTime(r.created_at, locale)} · {t("filing.fee")} {thb(r.fee_thb, locale)} · {t(`filing.feeStates.${r.fee_status}`)}
                {r.utility_ref ? ` · ${t("filing.utilityRef")} ${r.utility_ref}` : ""}
              </p>
              {r.team_note ? <p className="mt-2 text-sm whitespace-pre-line text-neutral-200">{r.team_note}</p> : null}
              {["requested", "need_info"].includes(r.status) ? (
                <form action={cancelFilingAction} className="mt-2">
                  <input type="hidden" name="orderId" value={r.id} />
                  <button className="text-xs text-neutral-500 hover:text-red-300">{t("filing.cancel")}</button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {due.length > 0 ? (
        <section className={`${card} mt-8`}>
          <h3 className="font-semibold">{t("filing.payTitle")}</h3>
          <p className="mb-3 text-sm text-neutral-400">
            {t("filing.payTo", { id: MARKET.payment.promptPayId, name: MARKET.payment.accountName })}
          </p>
          <FilingPayForm>
            {due.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="orderIds" value={r.id} defaultChecked className="accent-amber-400" />
                #{r.order_no} · {thb(r.fee_thb, locale)}
                {r.payment_ref ? <span className="text-xs text-neutral-500">({r.payment_ref})</span> : null}
              </label>
            ))}
          </FilingPayForm>
        </section>
      ) : null}
    </>
  );
}
