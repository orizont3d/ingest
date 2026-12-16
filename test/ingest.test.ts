// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { describeIssue, forwardFor, ingest, messagesRo, transformFor } from '../src/index.js';
import { enc, geojsonPoints, hostile, shapefileZip, shpBuild, dbfBuild, zip, zipBomb, PRJ_STEREO70, PRJ_WGS84 } from './fixtures.js';

// WGS 84 lon / lat -> Stereo 70 E / N, to build files that are in Stereo 70 (the datum shift is part of it).
const toStereo70 = forwardFor(3844) as (lon: number, lat: number) => number[];
const stereo70Forward = (lon: number, lat: number) => toStereo70(lon, lat) as [number, number];

const ok = (r: ReturnType<typeof ingest>) => { if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.issues)}`); return r.layer; };
const code = (r: ReturnType<typeof ingest>) => (r.ok ? 'ok' : r.issues[0].code);

describe('GeoJSON', () => {
  it('reads a FeatureCollection with its columns and a missing value kept as null', () => {
    const l = ok(ingest(enc(geojsonPoints()), 'sites.geojson'));
    expect(l.format).toBe('geojson'); expect(l.geometry).toBe('point'); expect(l.stats).toMatchObject({ read: 3, kept: 3, dropped: 0 });
    expect(l.crs).toEqual({ epsg: 4326, how: 'format' });
    expect(l.fields.find((f) => f.name === 'pop')).toMatchObject({ type: 'number', min: 120, max: 300, missing: 1 });
    expect(l.features[2].properties.pop).toBeNull();
    expect(l.bbox).toEqual([23.58, 46.76, 23.6, 46.77]);
  });
  it('a column with no value at all is empty, not a boolean one', () => {
    const fc = { type: 'FeatureCollection', features: [0, 1].map((i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [23 + i, 46] }, properties: { note: null, ok: i === 0 } })) };
    const l = ok(ingest(enc(JSON.stringify(fc)), 'e.geojson'));
    expect(l.fields.find((f) => f.name === 'note')).toMatchObject({ type: 'empty', distinct: 0, missing: 2 });
    expect(l.fields.find((f) => f.name === 'ok')).toMatchObject({ type: 'boolean', distinct: 2 });
  });
  it('flattens a GeometryCollection and reads a bare geometry', () => {
    const gc = { type: 'Feature', properties: { a: 1 }, geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [1, 2] }, { type: 'LineString', coordinates: [[1, 2], [3, 4]] }] } };
    expect(ok(ingest(enc(JSON.stringify(gc)), 'x.json')).features).toHaveLength(2);
    expect(ok(ingest(enc('{"type":"Point","coordinates":[10,20]}'), 'x.json')).features).toHaveLength(1);
  });
  it('counts invalid geometries instead of hiding them, and repairs an unclosed ring (counted)', () => {
    const fc = { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]] } },
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0]] } },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: ['a', 1] } },
      { type: 'Feature', properties: {}, geometry: null },
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [5, 5] } },
    ] };
    const l = ok(ingest(enc(JSON.stringify(fc)), 'x.geojson'));
    expect(l.stats).toMatchObject({ read: 5, kept: 2, dropped: 3, repaired: 1 });
    expect(l.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['GEOM_INVALID', 'GEOM_NULL', 'GEOM_REPAIRED']));
    expect(l.issues.find((i) => i.code === 'GEOM_INVALID')?.n).toBe(2);
  });
  it('refuses a broken JSON, a non-GeoJSON object and an empty file with a code', () => {
    expect(code(ingest(enc('{"type":"FeatureCollection",'), 'x.geojson'))).toBe('JSON_INVALID');
    expect(code(ingest(enc('{"a":1}'), 'x.json'))).toBe('JSON_INVALID');
    expect(code(ingest(enc(''), 'x.json'))).toBe('EMPTY');
  });
  it('reads an old `crs` member, refuses one it does not know', () => {
    const e = (name: string, c: number[]) => JSON.stringify({ type: 'FeatureCollection', crs: { type: 'name', properties: { name } }, features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: c } }] });
    const l = ok(ingest(enc(e('urn:ogc:def:crs:EPSG::3844', [500000, 500000])), 'x.geojson'));
    expect(l.crs).toEqual({ epsg: 3844, how: 'declared' });
    expect(l.features[0].geometry.coordinates[0]).toBeCloseTo(25, 2);
    expect(code(ingest(enc(e('urn:ogc:def:crs:EPSG::31700', [500000, 500000])), 'x.geojson'))).toBe('CRS_UNSUPPORTED');
    expect(code(ingest(enc(e('something strange', [1, 1])), 'x.geojson'))).toBe('CRS_UNKNOWN');
  });
  it('does not guess a CRS from values: projected numbers with no CRS are refused (asked, not applied)', () => {
    expect(code(ingest(enc(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [410000, 590000] } }] })), 'x.geojson'))).toBe('CRS_NEEDED');
  });
  it('lets the person choose the CRS (and the axis order) for a CSV in Stereo 70', () => {
    const [E, N] = stereo70Forward(23.5899, 46.7699);
    const csv = `x;y;name\n${N.toFixed(1).replace('.', ',')};${E.toFixed(1).replace('.', ',')};Unirii\n`;
    expect(code(ingest(enc(csv), 'p.csv'))).toBe('CRS_NEEDED');
    // x = northing here (the Romanian habit), so the axes are swapped on request.
    const l = ok(ingest(enc(csv), 'p.csv', { crs: 3844, axisOrder: 'yx' }));
    expect(l.features[0].geometry.coordinates[0]).toBeCloseTo(23.5899, 2);
    expect(l.features[0].geometry.coordinates[1]).toBeCloseTo(46.7699, 2);
  });
});

describe('axis order', () => {
  it('cannot tell a swapped Stereo 70 pair inside Romania, so it says so and offers the swap', () => {
    const [E, N] = stereo70Forward(27.59, 47.16);
    const l = ok(ingest(enc(`x,y\n${N},${E}\n`), 'p.csv', { crs: 3844 }));
    expect(l.issues.find((i) => i.code === 'CRS_AXES')).toMatchObject({ level: 'info', detail: 'check' });
    expect(ok(ingest(enc(`x,y\n${N},${E}\n`), 'p.csv', { crs: 3844, axisOrder: 'yx' })).features[0].geometry.coordinates[0]).toBeCloseTo(27.59, 2);
  });
  it('refuses Web Mercator numbers named Stereo 70 (they land far outside Romania or off Earth)', () => {
    expect(['CRS_AXES', 'CRS_OUT_OF_RANGE']).toContain(code(ingest(enc('x,y\n2626000,5906000\n'), 'p.csv', { crs: 3844 })));
  });
});

describe('CSV', () => {
  it('finds lat / lon in any common spelling, with a comma, semicolon or tab, and a BOM', () => {
    for (const [d, text] of [[',', 'name,lat,lon,n\nA,46.77,23.59,3\nB,46.76,23.58,4'], [';', '﻿nume;Latitudine;Longitudine;n\nA;46,77;23,59;3\nB;46,76;23,58;4'], ['\t', 'name\tlatitude\tlongitude\nA\t46.77\t23.59\nB\t46.76\t23.58']]) {
      const l = ok(ingest(enc(text), 'p.csv'));
      expect(l.features, d).toHaveLength(2); expect(l.features[0].geometry.coordinates).toEqual([23.59, 46.77]);
    }
  });
  it('reads the decimal comma only where the delimiter is not a comma, and numbers as numbers', () => {
    const l = ok(ingest(enc('nume;lat;lon;valoare\nA;46,77;23,59;1,5\nB;46,76;23,58;2,5'), 'p.csv'));
    expect(l.features[0].properties.valoare).toBe(1.5);
    expect(l.fields.find((f) => f.name === 'valoare')?.type).toBe('number');
  });
  it('handles quotes, doubled quotes and a newline inside a quoted value', () => {
    const l = ok(ingest(enc('name,lat,lon\n"Cafe ""Z"", Cluj",46.77,23.59\n"two\nlines",46.7,23.5'), 'p.csv'));
    expect(l.features[0].properties.name).toBe('Cafe "Z", Cluj'); expect(l.features[1].properties.name).toBe('two\nlines');
  });
  it('reads a WKT column and skips rows without coordinates, counted', () => {
    const l = ok(ingest(enc('id,wkt\n1,"POLYGON((23 46, 24 46, 24 47, 23 46))"\n2,"POINT(23.5 46.5)"\n3,"garbage"'), 'p.csv'));
    expect(l.stats.kept).toBe(2); expect(l.geometry).toBe('mixed');
    expect(l.issues.find((i) => i.code === 'CSV_BAD_ROWS')?.n).toBe(1);
  });
  it('a wktField the caller names wins over a lat / lon pair found by name; one not in the header is refused', () => {
    const text = 'lat,lon,shape\n46.5,23.5,"POINT(24 47)"\n46.6,23.6,"POINT(24.1 47.1)"';
    const l = ok(ingest(enc(text), 'p.csv', { wktField: 'shape' }));
    expect(l.features.map((f) => f.geometry.coordinates)).toEqual([[24, 47], [24.1, 47.1]]);
    expect(l.fields.map((f) => f.name)).not.toContain('shape');
    expect(ok(ingest(enc(text), 'p.csv')).features[0].geometry.coordinates).toEqual([23.5, 46.5]);
    expect(code(ingest(enc(text), 'p.csv', { wktField: 'geometry' }))).toBe('CSV_NO_COORDS');
  });
  it('says what is missing when there are no coordinate columns (addresses are not converted)', () => {
    const r = ingest(enc('address,price\nStrada X 5,100\n'), 'p.csv');
    expect(r.ok ? '' : r.issues[0]).toMatchObject({ code: 'CSV_NO_COORDS', detail: 'address, price' });
  });
});

describe('GPX and KML', () => {
  it('reads waypoints, tracks and routes from GPX', () => {
    const gpx = '<?xml version="1.0"?><gpx version="1.1"><wpt lat="46.77" lon="23.59"><name>W &amp; 1</name></wpt><trk><name>T</name><trkseg><trkpt lat="46.7" lon="23.5"/><trkpt lat="46.8" lon="23.6"/></trkseg></trk></gpx>';
    const l = ok(ingest(enc(gpx), 'r.gpx'));
    expect(l.format).toBe('gpx'); expect(l.features.map((f) => f.geometry.type)).toEqual(['Point', 'LineString']); expect(l.features[0].properties.name).toBe('W & 1');
  });
  it('reads a KML (point, polygon with a hole, multigeometry, extended data) and strips the HTML of a description', () => {
    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><name>P</name><description><![CDATA[<b>hi</b><script>alert(1)</script>]]></description><Point><coordinates>23.59,46.77,0</coordinates></Point></Placemark>
      <Placemark><name>Z</name><ExtendedData><Data name="rank"><value>3</value></Data></ExtendedData><Polygon><outerBoundaryIs><LinearRing><coordinates>23,46 24,46 24,47 23,46</coordinates></LinearRing></outerBoundaryIs><innerBoundaryIs><LinearRing><coordinates>23.2,46.2 23.4,46.2 23.4,46.4 23.2,46.2</coordinates></LinearRing></innerBoundaryIs></Polygon></Placemark>
      <NetworkLink><Link><href>http://evil.example/x.kml</href></Link></NetworkLink></Document></kml>`;
    const l = ok(ingest(enc(kml), 'k.kml'));
    expect(l.stats.kept).toBe(2); expect(l.features[0].properties.description).toBe('hi alert(1)'); expect(l.features[1].properties.rank).toBe('3');
    expect((l.features[1].geometry as { coordinates: unknown[] }).coordinates).toHaveLength(2);
    expect(JSON.stringify(l)).not.toContain('evil.example');
  });
  it('refuses an XML with a DTD / entities (billion laughs has nothing to expand)', () => {
    expect(code(ingest(enc(hostile.entityBomb), 'k.kml'))).toBe('XML_DOCTYPE');
  });
});

