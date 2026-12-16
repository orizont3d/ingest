// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// ESRI Shapefile (.shp + .dbf, the .prj and .cpg read by the caller). Every read is bounds-checked: a record that lies about
// its size or its part count is counted as invalid, never followed.
import { UserDataError, type RawFeature } from '../types.js';

type XY = number[];
const POINT = new Set([1, 11, 21]); const POLY = new Set([3, 13, 23, 5, 15, 25]); const MULTI = new Set([8, 18, 28]);

/** Trapezoid sum over a ring (y up): positive = clockwise = an outer ring in a shapefile. */
const area = (r: XY[]) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return s / 2; };

export function parseShp(buf: Uint8Array, maxRecords: number): { geoms: (unknown | null)[]; invalid: number } {
  if (buf.byteLength < 100) throw new UserDataError('SHP_INVALID', 'too short');
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (v.getInt32(0, false) !== 9994 || v.getInt32(28, true) !== 1000) throw new UserDataError('SHP_INVALID', 'header');
  const geoms: (unknown | null)[] = []; let invalid = 0;
  let o = 100;
  while (o + 8 <= buf.byteLength) {
    const len = v.getInt32(o + 4, false) * 2;
    const start = o + 8; const stop = start + len;
    o = stop;
    if (len < 4 || stop > buf.byteLength) { invalid++; break; }
    if (geoms.length >= maxRecords) throw new UserDataError('TOO_MANY', String(maxRecords), maxRecords);
    const type = v.getInt32(start, true);
    try {
      if (type === 0) geoms.push(null);
      else if (POINT.has(type)) { if (len < 20) throw 0; geoms.push({ type: 'Point', coordinates: [v.getFloat64(start + 4, true), v.getFloat64(start + 12, true)] }); }
      else if (MULTI.has(type)) {
        const n = v.getInt32(start + 36, true);
        if (n < 0 || 40 + n * 16 > len) throw 0;
        const pts: XY[] = []; for (let i = 0; i < n; i++) pts.push([v.getFloat64(start + 40 + i * 16, true), v.getFloat64(start + 48 + i * 16, true)]);
        geoms.push({ type: 'MultiPoint', coordinates: pts });
      } else if (POLY.has(type)) {
        const nParts = v.getInt32(start + 36, true); const nPts = v.getInt32(start + 40, true);
        if (nParts < 0 || nPts < 0 || 44 + nParts * 4 + nPts * 16 > len) throw 0;
        const parts: number[] = []; for (let i = 0; i < nParts; i++) parts.push(v.getInt32(start + 44 + i * 4, true));
        const base = start + 44 + nParts * 4;
        const rings: XY[][] = [];
        for (let p = 0; p < nParts; p++) {
          const a = parts[p]; const b = p + 1 < nParts ? parts[p + 1] : nPts;
          if (a < 0 || b > nPts || a > b) throw 0;
          const r: XY[] = []; for (let i = a; i < b; i++) r.push([v.getFloat64(base + i * 16, true), v.getFloat64(base + i * 16 + 8, true)]);
          rings.push(r);
        }
        if ([5, 15, 25].includes(type)) {
          const polys: XY[][][] = [];
          for (const r of rings) { if (area(r) >= 0 || !polys.length) polys.push([r]); else polys[polys.length - 1].push(r); }
          geoms.push(polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys });
        } else geoms.push(rings.length === 1 ? { type: 'LineString', coordinates: rings[0] } : { type: 'MultiLineString', coordinates: rings });
      } else throw 0;
    } catch (e) { if (e instanceof UserDataError) throw e; geoms.push(undefined); invalid++; }
  }
  return { geoms: geoms.map((g) => (g === undefined ? { type: 'Invalid' } : g)), invalid };
}

const ENC: Record<string, string> = { '65001': 'utf-8', 'utf-8': 'utf-8', 'utf8': 'utf-8', '1250': 'windows-1250', 'windows-1250': 'windows-1250', 'cp1250': 'windows-1250', '28592': 'iso-8859-2', 'iso-8859-2': 'iso-8859-2', 'latin2': 'iso-8859-2', '1252': 'windows-1252', 'iso-8859-1': 'iso-8859-1', 'latin1': 'iso-8859-1' };
function encodingFromCpg(cpg?: string): string | null { return cpg ? ENC[cpg.trim().toLowerCase()] ?? null : null; }

// Windows-1250 / ISO-8859-2 write s and t with a cedilla; Romanian is written with the comma below: shown as such.
const CEDILLA: Record<string, string> = { '\u015f': '\u0219', '\u0163': '\u021b', '\u015e': '\u0218', '\u0162': '\u021a' };
const ro = (s: string, enc: string) => (enc === 'windows-1250' || enc === 'iso-8859-2' ? s.replace(/[\u015f\u0163\u015e\u0162]/g, (c) => CEDILLA[c]) : s);

/** The attributes of the .dbf, one record per shape (a deleted record keeps its place, as the .shp keeps its shape). */
export function parseDbf(buf: Uint8Array, cpg: string | undefined, maxRecords: number): { rows: Record<string, unknown>[]; encoding: string; guessed: boolean } {
  if (buf.byteLength < 33) throw new UserDataError('DBF_INVALID', 'too short');
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const n = v.getUint32(4, true); const hl = v.getUint16(8, true); const rl = v.getUint16(10, true);
  if (rl < 1 || hl < 33 || hl > buf.byteLength) throw new UserDataError('DBF_INVALID', 'header');
  if (n > maxRecords) throw new UserDataError('TOO_MANY', String(maxRecords), maxRecords);
  const fields: { name: string; type: string; off: number; len: number }[] = [];
  let off = 1;
  for (let p = 32; p + 32 <= hl && buf[p] !== 0x0d; p += 32) {
    const len = buf[p + 16];
    const name = new TextDecoder('latin1').decode(buf.subarray(p, p + 11)).replace(/\0.*$/, '').trim();
    fields.push({ name, type: String.fromCharCode(buf[p + 11]), off, len }); off += len;
  }
  let enc = encodingFromCpg(cpg); let guessed = false;
  if (!enc) {
    enc = 'utf-8'; guessed = true;
    try { new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(hl, Math.min(buf.byteLength, hl + 1_000_000))); } catch { enc = 'windows-1250'; }
  }
  const dec = new TextDecoder(enc);
  const rows: Record<string, unknown>[] = [];
  for (let r = 0; r < n; r++) {
    const s = hl + r * rl;
    if (s + rl > buf.byteLength) break;
    const row: Record<string, unknown> = {};
    for (const f of fields) {
      if (f.off + f.len > rl) continue;
      const raw = ro(dec.decode(buf.subarray(s + f.off, s + f.off + f.len)).replace(/\0/g, '').trim(), enc);
      if (raw === '') row[f.name] = null;
      else if (f.type === 'N' || f.type === 'F') { const x = Number(raw.replace(',', '.')); row[f.name] = Number.isFinite(x) ? x : null; }
      else if (f.type === 'L') row[f.name] = /^[TtYy]$/.test(raw) ? true : /^[FfNn]$/.test(raw) ? false : null;
      else row[f.name] = raw;
    }
    rows.push(row);
  }
  return { rows, encoding: enc, guessed };
}

export function joinShapefile(shp: { geoms: unknown[]; invalid: number }, dbf: Record<string, unknown>[] | null): RawFeature[] {
  return shp.geoms.map((g, i) => ({ geometry: g, properties: dbf?.[i] ?? {} }));
}
