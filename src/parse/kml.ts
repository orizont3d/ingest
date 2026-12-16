// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// KML -> Placemarks as features: Point, LineString, LinearRing, Polygon, MultiGeometry. Nothing else is read: no NetworkLink,
// no styles with images, no balloon HTML (the description is kept as plain text with its tags removed, never rendered).
import { UserDataError, type RawFeature } from '../types.js';
import { child, childText, parseXml, walk, type XNode } from '../xml.js';

const coords = (n: XNode | undefined): number[][] => {
  if (!n) return [];
  const out: number[][] = [];
  for (const tok of n.text.trim().split(/\s+/)) { if (!tok) continue; const p = tok.split(',').map(Number); if (p.length >= 2 && p.every(Number.isFinite)) out.push(p.slice(0, 2)); else return []; }
  return out;
};

function geoms(n: XNode, out: { type: string; coordinates: unknown }[]) {
  switch (n.name) {
    case 'Point': { const c = coords(child(n, 'coordinates')); out.push({ type: 'Point', coordinates: c[0] ?? [] }); break; }
    case 'LineString': case 'LinearRing': out.push({ type: 'LineString', coordinates: coords(child(n, 'coordinates')) }); break;
    case 'Polygon': {
      const o = n.children.find((c) => c.name === 'outerBoundaryIs'); const ob = o && child(o, 'LinearRing');
      const rings = [coords(ob && child(ob, 'coordinates'))];
      for (const i of n.children.filter((c) => c.name === 'innerBoundaryIs')) { const lr = child(i, 'LinearRing'); rings.push(coords(lr && child(lr, 'coordinates'))); }
      out.push({ type: 'Polygon', coordinates: rings }); break;
    }
    case 'MultiGeometry': for (const c of n.children) geoms(c, out); break;
  }
}
const stripTags = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export function parseKml(text: string, maxDepth: number): RawFeature[] {
  const root = parseXml(text, maxDepth);
  if (root.name !== 'kml') throw new UserDataError('XML_INVALID', 'not KML');
  const out: RawFeature[] = [];
  for (const n of walk(root)) {
    if (n.name !== 'Placemark') continue;
    const gs: { type: string; coordinates: unknown }[] = [];
    for (const c of n.children) geoms(c, gs);
    const props: Record<string, unknown> = {};
    const nm = childText(n, 'name'); if (nm) props.name = nm;
    const ds = childText(n, 'description'); if (ds) props.description = stripTags(ds);
    const ed = child(n, 'ExtendedData');
    if (ed) for (const d of walk(ed)) { if (d.name === 'Data' && d.attrs.name) props[d.attrs.name] = childText(d, 'value'); else if (d.name === 'SimpleData' && d.attrs.name) props[d.attrs.name] = d.text.trim(); }
    if (!gs.length) out.push({ geometry: null, properties: props });
    else if (gs.length === 1) out.push({ geometry: gs[0], properties: props });
    else {
      const t = new Set(gs.map((g) => g.type));
      if (t.size === 1) { const ty = gs[0].type; out.push({ geometry: { type: `Multi${ty}`, coordinates: gs.map((g) => g.coordinates) }, properties: props }); }
      else for (const g of gs) out.push({ geometry: g, properties: props });
    }
  }
  if (!out.length) throw new UserDataError('XML_INVALID', 'KML holds no placemarks');
  return out;
}
