// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The small public readers on their own: WKT, and the EPSG code of a text or a .prj.
import { describe, expect, it } from 'vitest';
import { epsgFromPrj, epsgFromText, parseWkt } from '../src/index.js';
import { PRJ_STEREO70, PRJ_WGS84 } from './fixtures.js';

describe('parseWkt', () => {
  it('reads the six geometry types as [x, y] positions', () => {
    expect(parseWkt('POINT (23.5 46.7)')).toEqual({ type: 'Point', coordinates: [23.5, 46.7] });
    expect(parseWkt('LINESTRING(0 0, 1 1, 2 0)')).toEqual({ type: 'LineString', coordinates: [[0, 0], [1, 1], [2, 0]] });
    expect(parseWkt('POLYGON((0 0, 4 0, 4 4, 0 0), (1 1, 2 1, 2 2, 1 1))')).toEqual({ type: 'Polygon', coordinates: [[[0, 0], [4, 0], [4, 4], [0, 0]], [[1, 1], [2, 1], [2, 2], [1, 1]]] });
    expect(parseWkt('MULTIPOINT((1 2), (3 4))')).toEqual({ type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] });
    expect(parseWkt('MULTIPOINT(1 2, 3 4)')).toEqual({ type: 'MultiPoint', coordinates: [[1, 2], [3, 4]] });
    expect(parseWkt('MULTILINESTRING((0 0, 1 1), (2 2, 3 3))')).toEqual({ type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]], [[2, 2], [3, 3]]] });
    expect(parseWkt('MULTIPOLYGON(((0 0, 1 0, 1 1, 0 0)), ((5 5, 6 5, 6 6, 5 5)))')!.type).toBe('MultiPolygon');
  });
  it('drops an SRID prefix and Z / M values, and ignores case and spacing', () => {
    expect(parseWkt('SRID=4326;POINT Z (23.5 46.7 410)')).toEqual({ type: 'Point', coordinates: [23.5, 46.7] });
    expect(parseWkt('  point m(1 2 3) ')).toEqual({ type: 'Point', coordinates: [1, 2] });
  });
  it('null over wrong: other types, broken text and deep nesting give null, never a guess', () => {
    for (const t of ['', 'GEOMETRYCOLLECTION(POINT(1 2))', 'POINT(1)', 'POINT(1 2', 'LINESTRING(0 0, a b)', 'CIRCLE(0 0, 5)', 'hello']) expect(parseWkt(t), t).toBeNull();
    const deep = `MULTIPOLYGON${'('.repeat(12)}0 0${')'.repeat(12)}`;
    expect(parseWkt(deep, 3)).toBeNull();
  });
});

describe('epsgFromText', () => {
  it('reads a bare code, EPSG:n, an OGC URN and URL, and CRS84', () => {
    expect(epsgFromText('3844')).toBe(3844);
    expect(epsgFromText(' EPSG:31700 ')).toBe(31700);
    expect(epsgFromText('urn:ogc:def:crs:EPSG::4326')).toBe(4326);
    expect(epsgFromText('http://www.opengis.net/def/crs/EPSG/0/3857')).toBe(3857);
    expect(epsgFromText('urn:ogc:def:crs:OGC:1.3:CRS84')).toBe(4326);
    expect(epsgFromText('PROJCS["x",AUTHORITY["EPSG","32635"]]')).toBe(32635);
  });
  it('null for a text that names no code', () => {
    for (const t of ['', 'WGS 84', '12', 'EPSG:', 'Stereo 70']) expect(epsgFromText(t), t).toBeNull();
  });
});

describe('epsgFromPrj', () => {
  it('names WGS 84 and Stereo 70 from the .prj files tools write', () => {
    expect(epsgFromPrj(PRJ_WGS84)).toBe(4326);
    expect(epsgFromPrj(PRJ_STEREO70)).toBe(3844);
  });
  it('takes the AUTHORITY at the end when there is one', () => {
    expect(epsgFromPrj('PROJCS["Some name",GEOGCS["x"],UNIT["Meter",1],AUTHORITY["EPSG","3035"]]')).toBe(3035);
  });
  it('UTM only with its datum; Web Mercator by name', () => {
    expect(epsgFromPrj('PROJCS["WGS_1984_UTM_Zone_35N",GEOGCS["GCS_WGS_1984"]]')).toBe(32635);
    expect(epsgFromPrj('PROJCS["WGS_1984_UTM_Zone_33S",GEOGCS["GCS_WGS_1984"]]')).toBe(32733);
    expect(epsgFromPrj('PROJCS["ETRS_1989_UTM_Zone_34N",GEOGCS["GCS_ETRS_1989"]]')).toBe(25834);
    expect(epsgFromPrj('PROJCS["UTM_Zone_35N",GEOGCS["GCS_Unknown"]]')).toBeNull();
    expect(epsgFromPrj('PROJCS["WGS_1984_Web_Mercator_Auxiliary_Sphere",GEOGCS["GCS_WGS_1984"]]')).toBe(3857);
  });
  it('null for what is not a .prj or not certain', () => {
    for (const t of ['', 'not a prj', 'PROJCS["Lambert_Conformal_Conic",GEOGCS["GCS_Unknown"]]']) expect(epsgFromPrj(t), t).toBeNull();
  });
});
