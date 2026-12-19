import { CustomerUpdates } from "@/components/staff/staff-inbox";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BadgeCheck, Lock, MapPin } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { ChooseInstallerButton, CommentForm } from "@/components/marketplace/job-forms";
import { JobSpec } from "@/components/marketplace/job-spec";
import { ClaimJobButton } from "@/components/marketplace/partner-forms";
import { Stars } from "@/components/marketplace/stars";
import { card, primaryBtn } from "@/components/marketplace/ui";
import { Link } from "@/i18n/navigation";
import { MARKET, leadFeeFor, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { setCommentStatusAction } from "@/actions/marketplace-admin";
import { getMyInstaller, getSessionUser, marketDb, publicJob } from "@/lib/marketplace/server";
import type { JobCommentRow } from "@/lib/marketplace/types";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ key?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market.market" });
  return { title: t("metaTitle"), robots: { index: false } };
}

type Taker = {
  id: string;
  status: string;
  customer_chosen_at: string | null;
  installers: { slug: string; business_name: string; rating_avg: number; review_count: number; province: string };
};

export default async function JobPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const db = marketDb();
  if (!db || !UUID.test(id)) notFound();
  const job = await publicJob(db, id);
  if (!job) notFound();
  const t = await getTranslations("Market");

  // The customer's private quote id is the key that proves they own this job.
  const key = (await searchParams).key ?? "";
  const isOwner = Boolean(key) && UUID.test(key) && job.subsidyQuoteId === key;
  const me = await getMyInstaller();
  const inst = me?.installer ?? null;
  const isAdmin = me?.user.isAdmin ?? (await getSessionUser())?.isAdmin ?? false;
  const max = MARKET.maxInstallersPerLead;

  const [{ data: comments }, { data: mine }, takers] = await Promise.all([
    db.from("job_comments").select("*").eq("lead_id", id).eq("status", "published").order("created_at"),
    inst
      ? db.from("lead_offers").select("id, status").eq("lead_id", id).eq("installer_id", inst.id).maybeSingle()
      : Promise.resolve({ data: null }),
    isOwner
      ? db
          .from("lead_offers")
          .select("id, status, customer_chosen_at, installers(slug, business_name, rating_avg, review_count, province)")
          .eq("lead_id", id)
          .not("status", "in", "(offered,declined,expired,lost)")
          .then((r) => (r.data ?? []) as unknown as Taker[])
      : Promise.resolve([] as Taker[]),
  ]);
  const myOffer = mine as { id: string; status: string } | null;
  const closed = !job.on_job_board;
  const canComment = isOwner || inst?.status === "verified";
  const fee = leadFeeFor(job.size_kw, inst?.lead_fee_thb, job.grade);

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-24 pb-16 sm:px-6">
        <Link href="/market" className="text-sm text-neutral-400 hover:text-white">
          ← {t("market.back")}
        </Link>
        <div className="mt-4 grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-6">
            <section className={card}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h1 className="text-2xl font-bold sm:text-3xl">
                  {job.size_kw ? t("market.job", { size: Number(job.size_kw) }) : t("market.jobNoSize")}
                </h1>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-neutral-300">
                  {closed ? t("market.closed") : job.takenBy >= max ? t("market.full") : t("market.taken", { taken: job.takenBy, max })}
                </span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-sm text-neutral-400">
                <MapPin className="h-4 w-4" /> {provinceLabel(job.province, locale) || "-"} · {job.firstName} ·{" "}
                {dateTime(job.created_at, locale)}
              </p>
              {job.budget_thb ? (
                <p className="mt-5">
                  <span className="block text-xs text-neutral-500">{t("market.price")}</span>
                  <span className="text-3xl font-bold text-amber-300">{thb(job.budget_thb, locale)}</span>
                </p>
              ) : null}
              <div className="mt-4">
                <p className="mb-2 text-xs text-neutral-500">{t("market.spec")}</p>
                <JobSpec details={job.details} source={job.source} />
              </div>
              {job.message ? <p className="mt-4 whitespace-pre-line text-neutral-300">{job.message}</p> : null}
              <p className="mt-5 flex items-start gap-2 rounded-lg bg-white/5 p-3 text-xs text-neutral-400">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {t("market.privacy")}
              </p>
            </section>

            <section className={card}>
              <h2 className="text-lg font-semibold">{t("market.commentsTitle")}</h2>
              <ul className="mt-4 space-y-4">
                {((comments ?? []) as JobCommentRow[]).map((c) => (
                  <li key={c.id} className="border-b border-white/5 pb-4 last:border-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{c.installer_id ? c.author_name : `${c.author_name.slice(0, 2)}••`}</span>
                      {c.installer_id ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                          <BadgeCheck className="h-3.5 w-3.5" /> {t("market.installer")}
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-xs text-amber-300">{t("market.owner")}</span>
                      )}
                      <span className="text-xs text-neutral-500">{dateTime(c.created_at, locale)}</span>
                      {isAdmin ? (
                        <form action={setCommentStatusAction}>
                          <input type="hidden" name="commentId" value={c.id} />
                          <input type="hidden" name="status" value="hidden" />
                          <button className="text-xs text-red-300 underline">{t("market.hide")}</button>
                        </form>
                      ) : null}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm text-neutral-300">{c.body}</p>
                  </li>
                ))}
                {(comments ?? []).length === 0 ? <li className="text-sm text-neutral-500">{t("market.comments", { count: 0 })}</li> : null}
              </ul>
              <div className="mt-4">
                {canComment && !closed ? <CommentForm leadId={id} ownerKey={isOwner ? key : ""} /> : null}
                <p className="mt-2 text-xs text-neutral-500">{t("market.commentHint")}</p>
              </div>
            </section>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            {isOwner ? <CustomerUpdates db={db} leadId={id} /> : null}
            {isOwner ? (
              <div className={`${card} border-amber-400/40`}>
                <h2 className="text-lg font-semibold">{t("market.ownerTitle")}</h2>
                <p className="mt-1 text-sm text-neutral-400">{takers.length ? t("market.ownerBody") : t("market.ownerNone")}</p>
                <ul className="mt-4 space-y-4">
                  {takers.map((o) => (
                    <li key={o.id} className="rounded-lg border border-white/10 p-3">
                      <Link href={`/installers/${o.installers.slug}`} className="flex items-center gap-1 font-semibold hover:underline">
                        {o.installers.business_name} <BadgeCheck className="h-4 w-4 text-emerald-400" />
                      </Link>
                      <p className="mt-1 flex items-center gap-2 text-xs text-neutral-400">
                        <Stars value={Number(o.installers.rating_avg)} size={12} /> {t("reviews", { count: o.installers.review_count })} ·{" "}
                        {provinceLabel(o.installers.province, locale)}
                      </p>
                      <div className="mt-3">
                        {o.customer_chosen_at ? (
                          <p className="text-sm font-semibold text-emerald-300">✓ {t("market.chosen")}</p>
                        ) : (
                          <ChooseInstallerButton leadId={id} ownerKey={key} offerId={o.id} />
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className={card}>
                <h2 className="text-lg font-semibold">{t("market.claimTitle")}</h2>
                <p className="mt-1 mb-4 text-sm text-neutral-400">
                  {t("market.claimBody", { fee: thb(fee, locale), pct: MARKET.commissionPct })}
                </p>
                {myOffer && !["declined", "expired"].includes(myOffer.status) ? (
                  <>
                    <p className="mb-3 text-sm text-emerald-300">{myOffer.status === "offered" ? "" : t("market.alreadyMine")}</p>
                    <Link href={`/partner/leads/${myOffer.id}`} className={primaryBtn}>
                      {t("market.openLead")}
                    </Link>
                  </>
                ) : closed || job.takenBy >= max ? (
                  <p className="text-sm text-neutral-400">{closed ? t("market.closed") : t("market.full")}</p>
                ) : inst?.status === "verified" ? (
                  <ClaimJobButton leadId={id} label={t("board.claim", { fee: thb(fee, locale) })} />
                ) : inst ? (
                  <p className="text-sm text-amber-300">{t("market.needVerify")}</p>
                ) : (
                  <Link href="/partner" className={primaryBtn}>
                    {t("market.loginInstaller")}
                  </Link>
                )}
              </div>
            )}
          </aside>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