describe('Shapefile in a zip', () => {
  it('reads points, attributes (UTF-8) and the .prj', () => {
    const l = ok(ingest(shapefileZip({ cpg: 'UTF-8' }), 'sites.zip'));
    expect(l.format).toBe('shapefile'); expect(l.stats.kept).toBe(3); expect(l.crs).toEqual({ epsg: 4326, how: 'prj' });
    expect(l.features[1].properties).toEqual({ name: 'Parcul Mic', height: 15 });
  });
  it('decodes Windows-1250 text from the .cpg (Romanian letters)', () => {
    const w1250 = (s: string) => new Uint8Array([...s].map((c) => ({ 'ș': 0xba, 'ț': 0xfe, 'ă': 0xe3, 'î': 0xee }[c] ?? c.charCodeAt(0))));
    const files = { 'a.shp': shpBuild('point', [[23.59, 46.77]]), 'a.dbf': dbfBuild([['nume', 'C', 12]], [['Piața Unirii'.replace('ț', 'ț')]], w1250), 'a.prj': PRJ_WGS84, 'a.cpg': '1250' };
    const l = ok(ingest(zip(files), 'a.zip'));
    expect(l.features[0].properties.nume).toBe('Piața Unirii');
  });
  it('reprojects Stereo 70 from the .prj, and refuses a zip with no .prj unless the person chooses the CRS', () => {
    const [E, N] = stereo70Forward(23.5899, 46.7699);
    const z = shapefileZip({ prj: PRJ_STEREO70, points: [[E, N], [E + 100, N + 100], [E - 100, N]] });
    const l = ok(ingest(z, 's.zip'));
    expect(l.crs).toEqual({ epsg: 3844, how: 'prj' });
    expect(l.features[0].geometry.coordinates[0]).toBeCloseTo(23.5899, 2);
    expect(code(ingest(shapefileZip({ prj: null, points: [[E, N]] }), 's.zip'))).toBe('SHP_NO_PRJ');
    expect(ok(ingest(shapefileZip({ prj: null, points: [[E, N]] }), 's.zip', { crs: 3844 })).crs).toEqual({ epsg: 3844, how: 'chosen' });
  });
  it('reads polygons with a hole (clockwise outer, counter-clockwise hole)', () => {
    const outer = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]]; const hole = [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]];
    const l = ok(ingest(zip({ 'p.shp': shpBuild('polygon', [[outer, hole]]), 'p.prj': PRJ_WGS84 }), 'p.zip'));
    expect(l.features[0].geometry.type).toBe('Polygon'); expect((l.features[0].geometry.coordinates as unknown[]).length).toBe(2);
  });
  it('counts a record that lies about its size (truncated) instead of following it', () => {
    const shp = shpBuild('point', [[1, 1], [2, 2]]); const cut = shp.slice(0, shp.length - 6);
    const l = ok(ingest(zip({ 'a.shp': cut, 'a.prj': PRJ_WGS84 }), 'a.zip'));
    expect(l.stats.kept).toBe(1);
  });
});

