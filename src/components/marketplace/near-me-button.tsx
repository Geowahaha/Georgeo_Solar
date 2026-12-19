"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, LocateFixed } from "lucide-react";
import { usePathname, useRouter } from "@/i18n/navigation";
import { ghostBtn } from "./ui";

/** Puts the visitor's position in the URL (?lat=&lng=) so the directory sorts nearest first. */
export function NearMeButton({ q, province }: { q: string; province: string }) {
  const t = useTranslations("Market.directory");
  const router = useRouter();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={ghostBtn}
      disabled={busy}
      onClick={() => {
        if (!navigator.geolocation) return;
        setBusy(true);
        navigator.geolocation.getCurrentPosition(
          (p) => {
            const query: Record<string, string> = {
              lat: p.coords.latitude.toFixed(4),
              lng: p.coords.longitude.toFixed(4),
            };
            if (q) query.q = q;
            if (province) query.province = province;
            router.push({ pathname, query });
          },
          () => setBusy(false),
          { timeout: 15000 },
        );
      }}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
      {busy ? t("locating") : t("nearMe")}
    </button>
  );
}
