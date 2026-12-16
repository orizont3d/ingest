// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// Builders for the test files: a Shapefile writer, a dbf writer, zips, small CSV / GPX / KML texts and the hostile files
// (script in attributes, a zip bomb, deep JSON, an XML entity bomb). All synthetic: no real data of any place.
import { zipSync } from 'fflate';

const te = new TextEncoder();
export const enc = (s: string) => te.encode(s);

/** A minimal .shp with points (type 1) or polygons (type 5; rings given clockwise for outer, as the format wants). */
export function shpBuild(kind: 'point' | 'polygon', geoms: number[][][][] | number[][]): Uint8Array {
  const recs: Uint8Array[] = [];
  for (const g of geoms as unknown[]) {
    let body: Uint8Array;
    if (kind === 'point') {
      const [x, y] = g as number[]; body = new Uint8Array(20); const v = new DataView(body.buffer);
      v.setInt32(0, 1, true); v.setFloat64(4, x, true); v.setFloat64(12, y, true);
    } else {
      const rings = g as number[][][]; const nPts = rings.reduce((s, r) => s + r.length, 0);
      body = new Uint8Array(44 + rings.length * 4 + nPts * 16); const v = new DataView(body.buffer);
      v.setInt32(0, 5, true); v.setInt32(36, rings.length, true); v.setInt32(40, nPts, true);
      let at = 0; rings.forEach((r, i) => { v.setInt32(44 + i * 4, at, true); at += r.length; });
      let o = 44 + rings.length * 4; for (const r of rings) for (const [x, y] of r) { v.setFloat64(o, x, true); v.setFloat64(o + 8, y, true); o += 16; }
    }
    const rec = new Uint8Array(8 + body.length); const rv = new DataView(rec.buffer);
    rv.setInt32(0, recs.length + 1, false); rv.setInt32(4, body.length / 2, false); rec.set(body, 8); recs.push(rec);
  }
  const total = 100 + recs.reduce((s, r) => s + r.length, 0);
  const out = new Uint8Array(total); const v = new DataView(out.buffer);
  v.setInt32(0, 9994, false); v.setInt32(24, total / 2, false); v.setInt32(28, 1000, true); v.setInt32(32, kind === 'point' ? 1 : 5, true);
  let o = 100; for (const r of recs) { out.set(r, o); o += r.length; }
  return out;
}

/** A dBase III .dbf: fields [name, 'C' | 'N', length]; rows as arrays; text written in `encoding` (utf-8 or a one-byte map). */
export function dbfBuild(fields: [string, 'C' | 'N', number][], rows: (string | number)[][], encoder: (s: string) => Uint8Array = enc): Uint8Array {
  const hl = 33 + fields.length * 32; const rl = 1 + fields.reduce((s, f) => s + f[2], 0);
  const out = new Uint8Array(hl + rows.length * rl + 1); const v = new DataView(out.buffer);
  out[0] = 3; v.setUint32(4, rows.length, true); v.setUint16(8, hl, true); v.setUint16(10, rl, true);
  fields.forEach(([n, t, l], i) => { const p = 32 + i * 32; out.set(enc(n).subarray(0, 10), p); out[p + 11] = t.charCodeAt(0); out[p + 16] = l; });
  out[32 + fields.length * 32] = 0x0d;
  rows.forEach((r, ri) => { const s = hl + ri * rl; out[s] = 0x20; let o = s + 1; fields.forEach(([, t, l], i) => { const b = encoder(String(r[i])); const pad = new Uint8Array(l).fill(0x20); if (t === 'N') pad.set(b.subarray(0, l), l - Math.min(l, b.length)); else pad.set(b.subarray(0, l)); out.set(pad, o); o += l; }); });
  return out;
}

export const zip = (files: Record<string, Uint8Array | string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? enc(v) : v])));

