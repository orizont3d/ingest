// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// Plain GeoJSON-like shapes the parsers hand over, and the issue a person reads. No library types, so the worker stays small.
/** One coordinate pair, [x, y]. In a parsed layer it is [lon, lat] in degrees (WGS 84). */
export type Position = number[];
/** A GeoJSON geometry without GeometryCollection. In a parsed layer every position is [lon, lat] in degrees (WGS 84). */
export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'MultiPoint'; coordinates: Position[] }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] };
/** One property value after cleaning: null stands for an empty, missing or non-finite value. */
export type Prop = string | number | boolean | null;
/** A feature's properties by column name. */
export type Props = Record<string, Prop>;
/** A clean GeoJSON feature. */
export interface Feature {
  /** Always 'Feature'. */
  type: 'Feature';
  /** A valid geometry in WGS 84, [lon, lat] in degrees. */
  geometry: Geometry;
  /** Plain values: control and bidi characters removed, text cut at `Limits.textChars`, column names at `Limits.nameChars`. */
  properties: Props;
}
/** A GeoJSON FeatureCollection of clean features. */
export interface FeatureCollection {
  /** Always 'FeatureCollection'. */
  type: 'FeatureCollection';
  /** The features, in WGS 84 [lon, lat] degrees. */
  features: Feature[];
}

/** A raw feature before validation: geometry in the file's own CRS and any property value. */
export interface RawFeature { geometry: unknown; properties: Record<string, unknown> }

/** The format a layer was read from. */
export type Format = 'geojson' | 'csv' | 'gpx' | 'kml' | 'shapefile' | 'wkt';
/** The geometry family of a layer's features (a Multi* type counts with its single type); 'mixed' when there is more than one. */
export type GeometryKind = 'point' | 'line' | 'polygon' | 'mixed';

/** The code of an issue. The sentence for each one is in `messagesEn` (and `messagesRo`). */
export type IssueCode =
  | 'EMPTY' | 'TOO_BIG' | 'EXTENSION' | 'TYPE_MISMATCH' | 'UNSUPPORTED_FORMAT' | 'NOT_DATA'
  | 'JSON_INVALID' | 'JSON_DEPTH' | 'XML_INVALID' | 'XML_DOCTYPE'
  | 'ZIP_INVALID' | 'ZIP_TOO_MANY' | 'ZIP_BOMB' | 'ZIP_PATH' | 'ZIP_NO_DATA'
  | 'SHP_INVALID' | 'SHP_NO_PRJ' | 'DBF_INVALID' | 'DBF_ENCODING'
  | 'CRS_UNKNOWN' | 'CRS_UNSUPPORTED' | 'CRS_NEEDED' | 'CRS_SUGGEST' | 'CRS_OUT_OF_RANGE' | 'CRS_AXES'
  | 'CSV_NO_COORDS' | 'CSV_BAD_ROWS' | 'CSV_EMPTY'
  | 'GEOM_INVALID' | 'GEOM_REPAIRED' | 'GEOM_NULL' | 'TOO_MANY' | 'COLUMNS_CUT' | 'TEXT_CUT'
  | 'INTERNAL';

/** A problem or a note about a file, as plain data; `describeIssue` turns it into a sentence. */
export interface Issue {
  /** What happened. */
  code: IssueCode;
  /** 'error' refuses the file; 'warning' and 'info' come with a layer that was read. */
  level: 'error' | 'warning' | 'info';
  /** A count or a limit the sentence uses (features, rows, zip entries). */
  n?: number;
  /** Extra text the sentence uses (a format name, an EPSG code, a list of columns). */
  detail?: string;
}

/** Thrown inside the reader for a problem in the user's file; `ingest` returns it as an error issue instead of throwing. */
export class UserDataError extends Error {
  /** What happened. */
  code: IssueCode;
  /** Extra text for the sentence, as in `Issue.detail`. */
  detail?: string;
  /** A count or a limit for the sentence, as in `Issue.n`. */
  n?: number;
  override readonly name = 'UserDataError';
  constructor(code: IssueCode, detail?: string, n?: number) {
    super(`ingest: ${code}${detail ? `: ${detail}` : ''}`);
    this.code = code; this.detail = detail; this.n = n;
  }
}

