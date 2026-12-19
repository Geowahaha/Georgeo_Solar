import type { Metadata } from "next";
import { decideTopUpAction } from "@/actions/wallet";
import { DOCS_BUCKET, marketDb } from "@/lib/marketplace/server";
import { receiverNames, slipCheckConfigured } from "@/lib/marketplace/wallet";

export const metadata: Metadata = { title: "Wallet & revenue" };
export const dynamic = "force-dynamic";

const btn = "rounded-md px-3 py-1 text-xs font-semibold";
const money = (n: number) => `${Math.round(n).toLocaleString("en-US")} ฿`;

type Topup = {
  id: string;
  amount_thb: number;
  status: string;
  reason: string | null;
  trans_ref: string | null;
  slip_path: string | null;
  verified_by: string | null;
  created_at: string;
  check_result: Record<string, unknown> | null;
  installers: { business_name: string } | null;
};

const KIND_LABEL: Record<string, string> = {
  lead_fee: "Lead fees",
  commission: "Commissions",
  filing_fee: "Permit filing",
  subscription: "Pro plans",
};

export default async function WalletAdminPage() {
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data, error }, { data: entries }, { data: all }] = await Promise.all([
    db
      .from("wallet_topups")
      .select("id, amount_thb, status, reason, trans_ref, slip_path, verified_by, created_at, check_result, installers(business_name)")
      .order("created_at", { ascending: false })
      .limit(100),
    db.from("wallet_entries").select("kind, amount_thb").gte("created_at", since).limit(10000),
    db.from("wallet_entries").select("amount_thb").limit(50000),
  ]);
  if (error) return <p className="p-8 text-slate-400">Run migration 012_wallet_autopay.sql first. ({error.message})</p>;
  const topups = (data ?? []) as unknown as Topup[];
  const pending = topups.filter((t) => t.status === "pending");
  const slips = new Map<string, string>();
  for (const t of pending) {
    if (!t.slip_path) continue;
    const { data: s } = await db.storage.from(DOCS_BUCKET).createSignedUrl(t.slip_path, 900);
    if (s?.signedUrl) slips.set(t.id, s.signedUrl);
  }
  // Revenue = money taken out of wallets (net of refunds) in the last 30 days.
  const revenue: Record<string, number> = {};
  let refunds = 0;
  let toppedUp = 0;
  for (const e of entries ?? []) {
    const a = Number(e.amount_thb);
    if (e.kind === "topup") toppedUp += a;
    else if (e.kind === "refund") refunds += a;
    else if (a < 0) revenue[e.kind] = (revenue[e.kind] ?? 0) - a;
  }
  const revenueTotal = Object.values(revenue).reduce((s, v) => s + v, 0) - refunds;
  const float = (all ?? []).reduce((s, e) => s + Number(e.amount_thb), 0);
  const auto = topups.filter((t) => t.verified_by === "auto").length;
  const verified = topups.filter((t) => t.status === "verified").length;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Wallet & revenue</h1>
        <p className="text-sm text-slate-400">
          Installers prepay; lead fees, commissions, permit filing and Pro are taken automatically. Automatic slip check:{" "}
          {slipCheckConfigured() && receiverNames().length > 0 ? (
            <span className="text-emerald-400">on</span>
          ) : (
            <span className="text-amber-400">
              off ({slipCheckConfigured() ? "set WALLET_RECEIVER_NAMES" : "set EASYSLIP_API_KEY"}), every slip comes here
            </span>
          )}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Revenue, last 30 days" value={money(revenueTotal)} strong />
        <Stat label="Topped up, last 30 days" value={money(toppedUp)} />
        <Stat label="Prepaid balance held" value={money(float)} />
        <Stat label="Slips auto-approved" value={`${auto} / ${verified}`} />
      </div>
      <div className="flex flex-wrap gap-2 text-xs text-slate-400">
        {Object.entries(revenue).map(([k, v]) => (
          <span key={k} className="rounded-full bg-slate-900 px-3 py-1">
            {KIND_LABEL[k] ?? k}: {money(v)}
          </span>
        ))}
        {refunds ? <span className="rounded-full bg-slate-900 px-3 py-1">Refunds: −{money(refunds)}</span> : null}
      </div>

      <h2 className="text-lg font-semibold">Slips waiting ({pending.length})</h2>
      {pending.length === 0 ? (
        <p className="text-sm text-slate-500">Nothing waiting.</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {pending.map((t) => (
            <li key={t.id} className="rounded-xl border border-slate-800 p-4">
              <div className="flex gap-4">
                {slips.get(t.id) ? (
                  <a href={slips.get(t.id)} target="_blank" rel="noreferrer" className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={slips.get(t.id)} alt="slip" className="h-40 w-28 rounded object-cover" />
                  </a>
                ) : null}
                <div className="min-w-0 flex-1 space-y-1 text-sm">
                  <p className="font-semibold">{t.installers?.business_name}</p>
                  <p className="text-xl font-bold text-amber-300">{money(Number(t.amount_thb))}</p>
                  <p className="text-xs text-slate-400">{new Date(t.created_at).toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })}</p>
                  {t.reason ? <p className="text-xs text-amber-400">Auto-check: {t.reason}</p> : null}
                  {t.check_result ? (
                    <p className="text-xs break-all text-slate-500">
                      Slip says {String(t.check_result.amount ?? "?")} ฿ to {String(t.check_result.receiverName ?? "?")}
                    </p>
                  ) : null}
                </div>
              </div>
              <form action={decideTopUpAction} className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="topupId" value={t.id} />
                <input
                  name="transRef"
                  defaultValue={t.trans_ref ?? ""}
                  placeholder="Bank ref (stops reuse)"
                  className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs"
                />
                <button name="decision" value="approve" className={`${btn} bg-emerald-500 text-black hover:bg-emerald-400`}>
                  Money received, credit
                </button>
                <input name="reason" placeholder="Reject reason" className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" />
                <button name="decision" value="reject" className={`${btn} bg-slate-700 hover:bg-slate-600`}>
                  Reject
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <h2 className="text-lg font-semibold">Recent top-ups</h2>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <tbody>
            {topups
              .filter((t) => t.status !== "pending")
              .slice(0, 50)
              .map((t) => (
                <tr key={t.id} className="border-t border-slate-800 first:border-t-0">
                  <td className="px-3 py-2 text-xs">{new Date(t.created_at).toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })}</td>
                  <td className="px-3 py-2">{t.installers?.business_name}</td>
                  <td className="px-3 py-2">{money(Number(t.amount_thb))}</td>
                  <td className="px-3 py-2 text-xs">
                    {t.status}
                    {t.verified_by ? ` (${t.verified_by})` : ""}
                    {t.status === "rejected" && t.reason ? `: ${t.reason}` : ""}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-800 p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${strong ? "text-emerald-400" : ""}`}>{value}</p>
    </div>
  );
}
