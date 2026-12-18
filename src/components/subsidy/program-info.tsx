import { getTranslations } from "next-intl/server";
import { CalendarClock, CheckCircle2, ExternalLink, ListChecks } from "lucide-react";
import { PROGRAM } from "@/lib/subsidy/catalog";

const ELIGIBILITY = ["e1", "e2", "e3", "e4", "e5", "e6", "e7"] as const;
const STEPS = ["s1", "s2", "s3", "s4", "s5"] as const;
const DEADLINES = ["d1", "d2", "d3", "d4"] as const;

/**
 * Official "โซลาร์ภาคประชาชน" rules, summarised from PEA People Solar
 * (https://peoplesolar.pea.co.th/project and /join). Update messages "Program" when rules change.
 */
export async function ProgramInfo() {
  const t = await getTranslations("Program");

  return (
    <section id="program" className="border-t border-white/10 bg-neutral-950">
      <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <p className="text-xs font-semibold tracking-wide text-amber-300 uppercase">{t("eyebrow")}</p>
        <h2 className="mt-2 text-2xl font-bold sm:text-3xl">{t("title")}</h2>
        <p className="mt-3 max-w-3xl text-sm text-neutral-300">{t("intro")}</p>

        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {(["k1", "k2", "k3"] as const).map((k) => (
            <div key={k} className="rounded-2xl border border-white/10 bg-black/40 p-5">
              <p className="text-2xl font-bold text-amber-300">{t(`${k}Value`)}</p>
              <p className="mt-1 text-sm text-neutral-300">{t(`${k}Label`)}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" /> {t("eligibilityTitle")}
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-neutral-300">
              {ELIGIBILITY.map((k) => (
                <li key={k} className="flex gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  <span>{t(k)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <ListChecks className="h-5 w-5 text-amber-300" /> {t("stepsTitle")}
            </h3>
            <ol className="mt-4 space-y-3 text-sm">
              {STEPS.map((k, i) => (
                <li key={k} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-bold text-black">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-white">{t(`${k}Title`)}</p>
                    <p className="text-neutral-400">{t(`${k}Body`, { rate: PROGRAM.loanRatePct, years: PROGRAM.loanYears })}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="mt-10 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <CalendarClock className="h-5 w-5 text-amber-300" /> {t("deadlinesTitle")}
          </h3>
          <ul className="mt-3 grid gap-2 text-sm text-neutral-300 sm:grid-cols-2">
            {DEADLINES.map((k) => (
              <li key={k}>{t(k)}</li>
            ))}
          </ul>
        </div>

        <p className="mt-6 text-xs text-neutral-500">
          {t("source")}{" "}
          <a
            href={PROGRAM.officialUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-amber-300 underline underline-offset-2"
          >
            peoplesolar.pea.co.th <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      </div>
    </section>
  );
}
