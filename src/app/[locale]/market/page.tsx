import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ArrowUpRight, Building2, Lock, MapPin, MessageSquare, Radar, Sparkles, Users } from "lucide-react";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";
import { JobSpec } from "@/components/marketplace/job-spec";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { QualityChip } from "@/components/marketplace/quality-chip";
import { field, ghostBtn, primaryBtn } from "@/components/marketplace/ui";
import { Link } from "@/i18n/navigation";
import { MARKET, isProvince, provinceLabel } from "@/lib/marketplace/config";
import { dateTime, thb } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb, publicJobs, publishedSignals, safeHttpUrl, type Signal } from "@/lib/marketplace/server";

export const dynamic = "force-dynamic";

type Search = { province?: string; grade?: string; size?: string; sort?: string; tab?: string };
type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Search> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Market.market" });
  return { title: t("metaTitle"), description: t("subtitle") };
}

const pick = <T extends string>(v: string | undefined, allowed: readonly T[]): T | "" => ((allowed as readonly string[]).includes(v ?? "") ? (v as T) : "");
const glass = "rounded-2xl border border-white/10 bg-white/[0.03] backdrop-blur";

export default async function MarketPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const sp = await searchParams;
  const province = sp.province && isProvince(sp.province) ? sp.province : "";
  const grade = pick(sp.grade, ["hot", "warm", "cold"] as const);
  const size = pick(sp.size, ["s", "m", "l"] as const);
  const sort = pick(sp.sort, ["quality", "budget"] as const);
  const tab = sp.tab === "signals" ? "signals" : "jobs";
  const max = MARKET.maxInstallersPerLead;

  const db = marketDb();
  const [jobs, signals, allJobs, installerCount, me] = db
    ? await Promise.all([
        publicJobs(db, { province, grade, size, sort }),
        publishedSignals(db, { kinds: ["consumer_post", "business"], province }),
        publicJobs(db),
        db.from("installers").select("id", { count: "exact", head: true }).eq("status", "verified").then((r) => r.count ?? 0),
        getMyInstaller(),
      ])
    : [[], [] as Signal[], [], 0, null];
  const canOpen = Boolean(me?.user.isAdmin || me?.installer?.status === "verified");
  const filtered = Boolean(province || grade || size || sort);

  const stats = [
    { icon: Sparkles, label: t("mk.statJobs"), value: allJobs.length },
    { icon: Users, label: t("mk.statInstallers"), value: installerCount },
    { icon: Radar, label: t("mk.statSignals"), value: signals.length },
    { icon: ArrowUpRight, label: t("mk.statHot"), value: allJobs.filter((j) => j.grade === "hot").length },
  ];
  const tabHref = (k: string) => `/market?${new URLSearchParams({ ...(k === "signals" ? { tab: k } : {}), ...(province ? { province } : {}) })}`;
  const tabCls = (on: boolean) =>
    `inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${on ? "bg-white text-black shadow-lg shadow-amber-500/10" : "text-neutral-300 hover:bg-white/10"}`;

  return (
    <div className="flex min-h-screen flex-col bg-black text-white">
      <MarketingHeader />
      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-white/10">
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute -top-40 left-1/4 h-[28rem] w-[28rem] rounded-full bg-amber-500/20 blur-[120px]" />
            <div className="absolute top-10 right-0 h-80 w-80 rounded-full bg-sky-500/10 blur-[110px]" />
            <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.04)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)] bg-[size:56px_56px]" />
          </div>
          <div className="relative mx-auto max-w-6xl px-4 pt-28 pb-10 sm:px-6">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-medium text-neutral-200">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              {t("mk.liveNow")} · {t("market.eyebrow")}
            </p>
            <h1 className="mt-5 max-w-3xl bg-gradient-to-br from-white via-white to-amber-200 bg-clip-text text-4xl leading-[1.1] font-semibold tracking-tight text-transparent sm:text-6xl">
              {t("market.title")}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-neutral-300">{t("market.subtitle")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/subsidy" className={primaryBtn}>
                {t("market.postCta")}
              </Link>
              <Link href="/partner/join" className={ghostBtn}>
                {t("market.installerCta")}
              </Link>
            </div>
            <dl className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map((s) => (
                <div key={s.label} className={`${glass} p-4`}>
                  <dt className="flex items-center gap-2 text-xs text-neutral-400">
                    <s.icon className="h-3.5 w-3.5 text-amber-300" /> {s.label}
                  </dt>
                  <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{s.value.toLocaleString(locale === "en" ? "en-US" : "th-TH")}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav className="inline-flex rounded-full border border-white/10 bg-white/5 p-1">
              <Link href={tabHref("jobs")} className={tabCls(tab === "jobs")}>
                <Sparkles className="h-4 w-4" /> {t("mk.tabJobs")} <span className="tabular-nums opacity-60">{allJobs.length}</span>
              </Link>
              <Link href={tabHref("signals")} className={tabCls(tab === "signals")}>
                <Radar className="h-4 w-4" /> {t("mk.tabSignals")} <span className="tabular-nums opacity-60">{signals.length}</span>
              </Link>
            </nav>
            <p className="text-sm text-neutral-500">{t("mk.results", { count: tab === "jobs" ? jobs.length : signals.length })}</p>
          </div>

          <form method="get" className={`${glass} mt-4 grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto]`}>
            {tab === "signals" ? <input type="hidden" name="tab" value="signals" /> : null}
            <ProvinceSelect name="province" locale={locale} placeholder={t("allProvinces")} defaultValue={province} className={field} />
            {tab === "jobs" ? (
              <>
                <select name="grade" defaultValue={grade} className={field} aria-label={t("quality.label")}>
                  <option value="">{t("mk.allQuality")}</option>
                  <option value="hot">{t("quality.hot")}</option>
                  <option value="warm">{t("quality.warm")}</option>
                  <option value="cold">{t("quality.cold")}</option>
                </select>
                <select name="size" defaultValue={size} className={field}>
                  <option value="">{t("mk.allSizes")}</option>
                  <option value="s">{t("mk.sizeS")}</option>
                  <option value="m">{t("mk.sizeM")}</option>
                  <option value="l">{t("mk.sizeL")}</option>
                </select>
                <select name="sort" defaultValue={sort} className={field}>
                  <option value="">{t("mk.sortNew")}</option>
                  <option value="quality">{t("mk.sortQuality")}</option>
                  <option value="budget">{t("mk.sortBudget")}</option>
                </select>
              </>
            ) : null}
            <div className="flex gap-2">
              <button type="submit" className={primaryBtn}>
                {t("mk.apply")}
              </button>
              {filtered ? (
                <Link href={tabHref(tab)} className={ghostBtn}>
                  {t("mk.clear")}
                </Link>
              ) : null}
            </div>
          </form>

          <div className="mt-6">
            {!db ? (
              <p className="text-neutral-400">{t("comingSoon")}</p>
            ) : tab === "jobs" ? (
              jobs.length === 0 ? (
                <p className={`${glass} p-10 text-center text-neutral-400`}>{t("market.empty")}</p>
              ) : (
                <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {jobs.map((j) => (
                    <li key={j.id}>
                      <Link
                        href={`/market/${j.id}`}
                        className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5 transition duration-300 hover:-translate-y-0.5 hover:border-amber-400/50 hover:shadow-2xl hover:shadow-amber-500/10"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <QualityChip grade={j.grade} score={j.score} />
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${j.takenBy >= max ? "bg-white/10 text-neutral-400" : "bg-emerald-500/15 text-emerald-300"}`}>
                            {j.takenBy >= max ? t("market.full") : t("market.taken", { taken: j.takenBy, max })}
                          </span>
                        </div>
                        <h2 className="mt-4 text-xl font-semibold tracking-tight">
                          {j.size_kw ? t("market.job", { size: Number(j.size_kw) }) : t("market.jobNoSize")}
                        </h2>
                        <p className="mt-1 flex items-center gap-1 text-sm text-neutral-400">
                          <MapPin className="h-3.5 w-3.5" /> {provinceLabel(j.province, locale) || "-"} · {j.firstName}
                        </p>
                        {j.budget_thb ? (
                          <p className="mt-4">
                            <span className="block text-[11px] tracking-wide text-neutral-500 uppercase">{t("market.price")}</span>
                            <span className="text-3xl font-semibold tracking-tight text-amber-300 tabular-nums">{thb(j.budget_thb, locale)}</span>
                          </p>
                        ) : null}
                        <div className="mt-3">
                          <JobSpec details={j.details} source={j.source} />
                        </div>
                        {j.message ? <p className="mt-3 line-clamp-2 text-sm text-neutral-300">{j.message}</p> : null}
                        <p className="mt-auto flex items-center justify-between border-t border-white/5 pt-4 text-xs text-neutral-500">
                          <span className="flex items-center gap-1">
                            <MessageSquare className="h-3.5 w-3.5" /> {t("market.comments", { count: j.comments })}
                          </span>
                          <span className="flex items-center gap-1">
                            {dateTime(j.created_at, locale)}
                            <ArrowUpRight className="h-3.5 w-3.5 text-amber-300 opacity-0 transition group-hover:opacity-100" />
                          </span>
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            ) : (
              <>
                <p className="mb-4 max-w-3xl text-sm leading-relaxed text-neutral-400">{t("mk.signalsIntro")}</p>
                {signals.length === 0 ? (
                  <p className={`${glass} p-10 text-center text-neutral-400`}>{t("mk.signalsEmpty")}</p>
                ) : (
                  <ul className="grid gap-4 md:grid-cols-2">
                    {signals.map((s) => {
                      const src = canOpen ? safeHttpUrl(s.source_url) : null;
                      const Icon = s.kind === "business" ? Building2 : Radar;
                      return (
                        <li key={s.id} className="flex flex-col rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-5">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-400/15 px-2.5 py-1 font-medium text-cyan-200 ring-1 ring-cyan-400/30">
                              <Icon className="h-3.5 w-3.5" /> {s.kind === "business" ? t("mk.signalBusiness") : t("mk.signalConsumer")}
                            </span>
                            {s.province ? (
                              <span className="flex items-center gap-1 text-neutral-400">
                                <MapPin className="h-3 w-3" /> {provinceLabel(s.province, locale) || s.province}
                              </span>
                            ) : null}
                            <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-white/5 px-2.5 py-1 text-neutral-300 ring-1 ring-white/10">
                              {t("mk.fit")}
                              <span className="h-1 w-10 overflow-hidden rounded-full bg-white/10">
                                <span className="block h-full rounded-full bg-cyan-300" style={{ width: `${s.fit_score}%` }} />
                              </span>
                              <span className="tabular-nums">{s.fit_score}</span>
                            </span>
                          </div>
                          <h2 className="mt-3 text-lg font-semibold tracking-tight">{canOpen && s.business_name ? `${s.business_name} · ${s.title}` : s.title}</h2>
                          <p className="mt-1 text-sm leading-relaxed text-neutral-300">{s.summary}</p>
                          {s.reason ? <p className="mt-2 text-xs text-neutral-500">{s.reason}</p> : null}
                          {canOpen && s.draft_message ? (
                            <div className="mt-3 rounded-xl border border-white/10 bg-black/40 p-3">
                              <p className="text-[11px] font-medium text-neutral-500">{t("mk.draft")}</p>
                              <p className="mt-1 text-sm whitespace-pre-line text-neutral-200">{s.draft_message}</p>
                            </div>
                          ) : null}
                          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4 text-xs text-neutral-500">
                            <span>{s.source_site ? t("mk.foundOn", { site: s.source_site }) : ""}</span>
                            {src ? (
                              <a href={src} target="_blank" rel="noopener noreferrer nofollow" className={primaryBtn}>
                                {t("mk.openSource")} <ArrowUpRight className="h-4 w-4" />
                              </a>
                            ) : (
                              <Link href="/partner/join" className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-white" title={t("mk.lockedSource")}>
                                <Lock className="h-3.5 w-3.5" /> {t("mk.joinToUnlock")}
                              </Link>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </div>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
