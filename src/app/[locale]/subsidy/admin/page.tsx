import type { Metadata } from "next";
import { timingSafeEqual } from "node:crypto";
import { setRequestLocale } from "next-intl/server";
import { getInverter } from "@/lib/subsidy/catalog";
import { adminKey, listQuotesR2 } from "@/lib/subsidy/r2-store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "JDSOLAR quotes", robots: { index: false, follow: false } };

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const thb = (n: unknown) => new Intl.NumberFormat("th-TH").format(Number(n ?? 0));

/**
 * Team view of quotes kept on Cloudflare R2 (used until Supabase is connected).
 * Open with /subsidy/admin?key=<QUOTES_ADMIN_KEY>.
 */
export default async function QuotesAdminPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const given = typeof sp.key === "string" ? sp.key : "";
  const key = await adminKey();

  if (!key) {
    return (
      <main className="mx-auto max-w-xl p-8 text-sm">
        <h1 className="text-xl font-bold">ยังไม่ได้ตั้งรหัสเข้าดูใบเสนอราคา</h1>
        <p className="mt-2">
          ใน Cloudflare ให้เพิ่ม Secret ชื่อ <code>QUOTES_ADMIN_KEY</code> (อย่างน้อย 8 ตัวอักษร) แล้วเปิด
          <code> /subsidy/admin?key=รหัสนั้น</code>
        </p>
      </main>
    );
  }
  if (!given || !same(given, key)) {
    return <main className="p-8 text-sm">ไม่มีสิทธิ์เข้าถึง</main>;
  }

  const quotes = await listQuotesR2();
  const fileHref = (path: string) => `/api/subsidy-file?key=${encodeURIComponent(given)}&path=${encodeURIComponent(path)}`;

  return (
    <main className="min-h-screen bg-neutral-50 p-4 text-neutral-900 sm:p-8">
      <h1 className="text-2xl font-bold">ใบเสนอราคา JDSOLAR ({quotes.length})</h1>
      <p className="text-sm text-neutral-500">ล่าสุดอยู่บนสุด</p>
      <div className="mt-6 overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-neutral-100 text-left">
            <tr>
              <th className="p-3">เลขที่ / วันที่</th>
              <th className="p-3">ลูกค้า</th>
              <th className="p-3">ที่ติดตั้ง</th>
              <th className="p-3">ระบบ</th>
              <th className="p-3 text-right">ราคารวม</th>
              <th className="p-3 text-right">ลูกค้าจ่าย</th>
              <th className="p-3">สิทธิ์รัฐ</th>
              <th className="p-3">รูป</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {quotes.map((q) => {
              const b = q.breakdown as Record<string, unknown>;
              const inv = getInverter(String(b.inverterId ?? ""));
              return (
                <tr key={q.id} className="align-top">
                  <td className="p-3">
                    <a className="font-semibold text-amber-700 underline" href={`/subsidy/quote/${q.id}`} target="_blank" rel="noreferrer">
                      {q.quoteNo}
                    </a>
                    <div className="text-xs text-neutral-500">
                      {new Date(q.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" })}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{q.fullName}</div>
                    <a className="text-xs text-blue-700" href={`tel:${q.phone}`}>{q.phone}</a>
                    {typeof b.lineId === "string" && b.lineId ? (
                      <div className="text-xs font-medium text-green-700">LINE {b.lineId}</div>
                    ) : null}
                    {q.contactEmail ? <div className="text-xs text-neutral-500">{q.contactEmail}</div> : null}
                  </td>
                  <td className="max-w-xs p-3">
                    <div className="line-clamp-3">{q.address}</div>
                    <div className="text-xs text-neutral-500">{q.utility}</div>
                    {q.mapLink ? (
                      <a className="text-xs text-blue-700 underline" href={q.mapLink} target="_blank" rel="noreferrer">แผนที่</a>
                    ) : null}
                  </td>
                  <td className="p-3">
                    {String(b.sizeKw)} kW · {inv ? `${inv.brand} ${inv.kind}` : String(b.inverterId)}
                    {b.batteryId ? " + แบต" : ""}
                    <div className="text-xs text-neutral-500">{String(b.dcKwp)} kWp</div>
                  </td>
                  <td className="p-3 text-right">{thb(b.totalInclVat)}</td>
                  <td className="p-3 text-right font-semibold">{thb(b.customerPays)}</td>
                  <td className="p-3 text-xs">
                    {b.rightStatus === "not_yet" ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        ยังไม่ลงทะเบียน{b.registrationHelp ? " · ขอให้ช่วย" : ""}
                      </span>
                    ) : b.rightStatus === "none" ? (
                      "ไม่ใช้สิทธิ์"
                    ) : (
                      "ได้สิทธิ์แล้ว"
                    )}
                  </td>
                  <td className="p-3 text-xs">
                    {q.files.map((f) => (
                      <a key={f.key} className="mr-2 text-blue-700 underline" href={fileHref(f.key)} target="_blank" rel="noreferrer">
                        {f.kind === "house" ? "บ้าน" : f.kind === "bill" ? "บิล" : "สิทธิ์"}
                      </a>
                    ))}
                  </td>
                </tr>
              );
            })}
            {quotes.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-neutral-500">ยังไม่มีใบเสนอราคา</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </main>
  );
}
