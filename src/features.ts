// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// From raw features (the file's own CRS, any property value) to clean ones: coordinates reprojected to WGS 84,
// invalid geometries counted and dropped (never silently), ring repairs counted, values made plain text / numbers.
import type { Limits } from './limits.js';
import { inRomaniaBox, inWorld, type Transform } from './crs.js';
import { UserDataError, type Bbox, type Feature, type Field, type Geometry, type GeometryKind, type Issue, type Position, type Props, type RawFeature } from './types.js';

export interface Ctx {
  tx: Transform; epsg: number; swap: boolean; limits: Limits;
  tally: { read: number; nullGeom: number; invalid: number; repaired: number; outOfRange: number; textCut: number; colsCut: number; positions: number };
}
export const newTally = () => ({ read: 0, nullGeom: 0, invalid: 0, repaired: 0, outOfRange: 0, textCut: 0, colsCut: 0, positions: 0 });

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function pos(p: unknown, c: Ctx): Position | null {
  if (!Array.isArray(p) || p.length < 2 || !isNum(p[0]) || !isNum(p[1])) return null;
  c.tally.positions++;
  if (c.tally.positions > c.limits.positionsPerGeometry * 50) throw new UserDataError('TOO_BIG', 'positions');
  const [a, b] = c.swap ? [p[1], p[0]] : [p[0], p[1]];
  const out = c.tx(a, b);
  if (!isNum(out[0]) || !isNum(out[1]) || !inWorld(out[0], out[1])) { c.tally.outOfRange++; return null; }
  return [out[0], out[1]];
}
const line = (a: unknown, c: Ctx): Position[] | null => {
  if (!Array.isArray(a) || a.length > c.limits.positionsPerGeometry) return null;
  const out: Position[] = [];
  for (const p of a) { const q = pos(p, c); if (!q) return null; out.push(q); }
  return out;
};
function ring(a: unknown, c: Ctx): Position[] | null {
  const r = line(a, c);
  if (!r || r.length < 3) return null;
  const f = r[0]; const l = r[r.length - 1];
  if (f[0] !== l[0] || f[1] !== l[1]) { r.push([f[0], f[1]]); c.tally.repaired++; }
  return r.length >= 4 ? r : null;
}
function polygon(a: unknown, c: Ctx): Position[][] | null {
  if (!Array.isArray(a) || !a.length) return null;
  const outer = ring(a[0], c); if (!outer) return null;
  const rings = [outer];
  for (let i = 1; i < a.length; i++) { const h = ring(a[i], c); if (h) rings.push(h); else c.tally.repaired++; }
  return rings;
}

/** A clean geometry, or null (counted as invalid by the caller). */
function cleanGeometry(g: unknown, c: Ctx): Geometry | null {
  if (!g || typeof g !== 'object') return null;
  const o = g as { type?: unknown; coordinates?: unknown };
  const co = o.coordinates;
  switch (o.type) {
    case 'Point': { const p = pos(co, c); return p ? { type: 'Point', coordinates: p } : null; }
    case 'MultiPoint': { if (!Array.isArray(co)) return null; const ps = co.map((p) => pos(p, c)).filter((p): p is Position => !!p); if (ps.length !== co.length) c.tally.repaired++; return ps.length ? { type: 'MultiPoint', coordinates: ps } : null; }
    case 'LineString': { const l = line(co, c); return l && l.length >= 2 ? { type: 'LineString', coordinates: l } : null; }
    case 'MultiLineString': {
      if (!Array.isArray(co)) return null;
      const ls = co.map((l) => line(l, c)).filter((l): l is Position[] => !!l && l.length >= 2);
      if (ls.length !== co.length) c.tally.repaired++;
      return ls.length ? { type: 'MultiLineString', coordinates: ls } : null;
    }
    case 'Polygon': { const p = polygon(co, c); return p ? { type: 'Polygon', coordinates: p } : null; }
    case 'MultiPolygon': {
      if (!Array.isArray(co)) return null;
      const ps = co.map((p) => polygon(p, c)).filter((p): p is Position[][] => !!p);
      if (ps.length !== co.length) c.tally.repaired++;
      return ps.length ? { type: 'MultiPolygon', coordinates: ps } : null;
    }
    default: return null;
  }
}

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// Control characters and the bidi overrides (a "Trojan source" filename or attribute reads backwards): out of every text.
// eslint-disable-next-line no-control-regex
const STRIP = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g;

/** A text for display only: control and bidi characters out, cut at the limit. Never HTML, never a link. */
function plainText(s: string, max: number, tally?: { textCut: number }): string {
  let t = s.replace(STRIP, '');
  if (t.length > max) { t = `${t.slice(0, max - 1)}…`; if (tally) tally.textCut++; }
  return t;
}

