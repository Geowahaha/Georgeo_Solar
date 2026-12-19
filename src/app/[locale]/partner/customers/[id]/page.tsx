import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { deleteCustomerAction, setCustomerStageAction } from "@/actions/saas";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card, field, ghostBtn, primaryBtn } from "@/components/marketplace/ui";
import { CustomerForm, PermitForm } from "@/components/saas/forms";
import { dateTime, thb } from "@/lib/marketplace/format";
import { CUSTOMER_STAGES, currentInstaller, satelliteUrl, type CustomerRow, type InstallerQuoteRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

export default async function CustomerPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;
  const { data } = await db.from("installer_customers").select("*").eq("id", id).eq("installer_id", inst.id).maybeSingle();
  if (!data) notFound();
  const c = data as CustomerRow;
  const [{ data: quotes }, { data: permits }] = await Promise.all([
    db.from("installer_quotes").select("id, quote_no, status, system_kwp, totals, created_at").eq("customer_id", c.id).order("created_at", { ascending: false }),
    db.from("installer_permits").select("id, utility, input, ai, created_at, permit_orders(status)").eq("customer_id", c.id).order("created_at", { ascending: false }),
  ]);
  const qs = (quotes ?? []) as Pick<InstallerQuoteRow, "id" | "quote_no" | "status" | "system_kwp" | "totals" | "created_at">[];
  type P = { id: string; utility: string; input: { systemKwp?: number }; ai: boolean; created_at: string; permit_orders: { status: string } | { status: string }[] | null };
  const ps = (permits ?? []) as P[];
  const sat = satelliteUrl(c.lat, c.lng);
  const lastKwp = qs[0]?.system_kwp ?? null;

  return (
    <>
      <PartnerNav installer={inst} active="customers" />
      <Link href="/partner/customers" className="text-sm text-neutral-400 hover:text-white">
        ← {t("customers.title")}
      </Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">{c.full_name}</h2>
        <form action={setCustomerStageAction} className="flex gap-2">
          <input type="hidden" name="customerId" value={c.id} />
          <select name="stage" defaultValue={c.stage} className={field} aria-label={t("customers.stage")}>
            {CUSTOMER_STAGES.map((s) => (
              <option key={s} value={s}>
                {t(`stages.${s}`)}
              </option>
            ))}
          </select>
          <button className={ghostBtn}>{t("customer.setStage")}</button>
        </form>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">{t("quote.title")}</h3>
              <Link href={`/partner/quotes/new?customer=${c.id}`} className={primaryBtn}>
                {t("quote.new")}
              </Link>
            </div>
            {qs.length === 0 ? (
              <p className="text-sm text-neutral-500">{t("quote.none")}</p>
            ) : (
              <ul className="divide-y divide-white/5 text-sm">
                {qs.map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/partner/quotes/${q.id}`} className="text-amber-300 hover:underline">
                      {q.quote_no} · {q.system_kwp} kWp
                    </Link>
                    <span className="text-neutral-400">
                      {thb(q.totals.customerPays, locale)} · {t(`quoteStates.${q.status}`)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={card}>
            <h3 className="font-semibold">{t("permit.title")}</h3>
            <p className="mb-4 text-sm text-neutral-400">{t("permit.hint")}</p>
            {ps.length > 0 ? (
              <ul className="mb-5 divide-y divide-white/5 text-sm">
                {ps.map((p) => {
                  const order = Array.isArray(p.permit_orders) ? p.permit_orders[0] : p.permit_orders;
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 py-2">
                      <Link href={`/partner/permits/${p.id}`} className="text-amber-300 hover:underline">
                        {p.utility} · {p.input.systemKwp ?? "-"} kWp · {dateTime(p.created_at, locale)}
                      </Link>
                      <span className="text-xs text-neutral-400">
                        {order ? t(`filingStates.${order.status}`) : p.ai ? "AI" : t("permit.ruleMode")}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <PermitForm customerId={c.id} utility={c.utility} kwp={lastKwp} />
          </section>
        </div>

        <aside className="space-y-6">
          {sat ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sat} alt={t("customer.roofPin")} className="w-full rounded-2xl border border-white/10" />
          ) : null}
          <section className={card}>
            <h3 className="mb-4 font-semibold">{t("customer.details")}</h3>
            <CustomerForm locale={locale} customer={c} />
          </section>
          <form action={deleteCustomerAction}>
            <input type="hidden" name="customerId" value={c.id} />
            <button className="text-xs text-red-300/80 hover:text-red-300">{t("customer.delete")}</button>
          </form>
        </aside>
      </div>
    </>
  );
}
