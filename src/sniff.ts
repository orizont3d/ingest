// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The type of a file from its CONTENT (the first bytes), then compared with the extension: a list of allowed types
// (OWASP File Upload cheat sheet), never the name alone. HTML, SVG, scripts and anything unknown are refused.
import { UserDataError } from './types.js';

/** The type of a file as `sniff` reads it from the content ('csv' covers any other text). */
export type Kind = 'zip' | 'json' | 'kml' | 'gpx' | 'csv' | 'wkt';

// An XML prolog: the declaration, comments and a DOCTYPE (read only to be refused later by the parser).
const PROLOG = '(?:<\\?xml[^>]*\\?>\\s*)?(?:<!--[\\s\\S]*?-->\\s*|<!DOCTYPE[^\\[>]*(?:\\[[\\s\\S]*?\\])?\\s*>\\s*)*';
// A bare WKT file starts with a geometry keyword and an opening parenthesis (a CSV header never does).
const WKT_START = /^(?:SRID=\d+;)?(?:POINT|LINESTRING|POLYGON|MULTIPOINT|MULTILINESTRING|MULTIPOLYGON)\s*(?:Z|M|ZM)?\s*\(/i;
const ASCII = (b: Uint8Array, s: string, at = 0) => s.split('').every((c, i) => b[at + i] === c.charCodeAt(0));
/** The file extensions the reader accepts (lowercase, without the dot). */
export const ALLOWED_EXT = ['geojson', 'json', 'csv', 'tsv', 'txt', 'gpx', 'kml', 'kmz', 'wkt', 'zip'];
const EXT_KIND: Record<string, Kind[]> = { geojson: ['json'], json: ['json'], csv: ['csv'], tsv: ['csv'], txt: ['csv', 'json', 'wkt'], wkt: ['wkt'], gpx: ['gpx'], kml: ['kml'], kmz: ['zip'], zip: ['zip'] };

/** The extension of a file name in lowercase, without the dot (1 to 8 letters or digits), or '' when there is none. */
export function extOf(name: string): string { const m = /\.([A-Za-z0-9]{1,8})$/.exec(name.trim()); return m ? m[1].toLowerCase() : ''; }

/** The content alone decides here; `sniff` then compares it with the extension (which may be '', and then only the content counts). */
function kindOf(b: Uint8Array): Kind {
  if (!b.byteLength) throw new UserDataError('EMPTY');
  let kind: Kind;
  if (ASCII(b, 'PK\x03\x04') || ASCII(b, 'PK\x05\x06')) kind = 'zip';
  else if (ASCII(b, 'SQLite format 3\0')) throw new UserDataError('UNSUPPORTED_FORMAT', 'GeoPackage');
  else if (ASCII(b, 'FGB')) throw new UserDataError('UNSUPPORTED_FORMAT', 'FlatGeobuf');
  else if (ASCII(b, 'PAR1')) throw new UserDataError('UNSUPPORTED_FORMAT', 'GeoParquet');
  else if (ASCII(b, 'glTF')) throw new UserDataError('UNSUPPORTED_FORMAT', 'glTF');
  else if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 0x2a)) throw new UserDataError('UNSUPPORTED_FORMAT', 'GeoTIFF');
  else if (ASCII(b, '\x89PNG') || ASCII(b, 'GIF8') || (b[0] === 0xff && b[1] === 0xd8) || ASCII(b, '%PDF') || ASCII(b, 'MZ') || ASCII(b, '\x7fELF')) throw new UserDataError('NOT_DATA');
  else {
    const head = b.subarray(0, 4096);
    // UTF-16 text (Excel's "Unicode text") has NUL bytes too, but it is text: say how to save it instead of "binary".
    if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) throw new UserDataError('NOT_DATA', 'utf16');
    if (head.includes(0)) throw new UserDataError('NOT_DATA', 'binary');
    let s = new TextDecoder('utf-8').decode(head);
    if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
    const t = s.trimStart();
    if (t[0] === '{' || t[0] === '[') kind = 'json';
    else if (t[0] === '<') {
      if (new RegExp(`^${PROLOG}<kml[\\s>]`, 'i').test(t)) kind = 'kml';
      else if (new RegExp(`^${PROLOG}<gpx[\\s>]`, 'i').test(t)) kind = 'gpx';
      else throw new UserDataError('NOT_DATA', 'xml/html');
    } else if (WKT_START.test(t)) kind = 'wkt';
    else kind = 'csv';
  }
  return kind;
}

/**
 * The type of a file from its first bytes, checked against `ext` as `extOf` gives it ('' skips the check).
 * Throws a `UserDataError`: EMPTY, NOT_DATA, UNSUPPORTED_FORMAT (a format it can name but not open), EXTENSION (not in
 * `ALLOWED_EXT`) or TYPE_MISMATCH (the content is not what the extension says).
 */
export function sniff(b: Uint8Array, ext: string): Kind {
  if (ext && !ALLOWED_EXT.includes(ext)) {
    // A name outside the list is refused; a format we can name but not open (GeoPackage ...) says so first.
    try { kindOf(b); } catch (e) { if (e instanceof UserDataError && e.code === 'UNSUPPORTED_FORMAT') throw e; }
    throw new UserDataError('EXTENSION', ext);
  }
  const kind = kindOf(b);
  if (ext && !EXT_KIND[ext].includes(kind)) throw new UserDataError('TYPE_MISMATCH', `${ext} / ${kind}`);
  return kind;
}
