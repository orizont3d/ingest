// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
import { epsgFromText } from '../crs.js';
import { UserDataError, type RawFeature } from '../types.js';

/** The deepest nesting of [] and {} in a JSON text, counted without parsing (a 100,000-deep array never reaches JSON.parse). */
function jsonDepth(s: string, max: number): number {
  let d = 0; let top = 0; let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (inStr) { if (c === 92) i++; else if (c === 34) inStr = false; continue; }
    if (c === 34) inStr = true;
    else if (c === 91 || c === 123) { if (++d > top) top = d; if (top > max) return top; }
    else if (c === 93 || c === 125) d--;
  }
  return top;
}

interface Parsed { features: RawFeature[]; epsg: number | null; coordFieldsNote?: string }

/** GeoJSON text -> raw features and the CRS it declares (the old `crs` member is read, with 4326 the rule of RFC 7946). */
/** `chosenCrs`: the caller imposes the CRS, so a `crs` name the reader cannot read is not a refusal. */
export function parseGeoJson(text: string, maxDepth: number, chosenCrs = false): Parsed {
  if (jsonDepth(text, maxDepth) > maxDepth) throw new UserDataError('JSON_DEPTH', String(maxDepth));
  let j: unknown;
  try { j = JSON.parse(text); } catch (e) { throw new UserDataError('JSON_INVALID', (e as Error).message.slice(0, 120)); }
  if (!j || typeof j !== 'object') throw new UserDataError('JSON_INVALID', 'not an object');
  const o = j as Record<string, unknown>;
  let epsg: number | null = null;
  const crsName = ((o.crs as { properties?: { name?: unknown } } | undefined)?.properties?.name);
  if (typeof crsName === 'string') {
    epsg = epsgFromText(crsName);
    if (epsg === null && !chosenCrs) throw new UserDataError('CRS_UNKNOWN', crsName.slice(0, 80));
  }
  const features: RawFeature[] = [];
  const addGeom = (g: unknown, properties: Record<string, unknown>) => {
    const t = (g as { type?: unknown } | null)?.type;
    if (t === 'GeometryCollection' && Array.isArray((g as { geometries?: unknown[] }).geometries)) {
      for (const m of (g as { geometries: unknown[] }).geometries) addGeom(m, properties);
    } else features.push({ geometry: g ?? null, properties });
  };
  const feature = (f: unknown) => {
    if (!f || typeof f !== 'object') { features.push({ geometry: null, properties: {} }); return; }
    const ff = f as { type?: unknown; geometry?: unknown; properties?: unknown };
    if (ff.type === 'Feature') addGeom(ff.geometry ?? null, (ff.properties && typeof ff.properties === 'object' ? ff.properties : {}) as Record<string, unknown>);
    else addGeom(f, {});
  };
  if (o.type === 'FeatureCollection' && Array.isArray(o.features)) for (const f of o.features) feature(f);
  else if (o.type === 'Feature' || typeof o.type === 'string') feature(o);
  else if (Array.isArray(j)) for (const f of j) feature(f);
  else throw new UserDataError('JSON_INVALID', 'not GeoJSON (no type)');
  return { features, epsg };
}
