// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// An automatic style as plain JSON, for MapLibre GL JS or any renderer that reads the MapLibre style specification.
// Nothing here imports maplibre-gl: the expressions and layer specs are arrays and objects you pass to `map.addLayer`.
// A neutral color by geometry; on request, a column drives the color as categories (up to 7 and "other", color-blind
// safe) or five quantile classes. A feature with no value gets the gray "no data" look, never a neighbor's color.
import type { Feature, Field, GeometryKind } from '../types.js';

/** A MapLibre expression: nested arrays of plain values. */
export type Expression = unknown[];
/** A paint value: a color, a number or an expression. */
export type StyleValue = string | number | Expression;

/**
 * A rule from one attribute to a paint value. 'categories' maps exact values (compared as text) and gives `other` (else
 * `noData`) to the rest; 'steps' maps number classes. A feature without the attribute, or with null or an empty text,
 * gets `noData`; for 'steps', so does a value that is not a finite number (a word, `true`, a list, "Infinity").
 */
export type AttributeRule =
  | { attr: string; kind: 'categories'; values: Record<string, string | number>; noData: string | number; other?: string | number }
  | { attr: string; kind: 'steps'; /** [lowerBound, value] ascending; the first bound is the lowest class. */ stops: [number, string | number][]; noData: string | number };

/** Problems with a rule (empty = valid): bounds ascending, at least one entry, an attribute name. */
export function ruleProblems(r: AttributeRule): string[] {
  const p: string[] = [];
  if (!r.attr) p.push('no attribute');
  if (r.kind === 'categories' && Object.keys(r.values).length === 0) p.push('no categories');
  if (r.kind === 'steps') {
    if (r.stops.length === 0) p.push('no stops');
    r.stops.forEach((s, i) => { if (i && s[0] <= r.stops[i - 1][0]) p.push(`stop ${i} not ascending`); });
  }
  return p;
}

/** The MapLibre expression for the rule (the attribute name always goes through ['get', name], never concatenated). Throws on an invalid rule. */
export function attributeExpression(r: AttributeRule): Expression {
  const bad = ruleProblems(r);
  if (bad.length) throw new RangeError(`ingest: attributeExpression: ${bad.join(', ')}`);
  const value: Expression = ['get', r.attr];
  // null and '' are no data, as in `attributeValue` (MapLibre would read them as 0 or as the text '').
  const empty: Expression = ['any', ['!', ['has', r.attr]], ['==', value, null], ['==', value, '']];
  if (r.kind === 'categories') {
    const arms = Object.entries(r.values).flatMap(([k, v]) => [k, v]);
    return ['case', empty, r.noData, ['match', ['to-string', value], ...arms, r.other ?? r.noData]];
  }
  const [first, ...rest] = r.stops;
  // A text that is not a number falls back to Infinity (1 / 0), so one test catches it with "Infinity" and "1e400".
  const n: Expression = ['to-number', value, ['/', 1, 0]];
  return ['case',
    empty, r.noData,
    ['match', ['typeof', value], ['number', 'string'], false, true], r.noData,
    ['>', ['abs', n], Number.MAX_VALUE], r.noData,
    ['step', n, first[1], ...rest.flatMap(([b, v]) => [b, v])]];
}

/** The same rule evaluated in code (for a legend or a table): the value for an attribute value. */
export function attributeValue(r: AttributeRule, value: unknown): string | number {
  if (value === null || value === undefined || value === '') return r.noData;
  if (r.kind === 'categories') return Object.hasOwn(r.values, String(value)) ? r.values[String(value)] : r.other ?? r.noData;
  if (typeof value !== 'number' && typeof value !== 'string') return r.noData;
  const n = Number(value);
  if (!Number.isFinite(n)) return r.noData;
  let out = r.stops[0][1];
  for (const [b, v] of r.stops) if (n >= b) out = v;
  return out;
}

/** The category colors, most common value first: Okabe-Ito without black, distinguishable under the common color-vision deficiencies. */
export const CATEGORY_COLORS = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#56b4e9', '#d55e00', '#f0e442'];
/** The colors of the number classes, light (lowest) to dark (highest). */
export const SEQUENTIAL = ['#eff3ff', '#bdd7e7', '#6baed6', '#3182bd', '#08519c'];
/** The color of every feature when no column drives the style. */
export const DEFAULT_COLOR = '#3a7ca5';
/** The color of a feature with no value (and of the 'Other' categories). */
export const NO_DATA_COLOR = '#9aa0a6';

/** Colors that replace the defaults in `autoStyle`. */
export interface StyleOptions {
  /** The color when no column drives the style; default `DEFAULT_COLOR`. */
  defaultColor?: string;
  /** The color of 'No data' and 'Other'; default `NO_DATA_COLOR`. */
  noDataColor?: string;
}
/** One row of the legend. */
export interface LegendRow {
  /** The category, the class ("a to under b", "a and over"), 'Other', 'No data' or 'Features'. */
  label: string;
  /** The row's color. */
  color: string;
  /** Features in the row. */
  count: number;
}
/** The style `autoStyle` picked, with its legend. */
export interface AutoStyle {
  /** The column that drives the color, or null when one color is used. */
  field: string | null;
  /** The rule for that column, or null when one color is used. */
  rule: AttributeRule | null;
  /** The legend rows: the classes or categories, then 'Other' and 'No data' when there are any. */
  legend: LegendRow[];
  /** The color when `rule` is null. */
  defaultColor: string;
}

/** The columns that make a useful coloring: text with up to 50 values, or a number with a range. */
export const styleable = (fields: Field[]): Field[] => fields.filter((f) => (f.type === 'string' && f.distinct >= 1 && f.distinct <= 50) || (f.type === 'number' && f.max !== undefined && f.min !== undefined && f.max > f.min));

