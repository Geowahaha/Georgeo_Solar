import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  const base = (await import(`../../messages/${locale}.json`)).default;
  // Installer marketplace strings live in their own file (namespace "Market").
  const market = (await import(`../../messages/market/${locale}.json`)).default;
  // JDSOLAR Pro (installer back office) strings: namespace "Saas".
  const saas = (await import(`../../messages/saas/${locale}.json`)).default;

  return {
    locale,
    messages: { ...base, Market: market, Saas: saas },
  };
});
