import { Menu, Sun } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/marketing/language-switcher";
import { Link } from "@/i18n/navigation";

export async function MarketingHeader() {
  const t = await getTranslations("Header");
  const tm = await getTranslations("Market");
  // The only menu on the site (the footer has none). One entry per need; asking for a quote is the
  // amber button and signing in sits beside it, so neither is repeated in this list.
  const nav = [
    { href: "/installers", label: tm("menu.findInstaller") },
    { href: "/market", label: tm("menu.jobs") },
    { href: "/business", label: tm("menu.business") },
    { href: "/pro", label: tm("menu.pros") },
    { href: "/guides", label: tm("menu.guides") },
  ];
  const linkCls = "text-[13px] font-medium text-white/75 transition-colors hover:text-white";

  return (
    <header className="fixed top-0 right-0 left-0 z-50 border-b border-white/10 bg-black/55 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1920px] items-center justify-between gap-4 px-4 sm:h-16 sm:px-8">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-[0.02em] text-white hover:text-white/85">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-black">
            <Sun className="h-4 w-4" />
          </span>
          {t("brand")}
        </Link>

        <nav className="hidden items-center gap-8 lg:flex">
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className={linkCls}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-3 sm:gap-5">
          <div className="hidden sm:block">
            <LanguageSwitcher labelTh={t("langTh")} labelEn={t("langEn")} />
          </div>
          <Link href="/login" className={`hidden lg:inline ${linkCls}`}>
            {tm("menu.signIn")}
          </Link>
          <Link
            href="/subsidy"
            className="inline-flex items-center rounded-full bg-amber-400 px-4 py-2 text-[13px] font-semibold text-black hover:bg-amber-300"
          >
            {tm("home.quoteCta")}
          </Link>
          {/* Phones and tablets: the links live in a menu that works without JavaScript. */}
          <details className="group relative lg:hidden">
            <summary
              aria-label={tm("home.menu")}
              className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full border border-white/15 text-white [&::-webkit-details-marker]:hidden"
            >
              <Menu className="h-4 w-4" />
            </summary>
            <div className="absolute top-12 right-0 w-60 rounded-2xl border border-white/10 bg-neutral-950/95 p-2 shadow-2xl backdrop-blur-xl">
              {nav.map((item) => (
                <Link key={item.href} href={item.href} className="block rounded-xl px-4 py-3 text-sm text-white/85 hover:bg-white/[0.06] hover:text-white">
                  {item.label}
                </Link>
              ))}
              <Link href="/login" className="mt-1 block rounded-xl border-t border-white/10 px-4 py-3 text-sm text-white/85 hover:bg-white/[0.06] hover:text-white">
                {tm("menu.signIn")}
              </Link>
              <div className="border-t border-white/10 px-4 py-3 sm:hidden">
                <LanguageSwitcher labelTh={t("langTh")} labelEn={t("langEn")} />
              </div>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
