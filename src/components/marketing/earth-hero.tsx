import { Link } from "@/i18n/navigation";
import { ArrowRight, ClipboardList, Calculator, FileCheck2 } from "lucide-react";

/**
 * NASA Blue Marble texture (NASA Visible Earth, public domain — PD-USGov),
 * served from Wikimedia Commons. Wrapped onto a CSS sphere that slowly rotates.
 */
const EARTH_TEXTURE =
  "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Whole_world_-_land_and_oceans_12000.jpg/1920px-Whole_world_-_land_and_oceans_12000.jpg";

type Labels = {
  eyebrow: string;
  title: string;
  titleAccent: string;
  subtitle: string;
  cta: string;
  ctaSecondary: string;
  trust: string;
  steps: { title: string; body: string }[];
  credit: string;
};

const STEP_ICONS = [ClipboardList, Calculator, FileCheck2];

export function EarthHero({ labels }: { labels: Labels }) {
  return (
    <section className="earth-hero relative isolate min-h-[100dvh] w-full overflow-hidden bg-black">
      {/* Starfield */}
      <div aria-hidden className="earth-stars absolute inset-0 -z-10" />

      <div className="mx-auto grid min-h-[86dvh] max-w-6xl items-center gap-10 px-5 pt-24 pb-12 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-20">
        <div className="order-2 text-center lg:order-1 lg:text-left">
          <p className="inline-flex rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
            {labels.eyebrow}
          </p>
          <h1 className="mt-5 text-[34px] leading-[1.1] font-bold tracking-tight text-white sm:text-5xl lg:text-[50px]">
            {labels.title}{" "}
            <span className="block text-amber-400">{labels.titleAccent}</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-[16px] leading-relaxed text-white/80 sm:text-lg lg:mx-0">
            {labels.subtitle}
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
            <Link
              href="/subsidy"
              className="group inline-flex items-center gap-2 rounded-full bg-amber-400 px-7 py-3.5 text-[15px] font-bold text-black shadow-[0_0_40px_rgba(251,191,36,0.35)] transition hover:bg-amber-300"
            >
              {labels.cta}
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </Link>
            <Link
              href="/projects"
              className="inline-flex items-center rounded-full border border-white/30 px-7 py-3.5 text-[15px] font-medium text-white hover:bg-white/10"
            >
              {labels.ctaSecondary}
            </Link>
          </div>
          <p className="mt-5 text-sm text-white/60">{labels.trust}</p>
        </div>

        <div className="order-1 flex justify-center lg:order-2">
          <div className="relative aspect-square w-[min(78vw,460px)]">
            <div aria-hidden className="earth-glow absolute inset-[-12%] rounded-full" />
            <div
              role="img"
              aria-label="Earth"
              className="earth-globe absolute inset-0 rounded-full"
              style={{ backgroundImage: `url(${EARTH_TEXTURE})` }}
            />
            <div aria-hidden className="earth-shade absolute inset-0 rounded-full" />
          </div>
        </div>
      </div>

      {/* How it works — guides customers to the calculator */}
      <div className="relative mx-auto -mt-4 max-w-6xl px-5 pb-16 sm:px-8">
        <ol className="grid gap-3 sm:grid-cols-3">
          {labels.steps.map((s, i) => {
            const Icon = STEP_ICONS[i] ?? ClipboardList;
            return (
              <li key={s.title}>
                <Link
                  href="/subsidy"
                  className="flex h-full items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur transition hover:border-amber-400/50"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400 text-black">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-white">
                      {i + 1}. {s.title}
                    </span>
                    <span className="mt-0.5 block text-xs text-white/60">{s.body}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <p className="mt-4 text-center text-[10px] text-white/30">{labels.credit}</p>
      </div>
    </section>
  );
}
