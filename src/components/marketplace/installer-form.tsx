"use client";

import { useActionState, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import {
  registerInstallerAction,
  updateStorefrontAction,
  type ActionState,
} from "@/actions/marketplace";
import {
  INSTALLER_DOC_KINDS,
  MARKET,
  PROVINCES,
  REQUIRED_DOC_KINDS,
} from "@/lib/marketplace/config";
import type { InstallerRow } from "@/lib/marketplace/types";
import { LocationField } from "./location-field";
import { ProvinceSelect } from "./province-select";
import { keepForm } from "./use-action-toast";
import { card, field, labelCls, primaryBtn } from "./ui";

type Props =
  | { mode: "join"; installer?: undefined; defaultEmail?: string | null; refCode?: string | null }
  | { mode: "edit"; installer: InstallerRow; defaultEmail?: undefined; refCode?: undefined };

export function InstallerForm({ mode, installer, defaultEmail, refCode }: Props) {
  const t = useTranslations("Market.join");
  const te = useTranslations("Market.errors");
  const tp = useTranslations("Market.partner");
  const locale = useLocale();
  const router = useRouter();
  const action = mode === "join" ? registerInstallerAction : updateStorefrontAction;
  const [state, formAction, pending] = useActionState(action, null as ActionState | null);
  const [service, setService] = useState<string[]>(installer?.service_provinces ?? []);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(mode === "join" ? t("done") : tp("saved"));
      router.push(mode === "join" ? "/partner" : "/partner/profile");
      router.refresh();
    } else {
      toast.error(te.has(state.code) ? te(state.code) : te("server"));
    }
  }, [state, mode, router, t, te, tp]);

  const v = installer;
  const text = (name: string, label: string, def?: string | number | null, opts: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className={labelCls} htmlFor={name}>
        {label}
      </label>
      <input id={name} name={name} defaultValue={def ?? ""} className={field} {...opts} />
    </div>
  );

  return (
    <form onSubmit={keepForm(formAction)} className="space-y-6">
      {refCode ? <input type="hidden" name="ref" value={refCode} /> : null}
      <section className={card}>
        <h2 className="mb-4 text-lg font-semibold">{t("business")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("businessName", t("businessName"), v?.business_name, { required: true, maxLength: 120 })}
          {mode === "join"
            ? text("slug", t("slug"), "", { placeholder: "my-solar-shop", pattern: "[a-zA-Z0-9-]*", maxLength: 40 })
            : null}
          {text("legalName", t("legalName"), v?.legal_name)}
          {text("taxId", t("taxId"), v?.tax_id, { inputMode: "numeric", maxLength: 17 })}
          {text("contactName", t("contactName"), v?.contact_name, { required: true })}
          {text("phone", t("phone"), v?.phone, { required: true, inputMode: "tel", placeholder: "0812345678" })}
          {text("email", t("email"), v?.email ?? defaultEmail, { required: true, type: "email" })}
          {text("lineId", t("lineId"), v?.line_id)}
          {text("website", t("website"), v?.website, { type: "url", placeholder: "https://" })}
          <div>
            <label className={labelCls} htmlFor="province">
              {t("province")}
            </label>
            <ProvinceSelect
              id="province"
              name="province"
              required
              locale={locale}
              placeholder=""
              defaultValue={v?.province ?? ""}
              className={field}
            />
          </div>
        </div>
        <div className="mt-4">
          <p className={labelCls}>{t("serviceProvinces")}</p>
          <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-white/10 p-3 text-sm sm:grid-cols-3 lg:grid-cols-4">
            {PROVINCES.map((p) => (
              <label key={p.th} className="flex items-center gap-2 text-neutral-300">
                <input
                  type="checkbox"
                  name="serviceProvinces"
                  value={p.th}
                  checked={service.includes(p.th)}
                  onChange={(e) =>
                    setService((s) => (e.target.checked ? [...s, p.th] : s.filter((x) => x !== p.th)))
                  }
                  className="accent-amber-400"
                />
                {locale === "en" ? p.en : p.th}
              </label>
            ))}
          </div>
        </div>
        <div className="mt-5 rounded-lg border border-white/10 p-4">
          <p className="mb-3 text-sm font-semibold">{t("location")}</p>
          <LocationField lat={v?.base_lat ?? null} lng={v?.base_lng ?? null} radius={v?.service_radius_km ?? 60} />
        </div>
        <div className="mt-4">
          <label className={labelCls} htmlFor="about">
            {t("about")}
          </label>
          <textarea id="about" name="about" rows={4} maxLength={3000} defaultValue={v?.about ?? ""} className={field} />
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-4 text-lg font-semibold">{t("experience")}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {text("foundedYear", t("foundedYear"), v?.founded_year, { type: "number", min: 1950, max: 2100 })}
          {text("installedJobs", t("installedJobs"), v?.installed_jobs, { type: "number", min: 0 })}
          {text("installedKw", t("installedKw"), v?.installed_kw, { type: "number", min: 0, step: "0.01" })}
          {text("warrantyYears", t("warrantyYears"), v?.warranty_years, { type: "number", min: 0, max: 50 })}
        </div>
        <div className="mt-4 flex flex-wrap gap-6 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="offersHybrid" defaultChecked={v?.offers_hybrid ?? true} className="accent-amber-400" />
            {t("offersHybrid")}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="offersBattery" defaultChecked={v?.offers_battery ?? true} className="accent-amber-400" />
            {t("offersBattery")}
          </label>
          {mode === "edit" ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="acceptingLeads" defaultChecked={v?.accepting_leads ?? true} className="accent-amber-400" />
              {t("acceptingLeads")}
            </label>
          ) : null}
        </div>
      </section>

      <section className={card}>
        <h2 className="mb-4 text-lg font-semibold">{t("licences")}</h2>
        {mode === "edit" ? <p className="mb-3 text-xs text-amber-300">{t("reverify")}</p> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          {text("engineerLicenseNo", t("engineerLicenseNo"), v?.engineer_license_no)}
          {text("peaVendorCode", t("peaVendorCode"), v?.pea_vendor_code)}
          {text("meaVendorCode", t("meaVendorCode"), v?.mea_vendor_code)}
        </div>
      </section>

      {mode === "join" ? (
        <section className={card}>
          <h2 className="text-lg font-semibold">{t("documents")}</h2>
          <p className="mt-1 mb-4 text-xs text-neutral-400">{t("docsPrivate")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {INSTALLER_DOC_KINDS.map((k) => {
              const required = REQUIRED_DOC_KINDS.includes(k);
              return (
                <div key={k}>
                  <label className={labelCls} htmlFor={`doc_${k}`}>
                    {t(`doc_${k}`)} {required ? <span className="text-amber-300">({t("required")})</span> : null}
                  </label>
                  <input
                    id={`doc_${k}`}
                    name={`doc_${k}`}
                    type="file"
                    required={required}
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="block w-full text-sm text-neutral-300 file:mr-3 file:rounded-md file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white"
                  />
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className={card}>
          <h2 className="mb-4 text-lg font-semibold">{t("images")}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {(["logo", "cover"] as const).map((k) => (
              <div key={k}>
                <label className={labelCls} htmlFor={k}>
                  {t(k)}
                </label>
                <input id={k} name={k} type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-sm text-neutral-300" />
              </div>
            ))}
            <div>
              <label className={labelCls} htmlFor="photos">
                {t("photos")}
              </label>
              <input id="photos" name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp" className="block w-full text-sm text-neutral-300" />
            </div>
          </div>
        </section>
      )}

      {mode === "join" ? (
        <label className="flex items-start gap-2 text-sm text-neutral-300">
          <input type="checkbox" name="terms" required className="mt-1 accent-amber-400" />
          {t("terms", { days: MARKET.paymentTermsDays })}
        </label>
      ) : null}

      <button type="submit" disabled={pending} className={primaryBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {pending ? t("submitting") : mode === "join" ? t("submit") : tp("save")}
      </button>
    </form>
  );
}
