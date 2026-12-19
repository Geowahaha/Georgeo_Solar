"use client";

import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, CheckCircle2, ImagePlus, Loader2, Sun, Zap, BatteryCharging, Plus, Minus, MapPin, FileText, MessageCircle } from "lucide-react";
import { Link } from "@/i18n/navigation";
import {
  BATTERIES,
  BUDGET_RANGES,
  COMPANY,
  INCLUDED_SERVICES,
  PANEL,
  SUBSIDY_THB,
  PROGRAM,
  SYSTEM_SIZES,
  TARIFF_THB_PER_KWH,
  YIELD_KWH_PER_KWP_YEAR,
  getInverter,
  getSize,
  invertersForSize,
  type BudgetRangeId,
  type Inverter,
  type SystemSizeKw,
  type Utility,
} from "@/lib/subsidy/catalog";
import { computeQuote, maxExtraPanels } from "@/lib/subsidy/calc";
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, UPLOAD_KINDS, type UploadKind } from "@/lib/subsidy/schema";
import { createSubsidyQuoteAction, type SubsidyQuoteState } from "@/actions/subsidy-quote";
import { cn } from "@/lib/utils";
import { RoofPinMap, type SiteInfo } from "./roof-pin-map";
import { formatThb } from "./format";

const RIGHT_STATUSES = ["registered", "not_yet", "none"] as const;
type RightStatus = (typeof RIGHT_STATUSES)[number];

const inputClass =
  "w-full rounded-lg border border-white/15 bg-neutral-950 px-3 py-2.5 text-[15px] text-white placeholder:text-neutral-500 focus:border-amber-400/70 focus:ring-2 focus:ring-amber-400/20 focus:outline-none";

function StepHeading({ n, title }: { n: number; title: string }) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400 text-sm font-bold text-black">
        {n}
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
    </div>
  );
}

function Field({
  label,
  children,
  hint,
  optional,
}: {
  label: string;
  children: React.ReactNode;
  hint?: string;
  /** Shown as "(optional)" in grey instead of the required star. */
  optional?: string;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-neutral-200">
        {label}{" "}
        {optional ? <span className="text-neutral-500">{optional}</span> : <span className="text-amber-400">*</span>}
      </span>
      {children}
      {hint ? <span className="block text-xs text-neutral-500">{hint}</span> : null}
    </label>
  );
}

export type InitialLocation = { lat: number; lng: number; address: string | null };

/** Bangkok, Nonthaburi and Samut Prakan are served by MEA; the rest of Thailand by PEA. */
function guessUtility(address: string | null): Utility {
  if (!address) return "MEA";
  return /กรุงเทพ|นนทบุรี|สมุทรปราการ|bangkok|nonthaburi|samut prakan/i.test(address) ? "MEA" : "PEA";
}