describe('CRS', () => {
  it('Stereo 70 round-trips through WGS 84 to about a millimeter, and Cluj-like / Bucharest-like points land where they should', () => {
    const back = transformFor(3844) as (x: number, y: number) => number[];
    for (const [lon, lat] of [[25, 46], [23.5899, 46.7699], [26.1025, 44.4268], [21.2, 45.75]]) {
      const [E, N] = stereo70Forward(lon, lat); const [l2, p2] = back(E, N);
      expect(l2).toBeCloseTo(lon, 7); expect(p2).toBeCloseTo(lat, 7);
    }
    // Plausibility ranges of the grid (not survey control points).
    const cj = stereo70Forward(23.5899, 46.7699); expect(cj[0]).toBeGreaterThan(385000); expect(cj[0]).toBeLessThan(400000); expect(cj[1]).toBeGreaterThan(580000); expect(cj[1]).toBeLessThan(592000);
    const bu = stereo70Forward(26.1025, 44.4268); expect(bu[0]).toBeGreaterThan(575000); expect(bu[0]).toBeLessThan(595000); expect(bu[1]).toBeGreaterThan(318000); expect(bu[1]).toBeLessThan(332000);
  });
  it('Stereo 70 to WGS 84 matches values from an independent implementation (EPSG method 9809 + 7-parameter Helmert) to 0.1 m', () => {
    const t = transformFor(3844) as (x: number, y: number) => number[];
    const refs: [number, number, number, number][] = [
      [500000, 500000, 24.99844577514944, 45.99971818665662],
      [392317.27, 586521.96, 23.588306601613603, 46.76961050409978],
      [587785.6, 325790.21, 26.101003328537196, 44.42650696717714],
    ];
    for (const [E, N, lon, lat] of refs) { const o = t(E, N); expect(Math.abs(o[0] - lon) * 76000).toBeLessThan(0.1); expect(Math.abs(o[1] - lat) * 111000).toBeLessThan(0.1); }
  });
  it('UTM and Web Mercator invert their forward', () => {
    const [E, N] = (forwardFor(32634) as (a: number, b: number) => number[])(23.59, 46.77); const [lon, lat] = (transformFor(32634) as (x: number, y: number) => number[])(E, N);
    expect(lon).toBeCloseTo(23.59, 7); expect(lat).toBeCloseTo(46.77, 7);
    expect(E).toBeGreaterThan(300000); expect(E).toBeLessThan(700000);
    const [x, y] = [23.59 * 111319.49079327357, 5906000]; const m = (transformFor(3857) as (x: number, y: number) => number[])(x, y);
    expect(m[0]).toBeCloseTo(23.59, 6); expect(m[1]).toBeGreaterThan(46); expect(m[1]).toBeLessThan(47);
  });
  it('knows every UTM zone of WGS 84 and ETRS89, and keeps proj4 free of global definitions', async () => {
    expect(transformFor(32633)).not.toBeNull(); expect(transformFor(32733)).not.toBeNull(); expect(transformFor(25833)).not.toBeNull();
    const proj4 = (await import('proj4')).default;
    expect(proj4.defs('EPSG:3844')).toBeUndefined();
  });
  it('refuses Dealul Piscului (31700) and an unknown code, never guesses; the caller can supply its own definition', () => {
    expect(transformFor(31700)).toBeNull(); expect(transformFor(99999)).toBeNull();
    const own = transformFor(2154, { 2154: '+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs' }) as (x: number, y: number) => number[];
    const o = own(700000, 6600000); expect(o[0]).toBeCloseTo(3, 5); expect(o[1]).toBeCloseTo(46.5, 5);
    const c = ingest(enc(JSON.stringify({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [700000, 6600000] } })), 'p.geojson', { crs: 2154 });
    expect(c.ok ? '' : c.issues[0].code).toBe('CRS_UNKNOWN');
  });
  it('names the system of a .prj only when it is certain (UTM needs its datum; a bare zone is refused)', () => {
    const utm = (datum: string) => `PROJCS["x_UTM_Zone_34N",GEOGCS["GCS",DATUM["${datum}",SPHEROID["s",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["Central_Meridian",21.0],UNIT["Meter",1.0]]`;
    const z = (prj: string) => ingest(zip({ 'a.shp': shpBuild('point', [[500000, 5000000]]), 'a.prj': prj }), 'a.zip');
    expect(ok(z(utm('D_WGS_1984'))).crs).toEqual({ epsg: 32634, how: 'prj' });
    expect(code(z(utm('D_Unknown_Datum')))).toBe('CRS_UNKNOWN');
  });
});

