import type { Metadata } from "next";
import { Link } from "@/i18n/navigation";
import { marketDb } from "@/lib/marketplace/server";

export const metadata: Metadata = { title: "Installers" };
export const dynamic = "force-dynamic";

const STATUSES = ["pending", "verified", "suspended", "rejected"] as const;
const tone: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-300",
  verified: "bg-emerald-500/15 text-emerald-300",
  rejected: "bg-red-500/15 text-red-300",
  suspended: "bg-red-500/15 text-red-300",
};

export default async function AdminInstallersPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as never) ? sp.status! : "pending";
  const q = (sp.q ?? "").trim().slice(0, 80);
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;

  const [{ data }, counts] = await Promise.all([
    (() => {
      let iq = db
        .from("installers")
        .select("id, slug, business_name, contact_name, phone, province, status, rating_avg, review_count, created_at")
        .order("created_at", { ascending: status === "pending" });
      if (q) {
        // Search across all statuses: shop, contact, phone, province.
        const safe = q.replace(/[%_,()]/g, " ");
        iq = iq.or(`business_name.ilike.%${safe}%,contact_name.ilike.%${safe}%,phone.ilike.%${safe}%,province.ilike.%${safe}%`);
      } else {
        iq = iq.eq("status", status);
      }
      return iq;
    })(),
    Promise.all(
      STATUSES.map(async (s) => {
        const { count } = await db.from("installers").select("id", { count: "exact", head: true }).eq("status", s);
        return [s, count ?? 0] as const;
      }),
    ),
  ]);

  return (
    <div className="space-y-6 p-6 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Installers</h1>
        <p className="text-sm text-slate-400">Check documents, then verify. Only verified installers get leads and a public storefront.</p>
      </div>
      <form method="get" className="flex gap-2">
        <input name="q" defaultValue={q} placeholder="Search shop, contact, phone or province" className="w-80 rounded-md border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm" />
        <button className="rounded-md bg-slate-700 px-3 py-1.5 text-sm">Search</button>
      </form>
      <div className="flex flex-wrap gap-2">
        {counts.map(([s, n]) => (
          <Link
            key={s}
            href={`/dashboard/installers?status=${s}`}
            className={`rounded-full px-3 py-1 text-sm capitalize ${s === status && !q ? "bg-white text-black" : "bg-slate-800 text-slate-300"}`}
          >
            {s} ({n})
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-800">
        <table className="w-full text-sm">
          <thead className="bg-slate-900 text-left text-xs text-slate-400">
            <tr>
              <th className="px-4 py-2">Shop</th>
              <th className="px-4 py-2">Contact</th>
              <th className="px-4 py-2">Province</th>
              <th className="px-4 py-2">Rating</th>
              <th className="px-4 py-2">Applied</th>
              <th className="px-4 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((i) => (
              <tr key={i.id} className="border-t border-slate-800">
                <td className="px-4 py-2">
                  <Link href={`/dashboard/installers/${i.id}`} className="font-medium text-emerald-400 hover:underline">
                    {i.business_name}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  {i.contact_name}
                  <span className="block text-xs text-slate-500">{i.phone}</span>
                </td>
                <td className="px-4 py-2">{i.province}</td>
                <td className="px-4 py-2">
                  {Number(i.rating_avg).toFixed(1)} ({i.review_count})
                </td>
                <td className="px-4 py-2">{new Date(i.created_at).toLocaleDateString("en-GB")}</td>
                <td className="px-4 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${tone[i.status]}`}>{i.status}</span>
                </td>
              </tr>
            ))}
            {(data ?? []).length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                  None
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
