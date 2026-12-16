// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
// The page's side of the Web Worker. The caller makes the Worker (a bundler needs the `new Worker(new URL(...))` form in
// its own code), this wraps it in a promise per file:
//   const worker = new Worker(new URL('@orizont3d/ingest/worker', import.meta.url), { type: 'module' });
//   const client = createIngestClient(worker);
//   const { result, hash } = await client.ingest(await file.arrayBuffer(), file.name);
import type { IngestOptions, IngestResult } from './types.js';
import type { WorkerRequest, WorkerResponse } from './worker-protocol.js';

/** The part of a Worker the client uses, so a test double or a MessageChannel port fits too. */
export interface WorkerLike {
  /** Sends one request; the file's buffer is in `transfer`. */
  postMessage(message: WorkerRequest, transfer: Transferable[]): void;
  /** Receives the worker's responses. */
  addEventListener(type: 'message', listener: (e: MessageEvent<WorkerResponse>) => void): void;
  /** An error event resolves every pending call with an INTERNAL issue. */
  addEventListener(type: 'error', listener: (e: ErrorEvent) => void): void;
  /** Called by `IngestClient.terminate` when present. */
  terminate?(): void;
}

/** The page's side of the ingest worker, made by `createIngestClient`. */
export interface IngestClient {
  /** The buffer is transferred (emptied here) unless `copy` is true. */
  ingest(buf: ArrayBuffer, name: string, opts?: IngestOptions, copy?: boolean): Promise<{ result: IngestResult; hash: string }>;
  /** Resolves every pending call with an INTERNAL issue, then calls the worker's `terminate` when it has one. */
  terminate(): void;
}

/**
 * Wraps a Worker that runs `@orizont3d/ingest/worker` in one promise per file. The promise never rejects: a worker error
 * resolves every pending call with an INTERNAL issue (detail 'worker') and an empty hash.
 */
export function createIngestClient(worker: WorkerLike): IngestClient {
  let next = 1;
  const waiting = new Map<number, (r: WorkerResponse) => void>();
  const failAll = () => {
    for (const [id, done] of waiting) done({ id, hash: '', result: { ok: false, issues: [{ code: 'INTERNAL', level: 'error', detail: 'worker' }] } });
    waiting.clear();
  };
  worker.addEventListener('message', (e) => { const done = waiting.get(e.data.id); if (done) { waiting.delete(e.data.id); done(e.data); } });
  worker.addEventListener('error', failAll);
  return {
    ingest(buf, name, opts = {}, copy = false) {
      const id = next++;
      return new Promise((resolve) => {
        waiting.set(id, ({ result, hash }) => resolve({ result, hash }));
        const send = copy ? buf.slice(0) : buf;
        worker.postMessage({ id, buf: send, name, opts }, [send]);
      });
    },
    terminate() { failAll(); worker.terminate?.(); },
  };
}
