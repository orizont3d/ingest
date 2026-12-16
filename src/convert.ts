// SPDX-FileCopyrightText: 2026 Alexa Cristina (MapTheClouds)
// SPDX-License-Identifier: MIT
import type { FeatureCollection, ParsedLayer } from './types.js';

/** The layer's features as a plain GeoJSON FeatureCollection (WGS 84, RFC 7946 order lon / lat). */
export function toFeatureCollection(layer: Pick<ParsedLayer, 'features'>): FeatureCollection {
  return { type: 'FeatureCollection', features: layer.features };
}
