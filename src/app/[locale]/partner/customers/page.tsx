import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PartnerNav } from "@/components/marketplace/partner-nav";
import { card, field, ghostBtn } from "@/components/marketplace/ui";
import { CustomerForm, ImportJobsButton } from "@/components/saas/forms";
import { provinceLabel } from "@/lib/marketplace/config";
import { CUSTOMER_STAGES, currentInstaller, type CustomerRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

type Search = { stage?: string; q?: string };

export default async function CustomersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Search> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const t = await getTranslations("Saas");
  const me = await currentInstaller();
  if (!me) redirect({ href: "/partner/join", locale });
  const { db, inst } = me!;

  const stage = (CUSTOMER_STAGES as readonly string[]).includes(sp.stage ?? "") ? sp.stage! : "";
  const q = (sp.q ?? "").trim().slice(0, 60).replace(/[%,()]/g, "");
  let query = db
    .from("installer_customers")
    .select("*")
    .eq("installer_id", inst.id)
    .order("updated_at", { ascending: false })
    .limit(300);
  if (stage) query = query.eq("stage", stage);
  if (q) query = query.or(`full_name.ilike.%${q}%,phone.ilike.%${q}%,address.ilike.%${q}%`);
  const { data } = await query;
  const rows = (data ?? []) as CustomerRow[];
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

  return (
    <>
      <PartnerNav installer={inst} active="customers" />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("customers.title")}</h2>
          <p className="text-sm text-neutral-400">{t("customers.hint")}</p>
        </div>
        <ImportJobsButton />
      </div>

      <form className="mt-5 flex flex-wrap gap-2">
        <input name="q" defaultValue={q} placeholder={t("customers.search")} className={`${field} max-w-xs`} />
        <select name="stage" defaultValue={stage} className={`${field} max-w-[180px]`} aria-label={t("customers.stage")}>
          <option value="">{t("customers.allStages")}</option>
          {CUSTOMER_STAGES.map((s) => (
            <option key={s} value={s}>
              {t(`stages.${s}`)}
            </option>
          ))}
        </select>
        <button className={ghostBtn}>{t("customers.filter")}</button>
      </form>

      {rows.length === 0 ? (
        <p className="mt-6 text-sm text-neutral-500">{t("customers.empty")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-white/5 text-left text-xs text-neutral-400">
              <tr>
                <th className="px-4 py-2">{t("customer.name")}</th>
                <th className="px-4 py-2">{t("customer.province")}</th>
                <th className="px-4 py-2">{t("customers.stage")}</th>
                <th className="px-4 py-2">{t("customer.followUp")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-white/5 hover:bg-white/5">
                  <td className="px-4 py-2.5">
                    <Link href={`/partner/customers/${c.id}`} className="font-medium text-amber-300 hover:underline">
                      {c.full_name}
                    </Link>
                    {c.source === "marketplace" ? <span className="ml-2 rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-neutral-300">JDSOLAR</span> : null}
                    {c.phone ? <span className="block text-xs text-neutral-500">{c.phone}</span> : null}
                  </td>
                  <td className="px-4 py-2.5">{c.province ? provinceLabel(c.province, locale) : "-"}</td>
                  <td className="px-4 py-2.5">{t(`stages.${c.stage}`)}</td>
                  <td className={`px-4 py-2.5 ${c.next_follow_up && c.next_follow_up <= today ? "font-semibold text-amber-300" : "text-neutral-400"}`}>
                    {c.next_follow_up ?? "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className={`${card} mt-8`}>
        <h3 className="mb-4 font-semibold">{t("customers.add")}</h3>
        <CustomerForm locale={locale} />
      </section>
    </>
  );
}
