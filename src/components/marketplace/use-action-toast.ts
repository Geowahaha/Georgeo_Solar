"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { ActionState } from "@/actions/marketplace";

/** Toast the result of a marketplace server action; error codes map to Market.errors. */
export function useActionToast(state: ActionState | null, success?: string, onOk?: () => void) {
  const te = useTranslations("Market.errors");
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (success) toast.success(success);
      onOk?.();
    } else {
      toast.error(te.has(state.code) ? te(state.code) : te("server"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
