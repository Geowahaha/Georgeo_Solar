import { ArrowUpRight, MapPin } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { provinceLabel } from "@/lib/marketplace/config";
import { roundKm } from "@/lib/marketplace/geo";
import { Stars } from "./stars";
import { TrustBadges, type TrustInfo } from "./trust-badges";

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
} & TrustInfo;

export async function InstallerCard({ i, locale }: { i: InstallerCardData; locale: string }) {
  const t = await getTranslations("Market");
  return (
    <Link
      href={`/installers/${i.slug}`}
      className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] transition duration-300 hover:-translate-y-0.5 hover:border-emerald-400/40 hover:shadow-2xl hover:shadow-emerald-500/10"
    >
      <div
        className="h-28 bg-gradient-to-br from-amber-500/30 via-neutral-900 to-black bg-cover bg-center"
        style={i.coverUrl ? { backgroundImage: `url(${i.coverUrl})` } : undefined}
      />
      <div className="-mt-8 flex flex-1 flex-col px-5 pb-5">
        <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-black text-xl font-bold text-amber-300 shadow-lg">
          {i.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={i.logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            i.business_name.slice(0, 1)
          )}
        </div>
        <h3 className="mt-3 text-lg font-semibold tracking-tight">{i.business_name}</h3>
        <div className="mt-2">
          <TrustBadges i={i} compact />
        </div>
        <p className="mt-2 flex items-center gap-1 text-sm text-neutral-400">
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
        <p className="mt-auto flex items-center gap-1 pt-4 text-sm font-semibold text-amber-300">
          {t("directory.view")} <ArrowUpRight className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </p>
      </div>
    </Link>
  );
}
