"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LayerGroup, Map as LeafletMap, Marker as LeafletMarker, Polygon } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useLocale, useTranslations } from "next-intl";
import {
  Check,
  Compass as CompassIcon,
  Home,
  Lightbulb,
  Loader2,
  LocateFixed,
  MapPin,
  PenLine,
  Ruler,
  Search,
  Sparkles,
  SunMedium,
  Undo2,
  X,
  ZoomIn,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PANEL, type SystemSizeKw } from "@/lib/subsidy/catalog";
import {
  bestSegment,
  compassFromAzimuth,
  googleMapsLink,
  orientationFactor,
  panelsThatFit,
  PANEL_AREA_M2,
  polygonAreaM2,
  recommendSize,
  roofTypeFromSegments,
  type LatLng,
  type RoofType,
} from "@/lib/subsidy/roof";
import { YIELD_KWH_PER_KWP_YEAR } from "@/lib/subsidy/catalog";
import { CONFIRM_ACCURACY_M, USELESS_ACCURACY_M, formatAccuracy, watchBestPosition, zoomForAccuracy } from "@/lib/maps/geolocate";
import { NASA_TILES, ROOF_PIN_HTML, ROOF_ZOOM, ROOF_ZOOM_OK, SATELLITE_TILES, TH_CENTER } from "@/lib/maps/tiles";
import type { RoofInsights } from "@/app/api/roof-insights/route";

/** What the form submits about the site (hidden input "site", JSON). */
export type SiteInfo = {
  lat: number;
  lng: number;
  zoom: number;
  roofAreaM2: number | null;
  roofSource: "satellite" | "drawn" | null;
  roofType: RoofType | null;
  facingDeg: number | null;
  pitchDeg: number | null;
  yieldKwhPerKwp: number;
  panelsFit: number | null;
  recommendedKw: SystemSizeKw | null;
};

type Props = {
  initial?: { lat: number; lng: number } | null;
  onChange?: (site: SiteInfo | null) => void;
};

type Hit = { label: string; lat: number; lng: number };

