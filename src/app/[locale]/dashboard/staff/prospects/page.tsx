import type { Metadata } from "next";
import { runShiftAction, setProspectStatusAction } from "@/actions/staff";
import { CopyText } from "@/components/staff/copy-text";
import { StaffAvatar } from "@/components/staff/staff-avatar";
import { Link } from "@/i18n/navigation";
import { marketDb } from "@/lib/marketplace/server";
import { aiEnabled } from "@/lib/staff/ai";
import { MAX_POST_AGE_DAYS, MIN_FIT_SCORE, PLAY_TH, PROSPECT_KINDS, type ProspectKind, scoutAreas } from "@/lib/staff/jobs/scout";
import { STAFF } from "@/lib/staff/roster";

export const metadata: Metadata = { title: "Prospects" };
export const dynamic = "force-dynamic";

type Prospect = {
  id: string;
  kind: ProspectKind;
  source_url: string;
  source_site: string | null;
  title: string;
  summary: string;
  province: string | null;
  business_name: string | null;
  business_phone: string | null;
  business_email: string | null;
  business_website: string | null;
  fit_score: number;
  reason: string | null;
  draft_message: string | null;
  status: "new" | "published" | "contacted" | "dismissed";
  found_at: string;
  segment?: string | null;
  posted_on?: string | null;
  est_kw?: number | null;
  evidence?: string | null;
};

const KIND: Record<ProspectKind, { label: string; hint: string; path: string }> = {
  consumer_post: { label: "คนสนใจติดโซลาร์", hint: "โพสต์สาธารณะ เปิดลิงก์แล้วตอบในโพสต์นั้นเพื่อชวนมาขอใบเสนอราคา", path: "/subsidy" },
  business: { label: "ธุรกิจ", hint: "ธุรกิจและองค์กรที่น่าจะติดโซลาร์ ติดต่อผ่านช่องทางที่ธุรกิจประกาศไว้", path: "/business" },
  installer: { label: "ร้านช่าง", hint: "ร้านติดตั้งที่ควรชวนมาสมัครเป็นผู้ติดตั้งบนแพลตฟอร์ม", path: "/partner/join" },
};
const STATUS = { new: "รอตรวจ", published: "ขึ้นเว็บแล้ว", contacted: "ติดต่อแล้ว", dismissed: "ข้าม" } as const;
const ACTION = { published: "เผยแพร่ขึ้นเว็บ", contacted: "ติดต่อแล้ว", dismissed: "ข้าม", new: "ย้ายกลับไปรอตรวจ" } as const;

const panel = "rounded-2xl border border-slate-800 bg-slate-900/60";
const btn = "rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800";
const btnPrimary = "rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300";
const when = (iso: string) => new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" });