describe('limits and hostile files', () => {
  it('refuses a file over the limit and more features than allowed, with the numbers', () => {
    const r = ingest(enc(geojsonPoints()), 'x.geojson', { limits: { fileBytes: 50 } }); expect(code(r)).toBe('TOO_BIG');
    const t = ingest(enc('lat,lon\n1,1\n2,2\n3,3\n'), 'x.csv', { limits: { features: 2 } }); expect(t.ok ? '' : t.issues[0]).toMatchObject({ code: 'TOO_MANY', n: 2 });
  });
  it('refuses a zip bomb from its declared sizes, before unpacking it (60 MB of zeros in a few KB)', () => {
    const z = zipBomb(); expect(z.byteLength).toBeLessThan(200_000);
    expect(code(ingest(z, 'b.zip', { limits: { unzippedBytes: 10 * 1024 * 1024 } }))).toBe('ZIP_BOMB');
    expect(code(ingest(z, 'b.zip'))).toBe('ZIP_BOMB'); // the ratio limit catches it with the default sizes too
  });
  it('refuses too many entries and a path with ..', () => {
    const many = zip(Object.fromEntries(Array.from({ length: 70 }, (_, i) => [`f${i}.csv`, 'lat,lon\n1,1']))); expect(code(ingest(many, 'm.zip'))).toBe('ZIP_TOO_MANY');
    expect(code(ingest(zip({ '../../evil.csv': 'lat,lon\n1,1' }), 'e.zip'))).toBe('ZIP_PATH');
  });
  it('refuses a damaged zip and a zip with nothing readable in it', () => {
    expect(code(ingest(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]), 'x.zip'))).toBe('ZIP_INVALID');
    expect(code(ingest(zip({ 'readme.txt': 'hi', 'a.exe': 'MZ' }), 'x.zip'))).toBe('ZIP_NO_DATA');
  });
  it('refuses JSON nested 100,000 deep without recursing into it', () => {
    expect(code(ingest(enc(hostile.deepJson), 'd.json'))).toBe('JSON_DEPTH');
  });
  it('refuses HTML, SVG, scripts, images and executables whatever the extension says', () => {
    expect(code(ingest(enc(hostile.htmlAsCsv), 'x.csv'))).toBe('NOT_DATA');
    expect(code(ingest(enc(hostile.svg), 'x.kml'))).toBe('NOT_DATA');
    expect(code(ingest(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0]), 'x.geojson'))).toBe('NOT_DATA');
    expect(code(ingest(new Uint8Array([0x4d, 0x5a, 0x90, 0]), 'x.csv'))).toBe('NOT_DATA');
    expect(code(ingest(enc('alert(1)'), 'x.js'))).toBe('EXTENSION');
    expect(code(ingest(enc('<svg/>'), 'x.svg'))).toBe('EXTENSION');
  });
  it('refuses a content / extension mismatch (a zip called .csv, JSON called .gpx)', () => {
    expect(code(ingest(shapefileZip(), 'x.csv'))).toBe('TYPE_MISMATCH');
    expect(code(ingest(enc(geojsonPoints()), 'x.gpx'))).toBe('TYPE_MISMATCH');
  });
  it('names the formats it cannot open yet instead of failing quietly', () => {
    const gpkg = new Uint8Array([...enc('SQLite format 3\0'), 1, 2, 3]);
    const r = ingest(gpkg, 'x.zip'); expect(r.ok ? '' : r.issues[0]).toMatchObject({ code: 'UNSUPPORTED_FORMAT', detail: 'GeoPackage' });
  });
  it('keeps attribute values as plain text: markup stays text, control and bidi characters go, prototype keys are skipped', () => {
    const l = ok(ingest(enc(hostile.scriptInProps), 'h.geojson'));
    const p = l.features[0].properties;
    expect(p['<img src=x onerror=alert(1)>']).toBe('<script>alert(1)</script>'); // text, to be shown with textContent only
    expect(p.name).not.toMatch(/‮/); expect(Object.keys(p)).not.toContain('__proto__'); expect(Object.keys(p)).not.toContain('constructor');
    expect(Object.getPrototypeOf(p)).toBe(Object.prototype);
  });
  it('cuts long values and many columns, and says so', () => {
    const props: Record<string, string> = { big: 'x'.repeat(5000) }; for (let i = 0; i < 260; i++) props[`c${i}`] = String(i);
    const l = ok(ingest(enc(JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: props })), 'x.geojson'));
    expect((l.features[0].properties.big as string).length).toBe(1000);
    expect(l.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['COLUMNS_CUT', 'TEXT_CUT']));
    expect(Object.keys(l.features[0].properties).length).toBe(200);
  });
  it('rejects coordinates that are not finite numbers or fall off Earth after reprojection', () => {
    const r = ingest(enc(JSON.stringify({ type: 'FeatureCollection', crs: { properties: { name: 'EPSG:3857' } }, features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [1e12, 1e12] } }] })), 'x.geojson');
    expect(code(r)).toBe('CRS_OUT_OF_RANGE');
  });
});

