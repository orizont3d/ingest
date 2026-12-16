// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
import type { IngestOptions, IngestResult } from './types.js';

/** The message the page posts to the worker. */
export interface WorkerRequest {
  /** Matches the response to the request. */
  id: number;
  /** The file's bytes. */
  buf: ArrayBuffer;
  /** The file name (for the extension and the layer name). */
  name: string;
  /** The options for `ingest`. */
  opts: IngestOptions;
}
/** The message the worker posts back. */
export interface WorkerResponse {
  /** The `id` of the request. */
  id: number;
  /** What `ingest` returned. */
  result: IngestResult;
  /** SHA-256 of the file's bytes as lowercase hex, or '' where Web Crypto is missing. */
  hash: string;
}
