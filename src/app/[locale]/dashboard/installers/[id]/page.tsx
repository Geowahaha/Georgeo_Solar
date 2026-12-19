import type { VerifyReview } from "@/lib/staff/jobs/verify";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { setInstallerFeeAction, setInstallerStatusAction, recordUtilityCheckAction, setReviewStatusAction } from "@/actions/marketplace-admin";
import { leadFeeFor } from "@/lib/marketplace/config";
import { DOCS_BUCKET, marketDb, outstandingBalance } from "@/lib/marketplace/server";
import type { InstallerRow, ReviewRow } from "@/lib/marketplace/types";
import { UTILITIES, UTILITY_NAME, UTILITY_RECHECK_DAYS, formatTaxId, digitsOnly, officialSearchUrl } from "@/lib/marketplace/utility";

export const metadata: Metadata = { title: "Installer review" };
export const dynamic = "force-dynamic";

const input = "rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm";
const btn = "rounded-md px-3 py-2 text-sm font-medium";

export default async function AdminInstallerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ utilityError?: string }> }) {
  const { id } = await params;
  const { utilityError } = await searchParams;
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
  const { data: checkRows } = await db
    .from("utility_checks")
    .select("id, utility, result, registration_no, official_name, note, checked_at")
    .eq("installer_id", id)
    .order("checked_at", { ascending: false })
    .limit(10);
  const checks = (checkRows ?? []) as { id: string; utility: string; result: string; registration_no: string | null; official_name: string | null; note: string | null; checked_at: string }[];
  const taxOk = digitsOnly(i.tax_id).length === 13;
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
          <div id="utility" className="space-y-4 border-t border-slate-800 pt-4">
            <div>
              <h2 className="font-semibold">PEA / MEA registration</h2>
              <p className="mt-1 text-xs text-slate-400">
                Open the utility&apos;s own list, searched by this company&apos;s juristic number, and write down what that page shows. The badge goes on only when the
                page lists the company under the same juristic number. A check is due again after {UTILITY_RECHECK_DAYS} days.
              </p>
              {!taxOk ? <p className="mt-2 text-xs text-red-300">This installer has no valid 13-digit tax ID on file, so a registration cannot be confirmed.</p> : null}
              {utilityError ? (
                <p className="mt-2 rounded-md bg-red-500/15 px-3 py-2 text-xs text-red-200">
                  {utilityError} check not saved. &quot;Listed&quot; needs the registration number as shown ({utilityError === "PEA" ? "P + 5 digits" : "5 digits"}), the legal name as
                  shown, and the juristic number box ticked.
                </p>
              ) : null}
            </div>
            {UTILITIES.map((u) => {
              const code = u === "PEA" ? i.pea_vendor_code : i.mea_vendor_code;
              const at = u === "PEA" ? i.pea_verified_at : i.mea_verified_at;
              const due = at ? Date.now() - new Date(at).getTime() > UTILITY_RECHECK_DAYS * 864e5 : false;
              return (
                <form key={u} action={recordUtilityCheckAction} className="space-y-2 rounded-lg border border-slate-800 p-3">
                  <input type="hidden" name="installerId" value={i.id} />
                  <input type="hidden" name="utility" value={u} />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">{UTILITY_NAME[u].en}</p>
                    <span className={`rounded-full px-2 py-0.5 text-xs ${at ? (due ? "bg-amber-500/20 text-amber-200" : "bg-sky-500/20 text-sky-200") : "bg-slate-800 text-slate-400"}`}>
                      {at ? `${due ? "Re-check due" : "Badge on"} · ${code} · checked ${new Date(at).toLocaleDateString("en-GB")}` : code ? `Installer typed ${code} · not checked` : "No number on file"}
                    </span>
                  </div>
                  <a href={officialSearchUrl(u, digitsOnly(i.tax_id))} target="_blank" rel="noopener noreferrer" className="inline-block text-sm text-sky-300 underline">
                    1. Open the official {u} list for juristic no. {formatTaxId(i.tax_id)}
                  </a>
                  <p className="text-xs text-slate-500">2. Copy what the official page shows:</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input name="registrationNo" defaultValue={code ?? ""} placeholder={u === "PEA" ? "Registration no. e.g. P00393" : "Registration no. e.g. 00665"} className={input} />
                    <input name="officialName" placeholder="Legal name as shown on the list" className={input} />
                  </div>
                  <label className="flex items-start gap-2 text-xs text-slate-300">
                    <input type="checkbox" name="taxMatched" className="mt-0.5" />
                    The juristic number on the official page is {formatTaxId(i.tax_id)} (same as ours: {i.legal_name})
                  </label>
                  <input name="note" placeholder="Note (optional)" className={`${input} w-full`} />
                  <div className="flex flex-wrap gap-2">
                    <button name="result" value="listed" disabled={!taxOk} className={`${btn} bg-sky-500 text-slate-950 disabled:opacity-40`}>
                      Listed: save and show badge
                    </button>
                    <button name="result" value="not_listed" className={`${btn} bg-slate-700`}>
                      Not on the list: remove badge
                    </button>
                  </div>
                </form>
              );
            })}
            {checks.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-slate-400">Check history</p>
                <ul className="mt-1 space-y-1 text-xs text-slate-400">
                  {checks.map((c) => (
                    <li key={c.id}>
                      {new Date(c.checked_at).toLocaleString("en-GB")} · {c.utility} ·{" "}
                      {c.result === "listed" ? `listed as ${c.registration_no} "${c.official_name}"` : "not on the list"}
                      {c.note ? ` · ${c.note}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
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
