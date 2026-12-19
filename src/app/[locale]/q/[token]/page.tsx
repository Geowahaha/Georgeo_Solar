import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PrintButton } from "@/components/subsidy/print-button";
import { AnswerQuoteForm } from "@/components/saas/forms";
import { thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb, publicImageUrl } from "@/lib/marketplace/server";
import type { InstallerRow } from "@/lib/marketplace/types";
import { activePlan } from "@/lib/saas/plans";
import { satelliteUrl, type CustomerRow, type InstallerQuoteRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const ACCENT = "#fbbf24";
const dateOnly = (d: string, locale: string) =>
  new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "th-TH", { dateStyle: "medium", timeZone: "Asia/Bangkok" }).format(new Date(`${d}T12:00:00+07:00`));

/** The customer's view of an installer quote. The token in the link is the only key. */
export default async function PublicQuotePage({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const db = marketDb();
  if (!db || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) notFound();
  const { data } = await db
    .from("installer_quotes")
    .select("*, installer_customers(full_name, address, province, lat, lng), installers(id, business_name, phone, email, line_id, logo_path, slug, status, plan, plan_until, pea_vendor_code, mea_vendor_code)")
    .eq("token", token)
    .maybeSingle();
  if (!data) notFound();
  const q = data as InstallerQuoteRow & {
    installer_customers: Pick<CustomerRow, "full_name" | "address" | "province" | "lat" | "lng">;
    installers: Pick<InstallerRow, "id" | "business_name" | "phone" | "email" | "line_id" | "logo_path" | "slug" | "status" | "plan" | "plan_until" | "pea_vendor_code" | "mea_vendor_code">;
  };
  const t = await getTranslations("Saas");
  const inst = q.installers;
  const cust = q.installer_customers;

  // First open by someone other than the installer marks the quote as viewed.
  if (q.status === "sent") {
    const me = await getMyInstaller().catch(() => null);
    if (me?.installer?.id !== inst.id) {
      await db.from("installer_quotes").update({ status: "viewed", viewed_at: new Date().toISOString() }).eq("id", q.id).eq("status", "sent");
    }
  }

  const tot = q.totals;
  const logo = publicImageUrl(inst.logo_path);
  const sat = satelliteUrl(cust.lat, cust.lng, 800, 380);
  const expired = q.valid_until ? new Date(`${q.valid_until}T23:59:59+07:00`) < new Date() : false;
  const money = (n: number) => thb(n, locale);
  const plan = activePlan(inst);

  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-neutral-100 py-6 text-neutral-900 print:static print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl bg-white p-6 shadow-sm print:shadow-none sm:p-10">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-4 pb-5" style={{ borderColor: ACCENT }}>
          <div className="flex items-center gap-3">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="" className="h-14 w-14 rounded-lg object-cover" />
            ) : null}
            <div>
              <p className="text-xl font-black">{inst.business_name}</p>
              <p className="text-xs text-neutral-500">
                {[inst.phone, inst.line_id ? `LINE ${inst.line_id}` : null, inst.email].filter(Boolean).join(" · ")}
              </p>
              {inst.pea_vendor_code || inst.mea_vendor_code ? (
                <p className="text-xs text-neutral-500">
                  {[inst.pea_vendor_code ? `PEA ${inst.pea_vendor_code}` : null, inst.mea_vendor_code ? `MEA ${inst.mea_vendor_code}` : null].filter(Boolean).join(" · ")}
                </p>
              ) : null}
            </div>
          </div>
          <div className="text-sm sm:text-right">
            <p className="font-semibold">{t("public.title")}</p>
            <p className="text-neutral-500">{q.quote_no}</p>
            {q.valid_until ? <p className={`text-xs ${expired ? "text-red-600" : "text-neutral-500"}`}>{t("public.validUntil", { date: dateOnly(q.valid_until, locale) })}</p> : null}
          </div>
        </header>

        <section className="mt-5 text-sm">
          <p className="text-neutral-500">{t("public.for")}</p>
          <p className="font-semibold">{cust.full_name}</p>
          {cust.address ? <p className="text-neutral-600">{cust.address}</p> : null}
        </section>

        {sat ? (
          <figure className="mt-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={sat} alt={t("public.roof")} className="w-full rounded-xl" />
            <figcaption className="mt-1 text-xs text-neutral-500">{t("public.roofCaption")}</figcaption>
          </figure>
        ) : null}

        <div className="mt-6 grid grid-cols-3 gap-2 sm:gap-3">
          {[
            [t("public.size"), `${q.system_kwp} kWp`],
            [t("public.yearlyKwh"), `${tot.yearlyKwh.toLocaleString("en-US")} kWh`],
            [t("public.payback"), tot.paybackYears != null ? t("quote.years", { n: tot.paybackYears }) : "-"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-neutral-50 p-3 sm:p-4">
              <p className="text-[11px] text-neutral-500 sm:text-xs">{k}</p>
              <p className="mt-1 text-base font-bold sm:text-lg">{v}</p>
            </div>
          ))}
        </div>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-300 text-left text-xs text-neutral-500">
              <th className="py-2">{t("quote.item")}</th>
              <th className="hidden w-16 py-2 text-right sm:table-cell">{t("quote.qty")}</th>
              <th className="hidden w-28 py-2 text-right sm:table-cell">{t("quote.unitPrice")}</th>
              <th className="w-28 py-2 text-right">{t("quote.amount")}</th>
            </tr>
          </thead>
          <tbody>
            {q.items.map((i, n) => (
              <tr key={n} className="border-b border-neutral-100">
                <td className="py-2 pr-3">
                  {i.name}
                  <span className="block text-xs text-neutral-500 sm:hidden">
                    {i.qty} × {money(i.unitPrice)}
                  </span>
                </td>
                <td className="hidden py-2 text-right tabular-nums sm:table-cell">{i.qty}</td>
                <td className="hidden py-2 text-right tabular-nums sm:table-cell">{money(i.unitPrice)}</td>
                <td className="py-2 text-right whitespace-nowrap tabular-nums">{money(i.qty * i.unitPrice)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 ml-auto max-w-xs space-y-1 text-sm">
          {tot.discount > 0 ? <Sum k={t("quote.discount")} v={`- ${money(tot.discount)}`} /> : null}
          <Sum k={t("quote.net")} v={money(tot.net)} />
          <Sum k={t("quote.vat")} v={money(tot.vat)} />
          <Sum k={t("quote.total")} v={money(tot.total)} strong />
          {tot.subsidy > 0 ? <Sum k={t("quote.subsidyLine")} v={`- ${money(tot.subsidy)}`} /> : null}
          <div className="border-t-2 pt-2" style={{ borderColor: ACCENT }}>
            <Sum k={t("quote.customerPays")} v={money(tot.customerPays)} strong big />
          </div>
        </div>

        <p className="mt-4 text-xs text-neutral-500">
          {t("public.savingsNote", { savings: money(tot.yearlySavings), tariff: q.tariff_thb, saving25: money(tot.saving25y) })}
          {tot.subsidy > 0 ? ` ${t("public.subsidyNote")}` : ""}
        </p>
        {q.note ? <p className="mt-4 whitespace-pre-line rounded-lg bg-neutral-50 p-4 text-sm">{q.note}</p> : null}

        <section className="mt-8 border-t border-neutral-200 pt-6">
          {q.status === "accepted" ? (
            <p className="rounded-lg bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
              {t("public.accepted", { name: q.answered_name ?? "" })}
            </p>
          ) : q.status === "declined" ? (
            <p className="rounded-lg bg-neutral-100 p-4 text-sm text-neutral-700">{t("public.declined")}</p>
          ) : expired ? (
            <p className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{t("public.expired")}</p>
          ) : (
            <AnswerQuoteForm token={q.token} accent={ACCENT} />
          )}
          <div className="mt-4 print:hidden">
            <PrintButton label={t("public.print")} />
          </div>
        </section>

        {!plan.whiteLabel ? (
          <p className="mt-8 text-center text-[11px] text-neutral-400">
            {t("public.poweredBy")} · <Link href="/pro" className="underline">JDSOLAR Pro</Link>
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Sum({ k, v, strong, big }: { k: string; v: string; strong?: boolean; big?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={strong ? "font-semibold" : "text-neutral-500"}>{k}</span>
      <span className={`tabular-nums ${strong ? "font-bold" : ""} ${big ? "text-xl" : ""}`}>{v}</span>
    </div>
  );
}
