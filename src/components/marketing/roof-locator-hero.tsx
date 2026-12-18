"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMap, Marker as LeafletMarker } from "leaflet";
import "leaflet/dist/leaflet.css";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  Loader2,
  LocateFixed,
  MapPin,
  Move,
  RotateCcw,
  Search,
  Sun,
} from "lucide-react";
import { Link } from "@/i18n/navigation";
import { computeQuote } from "@/lib/subsidy/calc";
import { invertersForSize, SUBSIDY_THB } from "@/lib/subsidy/catalog";
import { formatThb } from "@/components/subsidy/format";
import { CONFIRM_ACCURACY_M, USELESS_ACCURACY_M, formatAccuracy, watchBestPosition, zoomForAccuracy } from "@/lib/maps/geolocate";
import { NASA_TILES, ROOF_PIN_HTML, ROOF_ZOOM, SATELLITE_TILES, TH_CENTER as START_CENTER } from "@/lib/maps/tiles";

/** Home hero: NASA Earth view → "use my current location" → fly down to the customer's roof. */
type Phase = "idle" | "locating" | "flying" | "located";
type GeoError = "denied" | "unavailable" | "unsupported" | "coarse" | null;
type Spot = { lat: number; lng: number; accuracy: number | null };
type SearchHit = { label: string; lat: number; lng: number };

/**
 * Map centre that keeps the roof pin clear of the result card: above it on
 * phones (card along the bottom), to the right of it on desktop (card on the left).
 */
function roofViewCenter(map: LeafletMap, lat: number, lng: number, zoom: number = ROOF_ZOOM) {
  const size = map.getSize();
  const desktop = size.x >= 640;
  const offset = desktop ? [-Math.min(240, size.x * 0.18), 0] : [0, size.y * 0.24];
  const p = map.project([lat, lng], zoom).add(offset as [number, number]);
  return map.unproject(p, zoom);
}

