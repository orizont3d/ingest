# @orizont3d/ingest

Turns the bytes of a user's file into clean GeoJSON features in WGS 84, in the browser or in Node, with no network, and tells the user in plain words what it had to skip.

Reads GeoJSON, CSV or TSV with coordinate columns, GPX, KML and KMZ, WKT, and Shapefile (inside a zip, with its .prj). Detects the format from the content, reprojects with proj4 only when the coordinate system is certain, enforces limits (file size, feature count, zip bombs, nesting), and reports problems as sentences such as "12 rows have no coordinates and were skipped."

Extracted from the Orizont engine (https://github.com/orizont3d/orizont). Part of the Orizont family, the open engine behind MapTheClouds Map Stories, by MapTheClouds.

## Install

```sh
npm install @orizont3d/ingest
```

Node 20 or newer, or any current browser. ESM only.

## Example

```ts
import { ingest, describeAll, toFeatureCollection } from '@orizont3d/ingest';

const bytes = new Uint8Array(await file.arrayBuffer());
const result = ingest(bytes, file.name); // never throws
if (!result.ok) {
  showErrors(describeAll(result.issues)); // ["The file is empty."]
} else {
  const { layer } = result;
  showNotes(describeAll(layer.issues));   // ["12 rows have no coordinates and were skipped."]
  map.addSource('mine', { type: 'geojson', data: toFeatureCollection(layer) });
  console.log(layer.stats, layer.bbox, layer.fields, layer.crs);
}
```

## API

`ingest(input, fileName, options?)` takes an `ArrayBuffer` or `Uint8Array` and the file name (only its extension is used, and only to compare with the content). It returns `{ ok: true, layer }` or `{ ok: false, issues }`.

A `layer` has `name`, `format`, `crs` (`{ epsg, how }`, where `how` says if it was declared, read from a .prj, chosen by the caller or assumed from the range), `features` (GeoJSON `Feature`s in WGS 84, longitude first), `geometry` (`point`, `line`, `polygon` or `mixed`), `fields` (per column: type, `number`, `string`, `boolean` or `empty` when no row has a value; distinct values, min, max, missing count), `bbox` (or `null`), `stats` (`read`, `kept`, `dropped`, `repaired`) and `issues`.

An issue is `{ code, level: 'error' | 'warning' | 'info', n?, detail? }`. `describeIssue(issue, dictionary?)` and `describeAll(issues, dictionary?)` give the sentences. The English dictionary is the default; `messagesRo` is the optional Romanian one, and any object with the same keys works for another language.

Options (all plain data, so they can be posted to a Worker):

| Option | Meaning |
| --- | --- |
| `crs` | EPSG code to use when the file does not say (CSV, GeoJSON without `crs`, WKT, a zip with no readable .prj) |
| `forceCrs` | EPSG code that wins over what the file says |
| `crsDefs` | Extra systems you trust: `{ 2154: '+proj=lcc ...' }` (proj4 strings) |
| `axisOrder` | `'yx'` when the first number is the northing |
| `xField`, `yField`, `wktField` | CSV columns, when the names are not obvious; a named column wins over the ones found by name |
| `limits` | Partial override of `LIMITS` |

Other exports: `sniff(bytes, ext)`, `extOf(name)`, `LIMITS`, `SUPPORTED`, `transformFor(epsg, defs?)`, `forwardFor(epsg, defs?)`, `epsgFromText`, `epsgFromPrj`, `parseWkt`, `sha256Hex`, `UserDataError`, and the types.

### Coordinate systems

Known by definition: 4326, 4258, 3857, 3844 (Stereo 70, with a 7-parameter datum shift, about 1 m), 3035, every UTM zone of WGS 84 (326xx, 327xx) and the UTM zones 28 to 38 of ETRS89 (258xx). A .prj is mapped to a code only when it names the system without doubt. Coordinates with no stated system are taken as WGS 84 only when every pair is a valid longitude and latitude; otherwise the reader refuses and asks, and says when the numbers fit Stereo 70. It never applies a guess. Dealul Piscului (31700) is refused as a different datum.

### Web Worker

Parsing a large or hostile file can hang the thread it runs on. Run it in a Worker:

```ts
import { createIngestClient } from '@orizont3d/ingest';

const worker = new Worker(new URL('@orizont3d/ingest/worker', import.meta.url), { type: 'module' });
const client = createIngestClient(worker);
const { result, hash } = await client.ingest(await file.arrayBuffer(), file.name, { crs: 3844 });
```

The buffer is transferred (pass `true` as the last argument to copy it). `hash` is the SHA-256 of the bytes, taken in the Worker. The Worker has no network and no DOM.

### Automatic style

`@orizont3d/ingest/maplibre` builds a style as plain JSON from a layer: a neutral color, or one column driving the color as categories (up to 7 and "other", colorblind-safe) or five quantile classes, with a legend. Features with no value get the gray "no data" look. It does not import maplibre-gl; it works with MapLibre GL JS and any renderer that reads the MapLibre style specification. Not affiliated with or endorsed by the MapLibre project.

```ts
import { autoStyle, layerSpecs, styleable } from '@orizont3d/ingest/maplibre';

const style = autoStyle(layer.features, layer.fields, styleable(layer.fields)[0]?.name ?? null);
for (const spec of layerSpecs('mine', layer.geometry, style)) map.addLayer(spec);
```

## Safety

- The type comes from the content, then must match the extension. HTML, SVG, scripts, images and executables are refused.
- XML is read by a small parser with no DTD and no entities, so there is nothing to expand. KML NetworkLinks are ignored and descriptions are stripped to text.
- A zip is checked before anything is unpacked: entry count, declared sizes, packing ratio, unsafe paths. Only the files the reader needs are unpacked, and nothing is written to disk.
- JSON nesting is measured before parsing. Shapefile records that lie about their size are counted as invalid, never followed.
- Text values lose control and bidirectional characters and are cut at a limit. Keys such as `__proto__` are dropped. Values are plain text: render them with `textContent`, never as HTML.
- "Null over wrong": a missing value is `null`, never 0. Invalid geometries are counted and reported, not hidden.

Errors: a wrong argument throws at once, a `TypeError` for the wrong kind (a missing id, not a number, not a place) and a `RangeError` for a value not allowed (out of range, an unknown name). Every message starts with `ingest:`. `ingest` itself never throws for a problem in the file: it comes back as an issue with a `code` in UPPER_SNAKE_CASE. Inside the reader the same problem is a `UserDataError` (`name` `UserDataError`, with its `code`).

## Limits

Defaults (`LIMITS`): 50 MB file, 200 MB unpacked from a zip, 64 zip entries, a packing ratio of 100 for entries over 1 MB, 250,000 features, 200 columns, 1,000 characters per value, 64 characters per column name, nesting depth 64, 2,000,000 positions per geometry. Past a limit the reader refuses with a sentence; it does not truncate silently. Everything is read into memory, so a very large file needs a conversion (for example to PMTiles) instead.

Not supported: GeoPackage, FlatGeobuf, GeoParquet and rasters (the reader names them and says how to export), addresses (never geocoded), network links.

## Accessibility

There is no interface in this package. The sentences are short, plain and free of markup, so they can be placed in an `aria-live` region as they are.

## Dependencies

| Package | License |
| --- | --- |
| proj4 (with mgrs, wkt-parser) | MIT |
| fflate | MIT |

See THIRD_PARTY.md.

## Development

```sh
npm install
npm run build
npm test
npx tsc --noEmit
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the checks a change must pass and the sign-off. Please follow the [code of conduct](CODE_OF_CONDUCT.md), and report security issues privately as in [SECURITY.md](SECURITY.md).

## License

MIT. Copyright (c) 2026 Alexa Cristina (MapTheClouds).
