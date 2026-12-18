import type { Metadata } from "next";
import {
  autoRouteLeadAction,
  offerToInstallerAction,
  routeSubsidyQuoteAction,
  setFeeStatusAction,
  setLeadProvinceAction,
} from "@/actions/marketplace-admin";
import { PROVINCES } from "@/lib/marketplace/config";
import { roundKm } from "@/lib/marketplace/geo";
import { leadPoint, loadCandidates, marketDb, rankInstallers } from "@/lib/marketplace/server";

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
  lat: number | null;
  lng: number | null;
  size_kw: number | null;
  created_at: string;
  lead_offers: (Offer & { installer_id: string })[];
};

export default async function MarketplaceAdminPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;

  const [{ data: quotes }, { data: routed }, { data: leads }, installers, { data: fees }] = await Promise.all([
    db.from("subsidy_quotes").select("id, quote_no, full_name, address, size_kw, created_at").order("created_at", { ascending: false }).limit(100),
    db.from("market_leads").select("subsidy_quote_id").not("subsidy_quote_id", "is", null),
    (() => {
      let lq = db
        .from("market_leads")
        .select("id, source, full_name, phone, province, lat, lng, size_kw, created_at, lead_offers(id, installer_id, status, fee_thb, fee_status, payment_ref, dispute_reason, installers(business_name))")
        .order("created_at", { ascending: false })
        .limit(100);
      if (q) {
        // Search buyers by name, phone or province.
        const safe = q.replace(/[%_,()]/g, " ");
        lq = lq.or(`full_name.ilike.%${safe}%,phone.ilike.%${safe.replace(/\D/g, "") || safe}%,province.ilike.%${safe}%`);
      }
      return lq;
    })(),
    loadCandidates(db),
    db
      .from("lead_offers")
      .select("id, fee_thb, fee_status, commission_thb, commission_status, deal_value_thb, payment_ref, dispute_reason, accepted_at, installers(business_name), market_leads(full_name)")
      .or("fee_status.in.(due,disputed),commission_status.eq.due")
      .order("accepted_at", { ascending: true }),
  ]);
  const routedIds = new Set((routed ?? []).map((r) => r.subsidy_quote_id));
  const unrouted = (quotes ?? []).filter((q) => !routedIds.has(q.id));
  const leadRows = (leads ?? []) as unknown as Lead[];
  type FeeOffer = Offer & {
    accepted_at: string;
    commission_thb: number;
    commission_status: string;
    deal_value_thb: number | null;
    market_leads: { full_name: string } | null;
  };
  // One line per charge to collect: lead fee and/or success commission.
  const feeRows = ((fees ?? []) as unknown as FeeOffer[]).flatMap((f) => [
    ...(["due", "disputed"].includes(f.fee_status)
      ? [{ ...f, key: `${f.id}-fee`, kind: "fee", label: "Lead fee", amount: Number(f.fee_thb), state: f.fee_status }]
      : []),
    ...(f.commission_status === "due"
      ? [
          {
            ...f,
            key: `${f.id}-com`,
            kind: "commission",
            label: `Commission on ${thb(Number(f.deal_value_thb ?? 0))}`,
            amount: Number(f.commission_thb),
            state: f.commission_status,
          },
        ]
      : []),
  ]);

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
                <tr key={f.key} className="border-t border-slate-800">
                  <td className="px-3 py-2">{f.installers?.business_name}</td>
                  <td className="px-3 py-2">{f.market_leads?.full_name}</td>
                  <td className="px-3 py-2">{f.label}</td>
                  <td className="px-3 py-2">{thb(f.amount)}</td>
                  <td className="px-3 py-2">
                    <span className={f.state === "disputed" ? "text-amber-300" : ""}>{f.state}</span>
                    {f.dispute_reason && f.kind === "fee" ? <span className="block text-xs text-slate-400">“{f.dispute_reason}”</span> : null}
                    {f.payment_ref ? <span className="block text-xs text-emerald-300">Paid ref: {f.payment_ref}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {(["paid", "waived", "due"] as const)
                      .filter((st) => st !== f.state)
                      .map((st) => (
                        <form key={st} action={setFeeStatusAction} className="ml-1 inline">
                          <input type="hidden" name="offerId" value={f.id} />
                          <input type="hidden" name="kind" value={f.kind} />
                          <input type="hidden" name="feeStatus" value={st} />
                          <button className={btn}>Mark {st}</button>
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
        <h2 className="mb-2 font-semibold">Marketplace leads {q ? `matching “${q}”` : "(latest 100)"}</h2>
        <form method="get" className="mb-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder="Search buyer name, phone or province" className={`${input} w-72 py-1.5 text-sm`} />
          <button className={btn}>Search</button>
        </form>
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
                  <a href={`/market/${l.id}`} className="text-xs text-emerald-400 underline">
                    job post
                  </a>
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
              <p className="mt-2 text-xs text-slate-400">Nearest verified installers:</p>
              <ul className="mt-1 flex flex-wrap gap-2">
                {rankInstallers(installers ?? [], { point: leadPoint(l), province: l.province }, { limit: 5 })
                  .filter((c) => !l.lead_offers.some((o) => o.installer_id === c.id))
                  .map((c) => (
                    <li key={c.id}>
                      <form action={offerToInstallerAction} className="flex items-center gap-1 rounded-full border border-slate-700 px-2 py-0.5 text-xs">
                        <input type="hidden" name="leadId" value={l.id} />
                        <input type="hidden" name="installerId" value={c.id} />
                        {c.business_name}
                        <span className={c.covers ? "text-emerald-300" : "text-slate-500"}>
                          {c.distanceKm != null ? `${roundKm(c.distanceKm)} km` : c.province}
                        </span>
                        <button className="ml-1 text-emerald-400 underline">offer</button>
                      </form>
                    </li>
                  ))}
              </ul>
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
