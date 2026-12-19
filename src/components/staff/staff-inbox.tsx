import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocale, getTranslations } from "next-intl/server";
import { markNotificationsReadAction } from "@/actions/staff";
import { Link } from "@/i18n/navigation";
import { dateTime } from "@/lib/marketplace/format";
import { staffName } from "@/lib/staff/roster";
import { StaffAvatar } from "./staff-avatar";

type Note = { id: string; staff: string; title: string; body: string; link: string | null; read_at: string | null; created_at: string };

/** Messages the AI staff sent to an installer (partner portal home). */
export async function StaffInbox({ db, installerId }: { db: SupabaseClient; installerId: string }) {
  const t = await getTranslations("Market.staff.inbox");
  const locale = await getLocale();
  const { data } = await db
    .from("notifications")
    .select("id, staff, title, body, link, read_at, created_at")
    .eq("audience", "installer")
    .eq("installer_id", installerId)
    .order("created_at", { ascending: false })
    .limit(8);
  const notes = (data ?? []) as Note[];
  const unread = notes.filter((n) => !n.read_at).length;

  return (
    <section className="mb-8 rounded-2xl border border-white/10 bg-neutral-900/70">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          {t("title")}
          {unread > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-black">{unread}</span>}
        </h2>
        {unread > 0 && (
          <form action={markNotificationsReadAction}>
            <button className="text-xs text-neutral-400 hover:text-white">{t("markRead")}</button>
          </form>
        )}
      </header>
      {notes.length === 0 ? (
        <p className="px-5 py-4 text-sm text-neutral-400">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {notes.map((n) => (
            <li key={n.id} className={`flex items-start gap-3 px-5 py-3.5 ${n.read_at ? "" : "bg-amber-400/[0.04]"}`}>
              <StaffAvatar id={n.staff} size={30} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white">
                  {!n.read_at && <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" aria-label={t("unread")} />}
                  {n.title}
                </p>
                <p className="mt-0.5 text-sm break-words text-neutral-400">{n.body}</p>
                <p className="mt-1 text-[11px] text-neutral-500">
                  {staffName(n.staff, locale)} · {dateTime(n.created_at, locale)}
                </p>
              </div>
              {n.link && (
                <Link href={n.link} className="shrink-0 rounded-lg border border-white/15 px-3 py-1.5 text-xs text-neutral-200 hover:bg-white/5">
                  {t("open")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Updates the AI staff wrote for the customer who owns a job (their private job page). */
export async function CustomerUpdates({ db, leadId }: { db: SupabaseClient; leadId: string }) {
  const t = await getTranslations("Market.staff.updates");
  const tOpen = await getTranslations("Market.staff.inbox");
  const locale = await getLocale();
  const { data } = await db
    .from("notifications")
    .select("id, staff, title, body, link, read_at, created_at")
    .eq("audience", "customer")
    .eq("lead_id", leadId)
    .order("created_at", { ascending: false })
    .limit(6);
  const notes = (data ?? []) as Note[];
  if (notes.length === 0) return null;
  return (
    <section className="rounded-2xl border border-white/10 bg-neutral-900/70 p-5">
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      <ol className="mt-4 space-y-4">
        {notes.map((n) => (
          <li key={n.id} className="flex items-start gap-3">
            <StaffAvatar id={n.staff} size={30} />
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">{n.title}</p>
              <p className="mt-0.5 text-sm text-neutral-400">{n.body}</p>
              {n.link && (
                <Link href={n.link} className="mt-1 inline-block text-sm font-medium text-amber-300 underline underline-offset-2">
                  {n.link.startsWith("/review/") ? "★ " : ""}
                  {tOpen("open")} →
                </Link>
              )}
              <p className="mt-1 text-[11px] text-neutral-500">
                {t("from", { name: staffName(n.staff, locale) })} · {dateTime(n.created_at, locale)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
