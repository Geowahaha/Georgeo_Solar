import { PANEL, SYSTEM_SIZES, type SystemSizeKw } from "./catalog";

export type LatLng = [number, number];

/**
 * Share of a roof outline that can actually take panels: leaves room for
 * edge setbacks, ridges, vents and the side facing away from the sun.
 * Conservative on purpose: a surveyor confirms on site.
 */
export const USABLE_ROOF_RATIO = 0.6;

const EARTH_R = 6_371_008.8;

/** Area of a small lat/lng polygon in m² (local equirectangular projection + shoelace). */
export function polygonAreaM2(points: LatLng[]): number {
  if (points.length < 3) return 0;
  const lat0 = (points.reduce((s, p) => s + p[0], 0) / points.length) * (Math.PI / 180);
  const xy = points.map(([la, ln]) => [
    ((ln * Math.PI) / 180) * EARTH_R * Math.cos(lat0),
    ((la * Math.PI) / 180) * EARTH_R,
  ]);
  let a = 0;
  for (let i = 0; i < xy.length; i++) {
    const [x1, y1] = xy[i];
    const [x2, y2] = xy[(i + 1) % xy.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

export const PANEL_AREA_M2 = PANEL.lengthM * PANEL.widthM;

export function panelsThatFit(roofAreaM2: number): number {
  return Math.max(0, Math.floor((roofAreaM2 * USABLE_ROOF_RATIO) / PANEL_AREA_M2));
}

/** Largest package whose base panel count fits; null when even 3 kW doesn't fit. */
export function recommendSize(panels: number): SystemSizeKw | null {
  const fits = [...SYSTEM_SIZES].sort((a, b) => b.kw - a.kw).find((s) => s.basePanels <= panels);
  return fits ? fits.kw : null;
}

export function googleMapsLink(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

export type Compass = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export function compassFromAzimuth(deg: number): Compass {
  const dirs: Compass[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/**
 * Share of the best-case (optimal tilt, south-facing) yield a roof plane gets
 * in Thailand (~6–20°N). Losses grow with pitch: a near-flat roof barely
 * cares which way it faces.
 */
export function orientationFactor(azimuthDeg: number, pitchDeg: number): number {
  const lossByDir: Record<Compass, number> = { S: 0, SE: 0.03, SW: 0.03, E: 0.1, W: 0.1, NE: 0.16, NW: 0.16, N: 0.2 };
  const loss = lossByDir[compassFromAzimuth(azimuthDeg)] * Math.min(1, pitchDeg / 25);
  return Math.max(0.6, 1 - loss);
}

export type RoofType = "flat" | "shed" | "gable" | "hip" | "complex";

/** Rough roof type from detected roof planes (tilt + facing). */
export function roofTypeFromSegments(segs: { pitchDeg: number; azimuthDeg: number; areaM2: number }[]): RoofType | null {
  if (segs.length === 0) return null;
  const total = segs.reduce((s, x) => s + x.areaM2, 0);
  const main = segs.filter((s) => s.areaM2 >= total * 0.12);
  if (main.every((s) => s.pitchDeg < 8)) return "flat";
  if (main.length === 1) return "shed";
  if (main.length === 2) {
    const diff = Math.abs(((main[0].azimuthDeg - main[1].azimuthDeg + 540) % 360) - 180);
    return diff < 35 ? "gable" : "complex";
  }
  if (main.length <= 4) return "hip";
  return "complex";
}

/** The roof plane worth the most for panels (area × orientation). */
export function bestSegment<T extends { pitchDeg: number; azimuthDeg: number; areaM2: number }>(segs: T[]): T | null {
  return segs.reduce<T | null>(
    (best, s) =>
      !best || s.areaM2 * orientationFactor(s.azimuthDeg, s.pitchDeg) > best.areaM2 * orientationFactor(best.azimuthDeg, best.pitchDeg)
        ? s
        : best,
    null,
  );
}
