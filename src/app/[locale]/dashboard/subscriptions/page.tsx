import type { Metadata } from "next";
import { decideSubscriptionAction } from "@/actions/saas";
import { marketDb } from "@/lib/marketplace/server";

export const metadata: Metadata = { title: "Pro subscriptions" };
export const dynamic = "force-dynamic";

const btn = "rounded-md px-3 py-1 text-xs font-semibold";

type Payment = {
  id: string;
  plan: string;
  months: number;
  amount_thb: number;
  payment_ref: string;
  status: string;
  reported_at: string;
  installers: { business_name: string; plan: string; plan_until: string | null } | null;
};

export default async function SubscriptionsPage() {
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;
  const [{ data, error }, { data: paid }] = await Promise.all([
    db
      .from("subscription_payments")
      .select("id, plan, months, amount_thb, payment_ref, status, reported_at, installers(business_name, plan, plan_until)")
      .order("reported_at", { ascending: false })
      .limit(200),
    db.from("installers").select("business_name, plan, plan_until").neq("plan", "free").gt("plan_until", new Date().toISOString()).order("plan_until"),
  ]);
  if (error) return <p className="p-8 text-slate-400">Run migration 011_installer_saas.sql first. ({error.message})</p>;
  const rows = (data ?? []) as unknown as Payment[];
  const activePro = (paid ?? []).length;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">JDSOLAR Pro subscriptions</h1>
        <p className="text-sm text-slate-400">Check the transfer in the bank app, then confirm. Confirming extends the installer&apos;s plan. Active Pro shops: {activePro}</p>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th className="px-3 py-2">Reported</th>
              <th className="px-3 py-2">Installer</th>
              <th className="px-3 py-2">Plan</th>
              <th className="px-3 py-2">Amount</th>
              <th className="px-3 py-2">Ref</th>
              <th className="px-3 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-t border-slate-800">
                <td className="px-3 py-2 text-xs">{new Date(p.reported_at).toLocaleString("en-GB", { timeZone: "Asia/Bangkok" })}</td>
                <td className="px-3 py-2">{p.installers?.business_name}</td>
                <td className="px-3 py-2">
                  {p.plan} × {p.months} mo
                </td>
                <td className="px-3 py-2">{Number(p.amount_thb).toLocaleString("en-US")} ฿</td>
                <td className="px-3 py-2">{p.payment_ref}</td>
                <td className="px-3 py-2">
                  {p.status === "pending" ? (
                    <form action={decideSubscriptionAction} className="flex gap-2">
                      <input type="hidden" name="paymentId" value={p.id} />
                      <button name="decision" value="paid" className={`${btn} bg-emerald-500 text-black hover:bg-emerald-400`}>
                        Confirm paid
                      </button>
                      <button name="decision" value="rejected" className={`${btn} bg-slate-700 hover:bg-slate-600`}>
                        Reject
                      </button>
                    </form>
                  ) : (
                    p.status
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
