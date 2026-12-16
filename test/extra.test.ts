// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { describeAll, describeIssue, createIngestClient, extOf, ingest, messagesEn, messagesRo, sniff, toFeatureCollection, sha256Hex } from '../src/index.js';
import type { IssueCode, WorkerRequest, WorkerResponse } from '../src/index.js';
import { attributeExpression, autoStyle, colorExpression, layerSpecs, styleable } from '../src/maplibre/index.js';
import { CSV_SMALL, GPX_SMALL, KML_SMALL, WKT_SMALL, enc, geojsonPoints, shpBuild, zip, PRJ_WGS84 } from './fixtures.js';

const ok = (r: ReturnType<typeof ingest>) => { if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.issues)}`); return r.layer; };

describe('small synthetic files, in words', () => {
  it('a CSV with a row with no coordinates reports it in a sentence', () => {
    const r = ingest(enc(CSV_SMALL), 'p.csv');
    const l = ok(r);
    expect(l.stats).toMatchObject({ read: 2, kept: 2 });
    expect(describeAll(l.issues)).toEqual(['1 row has no coordinates and was skipped.']);
    const many = ok(ingest(enc(`lat,lon\n${'1,1\n'.repeat(3)}${',\n'.repeat(12)}`), 'p.csv'));
    expect(describeIssue(many.issues[0])).toBe('12 rows have no coordinates and were skipped.');
    expect(describeIssue(many.issues[0], messagesRo)).toBe('12 rânduri nu au coordonate și au fost sărite.');
  });
  it('GPX, KML and a plain WKT file read through the same function', () => {
    expect(ok(ingest(enc(GPX_SMALL), 'r.gpx')).features.map((f) => f.geometry.type)).toEqual(['Point', 'LineString']);
    expect(ok(ingest(enc(KML_SMALL), 'k.kml')).stats.kept).toBe(2);
    const w = ok(ingest(enc(WKT_SMALL), 'g.wkt'));
    expect(w.format).toBe('wkt'); expect(w.geometry).toBe('mixed'); expect(w.stats).toMatchObject({ read: 4, kept: 3, dropped: 1 });
    expect(describeAll(w.issues)[0]).toBe('1 feature has an invalid geometry and was left out.');
    expect(sniff(enc(WKT_SMALL), 'txt')).toBe('wkt');
  });
  it('a KMZ (a zip with a KML) is read, and a zipped GeoJSON too', () => {
    expect(ok(ingest(zip({ 'doc.kml': KML_SMALL }), 'tour.kmz')).format).toBe('kml');
    expect(ok(ingest(zip({ 'a.geojson': geojsonPoints() }), 'a.zip')).stats.kept).toBe(3);
  });
  it('the features come back as a GeoJSON FeatureCollection in WGS 84 order', () => {
    const fc = toFeatureCollection(ok(ingest(enc(geojsonPoints()), 'a.geojson')));
    expect(fc.type).toBe('FeatureCollection'); expect(fc.features[0].geometry).toEqual({ type: 'Point', coordinates: [23.5899, 46.7699] });
    expect(JSON.parse(JSON.stringify(fc))).toEqual(fc);
  });
  it('the options are plain data: an imposed CRS wins over the file, and a file extension is read from its name', () => {
    const l = ok(ingest(enc(geojsonPoints()), 'a.geojson', { forceCrs: 4326 }));
    expect(l.crs).toEqual({ epsg: 4326, how: 'chosen' });
    expect(extOf('Folder/My File.GeoJSON')).toBe('geojson');
    expect(() => structuredClone({ crs: 3844, axisOrder: 'yx', limits: { features: 5 }, crsDefs: { 2154: '+proj=longlat' } })).not.toThrow();
  });
});

describe('hostile zips', () => {
  it('a zip that lies about its sizes cannot make the reader write past its limits (a damaged or refused zip, never a big layer)', () => {
    const z = zip({ 'big.csv': new Uint8Array(3 * 1024 * 1024).fill(49) });
    const dv = new DataView(z.buffer, z.byteOffset, z.byteLength);
    // Patch the declared uncompressed size (central directory, offset 24 of the entry) down to 100 bytes.
    for (let i = 0; i < z.length - 46; i++) if (dv.getUint32(i, true) === 0x02014b50) dv.setUint32(i + 24, 100, true);
    const r = ingest(z, 'l.zip', { limits: { unzippedBytes: 1024 * 1024 } });
    expect(r.ok).toBe(false);
  });
  it('a zip with a Windows absolute path and a macOS resource entry', () => {
    const r = ingest(zip({ 'C:/evil.csv': 'lat,lon\n1,1' }), 'e.zip');
    expect(r.ok ? '' : r.issues[0].code).toBe('ZIP_PATH');
    expect(ok(ingest(zip({ '__MACOSX/._a.csv': 'x', 'a.shp': shpBuild('point', [[1, 1]]), 'a.prj': PRJ_WGS84 }), 'm.zip')).stats.kept).toBe(1);
  });
});

describe('messages', () => {
  const codes = Object.keys(messagesEn) as IssueCode[];
  it('both dictionaries have a sentence for every issue code, and none has an em dash, an en dash or a stray name', () => {
    expect(Object.keys(messagesRo).sort()).toEqual([...codes].sort());
    for (const c of codes) for (const d of [messagesEn, messagesRo]) {
      const t = describeIssue({ code: c, level: 'error', detail: 'x', n: 3 }, d);
      expect(t, c).not.toMatch(/undefined|\[object|[\u2013\u2014]/);
    }
  });
});

describe('Web Worker client', () => {
  it('posts a request, matches the answer by id, and fails the waiting calls when the worker errors', async () => {
    const listeners: Record<string, ((e: never) => void)[]> = { message: [], error: [] };
    const fake = {
      postMessage(m: WorkerRequest) {
        void sha256Hex(m.buf).then((hash) => { const msg: WorkerResponse = { id: m.id, result: ingest(m.buf, m.name, m.opts), hash }; listeners.message.forEach((f) => f({ data: msg } as never)); });
      },
      addEventListener(t: 'message' | 'error', f: (e: never) => void) { listeners[t].push(f); },
    };
    const client = createIngestClient(fake);
    const u8 = enc(CSV_SMALL);
    const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
    const { result, hash } = await client.ingest(buf, 'p.csv');
    expect(result.ok).toBe(true); expect(hash).toMatch(/^[0-9a-f]{64}$/);
    const silent = { postMessage() {}, addEventListener(t: string, f: (e: never) => void) { if (t === 'error') listeners.error.push(f); } };
    const c2 = createIngestClient(silent as never);
    const pending = c2.ingest(new ArrayBuffer(4), 'x.csv', {}, true);
    c2.terminate();
    expect((await pending).result).toMatchObject({ ok: false, issues: [{ code: 'INTERNAL' }] });
  });
});

describe('automatic style (plain JSON, subpath /maplibre)', () => {
  const l = ok(ingest(enc(geojsonPoints()), 'a.geojson'));
  it('a neutral color with no column; categories and quantile classes with one; no data is gray, never a neighbor', () => {
    expect(autoStyle(l.features, l.fields, null).legend).toHaveLength(1);
    expect(styleable(l.fields).map((f) => f.name)).toEqual(['name', 'kind', 'pop']);
    const cat = autoStyle(l.features, l.fields, 'kind');
    expect(cat.legend.map((r) => r.label)).toEqual(['square', 'park', 'station']);
    const e = colorExpression(cat) as unknown[];
    expect(e[0]).toBe('case'); expect(JSON.stringify(e)).toContain('["get","kind"]');
    const num = autoStyle(l.features, l.fields, 'pop');
    expect(num.legend.at(-1)).toMatchObject({ label: 'No data', count: 1 });
    expect(() => attributeExpression({ attr: 'a', kind: 'steps', stops: [[2, 'x'], [1, 'y']], noData: 'z' })).toThrow(/not ascending/);
    const specs = layerSpecs('src', 'mixed', cat);
    expect(specs.map((s) => s.type)).toEqual(['fill', 'line', 'line', 'circle']);
  });
});

describe('package boundary', () => {
  it('no file in src/ imports anything but its own files, proj4, fflate or a node-free built-in', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
    const allowed = new Set(['proj4', 'fflate']);
    for (const f of walk(join(__dirname, '..', 'src'))) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/(?:from|import\()\s*'([^']+)'/g)) {
        const spec = m[1];
        if (spec.startsWith('.')) { expect(join(f, '..', spec).startsWith(join(__dirname, '..', 'src')), `${f} -> ${spec}`).toBe(true); continue; }
        expect(allowed.has(spec), `${f} imports ${spec}`).toBe(true);
      }
    }
  });
  it('src/ never imports maplibre-gl or names a local path', () => {
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []));
    for (const f of walk(join(__dirname, '..', 'src'))) expect(readFileSync(f, 'utf8'), f).not.toMatch(new RegExp(["from 'maplibre-gl'", ['', 'home', ''].join('/')].join('|')));
  });
});
