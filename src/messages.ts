// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// What a person reads for each issue: a plain sentence and the next step (American English). The issue carries a code and
// numbers; the words live here. A Romanian dictionary is in messages-ro.ts; pass any dictionary of the same shape to
// `describeIssue` for another language.
import { SUPPORTED } from './crs-names.js';
import type { Issue, IssueCode } from './types.js';

/** A dictionary of sentences: one function per issue code, from the issue to the text a person reads. */
export type MessageDict = Record<IssueCode, (i: Issue) => string>;

const MB = (b: string | undefined) => `${Math.round(Number(b ?? 0) / 1048576)} MB`;
export const knownCrsList = Object.entries(SUPPORTED).map(([k, v]) => `${k} (${v})`).join(', ');
const plural = (n: number | undefined, one: string, many: string) => (n === 1 ? one : many);
const num = (n: number | undefined) => Number(n ?? 0).toLocaleString('en-US');

/** The American English sentences for every issue code (the default dictionary of `describeIssue` and `describeAll`). */
export const messagesEn: MessageDict = {
  EMPTY: () => 'The file is empty.',
  TOO_BIG: (i) => (i.detail === 'memory' ? 'The file is too big to open in this environment. Convert it to PMTiles or GeoParquet and use a link.' : `The file is over ${MB(i.detail)}. Cut it down, or convert it to PMTiles (ogr2ogr, then pmtiles).`),
  EXTENSION: (i) => `Files of type .${i.detail} are not accepted. Use GeoJSON, CSV, GPX, KML, WKT or a zipped Shapefile.`,
  TYPE_MISMATCH: () => 'The content of the file is not what its name says, so it was not opened.',
  UNSUPPORTED_FORMAT: (i) => `${i.detail} is not supported yet. Export it as GeoJSON or a zipped Shapefile (ogr2ogr -f GeoJSON out.geojson in).`,
  NOT_DATA: (i) => (i.detail === 'utf16' ? 'The file is saved as UTF-16 text. Save it as UTF-8 (in Excel: "CSV UTF-8") and try again.' : 'This is not a data file (it looks like a web page, an image, a program or binary data), so it was not opened.'),
  JSON_INVALID: (i) => `The JSON is not valid${i.detail ? ` (${i.detail})` : ''}.`,
  JSON_DEPTH: () => 'The file nests data too deeply to be a map layer.',
  XML_INVALID: (i) => `The XML is not valid or is not the format it claims${i.detail ? ` (${i.detail})` : ''}.`,
  XML_DOCTYPE: () => 'The file declares a DTD or entities, which this reader never reads. Re-export it without them.',
  ZIP_INVALID: () => 'The zip cannot be opened (damaged, or password-protected).',
  ZIP_TOO_MANY: (i) => `The zip holds more than ${i.n} entries.`,
  ZIP_BOMB: () => 'The zip would unpack to far more data than allowed, so it was not opened.',
  ZIP_PATH: () => 'The zip has an entry with an unsafe path, so it was not opened.',
  ZIP_NO_DATA: () => 'The zip holds no .shp, GeoJSON, KML, GPX or CSV file.',
  SHP_INVALID: (i) => `The Shapefile is damaged (${i.detail}).`,
  SHP_NO_PRJ: () => 'The zip has no .prj file, so the coordinate system is unknown. Add the .prj, or choose the coordinate system.',
  DBF_INVALID: () => 'The attribute table (.dbf) is damaged.',
  DBF_ENCODING: (i) => `No .cpg file: text read as ${i.detail}. Check the accents.`,
  CRS_UNKNOWN: (i) => `The coordinate system cannot be told (${i.detail ?? 'not stated'}). Choose it, or export in WGS 84. Known: ${knownCrsList}, and any UTM zone.`,
  CRS_UNSUPPORTED: (i) => `${i.detail} is not supported: it is a different datum and a wrong guess would shift the data. Re-export in WGS 84 or Stereo 70 (EPSG:3844).`,
  CRS_NEEDED: (i) => (i.detail === 'stereo70' ? 'The coordinates are not longitude / latitude, but they fit Stereo 70 (EPSG:3844, meters) for Romania. Choose EPSG:3844 and try again; the data is not moved until you do.' : 'The coordinates are not valid longitude / latitude and no coordinate system is stated. Choose it.'),
  CRS_SUGGEST: (i) => i.detail ?? '',
  CRS_OUT_OF_RANGE: (i) => `After reprojecting from ${i.detail}, no coordinate falls on Earth. The coordinate system is probably wrong. Choose another.`,
  CRS_AXES: (i) => (i.detail === 'check' ? 'The x column was read as easting (east) and y as northing. If your x is the northing, swap the axes and check that the layer sits where you expect.' : `With ${i.detail} the data lands outside Romania. The axes may be swapped (northing first). Try swapping them.`),
  CSV_NO_COORDS: (i) => `No coordinate columns found (columns: ${i.detail}). Name them lat and lon, or pick them. Addresses are not converted to places.`,
  CSV_BAD_ROWS: (i) => `${num(i.n)} ${plural(i.n, 'row has', 'rows have')} no coordinates and ${plural(i.n, 'was', 'were')} skipped.`,
  CSV_EMPTY: () => 'The table has no rows.',
  GEOM_INVALID: (i) => `${num(i.n)} ${plural(i.n, 'feature has', 'features have')} an invalid geometry and ${plural(i.n, 'was', 'were')} left out.`,
  GEOM_REPAIRED: (i) => `${num(i.n)} ${plural(i.n, 'ring or part was', 'rings or parts were')} closed or trimmed.`,
  GEOM_NULL: (i) => (i.detail ? `No usable geometry in ${num(i.n ?? 0)} features.` : `${num(i.n)} ${plural(i.n, 'feature has', 'features have')} no geometry and ${plural(i.n, 'was', 'were')} skipped.`),
  TOO_MANY: (i) => `More than ${num(i.n)} features. Convert to PMTiles, or split the file.`,
  COLUMNS_CUT: (i) => `${num(i.n)} ${plural(i.n, 'column', 'columns')} beyond the limit of ${i.detail ?? ''} ${plural(i.n, 'was', 'were')} dropped.`,
  TEXT_CUT: (i) => `${num(i.n)} long ${plural(i.n, 'value was', 'values were')} shortened for display.`,
  INTERNAL: () => 'The file could not be read.',
};

/** The sentence for one issue, in English or in the dictionary given. */
export const describeIssue = (i: Issue, dict: MessageDict = messagesEn): string => dict[i.code](i);

/** All the sentences of a result, worst first (errors, then warnings, then notes). */
export function describeAll(issues: Issue[], dict: MessageDict = messagesEn): string[] {
  const rank = { error: 0, warning: 1, info: 2 } as const;
  return [...issues].sort((a, b) => rank[a.level] - rank[b.level]).map((i) => describeIssue(i, dict)).filter(Boolean);
}
