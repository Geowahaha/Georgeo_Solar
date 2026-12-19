import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { CopyLink } from "@/components/marketplace/partner-forms";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card, ghostBtn, primaryBtn } from "@/components/marketplace/ui";
import { dateTime, thb } from "@/lib/marketplace/format";
import { currentInstaller, type InstallerQuoteRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

export default async function QuoteAdminPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;
  const { data } = await db
    .from("installer_quotes")
    .select("*, installer_customers(id, full_name)")
    .eq("id", id)
    .eq("installer_id", inst.id)
    .maybeSingle();
  if (!data) notFound();
  const q = data as InstallerQuoteRow & { installer_customers: { id: string; full_name: string } | null };
  const site = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const url = `${site}${locale === "en" ? "/en" : ""}/q/${q.token}`;
  const lineText = t("quoteView.lineText", { shop: inst.business_name, no: q.quote_no, url });
  const tot = q.totals;

  return (
    <>
      <PartnerNav installer={inst} active="quotes" />
      <Link href={`/partner/customers/${q.customer_id}`} className="text-sm text-neutral-400 hover:text-white">
        ← {q.installer_customers?.full_name}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">
          {q.quote_no} · {q.system_kwp} kWp
        </h2>
        <span className="rounded-full bg-white/10 px-3 py-1 text-sm">{t(`quoteStates.${q.status}`)}</span>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h3 className="mb-2 font-semibold">{t("quoteView.share")}</h3>
          <p className="mb-3 text-sm text-neutral-400">{t("quoteView.shareHint")}</p>
          <CopyLink url={url} />
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`https://line.me/R/msg/text/?${encodeURIComponent(lineText)}`} target="_blank" rel="noreferrer" className={primaryBtn}>
              {t("quoteView.line")}
            </a>
            <a href={url} target="_blank" rel="noreferrer" className={ghostBtn}>
              {t("quoteView.open")}
            </a>
            <Link href={`/partner/quotes/new?edit=${q.id}`} className={ghostBtn}>
              {t("quote.edit")}
            </Link>
          </div>
        </section>
        <section className={`${card} space-y-1.5 text-sm`}>
          <Row k={t("quote.total")} v={thb(tot.total, locale)} />
          {tot.subsidy > 0 ? <Row k={t("quote.subsidyLine")} v={`- ${thb(tot.subsidy, locale)}`} /> : null}
          <Row k={t("quote.customerPays")} v={thb(tot.customerPays, locale)} strong />
          <Row k={t("quoteView.created")} v={dateTime(q.created_at, locale)} />
          <Row k={t("quoteView.viewed")} v={q.viewed_at ? dateTime(q.viewed_at, locale) : t("quoteView.notYet")} />
          {q.answered_at ? (
            <Row k={t(`quoteStates.${q.status}`)} v={`${dateTime(q.answered_at, locale)}${q.answered_name ? ` · ${q.answered_name}` : ""}`} strong />
          ) : null}
        </section>
      </div>
    </>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-neutral-400">{k}</span>
      <span className={strong ? "font-semibold text-amber-300" : ""}>{v}</span>
    </div>
  );
}