/** One column of a layer, described from its first 20000 features. */
export interface Field {
  /** The column name. */
  name: string;
  /** 'string' when any value is text, else 'number' when any is a number, else 'boolean' when any is a boolean, else
   *  'empty' (every value null: the column has no type to tell). */
  type: 'number' | 'string' | 'boolean' | 'empty';
  /** Distinct non-null values, counted up to 51 (51 means more than 50). */
  distinct: number;
  /** The smallest number; only on a 'number' column. */
  min?: number;
  /** The largest number; only on a 'number' column. */
  max?: number;
  /** The distinct values as text, when there are 50 or fewer. */
  values?: string[];
  /** Features where the value is null or the column is absent. */
  missing: number;
}

/** [minLon, minLat, maxLon, maxLat] in degrees (WGS 84). */
export type Bbox = [number, number, number, number];

/** The CRS a layer's coordinates were read in, and how it was found. */
export interface CrsInfo {
  /** The EPSG code of the coordinates in the file (they are reprojected to WGS 84 from it). */
  epsg: number;
  /**
   * 'declared' = a GeoJSON `crs` member; 'prj' = the Shapefile's .prj; 'chosen' = `IngestOptions.crs` or `forceCrs`;
   * 'wgs84-by-range' = no CRS stated and every sampled coordinate fits lon / lat; 'format' = the format is WGS 84 by
   * definition (KML, GPX, a GeoJSON without `crs`).
   */
  how: 'declared' | 'prj' | 'chosen' | 'wgs84-by-range' | 'format';
}

/** A file read into a clean layer. */
export interface ParsedLayer {
  /** The file name (or the zip entry read) without folder or extension, at most 80 characters; 'layer' when that is empty. */
  name: string;
  /** The format the layer was read from. */
  format: Format;
  /** The CRS the coordinates were read in. */
  crs: CrsInfo;
  /** The clean features, in WGS 84 [lon, lat] degrees; never empty. */
  features: Feature[];
  /** The geometry family of the features. */
  geometry: GeometryKind;
  /** The columns, described from the first 20000 features. */
  fields: Field[];
  /** The extent of the features; null only when there are none. */
  bbox: Bbox | null;
  /** Counts: read, kept, dropped, repaired. */
  stats: { read: number; kept: number; dropped: number; repaired: number };
  /** Warnings and notes about the file; never an error. */
  issues: Issue[];
}

/** What `ingest` returns: the layer, or the issues that refused the file. */
export type IngestResult = { ok: true; layer: ParsedLayer } | { ok: false; issues: Issue[] };

/** Every option is plain data, so the whole object can be posted to a Web Worker. */
export interface IngestOptions {
  /** The CRS the caller chose (EPSG code) when the file does not say. */
  crs?: number;
  /** A CRS the caller imposes (EPSG code); it wins over the one the file names. */
  forceCrs?: number;
  /** Extra CRS definitions the caller trusts: EPSG code -> proj4 definition string. Without it, only the built-in list is known. */
  crsDefs?: Record<number, string>;
  /** 'yx' = the first number is the northing. */
  axisOrder?: 'xy' | 'yx';
  /**
   * CSV: the x column (easting or longitude) the caller picked, by exact header name, when the names are not obvious.
   * Setting `xField` or `yField` makes the reader take the points from these two columns.
   */
  xField?: string;
  /** CSV: the y column (northing or latitude) the caller picked, by exact header name; see `xField`. */
  yField?: string;
  /** CSV: the column of WKT geometries, by exact header name. Named here, it wins over a lat / lon pair found by name
   *  (`xField` / `yField` win over it); a name not in the header is refused. Not named, a WKT column found by name is used
   *  only when there is no lat / lon pair. */
  wktField?: string;
  /** Per-call changes to `LIMITS`; a field left out keeps its default. */
  limits?: Partial<import('./limits.js').Limits>;
}