/** Only http(s) links are ever rendered as links: the URL came from the web. */
function safeUrl(raw: string | null): string | null {
  try {
    const u = new URL(raw ?? "");
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://georgeo-solar.mrgeo888.workers.dev").replace(/\/$/, "");
}

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string }> }) {
  const sp = await searchParams;
  const db = marketDb();
  if (!db) {
    return (
      <div className="p-8 text-slate-300">
        <h1 className="text-xl font-semibold text-white">รายชื่อเป้าหมาย</h1>
        <p className="mt-2 max-w-xl text-sm text-slate-400">ยังไม่ได้ตั้งค่า Supabase ตั้งค่าตาม DEPLOYMENT.md แล้วรัน migration 001 ถึง 006</p>
      </div>
    );
  }
  const kind = (PROSPECT_KINDS as readonly string[]).includes(sp.kind ?? "") ? (sp.kind as ProspectKind) : null;
  const status = sp.status === "published" || sp.status === "contacted" || sp.status === "dismissed" ? sp.status : "new";

  let q = db.from("prospects").select("*").eq("status", status).order("fit_score", { ascending: false }).order("found_at", { ascending: false }).limit(100);
  if (kind) q = q.eq("kind", kind);
  const [{ data, error }, { data: counts }] = await Promise.all([q, db.from("prospects").select("kind, status").limit(5000)]);
  const list = (data ?? []) as Prospect[];
  const n = (k: ProspectKind | null, s: string) => (counts ?? []).filter((r) => (!k || r.kind === k) && r.status === s).length;
  const ai = aiEnabled();
  const href = (k: ProspectKind | null, s: string) => `/dashboard/staff/prospects?${new URLSearchParams({ ...(k ? { kind: k } : {}), ...(s !== "new" ? { status: s } : {}) })}`;
  const tab = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-xs font-medium ${active ? "bg-white text-black" : "border border-slate-700 text-slate-300 hover:bg-slate-800"}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-start gap-3">
          <StaffAvatar id="scout" size={44} />
          <div>
            <p className="text-xs text-slate-400">
              <Link href="/dashboard/staff" className="hover:text-white">
                ทีมงาน AI
              </Link>{" "}
              / {STAFF.scout.name.th}
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-white">รายชื่อเป้าหมายจากอินเทอร์เน็ต</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">
              {STAFF.scout.name.th}ค้นหน้าเว็บสาธารณะแล้วคัดมาให้คุณตรวจ ระบบไม่ติดต่อใครแทนคุณ คุณเปิดแหล่งที่มาแล้วตัดสินใจเอง
            </p>
          </div>
        </div>
        <form action={runShiftAction}>
          <input type="hidden" name="staff" value="scout" />
          <button className={btnPrimary} disabled={!ai}>
            ออกหาตอนนี้
          </button>
        </form>
      </header>

      {!ai && (
        <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 text-sm text-amber-200">
          ยังออกหาไม่ได้ เพราะการค้นเว็บต้องใช้ AI ให้ตั้ง ANTHROPIC_API_KEY หรือ OPENAI_API_KEY ใน Cloudflare ก่อน
        </p>
      )}
      {error && (
        <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200">
          อ่านรายชื่อไม่ได้ ตรวจว่ารัน migration 006_prospects.sql แล้ว
        </p>
      )}

      <div className={`${panel} p-4 text-xs leading-relaxed text-slate-400`}>
        <p className="font-medium text-slate-200">กติกาความเป็นส่วนตัว (PDPA)</p>
        <p className="mt-1">
          โพสต์ของบุคคลทั่วไป ระบบเก็บเฉพาะลิงก์และหัวข้อ ไม่เก็บชื่อ เบอร์โทร หรืออีเมลของเจ้าของโพสต์ ส่วนธุรกิจ เก็บเฉพาะช่องทางที่ธุรกิจประกาศเอง
          และตัดเบอร์มือถือกับอีเมลส่วนตัวออก พื้นที่ที่ค้น: {scoutAreas().join(", ")}
        </p>
        <p className="mt-3 font-medium text-slate-200">เกณฑ์คัดคุณภาพ</p>
        <p className="mt-1">
          ระบบตัดทิ้งเองก่อนถึงคุณ: รายการที่ได้คะแนนต่ำกว่า {MIN_FIT_SCORE} โพสต์ที่เก่ากว่า {MAX_POST_AGE_DAYS} วันหรือไม่มีวันที่ และธุรกิจที่ไม่มีช่องทางติดต่อสาธารณะ
          กลุ่มที่ค้น: {Object.values(PLAY_TH).join(", ")}
        </p>
      </div>

      <nav className="flex flex-wrap items-center gap-2">
        <Link href={href(null, status)} className={tab(!kind)}>
          ทั้งหมด {n(null, status)}
        </Link>
        {PROSPECT_KINDS.map((k) => (
          <Link key={k} href={href(k, status)} className={tab(kind === k)}>
            {KIND[k].label} {n(k, status)}
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-slate-700" />
        {(["new", "published", "contacted", "dismissed"] as const).map((s) => (
          <Link key={s} href={href(kind, s)} className={tab(status === s)}>
            {STATUS[s]} {n(kind, s)}
          </Link>
        ))}
      </nav>

      {list.length === 0 ? (
        <p className={`${panel} p-8 text-center text-sm text-slate-400`}>
          {status === "new" ? "ยังไม่มีรายการรอตรวจ กด “ออกหาตอนนี้” หรือรอรอบอัตโนมัติ แต่ละรอบค้นหนึ่งกลุ่มเป้าหมายในหนึ่งจังหวัด และส่งมาเฉพาะรายการที่ผ่านเกณฑ์" : "ไม่มีรายการ"}
        </p>
      ) : (
        <ul className="space-y-3">
          {list.map((p) => {
            const src = safeUrl(p.source_url);
            const web = safeUrl(p.business_website);
            const invite = `${p.draft_message ?? ""}\n${siteUrl()}${KIND[p.kind].path}?ref=scout`.trim();
            return (
              <li key={p.id} className={`${panel} p-5`}>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full bg-cyan-400/15 px-2 py-0.5 font-medium text-cyan-200">
                    {(p.segment && PLAY_TH[p.segment]) || KIND[p.kind].label}
                  </span>
                  {p.est_kw ? <span className="rounded-full bg-amber-400/15 px-2 py-0.5 font-medium text-amber-200">ประมาณ {p.est_kw.toLocaleString("en-US")} kW</span> : null}
                  {p.posted_on && <span className="text-slate-300">ลงวันที่ {when(`${p.posted_on}T12:00:00Z`)}</span>}
                  {p.province && <span className="text-slate-400">{p.province}</span>}
                  <span className="text-slate-500">พบเมื่อ {when(p.found_at)}</span>
                  <span className="ml-auto rounded-full border border-slate-700 px-2 py-0.5 text-slate-300">ความน่าสนใจ {p.fit_score}/100</span>
                </div>
                <h2 className="mt-2 font-semibold text-white">{p.business_name ? `${p.business_name} · ${p.title}` : p.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">{p.summary}</p>
                {p.evidence && <p className="mt-1 text-xs text-slate-300">หลักฐานจากหน้าเว็บ: {p.evidence}</p>}
                {p.reason && <p className="mt-1 text-xs text-slate-400">เหตุผล: {p.reason}</p>}
                {(p.business_phone || p.business_email || web) && (
                  <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                    {p.business_phone && <span>โทร {p.business_phone}</span>}
                    {p.business_email && <span>{p.business_email}</span>}
                    {web && (
                      <a href={web} target="_blank" rel="noopener noreferrer nofollow" className="underline hover:text-white">
                        {new URL(web).hostname}
                      </a>
                    )}
                  </p>
                )}
                {p.draft_message && (
                  <div className="mt-3 rounded-xl border border-slate-800 bg-black/30 p-3">
                    <p className="text-[11px] font-medium text-slate-400">ข้อความเชิญที่ร่างไว้ (แก้ได้ก่อนส่งเอง)</p>
                    <p className="mt-1 text-sm leading-relaxed whitespace-pre-line text-slate-200">{invite}</p>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {src && (
                    <a href={src} target="_blank" rel="noopener noreferrer nofollow" className={btnPrimary}>
                      เปิดแหล่งที่มา ({p.source_site})
                    </a>
                  )}
                  {p.draft_message && <CopyText text={invite} />}
                  {(["published", "contacted", "dismissed", "new"] as const)
                    .filter((s) => s !== p.status)
                    .map((s) => (
                      <form key={s} action={setProspectStatusAction}>
                        <input type="hidden" name="prospectId" value={p.id} />
                        <input type="hidden" name="status" value={s} />
                        <button className={s === "published" ? `${btn} border-cyan-400/50 text-cyan-200` : btn}>{ACTION[s]}</button>
                      </form>
                    ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-500">
                  {KIND[p.kind].hint} {p.kind === "installer" ? "เผยแพร่แล้วจะขึ้นที่หน้าช่าง แบบไม่มีป้ายยืนยัน" : "เผยแพร่แล้วจะขึ้นที่หน้าตลาดงาน แท็บสัญญาณจากทั่วเน็ต ลิงก์ต้นทางเปิดได้เฉพาะช่างที่ยืนยันแล้ว"}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
