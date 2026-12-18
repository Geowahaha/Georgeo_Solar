"use client";

import { useActionState, useRef } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { chooseInstallerAction, postJobCommentAction, type ActionState } from "@/actions/marketplace";
import { field, ghostBtn, primaryBtn } from "./ui";
import { useActionToast } from "./use-action-toast";

export function CommentForm({ leadId, ownerKey }: { leadId: string; ownerKey: string }) {
  const t = useTranslations("Market.market");
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(postJobCommentAction, null as ActionState | null);
  useActionToast(state, undefined, () => {
    ref.current?.reset();
    router.refresh();
  });
  return (
    <form ref={ref} action={action} className="space-y-2">
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="key" value={ownerKey} />
      <textarea name="body" rows={3} required minLength={2} maxLength={1000} placeholder={t("commentPlaceholder")} className={field} />
      <button type="submit" disabled={pending} className={ghostBtn}>
        {t("commentSend")}
      </button>
    </form>
  );
}

export function ChooseInstallerButton({ leadId, ownerKey, offerId }: { leadId: string; ownerKey: string; offerId: string }) {
  const t = useTranslations("Market.market");
  const router = useRouter();
  const [state, action, pending] = useActionState(chooseInstallerAction, null as ActionState | null);
  useActionToast(state, t("chosenToast"), () => router.refresh());
  return (
    <form action={action}>
      <input type="hidden" name="leadId" value={leadId} />
      <input type="hidden" name="key" value={ownerKey} />
      <input type="hidden" name="offerId" value={offerId} />
      <button type="submit" disabled={pending} className={primaryBtn}>
        {t("choose")}
      </button>
    </form>
  );
}