function cleanProps(raw: Record<string, unknown> | null | undefined, c: Ctx): Props {
  const out: Props = {};
  if (!raw || typeof raw !== 'object') return out;
  let n = 0;
  for (const k of Object.keys(raw)) {
    const key = plainText(String(k).trim(), c.limits.nameChars);
    if (!key || BAD_KEYS.has(key)) continue;
    if (!Object.hasOwn(out, key) && n >= c.limits.columns) { c.tally.colsCut++; continue; }
    const v = (raw as Record<string, unknown>)[k];
    let val: Props[string];
    if (v === null || v === undefined || v === '') val = null;
    else if (typeof v === 'number') val = Number.isFinite(v) ? v : null;
    else if (typeof v === 'boolean') val = v;
    else if (typeof v === 'string') val = v.trim() === '' ? null : plainText(v, c.limits.textChars, c.tally);
    else { let s = ''; try { s = JSON.stringify(v) ?? ''; } catch { s = ''; } val = s ? plainText(s, c.limits.textChars, c.tally) : null; }
    if (!Object.hasOwn(out, key)) n++;
    out[key] = val;
  }
  return out;
}

/** Raw features -> clean ones (+ a flattened GeometryCollection is the caller's job). Throws when the limit is passed. */
export function buildFeatures(raws: Iterable<RawFeature>, c: Ctx): Feature[] {
  const out: Feature[] = [];
  for (const r of raws) {
    c.tally.read++;
    if (c.tally.read > c.limits.features) throw new UserDataError('TOO_MANY', String(c.limits.features), c.limits.features);
    if (r.geometry === null || r.geometry === undefined) { c.tally.nullGeom++; continue; }
    const g = cleanGeometry(r.geometry, c);
    if (!g) { c.tally.invalid++; continue; }
    out.push({ type: 'Feature', geometry: g, properties: cleanProps(r.properties, c) });
  }
  return out;
}

export function geometryKind(fs: Feature[]): GeometryKind {
  const kinds = new Set(fs.map((f) => (f.geometry.type.endsWith('Point') ? 'point' : f.geometry.type.endsWith('LineString') ? 'line' : 'polygon')));
  return kinds.size === 1 ? ([...kinds][0] as GeometryKind) : kinds.size === 0 ? 'point' : 'mixed';
}

export function bboxOf(fs: Feature[]): Bbox | null {
  let b: Bbox | null = null;
  const add = (p: Position) => { if (!b) b = [p[0], p[1], p[0], p[1]]; else { if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1]; } };
  const each = (a: unknown): void => { if (Array.isArray(a) && typeof a[0] === 'number') add(a as Position); else if (Array.isArray(a)) for (const x of a) each(x); };
  for (const f of fs) each(f.geometry.coordinates);
  return b;
}

/** Whether a set of features sits where the CRS says the data should (a wrong axis order or CRS lands far away). */
export function plausible(fs: Feature[], epsg: number): boolean {
  const b = bboxOf(fs);
  if (!b) return true;
  return epsg === 3844 ? inRomaniaBox(b[0], b[1]) && inRomaniaBox(b[2], b[3]) : true;
}

/** The schema the table and the style panel read: per column the type, the distinct values (up to 50), the range. */
export function describeFields(fs: Feature[]): Field[] {
  const cols = new Map<string, { nums: number; strs: number; bools: number; missing: number; vals: Set<string>; min: number; max: number }>();
  const sample = fs.length > 20000 ? fs.slice(0, 20000) : fs;
  for (const f of sample) for (const k of Object.keys(f.properties)) {
    let c = cols.get(k);
    if (!c) { c = { nums: 0, strs: 0, bools: 0, missing: 0, vals: new Set(), min: Infinity, max: -Infinity }; cols.set(k, c); }
    const v = f.properties[k];
    if (v === null) c.missing++;
    else if (typeof v === 'number') { c.nums++; if (v < c.min) c.min = v; if (v > c.max) c.max = v; if (c.vals.size <= 50) c.vals.add(String(v)); }
    else if (typeof v === 'boolean') { c.bools++; if (c.vals.size <= 50) c.vals.add(String(v)); }
    else { c.strs++; if (c.vals.size <= 50) c.vals.add(v); }
  }
  return [...cols].map(([name, c]) => {
    const type: Field['type'] = c.strs ? 'string' : c.nums ? 'number' : c.bools ? 'boolean' : 'empty';
    const f: Field = { name, type, distinct: c.vals.size, missing: c.missing + (sample.length - c.nums - c.strs - c.bools - c.missing) };
    if (type === 'number' && c.min <= c.max) { f.min = c.min; f.max = c.max; }
    if (c.vals.size <= 50) f.values = [...c.vals];
    return f;
  });
}

export function statsIssues(t: Ctx['tally'], limits: Pick<Limits, 'columns'>): Issue[] {
  const o: Issue[] = [];
  if (t.invalid) o.push({ code: 'GEOM_INVALID', level: 'warning', n: t.invalid });
  if (t.nullGeom) o.push({ code: 'GEOM_NULL', level: 'warning', n: t.nullGeom });
  if (t.repaired) o.push({ code: 'GEOM_REPAIRED', level: 'info', n: t.repaired });
  if (t.colsCut) o.push({ code: 'COLUMNS_CUT', level: 'info', n: t.colsCut, detail: String(limits.columns) });
  if (t.textCut) o.push({ code: 'TEXT_CUT', level: 'info', n: t.textCut });
  return o;
}
