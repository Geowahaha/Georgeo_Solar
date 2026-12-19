import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card } from "@/components/marketplace/ui";
import { dateTime, thb } from "@/lib/marketplace/format";
import { currentInstaller, type InstallerQuoteRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

type Row = Pick<InstallerQuoteRow, "id" | "quote_no" | "status" | "system_kwp" | "totals" | "created_at" | "viewed_at"> & {
  installer_customers: { full_name: string } | null;
};

export default async function QuotesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;
  const { data } = await db
    .from("installer_quotes")
    .select("id, quote_no, status, system_kwp, totals, created_at, viewed_at, installer_customers(full_name)")
    .eq("installer_id", inst.id)
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []) as unknown as Row[];
  const sent = rows.length;
  const accepted = rows.filter((r) => r.status === "accepted");
  const value = accepted.reduce((s, r) => s + Number(r.totals.total ?? 0), 0);

  return (
    <>
      <PartnerNav installer={inst} active="quotes" />
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [t("quotes.sent"), sent],
          [t("quotes.winRate"), sent ? `${Math.round((accepted.length / sent) * 100)}%` : "-"],
          [t("quotes.wonValue"), thb(value, locale)],
        ].map(([k, v]) => (
          <div key={String(k)} className={card}>
            <p className="text-xs text-neutral-400">{k}</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{v}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm text-neutral-400">{t("quotes.hint")}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">
          {t("quote.none")}{" "}
          <Link href="/partner/customers" className="text-amber-300 underline">
            {t("quotes.pickCustomer")}
          </Link>
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-white/5 text-left text-xs text-neutral-400">
              <tr>
                <th className="px-4 py-2">{t("quotes.no")}</th>
                <th className="px-4 py-2">{t("customer.name")}</th>
                <th className="px-4 py-2">kWp</th>
                <th className="px-4 py-2">{t("quote.customerPays")}</th>
                <th className="px-4 py-2">{t("quotes.status")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-white/5 hover:bg-white/5">
                  <td className="px-4 py-2.5">
                    <Link href={`/partner/quotes/${r.id}`} className="text-amber-300 hover:underline">
                      {r.quote_no}
                    </Link>
                    <span className="block text-xs text-neutral-500">{dateTime(r.created_at, locale)}</span>
                  </td>
                  <td className="px-4 py-2.5">{r.installer_customers?.full_name ?? "-"}</td>
                  <td className="px-4 py-2.5">{r.system_kwp}</td>
                  <td className="px-4 py-2.5">{thb(r.totals.customerPays, locale)}</td>
                  <td className="px-4 py-2.5">{t(`quoteStates.${r.status}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