describe('v1 behaviors the public build relies on', () => {
  it('names Stereo 70 when projected numbers fit Romania and applies nothing by itself', () => {
    const [E, N] = stereo70Forward(23.5899, 46.7699);
    const r = ingest(enc(`lat,lon\n${N.toFixed(1)},${E.toFixed(1)}\n`), 'p.csv');
    expect(r.ok ? '' : r.issues[0]).toMatchObject({ code: 'CRS_NEEDED', detail: 'stereo70' });
    const far = ingest(enc('x,y\n2626000,5900000\n'), 'p.csv'); // Web Mercator numbers
    expect(far.ok ? '' : far.issues[0]).toMatchObject({ code: 'CRS_NEEDED' }); expect(far.ok ? '' : far.issues[0].detail).toBeUndefined();
  });
  it('refuses empty inputs of every kind with a code, never a blank layer', () => {
    expect(code(ingest(enc(''), 'a.csv'))).toBe('EMPTY');
    expect(code(ingest(enc('   \n\n'), 'a.geojson'))).not.toBe('ok');
    expect(code(ingest(enc('lat,lon\n'), 'a.csv'))).toBe('CSV_EMPTY');
    expect(code(ingest(enc(JSON.stringify({ type: 'FeatureCollection', features: [] })), 'a.geojson'))).not.toBe('ok');
  });
  it('reads a CSV with a BOM, CRLF and a decimal comma in a semicolon file; the plain comma file stays dot-decimal', () => {
    const r = ok(ingest(enc('﻿name;lat;lon\r\nA;46,77;23,59\r\nB;46,78;23,60\r\n'), 'a.csv'));
    expect(r.stats.kept).toBe(2); expect(r.features[0].geometry.coordinates[1]).toBeCloseTo(46.77, 5);
    expect(ok(ingest(enc('lat,lon\n46.77,23.59\n'), 'a.csv')).stats.kept).toBe(1);
  });
  it('stops a huge CSV at the feature limit while reading rows (it does not build the rest)', () => {
    const rows = Array.from({ length: 5000 }, (_, i) => `${46 + i / 1e5},${23 + i / 1e5}`).join('\n');
    const t0 = Date.now();
    const r = ingest(enc(`lat,lon\n${rows}\n`), 'big.csv', { limits: { features: 100 } });
    expect(r.ok ? '' : r.issues[0]).toMatchObject({ code: 'TOO_MANY', n: 100 }); expect(Date.now() - t0).toBeLessThan(2000);
  });
  it('rejects a GeoJSON with too many features by the limit', () => {
    const f = Array.from({ length: 50 }, () => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [23.5, 46.7] } }));
    expect(code(ingest(enc(JSON.stringify({ type: 'FeatureCollection', features: f })), 'a.geojson', { limits: { features: 10 } }))).toBe('TOO_MANY');
  });
  it('every refusal carries a sentence in both languages (no empty or undefined text)', () => {
    for (const bytes of ['', 'not json', '{"type":"FeatureCollection"}', 'name\nx\n']) {
      const r = ingest(enc(bytes), 'a.' + (bytes.startsWith('{') || bytes === 'not json' ? 'geojson' : 'csv'));
      if (!r.ok) for (const d of [undefined, messagesRo]) expect(describeIssue(r.issues[0], d)).toMatch(/\S{3}/);
    }
  });
});

describe('small edges', () => {
  it('a UTF-16 text file is named as such, with the fix, not called binary', () => {
    const u16 = new Uint8Array([0xff, 0xfe, ...[...'name,lat,lon\n'].flatMap((c) => [c.charCodeAt(0), 0])]);
    const r = ingest(u16, 'a.csv'); expect(r.ok ? '' : r.issues[0]).toMatchObject({ code: 'NOT_DATA', detail: 'utf16' });
    expect(describeIssue({ code: 'NOT_DATA', level: 'error', detail: 'utf16' })).toMatch(/Save it as UTF-8/);
    expect(describeIssue({ code: 'NOT_DATA', level: 'error', detail: 'utf16' }, messagesRo)).toMatch(/Salvează-l ca UTF-8/);
  });
  it('a column named toString or valueOf counts against the column limit like any other', () => {
    const fc = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [23.5, 46.7] }, properties: { a: 1, toString: 2, valueOf: 3 } }] });
    const r = ingest(enc(fc), 'x.geojson', { limits: { columns: 1 } });
    expect(r.ok && r.layer.fields.map((f) => f.name)).toEqual(['a']);
  });
});
