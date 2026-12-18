import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { ReplyForm } from "@/components/marketplace/partner-forms";
import { Stars } from "@/components/marketplace/stars";
import { card } from "@/components/marketplace/ui";
import { dateTime } from "@/lib/marketplace/format";
import { getMyInstaller, marketDb } from "@/lib/marketplace/server";
import type { ReviewRow } from "@/lib/marketplace/types";

export const dynamic = "force-dynamic";

export default async function PartnerReviewsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Market");
  const db = marketDb();
  const me = await getMyInstaller();
  if (!db || !me?.installer) redirect({ href: "/partner/join", locale });
  const inst = me!.installer!;
  const { data } = await db!
    .from("installer_reviews")
    .select("*")
    .eq("installer_id", inst.id)
    .eq("status", "published")
    .order("created_at", { ascending: false });
  const reviews = (data ?? []) as ReviewRow[];

  return (
    <>
      <PartnerNav installer={inst} active="reviews" />
      <div className="mb-6 flex items-center gap-3">
        <Stars value={Number(inst.rating_avg)} size={22} />
        <span className="text-2xl font-bold">{Number(inst.rating_avg).toFixed(1)}</span>
        <span className="text-neutral-400">{t("reviews", { count: inst.review_count })}</span>
      </div>
      {reviews.length === 0 ? (
        <p className="text-sm text-neutral-500">{t("store.noReviews")}</p>
      ) : (
        <ul className="space-y-4">
          {reviews.map((r) => (
            <li key={r.id} className={card}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Stars value={r.rating} />
                  <span className="font-semibold">{r.reviewer_name}</span>
                </div>
                <span className="text-xs text-neutral-500">{dateTime(r.created_at, locale)}</span>
              </div>
              {r.body ? <p className="mt-2 text-sm text-neutral-300">{r.body}</p> : null}
              <ReplyForm reviewId={r.id} current={r.installer_reply} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
