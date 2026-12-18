import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PrintButton } from "@/components/subsidy/print-button";
import { formatThb } from "@/components/subsidy/format";
import { BATTERIES, COMPANY, INCLUDED_SERVICES, PANEL, getInverter } from "@/lib/subsidy/catalog";
import type { QuoteBreakdown } from "@/lib/subsidy/calc";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { getQuoteR2 } from "@/lib/subsidy/r2-store";
import { NearbyInstallers } from "@/components/marketplace/nearby-installers";

type LoadedQuote = {
  quote_label: string;
  full_name: string;
  phone: string;
  contact_email: string;
  address: string;
  utility: string;
  created_at: string;
  breakdown: unknown;
};

/** Supabase when configured, otherwise the Cloudflare R2 quote store. */
async function loadQuote(id: string): Promise<LoadedQuote | null> {
  const sr = getServiceRoleClient();
  if (sr.ok) {
    const { data } = await sr.client
      .from("subsidy_quotes")
      .select("quote_no, full_name, phone, contact_email, address, utility, created_at, breakdown")
      .eq("id", id)
      .maybeSingle();
    if (data) return { ...data, quote_label: `JD-${String(data.quote_no).padStart(5, "0")}` };
  }
  const r = await getQuoteR2(id);
  return r
    ? {
        quote_label: r.quoteNo,
        full_name: r.fullName,
        phone: r.phone,
        contact_email: r.contactEmail,
        address: r.address,
        utility: r.utility,
        created_at: r.createdAt,
        breakdown: r.breakdown,
      }
    : null;
}

type Props = { params: Promise<{ locale: string; id: string }> };

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Printable quote. Access is by the unguessable quote UUID only (shown to the
 * customer right after they submit). Uploaded documents are never shown here.
 */
export default async function SubsidyQuotePage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  if (!UUID_RE.test(id)) notFound();

  const q = await loadQuote(id);
  if (!q) notFound();

  const t = await getTranslations("Subsidy");
  const lang = locale === "th" ? "th" : "en";
  const b = q.breakdown as QuoteBreakdown;
  const inverter = getInverter(b.inverterId);
  const battery = BATTERIES.find((x) => x.id === b.batteryId);
  const thb = (n: number, d = 2) => `${formatThb(n, locale, d)} ${t("currency")}`;
  const date = new Date(q.created_at).toLocaleDateString(locale === "th" ? "th-TH" : "en-GB", {
    dateStyle: "long",
    timeZone: "Asia/Bangkok",
  });

  return (
    <div className="min-h-screen bg-neutral-100 py-8 text-neutral-900 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl bg-white p-8 shadow-sm print:shadow-none sm:p-12">
        <header className="flex items-start justify-between border-b-4 border-amber-400 pb-6">
          <div>
            <p className="text-2xl font-black tracking-tight">{COMPANY.name}</p>
            {COMPANY.lineId ? <p className="text-sm text-neutral-500">LINE {COMPANY.lineId}</p> : null}
          </div>
          <div className="text-right text-sm">
            <p className="text-xl font-bold">{t("quotePageTitle")}</p>
            <p>
              {t("quoteNo")} {q.quote_label}
            </p>
            <p>
              {t("quoteDate")} {date}
            </p>
          </div>
        </header>

        <section className="mt-6 text-sm">
          <p className="font-semibold">{t("customer")}</p>
          <p>{q.full_name}</p>
          <p>
            {[q.phone, (b as { lineId?: string | null }).lineId ? `LINE ${(b as { lineId?: string | null }).lineId}` : null, q.contact_email]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-neutral-600">{q.address ? `${q.address} (${q.utility})` : q.utility}</p>
        </section>

        <table className="mt-6 w-full text-sm">
          <tbody className="divide-y divide-neutral-200">
            <tr><td className="py-2 text-neutral-500">{t("sumSize")}</td><td className="py-2 text-right">{b.sizeKw} kW</td></tr>
            <tr><td className="py-2 text-neutral-500">{t("sumInverter")}</td><td className="py-2 text-right">{inverter ? `${inverter.brand} ${inverter.model}` : b.inverterId}</td></tr>
            <tr><td className="py-2 text-neutral-500">{t("sumPanels")}</td><td className="py-2 text-right">{PANEL.brand} {PANEL.model} · {t("sumPanelsValue", { count: b.panels, watt: PANEL.watt, kwp: b.dcKwp })}</td></tr>
            <tr><td className="py-2 text-neutral-500">{t("sumBattery")}</td><td className="py-2 text-right">{battery ? `${battery.brand} ${battery.capacityKwh} kWh` : t("batteryNone")}</td></tr>
          </tbody>
        </table>

        <table className="mt-6 w-full text-sm">
          <tbody className="divide-y divide-neutral-200">
            {b.lines.map((l) => (
              <tr key={l.key}><td className="py-2">{t(`line_${l.key}`)}</td><td className="py-2 text-right">{thb(l.amountThb)}</td></tr>
            ))}
            <tr><td className="py-2 text-neutral-500">{t("preVat")}</td><td className="py-2 text-right">{thb(b.preVat)}</td></tr>
            <tr><td className="py-2 text-neutral-500">{t("vat")}</td><td className="py-2 text-right">{thb(b.vat)}</td></tr>
            <tr className="font-semibold"><td className="py-2">{t("total")}</td><td className="py-2 text-right">{thb(b.totalInclVat)}</td></tr>
            {b.subsidy > 0 ? (
              <tr className="text-emerald-700"><td className="py-2">{t("subsidy")}</td><td className="py-2 text-right">-{thb(b.subsidy)}</td></tr>
            ) : null}
            {b.subsidyPayout === "promptpay" ? (
              <>
                <tr className="bg-amber-50 text-lg font-bold"><td className="px-2 py-3">{t("payUpfront")}</td><td className="px-2 py-3 text-right">{thb(b.upfrontThb)}</td></tr>
                <tr className="text-emerald-700"><td className="py-2">{t("refundPromptPay")}</td><td className="py-2 text-right">+{thb(b.subsidy)}</td></tr>
                <tr className="font-semibold"><td className="py-2">{t("netCost")}</td><td className="py-2 text-right">{thb(b.customerPays)}</td></tr>
              </>
            ) : (
              <tr className="bg-amber-50 text-lg font-bold"><td className="px-2 py-3">{t("youPay")}</td><td className="px-2 py-3 text-right">{thb(b.customerPays)}</td></tr>
            )}
          </tbody>
        </table>
        {b.subsidyPayout ? (
          <p className="mt-2 text-xs text-neutral-500">
            {t(b.subsidyPayout === "vendor" ? "payoutVendor" : "payoutPromptPay")}
          </p>
        ) : null}

        <section className="mt-6 text-sm">
          <p className="font-semibold">{t("included")}</p>
          <ul className="mt-1 list-disc pl-5 text-neutral-700">
            {INCLUDED_SERVICES.map((s) => <li key={s.en}>{s[lang]}</li>)}
          </ul>
          <p className="mt-4 text-neutral-600">
            {t("savingsYear", { kwh: formatThb(b.estAnnualKwh, locale), thb: thb(b.estAnnualSavingsThb, 0) })}
          </p>
          <p className="mt-4 text-xs text-neutral-500">{t("validity")}</p>
        </section>

        <div className="mt-8 flex gap-3 print:hidden">
          <PrintButton label={t("print")} />
          <Link href="/subsidy" className="rounded-lg border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-50">
            {t("back")}
          </Link>
        </div>
      </div>
      <NearbyInstallers quoteId={id} locale={locale} />
    </div>
  );
}
