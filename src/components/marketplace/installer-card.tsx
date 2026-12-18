import { BadgeCheck, MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { provinceLabel } from "@/lib/marketplace/config";
import { roundKm } from "@/lib/marketplace/geo";
import { Stars } from "./stars";

export type InstallerCardData = {
  slug: string;
  business_name: string;
  province: string;
  service_provinces: string[];
  rating_avg: number;
  review_count: number;
  installed_jobs: number;
  logoUrl: string | null;
  coverUrl: string | null;
  about: string | null;
  distanceKm?: number | null;
};

export async function InstallerCard({ i, locale }: { i: InstallerCardData; locale: string }) {
  const t = await getTranslations("Market");
  return (
    <Link
      href={`/installers/${i.slug}`}
      className="group block overflow-hidden rounded-2xl border border-white/10 bg-neutral-900/70 transition hover:border-amber-400/50"
    >
      <div
        className="h-28 bg-gradient-to-br from-amber-500/30 via-neutral-900 to-black bg-cover bg-center"
        style={i.coverUrl ? { backgroundImage: `url(${i.coverUrl})` } : undefined}
      />
      <div className="-mt-8 px-5 pb-5">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-black text-xl font-bold text-amber-300">
          {i.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            i.business_name.slice(0, 1)
          )}
        </div>
        <h3 className="mt-3 flex items-center gap-1.5 text-lg font-semibold">
          {i.business_name}
          <BadgeCheck className="h-5 w-5 text-emerald-400" aria-label={t("verified")} />
        </h3>
        <p className="mt-1 flex items-center gap-1 text-sm text-neutral-400">
          <MapPin className="h-3.5 w-3.5" /> {provinceLabel(i.province, locale)}
          {i.service_provinces.length > 1 ? ` +${i.service_provinces.length - 1}` : ""}
          {i.distanceKm != null ? (
            <span className="ml-2 text-amber-300">{t("directory.away", { km: roundKm(i.distanceKm) })}</span>
          ) : null}
        </p>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <Stars value={Number(i.rating_avg)} />
          <span className="text-neutral-400">
            {Number(i.rating_avg) > 0 ? Number(i.rating_avg).toFixed(1) + " · " : ""}
            {t("reviews", { count: i.review_count })}
          </span>
        </div>
        {i.installed_jobs > 0 ? <p className="mt-1 text-xs text-neutral-500">{t("jobs", { count: i.installed_jobs })}</p> : null}
        {i.about ? <p className="mt-3 line-clamp-2 text-sm text-neutral-300">{i.about}</p> : null}
        <p className="mt-4 text-sm font-semibold text-amber-300 group-hover:underline">{t("directory.view")} →</p>
      </div>
    </Link>
  );
}
