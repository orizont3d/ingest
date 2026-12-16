// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// A zip opened with every limit checked BEFORE anything is unpacked: entries counted, declared sizes summed, a packed ratio
// capped, odd paths refused; only the entries the reader needs are unpacked. Nothing is written to a disk, nothing is run.
import { unzipSync } from 'fflate';
import type { Limits } from './limits.js';
import { UserDataError } from './types.js';

const WANTED = /\.(shp|dbf|prj|cpg|kml|gpx|geojson|json|csv|tsv)$/i;

export function unzipSafe(buf: Uint8Array, limits: Limits): Record<string, Uint8Array> {
  let entries = 0; let declared = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(buf, {
      filter(f) {
        entries++;
        if (entries > limits.zipEntries) throw new UserDataError('ZIP_TOO_MANY', String(limits.zipEntries), limits.zipEntries);
        if (/(^|[\\/])\.\.([\\/]|$)/.test(f.name) || /^([\\/]|[A-Za-z]:)/.test(f.name) || f.name.includes('\0')) throw new UserDataError('ZIP_PATH', f.name.slice(0, 60));
        declared += f.originalSize;
        if (declared > limits.unzippedBytes) throw new UserDataError('ZIP_BOMB', 'total');
        if (f.originalSize > 1_000_000 && f.size > 0 && f.originalSize / f.size > limits.zipRatio) throw new UserDataError('ZIP_BOMB', 'ratio');
        return WANTED.test(f.name) && !f.name.endsWith('/') && !/(^|\/)__MACOSX\//.test(f.name) && f.originalSize <= limits.fileBytes;
      },
    });
  } catch (e) {
    if (e instanceof UserDataError) throw e;
    throw new UserDataError('ZIP_INVALID', (e as Error).message?.slice(0, 80));
  }
  let real = 0;
  for (const k of Object.keys(files)) { real += files[k].byteLength; if (real > limits.unzippedBytes) throw new UserDataError('ZIP_BOMB', 'unpacked'); }
  if (!Object.keys(files).length) throw new UserDataError('ZIP_NO_DATA');
  return files;
}
