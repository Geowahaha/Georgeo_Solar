import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { AcceptOfferButton } from "@/components/marketplace/partner-forms";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { StaffInbox } from "@/components/staff/staff-inbox";
import { card, ghostBtn } from "@/components/marketplace/ui";
import { declineOfferAction } from "@/actions/marketplace";
import { maskName, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { inviteUrl, invitePitch, lineShareUrl } from "@/lib/marketplace/growth";
import { expireStaleOffers, getMyInstaller, marketDb } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type LeadLite = {
  full_name: string;
  province: string | null;
  size_kw: number | null;
  budget_thb: number | null;
  source: string;
  message: string | null;
  ai_grade: "hot" | "warm" | "cold" | null;
  ai_summary: string | null;
  ai_next_step: string | null;
};
type OfferWithLead = {
  id: string;
  status: string;
  offered_at: string;
  expires_at: string | null;
  fee_thb: number;
  fee_status: string;
  market_leads: LeadLite;
};

export default async function PartnerHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market.partner");
  const tm = await getTranslations("Market");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me) return <p className="text-neutral-400">{tm("comingSoon")}</p>;
  if (!me.installer) redirect({ href: "/partner/join", locale });
  const inst = me.installer!;

  await expireStaleOffers(db, inst.id);
  const { data } = await db
    .from("lead_offers")
    .select("id, status, offered_at, expires_at, fee_thb, fee_status, market_leads(full_name, province, size_kw, budget_thb, source, message, ai_grade, ai_summary, ai_next_step)")
    .eq("installer_id", inst.id)
    .order("offered_at", { ascending: false })
    .limit(200);
  const offers = (data ?? []) as unknown as OfferWithLead[];
  const open = offers.filter((o) => o.status === "offered");
  const mine = offers.filter((o) => !["offered", "declined", "expired"].includes(o.status));
  const won = mine.filter((o) => o.status === "won" || o.status === "installed").length;
  const due = offers.filter((o) => o.fee_status === "due").reduce((s, o) => s + Number(o.fee_thb), 0);
  const { count: invited } = await db.from("installers").select("id", { count: "exact", head: true }).eq("referred_by", inst.slug);
  const myInvite = inviteUrl(inst.slug);
  const sourceLabel = (s: string) =>
    s === "subsidy" ? t("sourceSubsidy") : s === "storefront" ? t("sourceStorefront") : s === "line" ? t("sourceLine") : t("sourceAdmin");

  return (
    <>
      <PartnerNav installer={inst} active="home" />
      <StaffInbox db={db} installerId={inst.id} />
      <div className="grid gap-4 sm:grid-cols-4">
        {[
          [t("stats.newLeads"), open.length],
          [t("stats.active"), mine.length - won],
          [t("stats.won"), won],
          [t("stats.due"), thb(due, locale)],
        ].map(([label, value]) => (
          <div key={String(label)} className={card}>
            <p className="text-xs text-neutral-400">{label}</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{value}</p>
          </div>
        ))}
      </div>

      <div className={`${card} mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
        <div>
          <p className="font-semibold">{t("invite.title")}</p>
          <p className="mt-1 text-sm text-neutral-400">{t("invite.body", { count: invited ?? 0 })}</p>
          <p className="mt-2 break-all text-xs text-neutral-500">{myInvite}</p>
        </div>
        <a
          href={lineShareUrl(invitePitch(myInvite, inst.business_name))}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#06C755] px-5 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          {t("invite.line")}
        </a>
      </div>

      <h2 className="mt-10 text-lg font-semibold">{t("offersTitle")}</h2>
      <p className="mt-1 text-sm text-neutral-400">{t("offersHint", { fee: open[0] ? thb(open[0].fee_thb, locale) : "" })}</p>
      {open.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{t("noOffers")}</p>
      ) : (
        <ul className="mt-4 grid gap-4 md:grid-cols-2">
          {open.map((o) => {
            const l = o.market_leads;
            return (
              <li key={o.id} className={card}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{maskName(l.full_name)}</p>
                    <p className="text-sm text-neutral-400">{provinceLabel(l.province, locale) || "-"}</p>
                  </div>
                  <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs text-amber-300">{sourceLabel(l.source)}</span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-neutral-500">{t("size")}</dt>
                    <dd>{l.size_kw ? `${Number(l.size_kw)} kW` : "-"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-neutral-500">{t("budget")}</dt>
                    <dd>{l.budget_thb ? thb(l.budget_thb, locale) : "-"}</dd>
                  </div>
                </dl>
                {l.ai_grade && (
                  <p className="mt-3 rounded-lg bg-white/[0.04] px-3 py-2 text-xs leading-relaxed text-neutral-300">
                    <span
                      className={`mr-2 rounded-full px-2 py-0.5 font-semibold ${
                        l.ai_grade === "hot" ? "bg-rose-500/20 text-rose-200" : l.ai_grade === "warm" ? "bg-amber-400/20 text-amber-200" : "bg-white/10 text-neutral-300"
                      }`}
                    >
                      {tm(`staff.grade.${l.ai_grade}`)}
                    </span>
                    {l.ai_summary}
                  </p>
                )}
                {l.message ? <p className="mt-2 line-clamp-3 text-sm text-neutral-300">{l.message}</p> : null}
                <p className="mt-2 text-xs text-neutral-500">
                  {dateTime(o.offered_at, locale)}
                  {o.expires_at ? ` · ${t("expires", { time: dateTime(o.expires_at, locale) })}` : ""}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {inst.status === "verified" ? (
                    <AcceptOfferButton offerId={o.id} label={t("accept", { fee: thb(o.fee_thb, locale) })} />
                  ) : null}
                  <form action={declineOfferAction}>
                    <input type="hidden" name="offerId" value={o.id} />
                    <button type="submit" className={ghostBtn}>
                      {t("decline")}
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <h2 className="mt-10 text-lg font-semibold">{t("myLeads")}</h2>
      {mine.length === 0 ? (
        <p className="mt-4 text-sm text-neutral-500">{t("noLeads")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5 text-left text-xs text-neutral-400">
              <tr>
                <th className="px-4 py-2">{t("customer")}</th>
                <th className="px-4 py-2">{t("size")}</th>
                <th className="px-4 py-2">{t("pipeline")}</th>
                <th className="px-4 py-2">{t("fee")}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {mine.map((o) => (
                <tr key={o.id} className="border-t border-white/5">
                  <td className="px-4 py-2">
                    {o.market_leads.full_name}
                    <span className="block text-xs text-neutral-500">{provinceLabel(o.market_leads.province, locale)}</span>
                  </td>
                  <td className="px-4 py-2">{o.market_leads.size_kw ? `${Number(o.market_leads.size_kw)} kW` : "-"}</td>
                  <td className="px-4 py-2">{t(`states.${o.status}`)}</td>
                  <td className="px-4 py-2">
                    {thb(o.fee_thb, locale)} <span className="text-xs text-neutral-500">{t(`feeStates.${o.fee_status}`)}</span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <Link href={`/partner/leads/${o.id}`} className="text-amber-300 underline">
                      {t("open")}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
