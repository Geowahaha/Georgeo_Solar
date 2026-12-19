import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getInverter } from "@/lib/subsidy/catalog";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Subsidy quotes" };
export const dynamic = "force-dynamic";

type Row = {
  id: string;
  quote_no: number;
  full_name: string;
  phone: string;
  utility: string;
  size_kw: number;
  inverter_id: string;
  battery_id: string | null;
  total_incl_vat: number;
  customer_pays: number;
  status: string;
  created_at: string;
  breakdown: { rightStatus?: string; registrationHelp?: boolean } | null;
  /** Channel that sent the customer (migration 009). */
  ref: string | null;
};

const thb = (n: number) => new Intl.NumberFormat("th-TH").format(Number(n));

export default async function SubsidyQuotesDashboard() {
  // Admin-only route (middleware); RLS also restricts rows to admins.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subsidy_quotes")
    .select(
      "id, quote_no, full_name, phone, utility, size_kw, inverter_id, battery_id, total_incl_vat, customer_pays, status, created_at, breakdown, ref",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = (data ?? []) as Row[];

  const total = rows.length;
  const withBattery = rows.filter((r) => r.battery_id).length;
  const topUp = rows.reduce((s, r) => s + Number(r.customer_pays), 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Subsidy quotes</h1>
        <p className="text-sm text-slate-400">Quotes from the 75,000 THB government program page (latest 200).</p>
      </div>
      {error ? <p className="text-sm text-red-400">Could not load quotes: {error.message}</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-400">Quotes</CardTitle></CardHeader>
          <CardContent className="text-3xl font-bold">{total}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-400">With battery</CardTitle></CardHeader>
          <CardContent className="text-3xl font-bold">{withBattery}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-slate-400">Customer top-ups (THB)</CardTitle></CardHeader>
          <CardContent className="text-3xl font-bold">{thb(topUp)}</CardContent>
        </Card>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>No.</TableHead>
            <TableHead>Customer</TableHead>
            <TableHead>Area</TableHead>
            <TableHead>System</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Customer pays</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const inv = getInverter(r.inverter_id);
            return (
              <TableRow key={r.id}>
                <TableCell>
                  <Link href={`/subsidy/quote/${r.id}`} className="text-emerald-400 hover:underline">
                    JD-{String(r.quote_no).padStart(5, "0")}
                  </Link>
                </TableCell>
                <TableCell>
                  <div>{r.full_name}</div>
                  <div className="text-xs text-slate-500">{r.phone}</div>
                  {r.ref ? <div className="mt-1 inline-block rounded bg-cyan-500/15 px-1.5 py-0.5 text-[11px] text-cyan-300">via {r.ref}</div> : null}
                  {r.breakdown?.registrationHelp ? (
                    <div className="mt-1 inline-block rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      Help register People Solar
                    </div>
                  ) : r.breakdown?.rightStatus === "not_yet" ? (
                    <div className="mt-1 text-[11px] text-amber-300/80">Not registered yet</div>
                  ) : null}
                </TableCell>
                <TableCell>{r.utility}</TableCell>
                <TableCell>
                  {r.size_kw} kW · {inv ? `${inv.brand} ${inv.kind}` : r.inverter_id}
                  {r.battery_id ? " + battery" : ""}
                </TableCell>
                <TableCell className="text-right">{thb(r.total_incl_vat)}</TableCell>
                <TableCell className="text-right">{thb(r.customer_pays)}</TableCell>
                <TableCell>{r.status}</TableCell>
                <TableCell>{new Date(r.created_at).toLocaleDateString("en-GB")}</TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 ? (
            <TableRow><TableCell colSpan={8} className="text-center text-slate-500">No subsidy quotes yet.</TableCell></TableRow>
          ) : null}
        </TableBody>
      </Table>
    </div>
  );
}
