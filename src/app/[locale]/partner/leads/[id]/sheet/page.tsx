import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PrintButton } from "@/components/subsidy/print-button";
import { provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";
import type { LeadOfferRow, MarketLeadRow } from "@/lib/marketplace/types";
import { BATTERIES, getInverter } from "@/lib/subsidy/catalog";

export const dynamic = "force-dynamic";

/**
 * Printable job sheet (print or save as PDF). Only for the verified installer who accepted
 * this job: full contact, site pin and the satellite roof analysis from the customer's quote.
 */
export default async function JobSheetPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer || me.installer.status !== "verified") notFound();
  const inst = me.installer;
  const { data } = await db
    .from("lead_offers")
    .select("*, market_leads(*)")
    .eq("id", id)
    .eq("installer_id", inst.id)
    .maybeSingle();
  if (!data) notFound();
  const offer = data as LeadOfferRow & { market_leads: MarketLeadRow };
  if (["offered", "declined", "expired"].includes(offer.status)) notFound();
  const lead = offer.market_leads;
  const t = await getTranslations("Market");

  // Roof analysis lives on the original quote.
  type Site = { roofType?: string | null; roofAreaM2?: number | null; facingDeg?: number | null; pitchDeg?: number | null; yieldKwhPerKwp?: number; panelsFit?: number | null };
  let site: Site | null = null;
  if (lead.subsidy_quote_id) {
    const { data: q } = await db.from("subsidy_quotes").select("breakdown").eq("id", lead.subsidy_quote_id).maybeSingle();
    site = ((q?.breakdown as { site?: Site } | null)?.site ?? null) as Site | null;
  }
  const d = lead.details as { quoteLabel?: string; inverterId?: string; batteryId?: string | null; customerPays?: number | null };
  const inverter = d.inverterId ? getInverter(d.inverterId) : undefined;
  const battery = BATTERIES.find((b) => b.id === d.batteryId);

  const Row = ({ k, v }: { k: string; v: React.ReactNode }) =>
    v == null || v === "" ? null : (
      <tr className="border-b border-neutral-200">
        <td className="w-48 py-2 text-neutral-500">{k}</td>
        <td className="py-2">{v}</td>
      </tr>
    );

  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-neutral-100 py-8 text-neutral-900 print:static print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl bg-white p-8 shadow-sm print:shadow-none sm:p-12">
        <header className="flex items-start justify-between border-b-4 border-amber-400 pb-5">
          <div>
            <p className="text-2xl font-black">JDSOLAR</p>
            <p className="text-sm text-neutral-500">{t("sheet.title")}</p>
          </div>
          <div className="text-right text-sm">
            <p className="font-semibold">{inst.business_name}</p>
            <p className="text-neutral-500">{t("sheet.generated", { time: dateTime(new Date().toISOString(), locale) })}</p>
          </div>
        </header>

        <h2 className="mt-6 font-semibold">{t("sheet.customer")}</h2>
        <table className="mt-1 w-full text-sm">
          <tbody>
            <Row k={t("partner.customer")} v={lead.full_name} />
            <Row k="Tel" v={lead.phone} />
            <Row k="LINE" v={lead.line_id} />
            <Row k="Email" v={lead.email} />
            <Row k={t("sheet.quoteNo")} v={d.quoteLabel} />
          </tbody>
        </table>

        <h2 className="mt-6 font-semibold">{t("sheet.site")}</h2>
        <table className="mt-1 w-full text-sm">
          <tbody>
            <Row k={t("store.province")} v={`${provinceLabel(lead.province, locale)} ${lead.address ?? ""}`} />
            <Row
              k="GPS"
              v={
                lead.lat != null && lead.lng != null ? (
                  <a href={`https://www.google.com/maps?q=${lead.lat},${lead.lng}`} className="underline">
                    {lead.lat}, {lead.lng}
                  </a>
                ) : null
              }
            />
            <Row k={t("sheet.roofType")} v={site?.roofType} />
            <Row k={t("sheet.roofArea")} v={site?.roofAreaM2 ? `${Math.round(site.roofAreaM2)} m²` : null} />
            <Row k={t("sheet.facing")} v={site?.facingDeg != null ? `${Math.round(site.facingDeg)}°` : null} />
            <Row k={t("sheet.pitch")} v={site?.pitchDeg != null ? `${Math.round(site.pitchDeg)}°` : null} />
            <Row k={t("sheet.yield")} v={site?.yieldKwhPerKwp ? `${Math.round(site.yieldKwhPerKwp)} kWh/kWp` : null} />
            <Row k={t("sheet.panelsFit")} v={site?.panelsFit ? t("sheet.panels", { count: site.panelsFit }) : null} />
          </tbody>
        </table>

        <h2 className="mt-6 font-semibold">{t("sheet.system")}</h2>
        <table className="mt-1 w-full text-sm">
          <tbody>
            <Row k={t("partner.size")} v={lead.size_kw ? `${Number(lead.size_kw)} kW` : null} />
            <Row k="Inverter" v={inverter ? `${inverter.brand} ${inverter.model} (${inverter.kind})` : d.inverterId} />
            <Row k={t("battery")} v={battery ? `${battery.brand} ${battery.capacityKwh} kWh` : null} />
            <Row k={t("market.price")} v={lead.budget_thb ? thb(lead.budget_thb, locale) : null} />
            <Row k={t("store.message")} v={lead.message} />
          </tbody>
        </table>

        <p className="mt-8 text-xs text-neutral-500">{t("sheet.confidential", { shop: inst.business_name })}</p>
        <div className="mt-6 print:hidden">
          <PrintButton label={t("sheet.print")} />
        </div>
      </div>
    </div>
  );
}
