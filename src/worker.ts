// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The parse runs here, off the page: a hostile file can hang or exhaust this thread, never the page. No network, no DOM.
// The content hash is taken here too, so the page never holds a second copy of the file's bytes.
// Use it through `createIngestClient` (client.ts); the message shapes are in worker-protocol.ts.
import { sha256Hex } from './hash.js';
import { ingest } from './ingest.js';
import type { WorkerRequest, WorkerResponse } from './worker-protocol.js';

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, buf, name, opts } = e.data;
  const hash = await sha256Hex(buf);
  const msg: WorkerResponse = { id, result: ingest(buf, name, opts), hash };
  (self as unknown as { postMessage(m: WorkerResponse): void }).postMessage(msg);
};
