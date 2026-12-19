"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Loader2, LocateFixed, Plus, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import type { ActionState } from "@/actions/marketplace";
import {
  answerQuoteAction,
  createPermitPackAction,
  importMarketplaceJobsAction,
  orderFilingAction,
  reportFilingPaymentAction,
  reportSubscriptionAction,
  saveCustomerAction,
  saveQuoteAction,
} from "@/actions/saas";
import { ProvinceSelect } from "@/components/marketplace/province-select";
import { field, ghostBtn, labelCls, primaryBtn } from "@/components/marketplace/ui";
import { keepForm, useActionToast } from "@/components/marketplace/use-action-toast";
import { thb } from "@/lib/marketplace/format";
import { computeInstallerQuote, subsidyEligible, type QuoteItem } from "@/lib/saas/quote";
import type { CustomerRow } from "@/lib/saas/server";
import { FILING_FILE_KINDS } from "@/lib/saas/plans";

const Spin = ({ on }: { on: boolean }) => (on ? <Loader2 className="h-4 w-4 animate-spin" /> : null);

/* ---------------------------------------------------------------- customer */

export function CustomerForm({ locale, customer }: { locale: string; customer?: CustomerRow }) {
  const t = useTranslations("Saas.customer");
  const [state, action, pending] = useActionState(saveCustomerAction, null as ActionState | null);
  useActionToast(state, customer ? t("saved") : undefined);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(
    customer?.lat != null && customer?.lng != null ? { lat: customer.lat, lng: customer.lng } : null,
  );
  const [locating, setLocating] = useState(false);
  const locate = () => {
    if (!navigator.geolocation) return toast.error(t("locationError"));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) });
        setLocating(false);
      },
      () => {
        toast.error(t("locationError"));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };
  const c = customer;
  return (
    <form onSubmit={keepForm(action)} className="grid gap-4 sm:grid-cols-2">
      {c ? <input type="hidden" name="customerId" value={c.id} /> : null}
      <div>
        <label className={labelCls}>{t("name")} *</label>
        <input name="fullName" required defaultValue={c?.full_name ?? ""} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("phone")}</label>
        <input name="phone" inputMode="tel" defaultValue={c?.phone ?? ""} placeholder="0812345678" className={field} />
      </div>
      <div>
        <label className={labelCls}>LINE ID</label>
        <input name="lineId" defaultValue={c?.line_id ?? ""} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("email")}</label>
        <input name="email" type="email" defaultValue={c?.email ?? ""} className={field} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>{t("address")}</label>
        <textarea name="address" rows={2} defaultValue={c?.address ?? ""} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("province")}</label>
        <ProvinceSelect locale={locale} name="province" defaultValue={c?.province ?? ""} placeholder="-" className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("roofPin")}</label>
        <input type="hidden" name="lat" value={pos?.lat ?? ""} />
        <input type="hidden" name="lng" value={pos?.lng ?? ""} />
        <div className="flex items-center gap-3">
          <button type="button" onClick={locate} className={ghostBtn} disabled={locating}>
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            {t("pinHere")}
          </button>
          <span className="text-xs text-neutral-400">{pos ? `${pos.lat}, ${pos.lng}` : t("pinNone")}</span>
        </div>
      </div>
      <div>
        <label className={labelCls}>{t("utility")}</label>
        <select name="utility" defaultValue={c?.utility ?? ""} className={field}>
          <option value="">-</option>
          <option value="PEA">{t("pea")}</option>
          <option value="MEA">{t("mea")}</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>{t("ca")}</label>
        <input name="caNumber" defaultValue={c?.ca_number ?? ""} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("bill")}</label>
        <input name="monthlyBill" inputMode="numeric" defaultValue={c?.monthly_bill_thb ?? ""} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("followUp")}</label>
        <input name="nextFollowUp" type="date" defaultValue={c?.next_follow_up ?? ""} className={field} />
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>{t("notes")}</label>
        <textarea name="notes" rows={3} defaultValue={c?.notes ?? ""} className={field} />
      </div>
      <div className="sm:col-span-2">
        <button type="submit" disabled={pending} className={primaryBtn}>
          <Spin on={pending} />
          {c ? t("save") : t("add")}
        </button>
      </div>
    </form>
  );
}

