import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { QuoteBuilder, type QuoteDraft } from "@/components/saas/forms";
import { templateItems } from "@/lib/saas/quote";
import { currentInstaller, type InstallerQuoteRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

/** New quote for ?customer=<id>, or edit an existing one with ?edit=<quote id>. */
export default async function NewQuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ customer?: string; edit?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;

  let draft: QuoteDraft;
  let customerName = "";
  if (sp.edit) {
    const { data } = await db
      .from("installer_quotes")
      .select("*, installer_customers(full_name)")
      .eq("id", sp.edit)
      .eq("installer_id", inst.id)
      .maybeSingle();
    if (!data) notFound();
    const q = data as InstallerQuoteRow & { installer_customers: { full_name: string } | null };
    customerName = q.installer_customers?.full_name ?? "";
    const days = q.valid_until ? Math.max(1, Math.round((new Date(q.valid_until).getTime() - Date.now()) / 86_400_000)) : 30;
    draft = {
      quoteId: q.id,
      customerId: q.customer_id,
      systemKwp: Number(q.system_kwp),
      items: q.items,
      discountThb: Number(q.discount_thb),
      pricesIncludeVat: q.prices_include_vat,
      applySubsidy: q.apply_subsidy,
      tariffThb: Number(q.tariff_thb),
      validDays: days,
      note: q.note ?? "",
    };
  } else {
    const { data: c } = await db
      .from("installer_customers")
      .select("id, full_name, monthly_bill_thb")
      .eq("id", sp.customer ?? "")
      .eq("installer_id", inst.id)
      .maybeSingle();
    if (!c) redirect({ href: "/partner/customers", locale });
    customerName = c!.full_name as string;
    // Size from the bill: daytime share of a monthly bill at ~4.2 THB/kWh over ~112 kWh per kWp a month.
    const bill = Number(c!.monthly_bill_thb ?? 0);
    const kwp = bill > 0 ? Math.min(Math.max(Math.round(((bill * 0.6) / 4.2 / 112) * 2) / 2, 3), 10) : 5;
    // Start from this installer's last quote so their usual prices carry over.
    const { data: last } = await db
      .from("installer_quotes")
      .select("items, prices_include_vat, tariff_thb, note")
      .eq("installer_id", inst.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    draft = {
      customerId: c!.id as string,
      systemKwp: kwp,
      items: (last?.items as QuoteDraft["items"]) ?? templateItems(kwp, locale),
      discountThb: 0,
      pricesIncludeVat: last?.prices_include_vat ?? true,
      applySubsidy: kwp >= 3 && kwp <= 10,
      tariffThb: Number(last?.tariff_thb ?? 4.2),
      validDays: 30,
      note: (last?.note as string | null) ?? "",
    };
  }

  return (
    <>
      <PartnerNav installer={inst} active="quotes" />
      <Link href={`/partner/customers/${draft.customerId}`} className="text-sm text-neutral-400 hover:text-white">
        ← {customerName}
      </Link>
      <h2 className="mt-2 mb-6 text-xl font-semibold">{draft.quoteId ? t("quote.edit") : t("quote.new")}</h2>
      <QuoteBuilder locale={locale} draft={draft} />
    </>
  );
}
