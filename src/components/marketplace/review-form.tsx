"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, Loader2, Star } from "lucide-react";
import { submitReviewAction, type ActionState } from "@/actions/marketplace";
import { Link } from "@/i18n/navigation";
import { field, labelCls, primaryBtn } from "./ui";
import { keepForm, useActionToast } from "./use-action-toast";

function StarInput({ name, label, required }: { name: string; label: string; required?: boolean }) {
  const [v, setV] = useState(0);
  const [hover, setHover] = useState(0);
  return (
    <div>
      <p className={labelCls}>{label}</p>
      <input type="hidden" name={name} value={v || ""} required={required} />
      <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            aria-label={`${i}`}
            onMouseEnter={() => setHover(i)}
            onClick={() => setV(i)}
            className="p-0.5"
          >
            <Star className={`h-7 w-7 ${(hover || v) >= i ? "fill-amber-400 text-amber-400" : "text-white/25"}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function ReviewForm({ token, slug, defaultName }: { token: string; slug: string; defaultName: string }) {
  const t = useTranslations("Market.review");
  const ts = useTranslations("Market.store");
  const [state, action, pending] = useActionState(submitReviewAction, null as ActionState | null);
  const [done, setDone] = useState(false);
  useActionToast(state, undefined, () => setDone(true));

  if (done) {
    return (
      <div className="space-y-4 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
        <p className="text-lg font-semibold">{t("done")}</p>
        <Link href={`/installers/${slug}`} className="text-amber-300 underline">
          {t("viewStore")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={keepForm(action)} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <StarInput name="rating" label={t("overall")} required />
      <div className="grid gap-4 sm:grid-cols-3">
        <StarInput name="quality" label={ts("quality")} />
        <StarInput name="service" label={ts("service")} />
        <StarInput name="timeliness" label={ts("timeliness")} />
      </div>
      <div>
        <label className={labelCls} htmlFor="rv-name">{t("name")}</label>
        <input id="rv-name" name="reviewerName" required maxLength={80} defaultValue={defaultName} className={field} />
      </div>
      <div>
        <label className={labelCls} htmlFor="rv-body">{t("body")}</label>
        <textarea id="rv-body" name="body" rows={5} maxLength={2000} className={field} />
      </div>
      <button type="submit" disabled={pending} className={primaryBtn}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {t("submit")}
      </button>
    </form>
  );
}
