"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Loader2 } from "lucide-react";
import { requestQuoteAction, type ActionState } from "@/actions/marketplace";
import { ProvinceSelect } from "./province-select";
import { field, labelCls, primaryBtn } from "./ui";
import { keepForm, useActionToast } from "./use-action-toast";

export function RequestQuoteForm({ installerId, defaultProvince }: { installerId: string; defaultProvince: string }) {
  const t = useTranslations("Market.store");
  const locale = useLocale();
  const [state, action, pending] = useActionState(requestQuoteAction, null as ActionState | null);
  const [sent, setSent] = useState(false);
  useActionToast(state, undefined, () => setSent(true));

  if (sent) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-500/10 p-4 text-sm text-emerald-300">
        <CheckCircle2 className="h-5 w-5" /> {t("sent")}
      </p>
    );
  }

  return (
    <form onSubmit={keepForm(action)} className="space-y-3">
      <input type="hidden" name="installerId" value={installerId} />
      {/* Honeypot: hidden from people, bots fill it. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <div>
        <label className={labelCls} htmlFor="rq-name">{t("fullName")}</label>
        <input id="rq-name" name="fullName" required maxLength={120} className={field} autoComplete="name" />
      </div>
      <div>
        <label className={labelCls} htmlFor="rq-phone">{t("phone")}</label>
        <input id="rq-phone" name="phone" required inputMode="tel" placeholder="0812345678" className={field} autoComplete="tel" />
      </div>
      <div>
        <label className={labelCls} htmlFor="rq-line">{t("lineId")}</label>
        <input id="rq-line" name="lineId" maxLength={60} className={field} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="rq-province">{t("province")}</label>
          <ProvinceSelect id="rq-province" name="province" required locale={locale} defaultValue={defaultProvince} className={field} />
        </div>
        <div>
          <label className={labelCls} htmlFor="rq-size">{t("sizeKw")}</label>
          <input id="rq-size" name="sizeKw" type="number" min={1} max={1000} step="0.1" className={field} />
        </div>
      </div>
      <div>
        <label className={labelCls} htmlFor="rq-msg">{t("message")}</label>
        <textarea id="rq-msg" name="message" rows={3} maxLength={1000} className={field} />
      </div>
      <label className="flex items-start gap-2 text-xs text-neutral-400">
        <input type="checkbox" name="consent" required className="mt-0.5 accent-amber-400" />
        {t("consent")}
      </label>
      <button type="submit" disabled={pending} className={`${primaryBtn} w-full`}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {pending ? t("sending") : t("send")}
      </button>
    </form>
  );
}
