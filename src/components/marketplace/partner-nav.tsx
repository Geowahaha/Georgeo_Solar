import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { InstallerRow } from "@/lib/marketplace/types";
import { thb } from "@/lib/marketplace/format";
import { marketDb } from "@/lib/marketplace/server";
import { walletBalance } from "@/lib/marketplace/wallet";

export async function PartnerNav({ installer, active }: { installer: InstallerRow; active: string }) {
  const t = await getTranslations("Market.partner");
  const tw = await getTranslations("Market.wallet");
  const locale = await getLocale();
  const db = marketDb();
  const balance = db ? await walletBalance(db, installer.id) : 0;
  const items = [
    { href: "/partner", key: "home" },
    { href: "/partner/jobs", key: "jobs" },
    { href: "/partner/customers", key: "customers" },
    { href: "/partner/quotes", key: "quotes" },
    { href: "/partner/filings", key: "filings" },
    { href: "/partner/profile", key: "profile" },
    { href: "/partner/reviews", key: "reviews" },
    { href: "/partner/billing", key: "billing" },
    { href: "/partner/plan", key: "plan" },
  ] as const;
  const tone = {
    pending: "bg-amber-500/15 text-amber-200",
    verified: "bg-emerald-500/15 text-emerald-200",
    rejected: "bg-red-500/15 text-red-200",
    suspended: "bg-red-500/15 text-red-200",
  }[installer.status];
  return (
    <div className="mb-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{installer.business_name}</h1>
        <div className="flex items-center gap-3">
          <Link
            href="/partner/billing"
            className={`rounded-full px-3 py-1 text-sm font-semibold ${balance > 0 ? "bg-emerald-500/15 text-emerald-200" : "bg-amber-500/15 text-amber-200"}`}
          >
            {tw("chip", { amount: thb(balance, locale) })}
          </Link>
          <Link href={`/installers/${installer.slug}`} className="text-sm text-amber-300 underline">
            {t("nav.viewStore")} →
          </Link>
        </div>
      </div>
      <p className={`rounded-lg px-4 py-2.5 text-sm ${tone}`}>
        {t(`status.${installer.status}`)}
        {installer.status_note && installer.status !== "verified" ? `: ${installer.status_note}` : ""}
      </p>
      <nav className="flex gap-1 overflow-x-auto border-b border-white/10">
        {items.map((i) => (
          <Link
            key={i.key}
            href={i.href}
            className={`border-b-2 px-4 py-2 text-sm whitespace-nowrap ${
              active === i.key ? "border-amber-400 text-white" : "border-transparent text-neutral-400 hover:text-white"
            }`}
          >
            {t(`nav.${i.key}`)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
