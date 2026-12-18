import type { Metadata } from "next";
import {
  autoRouteLeadAction,
  offerToInstallerAction,
  routeSubsidyQuoteAction,
  setFeeStatusAction,
  setLeadProvinceAction,
} from "@/actions/marketplace-admin";
import { PROVINCES } from "@/lib/marketplace/config";
import { marketDb } from "@/lib/marketplace/server";

export const metadata: Metadata = { title: "Lead routing & fees" };
export const dynamic = "force-dynamic";

const input = "rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs";
const btn = "rounded-md bg-slate-700 px-2 py-1 text-xs hover:bg-slate-600";
const thb = (n: number) => `${Number(n).toLocaleString("en-US")} ฿`;

type Offer = {
  id: string;
  status: string;
  fee_thb: number;
  fee_status: string;
  payment_ref: string | null;
  dispute_reason: string | null;
  installers: { business_name: string } | null;
};
type Lead = {
  id: string;
  source: string;
  full_name: string;
  phone: string;
  province: string | null;
  size_kw: number | null;
  created_at: string;
  lead_offers: Offer[];
};

export default async function MarketplaceAdminPage() {
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;

  const [{ data: quotes }, { data: routed }, { data: leads }, { data: installers }, { data: fees }] = await Promise.all([
    db.from("subsidy_quotes").select("id, quote_no, full_name, address, size_kw, created_at").order("created_at", { ascending: false }).limit(100),
    db.from("market_leads").select("subsidy_quote_id").not("subsidy_quote_id", "is", null),
    db
      .from("market_leads")
      .select("id, source, full_name, phone, province, size_kw, created_at, lead_offers(id, status, fee_thb, fee_status, payment_ref, dispute_reason, installers(business_name))")
      .order("created_at", { ascending: false })
      .limit(100),
    db.from("installers").select("id, business_name, province").eq("status", "verified").order("business_name"),
    db
      .from("lead_offers")
      .select("id, fee_thb, fee_status, payment_ref, dispute_reason, accepted_at, installers(business_name), market_leads(full_name)")
      .in("fee_status", ["due", "disputed"])
      .order("accepted_at", { ascending: true }),
  ]);
  const routedIds = new Set((routed ?? []).map((r) => r.subsidy_quote_id));
  const unrouted = (quotes ?? []).filter((q) => !routedIds.has(q.id));
  const leadRows = (leads ?? []) as unknown as Lead[];
  const feeRows = (fees ?? []) as unknown as (Offer & { accepted_at: string; market_leads: { full_name: string } | null })[];

  return (
    <div className="space-y-10 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Lead routing & fees</h1>
        <p className="text-sm text-slate-400">
          Customer requests go to up to 3 verified installers serving the province. Installers see a masked lead and pay the fee
          only when they accept it.
        </p>
      </div>

      <section>
        <h2 className="mb-2 font-semibold">Subsidy quotes not yet sent to installers ({unrouted.length})</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-sm">
            <tbody>
              {unrouted.map((q) => (
                <tr key={q.id} className="border-t border-slate-800">
                  <td className="px-3 py-2">#{q.quote_no}</td>
                  <td className="px-3 py-2">{q.full_name}</td>
                  <td className="max-w-xs truncate px-3 py-2 text-slate-400">{q.address}</td>
                  <td className="px-3 py-2">{q.size_kw} kW</td>
                  <td className="px-3 py-2 text-right">
                    <form action={routeSubsidyQuoteAction}>
                      <input type="hidden" name="quoteId" value={q.id} />
                      <button className={btn}>Send to installers</button>
                    </form>
                  </td>
                </tr>
              ))}
              {unrouted.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-slate-500">All caught up</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Fees to collect ({feeRows.length})</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-sm">
            <tbody>
              {feeRows.map((f) => (
                <tr key={f.id} className="border-t border-slate-800">
                  <td className="px-3 py-2">{f.installers?.business_name}</td>
                  <td className="px-3 py-2">{f.market_leads?.full_name}</td>
                  <td className="px-3 py-2">{thb(f.fee_thb)}</td>
                  <td className="px-3 py-2">
                    <span className={f.fee_status === "disputed" ? "text-amber-300" : ""}>{f.fee_status}</span>
                    {f.dispute_reason ? <span className="block text-xs text-slate-400">“{f.dispute_reason}”</span> : null}
                    {f.payment_ref ? <span className="block text-xs text-emerald-300">Paid ref: {f.payment_ref}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {(["paid", "waived", "due"] as const)
                      .filter((s) => s !== f.fee_status)
                      .map((s) => (
                        <form key={s} action={setFeeStatusAction} className="ml-1 inline">
                          <input type="hidden" name="offerId" value={f.id} />
                          <input type="hidden" name="feeStatus" value={s} />
                          <button className={btn}>Mark {s}</button>
                        </form>
                      ))}
                  </td>
                </tr>
              ))}
              {feeRows.length === 0 ? (
                <tr>
                  <td className="px-3 py-4 text-slate-500">Nothing due</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Marketplace leads (latest 100)</h2>
        <div className="space-y-3">
          {leadRows.map((l) => (
            <div key={l.id} className="rounded-lg border border-slate-800 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p>
                  <b>{l.full_name}</b> · {l.phone} · {l.size_kw ? `${l.size_kw} kW` : "-"} ·{" "}
                  <span className="text-slate-400">
                    {l.source} · {new Date(l.created_at).toLocaleString("en-GB")}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <form action={setLeadProvinceAction} className="flex gap-1">
                    <input type="hidden" name="leadId" value={l.id} />
                    <select name="province" defaultValue={l.province ?? ""} className={input}>
                      <option value="">Province?</option>
                      {PROVINCES.map((p) => (
                        <option key={p.th} value={p.th}>
                          {p.th}
                        </option>
                      ))}
                    </select>
                    <button className={btn}>Set + route</button>
                  </form>
                  <form action={autoRouteLeadAction}>
                    <input type="hidden" name="leadId" value={l.id} />
                    <button className={btn}>Auto-route</button>
                  </form>
                  <form action={offerToInstallerAction} className="flex gap-1">
                    <input type="hidden" name="leadId" value={l.id} />
                    <select name="installerId" className={input} defaultValue="">
                      <option value="">Offer to…</option>
                      {(installers ?? []).map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.business_name} ({i.province})
                        </option>
                      ))}
                    </select>
                    <button className={btn}>Offer</button>
                  </form>
                </div>
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {l.lead_offers.map((o) => (
                  <li key={o.id} className="rounded-full bg-slate-800 px-2 py-0.5 text-xs">
                    {o.installers?.business_name}: {o.status}
                    {o.fee_status !== "none" ? ` · ${thb(o.fee_thb)} ${o.fee_status}` : ""}
                  </li>
                ))}
                {l.lead_offers.length === 0 ? (
                  <li className="text-xs text-amber-300">
                    No installer yet{l.province ? ` in ${l.province}` : " (province unknown)"}
                  </li>
                ) : null}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
