"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/i18n/navigation";
import {
  acceptOfferAction,
  claimJobAction,
  disputeFeeAction,
  replyToReviewAction,
  reportPaymentAction,
  updateOfferStatusAction,
  type ActionState,
} from "@/actions/marketplace";
import { OFFER_PIPELINE } from "@/lib/marketplace/config";
import { field, ghostBtn, labelCls, primaryBtn } from "./ui";
import { useActionToast } from "./use-action-toast";

export function AcceptOfferButton({ offerId, label }: { offerId: string; label: string }) {
  // On success the server action redirects to the lead page; only errors come back here.
  const [state, action, pending] = useActionState(acceptOfferAction, null as ActionState | null);
  useActionToast(state);
  return (
    <form action={action}>
      <input type="hidden" name="offerId" value={offerId} />
      <button type="submit" disabled={pending} className={primaryBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {label}
      </button>
    </form>
  );
}

export function ClaimJobButton({ leadId, label }: { leadId: string; label: string }) {
  // Redirects to the new lead page on success; only errors come back here.
  const [state, action, pending] = useActionState(claimJobAction, null as ActionState | null);
  useActionToast(state);
  return (
    <form action={action}>
      <input type="hidden" name="leadId" value={leadId} />
      <button type="submit" disabled={pending} className={primaryBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {label}
      </button>
    </form>
  );
}

export function OfferStatusForm({
  offerId,
  status,
  dealValue,
}: {
  offerId: string;
  status: string;
  dealValue: number | null;
}) {
  const t = useTranslations("Market.partner");
  const router = useRouter();
  const [state, action, pending] = useActionState(updateOfferStatusAction, null as ActionState | null);
  // Controlled: React resets uncontrolled fields after a form action, which would undo the choice on an error.
  const [st, setSt] = useState(OFFER_PIPELINE.includes(status as never) ? status : "contacted");
  const [deal, setDeal] = useState(dealValue != null ? String(dealValue) : "");
  useActionToast(state, t("saved"), () => router.refresh());
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <input type="hidden" name="offerId" value={offerId} />
      <div>
        <label className={labelCls} htmlFor="st">{t("pipeline")}</label>
        <select id="st" name="status" value={st} onChange={(e) => setSt(e.target.value)} className={field}>
          {OFFER_PIPELINE.map((s) => (
            <option key={s} value={s}>
              {t(`states.${s}`)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelCls} htmlFor="dv">{t("dealValue")}</label>
        <input id="dv" name="dealValue" inputMode="numeric" value={deal} onChange={(e) => setDeal(e.target.value)} className={field} />
      </div>
      <button type="submit" disabled={pending} className={primaryBtn}>
        {t("save")}
      </button>
    </form>
  );
}

export function DisputeForm({ offerId }: { offerId: string }) {
  const t = useTranslations("Market.partner");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(disputeFeeAction, null as ActionState | null);
  useActionToast(state, t("disputed"), () => router.refresh());
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs text-neutral-400 underline">
        {t("dispute")}
      </button>
    );
  }
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="offerId" value={offerId} />
      <label className={labelCls} htmlFor="dr">{t("disputeReason")}</label>
      <textarea id="dr" name="reason" rows={2} required minLength={5} maxLength={500} className={field} />
      <button type="submit" disabled={pending} className={ghostBtn}>
        {t("disputeSend")}
      </button>
    </form>
  );
}

/** Wraps the fee table: rows render checkboxes named offerIds. */
export function PayForm({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Market.partner");
  const router = useRouter();
  const [state, action, pending] = useActionState(reportPaymentAction, null as ActionState | null);
  useActionToast(state, t("payReported"), () => router.refresh());
  return (
    <form action={action} className="space-y-4">
      {children}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label className={labelCls} htmlFor="pr">{t("payRef")}</label>
          <input id="pr" name="paymentRef" required minLength={3} maxLength={120} className={field} />
        </div>
        <button type="submit" disabled={pending} className={primaryBtn}>
          {t("payReport")}
        </button>
      </div>
    </form>
  );
}

export function ReplyForm({ reviewId, current }: { reviewId: string; current: string | null }) {
  const t = useTranslations("Market.partner");
  const router = useRouter();
  const [state, action, pending] = useActionState(replyToReviewAction, null as ActionState | null);
  useActionToast(state, t("saved"), () => router.refresh());
  return (
    <form action={action} className="mt-3 flex flex-col gap-2 sm:flex-row">
      <input type="hidden" name="reviewId" value={reviewId} />
      <input name="reply" defaultValue={current ?? ""} placeholder={t("replyPlaceholder")} maxLength={1000} className={field} />
      <button type="submit" disabled={pending} className={ghostBtn}>
        {t("replySend")}
      </button>
    </form>
  );
}

export function CopyLink({ url }: { url: string }) {
  const t = useTranslations("Market.partner");
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <input readOnly value={url} className={field} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className={ghostBtn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast.success(t("copied"));
          } catch {
            /* clipboard blocked: the field is selectable */
          }
        }}
      >
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        {t("copy")}
      </button>
    </div>
  );
}
