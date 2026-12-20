import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { AcceptOfferButton, CopyLink, DisputeForm, OfferStatusForm } from "@/components/marketplace/partner-forms";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { Download } from "lucide-react";
import { card, ghostBtn } from "@/components/marketplace/ui";
import { MARKET, maskName, maskPhone, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";
import type { LeadOfferRow, MarketLeadRow } from "@/lib/marketplace/types";

export const dynamic = "force-dynamic";

export default async function PartnerLeadPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.partner");
  const ts = await getTranslations("Market.sheet");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me) notFound();
  if (!me.installer) redirect({ href: "/partner/join", locale });
  const inst = me.installer!;

  const { data } = await db
    .from("lead_offers")
    .select("*, market_leads(*)")
    .eq("id", id)
    .eq("installer_id", inst.id)
    .maybeSingle();
  if (!data) notFound();
  const offer = data as LeadOfferRow & { market_leads: MarketLeadRow };
  const lead = offer.market_leads;
  const revealed = !["offered", "declined", "expired"].includes(offer.status);
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "";
  const reviewUrl = offer.review_token ? `${site}${locale === "en" ? "/en" : ""}/review/${offer.review_token}` : null;

  return (
    <>
      <PartnerNav installer={inst} active="home" />
      <Link href="/partner" className="text-sm text-neutral-400 hover:text-white">
        ← {t("back")}
      </Link>
      <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className={card}>
            <h2 className="text-lg font-semibold">{t("contact")}</h2>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-neutral-500">{t("customer")}</dt>
                <dd className="text-base font-semibold">{revealed ? lead.full_name : maskName(lead.full_name)}</dd>
              </div>
              <div>
                <dt className="text-xs text-neutral-500">Tel</dt>
                <dd className="text-base font-semibold">
                  {revealed ? (
                    <a href={`tel:${lead.phone}`} className="text-amber-300">
                      {lead.phone}
                    </a>
                  ) : (
                    maskPhone(lead.phone)
                  )}
                </dd>
              </div>
              {revealed && lead.line_id ? (
                <div>
                  <dt className="text-xs text-neutral-500">LINE</dt>
                  <dd>{lead.line_id}</dd>
                </div>
              ) : null}
              {revealed && lead.email ? (
                <div>
                  <dt className="text-xs text-neutral-500">Email</dt>
                  <dd>{lead.email}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-neutral-500">{t("size")}</dt>
                <dd>{lead.size_kw ? `${Number(lead.size_kw)} kW` : "-"}</dd>
              </div>
              <div>
                <dt className="text-xs text-neutral-500">{t("budget")}</dt>
                <dd>{lead.budget_thb ? thb(lead.budget_thb, locale) : "-"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-neutral-500">{provinceLabel(lead.province, locale)}</dt>
                <dd>
                  {revealed ? lead.address ?? "" : ""}
                  {revealed && lead.lat != null && lead.lng != null ? (
                    <a
                      href={`https://www.google.com/maps?q=${lead.lat},${lead.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-2 text-amber-300 underline"
                    >
                      {t("map")}
                    </a>
                  ) : null}
                </dd>
              </div>
              {lead.message ? <p className="whitespace-pre-line text-neutral-300 sm:col-span-2">{lead.message}</p> : null}
            </dl>
            {!revealed ? <p className="mt-4 text-sm text-amber-300">{t("maskedNote")}</p> : null}
          </section>

          {revealed ? (
            <Link href={`/partner/leads/${offer.id}/sheet`} className={`${ghostBtn} w-fit`}>
              <Download className="h-4 w-4" /> {ts("download")}
            </Link>
          ) : null}

          {revealed ? (
            <section className={card}>
              {offer.customer_chosen_at ? (
                <p className="mb-4 rounded-lg bg-emerald-500/15 px-3 py-2 text-sm font-semibold text-emerald-200">
                  ✓ {t("chosenByCustomer")}
                </p>
              ) : null}
              <OfferStatusForm offerId={offer.id} status={offer.status} dealValue={offer.deal_value_thb} />
              {reviewUrl ? (
                <div className="mt-5">
                  <p className="mb-2 text-sm text-neutral-300">{t("reviewLink")}</p>
                  <CopyLink url={reviewUrl} />
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        <aside className={`${card} h-fit space-y-3 text-sm`}>
          <p>
            <span className="text-neutral-500">{t("pipeline")}: </span>
            {t(`states.${offer.status}`)}
          </p>
          {offer.fee_status !== "none" ? (
            <p>
              <span className="text-neutral-500">{t("fee")}: </span>
              {thb(offer.fee_thb, locale)} ({t(`feeStates.${offer.fee_status}`)})
            </p>
          ) : null}
          {offer.commission_status !== "none" ? (
            <p>
              <span className="text-neutral-500">{t("commission", { pct: MARKET.commissionPct })}: </span>
              {thb(offer.commission_thb, locale)} ({t(`feeStates.${offer.commission_status}`)})
            </p>
          ) : null}
          <p className="text-xs text-neutral-500">{dateTime(offer.offered_at, locale)}</p>
          {offer.status === "offered" && inst.status === "verified" ? (
            <AcceptOfferButton offerId={offer.id} label={t("accept", { fee: thb(offer.fee_thb, locale) })} />
          ) : null}
          {offer.fee_status === "due" ? <DisputeForm offerId={offer.id} /> : null}
          {offer.fee_status === "disputed" ? <p className="text-xs text-amber-300">{t("disputed")}</p> : null}
        </aside>
      </div>
    </>
  );
}