function quantileStops(values: number[], k: number): number[] {
  const v = [...values].sort((a, b) => a - b); const out: number[] = [];
  for (let i = 0; i < k; i++) { const q = v[Math.min(v.length - 1, Math.floor((i * v.length) / k))]; if (!out.length || q > out[out.length - 1]) out.push(q); }
  return out;
}

/**
 * A style for a layer. A 'number' column gets up to five quantile classes in `SEQUENTIAL`; any other column its seven most
 * common values in `CATEGORY_COLORS` and the rest as 'Other'. With no `field`, a name not in `fields` or a number column
 * without numbers, every feature gets the default color. Features without a value are counted as 'No data'.
 */
export function autoStyle(features: Feature[], fields: Field[], field: string | null, opts: StyleOptions = {}): AutoStyle {
  const defaultColor = opts.defaultColor ?? DEFAULT_COLOR; const noData = opts.noDataColor ?? NO_DATA_COLOR;
  const f = field ? fields.find((x) => x.name === field) : undefined;
  if (!f) return { field: null, rule: null, legend: [{ label: 'Features', color: defaultColor, count: features.length }], defaultColor };
  if (f.type === 'number') {
    const vals = features.map((x) => x.properties[f.name]).filter((v): v is number => typeof v === 'number');
    const bounds = quantileStops(vals, 5);
    if (!bounds.length) return { field: null, rule: null, legend: [{ label: 'Features', color: defaultColor, count: features.length }], defaultColor };
    const stops: [number, string][] = bounds.map((b, i) => [b, SEQUENTIAL[Math.round((i * 4) / Math.max(1, bounds.length - 1))]]);
    const rule: AttributeRule = { attr: f.name, kind: 'steps', stops, noData };
    const counts = stops.map(() => 0); let missing = 0;
    for (const x of features) { const v = x.properties[f.name]; if (typeof v !== 'number') { missing++; continue; } let k = 0; stops.forEach(([b], i) => { if (v >= b) k = i; }); counts[k]++; }
    const legend = stops.map(([b, color], i) => ({ label: i + 1 < stops.length ? `${b} to under ${stops[i + 1][0]}` : `${b} and over`, color, count: counts[i] }));
    if (missing) legend.push({ label: 'No data', color: noData, count: missing });
    return { field: f.name, rule, legend, defaultColor };
  }
  const counts = new Map<string, number>(); let missing = 0;
  for (const x of features) { const v = x.properties[f.name]; if (v === null || v === undefined) missing++; else counts.set(String(v), (counts.get(String(v)) ?? 0) + 1); }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, CATEGORY_COLORS.length);
  const values: Record<string, string> = Object.create(null) as Record<string, string>; top.forEach(([k], i) => { values[k] = CATEGORY_COLORS[i]; });
  const rule: AttributeRule = { attr: f.name, kind: 'categories', values, noData, other: noData };
  const legend: LegendRow[] = top.map(([k, c], i) => ({ label: k, color: CATEGORY_COLORS[i], count: c }));
  const other = sorted.slice(CATEGORY_COLORS.length).reduce((s, [, c]) => s + c, 0);
  if (other) legend.push({ label: 'Other', color: noData, count: other });
  if (missing) legend.push({ label: 'No data', color: noData, count: missing });
  return { field: f.name, rule, legend, defaultColor };
}

/** The color as a style value: an expression when a column drives it, else the neutral color. */
export const colorExpression = (s: AutoStyle): StyleValue => (s.rule ? attributeExpression(s.rule) : s.defaultColor);
/** The color the style gives an attribute value `v` (for a legend or a table). */
export const colorOf = (s: AutoStyle, v: unknown): string => (s.rule ? String(attributeValue(s.rule, v)) : s.defaultColor);

/** A MapLibre layer specification as plain JSON. */
export interface LayerSpec {
  /** `sourceId` with '-fill', '-outline', '-line' or '-point' appended. */
  id: string;
  /** The MapLibre layer type. */
  type: 'circle' | 'line' | 'fill';
  /** The id of the GeoJSON source. */
  source: string;
  /** The geometry types the layer draws. */
  filter?: Expression;
  /** MapLibre paint properties. */
  paint: Record<string, StyleValue | number>;
}

/**
 * Layer specs (plain JSON) to draw a source of this layer's features: one layer per geometry family present, colored
 * by the style. Use with `map.addSource(id, { type: 'geojson', data })` and `map.addLayer(spec)` for each.
 */
export function layerSpecs(sourceId: string, geometry: GeometryKind, style: AutoStyle): LayerSpec[] {
  const color = colorExpression(style);
  const isPoint: Expression = ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]];
  const isLine: Expression = ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]];
  const isPoly: Expression = ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]];
  const out: LayerSpec[] = [];
  if (geometry === 'polygon' || geometry === 'mixed') {
    out.push({ id: `${sourceId}-fill`, type: 'fill', source: sourceId, filter: isPoly, paint: { 'fill-color': color, 'fill-opacity': 0.55 } });
    out.push({ id: `${sourceId}-outline`, type: 'line', source: sourceId, filter: isPoly, paint: { 'line-color': color, 'line-width': 1.5 } });
  }
  if (geometry === 'line' || geometry === 'mixed') out.push({ id: `${sourceId}-line`, type: 'line', source: sourceId, filter: isLine, paint: { 'line-color': color, 'line-width': 2.5 } });
  if (geometry === 'point' || geometry === 'mixed') out.push({ id: `${sourceId}-point`, type: 'circle', source: sourceId, filter: isPoint, paint: { 'circle-color': color, 'circle-radius': 5, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 } });
  return out;
}
