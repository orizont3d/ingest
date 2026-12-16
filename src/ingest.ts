// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// One function from bytes to a clean layer. Nothing in it touches a page, a network or a disk, so it runs in the browser,
// in a Web Worker and in Node alike.
import { epsgFromPrj, requireCrs } from './crs.js';
import { bboxOf, buildFeatures, describeFields, geometryKind, newTally, plausible, statsIssues, type Ctx } from './features.js';
import { LIMITS, type Limits } from './limits.js';
import { parseCsv } from './parse/csv.js';
import { parseGeoJson } from './parse/geojson.js';
import { parseGpx } from './parse/gpx.js';
import { parseKml } from './parse/kml.js';
import { joinShapefile, parseDbf, parseShp } from './parse/shapefile.js';
import { parseWktLines } from './parse/wkt.js';
import { extOf, sniff, type Kind } from './sniff.js';
import { UserDataError, type CrsInfo, type Format, type IngestOptions, type IngestResult, type Issue, type ParsedLayer, type RawFeature } from './types.js';
import { unzipSafe } from './zip.js';

const dec = (b: Uint8Array) => new TextDecoder('utf-8').decode(b);
const baseName = (n: string) => n.replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]{1,8}$/, '').slice(0, 80) || 'layer';

interface Stage { format: Format; raws: RawFeature[]; epsg: number | null; how: CrsInfo['how']; extra: Issue[]; xyFields?: boolean; name?: string }

function fromZip(b: Uint8Array, limits: Limits, opts: IngestOptions): Stage {
  const files = unzipSafe(b, limits);
  const names = Object.keys(files);
  const by = (re: RegExp) => names.filter((n) => re.test(n));
  const shp = by(/\.shp$/i)[0];
  if (shp) {
    const stem = shp.slice(0, -4);
    const pick = (ext: string) => names.find((n) => n.toLowerCase() === `${stem}.${ext}`.toLowerCase());
    const dbfName = pick('dbf'); const prjName = pick('prj'); const cpgName = pick('cpg');
    const shpData = parseShp(files[shp], limits.features);
    const dbf = dbfName ? parseDbf(files[dbfName], cpgName ? dec(files[cpgName]) : undefined, limits.features) : null;
    const extra: Issue[] = [];
    if (dbf?.guessed && dbf.encoding !== 'utf-8') extra.push({ code: 'DBF_ENCODING', level: 'info', detail: dbf.encoding });
    let epsg: number | null = null;
    let how: CrsInfo['how'] = 'prj';
    const prj = prjName ? dec(files[prjName]) : null;
    if (prj !== null) epsg = epsgFromPrj(prj);
    if (epsg === null) {
      // No .prj, or one the reader cannot name: the caller's choice, or an imposed CRS, or a refusal that says which.
      if (opts.crs) { epsg = opts.crs; how = 'chosen'; }
      else if (opts.forceCrs == null) throw prj === null ? new UserDataError('SHP_NO_PRJ') : new UserDataError('CRS_UNKNOWN', prj.replace(/\s+/g, ' ').slice(0, 80));
    }
    return { format: 'shapefile', raws: joinShapefile(shpData, dbf?.rows ?? null), epsg, how, extra, name: stem };
  }
  const one = names.find((n) => /\.(geojson|json)$/i.test(n)) ?? names.find((n) => /\.kml$/i.test(n)) ?? names.find((n) => /\.gpx$/i.test(n)) ?? names.find((n) => /\.(csv|tsv)$/i.test(n));
  if (!one) throw new UserDataError('ZIP_NO_DATA');
  return fromText(dec(files[one]), sniff(files[one], extOf(one)), opts, limits, one);
}

function fromText(text: string, kind: Kind, opts: IngestOptions, limits: Limits, name?: string): Stage {
  const extra: Issue[] = [];
  if (kind === 'json') { const p = parseGeoJson(text, limits.depth, opts.forceCrs != null); const epsg = p.epsg ?? opts.crs ?? null; return { format: 'geojson', raws: p.features, epsg, how: p.epsg ? 'declared' : opts.crs ? 'chosen' : 'format', extra, name }; }
  if (kind === 'kml') return { format: 'kml', raws: parseKml(text, limits.depth), epsg: 4326, how: 'format', extra, name };
  if (kind === 'gpx') return { format: 'gpx', raws: parseGpx(text, limits.depth), epsg: 4326, how: 'format', extra, name };
  if (kind === 'wkt') return { format: 'wkt', raws: parseWktLines(text, limits.features, Math.min(limits.depth, 8)).map((r) => ({ geometry: r.geometry, properties: {} })), epsg: opts.crs ?? null, how: opts.crs ? 'chosen' : 'wgs84-by-range', extra, name };
  const r = parseCsv(text, { xField: opts.xField, yField: opts.yField, wktField: opts.wktField, maxRows: limits.features, maxDepth: limits.depth });
  if (r.badRows) extra.push({ code: 'CSV_BAD_ROWS', level: 'warning', n: r.badRows });
  // A CSV carries no CRS: the caller's choice, else WGS 84 only when every pair is a valid lon / lat.
  return { format: 'csv', raws: r.features, epsg: opts.crs ?? null, how: opts.crs ? 'chosen' : 'wgs84-by-range', extra, xyFields: r.mode === 'xy', name };
}

