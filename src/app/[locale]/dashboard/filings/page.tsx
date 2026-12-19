import type { Metadata } from "next";
import { updateFilingAction } from "@/actions/saas";
import { DOCS_BUCKET, marketDb } from "@/lib/marketplace/server";

export const metadata: Metadata = { title: "Permit filings" };
export const dynamic = "force-dynamic";

const input = "rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs";
const btn = "rounded-md bg-amber-500 px-3 py-1 text-xs font-semibold text-black hover:bg-amber-400";
const STATUSES = ["requested", "in_review", "need_info", "filed", "approved", "rejected", "cancelled"];

type Order = {
  id: string;
  order_no: number;
  permit_id: string;
  status: string;
  fee_thb: number;
  fee_status: string;
  payment_ref: string | null;
  files: { kind: string; path: string; name: string }[];
  installer_note: string | null;
  team_note: string | null;
  utility_ref: string | null;
  created_at: string;
  installers: { business_name: string; phone: string } | null;
  installer_customers: { full_name: string; address: string | null; ca_number: string | null; utility: string | null } | null;
  installer_permits: { utility: string; input: { systemKwp?: number; mode?: string } } | null;
};

/** Done-for-you filing queue: review the pack, get the engineer to sign, file, record the result. */
export default async function FilingsAdminPage({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const all = (await searchParams).all === "1";
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;
  let q = db
    .from("permit_orders")
    .select(
      "id, order_no, permit_id, status, fee_thb, fee_status, payment_ref, files, installer_note, team_note, utility_ref, created_at, installers(business_name, phone), installer_customers(full_name, address, ca_number, utility), installer_permits(utility, input)",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (!all) q = q.or("status.in.(requested,in_review,need_info,filed),fee_status.eq.due");
  const { data, error } = await q;
  if (error) return <p className="p-8 text-slate-400">Run migration 011_installer_saas.sql first. ({error.message})</p>;
  const orders = (data ?? []) as unknown as Order[];
  const links = new Map<string, string>();
  await Promise.all(
    orders.flatMap((o) =>
      o.files.map(async (f) => {
        const { data: s } = await db.storage.from(DOCS_BUCKET).createSignedUrl(f.path, 900);
        if (s?.signedUrl) links.set(f.path, s.signedUrl);
      }),
    ),
  );

  return (
    <div className="space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Permit filings (done-for-you)</h1>
          <p className="text-sm text-slate-400">Fee becomes due automatically when you set a job to approved. Engineer signs the SLD before filing.</p>
        </div>
        <a href={all ? "?" : "?all=1"} className="text-sm text-amber-300 underline">
          {all ? "Open only" : "Show all"}
        </a>
      </div>
      {orders.length === 0 ? <p className="text-slate-400">Nothing waiting.</p> : null}
      {orders.map((o) => (
        <div key={o.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              #{o.order_no} · {o.installers?.business_name} ({o.installers?.phone}) → {o.installer_customers?.full_name}
            </p>
            <span className="text-xs text-slate-400">
              {o.installer_permits?.utility} · {o.installer_permits?.input.systemKwp} kWp · {o.installer_permits?.input.mode} · fee {Number(o.fee_thb).toLocaleString("en-US")} ฿ ({o.fee_status}
              {o.payment_ref ? `, ref ${o.payment_ref}` : ""})
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {o.installer_customers?.address ?? "-"} · CA {o.installer_customers?.ca_number ?? "-"} ·{" "}
            <a href={`/partner/permits/${o.permit_id}`} className="underline">
              pack
            </a>
          </p>
          {o.installer_note ? <p className="mt-2 text-slate-300">Installer: {o.installer_note}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {o.files.length === 0 ? <span className="text-xs text-amber-300">No files attached</span> : null}
            {o.files.map((f) => (
              <a key={f.path} href={links.get(f.path) ?? "#"} target="_blank" rel="noreferrer" className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700">
                {f.kind}: {f.name}
              </a>
            ))}
          </div>
          <form action={updateFilingAction} className="mt-3 grid gap-2 md:grid-cols-[150px_150px_160px_1fr_auto]">
            <input type="hidden" name="orderId" value={o.id} />
            <select name="status" defaultValue={o.status} className={input} aria-label="Status">
              {STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select name="feeStatus" defaultValue={o.fee_status} className={input} aria-label="Fee">
              {["none", "due", "paid", "waived"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <input name="utilityRef" defaultValue={o.utility_ref ?? ""} placeholder="Utility request no." className={input} />
            <input name="teamNote" defaultValue={o.team_note ?? ""} placeholder="Note to installer (what we need / result)" className={input} />
            <button className={btn}>Save</button>
          </form>
        </div>
      ))}
    </div>
  );
}
