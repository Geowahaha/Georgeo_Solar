import type { Metadata } from "next";
import { updateBusinessInquiryAction } from "@/actions/business-inquiry";
import { BUSINESS_STATUSES, SEGMENT_LABEL, type BusinessSegment, type BusinessStatus } from "@/lib/marketplace/business";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Business inquiries" };
export const dynamic = "force-dynamic";

type Row = {
  id: string; inquiry_no: number; company: string; contact_name: string; phone: string; email: string | null; province: string;
  segment: string; monthly_bill_thb: number; roof_sqm: number | null; message: string | null; est_kw: number | null; ref: string | null;
  status: BusinessStatus; note: string | null; created_at: string;
};

const STATUS_TH: Record<BusinessStatus, string> = { new: "ใหม่", contacted: "ติดต่อแล้ว", proposal: "ส่งข้อเสนอแล้ว", won: "ปิดการขาย", lost: "ไม่ไปต่อ" };
const n = (v: number) => Number(v).toLocaleString("en-US");
const when = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export default async function BusinessInquiriesDashboard() {
  // Admin-only route (middleware); RLS also restricts rows to admins.
  const supabase = await createClient();
  const { data, error } = await supabase.from("business_inquiries").select("*").order("created_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as Row[];
  const open = rows.filter((r) => r.status === "new").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">ลูกค้าธุรกิจ</h1>
        <p className="text-sm text-slate-400">คำขอประเมินจากหน้า /business (ล่าสุด 200 รายการ) รอติดต่อ {open} ราย ขนาดระบบเป็นค่าประมาณจากค่าไฟ ใช้จัดลำดับเท่านั้น</p>
      </div>
      {error ? <p className="text-sm text-red-400">โหลดข้อมูลไม่สำเร็จ: {error.message}</p> : null}
      {rows.length === 0 && !error ? <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">ยังไม่มีคำขอจากลูกค้าธุรกิจ</p> : null}
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.id} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-mono text-slate-400">B-{String(r.inquiry_no).padStart(4, "0")}</span>
              <span className="rounded-full bg-cyan-400/15 px-2 py-0.5 font-medium text-cyan-200">{SEGMENT_LABEL[r.segment as BusinessSegment]?.th ?? r.segment}</span>
              <span className="text-slate-300">{r.province}</span>
              <span className="text-slate-500">{when(r.created_at)}</span>
              {r.ref ? <span className="rounded-full border border-slate-700 px-2 py-0.5 text-slate-300">via {r.ref}</span> : null}
              <span className={`ml-auto rounded-full px-2 py-0.5 font-medium ${r.status === "new" ? "bg-amber-400 text-black" : "border border-slate-700 text-slate-300"}`}>{STATUS_TH[r.status]}</span>
            </div>
            <h2 className="mt-2 text-base font-semibold text-white">{r.company}</h2>
            <p className="mt-1 text-sm text-slate-300">
              {r.contact_name} · <a href={`tel:${r.phone}`} className="underline">{r.phone}</a>
              {r.email ? <> · <a href={`mailto:${r.email}`} className="underline">{r.email}</a></> : null}
            </p>
            <p className="mt-2 text-sm text-slate-200">
              ค่าไฟ {n(r.monthly_bill_thb)} บาทต่อเดือน{r.roof_sqm ? ` · หลังคา ${n(r.roof_sqm)} ตร.ม.` : ""}{r.est_kw ? ` · ประมาณ ${n(r.est_kw)} kW` : ""}
            </p>
            {r.message ? <p className="mt-2 whitespace-pre-wrap text-sm text-slate-400">{r.message}</p> : null}
            <form action={updateBusinessInquiryAction} className="mt-4 flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={r.id} />
              <select name="status" defaultValue={r.status} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200">
                {BUSINESS_STATUSES.map((s) => (
                  <option key={s} value={s}>{STATUS_TH[s]}</option>
                ))}
              </select>
              <input name="note" defaultValue={r.note ?? ""} maxLength={1000} placeholder="บันทึกภายใน" className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200" />
              <button type="submit" className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-300">บันทึก</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