export function ImportJobsButton() {
  const t = useTranslations("Saas.customers");
  const [state, action, pending] = useActionState(importMarketplaceJobsAction, null as ActionState | null);
  useActionToast(state, state?.ok ? t("imported", { n: Number(state.message ?? 0) }) : undefined);
  return (
    <form action={action}>
      <button type="submit" disabled={pending} className={ghostBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
        {t("import")}
      </button>
    </form>
  );
}

/* ---------------------------------------------------------------- quote builder */

export type QuoteDraft = {
  quoteId?: string;
  customerId: string;
  systemKwp: number;
  items: QuoteItem[];
  discountThb: number;
  pricesIncludeVat: boolean;
  applySubsidy: boolean;
  tariffThb: number;
  validDays: number;
  note: string;
};

export function QuoteBuilder({ locale, draft }: { locale: string; draft: QuoteDraft }) {
  const t = useTranslations("Saas.quote");
  const [state, action, pending] = useActionState(saveQuoteAction, null as ActionState | null);
  useActionToast(state);
  const [kwp, setKwp] = useState(draft.systemKwp);
  const [items, setItems] = useState<QuoteItem[]>(draft.items);
  const [discount, setDiscount] = useState(draft.discountThb);
  const [incVat, setIncVat] = useState(draft.pricesIncludeVat);
  const [subsidy, setSubsidy] = useState(draft.applySubsidy);
  const [tariff, setTariff] = useState(draft.tariffThb);
  const totals = useMemo(
    () =>
      computeInstallerQuote({
        systemKwp: kwp || 0,
        items: items.map((i) => ({ ...i, qty: Number(i.qty) || 0, unitPrice: Number(i.unitPrice) || 0 })),
        discountThb: discount || 0,
        pricesIncludeVat: incVat,
        applySubsidy: subsidy,
        tariffThb: tariff || 0,
      }),
    [kwp, items, discount, incVat, subsidy, tariff],
  );
  const setItem = (i: number, patch: Partial<QuoteItem>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const money = (n: number) => thb(n, locale);

  return (
    <form onSubmit={keepForm(action)} className="grid gap-6 lg:grid-cols-[1fr_320px]">
      {draft.quoteId ? <input type="hidden" name="quoteId" value={draft.quoteId} /> : null}
      <input type="hidden" name="customerId" value={draft.customerId} />
      <input type="hidden" name="items" value={JSON.stringify(items.filter((i) => i.name.trim()))} />
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className={labelCls}>{t("kwp")}</label>
            <input name="systemKwp" type="number" step="0.01" min="0.5" value={kwp} onChange={(e) => setKwp(Number(e.target.value))} className={field} />
          </div>
          <div>
            <label className={labelCls}>{t("tariff")}</label>
            <input name="tariff" type="number" step="0.01" value={tariff} onChange={(e) => setTariff(Number(e.target.value))} className={field} />
          </div>
          <div>
            <label className={labelCls}>{t("validDays")}</label>
            <input name="validDays" type="number" min="1" max="180" defaultValue={draft.validDays} className={field} />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="bg-white/5 text-left text-xs text-neutral-400">
              <tr>
                <th className="px-3 py-2">{t("item")}</th>
                <th className="w-20 px-3 py-2">{t("qty")}</th>
                <th className="w-32 px-3 py-2">{t("unitPrice")}</th>
                <th className="w-28 px-3 py-2 text-right">{t("amount")}</th>
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i} className="border-t border-white/5">
                  <td className="px-2 py-1.5">
                    <input value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} className={field} aria-label={t("item")} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input type="number" min="0" step="any" value={it.qty} onChange={(e) => setItem(i, { qty: Number(e.target.value) })} className={field} aria-label={t("qty")} />
                  </td>
                  <td className="px-2 py-1.5">
                    <input type="number" min="0" step="any" value={it.unitPrice} onChange={(e) => setItem(i, { unitPrice: Number(e.target.value) })} className={field} aria-label={t("unitPrice")} />
                  </td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{money((Number(it.qty) || 0) * (Number(it.unitPrice) || 0))}</td>
                  <td className="px-1">
                    <button type="button" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="p-2 text-neutral-500 hover:text-red-300" aria-label={t("remove")}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => setItems((xs) => [...xs, { name: "", qty: 1, unitPrice: 0 }])} className={ghostBtn}>
          <Plus className="h-4 w-4" />
          {t("addLine")}
        </button>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls}>{t("discount")}</label>
            <input name="discount" type="number" min="0" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} className={field} />
          </div>
          <div className="space-y-2 pt-5 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="pricesIncludeVat" checked={incVat} onChange={(e) => setIncVat(e.target.checked)} className="accent-amber-400" />
              {t("incVat")}
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="applySubsidy" checked={subsidy} onChange={(e) => setSubsidy(e.target.checked)} className="accent-amber-400" />
              {t("subsidy")}
            </label>
            {subsidy && !subsidyEligible(kwp) ? <p className="text-xs text-amber-300">{t("subsidyRange")}</p> : null}
          </div>
        </div>
        <div>
          <label className={labelCls}>{t("note")}</label>
          <textarea name="note" rows={3} defaultValue={draft.note} placeholder={t("notePlaceholder")} className={field} />
        </div>
      </div>

      <aside className="h-fit space-y-2 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-5 text-sm lg:sticky lg:top-24">
        <Line k={t("subtotal")} v={money(totals.subtotal)} />
        {totals.discount > 0 ? <Line k={t("discount")} v={`- ${money(totals.discount)}`} /> : null}
        <Line k={t("net")} v={money(totals.net)} />
        <Line k={t("vat")} v={money(totals.vat)} />
        <Line k={t("total")} v={money(totals.total)} strong />
        {totals.subsidy > 0 ? <Line k={t("subsidyLine")} v={`- ${money(totals.subsidy)}`} /> : null}
        <div className="border-t border-white/10 pt-2">
          <Line k={t("customerPays")} v={money(totals.customerPays)} strong big />
        </div>
        <div className="space-y-1 border-t border-white/10 pt-2 text-xs text-neutral-400">
          <Line k={t("yearlySavings")} v={money(totals.yearlySavings)} />
          <Line k={t("payback")} v={totals.paybackYears != null ? t("years", { n: totals.paybackYears }) : "-"} />
        </div>
        <button type="submit" disabled={pending} className={`${primaryBtn} mt-3 w-full`}>
          <Spin on={pending} />
          {draft.quoteId ? t("update") : t("create")}
        </button>
      </aside>
    </form>
  );
}