export const PRJ_WGS84 = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';
export const PRJ_STEREO70 = 'PROJCS["Stereo_70",GEOGCS["GCS_Pulkovo_1942_Adj_1958",DATUM["D_Pulkovo_1942_Adj_1958",SPHEROID["Krasovsky_1940",6378245.0,298.3]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Double_Stereographic"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",500000.0],PARAMETER["Central_Meridian",25.0],PARAMETER["Scale_Factor",0.99975],PARAMETER["Latitude_Of_Origin",46.0],UNIT["Meter",1.0]]';

/** A small Shapefile zip: 3 synthetic points, names with Romanian letters, a .prj, a .cpg. */
export function shapefileZip(opts: { prj?: string | null; cpg?: string | null; points?: number[][]; names?: string[] } = {}): Uint8Array {
  const pts = opts.points ?? [[23.5899, 46.7699], [23.6, 46.77], [23.58, 46.76]];
  const names = opts.names ?? ['Piața Centrală', 'Parcul Mic', 'Gara Nouă'];
  const files: Record<string, Uint8Array | string> = { 'sites.shp': shpBuild('point', pts), 'sites.dbf': dbfBuild([['name', 'C', 20], ['height', 'N', 6]], pts.map((_, i) => [names[i], 10 + i * 5])) };
  if (opts.prj !== null) files['sites.prj'] = opts.prj ?? PRJ_WGS84;
  if (opts.cpg !== null && opts.cpg !== undefined) files['sites.cpg'] = opts.cpg;
  return zip(files);
}

export const geojsonPoints = (extra: Record<string, unknown> = {}) => JSON.stringify({ type: 'FeatureCollection', features: [
  { type: 'Feature', geometry: { type: 'Point', coordinates: [23.5899, 46.7699] }, properties: { name: 'Piața Centrală', kind: 'square', pop: 120 } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [23.6, 46.77] }, properties: { name: 'Parcul Mic', kind: 'park', pop: 300 } },
  { type: 'Feature', geometry: { type: 'Point', coordinates: [23.58, 46.76] }, properties: { name: 'Gara Nouă', kind: 'station', pop: null } },
], ...extra });

export const hostile = {
  scriptInProps: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [23.59, 46.77] }, properties: { '<img src=x onerror=alert(1)>': '<script>alert(1)</script>', name: '<b onmouseover=alert(2)>x</b>‮gnp.exe', ['__proto__']: 'x', constructor: 'y' } }] }),
  deepJson: `${'['.repeat(100000)}${']'.repeat(100000)}`,
  entityBomb: '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><kml><Placemark><name>&lol2;</name></Placemark></kml>',
  htmlAsCsv: '<!doctype html><html><body><script>alert(1)</script></body></html>',
  svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
};
/** A zip whose one entry is 60 MB of zeros (a few KB packed). */
export const zipBomb = () => zip({ 'big.csv': new Uint8Array(60 * 1024 * 1024) });

export const CSV_SMALL = 'name,lat,lon,count\nA,46.77,23.59,3\nB,46.76,23.58,4\nC,,,5\n';
export const GPX_SMALL = '<?xml version="1.0"?><gpx version="1.1"><wpt lat="46.77" lon="23.59"><name>W &amp; 1</name></wpt><trk><name>T</name><trkseg><trkpt lat="46.7" lon="23.5"/><trkpt lat="46.8" lon="23.6"/></trkseg></trk></gpx>';
export const KML_SMALL = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>P</name><description><![CDATA[<b>hi</b><script>alert(1)</script>]]></description><Point><coordinates>23.59,46.77,0</coordinates></Point></Placemark>
  <Placemark><name>Z</name><ExtendedData><Data name="rank"><value>3</value></Data></ExtendedData><Polygon><outerBoundaryIs><LinearRing><coordinates>23,46 24,46 24,47 23,46</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>23.2,46.2 23.4,46.2 23.4,46.4 23.2,46.2</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
  <NetworkLink><Link><href>http://evil.example/x.kml</href></Link></NetworkLink></Document></kml>`;
export const WKT_SMALL = 'POINT (23.59 46.77)\nLINESTRING (23 46, 24 47)\nPOLYGON ((23 46, 24 46, 24 47, 23 46))\nnot a geometry\n';
