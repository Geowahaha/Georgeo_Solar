"use client";

import { startTransition, useEffect } from "react";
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

/**
 * Submit handler that keeps what the person typed. React resets uncontrolled fields after a
 * `<form action>` runs, which would wipe a long form on a validation error.
 * Usage: `<form onSubmit={keepForm(formAction)}>`.
 */
export function keepForm(dispatch: (fd: FormData) => void) {
  return (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => dispatch(fd));
  };
}
