/**
 * Best-effort location fix.
 *
 * Browsers (Windows/Chrome especially) often answer first with a coarse IP- or
 * cell-based fix (±several km) and only later with the Wi-Fi/GPS one (±10–50 m).
 * `getCurrentPosition` returns that first coarse fix, so we watch for a few
 * seconds and keep the most accurate fix, stopping early once it is roof-level.
 */

/** Accuracy (m) good enough to put the pin straight on a roof. */
export const ROOF_ACCURACY_M = 60;
/** Above this the fix is only a rough area: ask the customer to confirm the pin. */
export const CONFIRM_ACCURACY_M = 100;
/** Above this the fix is useless for a house (IP-based): don't drop a pin at all. */
export const USELESS_ACCURACY_M = 3000;

export type Fix = { lat: number; lng: number; accuracy: number };
export type GeoFailure = "denied" | "unavailable" | "unsupported";

export function watchBestPosition(opts: {
  /** Called whenever a more accurate fix arrives. */
  onImprove: (fix: Fix) => void;
  /** Called once with the best fix (or the failure). */
  onDone: (best: Fix | null, failure: GeoFailure | null) => void;
  maxWaitMs?: number;
}): () => void {
  const { onImprove, onDone, maxWaitMs = 12_000 } = opts;
  if (typeof navigator === "undefined" || !navigator.geolocation || !window.isSecureContext) {
    onDone(null, "unsupported");
    return () => {};
  }

  let best: Fix | null = null;
  let finished = false;
  let watchId: number | null = null;

  const finish = (failure: GeoFailure | null) => {
    if (finished) return;
    finished = true;
    if (watchId != null) navigator.geolocation.clearWatch(watchId);
    clearTimeout(timer);
    onDone(best, best ? null : failure);
  };

  const timer = setTimeout(() => finish("unavailable"), maxWaitMs);

  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      const fix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      if (!best || fix.accuracy < best.accuracy) {
        best = fix;
        onImprove(fix);
      }
      if (fix.accuracy <= ROOF_ACCURACY_M) finish(null);
    },
    (err) => {
      if (err.code === err.PERMISSION_DENIED) finish("denied");
      // Timeouts / transient errors: keep waiting for the overall deadline.
    },
    { enableHighAccuracy: true, timeout: maxWaitMs, maximumAge: 0 },
  );

  return () => finish(null);
}

/** Zoom that shows roughly the whole uncertainty circle. */
export function zoomForAccuracy(m: number): number {
  if (m <= ROOF_ACCURACY_M) return 19;
  if (m <= 150) return 18;
  if (m <= 400) return 17;
  if (m <= 1000) return 16;
  if (m <= 3000) return 14;
  if (m <= 20000) return 12;
  return 10;
}

export function formatAccuracy(m: number, locale: string): string {
  return m >= 1000
    ? `${(m / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} ${locale.startsWith("th") ? "กม." : "km"}`
    : `${Math.round(m)} ${locale.startsWith("th") ? "ม." : "m"}`;
}
