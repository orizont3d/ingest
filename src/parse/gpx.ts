// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// GPX 1.0 / 1.1 -> waypoints as points, tracks and routes as lines. Extensions and anything unknown are ignored.
import { UserDataError, type RawFeature } from '../types.js';
import { childText, parseXml, type XNode } from '../xml.js';

const pt = (n: XNode): number[] | null => { const lon = Number(n.attrs.lon); const lat = Number(n.attrs.lat); return Number.isFinite(lon) && Number.isFinite(lat) && n.attrs.lon !== undefined && n.attrs.lat !== undefined ? [lon, lat] : null; };
const meta = (n: XNode): Record<string, unknown> => { const p: Record<string, unknown> = {}; for (const k of ['name', 'desc', 'cmt', 'type', 'src', 'time', 'ele']) { const t = childText(n, k); if (t) p[k] = k === 'ele' && Number.isFinite(Number(t)) ? Number(t) : t; } return p; };

export function parseGpx(text: string, maxDepth: number): RawFeature[] {
  const root = parseXml(text, maxDepth);
  if (root.name !== 'gpx') throw new UserDataError('XML_INVALID', 'not GPX');
  const out: RawFeature[] = [];
  for (const w of root.children.filter((c) => c.name === 'wpt')) { const p = pt(w); out.push({ geometry: p ? { type: 'Point', coordinates: p } : null, properties: meta(w) }); }
  for (const t of root.children.filter((c) => c.name === 'trk')) {
    const segs = t.children.filter((c) => c.name === 'trkseg').map((s) => s.children.filter((p) => p.name === 'trkpt').map(pt).filter((p): p is number[] => !!p)).filter((s) => s.length >= 2);
    const props = meta(t);
    if (segs.length === 1) out.push({ geometry: { type: 'LineString', coordinates: segs[0] }, properties: props });
    else out.push({ geometry: segs.length ? { type: 'MultiLineString', coordinates: segs } : null, properties: props });
  }
  for (const r of root.children.filter((c) => c.name === 'rte')) {
    const pts = r.children.filter((p) => p.name === 'rtept').map(pt).filter((p): p is number[] => !!p);
    out.push({ geometry: pts.length >= 2 ? { type: 'LineString', coordinates: pts } : null, properties: meta(r) });
  }
  if (!out.length) throw new UserDataError('XML_INVALID', 'GPX holds no waypoints, tracks or routes');
  return out;
}