function Line({ k, v, strong, big }: { k: string; v: string; strong?: boolean; big?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className={strong ? "font-medium text-white" : "text-neutral-400"}>{k}</span>
      <span className={`tabular-nums ${strong ? "font-semibold text-white" : ""} ${big ? "text-lg text-amber-300" : ""}`}>{v}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- permit pack */

export function PermitForm({ customerId, utility, kwp }: { customerId: string; utility: "PEA" | "MEA" | null; kwp: number | null }) {
  const t = useTranslations("Saas.permit");
  const [state, action, pending] = useActionState(createPermitPackAction, null as ActionState | null);
  useActionToast(state);
  return (
    <form onSubmit={keepForm(action)} className="grid gap-4 sm:grid-cols-3">
      <input type="hidden" name="customerId" value={customerId} />
      <div>
        <label className={labelCls}>{t("utility")}</label>
        <select name="utility" defaultValue={utility ?? "PEA"} className={field}>
          <option value="PEA">{t("pea")}</option>
          <option value="MEA">{t("mea")}</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>{t("kwp")}</label>
        <input name="systemKwp" type="number" step="0.01" required defaultValue={kwp ?? 5} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("mode")}</label>
        <select name="mode" defaultValue="self" className={field}>
          <option value="self">{t("modeSelf")}</option>
          <option value="sell">{t("modeSell")}</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>{t("panelModel")}</label>
        <input name="panelModel" className={field} placeholder="JA Solar JAM72D42" />
      </div>
      <div>
        <label className={labelCls}>{t("panelWatt")}</label>
        <input name="panelWatt" type="number" required defaultValue={620} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("panelQty")}</label>
        <input name="panelQty" type="number" required defaultValue={Math.max(1, Math.ceil(((kwp ?? 5) * 1000) / 620))} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("inverterModel")}</label>
        <input name="inverterModel" className={field} placeholder="Huawei SUN2000-5KTL-L1" />
      </div>
      <div>
        <label className={labelCls}>{t("inverterKw")}</label>
        <input name="inverterKw" type="number" step="0.1" required defaultValue={kwp ?? 5} className={field} />
      </div>
      <div>
        <label className={labelCls}>{t("phase")}</label>
        <select name="phase" defaultValue="1" className={field}>
          <option value="1">1</option>
          <option value="3">3</option>
        </select>
      </div>
      <div>
        <label className={labelCls}>{t("roof")}</label>
        <select name="roof" defaultValue="metal" className={field}>
          {(["metal", "tile", "concrete", "other"] as const).map((r) => (
            <option key={r} value={r}>
              {t(`roofs.${r}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className={labelCls}>{t("battery")}</label>
        <input name="battery" className={field} placeholder={t("batteryPlaceholder")} />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-3">
        <input type="checkbox" name="peopleSolar" defaultChecked className="accent-amber-400" />
        {t("peopleSolar")}
      </label>
      <div className="sm:col-span-3">
        <button type="submit" disabled={pending} className={primaryBtn}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {pending ? t("working") : t("create")}
        </button>
        <p className="mt-2 text-xs text-neutral-500">{t("privacy")}</p>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- plan payment */

export function PlanPayForm({ plan, monthly, yearly, locale }: { plan: "pro"; monthly: number; yearly: number; locale: string }) {
  const t = useTranslations("Saas.plan");
  const [state, action, pending] = useActionState(reportSubscriptionAction, null as ActionState | null);
  useActionToast(state, t("reported"));
  return (
    <form onSubmit={keepForm(action)} className="space-y-3">
      <input type="hidden" name="plan" value={plan} />
      <select name="months" defaultValue="1" className={field} aria-label={t("period")}>
        <option value="1">{t("monthly", { price: thb(monthly, locale) })}</option>
        <option value="12">{t("yearly", { price: thb(yearly, locale) })}</option>
      </select>
      <input name="paymentRef" required minLength={3} placeholder={t("refPlaceholder")} className={field} aria-label={t("ref")} />
      <button type="submit" disabled={pending} className={`${primaryBtn} w-full`}>
        <Spin on={pending} />
        {t("report")}
      </button>
    </form>
  );
}

/* ---------------------------------------------------------------- customer answers a quote */

export function AnswerQuoteForm({ token, accent }: { token: string; accent: string }) {
  const t = useTranslations("Saas.public");
  const router = useRouter();
  const [state, action, pending] = useActionState(answerQuoteAction, null as ActionState | null);
  useActionToast(state, t("thanks"), () => router.refresh());
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Which button was pressed decides the answer.
        const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => action(fd));
      }}
      className="space-y-3 print:hidden"
    >
      <input type="hidden" name="token" value={token} />
      <label className="block text-sm font-medium text-neutral-700" htmlFor="sign-name">
        {t("signName")}
      </label>
      <input id="sign-name" name="name" className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-neutral-900" placeholder={t("signPlaceholder")} />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          name="answer"
          value="accepted"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-black disabled:opacity-50"
          style={{ background: accent }}
        >
          <Spin on={pending} />
          {t("accept")}
        </button>
        <button
          type="submit"
          name="answer"
          value="declined"
          disabled={pending}
          className="rounded-lg border border-neutral-300 px-5 py-2.5 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
        >
          {t("decline")}
        </button>
      </div>
    </form>
  );
}

/* ---------------------------------------------------------------- done-for-you filing */

export function OrderFilingForm({ permitId, price, days, locale }: { permitId: string; price: number; days: string; locale: string }) {
  const t = useTranslations("Saas.filing");
  const router = useRouter();
  const [state, action, pending] = useActionState(orderFilingAction, null as ActionState | null);
  useActionToast(state, t("ordered"), () => router.refresh());
  return (
    <form onSubmit={keepForm(action)} className="space-y-4">
      <input type="hidden" name="permitId" value={permitId} />
      <div className="grid gap-3 sm:grid-cols-2">
        {FILING_FILE_KINDS.map((k) => (
          <div key={k}>
            <label className={labelCls}>{t(`files.${k}`)}</label>
            <input type="file" name={`file_${k}`} multiple accept="image/jpeg,image/png,image/webp,application/pdf" className={`${field} file:mr-3 file:rounded file:border-0 file:bg-white/10 file:px-2 file:py-1 file:text-xs file:text-white`} />
          </div>
        ))}
      </div>
      <div>
        <label className={labelCls}>{t("note")}</label>
        <textarea name="note" rows={2} className={field} placeholder={t("notePlaceholder")} />
      </div>
      <label className="flex items-start gap-2 text-sm text-neutral-300">
        <input type="checkbox" name="consent" className="mt-1 accent-amber-400" />
        <span>{t("consent", { price: thb(price, locale) })}</span>
      </label>
      <button type="submit" disabled={pending} className={primaryBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        {t("order", { price: thb(price, locale) })}
      </button>
      <p className="text-xs text-neutral-500">{t("orderHint", { days })}</p>
    </form>
  );
}

export function FilingPayForm({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Saas.filing");
  const [state, action, pending] = useActionState(reportFilingPaymentAction, null as ActionState | null);
  useActionToast(state, t("payReported"));
  return (
    <form onSubmit={keepForm(action)} className="space-y-3">
      {children}
      <div className="flex flex-wrap gap-2">
        <input name="paymentRef" required minLength={3} placeholder={t("payRef")} className={`${field} max-w-xs`} aria-label={t("payRef")} />
        <button type="submit" disabled={pending} className={primaryBtn}>
          <Spin on={pending} />
          {t("payReport")}
        </button>
      </div>
    </form>
  );
}
