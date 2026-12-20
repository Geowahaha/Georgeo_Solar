import type { Metadata } from "next";
import { setInstallerStatusAction } from "@/actions/marketplace-admin";
import { resolveTaskAction, runShiftAction, toggleStaffAction } from "@/actions/staff";
import { StaffAvatar } from "@/components/staff/staff-avatar";
import { Link } from "@/i18n/navigation";
import { marketDb } from "@/lib/marketplace/server";
import { aiEnabled, aiProvider, staffModel } from "@/lib/staff/ai";
import { daysAgo } from "@/lib/staff/core";
import { latestBrief } from "@/lib/staff/jobs/manager";
import { STAFF, STAFF_IDS, type StaffId } from "@/lib/staff/roster";

export const metadata: Metadata = { title: "AI staff" };
export const dynamic = "force-dynamic";

type Task = {
  id: string;
  staff: string;
  kind: string;
  title: string;
  body: string | null;
  subject_id: string | null;
  payload: Record<string, unknown>;
  priority: number;
  created_at: string;
};
type Run = { id: string; staff: string; job: string; status: string; mode: string; summary: string; created_at: string };
type Chat = { id: string; messages: { role: string; content: string }[]; turns: number; updated_at: string };

const when = (iso: string) =>
  new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const baht = (n: number) => n.toLocaleString("th-TH");

const panel = "rounded-2xl border border-slate-800 bg-slate-900/60";
const btn = "rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800";
const btnPrimary = "rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300";

/** Where a task's "open" link goes. */
function taskLink(t: Task): { href: string; label: string } | null {
  switch (t.kind) {
    case "approve_installer":
      return t.subject_id ? { href: `/dashboard/installers/${t.subject_id}`, label: "ดูใบสมัครและเอกสาร" } : null;
    case "confirm_payment":
    case "overdue_account":
      return { href: "/dashboard/marketplace", label: "เปิดหน้าค่าธรรมเนียม" };
    case "review_comment":
      return t.payload.leadId ? { href: `/market/${String(t.payload.leadId)}`, label: "ดูโพสต์งาน" } : null;
    case "recheck_utility_PEA":
    case "recheck_utility_MEA":
      return t.subject_id ? { href: `/dashboard/installers/${t.subject_id}#utility`, label: "เปิดหน้าตรวจทะเบียนการไฟฟ้า" } : null;
    case "permit_filing":
    case "confirm_filing_payment":
      return { href: "/dashboard/filings", label: "เปิดงานเดินเรื่องขออนุญาต" };
    case "confirm_topup":
      return { href: "/dashboard/wallet", label: "เปิดหน้าตรวจสลิปเติมเงิน" };
    case "confirm_subscription":
      return { href: "/dashboard/subscriptions", label: "เปิดหน้าค่าสมาชิก JDSOLAR Pro" };
    case "business_inquiry":
      return { href: "/dashboard/business", label: "เปิดรายการลูกค้าธุรกิจ" };
    case "recruit_installer":
      return { href: "/dashboard/growth#recruit", label: "เปิดรายชื่อช่างที่ควรชวน" };
    case "review_prospects":
      return { href: "/dashboard/staff/prospects", label: "เปิดรายชื่อเป้าหมาย" };
    case "review_review":
      return { href: "/dashboard/installers", label: "เปิดหน้าผู้ติดตั้ง" };
    default:
      return { href: "/dashboard/marketplace", label: "เปิดหน้าจัดการลีด" };
  }
}

