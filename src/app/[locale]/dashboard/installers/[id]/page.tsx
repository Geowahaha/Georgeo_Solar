import type { VerifyReview } from "@/lib/staff/jobs/verify";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { setInstallerFeeAction, setInstallerStatusAction, setReviewStatusAction, setUtilityVerifiedAction } from "@/actions/marketplace-admin";
import { leadFeeFor } from "@/lib/marketplace/config";
import { DOCS_BUCKET, marketDb, outstandingBalance } from "@/lib/marketplace/server";
import type { InstallerRow, ReviewRow } from "@/lib/marketplace/types";

export const metadata: Metadata = { title: "Installer review" };
export const dynamic = "force-dynamic";

const input = "rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm";
const btn = "rounded-md px-3 py-2 text-sm font-medium";

export default async function AdminInstallerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = marketDb();
  if (!db) notFound();
  const { data } = await db.from("installers").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const i = data as InstallerRow;
  const review = (data as { ai_review?: VerifyReview | null }).ai_review ?? null;

  const [{ data: docs }, { data: reviews }, { data: offers }, balance] = await Promise.all([
    db.from("installer_documents").select("id, kind, storage_path, created_at").eq("installer_id", id),
    db.from("installer_reviews").select("*").eq("installer_id", id).order("created_at", { ascending: false }),
    db.from("lead_offers").select("status").eq("installer_id", id),
    outstandingBalance(db, id),
  ]);
  const signed = await Promise.all(
    (docs ?? []).map(async (d) => {
      const { data: s } = await db.storage.from(DOCS_BUCKET).createSignedUrl(d.storage_path, 600);
      return { ...d, url: s?.signedUrl ?? null };
    }),
  );
  const count = (s: string) => (offers ?? []).filter((o) => o.status === s).length;

  const rows: [string, React.ReactNode][] = [
    ["Legal name", i.legal_name],
    ["Tax ID", i.tax_id],
    ["Contact", `${i.contact_name} · ${i.phone} · ${i.email}`],
    ["LINE / web", [i.line_id, i.website].filter(Boolean).join(" · ")],
    ["Based in", i.province],
    ["Serves", i.service_provinces.join(", ")],
    ["Engineer licence", i.engineer_license_no],
    ["PEA / MEA code", [i.pea_vendor_code, i.mea_vendor_code].filter(Boolean).join(" / ")],
    ["Experience", `${i.installed_jobs} jobs · ${i.installed_kw} kW · since ${i.founded_year ?? "?"} · warranty ${i.warranty_years ?? "?"}y`],
    ["Leads", `offered ${count("offered")} · accepted+ ${(offers ?? []).length - count("offered") - count("declined") - count("expired")} · declined ${count("declined")} · expired ${count("expired")} · won ${count("won") + count("installed")}`],
    ["Fees due", `${balance.toLocaleString()} THB`],
  ];

  return (
    <div className="space-y-6 p-6 md:p-8">
      <Link href="/dashboard/installers" className="text-sm text-slate-400">
        ← Installers
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{i.business_name}</h1>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-xs">{i.status}</span>
        <Link href={`/installers/${i.slug}`} className="text-sm text-emerald-400 underline">
          Storefront preview
        </Link>
      </div>
      {i.status_note ? <p className="text-sm text-amber-300">Note: {i.status_note}</p> : null}
      {review ? (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Pre-check by the verification staff</h2>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                review.recommendation === "approve"
                  ? "bg-emerald-400/15 text-emerald-300"
                  : review.recommendation === "reject"
                    ? "bg-rose-500/15 text-rose-300"
                    : "bg-amber-400/15 text-amber-300"
              }`}
            >
              {review.recommendation}
            </span>
            <span className="text-xs text-slate-500">
              {review.mode === "ai" ? "AI" : "rules"} · {review.documentsRead ? "documents read" : "documents not read"}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-300">{review.summary}</p>
          <ul className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2">
            {review.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2">
                <span className={c.ok ? "text-emerald-400" : "text-rose-400"}>{c.ok ? "✓" : "✗"}</span>
                <span className="text-slate-300">{c.note}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500">A recommendation only. Open the documents below and decide yourself.</p>
        </section>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <table className="w-full text-sm">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} className="border-b border-slate-800">
                  <td className="w-40 py-2 text-slate-400">{k}</td>
                  <td className="py-2">{v || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {i.about ? <p className="text-sm whitespace-pre-line text-slate-300">{i.about}</p> : null}

          <div>
            <h2 className="mb-2 font-semibold">Documents</h2>
            <ul className="space-y-1 text-sm">
              {signed.map((d) => (
                <li key={d.id}>
                  {d.url ? (
                    <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline">
                      {d.kind}
                    </a>
                  ) : (
                    d.kind
                  )}{" "}
                  <span className="text-slate-500">{new Date(d.created_at).toLocaleDateString("en-GB")}</span>
                </li>
              ))}
              {signed.length === 0 ? <li className="text-slate-500">No documents</li> : null}
            </ul>
            <p className="mt-2 text-xs text-slate-500">
              Check: company certificate name matches; engineer licence is valid (search the Council of Engineers registry); ID
              matches the signatory; PEA/MEA code if given.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-semibold">Reviews</h2>
            <ul className="space-y-2 text-sm">
              {((reviews ?? []) as ReviewRow[]).map((r) => (
                <li key={r.id} className="rounded-md border border-slate-800 p-3">
                  <div className="flex items-center justify-between">
                    <span>
                      {"★".repeat(r.rating)} {r.reviewer_name} <span className="text-slate-500">({r.status})</span>
                    </span>
                    <form action={setReviewStatusAction}>
                      <input type="hidden" name="reviewId" value={r.id} />
                      <input type="hidden" name="installerId" value={i.id} />
                      <input type="hidden" name="status" value={r.status === "published" ? "hidden" : "published"} />
                      <button className="text-xs text-slate-400 underline">{r.status === "published" ? "Hide" : "Publish"}</button>
                    </form>
                  </div>
                  {r.body ? <p className="mt-1 text-slate-300">{r.body}</p> : null}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="h-fit space-y-6 rounded-lg border border-slate-800 p-4">
          <form action={setInstallerStatusAction} className="space-y-3">
            <input type="hidden" name="installerId" value={i.id} />
            <h2 className="font-semibold">Decision</h2>
            <textarea name="note" placeholder="Note shown to the installer (reason if rejected)" defaultValue={i.status_note ?? ""} className={`${input} w-full`} rows={3} />
            <div className="flex flex-wrap gap-2">
              <button name="status" value="verified" className={`${btn} bg-emerald-500 text-slate-950`}>
                Verify
              </button>
              <button name="status" value="rejected" className={`${btn} bg-red-500/80`}>
                Reject
              </button>
              <button name="status" value="suspended" className={`${btn} bg-slate-700`}>
                Suspend
              </button>
              <button name="status" value="pending" className={`${btn} bg-slate-800`}>
                Back to pending
              </button>
            </div>
          </form>
          <form action={setUtilityVerifiedAction} className="space-y-2 border-t border-slate-800 pt-4">
            <input type="hidden" name="installerId" value={i.id} />
            <h2 className="font-semibold">PEA / MEA registration badge</h2>
            {i.pea_vendor_code || i.mea_vendor_code ? (
              <>
                <p className="text-sm text-slate-300">
                  {i.pea_vendor_code ? `PEA: ${i.pea_vendor_code}` : ""}
                  {i.pea_vendor_code && i.mea_vendor_code ? " · " : ""}
                  {i.mea_vendor_code ? `MEA: ${i.mea_vendor_code}` : ""}
                </p>
                <p className="text-xs text-slate-500">
                  {i.utility_verified_at
                    ? `Badge is on since ${new Date(i.utility_verified_at).toLocaleDateString("en-GB")}. It comes off by itself if the installer changes a code.`
                    : "The installer typed this code. Check it against the utility's own list of registered installers before turning the badge on."}
                </p>
                <input name="note" placeholder="Where you checked (optional)" defaultValue={i.utility_note ?? ""} className={`${input} w-full`} />
                {i.utility_verified_at ? (
                  <button name="verified" value="false" className={`${btn} bg-slate-700`}>
                    Remove badge
                  </button>
                ) : (
                  <button name="verified" value="true" className={`${btn} bg-sky-500 text-slate-950`}>
                    Code checked: show badge
                  </button>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">No PEA or MEA vendor code on file. The installer adds it in their profile; there is no badge without a code.</p>
            )}
          </form>
          <form action={setInstallerFeeAction} className="space-y-2">
            <input type="hidden" name="installerId" value={i.id} />
            <h2 className="font-semibold">Lead fee override (THB)</h2>
            <p className="text-xs text-slate-500">Empty = platform default ({leadFeeFor(3)}-{leadFeeFor(10)} by size)</p>
            <div className="flex gap-2">
              <input name="leadFee" type="number" min={0} defaultValue={i.lead_fee_thb ?? ""} className={`${input} w-32`} />
              <button className={`${btn} bg-slate-700`}>Save</button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}
