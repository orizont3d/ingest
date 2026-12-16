// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// WKT (POINT ... MULTIPOLYGON, with Z / M or an "SRID=...;" prefix read and ignored) -> a GeoJSON-like geometry. Depth-capped.
import { UserDataError, type Position } from '../types.js';

type Nest = number[] | Nest[];
function nest(s: string, maxDepth: number): Nest {
  // s starts at "(": a recursive-descent on parentheses, numbers separated by space / comma.
  let i = 0;
  const rec = (depth: number): Nest => {
    if (depth > maxDepth) throw new UserDataError('JSON_DEPTH', 'wkt');
    i++; // (
    const items: Nest[] = []; let cur: number[] = [];
    const flush = () => { if (cur.length) { items.push(cur); cur = []; } };
    while (i < s.length && s[i] !== ')') {
      const c = s[i];
      if (c === '(') { flush(); items.push(rec(depth + 1)); continue; }
      if (c === ',') { flush(); i++; continue; }
      if (c === ' ' || c === '\t') { i++; continue; }
      let j = i; while (j < s.length && !' \t,()'.includes(s[j])) j++;
      const n = Number(s.slice(i, j)); if (!Number.isFinite(n)) throw new UserDataError('GEOM_INVALID', 'wkt number');
      cur.push(n); i = j;
    }
    if (s[i] !== ')') throw new UserDataError('GEOM_INVALID', 'wkt parentheses');
    i++; flush();
    return items as Nest;
  };
  return rec(0);
}

/**
 * One WKT geometry (POINT to MULTIPOLYGON; an `SRID=n;` prefix and Z / M values are dropped) as a GeoJSON-like geometry
 * with [x, y] positions, in the CRS of the text. null when the text is not one of these geometries, is malformed or nests
 * deeper than `maxDepth`.
 */
export function parseWkt(text: string, maxDepth = 8): { type: string; coordinates: unknown } | null {
  const t = text.trim().replace(/^SRID=\d+;/i, '');
  const m = /^(POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*(Z|M|ZM)?\s*(\(.*\))\s*$/is.exec(t);
  if (!m) return null;
  const type = m[1].toUpperCase();
  let n: Nest;
  try { n = nest(m[3], maxDepth); } catch (e) { if (e instanceof UserDataError) return null; throw e; }
  // a position is at least x and y; fewer is a broken text (caught below: null), never a one-number point
  const xy = (p: unknown) => { const q = p as Position; if (!Array.isArray(q) || q.length < 2 || typeof q[0] !== 'number' || typeof q[1] !== 'number') throw new Error('not a position'); return q.slice(0, 2); };
  try {
    switch (type) {
      case 'POINT': return { type: 'Point', coordinates: xy((n as Nest[])[0]) };
      case 'LINESTRING': return { type: 'LineString', coordinates: (n as Nest[]).map(xy) };
      case 'POLYGON': return { type: 'Polygon', coordinates: (n as Nest[][]).map((r) => r.map(xy)) };
      case 'MULTIPOINT': return { type: 'MultiPoint', coordinates: (n as Nest[]).map((p) => xy(Array.isArray((p as Nest[])[0]) ? (p as Nest[])[0] : p)) };
      case 'MULTILINESTRING': return { type: 'MultiLineString', coordinates: (n as Nest[][]).map((l) => l.map(xy)) };
      default: return { type: 'MultiPolygon', coordinates: (n as Nest[][][]).map((p) => p.map((r) => r.map(xy))) };
    }
  } catch { return null; }
}

/** A text file of WKT, one geometry per line; a line that is not a geometry is kept as `{ type: 'Invalid' }`, so it is counted, never skipped silently. */
export function parseWktLines(text: string, maxRows: number, maxDepth = 8): { geometry: unknown }[] {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const out: { geometry: unknown }[] = [];
  for (const line of t.split(/\r\n|\n|\r/)) {
    if (!line.trim()) continue;
    if (out.length >= maxRows) throw new UserDataError('TOO_MANY', String(maxRows), maxRows);
    out.push({ geometry: parseWkt(line, maxDepth) ?? { type: 'Invalid' } });
  }
  return out;
}
