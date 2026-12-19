"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, LocateFixed } from "lucide-react";
import { field, ghostBtn, labelCls } from "./ui";

const RADII = [10, 20, 30, 50, 60, 80, 100, 150, 200, 300];

/** Shop base pin (hidden inputs baseLat/baseLng) + service radius, for distance matching. */
export function LocationField({
  lat,
  lng,
  radius,
}: {
  lat: number | null;
  lng: number | null;
  radius: number;
}) {
  const t = useTranslations("Market.join");
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(lat != null && lng != null ? { lat, lng } : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) return setErr(true);
    setBusy(true);
    setErr(false);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) });
        setBusy(false);
      },
      () => {
        setErr(true);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  return (
    <div className="grid gap-4 sm:grid-cols-[1fr_200px] sm:items-end">
      <div>
        <input type="hidden" name="baseLat" value={pos?.lat ?? ""} />
        <input type="hidden" name="baseLng" value={pos?.lng ?? ""} />
        <button type="button" onClick={locate} disabled={busy} className={ghostBtn}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
          {t("useLocation")}
        </button>
        <p className={`mt-2 text-xs ${err ? "text-red-300" : "text-neutral-400"}`}>
          {err ? t("locationError") : pos ? t("locationSet", { lat: pos.lat, lng: pos.lng }) : t("locationNone")}
        </p>
      </div>
      <div>
        <label className={labelCls} htmlFor="serviceRadiusKm">
          {t("radius")}
        </label>
        <select id="serviceRadiusKm" name="serviceRadiusKm" defaultValue={String(radius)} className={field}>
          {RADII.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-neutral-500 sm:col-span-2">{t("radiusHint")}</p>
    </div>
  );
}
