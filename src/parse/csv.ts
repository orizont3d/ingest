// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// CSV / TSV with coordinates: delimiter found from the file, decimal comma accepted (Romanian spreadsheets), BOM stripped,
// quotes per RFC 4180. Coordinates come from lat / lon columns, an x / y pair in a CRS the person names, or a WKT column.
import { UserDataError, type RawFeature } from '../types.js';
import { parseWkt } from './wkt.js';

function parseTable(text: string, maxRows: number): { header: string[]; rows: string[][]; delimiter: string } {
  const t = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const delimiter = detectDelimiter(t);
  const rows: string[][] = [];
  let row: string[] = []; let field = ''; let q = false; let i = 0;
  const end = () => { row.push(field); field = ''; };
  const push = () => { end(); if (row.length > 1 || row[0] !== '') rows.push(row); row = []; if (rows.length > maxRows + 1) throw new UserDataError('TOO_MANY', String(maxRows), maxRows); };
  for (; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += c; }
    else if (c === '"' && field === '') q = true;
    else if (c === delimiter) end();
    else if (c === '\n') push();
    else if (c === '\r') { if (t[i + 1] === '\n') i++; push(); }
    else field += c;
  }
  if (q) throw new UserDataError('CSV_BAD_ROWS', 'unclosed quote');
  if (field !== '' || row.length) push();
  if (rows.length < 1) throw new UserDataError('CSV_EMPTY');
  const header = rows[0].map((h) => h.trim());
  return { header, rows: rows.slice(1), delimiter };
}

function detectDelimiter(t: string): string {
  const head = t.slice(0, 8192).split(/\r\n|\n|\r/).slice(0, 12);
  let best = ','; let bestScore = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = head.filter((l) => l.length).map((l) => { let n = 0; let q = false; for (const c of l) { if (c === '"') q = !q; else if (c === d && !q) n++; } return n; });
    if (!counts.length || counts[0] === 0) continue;
    const consistent = counts.filter((c) => c === counts[0]).length / counts.length;
    const score = consistent * 100 + counts[0];
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

const LAT = ['lat', 'latitude', 'latitudine', 'y_wgs84', 'lat_wgs84'];
const LON = ['lon', 'lng', 'long', 'longitude', 'longitudine', 'x_wgs84', 'lon_wgs84'];
const X = ['x', 'east', 'easting', 'est', 'e'];
const Y = ['y', 'north', 'northing', 'nord', 'n'];
const WKT = ['wkt', 'geom', 'geometry', 'the_geom', 'geometrie'];
const find = (header: string[], names: string[]) => header.findIndex((h) => names.includes(h.toLowerCase().replace(/[\s.]+/g, '_')));

function num(s: string | undefined, comma: boolean): number | null {
  if (s === undefined) return null;
  const t = s.trim();
  if (t === '') return null;
  const u = comma && /^-?\d+,\d+$/.test(t) ? t.replace(',', '.') : t;
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(u) ? Number(u) : null;
}

interface CsvResult { features: RawFeature[]; mode: 'latlon' | 'xy' | 'wkt'; badRows: number; xyFields?: [string, string] }

export function parseCsv(text: string, opts: { xField?: string; yField?: string; wktField?: string; maxRows: number; maxDepth: number }): CsvResult {
  const { header, rows, delimiter } = parseTable(text, opts.maxRows);
  if (!rows.length) throw new UserDataError('CSV_EMPTY');
  const comma = delimiter !== ',';
  const ix = (name?: string) => (name ? header.findIndex((h) => h === name) : -1);
  let wkt = opts.wktField ? ix(opts.wktField) : find(header, WKT);
  let lat = find(header, LAT); let lon = find(header, LON);
  let mode: CsvResult['mode'] = 'latlon';
  if (opts.xField || opts.yField) { lon = ix(opts.xField); lat = ix(opts.yField); mode = 'xy'; wkt = -1; }
  else if (opts.wktField) mode = 'wkt'; // the caller's column wins over a lat / lon pair found by name
  else if (lat < 0 || lon < 0) {
    if (wkt >= 0) mode = 'wkt';
    else {
      const x = find(header, X); const y = find(header, Y);
      if (x >= 0 && y >= 0) { lon = x; lat = y; mode = 'xy'; } else throw new UserDataError('CSV_NO_COORDS', header.slice(0, 12).join(', '));
    }
  }
  if (mode === 'wkt' ? wkt < 0 : lat < 0 || lon < 0) throw new UserDataError('CSV_NO_COORDS', header.slice(0, 12).join(', '));
  // A numeric column is read as numbers; the rest stay text. Decimal commas are only taken where the delimiter is not a comma.
  const numericCols = header.map((_, c) => { let seen = 0; for (const r of rows) { const v = (r[c] ?? '').trim(); if (v === '') continue; if (num(v, comma) === null) return false; seen++; } return seen > 0; });
  const features: RawFeature[] = []; let bad = 0;
  for (const r of rows) {
    const props: Record<string, unknown> = {};
    header.forEach((h, c) => { if (!h) return; const v = r[c]; props[h] = numericCols[c] ? num(v, comma) : v; });
    let geometry: unknown = null;
    if (mode === 'wkt') { const g = parseWkt(r[wkt] ?? '', Math.min(opts.maxDepth, 8)); geometry = g; if (!g) { bad++; continue; } delete props[header[wkt]]; }
    else {
      const x = num(r[lon], comma); const y = num(r[lat], comma);
      if (x === null || y === null) { bad++; continue; }
      geometry = { type: 'Point', coordinates: [x, y] };
    }
    features.push({ geometry, properties: props });
  }
  return { features, mode, badRows: bad, xyFields: mode === 'xy' ? [header[lon], header[lat]] : undefined };
}
