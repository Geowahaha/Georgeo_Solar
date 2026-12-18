import { NextResponse } from "next/server";

/**
 * Roof + sunlight analysis for a pinned location, from two satellite-based sources:
 *
 * 1. PVGIS (EU Joint Research Centre, free, no key) — satellite-derived solar
 *    irradiance for the exact coordinates: kWh produced per kWp per year at the
 *    optimal tilt/orientation. Always on.
 * 2. Google Solar API buildingInsights (optional, needs GOOGLE_SOLAR_API_KEY) —
 *    the detected roof from aerial/satellite imagery: total area, each roof
 *    plane's tilt and facing direction, sunshine hours, max panels.
 *    Thailand is covered mostly at BASE quality under "expanded coverage".
 *
 * Both are best-effort; the form still works (customer draws the roof) when
 * either is unavailable.
 */

export type RoofSegment = {
  pitchDeg: number;
  azimuthDeg: number;
  areaM2: number;
  sunshineHours: number | null;
};

export type RoofInsights = {
  pvgis: { kwhPerKwpYear: number; optimalTiltDeg: number | null; optimalAzimuthDeg: number | null } | null;
  google: {
    quality: string | null;
    roofAreaM2: number | null;
    usableAreaM2: number | null;
    sunshineHoursPerYear: number | null;
    segments: RoofSegment[];
  } | null;
};

async function fetchPvgis(lat: number, lng: number): Promise<RoofInsights["pvgis"]> {
  const url = new URL("https://re.jrc.ec.europa.eu/api/v5_3/PVcalc");
  url.searchParams.set("lat", lat.toFixed(5));
  url.searchParams.set("lon", lng.toFixed(5));
  url.searchParams.set("peakpower", "1");
  url.searchParams.set("loss", "14");
  url.searchParams.set("optimalangles", "1");
  url.searchParams.set("outputformat", "json");
  try {
    const res = await fetch(url.toString(), { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      inputs?: { mounting_system?: { fixed?: { slope?: { value?: number }; azimuth?: { value?: number } } } };
      outputs?: { totals?: { fixed?: { E_y?: number } } };
    };
    const ey = d.outputs?.totals?.fixed?.E_y;
    if (typeof ey !== "number" || !Number.isFinite(ey)) return null;
    const fixed = d.inputs?.mounting_system?.fixed;
    return {
      kwhPerKwpYear: Math.round(ey),
      optimalTiltDeg: fixed?.slope?.value ?? null,
      // PVGIS aspect: 0 = south, -90 = east, 90 = west → convert to compass bearing.
      optimalAzimuthDeg: typeof fixed?.azimuth?.value === "number" ? (180 + fixed.azimuth.value + 360) % 360 : null,
    };
  } catch {
    return null;
  }
}

async function fetchGoogle(lat: number, lng: number): Promise<RoofInsights["google"]> {
  const key = process.env.GOOGLE_SOLAR_API_KEY;
  if (!key) return null;
  const url = new URL("https://solar.googleapis.com/v1/buildingInsights:findClosest");
  url.searchParams.set("location.latitude", lat.toFixed(6));
  url.searchParams.set("location.longitude", lng.toFixed(6));
  url.searchParams.set("requiredQuality", "BASE");
  url.searchParams.set("experiments", "EXPANDED_COVERAGE");
  url.searchParams.set("key", key);
  try {
    const res = await fetch(url.toString(), { cache: "no-store", signal: AbortSignal.timeout(9000) });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      imageryQuality?: string;
      solarPotential?: {
        maxArrayAreaMeters2?: number;
        maxSunshineHoursPerYear?: number;
        wholeRoofStats?: { areaMeters2?: number };
        roofSegmentStats?: {
          pitchDegrees?: number;
          azimuthDegrees?: number;
          stats?: { areaMeters2?: number; sunshineQuantiles?: number[] };
        }[];
      };
    };
    const sp = d.solarPotential;
    if (!sp) return null;
    const segments: RoofSegment[] = (sp.roofSegmentStats ?? [])
      .map((s) => ({
        pitchDeg: s.pitchDegrees ?? 0,
        azimuthDeg: s.azimuthDegrees ?? 0,
        areaM2: s.stats?.areaMeters2 ?? 0,
        sunshineHours: s.stats?.sunshineQuantiles?.length
          ? s.stats.sunshineQuantiles[Math.floor(s.stats.sunshineQuantiles.length / 2)]
          : null,
      }))
      .filter((s) => s.areaM2 > 1)
      .sort((a, b) => b.areaM2 - a.areaM2)
      .slice(0, 8);
    return {
      quality: d.imageryQuality ?? null,
      roofAreaM2: sp.wholeRoofStats?.areaMeters2 ?? null,
      usableAreaM2: sp.maxArrayAreaMeters2 ?? null,
      sunshineHoursPerYear: sp.maxSunshineHoursPerYear ?? null,
      segments,
    };
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = Number.parseFloat(searchParams.get("lat") ?? "");
  const lng = Number.parseFloat(searchParams.get("lng") ?? "");
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ pvgis: null, google: null } satisfies RoofInsights, { status: 400 });
  }
  const [pvgis, google] = await Promise.all([fetchPvgis(lat, lng), fetchGoogle(lat, lng)]);
  return NextResponse.json({ pvgis, google } satisfies RoofInsights, {
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}
