// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
export { ingest } from './ingest.js';
export { toFeatureCollection } from './convert.js';
export { LIMITS, type Limits } from './limits.js';
export { sniff, extOf, ALLOWED_EXT, type Kind } from './sniff.js';
export { describeIssue, describeAll, messagesEn, type MessageDict } from './messages.js';
export { messagesRo } from './messages-ro.js';
export { SUPPORTED, epsgFromText, epsgFromPrj, transformFor, forwardFor, builtinDef, type Transform } from './crs.js';
export { parseWkt } from './parse/wkt.js';
export { sha256Hex } from './hash.js';
export { createIngestClient, type IngestClient, type WorkerLike } from './client.js';
export type { WorkerRequest, WorkerResponse } from './worker-protocol.js';
export {
  UserDataError,
  type Bbox, type CrsInfo, type Feature, type FeatureCollection, type Field, type Format, type Geometry, type GeometryKind,
  type IngestOptions, type IngestResult, type Issue, type IssueCode, type ParsedLayer, type Position, type Prop, type Props,
} from './types.js';
