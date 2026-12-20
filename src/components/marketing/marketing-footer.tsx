import { getTranslations } from "next-intl/server";
import { Concierge } from "@/components/staff/concierge";

/** No links here on purpose: the header is the site's only menu. */
export async function MarketingFooter() {
  const t = await getTranslations("Footer");
  const th = await getTranslations("Header");
  const tm = await getTranslations("Market");
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-white/10 bg-black">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:pr-56 sm:pl-10">
        <p className="text-[13px] text-[#8a8a8a]">
          <span className="font-medium text-white">{th("brand")}</span> · {tm("menu.brandLine")}
        </p>
        <p className="text-[11px] text-[#5c5c5c]">{t("copyright", { year })}</p>
      </div>
      <Concierge />
    </footer>
  );
}
