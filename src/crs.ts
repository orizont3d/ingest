// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// Coordinate reference systems: reprojection to WGS 84 with proj4, but only for the codes this file knows by definition
// (or that the caller hands over in `crsDefs`). Anything else is refused, never guessed: a layer that looks right and sits
// in the wrong place is the worst failure ("null over wrong"). No definition is registered in proj4's global table.
import proj4 from 'proj4';
import { SUPPORTED } from './crs-names.js';
import { UserDataError, type Position } from './types.js';

const WGS84_LONLAT = '+proj=longlat +datum=WGS84 +no_defs';

// Stereo 70 (EPSG:3844): oblique stereographic on the Krasovsky ellipsoid. The 7 parameters are the usual ones for Romania
// (about 1 m, not the ANCPI grid).
const STEREO70 = '+proj=sterea +lat_0=46 +lon_0=25 +k=0.99975 +x_0=500000 +y_0=500000 +ellps=krass +towgs84=2.329,-147.042,-92.08,-0.309,0.325,0.497,5.69 +units=m +no_defs';

export { SUPPORTED };

/** The proj4 definition of a code the reader knows, or null. */
export function builtinDef(epsg: number): string | null {
  if (epsg === 4326 || epsg === 4258) return WGS84_LONLAT;
  if (epsg === 3857) return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs';
  if (epsg === 3844) return STEREO70;
  if (epsg === 3035) return '+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
  if (epsg >= 32601 && epsg <= 32660) return `+proj=utm +zone=${epsg - 32600} +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 32701 && epsg <= 32760) return `+proj=utm +zone=${epsg - 32700} +south +datum=WGS84 +units=m +no_defs`;
  if (epsg >= 25828 && epsg <= 25838) return `+proj=utm +zone=${epsg - 25800} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`;
  return null;
}

/** The EPSG code a text names (an EPSG code, "EPSG:3844", an OGC URN) or null. */
export function epsgFromText(s: string): number | null {
  const t = s.trim();
  if (/^\d{4,6}$/.test(t)) return Number(t);
  let m = /EPSG(?:::|:)(\d{4,6})$/i.exec(t) ?? /epsg\/\d+(?:\.\d+)*\/(\d{4,6})$/i.exec(t);
  if (m) return Number(m[1]);
  if (/CRS84$/i.test(t)) return 4326;
  m = /AUTHORITY\["EPSG","(\d{4,6})"\]\s*\]?\s*$/i.exec(t);
  return m ? Number(m[1]) : null;
}

/** The EPSG code a .prj (ESRI WKT) names, from its AUTHORITY or from names that identify the system without doubt; else null. */
export function epsgFromPrj(wkt: string): number | null {
  const w = wkt.replace(/\s+/g, ' ');
  const top = /^(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS)\["[^"]*"/.exec(w.trim());
  if (!top) return null;
  const auth = /AUTHORITY\["EPSG","(\d{4,6})"\]\s*\]\s*$/i.exec(w) ?? /ID\["EPSG",(\d{4,6})\]\s*\]\s*$/i.exec(w);
  if (auth) return Number(auth[1]);
  if (/Stereo[_ ]?(?:1970|70)|Pulkovo_1942_Adj_1958_Stereo/i.test(w)) return /Dealul_Piscului/i.test(w) ? 31700 : 3844;
  // UTM: the datum must be named too; a zone alone does not say which datum the numbers are in.
  const utm = /UTM_Zone_(\d{1,2})([NS])/i.exec(w);
  if (utm) {
    const zone = Number(utm[1]); const south = utm[2].toUpperCase() === 'S';
    if (zone >= 1 && zone <= 60 && /WGS_?(?:19)?84|WGS 84/i.test(w)) return (south ? 32700 : 32600) + zone;
    if (zone >= 28 && zone <= 38 && !south && /ETRS/i.test(w)) return 25800 + zone;
    return null;
  }
  if (/Web_Mercator|Pseudo[-_ ]Mercator|Popular_Visualisation/i.test(w)) return 3857;
  if (/^GEOGCS\["GCS_WGS_1984"|^GEOGCS\["WGS 84"/i.test(w.trim()) && !/PROJCS/.test(w)) return 4326;
  return null;
}

/**
 * One coordinate pair from one CRS to another: from `transformFor`, the CRS's x / y to [lon, lat] in WGS 84 degrees
 * ([NaN, NaN] when proj4 throws); from `forwardFor`, the reverse.
 */
export type Transform = (x: number, y: number) => Position;

/** A function from the CRS's coordinates to [lon, lat] WGS 84, or null for a code the reader does not know. */
export function transformFor(epsg: number, defs?: Record<number, string>): Transform | null {
  if (epsg === 4326 || epsg === 4258) return (x, y) => [x, y];
  const def = (defs && Object.hasOwn(defs, epsg) ? defs[epsg] : null) ?? builtinDef(epsg);
  if (!def) return null;
  let conv: proj4.Converter;
  try { conv = proj4(def, WGS84_LONLAT); } catch { return null; }
  return (x, y) => {
    try { const o = conv.forward([x, y]); return [o[0], o[1]]; } catch { return [Number.NaN, Number.NaN]; }
  };
}

/** The reverse of `transformFor` for a known code: WGS 84 lon / lat -> the CRS's x / y (used by tests and for a sample). */
export function forwardFor(epsg: number, defs?: Record<number, string>): Transform | null {
  const def = (defs && Object.hasOwn(defs, epsg) ? defs[epsg] : null) ?? builtinDef(epsg);
  if (!def) return null;
  const conv = proj4(WGS84_LONLAT, def);
  return (lon, lat) => { const o = conv.forward([lon, lat]); return [o[0], o[1]]; };
}

/** Refuses the codes the reader does not know (31700 gets its own reason: it is a different datum, not a typo). */
export function requireCrs(epsg: number, defs?: Record<number, string>): Transform {
  const t = transformFor(epsg, defs);
  if (!t) throw new UserDataError(epsg === 31700 ? 'CRS_UNSUPPORTED' : 'CRS_UNKNOWN', `EPSG:${epsg}`);
  return t;
}

export const inWorld = (lon: number, lat: number) => lon >= -180 && lon <= 180 && lat >= -90 && lat <= 90;
/** Romania with a margin: the sanity box for Stereo 70 (a wrong axis order lands far outside it). */
export const inRomaniaBox = (lon: number, lat: number) => lon >= 19.5 && lon <= 30 && lat >= 43 && lat <= 49;
