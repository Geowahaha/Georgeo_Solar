"use client";

import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Wallet } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import type { ActionState } from "@/actions/marketplace";
import { payPlanFromWalletAction } from "@/actions/saas";
import { topUpWalletAction } from "@/actions/wallet";
import { field, ghostBtn, labelCls, primaryBtn } from "@/components/marketplace/ui";
import { keepForm, useActionToast } from "@/components/marketplace/use-action-toast";
import { thb } from "@/lib/marketplace/format";
import { promptPaySvg } from "@/lib/marketplace/promptpay";

const Spin = ({ on }: { on: boolean }) => (on ? <Loader2 className="h-4 w-4 animate-spin" /> : null);

/**
 * Top up: pick an amount, scan the PromptPay QR (amount pre-filled), upload the slip.
 * The server checks the slip and credits the wallet at once when it can.
 */
export function TopUpForm({
  promptPayId,
  accountName,
  presets,
  min,
  max,
  locale,
}: {
  promptPayId: string;
  accountName: string;
  presets: readonly number[];
  min: number;
  max: number;
  locale: string;
}) {
  const t = useTranslations("Market.wallet");
  const router = useRouter();
  const [state, action, pending] = useActionState(topUpWalletAction, null as ActionState | null);
  const [amount, setAmount] = useState<number>(presets[1] ?? presets[0] ?? 1000);
  const [qr, setQr] = useState<string | null>(null);
  useActionToast(state, state?.ok ? (state.message === "credited" ? t("credited") : t("pending")) : undefined, () => router.refresh());

  useEffect(() => {
    let live = true;
    const valid = amount >= min && amount <= max;
    promptPaySvg(promptPayId, valid ? amount : undefined).then((svg) => live && setQr(svg));
    return () => {
      live = false;
    };
  }, [amount, promptPayId, min, max]);

  return (
    <form onSubmit={keepForm(action)} className="grid gap-5 md:grid-cols-[1fr_200px]">
      <div className="space-y-4">
        <div>
          <p className={labelCls}>{t("amount")}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAmount(p)}
                className={`${ghostBtn} ${amount === p ? "border-amber-400 text-amber-200" : ""}`}
              >
                {thb(p, locale)}
              </button>
            ))}
          </div>
          <input
            name="amount"
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step="0.01"
            required
            value={Number.isFinite(amount) ? amount : ""}
            onChange={(e) => setAmount(Number(e.target.value))}
            className={`${field} mt-2`}
            aria-label={t("amount")}
          />
        </div>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-neutral-300">
          <li>{t("step1")}</li>
          <li>{t("step2")}</li>
          <li>{t("step3")}</li>
        </ol>
        <div>
          <label className={labelCls} htmlFor="slip">
            {t("slip")}
          </label>
          <input id="slip" name="slip" type="file" accept="image/jpeg,image/png,image/webp" required className={`${field} mt-1`} />
        </div>
        <button type="submit" disabled={pending} className={`${primaryBtn} w-full sm:w-auto`}>
          <Spin on={pending} />
          <Wallet className="h-4 w-4" />
          {t("submit", { amount: thb(amount || 0, locale) })}
        </button>
      </div>
      <div className="text-center">
        {qr ? (
          <div className="mx-auto w-48 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} />
        ) : (
          <div className="mx-auto flex h-48 w-48 items-center justify-center rounded-xl border border-dashed border-white/20 p-3 text-xs text-neutral-500">
            {t("noQr")}
          </div>
        )}
        <p className="mt-2 text-sm font-semibold">{promptPayId}</p>
        <p className="text-xs text-neutral-400">{accountName}</p>
      </div>
    </form>
  );
}

/** Buy / renew JDSOLAR Pro from the wallet balance. */
export function PlanWalletForm({
  monthly,
  yearly,
  balance,
  locale,
}: {
  monthly: number;
  yearly: number;
  balance: number;
  locale: string;
}) {
  const t = useTranslations("Market.wallet");
  const router = useRouter();
  const [state, action, pending] = useActionState(payPlanFromWalletAction, null as ActionState | null);
  useActionToast(state, t("planPaid"), () => router.refresh());
  return (
    <form onSubmit={keepForm(action)} className="space-y-3">
      <p className="text-xs text-neutral-400">{t("balanceIs", { amount: thb(balance, locale) })}</p>
      <select name="months" defaultValue="1" className={field} aria-label={t("period")}>
        <option value="1">{t("monthly", { price: thb(monthly, locale) })}</option>
        <option value="12">{t("yearly", { price: thb(yearly, locale) })}</option>
      </select>
      <button type="submit" disabled={pending} className={`${primaryBtn} w-full`}>
        <Spin on={pending} />
        {t("payPlan")}
      </button>
    </form>
  );
}