/** Whether `fn` holds for every sampled (a, b) pair of the raw coordinates (the first 5000 pairs), and how many pairs were seen. */
function samplePairs(raws: RawFeature[], fn: (a: number, b: number) => boolean): { all: boolean; n: number } {
  let n = 0;
  for (const r of raws) {
    const flat: number[] = [];
    const each = (a: unknown): void => { if (Array.isArray(a) && typeof a[0] === 'number') flat.push(a[0] as number, a[1] as number); else if (Array.isArray(a)) for (const x of a) each(x); };
    each((r.geometry as { coordinates?: unknown } | null)?.coordinates);
    for (let i = 0; i < flat.length; i += 2) { if (!fn(flat[i], flat[i + 1])) return { all: false, n }; n++; }
    if (n > 5000) break;
  }
  return { all: true, n };
}
const looksLonLat = (raws: RawFeature[]) => samplePairs(raws, (a, b) => Math.abs(a) <= 180 && Math.abs(b) <= 90).all;

/** Every sampled position fits the Stereo 70 grid of Romania (easting / northing in meters, either order): worth a suggestion, never applied. */
const looksStereo70 = (raws: RawFeature[]) => { const r = samplePairs(raws, (a, b) => a >= 80_000 && a <= 1_050_000 && b >= 80_000 && b <= 950_000); return r.all && r.n > 0; };

/** Bytes (+ the file name, for the extension) -> a clean layer or the issues that refuse it. Never throws. */
export function ingest(input: ArrayBuffer | Uint8Array, fileName: string, opts: IngestOptions = {}): IngestResult {
  const limits: Limits = { ...LIMITS, ...opts.limits };
  try {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.byteLength > limits.fileBytes) throw new UserDataError('TOO_BIG', String(limits.fileBytes), limits.fileBytes);
    const ext = extOf(fileName);
    const kind = sniff(b, ext);
    const st0 = kind === 'zip' ? fromZip(b, limits, opts) : fromText(dec(b), kind, opts, limits);
    // A CRS the caller imposes wins over what the file says.
    const st: Stage = opts.forceCrs != null ? { ...st0, epsg: opts.forceCrs, how: 'chosen' } : st0;
    let epsg = st.epsg; let how = st.how;
    if (epsg === null) {
      // No CRS stated (a GeoJSON without `crs`, or a CSV): WGS 84 only when every coordinate fits lon / lat; else ask.
      if (looksLonLat(st.raws)) { epsg = 4326; how = st.format === 'geojson' ? 'format' : 'wgs84-by-range'; }
      else throw new UserDataError('CRS_NEEDED', looksStereo70(st.raws) ? 'stereo70' : undefined);
    }
    const tx = requireCrs(epsg, opts.crsDefs);
    const ctx: Ctx = { tx, epsg, swap: opts.axisOrder === 'yx', limits, tally: newTally() };
    const features = buildFeatures(st.raws, ctx);
    const t = ctx.tally;
    if (!features.length) {
      if (t.outOfRange) throw new UserDataError('CRS_OUT_OF_RANGE', `EPSG:${epsg}`);
      throw new UserDataError('GEOM_NULL', 'no usable geometry', t.read);
    }
    if (!plausible(features, epsg)) throw new UserDataError('CRS_AXES', `EPSG:${epsg}`);
    const issues: Issue[] = [...st.extra, ...statsIssues(t, limits)];
    // Inside Romania a swapped pair is still a plausible place, so it cannot be detected: say it, and show where the layer is.
    if (st.xyFields && epsg !== 4326) issues.push({ code: 'CRS_AXES', level: 'info', detail: 'check' });
    if (epsg === 3844) issues.push({ code: 'CRS_SUGGEST', level: 'info', detail: 'Stereo 70 reprojected with a 7-parameter transform (about 1 m)' });
    const layer: ParsedLayer = {
      name: baseName(st.name ?? fileName), format: st.format, crs: { epsg, how }, features, geometry: geometryKind(features), fields: describeFields(features),
      bbox: bboxOf(features), stats: { read: t.read, kept: features.length, dropped: t.read - features.length, repaired: t.repaired }, issues,
    };
    return { ok: true, layer };
  } catch (e) {
    if (e instanceof UserDataError) return { ok: false, issues: [{ code: e.code, level: 'error', detail: e.detail, n: e.n }] };
    if (e instanceof RangeError) return { ok: false, issues: [{ code: 'TOO_BIG', level: 'error', detail: 'memory' }] };
    return { ok: false, issues: [{ code: 'INTERNAL', level: 'error', detail: (e as Error)?.message?.slice(0, 100) }] };
  }
}
