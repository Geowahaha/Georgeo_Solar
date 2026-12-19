"use client";

import { useActionState } from "react";
import { submitBusinessInquiryAction, type BusinessInquiryState } from "@/actions/business-inquiry";
import { BUSINESS_SEGMENTS, SEGMENT_LABEL } from "@/lib/marketplace/business";
import { PROVINCES } from "@/lib/marketplace/config";

type Copy = {
  company: string; contactName: string; phone: string; phoneHint: string; email: string; province: string; choose: string;
  segment: string; monthlyBill: string; billHint: string; roofSqm: string; message: string; messageHint: string;
  submit: string; sending: string; consent: string; optional: string;
  doneTitle: string; doneBody: string; doneEst: string; doneNote: string;
  errInvalid: string; errUnavailable: string; errFailed: string;
};

const input = "mt-1.5 w-full rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-base text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none";
const label = "block text-sm font-medium text-neutral-200";

export function BusinessInquiryForm({ locale, copy, sourceRef }: { locale: string; copy: Copy; sourceRef: string | null }) {
  const [state, action, pending] = useActionState(submitBusinessInquiryAction, null as BusinessInquiryState | null);
  const en = locale === "en";
  const bad = (f: string) => (state && !state.ok && state.fields?.includes(f) ? " border-red-400" : "");

  if (state?.ok) {
    return (
      <div className="rounded-2xl border border-emerald-400/30 bg-emerald-400/[0.06] p-6" role="status">
        <h2 className="text-xl font-semibold text-emerald-200">{copy.doneTitle}</h2>
        <p className="mt-2 text-neutral-200">{copy.doneBody}</p>
        {state.estKw > 0 && (
          <p className="mt-4 text-neutral-100">
            {copy.doneEst} <span className="text-2xl font-bold text-amber-300">{state.estKw.toLocaleString("en-US")} kW</span>
          </p>
        )}
        <p className="mt-2 text-xs text-neutral-400">{copy.doneNote}</p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-7">
      {sourceRef ? <input type="hidden" name="ref" value={sourceRef} /> : null}
      {/* Honeypot, hidden from people and from assistive technology. */}
      <div className="hidden" aria-hidden="true">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <label className={label}>
          {copy.company}
          <input name="company" required maxLength={160} autoComplete="organization" className={input + bad("company")} />
        </label>
        <label className={label}>
          {copy.contactName}
          <input name="contactName" required maxLength={120} autoComplete="name" className={input + bad("contactName")} />
        </label>
        <label className={label}>
          {copy.phone}
          <input name="phone" required inputMode="tel" autoComplete="tel" placeholder={copy.phoneHint} className={input + bad("phone")} />
        </label>
        <label className={label}>
          {copy.email} <span className="font-normal text-neutral-500">({copy.optional})</span>
          <input name="email" type="email" maxLength={160} autoComplete="email" className={input + bad("email")} />
        </label>
        <label className={label}>
          {copy.segment}
          <select name="segment" required defaultValue="factory" className={input + bad("segment")}>
            {BUSINESS_SEGMENTS.map((s) => (
              <option key={s} value={s} className="bg-neutral-900">
                {en ? SEGMENT_LABEL[s].en : SEGMENT_LABEL[s].th}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {copy.province}
          <select name="province" required defaultValue="" className={input + bad("province")}>
            <option value="" disabled className="bg-neutral-900">
              {copy.choose}
            </option>
            {PROVINCES.map((p) => (
              <option key={p.th} value={p.th} className="bg-neutral-900">
                {en ? p.en : p.th}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {copy.monthlyBill}
          <input name="monthlyBill" required inputMode="numeric" placeholder={copy.billHint} className={input + bad("monthlyBill")} />
        </label>
        <label className={label}>
          {copy.roofSqm} <span className="font-normal text-neutral-500">({copy.optional})</span>
          <input name="roofSqm" inputMode="numeric" className={input + bad("roofSqm")} />
        </label>
      </div>
      <label className={label}>
        {copy.message} <span className="font-normal text-neutral-500">({copy.optional})</span>
        <textarea name="message" rows={3} maxLength={1500} placeholder={copy.messageHint} className={input + bad("message")} />
      </label>
      {state && !state.ok && (
        <p className="text-sm text-red-300" role="alert">
          {state.error === "invalid" ? copy.errInvalid : state.error === "unavailable" ? copy.errUnavailable : copy.errFailed}
        </p>
      )}
      <button type="submit" disabled={pending} className="w-full rounded-full bg-amber-400 px-6 py-3.5 text-base font-semibold text-black hover:bg-amber-300 disabled:opacity-60 sm:w-auto">
        {pending ? copy.sending : copy.submit}
      </button>
      <p className="text-xs text-neutral-500">{copy.consent}</p>
    </form>
  );
}