export function RoofLocatorHero({ customerCount = 0 }: { customerCount?: number }) {
  const t = useTranslations("Locator");
  const locale = useLocale();

  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const zoomCtlRef = useRef<import("leaflet").Control.Zoom | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [geoError, setGeoError] = useState<GeoError>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [address, setAddress] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Best-value 3 kW package — the same math the quote builder uses.
  const estimate = useMemo(() => {
    const cheapest = [...invertersForSize(3)].sort(
      (a, b) => (a.priceBySize[3] ?? Infinity) - (b.priceBySize[3] ?? Infinity),
    )[0];
    return computeQuote({
      sizeKw: 3,
      inverterId: cheapest.id,
      batteryId: null,
      extraPanels: 0,
      applySubsidy: true,
    });
  }, []);
  const num = (n: number) => formatThb(n, locale);

  const reverseGeocode = useCallback(async (lat: number, lng: number) => {
    setAddress(null);
    try {
      const res = await fetch(`/api/geocode?reverse=1&lat=${lat}&lng=${lng}`);
      const data = (await res.json()) as { label: string | null };
      setAddress(data.label ?? null);
    } catch {
      setAddress(null);
    }
  }, []);

  /** Drop / move the roof pin and make the map interactive. */
  const placePin = useCallback(
    (lat: number, lng: number, accuracy: number | null, fly: boolean, zoom: number = ROOF_ZOOM) => {
      const L = leafletRef.current;
      const map = mapRef.current;
      if (!L || !map) return;

      setGeoError(null);
      setHits([]);
      setSpot({ lat, lng, accuracy });
      void reverseGeocode(lat, lng);

      const icon = L.divIcon({
        className: "roof-pin",
        html: ROOF_PIN_HTML,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        markerRef.current = L.marker([lat, lng], { icon, draggable: true, autoPan: true })
          .addTo(map)
          .on("dragend", () => {
            const p = markerRef.current!.getLatLng();
            setSpot({ lat: p.lat, lng: p.lng, accuracy: null });
            void reverseGeocode(p.lat, p.lng);
          });
      }

      if (!zoomCtlRef.current) zoomCtlRef.current = L.control.zoom({ position: "topright" }).addTo(map);
      map.dragging.enable();
      map.touchZoom.enable();
      map.doubleClickZoom.enable();
      map.scrollWheelZoom.enable();

      if (fly) {
        setPhase("flying");
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (reduce) {
          map.setView(roofViewCenter(map, lat, lng, zoom), zoom);
          setPhase("located");
        } else {
          map.once("moveend", () => setPhase("located"));
          map.flyTo(roofViewCenter(map, lat, lng, zoom), zoom, { duration: 4, easeLinearity: 0.15 });
        }
      } else {
        setPhase("located");
      }
    },
    [reverseGeocode],
  );

  // Init map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;
      leafletRef.current = L;

      const small = window.innerWidth < 640;
      const map = L.map(containerRef.current, {
        zoomControl: false,
        attributionControl: true,
        // Page must stay scrollable until the customer chooses a location.
        dragging: false,
        touchZoom: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        worldCopyJump: true,
        minZoom: 2,
        maxZoom: 20,
      }).setView(START_CENTER, small ? 4 : 5);
      mapRef.current = map;

      L.tileLayer(NASA_TILES.url, { maxNativeZoom: 8, maxZoom: 9, attribution: NASA_TILES.attribution }).addTo(map);
      L.tileLayer(SATELLITE_TILES.url, {
        minZoom: 10,
        maxNativeZoom: 19,
        maxZoom: 20,
        attribution: SATELLITE_TILES.attribution,
      }).addTo(map);
      map.attributionControl.setPrefix(false);

      map.on("click", (e) => {
        const z = map.getZoom();
        placePin(e.latlng.lat, e.latlng.lng, null, z < 15);
      });

      setMapReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
      zoomCtlRef.current = null;
    };
  }, [placePin]);

  const stopWatchRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopWatchRef.current?.(), []);

  const useMyLocation = () => {
    stopWatchRef.current?.();
    setGeoError(null);
    setPhase("locating");
    // Watch for a few seconds: the first answer is often a coarse IP/cell guess.
    stopWatchRef.current = watchBestPosition({
      onImprove: () => {},
      onDone: (best, failure) => {
        stopWatchRef.current = null;
        if (!best || best.accuracy > USELESS_ACCURACY_M) {
          setPhase(spot ? "located" : "idle");
          setGeoError(best ? "coarse" : (failure ?? "unavailable"));
          return;
        }
        placePin(best.lat, best.lng, best.accuracy, true, zoomForAccuracy(best.accuracy));
      },
    });
  };

  const reset = () => {
    markerRef.current?.remove();
    markerRef.current = null;
    setSpot(null);
    setAddress(null);
    setPhase("idle");
    const map = mapRef.current;
    if (map) {
      zoomCtlRef.current?.remove();
      zoomCtlRef.current = null;
      map.dragging.disable();
      map.touchZoom.disable();
      map.scrollWheelZoom.disable();
      map.doubleClickZoom.disable();
      map.flyTo(START_CENTER, window.innerWidth < 640 ? 4 : 5, { duration: 2 });
    }
  };

  const onQuery = (v: string) => {
    setQuery(v);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (v.trim().length < 3) {
      setHits([]);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/geocode?q=${encodeURIComponent(v.trim())}`);
        const data = (await res.json()) as { results?: SearchHit[] };
        setHits(data.results ?? []);
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 450);
  };

  const located = phase === "located" && spot;
  const busy = phase === "locating" || phase === "flying";
  const quoteHref = spot
    ? {
        pathname: "/subsidy" as const,
        query: {
          lat: spot.lat.toFixed(6),
          lng: spot.lng.toFixed(6),
          ...(address ? { addr: address } : {}),
        },
      }
    : "/subsidy";

  return (
    <section className="relative isolate h-[92svh] min-h-[560px] w-full overflow-hidden bg-black">
      {/* Map: NASA Earth → satellite roof view */}
      <div ref={containerRef} className="roof-map absolute inset-0 z-0" aria-label={t("mapLabel")} />

      {/* Legibility gradients (don't block map clicks) */}
      <div
        aria-hidden
        className={`pointer-events-none absolute inset-0 z-[400] transition-opacity duration-700 ${
          located ? "opacity-0" : "opacity-100"
        } bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.15),rgba(0,0,0,0.75)_75%)]`}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[400] h-1/2 bg-gradient-to-t from-black/85 to-transparent"
      />

      {/* Idle / locating: the single big action */}
      {!located ? (
        <div
          className={`pointer-events-none absolute inset-0 z-[500] flex flex-col items-center justify-end px-5 pb-10 text-center transition-opacity duration-500 sm:justify-center sm:pb-0 ${
            phase === "flying" ? "opacity-0" : "opacity-100"
          }`}
        >
          <p className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-amber-300/40 bg-black/50 px-3.5 py-1.5 text-xs font-semibold text-amber-200 backdrop-blur">
            <Sun className="h-3.5 w-3.5" />
            {t("eyebrow", { amount: num(SUBSIDY_THB) })}
          </p>
          <h1 className="mt-5 max-w-3xl text-[32px] leading-[1.12] font-bold tracking-tight text-white drop-shadow-[0_2px_20px_rgba(0,0,0,0.6)] sm:text-[54px]">
            {t("title")}
          </h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/80 sm:text-lg">{t("subtitle")}</p>

          <button
            type="button"
            onClick={useMyLocation}
            disabled={!mapReady || busy}
            className="locate-btn pointer-events-auto mt-8 inline-flex w-full max-w-sm items-center justify-center gap-3 rounded-full bg-amber-400 px-8 py-4 text-[17px] font-bold text-black transition hover:bg-amber-300 disabled:cursor-wait disabled:opacity-80 sm:w-auto"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <LocateFixed className="h-5 w-5" />}
            {phase === "locating" ? t("locating") : t("useLocation")}
          </button>

          {geoError ? (
            <p role="alert" className="pointer-events-auto mt-4 max-w-md rounded-xl bg-red-950/80 px-4 py-2.5 text-sm text-red-100 backdrop-blur">
              {t(`error.${geoError}`)}
            </p>
          ) : null}

          {/* Fallback: search an address */}
          <div className="pointer-events-auto relative mt-5 w-full max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-white/50" />
            <input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              className="w-full rounded-full border border-white/20 bg-black/55 py-3 pr-10 pl-11 text-sm text-white placeholder:text-white/50 backdrop-blur focus:border-amber-300 focus:outline-none"
            />
            {searching ? (
              <Loader2 className="absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 animate-spin text-white/60" />
            ) : null}
            {hits.length > 0 ? (
              <ul className="absolute right-0 bottom-full left-0 mb-2 max-h-64 overflow-auto rounded-2xl border border-white/15 bg-neutral-950/95 text-left text-sm shadow-2xl backdrop-blur sm:top-full sm:bottom-auto sm:mt-2 sm:mb-0">
                {hits.map((h) => (
                  <li key={`${h.lat},${h.lng}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery("");
                        placePin(h.lat, h.lng, null, true);
                      }}
                      className="flex w-full items-start gap-2 px-4 py-3 text-white/90 hover:bg-white/10"
                    >
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                      <span className="line-clamp-2">{h.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
          <p className="mt-3 text-xs text-white/55">{t("tapHint")}</p>
          {customerCount > 0 ? (
            <p className="mt-2 text-xs font-medium text-amber-200/80">
              {t("trust", { count: num(customerCount) })}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Located: roof card */}
      {located && spot ? (
        <div className="roof-card absolute inset-x-3 bottom-3 z-[500] mx-auto max-w-lg sm:inset-x-auto sm:left-8 sm:mx-0 sm:w-[440px] rounded-3xl border border-white/15 bg-neutral-950/90 p-5 text-white shadow-[0_20px_60px_rgba(0,0,0,0.6)] backdrop-blur-xl sm:bottom-6 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
              <Check className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-bold">
                {spot.accuracy != null && spot.accuracy > CONFIRM_ACCURACY_M ? t("foundTitleApprox") : t("foundTitle")}
              </p>
              <p className="mt-0.5 line-clamp-2 text-sm text-white/65">
                {address ?? `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`}
              </p>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-amber-200/90">
                <Move className="h-3.5 w-3.5" />
                {spot.accuracy != null
                  ? t("dragHintAccuracy", { m: formatAccuracy(spot.accuracy, locale) })
                  : t("dragHint")}
              </p>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-white/5 px-2 py-3">
              <dt className="text-[11px] text-white/55">{t("estSystem")}</dt>
              <dd className="mt-0.5 text-[15px] font-bold">{estimate.dcKwp.toFixed(1)} kWp</dd>
            </div>
            <div className="rounded-2xl bg-white/5 px-2 py-3">
              <dt className="text-[11px] text-white/55">{t("estSavings")}</dt>
              <dd className="mt-0.5 text-[15px] font-bold">฿{num(estimate.estAnnualSavingsThb)}</dd>
            </div>
            <div className="rounded-2xl bg-amber-400/15 px-2 py-3">
              <dt className="text-[11px] text-amber-200/80">{t("estPay")}</dt>
              <dd className="mt-0.5 text-[15px] font-bold text-amber-300">฿{num(estimate.customerPays)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-center text-[11px] text-white/45">
            {t("estNote", { total: num(estimate.totalInclVat), subsidy: num(estimate.subsidy) })}
          </p>

          <Link
            href={quoteHref}
            className="locate-btn mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-4 text-[16px] font-bold text-black transition hover:bg-amber-300"
          >
            {t("cta")}
            <ArrowRight className="h-5 w-5" />
          </Link>
          <div className="mt-3 flex justify-center gap-5 text-xs text-white/60">
            <button type="button" onClick={useMyLocation} className="inline-flex items-center gap-1 hover:text-white">
              <LocateFixed className="h-3.5 w-3.5" />
              {t("relocate")}
            </button>
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 hover:text-white">
              <RotateCcw className="h-3.5 w-3.5" />
              {t("startOver")}
            </button>
          </div>
          {geoError ? (
            <p role="alert" className="mt-2 text-center text-xs text-red-300">
              {t(`error.${geoError}`)}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
