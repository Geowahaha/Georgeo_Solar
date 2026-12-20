import type { Metadata } from "next";
import { setArticleStatusAction, writeArticleNowAction } from "@/actions/growth";
import { lineConfigured } from "@/lib/line/client";
import { marketDb } from "@/lib/marketplace/server";
import { aiEnabled } from "@/lib/staff/ai";

export const metadata: Metadata = { title: "Growth: LINE & guides" };
export const dynamic = "force-dynamic";

const btn = "rounded-md px-3 py-1 text-xs font-semibold";
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" });

type Contact = {
  line_user_id: string;
  display_name: string | null;
  following: boolean;
  collected: { province?: string; monthlyBill?: number } | null;
  consent_at: string | null;
  lead_id: string | null;
  turns: number;
  last_at: string;
  messages: { role: string; content: string }[];
};
type Art = { id: string; slug: string; title: string; province: string | null; status: string; check_note: string | null; created_at: string; views: number };

export default async function GrowthPage() {
  const db = marketDb();
  if (!db) return <p className="p-8 text-slate-400">Supabase is not configured.</p>;
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: contacts, error }, { data: arts }, { count: lineLeads }, { count: allContacts }] = await Promise.all([
    db.from("line_contacts").select("line_user_id, display_name, following, collected, consent_at, lead_id, turns, last_at, messages").order("last_at", { ascending: false }).limit(50),
    db.from("seo_articles").select("id, slug, title, province, status, check_note, created_at, views").order("created_at", { ascending: false }).limit(200),
    db.from("market_leads").select("id", { count: "exact", head: true }).eq("source", "line").gte("created_at", since),
    db.from("line_contacts").select("line_user_id", { count: "exact", head: true }),
  ]);
  if (error) return <p className="p-8 text-slate-400">Run migration 013_acquisition_engine.sql first. ({error.message})</p>;
  const list = (contacts ?? []) as Contact[];
  const articles = (arts ?? []) as Art[];
  const published = articles.filter((a) => a.status === "published").length;
  const drafts = articles.filter((a) => a.status === "draft");

  return (
    <div className="space-y-8 p-4 md:p-8">
      <div>
        <h1 className="text-2xl font-semibold">Growth: LINE & guides</h1>
        <p className="text-sm text-slate-400">
          LINE OA: {lineConfigured() ? <span className="text-emerald-400">connected</span> : <span className="text-amber-400">not set (LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN)</span>} · AI writer:{" "}
          {aiEnabled() ? <span className="text-emerald-400">on</span> : <span className="text-amber-400">off (no AI key)</span>} · Webhook URL: <code>/api/line/webhook</code>
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="LINE contacts" value={String(allContacts ?? 0)} />
        <Stat label="LINE leads, last 30 days" value={String(lineLeads ?? 0)} strong />
        <Stat label="Guides published" value={String(published)} />
        <Stat label="Drafts to check" value={String(drafts.length)} />
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Guides</h2>
          <form action={writeArticleNowAction}>
            <button className={`${btn} bg-amber-400 text-black hover:bg-amber-300`}>Write the next guide now</button>
          </form>
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-sm">
            <tbody>
              {articles.map((a) => (
                <tr key={a.id} className="border-t border-slate-800 first:border-t-0 align-top">
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-400">{when(a.created_at)}</td>
                  <td className="px-3 py-2">
                    {a.status === "published" ? (
                      <a href={`/guides/${a.slug}`} target="_blank" rel="noreferrer" className="underline">{a.title}</a>
                    ) : (
                      a.title
                    )}
                    {a.check_note ? <p className="mt-1 text-xs text-amber-400">{a.check_note}</p> : null}
                  </td>
                  <td className="px-3 py-2 text-xs">{a.province}</td>
                  <td className="px-3 py-2 text-xs">{a.status}</td>
                  <td className="px-3 py-2">
                    <form action={setArticleStatusAction} className="flex gap-2">
                      <input type="hidden" name="id" value={a.id} />
                      {a.status !== "published" ? (
                        <button name="status" value="published" className={`${btn} bg-emerald-500 text-black hover:bg-emerald-400`}>Publish</button>
                      ) : (
                        <button name="status" value="draft" className={`${btn} bg-slate-700 hover:bg-slate-600`}>Unpublish</button>
                      )}
                      {a.status !== "rejected" ? (
                        <button name="status" value="rejected" className={`${btn} bg-slate-800 hover:bg-slate-700`}>Reject</button>
                      ) : null}
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {articles.length === 0 ? <p className="p-4 text-sm text-slate-500">No guides yet. The staff shift writes a few a day once an AI key is set.</p> : null}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recent LINE chats</h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((c) => {
            const last = c.messages.filter((m) => m.role === "user").at(-1)?.content ?? "";
            return (
              <li key={c.line_user_id} className="rounded-xl border border-slate-800 p-4 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold">{c.display_name ?? "LINE user"}</p>
                  <span className="text-xs text-slate-400">{when(c.last_at)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {c.turns} messages · {c.collected?.province ?? "province ?"} · {c.following ? "following" : "blocked"} ·{" "}
                  {c.lead_id ? <span className="text-emerald-400">lead sent</span> : c.consent_at ? "consented" : "no lead yet"}
                </p>
                {last ? <p className="mt-2 line-clamp-2 text-slate-300">“{last}”</p> : null}
              </li>
            );
          })}
        </ul>
        {list.length === 0 ? <p className="text-sm text-slate-500">No LINE chats yet.</p> : null}
      </section>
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