export function RoofPinMap({ initial, onChange }: Props) {
  const t = useTranslations("RoofMap");
  const locale = useLocale();
  const nf = (n: number, d = 0) =>
    new Intl.NumberFormat(locale === "th" ? "th-TH" : "en-US", { maximumFractionDigits: d }).format(n);

  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const LRef = useRef<typeof import("leaflet") | null>(null);
  const pinRef = useRef<LeafletMarker | null>(null);
  const drawLayerRef = useRef<LayerGroup | null>(null);
  const polyRef = useRef<Polygon | null>(null);
  const drawingRef = useRef(false);

  const [ready, setReady] = useState(false);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(initial ?? null);
  const [zoom, setZoom] = useState(initial ? ROOF_ZOOM : 6);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<"denied" | "unavailable" | "unsupported" | "coarse" | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  /** Pin came from a rough location fix: the customer must drag/tap it onto their roof. */
  const [unconfirmed, setUnconfirmed] = useState(false);
  const stopWatchRef = useRef<(() => void) | null>(null);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [drawing, setDrawing] = useState(false);
  const [outline, setOutline] = useState<LatLng[]>([]);

  const [insights, setInsights] = useState<RoofInsights | null>(null);
  const [analysing, setAnalysing] = useState(false);

  /* ---------- map ---------- */

  const movePin = useCallback((lat: number, lng: number, fly: boolean) => {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    setPin({ lat, lng });
    setGeoError(null);
    setUnconfirmed(false);
    if (pinRef.current) pinRef.current.setLatLng([lat, lng]);
    else {
      pinRef.current = L.marker([lat, lng], {
        draggable: true,
        autoPan: true,
        icon: L.divIcon({ className: "roof-pin", html: ROOF_PIN_HTML, iconSize: [28, 28], iconAnchor: [14, 14] }),
      })
        .addTo(map)
        .on("dragend", () => {
          const p = pinRef.current!.getLatLng();
          stopWatchRef.current?.();
          setAccuracy(null);
          setUnconfirmed(false);
          setPin({ lat: p.lat, lng: p.lng });
        });
    }
    if (fly) map.flyTo([lat, lng], ROOF_ZOOM, { duration: 2.2 });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !boxRef.current) return;
      LRef.current = L;
      const map = L.map(boxRef.current, {
        zoomControl: false,
        scrollWheelZoom: false, // avoid hijacking page scroll; pinch / buttons / double-tap still zoom
        maxZoom: 20,
        minZoom: 3,
      }).setView(initial ? [initial.lat, initial.lng] : TH_CENTER, initial ? ROOF_ZOOM : 6);
      mapRef.current = map;
      L.tileLayer(NASA_TILES.url, { maxNativeZoom: 8, maxZoom: 9, attribution: NASA_TILES.attribution }).addTo(map);
      L.tileLayer(SATELLITE_TILES.url, {
        minZoom: 10,
        maxNativeZoom: 19,
        maxZoom: 20,
        attribution: SATELLITE_TILES.attribution,
      }).addTo(map);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      map.attributionControl.setPrefix(false);
      drawLayerRef.current = L.layerGroup().addTo(map);

      map.on("zoomend", () => setZoom(map.getZoom()));
      map.on("click", (e) => {
        if (drawingRef.current) {
          setOutline((o) => [...o, [e.latlng.lat, e.latlng.lng]]);
        } else {
          stopWatchRef.current?.();
          setAccuracy(null);
          movePin(e.latlng.lat, e.latlng.lng, map.getZoom() < 15);
        }
      });
      if (initial) movePin(initial.lat, initial.lng, false);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      pinRef.current = null;
    };
    // initial is only read once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movePin]);

  // Draw the roof outline.
  useEffect(() => {
    const L = LRef.current;
    const layer = drawLayerRef.current;
    if (!L || !layer) return;
    layer.clearLayers();
    polyRef.current = null;
    if (outline.length === 0) return;
    outline.forEach((p) =>
      L.circleMarker(p, { radius: 5, color: "#fff", weight: 2, fillColor: "#fbbf24", fillOpacity: 1 }).addTo(layer),
    );
    if (outline.length >= 2) {
      polyRef.current = L.polygon(outline, {
        color: "#fbbf24",
        weight: 2,
        fillColor: "#fbbf24",
        fillOpacity: 0.25,
        dashArray: drawing ? "6 6" : undefined,
      }).addTo(layer);
    }
  }, [outline, drawing]);

  useEffect(() => {
    drawingRef.current = drawing;
  }, [drawing]);

  /* ---------- satellite roof analysis ---------- */

  useEffect(() => {
    if (!pin) return;
    setAnalysing(true);
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/roof-insights?lat=${pin.lat.toFixed(6)}&lng=${pin.lng.toFixed(6)}`, {
          signal: ctl.signal,
        });
        setInsights((await res.json()) as RoofInsights);
      } catch {
        if (!ctl.signal.aborted) setInsights(null);
      } finally {
        if (!ctl.signal.aborted) setAnalysing(false);
      }
    }, 600);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [pin]);

  const site = useMemo<SiteInfo | null>(() => {
    if (!pin || unconfirmed) return null;
    const segs = insights?.google?.segments ?? [];
    const best = bestSegment(segs);
    const drawnArea = outline.length >= 3 ? polygonAreaM2(outline) : null;

    // Customer's own outline wins (they confirmed it); otherwise the detected roof.
    let roofAreaM2: number | null = null;
    let roofSource: SiteInfo["roofSource"] = null;
    let panelsFit: number | null = null;
    if (drawnArea && !drawing) {
      roofAreaM2 = drawnArea;
      roofSource = "drawn";
      panelsFit = panelsThatFit(drawnArea);
    } else if (insights?.google?.roofAreaM2) {
      roofAreaM2 = insights.google.roofAreaM2;
      roofSource = "satellite";
      panelsFit = insights.google.usableAreaM2
        ? Math.floor(insights.google.usableAreaM2 / PANEL_AREA_M2)
        : panelsThatFit(roofAreaM2);
    }

    const factor = best ? orientationFactor(best.azimuthDeg, best.pitchDeg) : 1;
    const base = insights?.pvgis?.kwhPerKwpYear ?? YIELD_KWH_PER_KWP_YEAR;
    return {
      lat: pin.lat,
      lng: pin.lng,
      zoom,
      roofAreaM2: roofAreaM2 != null ? Math.round(roofAreaM2) : null,
      roofSource,
      roofType: roofTypeFromSegments(segs),
      facingDeg: best ? Math.round(best.azimuthDeg) : null,
      pitchDeg: best ? Math.round(best.pitchDeg) : null,
      yieldKwhPerKwp: Math.round(base * factor),
      panelsFit,
      recommendedKw: panelsFit != null ? recommendSize(panelsFit) : null,
    };
  }, [pin, unconfirmed, zoom, insights, outline, drawing]);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => {
    onChangeRef.current?.(site);
  }, [site]);

  /* ---------- actions ---------- */

  const locate = () => {
    stopWatchRef.current?.();
    setLocating(true);
    setGeoError(null);
    const map = mapRef.current;
    stopWatchRef.current = watchBestPosition({
      // Show progress while the device refines its fix (Wi-Fi/GPS often lands a few seconds later).
      onImprove: (fix) => {
        setAccuracy(fix.accuracy);
        if (fix.accuracy <= USELESS_ACCURACY_M) {
          movePin(fix.lat, fix.lng, false);
          map?.flyTo([fix.lat, fix.lng], zoomForAccuracy(fix.accuracy), { duration: 1.2 });
          if (fix.accuracy > CONFIRM_ACCURACY_M) setUnconfirmed(true);
        } else {
          map?.flyTo([fix.lat, fix.lng], zoomForAccuracy(fix.accuracy), { duration: 1.2 });
        }
      },
      onDone: (best, failure) => {
        setLocating(false);
        stopWatchRef.current = null;
        if (!best) return setGeoError(failure ?? "unavailable");
        if (best.accuracy > USELESS_ACCURACY_M) {
          // IP-based guess (desktop without Wi-Fi location): never pretend it's their house.
          setGeoError("coarse");
        }
      },
    });
  };

  useEffect(() => () => stopWatchRef.current?.(), []);

  const onQuery = (v: string) => {
    setQuery(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (v.trim().length < 3) return setHits([]);
    searchTimer.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(v.trim())}`);
        setHits(((await res.json()) as { results?: Hit[] }).results ?? []);
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 450);
  };

  const zoomToRoof = () => {
    if (pin) mapRef.current?.flyTo([pin.lat, pin.lng], ROOF_ZOOM, { duration: 1.2 });
  };

  const startDrawing = () => {
    setOutline([]);
    setDrawing(true);
    if (pin && zoom < ROOF_ZOOM_OK) zoomToRoof();
  };

  const zoomOk = zoom >= ROOF_ZOOM_OK;
  const facing = site?.facingDeg != null ? compassFromAzimuth(site.facingDeg) : null;

  return (
    <div id="roof-site" className="scroll-mt-24 space-y-3">
      {/* Controls */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={locate}
          disabled={!ready || locating}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-[15px] font-bold text-black transition hover:bg-amber-300 disabled:opacity-70"
        >
          {locating ? <Loader2 className="h-5 w-5 animate-spin" /> : <LocateFixed className="h-5 w-5" />}
          {locating ? t("locating") : t("useLocation")}
        </button>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            className="w-full rounded-xl border border-white/15 bg-neutral-950 py-3 pr-9 pl-9 text-sm text-white placeholder:text-neutral-500 focus:border-amber-400 focus:outline-none"
          />
          {searching ? (
            <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-neutral-500" />
          ) : null}
          {hits.length > 0 ? (
            <ul className="absolute inset-x-0 top-full z-[1000] mt-1 max-h-60 overflow-auto rounded-xl border border-white/15 bg-neutral-950 text-sm shadow-2xl">
              {hits.map((h) => (
                <li key={`${h.lat},${h.lng}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setHits([]);
                      stopWatchRef.current?.();
                      setAccuracy(null);
                      movePin(h.lat, h.lng, true);
                    }}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-neutral-200 hover:bg-white/10"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                    <span className="line-clamp-2">{h.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
      {geoError ? (
        <p role="alert" className="rounded-lg bg-red-950/60 px-3 py-2 text-sm text-red-200">
          {t(`error.${geoError}`)}
        </p>
      ) : null}

      {/* Accuracy tip */}
      <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2.5 text-[13px] leading-relaxed text-amber-100">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        {t("tip")}
      </p>

      {/* Map */}
      <div className="relative isolate overflow-hidden rounded-2xl border border-white/15">
        <div ref={boxRef} className="roof-map h-[360px] w-full sm:h-[440px]" />

        {/* Zoom status */}
        <div className="pointer-events-none absolute top-3 left-3 z-[500] flex flex-col items-start gap-2">
          {pin && unconfirmed ? (
            <span className="inline-flex max-w-[16rem] items-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black shadow-lg">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              {t("confirmPin")}
            </span>
          ) : pin ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-lg backdrop-blur",
                zoomOk ? "bg-emerald-500/90 text-white" : "bg-black/75 text-amber-200",
              )}
            >
              {zoomOk ? <Check className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
              {zoomOk ? t("zoomOk") : t("zoomMore")}
            </span>
          ) : (
            <span className="rounded-full bg-black/75 px-3 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur">
              {t("tapToPin")}
            </span>
          )}
          {accuracy != null ? (
            <span className="rounded-full bg-black/70 px-3 py-1 text-[11px] text-white/80 backdrop-blur">
              {locating
                ? t("refining", { m: formatAccuracy(accuracy, locale) })
                : t("accuracy", { m: formatAccuracy(accuracy, locale) })}
            </span>
          ) : null}
        </div>

        {pin && !zoomOk && !unconfirmed ? (
          <button
            type="button"
            onClick={zoomToRoof}
            className="absolute top-3 right-3 z-[500] inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1.5 text-xs font-bold text-black shadow-lg"
          >
            <ZoomIn className="h-3.5 w-3.5" />
            {t("zoomToRoof")}
          </button>
        ) : null}

        {/* Drawing toolbar */}
        {drawing ? (
          <div className="absolute bottom-3 left-3 right-14 z-[500] rounded-2xl bg-black/85 p-3 text-white shadow-xl backdrop-blur">
            <p className="text-xs text-white/80">
              {t("drawHelp")} · {t("drawPoints", { n: outline.length })}
              {outline.length >= 3 ? ` · ≈ ${nf(polygonAreaM2(outline))} ${t("m2")}` : ""}
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setOutline((o) => o.slice(0, -1))}
                disabled={outline.length === 0}
                className="inline-flex items-center gap-1 rounded-lg border border-white/25 px-3 py-1.5 text-xs disabled:opacity-40"
              >
                <Undo2 className="h-3.5 w-3.5" /> {t("undo")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOutline([]);
                  setDrawing(false);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/25 px-3 py-1.5 text-xs"
              >
                <X className="h-3.5 w-3.5" /> {t("cancel")}
              </button>
              <button
                type="button"
                onClick={() => setDrawing(false)}
                disabled={outline.length < 3}
                className="ml-auto inline-flex items-center gap-1 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" /> {t("done")}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Hidden fields for the server */}
      <input type="hidden" name="mapLink" value={pin ? googleMapsLink(pin.lat, pin.lng) : ""} />
      <input type="hidden" name="site" value={site ? JSON.stringify(site) : ""} />

      {/* Satellite roof analysis */}
      {pin ? (
        <div className="rounded-2xl border border-white/10 bg-neutral-950/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-amber-300" />
              {t("analysisTitle")}
            </p>
            {analysing ? <Loader2 className="h-4 w-4 animate-spin text-neutral-400" /> : null}
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Stat
              icon={<Ruler className="h-4 w-4" />}
              label={t("roofArea")}
              value={site?.roofAreaM2 != null ? `${nf(site.roofAreaM2)} ${t("m2")}` : t("drawToMeasure")}
              sub={site?.roofSource ? t(`source.${site.roofSource}`) : undefined}
              muted={site?.roofAreaM2 == null}
            />
            <Stat
              icon={<Home className="h-4 w-4" />}
              label={t("roofType")}
              value={site?.roofType ? t(`type.${site.roofType}`) : t("surveyConfirms")}
              muted={!site?.roofType}
            />
            <Stat
              icon={<CompassIcon className="h-4 w-4" />}
              label={t("facing")}
              value={facing ? `${t(`dir.${facing}`)} · ${site?.pitchDeg}°` : t("surveyConfirms")}
              sub={facing ? t("facingSub") : undefined}
              muted={!facing}
            />
            <Stat
              icon={<SunMedium className="h-4 w-4" />}
              label={t("sun")}
              value={`${nf(site?.yieldKwhPerKwp ?? YIELD_KWH_PER_KWP_YEAR)} ${t("yieldUnit")}`}
              sub={insights?.pvgis ? t("sunSourcePvgis") : t("sunSourceAvg")}
            />
            <Stat
              icon={<PenLine className="h-4 w-4" />}
              label={t("panelsFit")}
              value={
                site?.panelsFit != null
                  ? t("panelsValue", { n: site.panelsFit, kwp: nf((site.panelsFit * PANEL.watt) / 1000, 1) })
                  : "—"
              }
              muted={site?.panelsFit == null}
            />
            <Stat
              icon={<Sparkles className="h-4 w-4" />}
              label={t("recommended")}
              value={
                site?.recommendedKw
                  ? `${site.recommendedKw} kW`
                  : site?.panelsFit != null
                    ? t("tooSmall")
                    : "—"
              }
              highlight={!!site?.recommendedKw}
              muted={!site?.recommendedKw}
            />
          </dl>

          {!drawing ? (
            <button
              type="button"
              onClick={startDrawing}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/50 px-4 py-2.5 text-sm font-semibold text-amber-200 hover:bg-amber-400/10"
            >
              <PenLine className="h-4 w-4" />
              {outline.length >= 3 ? t("redraw") : t("draw")}
            </button>
          ) : null}
          <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">{t("disclaimer")}</p>
        </div>
      ) : null}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
  muted,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  muted?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className={cn("rounded-xl px-3 py-2.5", highlight ? "bg-amber-400/15" : "bg-white/5")}>
      <dt className="flex items-center gap-1.5 text-[11px] text-neutral-400">
        <span className={highlight ? "text-amber-300" : "text-neutral-500"}>{icon}</span>
        {label}
      </dt>
      <dd
        className={cn(
          "mt-1 text-sm font-semibold",
          highlight ? "text-amber-300" : muted ? "text-neutral-400" : "text-white",
        )}
      >
        {value}
      </dd>
      {sub ? <p className="mt-0.5 text-[10px] text-neutral-500">{sub}</p> : null}
    </div>
  );
}
