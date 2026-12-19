import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Check } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { togglePermitItemAction } from "@/actions/saas";
import { PrintButton } from "@/components/subsidy/print-button";
import { OrderFilingForm } from "@/components/saas/forms";
import { thb } from "@/lib/marketplace/format";
import { PERMIT_LINKS, fillLetter, type PermitInput, type PermitPack } from "@/lib/saas/permit";
import { FILING, activePlan, filingPrice } from "@/lib/saas/plans";
import { getSessionUser, marketDb } from "@/lib/marketplace/server";
import type { InstallerRow } from "@/lib/marketplace/types";
import { currentInstaller, type CustomerRow } from "@/lib/saas/server";

export const dynamic = "force-dynamic";

type Order = { id: string; order_no: number; status: string; fee_thb: number; fee_status: string; team_note: string | null; utility_ref: string | null };

export default async function PermitPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Saas");
  // The owning installer, or an admin working the filing queue.
  const me = await currentInstaller();
  const user = me ? null : await getSessionUser();
  const db = me?.db ?? marketDb();
  if (!db || (!me && !user?.isAdmin)) redirect({ href: "/partner/join", locale });
  const { data } = await db!
    .from("installer_permits")
    .select("*, installers(*), installer_customers(*), permit_orders(id, order_no, status, fee_thb, fee_status, team_note, utility_ref)")
    .eq("id", id)
    .maybeSingle();
  if (!data || (me && data.installer_id !== me.inst.id)) notFound();
  const inst = data.installers as InstallerRow;
  const plan = activePlan(inst);
  const p = data as {
    id: string;
    utility: "PEA" | "MEA";
    input: PermitInput;
    pack: PermitPack;
    ai: boolean;
    done: string[];
    installer_customers: CustomerRow;
    permit_orders: Order | Order[] | null;
  };
  const c = p.installer_customers;
  const order = (Array.isArray(p.permit_orders) ? p.permit_orders[0] : p.permit_orders) ?? null;
  const done = new Set(p.done ?? []);
  const th = locale !== "en";
  const groups = ["utility", "authority", "program", "site"] as const;
  const letter = fillLetter(p.pack.draft.coverLetter, {
    customer: c.full_name,
    address: c.address ?? "",
    ca: c.ca_number ?? "",
    installer: inst.legal_name || inst.business_name,
  });
  const price = filingPrice(Number(p.input.systemKwp), plan);
  const total = p.pack.checklist.length;
  const ticked = p.pack.checklist.filter((i) => done.has(i.id)).length;

  return (
    <div className="fixed inset-0 z-[60] overflow-auto bg-neutral-100 py-6 text-neutral-900 print:static print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl space-y-8 bg-white p-6 shadow-sm print:shadow-none sm:p-10">
        <div className="flex items-center justify-between print:hidden">
          <Link href={`/partner/customers/${c.id}`} className="text-sm text-neutral-500 hover:text-neutral-900">
            ← {c.full_name}
          </Link>
          <PrintButton label={t("public.print")} />
        </div>

        <header className="border-b-4 border-amber-400 pb-4">
          <p className="text-2xl font-black">{t("permit.packTitle", { utility: p.utility === "MEA" ? (th ? "กฟน." : "MEA") : th ? "กฟภ." : "PEA" })}</p>
          <p className="text-sm text-neutral-500">
            {c.full_name} · {p.input.systemKwp} kWp · {inst.business_name}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {p.ai ? t("permit.byAi") : t("permit.byRules")} · {t("permit.verify")}{" "}
            {[PERMIT_LINKS[p.utility], PERMIT_LINKS.ERC, PERMIT_LINKS.peopleSolar].map((l, i) => (
              <span key={l.url}>
                {i ? ", " : ""}
                <a href={l.url} target="_blank" rel="noreferrer" className="underline">
                  {l.label}
                </a>
              </span>
            ))}
          </p>
        </header>

        <section>
          <h2 className="mb-1 text-lg font-bold">{t("permit.checklist")}</h2>
          <p className="mb-3 text-xs text-neutral-500">{t("permit.progress", { done: ticked, total })}</p>
          {groups.map((g) => {
            const items = p.pack.checklist.filter((i) => i.group === g);
            if (items.length === 0) return null;
            return (
              <div key={g} className="mb-4">
                <h3 className="mb-1 text-sm font-semibold text-neutral-600">{t(`permit.groups.${g}`)}</h3>
                <ul className="space-y-1">
                  {items.map((i) => (
                    <li key={i.id}>
                      <form action={togglePermitItemAction} className="flex items-start gap-2">
                        <input type="hidden" name="permitId" value={p.id} />
                        <input type="hidden" name="item" value={i.id} />
                        <button
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${done.has(i.id) ? "border-emerald-600 bg-emerald-600 text-white" : "border-neutral-400"}`}
                          aria-label={i.text[th ? "th" : "en"]}
                        >
                          {done.has(i.id) ? <Check className="h-3.5 w-3.5" /> : null}
                        </button>
                        <span className={`text-sm ${done.has(i.id) ? "text-neutral-400 line-through" : ""}`}>
                          {i.text[th ? "th" : "en"]}
                          {i.when ? <span className="block text-xs text-neutral-500">{i.when[th ? "th" : "en"]}</span> : null}
                        </span>
                      </form>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </section>

        <section>
          <h2 className="mb-2 text-lg font-bold">{t("permit.summary")}</h2>
          <p className="text-sm">{p.pack.draft.summary}</p>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-bold">{t("permit.sld")}</h2>
          <table className="w-full text-sm">
            <tbody>
              {p.pack.draft.sld.map((s, i) => (
                <tr key={i} className="border-b border-neutral-100">
                  <td className="w-12 py-1.5 text-xs font-semibold text-neutral-500 uppercase">{s.side}</td>
                  <td className="py-1.5 font-medium">{s.component}</td>
                  <td className="py-1.5 text-neutral-600">{s.spec}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">{p.pack.draft.stringing}</p>
        </section>

        <section className="grid gap-6 sm:grid-cols-2">
          <div>
            <h2 className="mb-2 text-lg font-bold">{t("permit.checks")}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {p.pack.draft.checks.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="mb-2 text-lg font-bold">{t("permit.missing")}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {[...(c.ca_number ? [] : [t("permit.missingCa")]), ...p.pack.draft.missing].map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-lg font-bold">{t("permit.letter")}</h2>
          <pre className="rounded-lg bg-neutral-50 p-4 font-sans text-sm whitespace-pre-wrap">{letter}</pre>
        </section>

        <section className="rounded-2xl bg-neutral-900 p-6 text-white print:hidden">
          <h2 className="text-lg font-bold text-amber-300">{t("filing.title")}</h2>
          {order && order.status !== "cancelled" ? (
            <div className="mt-3 space-y-1 text-sm">
              <p>
                #{order.order_no} · <span className="font-semibold">{t(`filingStates.${order.status}`)}</span>
              </p>
              {order.utility_ref ? <p className="text-neutral-300">{t("filing.utilityRef")}: {order.utility_ref}</p> : null}
              {order.team_note ? <p className="whitespace-pre-line text-neutral-300">{order.team_note}</p> : null}
              <p className="text-neutral-400">
                {t("filing.fee")}: {thb(order.fee_thb, locale)} · {t(`filing.feeStates.${order.fee_status}`)}
              </p>
              <Link href="/partner/filings" className="inline-block pt-2 text-amber-300 underline">
                {t("filing.all")}
              </Link>
            </div>
          ) : (
            <>
              <p className="mt-1 mb-5 text-sm text-neutral-300">{t("filing.pitch", { price: thb(price, locale), days: FILING.typicalDays })}</p>
              <OrderFilingForm permitId={p.id} price={price} days={FILING.typicalDays} locale={locale} />
            </>
          )}
        </section>
      </div>
    </div>
  );
}
