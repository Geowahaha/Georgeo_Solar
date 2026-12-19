import { ArrowRight, BadgeCheck, Check, FileCheck2, MapPin, ShieldCheck, Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { StaffAvatar } from "@/components/staff/staff-avatar";
import { Link } from "@/i18n/navigation";
import { MARKET, provinceLabel } from "@/lib/marketplace/config";
import { thb } from "@/lib/marketplace/format";
import { marketDb, publicJobs, type PublicJob } from "@/lib/marketplace/server";
import { STAFF, STAFF_IDS } from "@/lib/staff/roster";

/**
 * Home page below the roof-locator hero: what the platform is, the live market,
 * the AI staff, the installer pitch and the trust model.
 */

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const eyebrow =
  "inline-flex items-center gap-2 rounded-full border border-amber-300/25 bg-amber-300/[0.07] px-3 py-1 text-xs font-medium text-amber-200";
const h2 = "text-[28px] leading-[1.15] font-semibold tracking-tight text-white sm:text-[40px]";
const lead = "mt-4 max-w-2xl text-[15px] leading-relaxed text-neutral-400 sm:text-[17px]";
const tile = "rounded-3xl border border-white/[0.08] bg-white/[0.03]";

async function liveData(): Promise<{ jobs: PublicJob[]; installers: number; reviews: number; openJobs: number }> {
  const db = marketDb();
  if (!db) return { jobs: [], installers: 0, reviews: 0, openJobs: 0 };
  try {
    const head = { count: "exact" as const, head: true };
    const [jobs, inst, rev] = await Promise.all([
      publicJobs(db),
      db.from("installers").select("id", head).eq("status", "verified"),
      db.from("installer_reviews").select("id", head).eq("status", "published"),
    ]);
    return { jobs: jobs.slice(0, 6), installers: inst.count ?? 0, reviews: rev.count ?? 0, openJobs: jobs.length };
  } catch {
    return { jobs: [], installers: 0, reviews: 0, openJobs: 0 };
  }
}

export async function PlatformLanding() {
  const t = await getTranslations("Market.home");
  const tm = await getTranslations("Market");
  const locale = await getLocale();
  const th = locale === "th";
  const live = await liveData();
  const max = MARKET.maxInstallersPerLead;
  const stats = [
    { label: t("statInstallers"), value: live.installers },
    { label: t("statJobs"), value: live.openJobs },
    { label: t("statReviews"), value: live.reviews },
  ].filter((s) => s.value > 0);

  const steps = [
    { title: t("step1Title"), body: t("step1Body") },
    { title: t("step2Title"), body: t("step2Body") },
    { title: t("step3Title"), body: t("step3Body") },
  ];
  const trust = [
    { icon: FileCheck2, title: t("trust1Title"), body: t("trust1Body") },
    { icon: Star, title: t("trust2Title"), body: t("trust2Body") },
    { icon: ShieldCheck, title: t("trust3Title"), body: t("trust3Body") },
  ];
  const pros = [t("pro1"), t("pro2"), t("pro3", { fee: MARKET.defaultLeadFeeThb }), t("pro4", { pct: MARKET.commissionPct })];

  return (
    <div className="relative overflow-hidden bg-black">
      {/* How it works */}
      <section className="relative py-24 sm:py-32">
        <div aria-hidden className="pointer-events-none absolute top-0 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-amber-500/[0.07] blur-[120px]" />
        <div className={`${wrap} relative`}>
          <p className={eyebrow}>
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            {t("eyebrow")}
          </p>
          <h2 className={`${h2} mt-5 max-w-3xl`}>{t("howTitle")}</h2>
          <p className={lead}>{t("howBody")}</p>
          <ol className="mt-12 grid gap-4 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className={`${tile} relative p-7`}>
                <span className="text-[56px] leading-none font-semibold tracking-tighter text-white/[0.09] tabular-nums">0{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold text-white">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8">
            <Link
              href="/subsidy"
              className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-black hover:bg-amber-300"
            >
              {t("finalCta")} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Live market */}
      <section className="border-y border-white/[0.06] bg-neutral-950 py-20 sm:py-24">
        <div className={wrap}>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className={eyebrow}>
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                </span>
                {tm("market.eyebrow")}
              </p>
              <h2 className={`${h2} mt-5`}>{t("liveTitle")}</h2>
              <p className={lead}>{t("liveBody")}</p>
            </div>
            {stats.length > 0 && (
              <dl className="flex gap-8">
                {stats.map((s) => (
                  <div key={s.label}>
                    <dd className="text-3xl font-semibold text-white tabular-nums sm:text-4xl">{s.value.toLocaleString(th ? "th-TH" : "en-US")}</dd>
                    <dt className="mt-1 text-xs text-neutral-500">{s.label}</dt>
                  </div>
                ))}
              </dl>
            )}
          </div>

          {live.jobs.length === 0 ? (
            <p className={`${tile} mt-10 p-8 text-sm text-neutral-400`}>{t("liveEmpty")}</p>
          ) : (
            <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {live.jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/market/${j.id}`} className={`${tile} group block p-5 transition-colors hover:border-amber-300/40 hover:bg-white/[0.05]`}>
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex items-center gap-1.5 text-xs text-neutral-400">
                        <MapPin className="h-3.5 w-3.5" />
                        {provinceLabel(j.province, locale) || "-"}
                      </span>
                      <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-neutral-300">{t("liveTaken", { n: j.takenBy, max })}</span>
                    </div>
                    <p className="mt-4 text-2xl font-semibold tracking-tight text-white">{j.size_kw ? `${Number(j.size_kw)} kW` : tm("market.title")}</p>
                    <p className="mt-1 text-sm text-neutral-400">
                      {j.firstName}
                      {j.budget_thb ? ` · ${thb(j.budget_thb, locale)}` : ""}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/market" className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-amber-300 hover:text-amber-200">
            {t("liveAll")} <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* AI staff */}
      <section className="relative py-24 sm:py-32">
        <div aria-hidden className="pointer-events-none absolute right-[-200px] bottom-0 h-[480px] w-[640px] rounded-full bg-sky-500/[0.06] blur-[120px]" />
        <div className={`${wrap} relative`}>
          <h2 className={`${h2} max-w-3xl`}>{t("teamTitle")}</h2>
          <p className={lead}>{t("teamBody")}</p>
          <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STAFF_IDS.map((id) => {
              const s = STAFF[id];
              return (
                <li key={id} className={`${tile} p-6`}>
                  <div className="flex items-center gap-3">
                    <StaffAvatar id={id} size={44} />
                    <div>
                      <p className="font-semibold text-white">{th ? s.name.th : s.name.en}</p>
                      <p className="text-xs text-neutral-400">{th ? s.role.th : s.role.en}</p>
                    </div>
                  </div>
                  <p className="mt-4 text-sm leading-relaxed text-neutral-400">{th ? s.does.th : s.does.en}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* For installers */}
      <section className="pb-24 sm:pb-32">
        <div className={wrap}>
          <div className="grid overflow-hidden rounded-[32px] border border-white/[0.08] bg-gradient-to-br from-neutral-900 to-neutral-950 lg:grid-cols-2">
            <div className="p-8 sm:p-12">
              <p className={eyebrow}>
                <BadgeCheck className="h-3.5 w-3.5" />
                {t("forPros")}
              </p>
              <h2 className="mt-5 text-[26px] leading-tight font-semibold tracking-tight text-white sm:text-[34px]">{t("proTitle")}</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-neutral-400">{t("proBody")}</p>
              <ul className="mt-6 space-y-3">
                {pros.map((p) => (
                  <li key={p} className="flex items-start gap-3 text-sm text-neutral-200">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
                      <Check className="h-3 w-3" />
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/partner/join" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black hover:bg-neutral-200">
                  {t("proCta")} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link href="/installers" className="inline-flex items-center rounded-full border border-white/20 px-6 py-3 text-sm font-medium text-white hover:bg-white/5">
                  {t("proBrowse")}
                </Link>
              </div>
            </div>
            {/* What an installer's inbox looks like */}
            <div aria-hidden className="relative flex items-center justify-center border-t border-white/[0.08] bg-black/40 p-8 sm:p-12 lg:border-t-0 lg:border-l">
              <div className="w-full max-w-sm space-y-3">
                {[
                  { id: "leads", title: th ? "งานพร้อมซื้อใกล้คุณ: 5 kW เชียงใหม่" : "Ready-to-buy job near you: 5 kW Chiang Mai", body: th ? "ห่างจากร้านคุณ 12 กม. กดรับเพื่อดูเบอร์ลูกค้า" : "12 km from your base. Take it to see the phone number." },
                  { id: "verify", title: th ? "ร้านของคุณผ่านการตรวจสอบแล้ว" : "Your business is verified", body: th ? "หน้าร้านเปิดให้ลูกค้าเห็นแล้ว" : "Your storefront is now public." },
                  { id: "finance", title: th ? "ยืนยันการชำระเงินแล้ว" : "Payment confirmed", body: th ? "ขอบคุณค่ะ รับงานใหม่ได้ตามปกติ" : "Thank you. You can keep taking jobs." },
                ].map((n, i) => (
                  <div
                    key={n.id}
                    style={{ transform: `translateX(${i * 14}px)` }}
                    className="flex items-start gap-3 rounded-2xl border border-white/10 bg-neutral-900/90 p-4 shadow-xl shadow-black/40"
                  >
                    <StaffAvatar id={n.id} size={34} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">{n.title}</p>
                      <p className="mt-0.5 text-xs text-neutral-400">{n.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Trust */}
      <section className="border-t border-white/[0.06] py-20 sm:py-24">
        <div className={wrap}>
          <h2 className={`${h2} max-w-2xl`}>{t("trustTitle")}</h2>
          <ul className="mt-10 grid gap-8 md:grid-cols-3">
            {trust.map(({ icon: Icon, title, body }) => (
              <li key={title}>
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-300/10 text-amber-300">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold text-white">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">{body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Final CTA */}
      <section className="pb-24">
        <div className={wrap}>
          <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-amber-300 via-amber-400 to-orange-500 px-8 py-14 text-center sm:px-12 sm:py-20">
            <h2 className="mx-auto max-w-2xl text-[28px] leading-tight font-semibold tracking-tight text-black sm:text-[40px]">{t("finalTitle")}</h2>
            <p className="mt-3 text-[15px] text-black/70">{t("finalBody")}</p>
            <Link href="/subsidy" className="mt-8 inline-flex items-center gap-2 rounded-full bg-black px-7 py-3.5 text-sm font-semibold text-white hover:bg-neutral-800">
              {t("finalCta")} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