export function SubsidyQuoteBuilder({ initialLocation, sourceRef }: { initialLocation?: InitialLocation | null; sourceRef?: string | null } = {}) {
  const t = useTranslations("Subsidy");
  const locale = useLocale();
  const thb = (n: number, d = 0) => `${formatThb(n, locale, d)} ${t("currency")}`;
  const lang = locale === "th" ? "th" : "en";

  const [state, formAction, isPending] = useActionState(
    createSubsidyQuoteAction,
    null as SubsidyQuoteState | null,
  );

  const [utility, setUtility] = useState<Utility>(() =>
    initialLocation ? guessUtility(initialLocation.address) : "MEA",
  );
  const [sizeKw, setSizeKw] = useState<SystemSizeKw>(3);
  // The budget filter was dropped to keep the page simple; every package shows.
  const budget: BudgetRangeId = "all";
  const [inverterId, setInverterId] = useState<string>(invertersForSize(3)[0].id);
  const [batteryId, setBatteryId] = useState<string | null>(null);
  const [extraPanels, setExtraPanels] = useState(0);
  /**
   * People Solar right: "registered" = already has it (screenshot required),
   * "not_yet" = we show how to register and JDSOLAR can do it for them,
   * "none" = not using the subsidy (e.g. not eligible or taking the tax deduction).
   */
  const [rightStatus, setRightStatus] = useState<RightStatus>("registered");
  const [registrationHelp, setRegistrationHelp] = useState(true);
  const applySubsidy = rightStatus !== "none";
  const [consent, setConsent] = useState(false);
  const [previews, setPreviews] = useState<Partial<Record<UploadKind, string>>>({});
  const [clientError, setClientError] = useState<string | null>(null);
  const [site, setSite] = useState<SiteInfo | null>(null);
  const [address, setAddress] = useState(initialLocation?.address ?? "");
  /** Once the customer edits the address we never overwrite it from the map. */
  const addressTouched = useRef(false);
  const lastGeocoded = useRef<string | null>(null);

  // The map comes first: when the pin moves, fill the address and guess MEA/PEA for them.
  function onSiteChange(next: SiteInfo | null) {
    setSite(next);
    if (!next || addressTouched.current) return;
    const key = `${next.lat.toFixed(5)},${next.lng.toFixed(5)}`;
    if (key === lastGeocoded.current) return;
    lastGeocoded.current = key;
    fetch(`/api/geocode?reverse=1&lat=${next.lat}&lng=${next.lng}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { label?: string | null } | null) => {
        if (!d?.label || addressTouched.current || lastGeocoded.current !== key) return;
        setAddress(d.label);
        setUtility(guessUtility(d.label));
      })
      .catch(() => {});
  }
  const formRef = useRef<HTMLFormElement>(null);

  const size = getSize(sizeKw)!;
  const range = BUDGET_RANGES.find((r) => r.id === budget)!;
  const available = useMemo(
    () =>
      invertersForSize(sizeKw).filter((inv) => {
        const p = inv.priceBySize[sizeKw]!;
        return p >= range.min && p <= range.max;
      }),
    [sizeKw, range],
  );

  // Keep the selection valid when the size or budget changes.
  useEffect(() => {
    if (!available.some((i) => i.id === inverterId) && available[0]) {
      setInverterId(available[0].id);
    }
  }, [available, inverterId]);

  const inverter = getInverter(inverterId);
  const isHybrid = inverter?.kind === "hybrid";
  const cap = maxExtraPanels(sizeKw);

  useEffect(() => {
    if (!isHybrid) setBatteryId(null);
  }, [isHybrid]);
  // Each size starts from its own base panel count.
  useEffect(() => {
    setExtraPanels(0);
  }, [sizeKw]);

  const quote = useMemo(() => {
    if (!inverter || !available.some((i) => i.id === inverter.id)) return null;
    try {
      return computeQuote({
        sizeKw,
        inverterId,
        batteryId: isHybrid ? batteryId : null,
        extraPanels: Math.min(extraPanels, cap),
        applySubsidy,
      });
    } catch {
      return null;
    }
  }, [inverter, available, inverterId, sizeKw, batteryId, isHybrid, extraPanels, cap, applySubsidy]);

  // Free preview object URLs when the builder unmounts.
  const previewsRef = useRef(previews);
  previewsRef.current = previews;
  useEffect(
    () => () => Object.values(previewsRef.current).forEach((u) => u && URL.revokeObjectURL(u)),
    [],
  );

  if (state?.ok) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-emerald-400/30 bg-emerald-400/5 p-8 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
        <h2 className="mt-4 text-2xl font-semibold">{t("successTitle")}</h2>
        <p className="mt-2 text-neutral-300">{t("successBody", { no: state.quoteNo })}</p>
        <Link
          href={`/subsidy/quote/${state.quoteId}`}
          className="mt-6 inline-flex rounded-lg bg-amber-400 px-6 py-3 font-semibold text-black hover:bg-amber-300"
        >
          {t("viewQuote")}
        </Link>
        <p className="mt-6 text-sm text-neutral-400">{t("successNext")}</p>
        <LineButton className="mt-3" />
      </div>
    );
  }

  const onFile = (kind: UploadKind, file: File | undefined) => {
    setPreviews((p) => {
      if (p[kind]) URL.revokeObjectURL(p[kind]!);
      return { ...p, [kind]: file ? URL.createObjectURL(file) : undefined };
    });
  };

  const validateFiles = (e: React.FormEvent<HTMLFormElement>) => {
    const fd = new FormData(e.currentTarget);
    for (const kind of UPLOAD_KINDS) {
      const f = fd.get(`file_${kind}`);
      if (!(f instanceof File) || f.size === 0) continue; // photos are optional
      if (f.size > MAX_UPLOAD_BYTES) return "fileTooLarge";
      if (!ALLOWED_UPLOAD_TYPES.includes(f.type)) return "fileType";
    }
    if (!consent) return "consent";
    return null;
  };

  const errorCode = clientError ?? (state && !state.ok ? state.code : null);
  const errorText = errorCode
    ? t.has(`errors.${errorCode}`)
      ? t(`errors.${errorCode}`)
      : t("errors.invalid")
    : null;

  const uploadLabels: Record<UploadKind, string> = {
    house: t("uploadHouse"),
    bill: t("uploadBill"),
    subsidy: t("uploadSubsidy"),
  };

  const renderInverter = (inv: Inverter) => {
    const selected = inv.id === inverterId;
    return (
      <button
        type="button"
        key={inv.id}
        onClick={() => setInverterId(inv.id)}
        aria-pressed={selected}
        className={cn(
          "w-full rounded-xl border p-4 text-left transition",
          selected
            ? "border-amber-400 bg-amber-400/10"
            : "border-white/10 bg-neutral-950 hover:border-white/30",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-semibold">
              {inv.brand} {inv.model}
              {inv.badge ? (
                <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-black uppercase">
                  {inv.badge[lang]}
                </span>
              ) : null}
            </p>
            <p className="mt-1 text-sm text-neutral-400">{inv.note[lang]}</p>
          </div>
          <p className="shrink-0 font-semibold text-amber-300">{thb(inv.priceBySize[sizeKw]!)}</p>
        </div>
      </button>
    );
  };

  const ongrid = available.filter((i) => i.kind === "ongrid");
  const hybrid = available.filter((i) => i.kind === "hybrid");

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        // Submit manually so React does not reset the form fields if the server returns an error.
        e.preventDefault();
        const err = validateFiles(e);
        setClientError(err);
        if (err) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
      className="grid gap-8 pb-20 lg:grid-cols-[minmax(0,1fr)_380px] lg:pb-0"
    >
      <input type="hidden" name="utility" value={utility} />
      <input type="hidden" name="sizeKw" value={sizeKw} />
      <input type="hidden" name="inverterId" value={inverterId} />
      <input type="hidden" name="batteryId" value={isHybrid && batteryId ? batteryId : ""} />
      <input type="hidden" name="extraPanels" value={Math.min(extraPanels, cap)} />
      <input type="hidden" name="applySubsidy" value={String(applySubsidy && size.subsidyEligible)} />
      <input type="hidden" name="rightStatus" value={rightStatus} />
      <input type="hidden" name="registrationHelp" value={String(rightStatus === "not_yet" && registrationHelp)} />
      <input type="hidden" name="consent" value={String(consent)} />
      {sourceRef ? <input type="hidden" name="ref" value={sourceRef} /> : null}

      <div className="space-y-8">
        {/* Step 1 */}
        <section className="rounded-2xl border border-white/10 bg-neutral-900/60 p-5 sm:p-7">
          <StepHeading n={1} title={t("step1")} />
          <div className="mb-6">
              <p className="mb-1 text-sm font-medium text-neutral-200">
                {t("siteLabel")}
              </p>
              {initialLocation ? (
                <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-300">
                  <MapPin className="h-3.5 w-3.5" />
                  {t("locationPinned")}
                </p>
              ) : null}
              <RoofPinMap
                initial={initialLocation ? { lat: initialLocation.lat, lng: initialLocation.lng } : null}
                onChange={onSiteChange}
              />
          </div>
          <div className="mt-5">
            <span className="text-sm font-medium text-neutral-200">{t("utility")}</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(["MEA", "PEA"] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUtility(u)}
                  aria-pressed={utility === u}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left text-sm",
                    utility === u ? "border-amber-400 bg-amber-400/10" : "border-white/15 hover:border-white/30",
                  )}
                >
                  {t(`utility${u}`)}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Step 2 */}
        <section className="rounded-2xl border border-white/10 bg-neutral-900/60 p-5 sm:p-7">
          <StepHeading n={2} title={t("step2")} />
          <p className="mb-2 text-sm font-medium text-neutral-200">{t("sizeLabel")}</p>
          <div className="grid grid-cols-3 gap-3">
            {SYSTEM_SIZES.map((s) => {
              const prices = invertersForSize(s.kw).map((i) => i.priceBySize[s.kw]!);
              const from = Math.min(...prices);
              return (
                <button
                  key={s.kw}
                  type="button"
                  onClick={() => setSizeKw(s.kw)}
                  aria-pressed={sizeKw === s.kw}
                  className={cn(
                    "rounded-xl border p-4 text-left transition",
                    sizeKw === s.kw ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30",
                  )}
                >
                  <p className="text-xl font-bold whitespace-nowrap sm:text-2xl">{s.kw} kW</p>
                  <p className="mt-1 text-xs text-neutral-400">{t("sizeFrom", { price: thb(from) })}</p>
                  {s.subsidyEligible ? (
                    <p className="mt-2 text-[11px] font-semibold text-emerald-400">{t("sizeEligible")}</p>
                  ) : null}
                  {site?.panelsFit != null && s.basePanels <= site.panelsFit ? (
                    <p className="mt-1 text-[11px] font-semibold text-amber-300">{t("sizeRecommended")}</p>
                  ) : null}
                </button>
              );
            })}
          </div>
          {site?.panelsFit != null && site.panelsFit < (SYSTEM_SIZES.find((x) => x.kw === sizeKw)?.basePanels ?? 0) ? (
            <p className="mt-3 rounded-lg bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              {t("sizeTooBig", { n: site.panelsFit })}
            </p>
          ) : null}
        </section>

        {/* Step 3 */}
        <section className="rounded-2xl border border-white/10 bg-neutral-900/60 p-5 sm:p-7">
          <StepHeading n={3} title={t("step3")} />
          <p className="mb-5 rounded-lg bg-white/5 px-3 py-2 text-xs text-neutral-400">{t("vatNote")}</p>

          {available.length === 0 ? (
            <p className="text-sm text-neutral-400">{t("noPackages")}</p>
          ) : null}

          {ongrid.length > 0 ? (
            <div className="mb-6">
              <h3 className="flex items-center gap-2 font-semibold"><Sun className="h-4 w-4 text-amber-400" />{t("ongridTitle")}</h3>
              <p className="mb-3 text-sm text-neutral-400">{t("ongridBody")}</p>
              <div className="space-y-2">{ongrid.map(renderInverter)}</div>
            </div>
          ) : null}

          {hybrid.length > 0 ? (
            <div className="mb-6">
              <h3 className="flex items-center gap-2 font-semibold"><Zap className="h-4 w-4 text-amber-400" />{t("hybridTitle")}</h3>
              <p className="mb-3 text-sm text-neutral-400">{t("hybridBody")}</p>
              <div className="space-y-2">{hybrid.map(renderInverter)}</div>
            </div>
          ) : null}

          <div className={cn("mb-6", !isHybrid && "opacity-50")}>
            <h3 className="flex items-center gap-2 font-semibold"><BatteryCharging className="h-4 w-4 text-amber-400" />{t("batteryTitle")}</h3>
            <p className="mb-3 text-sm text-neutral-400">{t("batteryHybridOnly")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!isHybrid}
                onClick={() => setBatteryId(null)}
                aria-pressed={!batteryId}
                className={cn(
                  "rounded-xl border p-3 text-left text-sm",
                  !batteryId ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30",
                )}
              >
                {t("batteryNone")}
              </button>
              {BATTERIES.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  disabled={!isHybrid}
                  onClick={() => setBatteryId(b.id)}
                  aria-pressed={batteryId === b.id}
                  className={cn(
                    "rounded-xl border p-3 text-left text-sm",
                    batteryId === b.id ? "border-amber-400 bg-amber-400/10" : "border-white/10 hover:border-white/30",
                  )}
                >
                  <p className="font-semibold">{b.brand} {b.capacityKwh} kWh</p>
                  <p className="text-xs text-neutral-400">{b.warranty[lang]} · {b.ipRating}</p>
                  <p className="mt-1 font-semibold text-amber-300">+{thb(b.priceThb)}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-6">
            <h3 className="font-semibold">{t("panelsTitle")}</h3>
            <p className="mb-3 text-sm text-neutral-400">
              {t("panelsBase", { kw: sizeKw, count: size.basePanels, brand: `${PANEL.brand} ${PANEL.model}`, watt: PANEL.watt })}
            </p>
            <div className="flex items-center gap-4">
              <button
                type="button"
                aria-label={t("panelsRemove")}
                onClick={() => setExtraPanels((n) => Math.max(0, n - 1))}
                disabled={extraPanels <= 0}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 disabled:opacity-30"
              >
                <Minus className="h-4 w-4" />
              </button>
              <span className="w-8 text-center text-xl font-bold">{Math.min(extraPanels, cap)}</span>
              <button
                type="button"
                aria-label={t("panelsAdd")}
                onClick={() => setExtraPanels((n) => Math.min(cap, n + 1))}
                disabled={extraPanels >= cap}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 disabled:opacity-30"
              >
                <Plus className="h-4 w-4" />
              </button>
              <span className="text-sm text-amber-300">{t("panelsEach", { price: thb(PANEL.extraPriceThb) })}</span>
            </div>
            <p className="mt-2 text-xs text-neutral-500">{t("panelsCap", { max: cap, kwp: size.maxKwp })}</p>
          </div>

          <div>
            <h3 className="mb-2 font-semibold">{t("included")}</h3>
            <ul className="grid gap-1.5 text-sm text-neutral-300 sm:grid-cols-2">
              {INCLUDED_SERVICES.map((s) => (
                <li key={s.en} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  {s[lang]}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Step 4: only name + phone are required to get the full quote */}
        <section id="get-quote" className="scroll-mt-24 rounded-2xl border border-amber-400/40 bg-neutral-900/60 p-5 sm:p-7">
          <StepHeading n={4} title={t("step4")} />
          <p className="-mt-2 mb-5 text-sm text-neutral-400">{t("step4Intro")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("fullName")}>
              <input name="fullName" required autoComplete="name" className={inputClass} />
            </Field>
            <Field label={t("phone")}>
              <input name="phone" type="tel" inputMode="tel" required autoComplete="tel" placeholder={t("phonePlaceholder")} className={inputClass} />
            </Field>
            <Field label={t("lineId")} optional={t("optional")}>
              <input name="lineId" autoComplete="off" placeholder={t("lineIdPlaceholder")} className={inputClass} />
            </Field>
            <Field label={t("emailShort")} optional={t("optional")}>
              <input name="contactEmail" type="email" autoComplete="email" className={inputClass} />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("address")} optional={t("optional")}>
                <textarea
                  name="address"
                  rows={2}
                  autoComplete="street-address"
                  value={address}
                  onChange={(e) => {
                    addressTouched.current = true;
                    setAddress(e.target.value);
                  }}
                  className={inputClass}
                />
              </Field>
            </div>
          </div>

          <div className="mt-6">
            <p className="text-sm font-medium text-neutral-200">
              {t("rightLabel")}
            </p>
            <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
              {RIGHT_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setRightStatus(st)}
                  aria-pressed={rightStatus === st}
                  className={cn(
                    "rounded-lg border px-3 py-2.5 text-left text-sm",
                    rightStatus === st ? "border-amber-400 bg-amber-400/10" : "border-white/15 hover:border-white/30",
                  )}
                >
                  {t(`right_${st}`)}
                </button>
              ))}
            </div>
            {rightStatus === "not_yet" ? (
              <div className="mt-3 space-y-3 rounded-xl border border-emerald-400/30 bg-emerald-400/5 p-4 text-sm">
                <p className="font-semibold text-emerald-300">{t("regTitle")}</p>
                <p className="text-neutral-300">{t("regIntro")}</p>
                <ol className="list-decimal space-y-1 pl-5 text-neutral-300">
                  {(["regStep1", "regStep2", "regStep3", "regStep4", "regStep5"] as const).map((k) => (
                    <li key={k}>{t(k)}</li>
                  ))}
                </ol>
                <p className="text-xs text-neutral-400">{t("regNeed")}</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <a
                    href={PROGRAM.registerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 font-semibold text-white hover:bg-white/15"
                  >
                    {t("regOpen")} <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                <label className="flex items-start gap-2 rounded-lg bg-black/30 p-3 text-neutral-200">
                  <input
                    type="checkbox"
                    checked={registrationHelp}
                    onChange={(e) => setRegistrationHelp(e.target.checked)}
                    className="mt-0.5 accent-amber-400"
                  />
                  <span>
                    <span className="font-semibold">{t("regHelp")}</span>
                    <span className="block text-xs text-neutral-400">{t("regHelpBody")}</span>
                  </span>
                </label>
              </div>
            ) : null}
            {rightStatus === "none" ? (
              <p className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-neutral-400">{t("rightNoneNote")}</p>
            ) : null}
          </div>


          <details className="mt-6 rounded-xl border border-white/10 bg-neutral-950/50 p-4">
            <summary className="cursor-pointer text-sm font-medium text-neutral-200">
              {t("photosLater")} <span className="text-neutral-500">{t("optional")}</span>
            </summary>
            <p className="mt-2 text-xs text-neutral-400">{t("photosLaterBody")}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-4">
            {UPLOAD_KINDS.map((kind) => (
              <label key={kind} className="block cursor-pointer">
                <span className="block min-h-[4em] sm:min-h-[2.5em] text-xs font-medium text-neutral-200 sm:text-sm">
                  {uploadLabels[kind]}{" "}

                </span>
                <div className="mt-1.5 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-neutral-950 hover:border-amber-400/60">
                  {previews[kind] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previews[kind]} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="p-2 text-center text-[11px] text-neutral-400 sm:text-xs">
                      <ImagePlus className="mx-auto mb-2 h-6 w-6" />
                      {t("uploadTap")}
                      <span className="hidden text-neutral-500 sm:block">{t("uploadHint")}</span>
                    </div>
                  )}
                </div>
                <input
                  type="file"
                  name={`file_${kind}`}
                  accept={ALLOWED_UPLOAD_TYPES.join(",")}
                  className="sr-only"
                  onChange={(e) => onFile(kind, e.target.files?.[0])}
                />
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-neutral-500 sm:hidden">{t("uploadHint")}</p>
          </details>

          <label className="mt-6 flex items-start gap-2 text-xs text-neutral-300">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="mt-0.5 accent-amber-400"
            />
            {t("consent")}
          </label>
          {errorText ? (
            <p role="alert" className="mt-3 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {errorText}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={isPending}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 py-3.5 text-base font-semibold text-black hover:bg-amber-300 disabled:opacity-60"
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {isPending ? t("submitting") : t("submit")}
          </button>
          <LineButton className="mt-3" />
        </section>
      </div>

      {/* Summary */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-neutral-900">
          <div className="bg-amber-400 px-5 py-3 font-semibold text-black">{t("summaryTitle")}</div>
          {quote && inverter ? (
            <div className="space-y-4 p-5 text-sm">
              <dl className="space-y-1.5">
                <Row label={t("sumSize")} value={`${sizeKw} kW`} />
                <Row label={t("sumInverter")} value={`${inverter.brand} ${inverter.model}`} />
                <Row
                  label={t("sumPanels")}
                  value={t("sumPanelsValue", { count: quote.panels, watt: PANEL.watt, kwp: quote.dcKwp })}
                />
                <Row
                  label={t("sumBattery")}
                  value={
                    quote.batteryId
                      ? `${BATTERIES.find((b) => b.id === quote.batteryId)!.brand}`
                      : t("batteryNone")
                  }
                />
              </dl>
              <hr className="border-white/10" />
              <dl className="space-y-1.5">
                {quote.lines.map((l) => (
                  <Row key={l.key} label={t(`line_${l.key}`)} value={thb(l.amountThb)} />
                ))}
              </dl>
              <hr className="border-white/10" />
              <dl className="space-y-1.5">
                <Row label={t("preVat")} value={thb(quote.preVat, 2)} />
                <Row label={t("vat")} value={thb(quote.vat, 2)} />
                <Row label={t("total")} value={thb(quote.totalInclVat, 2)} strong />
                {quote.subsidy > 0 ? (
                  <Row
                    label={rightStatus === "not_yet" ? t("subsidyPending") : t("subsidy")}
                    value={`-${thb(quote.subsidy, 2)}`}
                    accent
                  />
                ) : null}
              </dl>
              {quote.subsidyPayout === "promptpay" ? (
                <div className="space-y-2 rounded-xl bg-amber-400/10 p-4">
                  <div className="text-center">
                    <p className="text-xs text-neutral-300">{t("payUpfront")}</p>
                    <p className="text-3xl font-bold text-amber-300">{thb(quote.upfrontThb)}</p>
                  </div>
                  <dl className="space-y-1 text-xs">
                    <Row label={t("refundPromptPay")} value={`+${thb(quote.subsidy)}`} accent />
                    <Row label={t("netCost")} value={thb(quote.customerPays)} strong />
                  </dl>
                </div>
              ) : (
                <div className="rounded-xl bg-amber-400/10 p-4 text-center">
                  <p className="text-xs text-neutral-300">{t("youPay")}</p>
                  <p className="text-3xl font-bold text-amber-300">{thb(quote.customerPays)}</p>
                </div>
              )}
              {quote.subsidyPayout ? (
                <p className="rounded-lg border border-white/10 px-3 py-2 text-[11px] leading-relaxed text-neutral-400">
                  {t(quote.subsidyPayout === "vendor" ? "payoutVendor" : "payoutPromptPay")}{" "}
                  {t("payoutLoan", { rate: PROGRAM.loanRatePct, years: PROGRAM.loanYears })}
                </p>
              ) : null}
              {(() => {
                // Use the satellite sunlight for this roof when we have it.
                const yieldKwh = site?.yieldKwhPerKwp ?? YIELD_KWH_PER_KWP_YEAR;
                const kwh = Math.round(quote.dcKwp * yieldKwh);
                const savings = Math.round(kwh * TARIFF_THB_PER_KWH);
                const payback = savings > 0 && quote.customerPays > 0 ? Math.round((quote.customerPays / savings) * 10) / 10 : 0;
                return (
                  <div className="rounded-xl border border-white/10 p-3 text-xs text-neutral-300">
                    <p className="font-semibold text-white">{t("savingsTitle")}</p>
                    <p className="mt-1">{t("savingsYear", { kwh: formatThb(kwh, locale), thb: thb(savings) })}</p>
                    <p>{payback > 0 ? t("payback", { years: payback }) : t("paybackFree")}</p>
                    <p className="mt-1 text-neutral-500">
                      {t(site ? "savingsNoteSite" : "savingsNote", {
                        yield: formatThb(yieldKwh, locale),
                        tariff: TARIFF_THB_PER_KWH,
                      })}
                    </p>
                  </div>
                );
              })()}
              <a
                href="#get-quote"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-400 py-3 font-semibold text-black hover:bg-amber-300"
              >
                <FileText className="h-4 w-4" />
                {t("getFullQuote")}
              </a>
            </div>
          ) : (
            <p className="p-5 text-sm text-neutral-400">{t("noPackages")}</p>
          )}
        </div>
      </aside>

      {/* Phone: keep the price and the next step always in reach */}
      {quote ? (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-neutral-950/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-neutral-400">
                {quote.subsidyPayout === "promptpay" ? t("netCost") : t("youPay")}
              </p>
              <p className="text-lg font-bold text-amber-300">{thb(quote.customerPays)}</p>
            </div>
            <a
              href="#get-quote"
              className="rounded-lg bg-amber-400 px-4 py-2.5 text-sm font-semibold text-black"
            >
              {t("getFullQuote")}
            </a>
          </div>
        </div>
      ) : null}
    </form>
  );
}

/** One-tap "add JDSOLAR on LINE". Hidden until the LINE ID is set in catalog.ts. */
function LineButton({ className }: { className?: string }) {
  const t = useTranslations("Subsidy");
  if (!COMPANY.lineId) return null;
  return (
    <a
      href={`https://line.me/R/ti/p/${encodeURIComponent(COMPANY.lineId)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "flex w-full items-center justify-center gap-2 rounded-xl bg-[#06C755] py-3 font-semibold text-white hover:brightness-110",
        className,
      )}
    >
      <MessageCircle className="h-4 w-4" />
      {t("lineAdd")}
    </a>
  );
}

function Row({ label, value, strong, accent }: { label: string; value: string; strong?: boolean; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-neutral-400">{label}</dt>
      <dd className={cn("text-right", strong && "font-semibold text-white", accent && "font-semibold text-emerald-400")}>
        {value}
      </dd>
    </div>
  );
}
