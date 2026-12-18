/**
 * Map imagery shared by the home hero and the quote form roof picker.
 *  - NASA GIBS Blue Marble (public domain, NASA EOSDIS) for the zoomed-out Earth.
 *  - Esri World Imagery for roof-level satellite detail (attribution required).
 *    Set NEXT_PUBLIC_SATELLITE_TILE_URL to switch to a keyed provider.
 */
export const NASA_TILES = {
  url: "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg",
  attribution: "Earth: NASA EOSDIS GIBS (Blue Marble)",
};

export const SATELLITE_TILES = {
  url:
    process.env.NEXT_PUBLIC_SATELLITE_TILE_URL ||
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  attribution: "Imagery © Esri, Maxar, Earthstar Geographics",
};

/** Zoom level at which a house roof is clearly visible. */
export const ROOF_ZOOM = 19;
/** Below this zoom the pin is probably not on the right roof yet. */
export const ROOF_ZOOM_OK = 18;

/** Pin used on both maps (styled in globals.css). */
export const ROOF_PIN_HTML = '<span class="roof-pin__pulse"></span><span class="roof-pin__dot"></span>';

export const TH_CENTER: [number, number] = [14.2, 101.2];