export default async function StaffControlCenter() {
  const db = marketDb();
  if (!db) {
    return (
      <div className="p-8 text-slate-300">
        <h1 className="text-xl font-semibold text-white">ทีมงาน AI</h1>
        <p className="mt-2 max-w-xl text-sm text-slate-400">
          ยังไม่ได้ตั้งค่า Supabase ทีมงาน AI ต้องใช้ฐานข้อมูลเพื่อดูลูกค้า ช่าง และค่าธรรมเนียม ตั้งค่าตาม DEPLOYMENT.md แล้วรัน migration 001 ถึง 006
        </p>
      </div>
    );
  }

  const [{ data: tasks }, { data: runs }, { data: settings }, { data: chats }, brief, { data: week }] = await Promise.all([
    db.from("staff_tasks").select("*").eq("status", "open").order("priority").order("created_at", { ascending: false }).limit(50),
    db.from("staff_runs").select("id, staff, job, status, mode, summary, created_at").neq("status", "skipped").order("created_at", { ascending: false }).limit(40),
    db.from("staff_settings").select("staff, enabled"),
    db.from("concierge_chats").select("id, messages, turns, updated_at").order("updated_at", { ascending: false }).limit(6),
    latestBrief(db),
    db.from("staff_runs").select("staff, status, created_at, input_tokens, output_tokens").gte("created_at", daysAgo(7)).limit(5000),
  ]);
  const off = new Set((settings ?? []).filter((r) => !r.enabled).map((r) => r.staff as string));
  const stats = new Map<string, { done: number; last: string | null }>();
  let tokens = 0;
  for (const r of week ?? []) {
    const cur = stats.get(r.staff as string) ?? { done: 0, last: null };
    if (r.status === "ok") cur.done++;
    if (!cur.last || (r.created_at as string) > cur.last) cur.last = r.created_at as string;
    stats.set(r.staff as string, cur);
    tokens += Number(r.input_tokens) + Number(r.output_tokens);
  }
  const ai = aiEnabled();
  const m = brief?.metrics;
  const setup = [
    { ok: ai, label: aiProvider() === "openai" ? "OPENAI_API_KEY" : aiProvider() === "anthropic" ? "ANTHROPIC_API_KEY" : "ANTHROPIC_API_KEY หรือ OPENAI_API_KEY", note: ai ? `โหมด AI เปิดอยู่ (${aiProvider() === "openai" ? "OpenAI" : "Claude"} ${staffModel()})` : "ยังไม่ตั้ง ทีมงานทำงานด้วยกฎอัตโนมัติ ยังไม่ใช้ AI คิด" },
    { ok: Boolean(process.env.CRON_SECRET), label: "CRON_SECRET", note: process.env.CRON_SECRET ? "ตั้งเวลาทำงานอัตโนมัติได้" : "ยังไม่ตั้ง งานตามรอบจะทำเมื่อกด “ทำงานตอนนี้” เท่านั้น" },
    { ok: process.env.STAFF_READ_DOCUMENTS === "1", label: "STAFF_READ_DOCUMENTS", note: process.env.STAFF_READ_DOCUMENTS === "1" ? "คุณตรวจอ่านหนังสือรับรองและใบ กว. ได้" : "ปิดอยู่ คุณตรวจจะตรวจเฉพาะข้อมูลที่กรอก ไม่อ่านรูปเอกสาร" },
    { ok: Boolean(process.env.RESEND_API_KEY && process.env.STAFF_EMAIL_FROM), label: "RESEND_API_KEY", note: process.env.RESEND_API_KEY ? "ส่งอีเมลแจ้งเตือนช่างได้" : "ยังไม่ตั้ง การแจ้งเตือนแสดงในระบบอย่างเดียว" },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-white">ทีมงาน AI</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${ai ? "bg-emerald-400/15 text-emerald-300" : "bg-amber-400/15 text-amber-300"}`}
            >
              {ai ? "โหมด AI" : "โหมดกฎอัตโนมัติ"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">พนักงาน 7 คนดูแลลูกค้า ช่าง และเงินให้คุณ งานที่ต้องให้คนตัดสินใจจะมาอยู่ในกล่องงานด้านล่าง</p>
        </div>
        <form action={runShiftAction}>
          <button className={btnPrimary}>ให้ทุกคนทำงานตอนนี้</button>
        </form>
      </header>

      <section className={`${panel} overflow-hidden`}>
        <div className="flex items-start gap-4 p-5 sm:p-6">
          <StaffAvatar id="manager" size={44} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              สรุปประจำวันจาก{STAFF.manager.name.th}
              {brief ? ` · ${when(brief.at)}` : ""}
            </p>
            {brief ? (
              <>
                <h2 className="mt-1 text-lg font-semibold text-white">{brief.headline}</h2>
                <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">{brief.body}</p>
                <ol className="mt-4 space-y-1.5">
                  {brief.priorities.map((p, i) => (
                    <li key={i} className="flex gap-3 text-sm text-slate-200">
                      <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[11px] font-bold text-black">{i + 1}</span>
                      {p}
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-400">ยังไม่มีสรุป กด “ให้ทุกคนทำงานตอนนี้” เพื่อสร้างสรุปแรก</p>
            )}
          </div>
        </div>
        {m && (
          <dl className="grid grid-cols-2 border-t border-slate-800 sm:grid-cols-4 lg:grid-cols-6">
            {[
              ["ลูกค้าใหม่ 24 ชม.", m.newLeads24h],
              ["ลูกค้าใหม่ 7 วัน", m.newLeads7d],
              ["ยังไม่มีช่างรับ", m.openLeadsNoTaker],
              ["ปิดงาน 7 วัน", m.won7d + m.installed7d],
              ["เก็บเงินได้ 7 วัน", `${baht(m.feesPaid7d)} ฿`],
              ["ยอดค้างรับ", `${baht(m.feesDue)} ฿`],
            ].map(([label, value]) => (
              <div key={label} className="border-r border-b border-slate-800 px-5 py-4 last:border-r-0">
                <dt className="text-[11px] text-slate-400">{label}</dt>
                <dd className="mt-1 text-xl font-semibold text-white tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
          กล่องงานที่รอคุณตัดสินใจ
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{(tasks ?? []).length}</span>
        </h2>
        {(tasks ?? []).length === 0 ? (
          <p className={`${panel} p-5 text-sm text-slate-400`}>ไม่มีงานค้าง ทีมงานจัดการเองได้ทั้งหมด</p>
        ) : (
          <ul className="space-y-2">
            {((tasks ?? []) as Task[]).map((t) => {
              const link = taskLink(t);
              return (
                <li key={t.id} className={`${panel} flex flex-wrap items-start gap-4 p-4`}>
                  <StaffAvatar id={t.staff} size={32} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-white">
                      {t.priority === 1 && <span className="mr-2 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">ด่วน</span>}
                      {t.title}
                    </p>
                    {t.body && <p className="mt-1 text-sm break-words text-slate-400">{t.body}</p>}
                    <p className="mt-1 text-[11px] text-slate-500">
                      {STAFF[t.staff as StaffId]?.name.th ?? t.staff} · {when(t.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {link && (
                      <Link href={link.href} className={btn}>
                        {link.label}
                      </Link>
                    )}
                    {t.kind === "approve_installer" && t.subject_id && (
                      <>
                        <form action={setInstallerStatusAction}>
                          <input type="hidden" name="installerId" value={t.subject_id} />
                          <input type="hidden" name="status" value="verified" />
                          <button className={btnPrimary}>อนุมัติ</button>
                        </form>
                        <form action={setInstallerStatusAction}>
                          <input type="hidden" name="installerId" value={t.subject_id} />
                          <input type="hidden" name="status" value="rejected" />
                          <input type="hidden" name="note" value={t.body ?? ""} />
                          <button className={btn}>ไม่อนุมัติ</button>
                        </form>
                      </>
                    )}
                    {t.kind !== "approve_installer" && (
                      <form action={resolveTaskAction}>
                        <input type="hidden" name="taskId" value={t.id} />
                        <button className={btn}>จัดการแล้ว</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-white">พนักงาน</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STAFF_IDS.map((id) => {
            const s = STAFF[id];
            const st = stats.get(id);
            const enabled = !off.has(id);
            return (
              <li key={id} className={`${panel} flex flex-col p-5`}>
                <div className="flex items-center gap-3">
                  <StaffAvatar id={id} />
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{s.name.th}</p>
                    <p className="text-xs text-slate-400">{s.role.th}</p>
                  </div>
                  <span className={`ml-auto inline-flex items-center gap-1.5 text-[11px] ${enabled ? "text-emerald-300" : "text-slate-500"}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${enabled ? "bg-emerald-400" : "bg-slate-600"}`} />
                    {enabled ? "ทำงานอยู่" : "พักงาน"}
                  </span>
                </div>
                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-300">{s.does.th}</p>
                <p className="mt-3 text-[11px] text-slate-500">
                  {id === "concierge"
                    ? `คุยกับลูกค้า ${m?.chats24h ?? 0} ครั้งใน 24 ชม.`
                    : `ทำงานสำเร็จ ${st?.done ?? 0} ครั้งใน 7 วัน${st?.last ? ` · ล่าสุด ${when(st.last)}` : ""}`}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {id === "scout" && (
                    <Link href="/dashboard/staff/prospects" className={btnPrimary}>
                      ดูรายชื่อเป้าหมาย
                    </Link>
                  )}
                  {id !== "concierge" && (
                    <form action={runShiftAction}>
                      <input type="hidden" name="staff" value={id} />
                      <button className={btn} disabled={!enabled}>
                        ทำงานตอนนี้
                      </button>
                    </form>
                  )}
                  <form action={toggleStaffAction}>
                    <input type="hidden" name="staff" value={id} />
                    <input type="hidden" name="enabled" value={String(!enabled)} />
                    <button className={btn}>{enabled ? "พักงาน" : "เปิดให้ทำงาน"}</button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="lg:col-span-3">
          <h2 className="mb-3 text-sm font-semibold text-white">สิ่งที่ทีมงานทำล่าสุด</h2>
          <ul className={`${panel} divide-y divide-slate-800`}>
            {(runs ?? []).length === 0 && <li className="p-5 text-sm text-slate-400">ยังไม่มีบันทึกการทำงาน</li>}
            {((runs ?? []) as Run[]).map((r) => (
              <li key={r.id} className="flex items-start gap-3 px-4 py-3">
                <StaffAvatar id={r.staff} size={26} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm break-words ${r.status === "error" ? "text-rose-300" : "text-slate-200"}`}>{r.summary}</p>
                  <p className="text-[11px] text-slate-500">
                    {STAFF[r.staff as StaffId]?.name.th ?? r.staff} · {when(r.created_at)} · {r.mode === "ai" ? "AI" : "กฎอัตโนมัติ"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6 lg:col-span-2">
          <section>
            <h2 className="mb-3 text-sm font-semibold text-white">ลูกค้าถามอะไร{STAFF.concierge.name.th}</h2>
            <ul className={`${panel} divide-y divide-slate-800`}>
              {(chats ?? []).length === 0 && <li className="p-5 text-sm text-slate-400">ยังไม่มีบทสนทนา</li>}
              {((chats ?? []) as Chat[]).map((c) => {
                const first = c.messages.find((x) => x.role === "user")?.content ?? "";
                const last = [...c.messages].reverse().find((x) => x.role === "assistant")?.content ?? "";
                return (
                  <li key={c.id} className="px-4 py-3">
                    <p className="text-sm break-words text-slate-200">“{first.slice(0, 140)}”</p>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-400">{last.slice(0, 200)}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {c.turns} คำถาม · {when(c.updated_at)}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-sm font-semibold text-white">การตั้งค่า</h2>
            <ul className={`${panel} divide-y divide-slate-800`}>
              {setup.map((x) => (
                <li key={x.label} className="flex items-start gap-3 px-4 py-3">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${x.ok ? "bg-emerald-400" : "bg-slate-600"}`} />
                  <div>
                    <p className="font-mono text-xs text-slate-200">{x.label}</p>
                    <p className="text-xs text-slate-400">{x.note}</p>
                  </div>
                </li>
              ))}
              <li className="px-4 py-3 text-xs text-slate-400">ใช้ AI ไป {tokens.toLocaleString("th-TH")} โทเคนใน 7 วัน</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
