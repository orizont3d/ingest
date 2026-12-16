// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The limits of a file the reader opens. A parse refuses past them with a sentence (see messages.ts), never a guess.
// Every field can be lowered or raised per call with `IngestOptions.limits`.

/** The limits of one read; sizes in bytes, lengths in characters. */
export interface Limits {
  /** Bytes of the file. */
  fileBytes: number;
  /** Bytes of everything a zip holds once unpacked (the zip bomb limit). */
  unzippedBytes: number;
  /** A zip's entries, counted before anything is unpacked. */
  zipEntries: number;
  /** One entry may not be more than this many times its packed size (when it is over 1 MB). */
  zipRatio: number;
  /** Features read; more is refused. */
  features: number;
  /** Columns kept per feature; the ones past it are dropped and counted. */
  columns: number;
  /** Characters of one text value; a longer one is cut and counted (display only, never HTML). */
  textChars: number;
  /** Characters of one column name; a longer one is cut. */
  nameChars: number;
  /** JSON / XML / WKT nesting. */
  depth: number;
  /** Positions in one line or ring (a longer one is not read); the whole file may hold 50 times this, more is refused. */
  positionsPerGeometry: number;
}

/** The default limits. `IngestOptions.limits` changes any of them for one call. */
export const LIMITS: Limits = {
  fileBytes: 50 * 1024 * 1024,
  unzippedBytes: 200 * 1024 * 1024,
  zipEntries: 64,
  zipRatio: 100,
  features: 250_000,
  columns: 200,
  textChars: 1000,
  nameChars: 64,
  depth: 64,
  positionsPerGeometry: 2_000_000,
};
